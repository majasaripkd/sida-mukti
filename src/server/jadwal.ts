import "server-only";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { clearBerandaStatsCache } from "@/server/beranda";
import {
  createJadwalPosyanduSchema,
  updateJadwalPosyanduSchema,
  getTodayJakartaDateString,
  type CreateJadwalPosyanduInput,
  type UpdateJadwalPosyanduInput,
  type JadwalPosyanduItem,
  type HariOperasional,
} from "@/lib/validations/schema";
import { hari_operasional } from "@prisma/client";
import { assertRwSelectable } from "@/server/wilayah";

const BULAN_INDONESIA = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const HARI_MAP_TO_ENUM: Record<HariOperasional, hari_operasional> = {
  Senin: hari_operasional.SENIN,
  Selasa: hari_operasional.SELASA,
  Rabu: hari_operasional.RABU,
  Kamis: hari_operasional.KAMIS,
  Jumat: hari_operasional.JUMAT,
  Sabtu: hari_operasional.SABTU,
  Minggu: hari_operasional.MINGGU,
};

const ENUM_MAP_TO_HARI: Record<hari_operasional, HariOperasional> = {
  [hari_operasional.SENIN]: "Senin",
  [hari_operasional.SELASA]: "Selasa",
  [hari_operasional.RABU]: "Rabu",
  [hari_operasional.KAMIS]: "Kamis",
  [hari_operasional.JUMAT]: "Jumat",
  [hari_operasional.SABTU]: "Sabtu",
  [hari_operasional.MINGGU]: "Minggu",
};

/**
 * Mengekstrak nama hari dalam bahasa Indonesia ("Senin" .. "Minggu")
 * dari string tanggal "YYYY-MM-DD" (§3.4.2, _Global/02.md §12.2).
 */
export function extractHariFromTanggal(tanggalStr: string): HariOperasional {
  const [year, month, day] = tanggalStr.split("-").map(Number);
  // Gunakan jam 12 siang UTC untuk menghindari pergeseran akibat timezone saat konversi hari
  const date = new Date(Date.UTC(year ?? 2026, (month ?? 1) - 1, day ?? 1, 12, 0, 0));
  const rawDay = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    timeZone: "Asia/Jakarta",
  }).format(date);

  const capitalized = rawDay.charAt(0).toUpperCase() + rawDay.slice(1).toLowerCase();
  const validList: HariOperasional[] = [
    "Senin",
    "Selasa",
    "Rabu",
    "Kamis",
    "Jumat",
    "Sabtu",
    "Minggu",
  ];

  const match = validList.find((h) => h.toLowerCase() === capitalized.toLowerCase());
  return match ?? "Senin";
}

/**
 * Format tanggal ke format Indonesia: "15 September 2026".
 */
