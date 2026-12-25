/**
 * Zod Schemas — Jadwal Posyandu
 *
 * Implementasi validasi frontend & backend per _Spesifik/Bidan_Layanan.md §3, §3.4, §3.9
 * dan _Global/02.md §12, §16.6, §17.1.
 *
 * Ketentuan:
 * - tanggal: DATE, tidak boleh past dates (wajib >= hari ini di Asia/Jakarta) (§3.4.1, §3.9, 12.3).
 * - hari: ENUM, diekstrak otomatis dari tanggal, read-only (§3.4.2, 12.2).
 * - jam_buka & jam_tutup: TIME, dari Spinner Time Picker (§3.4.3, 12.4, 12.5).
 * - jam_tutup wajib lebih besar dari jam_buka (§3.4.3, §3.9, 12.5).
 * - Jika tanggal sama dengan hari ini di Asia/Jakarta, jam_buka wajib belum terlewati (§3.9).
 * - rw: format dua digit dinamis "01" hingga "99" (validasi RW aktif di server).
 */

import { z } from "zod";
import { DEFAULT_RW_CODES, RW_CODE_REGEX } from "@/lib/wilayah-config";

export const RW_SASARAN_VALUES = DEFAULT_RW_CODES;
export type RwSasaran = string;

export const HARI_OPERASIONAL_VALUES = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
] as const;
export type HariOperasional = (typeof HARI_OPERASIONAL_VALUES)[number];

/**
 * Mendapatkan string tanggal hari ini (YYYY-MM-DD) dalam zona waktu resmi Asia/Jakarta.
 */
export function getTodayJakartaDateString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/**
 * Mendapatkan total menit waktu saat ini (0–1439) dalam zona waktu resmi Asia/Jakarta.
 */
export function getCurrentJakartaTimeMinutes(): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date());

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

/**
 * Mengonversi format "HH:mm" ke total menit dari awal hari.
 */
export function timeStringToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/**
 * Validasi RW Sasaran Posyandu dinamis (kode 2 digit "01" – "99").
 * Keaktifan RW terhadap master `wilayah_rw` divalidasi di layer server.
 */
export const rwJadwalSchema = z
  .string({ required_error: "Wilayah RW wajib dipilih." })
  .trim()
  .regex(
    RW_CODE_REGEX,
    "Wilayah RW harus berupa kode 2 digit yang valid (01–99).",
  );

/**
 * Skema dasar data jadwal posyandu tanpa refine.
 */
const baseJadwalPosyanduSchema = z.object({
  tanggal: z
    .string()
    .min(1, "Tanggal kegiatan wajib diisi.")
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal tidak valid (YYYY-MM-DD)."),
  jam_buka: z
    .string()
    .min(1, "Jam Buka wajib diisi.")
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Format Jam Buka harus HH:mm (24 jam)."),
  jam_tutup: z
    .string()
    .min(1, "Jam Tutup wajib diisi.")
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Format Jam Tutup harus HH:mm (24 jam)."),
  rw: rwJadwalSchema,
});

/**
 * Skema validasi untuk Tambah Jadwal Posyandu (§3.4, §3.9).
 */
export const createJadwalPosyanduSchema = baseJadwalPosyanduSchema
  .refine(
    (data) => {
      const todayJakarta = getTodayJakartaDateString();
      return data.tanggal >= todayJakarta;
    },
    {
      message: "Tanggal kegiatan tidak boleh merupakan tanggal yang sudah berlalu (past date).",
      path: ["tanggal"],
    }
  )
  .refine(
    (data) => {
      const bukaMin = timeStringToMinutes(data.jam_buka);
      const tutupMin = timeStringToMinutes(data.jam_tutup);
      return tutupMin > bukaMin;
    },
    {
      message: "Jam Tutup wajib lebih besar daripada Jam Buka.",
      path: ["jam_tutup"],
    }
  )
  .refine(
    (data) => {
      const todayJakarta = getTodayJakartaDateString();
      if (data.tanggal === todayJakarta) {
        const bukaMin = timeStringToMinutes(data.jam_buka);
        const currentMin = getCurrentJakartaTimeMinutes();
        return bukaMin > currentMin;
      }
      return true;
    },
    {
      message: "Untuk jadwal hari ini, Jam Buka wajib berada pada waktu yang belum terlewati.",
      path: ["jam_buka"],
    }
  );

export type CreateJadwalPosyanduInput = z.infer<typeof createJadwalPosyanduSchema>;

/**
 * Skema validasi untuk Edit/Update Jadwal Posyandu (§3.4, §3.9).
 */
export const updateJadwalPosyanduSchema = baseJadwalPosyanduSchema
  .extend({
    id: z.number().int().positive("ID jadwal tidak valid."),
  })
  .refine(
    (data) => {
      const todayJakarta = getTodayJakartaDateString();
      return data.tanggal >= todayJakarta;
    },
    {
      message: "Tanggal kegiatan tidak boleh merupakan tanggal yang sudah berlalu (past date).",
      path: ["tanggal"],
    }
  )
  .refine(
    (data) => {
      const bukaMin = timeStringToMinutes(data.jam_buka);
      const tutupMin = timeStringToMinutes(data.jam_tutup);
      return tutupMin > bukaMin;
    },
    {
      message: "Jam Tutup wajib lebih besar daripada Jam Buka.",
      path: ["jam_tutup"],
    }
  )
  .refine(
    (data) => {
      const todayJakarta = getTodayJakartaDateString();
      if (data.tanggal === todayJakarta) {
        const bukaMin = timeStringToMinutes(data.jam_buka);
        const currentMin = getCurrentJakartaTimeMinutes();
        return bukaMin > currentMin;
      }
      return true;
    },
    {
      message: "Untuk jadwal hari ini, Jam Buka wajib berada pada waktu yang belum terlewati.",
      path: ["jam_buka"],
    }
  );

export type UpdateJadwalPosyanduInput = z.infer<typeof updateJadwalPosyanduSchema>;

/**
 * Tipe representasi jadwal posyandu untuk konsumsi UI modul Bidan & Landing Page.
 */
export interface JadwalPosyanduItem {
  id: number;
  hari: string;
  tanggalRaw: string; // YYYY-MM-DD
  tanggalFormatted: string; // misal "15 September 2026"
  jamBuka: string; // HH:mm
  jamTutup: string; // HH:mm
  jamOperasional: string; // "08:00 - 11:30 WIB"
  rw: string; // kode 2 digit dinamis, mis. "01", "06", dst.
  isToday: boolean;
  createdAt?: string;
}
