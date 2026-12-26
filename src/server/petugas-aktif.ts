import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { status_keaktifan_kader } from "@prisma/client";

import prisma from "@/lib/prisma";
import { getFormasiAktif } from "@/server/penugasan";
import {
  PETUGAS_DESK_MODULES,
  PETUGAS_REQUIRED_CODE,
  getTodayWibDateString,
  isValidDateYmd,
  type KaderPetugasOption,
  type PetugasDeskModule,
} from "@/lib/petugas-format";

export const PETUGAS_AKTIF_COOKIE_NAME = "sipm_petugas_aktif";
const PETUGAS_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 18; // 18 jam (tetap divalidasi tanggal WIB)

export interface PetugasAktifPayload {
  module: PetugasDeskModule;
  kaderId: number;
  namaSnapshot: string;
  tanggalWib: string;
  dipilihPada: string;
}

export interface ResolvedPetugasAktif extends PetugasAktifPayload {
  kategoriKader: string;
  rtRw: string;
}

export interface PetugasAktifOptionsResult {
  module: PetugasDeskModule;
  tanggalWib: string;
  petugasAktif: ResolvedPetugasAktif | null;
  suggestedKaderId: number | null;
  suggestedSource: "rolling_tugas" | null;
  kaderOptions: KaderPetugasOption[];
}

export class PetugasAktifRequiredError extends Error {
  readonly code = PETUGAS_REQUIRED_CODE;

  constructor(
    message = "Pilih kader yang bertugas untuk sesi ini terlebih dahulu sebelum menyimpan data.",
  ) {
    super(message);
    this.name = "PetugasAktifRequiredError";
  }
}

export function isPetugasDeskModule(value: string): value is PetugasDeskModule {
  return (PETUGAS_DESK_MODULES as readonly string[]).includes(value);
}

function getCookieSecret(overrideSecret?: string): string {
  const secret =
    overrideSecret ?? process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret || secret.trim().length === 0) {
    throw new Error("Secret autentikasi (AUTH_SECRET / NEXTAUTH_SECRET) belum tersedia.");
  }
  return secret;
}

function computeHmacSignature(encodedPayload: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(encodedPayload).digest();
}

/**
 * Menandatangani payload identitas petugas aktif dengan HMAC-SHA256 (node:crypto).
 */
export function signPetugasCookieValue(
  payload: PetugasAktifPayload,
  overrideSecret?: string,
): string {
  const secret = getCookieSecret(overrideSecret);
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const signature = computeHmacSignature(encodedPayload, secret).toString("base64url");
  return `${encodedPayload}.${signature}`;
}

/**
 * Memverifikasi cookie petugas aktif secara kriptografis (constant-time),
 * memastikan kecocokan modul sesi dan tanggal operasional WIB hari ini.
 */
export function verifyPetugasCookieValue(
  rawCookie: string | undefined | null,
  expectedModule: PetugasDeskModule,
  now: Date = new Date(),
  overrideSecret?: string,
): PetugasAktifPayload | null {
  if (!rawCookie || typeof rawCookie !== "string") return null;

  const parts = rawCookie.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSigB64] = parts;
  if (!encodedPayload || !providedSigB64) return null;

  let secret: string;
  try {
    secret = getCookieSecret(overrideSecret);
  } catch {
    return null;
  }

  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(providedSigB64, "base64url");
  } catch {
    return null;
  }

  const expectedSig = computeHmacSignature(encodedPayload, secret);
  if (
    providedSig.length !== expectedSig.length ||
    !timingSafeEqual(providedSig, expectedSig)
  ) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const rec = parsed as Record<string, unknown>;

  if (rec.module !== expectedModule) return null;
  if (
    typeof rec.kaderId !== "number" ||
    !Number.isInteger(rec.kaderId) ||
    rec.kaderId <= 0
  ) {
    return null;
  }
  if (typeof rec.namaSnapshot !== "string" || rec.namaSnapshot.trim().length === 0) {
    return null;
  }
  if (!isValidDateYmd(rec.tanggalWib as string | undefined)) return null;

  const todayWib = getTodayWibDateString(now);
  if (rec.tanggalWib !== todayWib) return null;

  if (typeof rec.dipilihPada !== "string" || rec.dipilihPada.trim().length === 0) {
    return null;
  }

  return {
    module: expectedModule,
    kaderId: rec.kaderId,
    namaSnapshot: rec.namaSnapshot.trim().slice(0, 100),
    tanggalWib: rec.tanggalWib,
    dipilihPada: rec.dipilihPada,
  };
}

/**
 * Membaca dan memverifikasi tanda tangan cookie petugas aktif untuk modul terkait.
 */