export function formatIndonesianDate(date: Date | string): string {
  const d = new Date(date);
  const day = d.getUTCDate();
  const month = BULAN_INDONESIA[d.getUTCMonth()] ?? "";
  const year = d.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

/**
 * Format waktu jam:menit (HH:mm) dari Date objek @db.Time.
 */
export function formatTimeHHmm(timeInput: Date | string): string {
  if (timeInput instanceof Date) {
    const hours = String(timeInput.getUTCHours()).padStart(2, "0");
    const minutes = String(timeInput.getUTCMinutes()).padStart(2, "0");
    return `${hours}:${minutes}`;
  }
  if (typeof timeInput === "string") {
    const match = timeInput.match(/(\d{2}):(\d{2})/);
    if (match && match[1] && match[2]) {
      return `${match[1]}:${match[2]}`;
    }
  }
  return "00:00";
}

/**
 * Format tanggal ke ISO YYYY-MM-DD.
 */
export function formatDateToIsoString(date: Date | string): string {
  const d = new Date(date);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Auto-delete jadwal kedaluwarsa (§3.8, _Global/02.md §12.3, §16.5, §17.2).
 * Jadwal yang telah melewati batas operasional ("tanggal" + "jam_tutup" < now Asia/Jakarta)
 * dihapus secara otomatis dari basis data.
 */
export async function cleanupExpiredJadwal(): Promise<number> {
  try {
    const result = await prisma.$executeRaw`
      DELETE FROM "jadwal_posyandu"
      WHERE ("tanggal" + "jam_tutup") < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')
    `;
    return Number(result);
  } catch (error) {
    console.error("Error executing auto-delete for expired jadwal_posyandu:", error);
    return 0;
  }
}

/**
 * Mengambil seluruh jadwal posyandu aktif (§3.1, §3.2, §3.7).
 *
 * Aturan Pengurutan Otomatis Canonical (§3.7):
 * ORDER BY "tanggal" ASC, "jam_buka" ASC, "created_at" ASC
 */
export async function getJadwalPosyanduList(): Promise<JadwalPosyanduItem[]> {
  // 1. Eksekusi pembersihan otomatis jadwal kedaluwarsa sebelum query (§3.8)
  await cleanupExpiredJadwal();

  // 2. Query jadwal aktif dengan pengurutan canonical
  const todayJakarta = getTodayJakartaDateString();

  const rows = await prisma.jadwal_posyandu.findMany({
    orderBy: [
      { tanggal: "asc" },
      { jam_buka: "asc" },
      { created_at: "asc" },
    ],
  });

  return rows.map((r) => {
    const tanggalRaw = formatDateToIsoString(r.tanggal);
    const jamBuka = formatTimeHHmm(r.jam_buka);
    const jamTutup = formatTimeHHmm(r.jam_tutup);
    const hariDisplay = ENUM_MAP_TO_HARI[r.hari] ?? String(r.hari);

    return {
      id: r.id,
      hari: hariDisplay,
      tanggalRaw,
      tanggalFormatted: formatIndonesianDate(r.tanggal),
      jamBuka,
      jamTutup,
      jamOperasional: `${jamBuka} - ${jamTutup} WIB`,
      rw: r.rw,
      isToday: tanggalRaw === todayJakarta,
      createdAt: r.created_at.toISOString(),
    };
  });
}

/**
 * Menambahkan tepat 1 jadwal baru ke basis data (§3.3, §3.4, §3.6, §3.9).
 */
export async function createJadwalPosyandu(
  input: CreateJadwalPosyanduInput
): Promise<JadwalPosyanduItem> {
  // Validasi Zod Backend Enforcement (§3.9, _Global/02.md §16.6)
  const validated = createJadwalPosyanduSchema.parse(input);
  await assertRwSelectable(validated.rw);

  // Ekstraksi otomatis field hari dari input tanggal kegiatan (§3.4.2, 12.2)
  const hari = extractHariFromTanggal(validated.tanggal);
  const hariEnum = HARI_MAP_TO_ENUM[hari];

  // Siapkan objek Date untuk field @db.Date dan @db.Time
  const tanggalDate = new Date(`${validated.tanggal}T00:00:00.000Z`);
  const jamBukaDate = new Date(`1970-01-01T${validated.jam_buka}:00.000Z`);
  const jamTutupDate = new Date(`1970-01-01T${validated.jam_tutup}:00.000Z`);

  const created = await prisma.jadwal_posyandu.create({
    data: {
      hari: hariEnum,
      tanggal: tanggalDate,
      jam_buka: jamBukaDate,
      jam_tutup: jamTutupDate,
      rw: validated.rw,
    },
  });

  // Bersihkan cache in-memory beranda & revalidasi cache Next.js
  clearBerandaStatsCache();
  try {
    revalidatePath("/");
    revalidatePath("/bidan/layanan");
    revalidatePath("/bidan/layanan/jadwal-posyandu");
  } catch (err) {
    console.warn("revalidatePath skipped in current context:", err);
  }

  const tanggalRaw = formatDateToIsoString(created.tanggal);
  const jamBuka = formatTimeHHmm(created.jam_buka);
  const jamTutup = formatTimeHHmm(created.jam_tutup);

  return {
    id: created.id,
    hari,
    tanggalRaw,
    tanggalFormatted: formatIndonesianDate(created.tanggal),
    jamBuka,
    jamTutup,
    jamOperasional: `${jamBuka} - ${jamTutup} WIB`,
    rw: created.rw,
    isToday: tanggalRaw === getTodayJakartaDateString(),
    createdAt: created.created_at.toISOString(),
  };
}

/**
 * Memperbarui data jadwal posyandu (§3.4, §3.6, §3.9).
 */
export async function updateJadwalPosyandu(
  id: number,
  input: Omit<UpdateJadwalPosyanduInput, "id">
): Promise<JadwalPosyanduItem> {
  // Validasi Zod Backend Enforcement
  const validated = updateJadwalPosyanduSchema.parse({ ...input, id });

  const existing = await prisma.jadwal_posyandu.findUnique({
    where: { id },
  });

  if (!existing) {
    throw new Error(`Data jadwal posyandu dengan ID ${id} tidak ditemukan.`);
  }
  await assertRwSelectable(validated.rw, { allowExisting: existing.rw });

  const hari = extractHariFromTanggal(validated.tanggal);
  const hariEnum = HARI_MAP_TO_ENUM[hari];

  const tanggalDate = new Date(`${validated.tanggal}T00:00:00.000Z`);
  const jamBukaDate = new Date(`1970-01-01T${validated.jam_buka}:00.000Z`);
  const jamTutupDate = new Date(`1970-01-01T${validated.jam_tutup}:00.000Z`);

  const updated = await prisma.jadwal_posyandu.update({
    where: { id },
    data: {
      hari: hariEnum,
      tanggal: tanggalDate,
      jam_buka: jamBukaDate,
      jam_tutup: jamTutupDate,
      rw: validated.rw,
    },
  });

  clearBerandaStatsCache();
  try {
    revalidatePath("/");
    revalidatePath("/bidan/layanan");
    revalidatePath("/bidan/layanan/jadwal-posyandu");
  } catch (err) {
    console.warn("revalidatePath skipped in current context:", err);
  }

  const tanggalRaw = formatDateToIsoString(updated.tanggal);
  const jamBuka = formatTimeHHmm(updated.jam_buka);
  const jamTutup = formatTimeHHmm(updated.jam_tutup);

  return {
    id: updated.id,
    hari,
    tanggalRaw,
    tanggalFormatted: formatIndonesianDate(updated.tanggal),
    jamBuka,
    jamTutup,
    jamOperasional: `${jamBuka} - ${jamTutup} WIB`,
    rw: updated.rw,
    isToday: tanggalRaw === getTodayJakartaDateString(),
    createdAt: updated.created_at.toISOString(),
  };
}

/**
 * Menghapus data jadwal posyandu (§3.2, §3.6).
 */
export async function deleteJadwalPosyandu(id: number): Promise<{ id: number }> {
  const existing = await prisma.jadwal_posyandu.findUnique({
    where: { id },
  });

  if (!existing) {
    throw new Error(`Data jadwal posyandu dengan ID ${id} tidak ditemukan.`);
  }

  await prisma.jadwal_posyandu.delete({
    where: { id },
  });

  clearBerandaStatsCache();
  try {
    revalidatePath("/");
    revalidatePath("/bidan/layanan");
    revalidatePath("/bidan/layanan/jadwal-posyandu");
  } catch (err) {
    console.warn("revalidatePath skipped in current context:", err);
  }

  return { id };
}
