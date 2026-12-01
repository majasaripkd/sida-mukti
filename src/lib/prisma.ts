import "server-only";

import { PrismaClient } from "@prisma/client";
import * as fs from "node:fs";
import * as path from "node:path";

const TEST_DATABASE_NAME = "sida_mukti_test";
const PROD_DATABASE_KEYWORD = "neondb";

function extractDatabaseName(urlString: string): string {
  try {
    const parsed = new URL(urlString);
    return parsed.pathname.replace(/^\//, "").split("?")[0] || "";
  } catch {
    const match = urlString.match(/\/([^/?]+)(\?|$)/);
    return match && match[1] ? match[1] : "";
  }
}

/**
 * Sensor Pengaman Otomatis & Pemisahan Lingkungan Database:
 * Mendeteksi secara ketat apakah eksekusi saat ini berada dalam konteks pengujian otomatis
 * menggunakan variabel environment resmi tanpa melakukan pencarian path string sembarangan.
 */
function isTestContext(): boolean {
  if (process.env.NODE_ENV === "test" || process.env.APP_ENV === "test") return true;
  if (Boolean(process.env.NODE_TEST_CONTEXT)) return true;
  return false;
}

/**
 * Muat konfigurasi .env.test dan validasi sensor pengaman jika sedang dalam konteks pengujian.
 */
function enforceSafetyAndTestEnv(): void {
  if (!isTestContext()) return;

  // 1. Muat .env.test jika DATABASE_URL belum mengarah ke database pengujian
  if (extractDatabaseName(process.env.DATABASE_URL || "") !== TEST_DATABASE_NAME) {
    try {
      const envTestPath = path.resolve(process.cwd(), ".env.test");
      if (fs.existsSync(envTestPath)) {
        const content = fs.readFileSync(envTestPath, "utf-8");
        for (const line of content.split("\n")) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith("#")) continue;
          const match = trimmed.match(/^([^=]+)=(.*)$/);
          if (match && match[1] && match[2] !== undefined) {
            const key = match[1].trim();
            let val = match[2].trim();
            if (
              (val.startsWith('"') && val.endsWith('"')) ||
              (val.startsWith("'") && val.endsWith("'"))
            ) {
              val = val.slice(1, -1);
            }
            process.env[key] = val;
          }
        }
      }
    } catch {
      // ignore
    }
  }

  Object.assign(process.env, {
    NODE_ENV: "test",
    APP_ENV: "test",
  });

  // 2. Sensor Pengaman Otomatis (Circuit Breaker)
  // Memeriksa secara ketat bahwa tes TIDAK PERNAH menyentuh database operasional (neondb)
  const currentDbUrl = process.env.DATABASE_URL || "";
  const directDbUrl = process.env.DIRECT_URL || "";

  const currentDb = extractDatabaseName(currentDbUrl);
  const directDb = directDbUrl ? extractDatabaseName(directDbUrl) : "";

  const targetsProduction =
    currentDb === PROD_DATABASE_KEYWORD ||
    directDb === PROD_DATABASE_KEYWORD;

  const missesTestDb =
    currentDb !== TEST_DATABASE_NAME ||
    (directDb !== "" && directDb !== TEST_DATABASE_NAME);

  if (targetsProduction || missesTestDb) {
    const maskedUrl = currentDbUrl.replace(/:[^:@]+@/, ":***@");
    const alert =
      "\n🚨🚨🚨 [SENSOR PENGAMAN OTOMATIS AKTIF - EMERGENCY ABORT] 🚨🚨🚨\n" +
      "================================================================================\n" +
      "BAHAYA: Terdeteksi skrip tes mencoba mengakses DATABASE OPERASIONAL UTAMA!\n" +
      `URL Terdeteksi : ${maskedUrl}\n` +
      `Database Target: ${targetsProduction ? "OPERASIONAL UTAMA (neondb)" : currentDb || "BUKAN sida_mukti_test"}\n` +
      "Tindakan       : DIHENTIKAN SEKETIKA!\n" +
      "Alasan         : Seluruh skrip pengujian DILARANG KERAS menyentuh database operasional\n" +
      "                 posyandu demi mencegah pembersihan atau manipulasi data (deleteMany/truncate).\n" +
      "================================================================================\n";
    console.error(alert);
    try {
      process.exit(1);
    } catch {
      // ignore
    }
    throw new Error("SENSOR_PENGAMAN_AKTIF: Pengujian diblokir pada database operasional utama!");
  }
}

function getDatabaseUrl(): string | undefined {
  enforceSafetyAndTestEnv();

  const url = process.env.DATABASE_URL;
  if (!url) return undefined;
  let finalUrl = url;
  const connectionLimit = process.env.VERCEL ? "2" : "15";
  if (!finalUrl.includes("connection_limit=")) {
    const sep = finalUrl.includes("?") ? "&" : "?";
    finalUrl = `${finalUrl}${sep}connection_limit=${connectionLimit}`;
  } else {
    finalUrl = finalUrl.replace(/connection_limit=\d+/, `connection_limit=${connectionLimit}`);
  }
  if (!finalUrl.includes("pool_timeout=")) {
    const sep = finalUrl.includes("?") ? "&" : "?";
    finalUrl = `${finalUrl}${sep}pool_timeout=60`;
  } else {
    finalUrl = finalUrl.replace(/pool_timeout=\d+/, "pool_timeout=60");
  }
  return finalUrl;
}

const globalForPrisma = globalThis as typeof globalThis & {
  prisma: PrismaClient | undefined;
};

const existingPrisma = globalForPrisma.prisma;
const isStale =
  Boolean(existingPrisma) &&
  (!("struktur_organisasi" in (existingPrisma as object)) ||
   !("struktur_organisasi_kelompok" in (existingPrisma as object)) ||
   !("domisili" in ((existingPrisma as unknown as { master_warga?: { fields?: Record<string, unknown> } })?.master_warga?.fields || {})));

if (isStale && existingPrisma) {
  try {
    void existingPrisma.$disconnect?.();
  } catch {
    // ignore
  }
}

const dbUrl = getDatabaseUrl();
const prisma =
  !isStale && existingPrisma
    ? existingPrisma
    : new PrismaClient(
        dbUrl
          ? {
              datasources: {
                db: {
                  url: dbUrl,
                },
              },
            }
          : undefined
      );

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export default prisma;