export async function getPetugasAktifCookie(
  expectedModule: PetugasDeskModule,
): Promise<PetugasAktifPayload | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(PETUGAS_AKTIF_COOKIE_NAME)?.value;
  return verifyPetugasCookieValue(raw, expectedModule);
}

/**
 * Menyimpan cookie HttpOnly bertanda tangan HMAC-SHA256 untuk petugas aktif.
 */
export async function setPetugasAktifCookie(
  payload: PetugasAktifPayload,
): Promise<void> {
  const cookieValue = signPetugasCookieValue(payload);
  const cookieStore = await cookies();
  cookieStore.set(PETUGAS_AKTIF_COOKIE_NAME, cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: PETUGAS_COOKIE_MAX_AGE_SECONDS,
  });
}

/**
 * Menghapus cookie petugas aktif (dipanggil saat logout atau reset shift).
 */
export async function clearPetugasAktifCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(PETUGAS_AKTIF_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Memverifikasi cookie petugas aktif sekaligus memvalidasi ulang ke database
 * bahwa kader masih terdaftar dan berstatus AKTIF.
 */
export async function verifyAndResolvePetugasAktif(
  expectedModule: PetugasDeskModule,
): Promise<ResolvedPetugasAktif | null> {
  const payload = await getPetugasAktifCookie(expectedModule);
  if (!payload) return null;

  const kader = await prisma.kader.findUnique({
    where: { id: payload.kaderId },
    select: {
      id: true,
      nama_kader: true,
      kategori_kader: true,
      rt_rw: true,
      status_keaktifan_kader: true,
    },
  });

  if (!kader || kader.status_keaktifan_kader !== status_keaktifan_kader.AKTIF) {
    return null;
  }

  return {
    module: expectedModule,
    kaderId: kader.id,
    namaSnapshot: kader.nama_kader.trim().slice(0, 100),
    tanggalWib: payload.tanggalWib,
    dipilihPada: payload.dipilihPada,
    kategoriKader: kader.kategori_kader,
    rtRw: kader.rt_rw,
  };
}

/**
 * Guard wajib untuk aksi tulis pendaftaran / skrining / edit oleh meja kader.
 */
export async function requirePetugasAktifForWrite(
  expectedModule: PetugasDeskModule,
): Promise<ResolvedPetugasAktif> {
  const resolved = await verifyAndResolvePetugasAktif(expectedModule);
  if (!resolved) {
    throw new PetugasAktifRequiredError(
      `Pilih kader yang bertugas di ${expectedModule} hari ini terlebih dahulu sebelum menyimpan data.`,
    );
  }
  return resolved;
}

/**
 * Mengambil status petugas aktif + daftar seluruh kader AKTIF + saran Rolling Tugas hari ini.
 */
export async function getPetugasAktifOptions(
  module: PetugasDeskModule,
): Promise<PetugasAktifOptionsResult> {
  const tanggalWib = getTodayWibDateString();

  const [activeKaderRows, formasiAktif, petugasAktif] = await Promise.all([
    prisma.kader.findMany({
      where: { status_keaktifan_kader: status_keaktifan_kader.AKTIF },
      select: {
        id: true,
        nama_kader: true,
        kategori_kader: true,
        rt_rw: true,
        jabatan: true,
        urutan_tampil: true,
      },
      orderBy: [{ kategori_kader: "asc" }, { nama_kader: "asc" }],
    }),
    getFormasiAktif().catch(() => []),
    verifyAndResolvePetugasAktif(module),
  ]);

  const activeIdSet = new Set(activeKaderRows.map((k) => k.id));

  // Cari saran kader dari formasi Rolling Tugas hari ini untuk meja terkait
  const matchingSlot = formasiAktif.find(
    (item) =>
      item.tugas === module &&
      typeof item.kader_id === "number" &&
      activeIdSet.has(item.kader_id),
  );

  const suggestedKaderId = matchingSlot?.kader_id ?? null;

  return {
    module,
    tanggalWib,
    petugasAktif,
    suggestedKaderId,
    suggestedSource: suggestedKaderId !== null ? "rolling_tugas" : null,
    kaderOptions: activeKaderRows,
  };
}

/**
 * Mengambil nama asli Bidan dari tabel `bidan` dengan fallback aman.
 */
export async function resolveNamaBidanAktif(
  fallbackName?: string | null,
): Promise<string> {
  const bidan = await prisma.bidan.findFirst({
    select: { nama_bidan: true },
    orderBy: { id: "asc" },
  });

  const fromDb = bidan?.nama_bidan?.trim();
  if (fromDb) return fromDb.slice(0, 100);

  const fallback = fallbackName?.trim();
  if (fallback) return fallback.slice(0, 100);

  return "Bidan";
}

export { getTodayWibDateString, PETUGAS_REQUIRED_CODE };
