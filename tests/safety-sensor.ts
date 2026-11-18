/**
 * SENSOR PENGAMAN OTOMATIS & SETUP DATABASE PENGUJIAN
 * ============================================================================
 * Modul ini bertindak sebagai perisai pelindung database operasional posyandu.
 * 
 * FUNGSI UTAMA:
 * 1. Memastikan file konfigurasi .env.test dimuat secara eksklusif.
 * 2. Memvalidasi bahwa seluruh koneksi diarahkan HANYA ke database pengujian (sida_mukti_test).
 * 3. Mencegah secara mutlak (circuit breaker) skrip pengujian mengakses database operasional (neondb).
 * 4. Menghentikan proses seketika (emergency abort) jika terdeteksi indikasi kebocoran
 *    ke database operasional demi mencegah deleteMany / truncate / data corruption.
 * ============================================================================
 */

import * as fs from "node:fs";
import * as path from "node:path";

export const TEST_DATABASE_NAME = "sida_mukti_test";
export const PROD_DATABASE_KEYWORD = "neondb";

/**
 * Mengekstrak nama database spesifik dari connection string URL (mengabaikan username neon)
 */
export function extractDatabaseName(urlString: string): string {
  try {
    const parsed = new URL(urlString);
    return parsed.pathname.replace(/^\//, "").split("?")[0] || "";
  } catch {
    const match = urlString.match(/\/([^/?]+)(\?|$)/);
    return match && match[1] ? match[1] : "";
  }
}

/**
 * Memuat dan mengunci environment variables dari .env.test
 */
export function initializeTestEnvironment(): void {
  const envTestPath = path.resolve(process.cwd(), ".env.test");
  if (!fs.existsSync(envTestPath)) {
    const errorMsg =
      "\n🚨 [SENSOR PENGAMAN] File .env.test tidak ditemukan!\n" +
      "Pengujian dibatalkan demi keamanan karena konfigurasi database laboratorium terpisah belum siap.\n";
    console.error(errorMsg);
    throw new Error("SAFETY_SENSOR: .env.test missing");
  }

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

  Object.assign(process.env, {
    NODE_ENV: "test",
    APP_ENV: "test",
  });

  // Jalankan sensor audit
  verifyDatabaseSafety();
}

/**
 * Sensor Pengaman: Memverifikasi bahwa URL koneksi saat ini aman untuk pengujian.
 */
export function verifyDatabaseSafety(customUrl?: string): void {
  const targetUrl = customUrl || process.env.DATABASE_URL || "";
  const directUrl = customUrl ? "" : (process.env.DIRECT_URL || "");

  const targetDb = extractDatabaseName(targetUrl);
  const directDb = directUrl ? extractDatabaseName(directUrl) : "";

  // Sensor 1: Deteksi apakah database target mengarah ke database operasional 'neondb'
  const targetsProduction =
    targetDb === PROD_DATABASE_KEYWORD ||
    directDb === PROD_DATABASE_KEYWORD;

  // Sensor 2: Deteksi apakah database target BUKAN database pengujian 'sida_mukti_test'
  const missesTestDatabase =
    targetDb !== TEST_DATABASE_NAME ||
    (directDb !== "" && directDb !== TEST_DATABASE_NAME);

  if (targetsProduction || missesTestDatabase) {
    const maskedTarget = targetUrl.replace(/:[^:@]+@/, ":***@");
    const banner =
      "\n🚨🚨🚨 [SENSOR PENGAMAN OTOMATIS TERPICU - EMERGENCY ABORT] 🚨🚨🚨\n" +
      "================================================================================\n" +
      "PERINGATAN KRITIS: Upaya pengujian terdeteksi mengarah ke DATABASE OPERASIONAL!\n" +
      `URL Terdeteksi : ${maskedTarget}\n` +
      `Database Target: ${targetsProduction ? "OPERASIONAL UTAMA (" + PROD_DATABASE_KEYWORD + ")" : targetDb || "TIDAK DIKENAL"}\n` +
      "STATUS         : DIBLOKIR TOTAL DAN DIHENTIKAN SEKETIKA!\n" +
      "ALASAN         : Seluruh skrip tes DILARANG KERAS menyentuh database operasional\n" +
      "                 demi melindungi data warga, hasil skrining, antrean, dan tabel lainnya\n" +
      "                 dari operasi pembersihan (deleteMany / truncate).\n" +
      "================================================================================\n";
    console.error(banner);
    try {
      process.exit(1);
    } catch {
      // In case exit is intercepted
    }
    throw new Error("EMERGENCY_ABORT_SAFETY_SENSOR: Test attempted against operational database!");
  }
}

// Inisialisasi langsung saat modul ini di-load
initializeTestEnvironment();
