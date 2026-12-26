/**
 * Helper murni pemformatan identitas petugas kader / Bidan.
 * Aman diimpor oleh Server Component, Route Handler, maupun Client Component.
 */

const JAKARTA_TIME_ZONE = "Asia/Jakarta";

export type PetugasDeskModule =
  | "Meja Pendaftaran"
  | "Meja Kluster 2"
  | "Meja Kluster 3";

export const PETUGAS_DESK_MODULES: readonly PetugasDeskModule[] = [
  "Meja Pendaftaran",
  "Meja Kluster 2",
  "Meja Kluster 3",
] as const;

export const PETUGAS_REQUIRED_CODE = "PETUGAS_REQUIRED" as const;

export interface PetugasAktifClientInfo {
  module: PetugasDeskModule;
  kaderId: number;
  namaSnapshot: string;
  tanggalWib: string;
  dipilihPada: string;
  kategoriKader?: string;
  rtRw?: string;
}

export interface KaderPetugasOption {
  id: number;
  nama_kader: string;
  kategori_kader: string;
  rt_rw: string;
  jabatan: string;
  urutan_tampil: number;
}

/**
 * Mengembalikan tanggal operasional hari ini dalam zona waktu Asia/Jakarta (YYYY-MM-DD).
 */
export function getTodayWibDateString(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: JAKARTA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${year}-${month}-${day}`;
}

/**
 * Mengekstrak label RW ringkas dari format RT/RW (mis. "01/03" -> "RW 03").
 */
export function formatRwBadgeLabel(rtRw: string | null | undefined): string {
  if (!rtRw) return "-";
  const trimmed = rtRw.trim();
  if (!trimmed) return "-";
  const rawRw = trimmed.includes("/") ? trimmed.split("/")[1] : trimmed;
  if (!rawRw) return trimmed;
  const digits = rawRw.replace(/^RW\s*/i, "").trim();
  if (/^\d+$/.test(digits)) {
    return `RW ${digits.padStart(2, "0")}`;
  }
  return `RW ${digits}`;
}

/**
 * Mengekstrak badge kategori pendek ("K2" atau "K3") dari kategori_kader.
 */
export function formatKategoriKaderBadge(kategori: string | null | undefined): string {
  if (!kategori) return "K2";
  if (kategori.toUpperCase().includes("K3")) return "K3";
  if (kategori.toUpperCase().includes("K2")) return "K2";
  return kategori;
}

/**
 * Memformat tanggal & jam WIB ringkas: "DD/MM/YYYY HH:mm WIB".
 */
export function formatWaktuWibRingkas(
  isoOrDate: string | Date | null | undefined,
): string | null {
  if (!isoOrDate) return null;
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return null;

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: JAKARTA_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    hourCycle: "h23",
  }).formatToParts(d);

  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const day = pick("day");
  const month = pick("month");
  const year = pick("year");
  const hour = pick("hour");
  const minute = pick("minute");

  if (!day || !month || !year || !hour || !minute) return null;
  return `${day}/${month}/${year} ${hour}:${minute} WIB`;
}

/**
 * Memformat ringkasan "Terakhir diubah oleh":
 * "Nama Petugas (Meja Kluster 2) • DD/MM/YYYY HH:mm WIB"
 * Mengembalikan null apabila catatan belum pernah diedit.
 */
export function formatTerakhirDiubah(
  pengeditNama: string | null | undefined,
  pengeditModul: string | null | undefined,
  diperbaruiPada: string | Date | null | undefined,
): string | null {
  const nama = pengeditNama?.trim() || "";
  const modul = pengeditModul?.trim() || "";
  const waktu = formatWaktuWibRingkas(diperbaruiPada);

  if (!nama && !waktu) return null;

  const actorPart = nama
    ? modul
      ? `${nama} (${modul})`
      : nama
    : modul || "Petugas";

  if (waktu) {
    return `${actorPart} • ${waktu}`;
  }
  return actorPart;
}

/**
 * Mengecek apakah string tanggal berbentuk YYYY-MM-DD yang valid.
 */
export function isValidDateYmd(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
