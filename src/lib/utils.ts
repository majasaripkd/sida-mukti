type ClassDictionary = Record<string, boolean | null | undefined>;

export type ClassValue =
  | ClassDictionary
  | ClassValue[]
  | boolean
  | null
  | number
  | string
  | undefined;

function collectClassNames(value: ClassValue): string[] {
  if (typeof value === "string" || typeof value === "number") {
    return [String(value)];
  }

  if (Array.isArray(value)) {
    return value.flatMap(collectClassNames);
  }

  if (value && typeof value === "object") {
    return Object.entries(value)
      .filter(([, enabled]) => Boolean(enabled))
      .map(([className]) => className);
  }

  return [];
}

/** The shared class-name helper used by shadcn/ui components. */
export function cn(...inputs: ClassValue[]): string {
  return inputs.flatMap(collectClassNames).join(" ");
}

/**
 * Memeriksa apakah tanggal kunjungan berada pada periode laporan lampau (bulan lalu atau sebelumnya).
 */
export function isRecordBulanLalu(tanggalKunjungan: string | Date | null | undefined): boolean {
  if (!tanggalKunjungan) return false;
  let visitYear: number;
  let visitMonth: number;

  const jakartaYm = (date: Date): { year: number; month: number } => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
    }).formatToParts(date);
    return {
      year: parseInt(parts.find((p) => p.type === "year")?.value ?? "0", 10),
      month: parseInt(parts.find((p) => p.type === "month")?.value ?? "1", 10) - 1,
    };
  };

  if (typeof tanggalKunjungan === "string") {
    const parts = tanggalKunjungan.split("-");
    const partYear = parts[0];
    const partMonth = parts[1];
    if (partYear && partMonth && /^\d{4}$/.test(partYear) && /^\d{2}/.test(partMonth)) {
      visitYear = parseInt(partYear, 10);
      visitMonth = parseInt(partMonth.slice(0, 2), 10) - 1; // 0-indexed
    } else {
      const d = new Date(tanggalKunjungan);
      if (Number.isNaN(d.getTime())) return false;
      const ym = jakartaYm(d);
      visitYear = ym.year;
      visitMonth = ym.month;
    }
  } else {
    if (Number.isNaN(tanggalKunjungan.getTime())) return false;
    const ym = jakartaYm(tanggalKunjungan);
    visitYear = ym.year;
    visitMonth = ym.month;
  }

  const nowYm = jakartaYm(new Date());
  return visitYear < nowYm.year || (visitYear === nowYm.year && visitMonth < nowYm.month);
}

/**
 * Memformat teks jenis kelamin agar konsisten dan ramah pengguna ("Laki-Laki" atau "Perempuan").
 * Mengubah format database mentah/enum seperti "LAKI_LAKI", "PEREMPUAN", dll.
 */
export function formatJenisKelamin(val: unknown): string {
  if (val === null || val === undefined) return "-";
  const str = String(val).trim();
  if (!str || str === "-" || str === "null" || str === "undefined") return "-";
  const upper = str.toUpperCase();
  if (
    upper === "PEREMPUAN" ||
    upper === "P" ||
    upper === "WANITA" ||
    upper === "FEMALE"
  ) {
    return "Perempuan";
  }
  if (
    upper === "LAKI_LAKI" ||
    upper === "LAKI-LAKI" ||
    upper === "LAKI LAKI" ||
    upper === "L" ||
    upper === "PRIA" ||
    upper === "MALE" ||
    upper.includes("LAKI")
  ) {
    return "Laki-Laki";
  }
  return str;
}

/**
 * Memformat teks status pernikahan agar konsisten dan ramah pengguna dalam format Title Case ("Belum Kawin", "Kawin", "Cerai Hidup", "Cerai Mati").
 * Mengubah format database mentah/enum seperti "BELUM_KAWIN", "KAWIN", "CERAI_HIDUP", "CERAI_MATI".
 */
export function formatStatusPernikahan(val: unknown): string {
  if (val === null || val === undefined) return "-";
  const str = String(val).trim();
  if (!str || str === "-" || str === "null" || str === "undefined") return "-";

  const upper = str.toUpperCase().replace(/\s+/g, "_");
  if (upper === "BELUM_KAWIN") return "Belum Kawin";
  if (upper === "KAWIN") return "Kawin";
  if (upper === "CERAI_HIDUP") return "Cerai Hidup";
  if (upper === "CERAI_MATI") return "Cerai Mati";

  // Fallback: ganti tanda garis bawah dengan spasi dan format ke Title Case
  return str
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/(?:^|\s)\S/g, (char) => char.toUpperCase());
}

/**
 * Mendapatkan string tanggal hari ini (YYYY-MM-DD) dalam zona waktu resmi Asia/Jakarta (WIB).
 */
export function getTodayJakartaDateString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}


