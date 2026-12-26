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
 * Memformat tanggal & jam WIB lengkap hingga detik: "DD/MM/YYYY HH:mm:ss WIB".
 * Digunakan sebagai tooltip (title) agar urutan waktu pada menit yang sama dapat diverifikasi.
 */
export function formatWaktuWibLengkap(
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
    second: "2-digit",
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
  const second = pick("second");

  if (!day || !month || !year || !hour || !minute || !second) return null;
  return `${day}/${month}/${year} ${hour}:${minute}:${second} WIB`;
}

/**
 * Mengurai timestamp menjadi epoch milidetik secara aman.
 * Apabila nilai kosong atau menghasilkan NaN, dikembalikan 0.
 */
export function parseTimeOrZero(
  isoOrDate: string | Date | null | undefined,
): number {
  if (!isoOrDate) return 0;
  const ms =
    typeof isoOrDate === "string" ? Date.parse(isoOrDate) : isoOrDate.getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * Membandingkan dua timestamp secara aman dengan nilai invalid selalu di posisi paling bawah,
 * baik untuk urutan ascending maupun descending.
 */
export function compareTimestampSafe(
  a: string | Date | null | undefined,
  b: string | Date | null | undefined,
  dir: "asc" | "desc",
): number {
  const aValid =
    a !== null &&
    a !== undefined &&
    !Number.isNaN(typeof a === "string" ? Date.parse(a) : a.getTime());
  const bValid =
    b !== null &&
    b !== undefined &&
    !Number.isNaN(typeof b === "string" ? Date.parse(b) : b.getTime());

  if (!aValid && !bValid) return 0;
  if (!aValid) return 1;
  if (!bValid) return -1;

  const aMs = parseTimeOrZero(a);
  const bMs = parseTimeOrZero(b);
  return dir === "asc" ? aMs - bMs : bMs - aMs;
}

/**
 * Menggeser tanggal YYYY-MM-DD sebanyak deltaDays menggunakan kalender UTC murni
 * agar aman dari pergeseran zona waktu.
 */
export function shiftDateYmd(ymd: string, deltaDays: number): string {
  if (!isValidDateYmd(ymd)) return getTodayWibDateString();
  const [yStr, mStr, dStr] = ymd.split("-");
  const utc = Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr) + deltaDays);
  return new Date(utc).toISOString().slice(0, 10);
}

/**
 * Mengembalikan rentang tanggal awal–akhir bulan sebelumnya berdasarkan tanggal referensi YYYY-MM-DD.
 */
export function getPreviousMonthRangeWib(todayYmd: string): {
  startDate: string;
  endDate: string;
} {
  const ref = isValidDateYmd(todayYmd) ? todayYmd : getTodayWibDateString();
  const [yStr, mStr] = ref.split("-");
  const year = Number(yStr);
  const month = Number(mStr); // 1-12
  const firstOfPrev = new Date(Date.UTC(year, month - 2, 1));
  const lastOfPrev = new Date(Date.UTC(year, month - 1, 0));
  return {
    startDate: firstOfPrev.toISOString().slice(0, 10),
    endDate: lastOfPrev.toISOString().slice(0, 10),
  };
}

/**
 * Menormalisasi input filter RW menjadi label "RW XX" apabila numerik (mis. "3" -> "RW 03",
 * "rw 02" -> "RW 02"). Mengembalikan null apabila format tidak valid.
 */
export function normalizeNumericRwLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = /^(?:RW\s*)?(\d{1,3})$/i.exec(trimmed);
  if (!match || !match[1]) return null;
  const num = Number.parseInt(match[1], 10);
  if (!Number.isFinite(num) || num < 0) return null;
  return `RW ${String(num).padStart(2, "0")}`;
}

/**
 * Membandingkan label RW secara numerik (mis. RW 01 < RW 02 < RW 10).
 */
export function compareRwLabels(a: string, b: string): number {
  const aMatch = /^RW\s*(\d+)$/i.exec(a.trim());
  const bMatch = /^RW\s*(\d+)$/i.exec(b.trim());
  if (aMatch?.[1] && bMatch?.[1]) {
    const diff = Number.parseInt(aMatch[1], 10) - Number.parseInt(bMatch[1], 10);
    if (diff !== 0) return diff;
  } else if (aMatch?.[1]) {
    return -1;
  } else if (bMatch?.[1]) {
    return 1;
  }
  return a.localeCompare(b, "id");
}

export type RekapPetugasSortField =
  | "terakhirBertugas"
  | "totalAksi"
  | "jumlahPendaftaran"
  | "jumlahSkriningDicatat"
  | "jumlahEdit"
  | "nama";

export type RekapPetugasSortDir = "asc" | "desc";

export interface RekapPetugasSortable {
  nama: string;
  jumlahPendaftaran: number;
  jumlahSkriningDicatat: number;
  jumlahEdit: number;
  totalAksi: number;
  terakhirBertugas: string;
}

/**
 * Pembanding deterministik untuk mengurutkan ringkasan per kader/petugas.
 * Nilai timestamp tidak valid selalu diletakkan di urutan paling bawah.
 */
export function compareRekapPetugas(
  a: RekapPetugasSortable,
  b: RekapPetugasSortable,
  sortField: RekapPetugasSortField,
  sortDir: RekapPetugasSortDir,
): number {
  if (sortField === "terakhirBertugas") {
    const timeDiff = compareTimestampSafe(
      a.terakhirBertugas,
      b.terakhirBertugas,
      sortDir,
    );
    if (timeDiff !== 0) return timeDiff;
    if (b.totalAksi !== a.totalAksi) return b.totalAksi - a.totalAksi;
    return a.nama.localeCompare(b.nama, "id");
  }

  if (sortField === "nama") {
    const nameDiff =
      sortDir === "asc"
        ? a.nama.localeCompare(b.nama, "id")
        : b.nama.localeCompare(a.nama, "id");
    if (nameDiff !== 0) return nameDiff;
    return compareTimestampSafe(
      a.terakhirBertugas,
      b.terakhirBertugas,
      "desc",
    );
  }

  const primaryDiff =
    sortDir === "asc" ? a[sortField] - b[sortField] : b[sortField] - a[sortField];
  if (primaryDiff !== 0) return primaryDiff;

  const timeDiff = compareTimestampSafe(
    a.terakhirBertugas,
    b.terakhirBertugas,
    "desc",
  );
  if (timeDiff !== 0) return timeDiff;

  return a.nama.localeCompare(b.nama, "id");
}

/**
 * Mengecek apakah string tanggal berbentuk YYYY-MM-DD yang valid.
 */
export function isValidDateYmd(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
