import type { StatusUsia } from "@/lib/skrining";

/**
 * Konfigurasi Canonical & Helper Murni — Status Usia (Tahap 1)
 *
 * Aman diimpor oleh Server Component, Route Handler, maupun Client Component.
 *
 * Tahap 1 (mode edit berantai intra-form — paling aman):
 *   - Dapat diedit:
 *       · Bayi ↔ Balita ↔ Apras (satuan bulan, total terkunci 0–71 bulan)
 *       · Anak ↔ Remaja (satuan tahun, total terkunci 6–17 tahun)
 *   - Dikunci sementara (dibuka pada Tahap 2):
 *       · Batas transisi lintas-form/kluster (6 tahun / 71 bulan, 18 tahun, 60 tahun)
 *       · Batas usia Status Medis (10–59 tahun)
 */

export type SatuanUsia = "bulan" | "tahun";

export type KodeStatusUsia = StatusUsia;

export type KelompokFormStatusUsia =
  | "K2_BAYI_BALITA_APRAS"
  | "K2_ANAK_REMAJA"
  | "K3_DEWASA_LANSIA";

export interface AturanStatusUsiaItem {
  kode: KodeStatusUsia;
  urutan: number;
  nama: string;
  satuan: SatuanUsia;
  batas_bawah: number;
  /** null hanya berlaku untuk kategori terbuka paling atas (Lansia ≥ 60 tahun). */
  batas_atas: number | null;
  kelompok_form: KelompokFormStatusUsia;
  kluster: "K2" | "K3";
  /** True bila batas_atas boleh diubah pada Tahap 1. */
  editable_tahap_1: boolean;
}

export interface AturanStatusUsiaChange {
  kode: KodeStatusUsia;
  nama: string;
  satuan: SatuanUsia;
  batas_bawah_lama: number;
  batas_atas_lama: number | null;
  batas_bawah_baru: number;
  batas_atas_baru: number | null;
  label_lama: string;
  label_baru: string;
}

export interface AturanStatusUsiaValidationResult {
  valid: boolean;
  errors: string[];
}

export interface StatusUsiaLabels {
  aturan: AturanStatusUsiaItem[];
  sasaranRangeLong: Record<KodeStatusUsia, string>;
  sasaranRangeShort: Record<KodeStatusUsia, string>;
  bayiAscii: string;
  bayiLong: string;
  bayiShort: string;
  balitaAprasAscii: string;
  balitaAprasLong: string;
  balitaAprasShort: string;
  aprasMaxBulan: number;
  anakShort: string;
  anakLong: string;
  anakTitleRange: string;
  remajaShort: string;
  remajaLong: string;
  remajaTitleRange: string;
  bayiBalitaAprasDesc: string;
  anakRemajaDesc: string;
}

export const URUTAN_STATUS_USIA: readonly KodeStatusUsia[] = [
  "Bayi",
  "Balita",
  "Apras",
  "Anak",
  "Remaja",
  "Dewasa",
  "Lansia",
] as const;

export const LABEL_KELOMPOK_FORM: Readonly<Record<KelompokFormStatusUsia, string>> = {
  K2_BAYI_BALITA_APRAS: "Form Bayi/Balita/Apras",
  K2_ANAK_REMAJA: "Form Anak/Remaja",
  K3_DEWASA_LANSIA: "Form Dewasa/Lansia",
};

/** Batas terkunci Tahap 1 (lintas-form & Status Medis). */
export const TAHAP_1_LOCKED_BOUNDS = {
  BAYI_MIN_BULAN: 0,
  APRAS_MAX_BULAN: 71,
  ANAK_MIN_TAHUN: 6,
  REMAJA_MAX_TAHUN: 17,
  DEWASA_MIN_TAHUN: 18,
  DEWASA_MAX_TAHUN: 59,
  LANSIA_MIN_TAHUN: 60,
  STATUS_MEDIS_MIN_TAHUN: 10,
  STATUS_MEDIS_MAX_TAHUN: 59,
} as const;

/** Default canonical Posyandu ILP (identik dengan aturan sistem existing). */
export const DEFAULT_ATURAN_STATUS_USIA: readonly AturanStatusUsiaItem[] = Object.freeze([
  Object.freeze({
    kode: "Bayi",
    urutan: 1,
    nama: "Bayi",
    satuan: "bulan",
    batas_bawah: 0,
    batas_atas: 11,
    kelompok_form: "K2_BAYI_BALITA_APRAS",
    kluster: "K2",
    editable_tahap_1: true,
  }),
  Object.freeze({
    kode: "Balita",
    urutan: 2,
    nama: "Balita",
    satuan: "bulan",
    batas_bawah: 12,
    batas_atas: 59,
    kelompok_form: "K2_BAYI_BALITA_APRAS",
    kluster: "K2",
    editable_tahap_1: true,
  }),
  Object.freeze({
    kode: "Apras",
    urutan: 3,
    nama: "Apras",
    satuan: "bulan",
    batas_bawah: 60,
    batas_atas: 71,
    kelompok_form: "K2_BAYI_BALITA_APRAS",
    kluster: "K2",
    editable_tahap_1: false,
  }),
  Object.freeze({
    kode: "Anak",
    urutan: 4,
    nama: "Anak",
    satuan: "tahun",
    batas_bawah: 6,
    batas_atas: 9,
    kelompok_form: "K2_ANAK_REMAJA",
    kluster: "K2",
    editable_tahap_1: true,
  }),
  Object.freeze({
    kode: "Remaja",
    urutan: 5,
    nama: "Remaja",
    satuan: "tahun",
    batas_bawah: 10,
    batas_atas: 17,
    kelompok_form: "K2_ANAK_REMAJA",
    kluster: "K2",
    editable_tahap_1: false,
  }),
  Object.freeze({
    kode: "Dewasa",
    urutan: 6,
    nama: "Dewasa",
    satuan: "tahun",
    batas_bawah: 18,
    batas_atas: 59,
    kelompok_form: "K3_DEWASA_LANSIA",
    kluster: "K3",
    editable_tahap_1: false,
  }),
  Object.freeze({
    kode: "Lansia",
    urutan: 7,
    nama: "Lansia",
    satuan: "tahun",
    batas_bawah: 60,
    batas_atas: null,
    kelompok_form: "K3_DEWASA_LANSIA",
    kluster: "K3",
    editable_tahap_1: false,
  }),
]);

export const EDITABLE_KODE_TAHAP_1: ReadonlySet<KodeStatusUsia> = new Set([
  "Bayi",
  "Balita",
  "Anak",
]);

/** Mengembalikan salinan mutable dari aturan default canonical. */
export function cloneDefaultAturanStatusUsia(): AturanStatusUsiaItem[] {
  return DEFAULT_ATURAN_STATUS_USIA.map((item) => ({ ...item }));
}

export function cloneAturanStatusUsia(
  rules: readonly AturanStatusUsiaItem[],
): AturanStatusUsiaItem[] {
  return rules.map((item) => ({ ...item }));
}

export function isKodeStatusUsia(value: unknown): value is KodeStatusUsia {
  return (
    typeof value === "string" &&
    (URUTAN_STATUS_USIA as readonly string[]).includes(value)
  );
}

/** Mengonversi array aturan menjadi map lookup cepat per kode. */
export function getAturanMap(
  rules?: readonly AturanStatusUsiaItem[] | null,
): Record<KodeStatusUsia, AturanStatusUsiaItem> {
  const source =
    rules && rules.length === URUTAN_STATUS_USIA.length
      ? rules
      : DEFAULT_ATURAN_STATUS_USIA;
  const map = {} as Record<KodeStatusUsia, AturanStatusUsiaItem>;
  for (const item of source) {
    map[item.kode] = item;
  }
  // Jamin tidak ada slot kosong meski caller mengirim data tidak lengkap
  for (const def of DEFAULT_ATURAN_STATUS_USIA) {
    if (!map[def.kode]) {
      map[def.kode] = def;
    }
  }
  return map;
}

/**
 * Validasi ketat aturan Status Usia untuk Tahap 1:
 *   - Tepat 7 kategori berurutan: Bayi, Balita, Apras, Anak, Remaja, Dewasa, Lansia
 *   - Tidak ada celah (gap), tidak ada tumpang tindih (overlap), dan tidak ada kategori kosong
 *   - Batas lintas-form (0 bln, 71 bln, 6 thn, 17 thn, 18–59 thn, ≥ 60 thn) wajib terkunci
 */
export function validateAturanStatusUsiaTahap1(
  rules: readonly AturanStatusUsiaItem[],
): AturanStatusUsiaValidationResult {
  const errors: string[] = [];

  if (!Array.isArray(rules) || rules.length !== URUTAN_STATUS_USIA.length) {
    return {
      valid: false,
      errors: ["Aturan status usia harus memuat tepat 7 kategori berurutan."],
    };
  }

  const byKode = new Map<string, AturanStatusUsiaItem>();
  for (let i = 0; i < URUTAN_STATUS_USIA.length; i++) {
    const expectedKode = URUTAN_STATUS_USIA[i]!;
    const item = rules[i];
    if (!item || item.kode !== expectedKode) {
      errors.push(
        `Urutan kategori ke-${i + 1} harus '${expectedKode}'.`,
      );
      continue;
    }
    if (!Number.isInteger(item.batas_bawah) || item.batas_bawah < 0) {
      errors.push(`Batas bawah '${item.kode}' harus berupa bilangan bulat ≥ 0.`);
    }
    if (item.kode !== "Lansia") {
      if (item.batas_atas === null || !Number.isInteger(item.batas_atas)) {
        errors.push(`Batas atas '${item.kode}' harus berupa bilangan bulat.`);
      } else if (item.batas_atas < item.batas_bawah) {
        errors.push(
          `Batas atas '${item.kode}' (${item.batas_atas}) tidak boleh lebih kecil dari batas bawah (${item.batas_bawah}).`,
        );
      }
    } else if (item.batas_atas !== null) {
      errors.push("Batas atas 'Lansia' harus bersifat terbuka (tanpa batas atas).");
    }
    byKode.set(item.kode, item);
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const bayi = byKode.get("Bayi")!;
  const balita = byKode.get("Balita")!;
  const apras = byKode.get("Apras")!;
  const anak = byKode.get("Anak")!;
  const remaja = byKode.get("Remaja")!;
  const dewasa = byKode.get("Dewasa")!;
  const lansia = byKode.get("Lansia")!;

  // ── Kelompok K2: Bayi ↔ Balita ↔ Apras (0–71 bulan) ──
  if (bayi.batas_bawah !== TAHAP_1_LOCKED_BOUNDS.BAYI_MIN_BULAN) {
    errors.push("Batas bawah Bayi wajib tetap 0 bulan.");
  }
  if (balita.batas_bawah !== bayi.batas_atas! + 1) {
    errors.push(
      `Batas bawah Balita (${balita.batas_bawah} bln) harus tepat setelah batas atas Bayi (${bayi.batas_atas} bln) agar tidak ada celah atau tumpang tindih.`,
    );
  }
  if (apras.batas_bawah !== balita.batas_atas! + 1) {
    errors.push(
      `Batas bawah Apras (${apras.batas_bawah} bln) harus tepat setelah batas atas Balita (${balita.batas_atas} bln) agar tidak ada celah atau tumpang tindih.`,
    );
  }
  if (apras.batas_atas !== TAHAP_1_LOCKED_BOUNDS.APRAS_MAX_BULAN) {
    errors.push(
      `Pada Tahap 1, batas atas Apras wajib tetap ${TAHAP_1_LOCKED_BOUNDS.APRAS_MAX_BULAN} bulan (batas transisi lintas-form dikunci).`,
    );
  }

  // ── Kelompok K2: Anak ↔ Remaja (6–17 tahun) ──
  if (anak.batas_bawah !== TAHAP_1_LOCKED_BOUNDS.ANAK_MIN_TAHUN) {
    errors.push(
      `Pada Tahap 1, batas bawah Anak wajib tetap ${TAHAP_1_LOCKED_BOUNDS.ANAK_MIN_TAHUN} tahun (batas transisi lintas-form dikunci).`,
    );
  }
  if (remaja.batas_bawah !== anak.batas_atas! + 1) {
    errors.push(
      `Batas bawah Remaja (${remaja.batas_bawah} thn) harus tepat setelah batas atas Anak (${anak.batas_atas} thn) agar tidak ada celah atau tumpang tindih.`,
    );
  }
  if (remaja.batas_atas !== TAHAP_1_LOCKED_BOUNDS.REMAJA_MAX_TAHUN) {
    errors.push(
      `Pada Tahap 1, batas atas Remaja wajib tetap ${TAHAP_1_LOCKED_BOUNDS.REMAJA_MAX_TAHUN} tahun (batas transisi lintas-kluster dikunci).`,
    );
  }

  // ── Kelompok K3: Dewasa (18–59 tahun) & Lansia (≥ 60 tahun) ──
  if (
    dewasa.batas_bawah !== TAHAP_1_LOCKED_BOUNDS.DEWASA_MIN_TAHUN ||
    dewasa.batas_atas !== TAHAP_1_LOCKED_BOUNDS.DEWASA_MAX_TAHUN
  ) {
    errors.push(
      "Pada Tahap 1, rentang Dewasa wajib tetap 18–59 tahun (dibuka pada Tahap 2).",
    );
  }
  if (
    lansia.batas_bawah !== TAHAP_1_LOCKED_BOUNDS.LANSIA_MIN_TAHUN ||
    lansia.batas_atas !== null
  ) {
    errors.push(
      "Pada Tahap 1, rentang Lansia wajib tetap ≥ 60 tahun (dibuka pada Tahap 2).",
    );
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Mengembalikan rentang nilai min/max yang diizinkan untuk input `batas_atas`
 * suatu kategori pada Tahap 1 agar selalu kontinu tanpa celah/tumpang tindih.
 */
export function getBatasAtasAllowedRange(
  rules: readonly AturanStatusUsiaItem[],
  kode: KodeStatusUsia,
): { min: number; max: number } | null {
  const map = getAturanMap(rules);
  if (kode === "Bayi") {
    const balitaMax = map.Balita.batas_atas ?? 59;
    return {
      min: TAHAP_1_LOCKED_BOUNDS.BAYI_MIN_BULAN,
      max: Math.max(TAHAP_1_LOCKED_BOUNDS.BAYI_MIN_BULAN, Math.min(69, balitaMax - 1)),
    };
  }
  if (kode === "Balita") {
    const bayiMax = map.Bayi.batas_atas ?? 11;
    return {
      min: Math.min(70, bayiMax + 1),
      max: TAHAP_1_LOCKED_BOUNDS.APRAS_MAX_BULAN - 1, // Apras minimal 1 bulan (71–71)
    };
  }
  if (kode === "Anak") {
    return {
      min: TAHAP_1_LOCKED_BOUNDS.ANAK_MIN_TAHUN,
      max: TAHAP_1_LOCKED_BOUNDS.REMAJA_MAX_TAHUN - 1, // Remaja minimal 1 tahun (17–17)
    };
  }
  return null;
}

/**
 * Menerapkan perubahan berantai intra-form pada draft Tahap 1:
 *   - Mengubah batas atas Bayi otomatis menggeser batas bawah Balita (+1)
 *   - Mengubah batas atas Balita otomatis menggeser batas bawah Apras (+1)
 *   - Mengubah batas atas Anak otomatis menggeser batas bawah Remaja (+1)
 */
export function applyBatasAtasDraft(
  rules: readonly AturanStatusUsiaItem[],
  kode: KodeStatusUsia,
  nextBatasAtas: number,
): AturanStatusUsiaItem[] {
  const next = cloneAturanStatusUsia(rules);
  const idxMap = new Map<KodeStatusUsia, number>();
  next.forEach((item, idx) => idxMap.set(item.kode, idx));

  const parsed = Math.trunc(nextBatasAtas);
  if (!Number.isFinite(parsed)) {
    return next;
  }

  if (kode === "Bayi") {
    const bayi = next[idxMap.get("Bayi")!]!;
    const balita = next[idxMap.get("Balita")!]!;
    const maxBayi = Math.max(0, Math.min(69, (balita.batas_atas ?? 59) - 1));
    const clamped = Math.max(0, Math.min(maxBayi, parsed));
    bayi.batas_atas = clamped;
    balita.batas_bawah = clamped + 1;
    return next;
  }

  if (kode === "Balita") {
    const bayi = next[idxMap.get("Bayi")!]!;
    const balita = next[idxMap.get("Balita")!]!;
    const apras = next[idxMap.get("Apras")!]!;
    const minBalita = Math.min(70, (bayi.batas_atas ?? 11) + 1);
    const maxBalita = TAHAP_1_LOCKED_BOUNDS.APRAS_MAX_BULAN - 1;
    const clamped = Math.max(minBalita, Math.min(maxBalita, parsed));
    balita.batas_atas = clamped;
    apras.batas_bawah = clamped + 1;
    return next;
  }

  if (kode === "Anak") {
    const anak = next[idxMap.get("Anak")!]!;
    const remaja = next[idxMap.get("Remaja")!]!;
    const clamped = Math.max(
      TAHAP_1_LOCKED_BOUNDS.ANAK_MIN_TAHUN,
      Math.min(TAHAP_1_LOCKED_BOUNDS.REMAJA_MAX_TAHUN - 1, parsed),
    );
    anak.batas_atas = clamped;
    remaja.batas_bawah = clamped + 1;
    return next;
  }

  return next;
}

/**
 * Menyusun 7 aturan canonical Tahap 1 hanya dari payload batas atas
 * atau dari array 7 item database, dengan validasi & fallback aman.
 */
export function buildAturanFromRawRows(
  rows: Array<{
    kode: string;
    urutan?: number;
    nama?: string;
    satuan?: string;
    batas_bawah: number;
    batas_atas: number | null;
    kelompok_form?: string;
    kluster?: string;
  }> | null | undefined,
): AturanStatusUsiaItem[] {
  if (!Array.isArray(rows) || rows.length !== URUTAN_STATUS_USIA.length) {
    return cloneDefaultAturanStatusUsia();
  }

  const rowMap = new Map<string, (typeof rows)[number]>();
  for (const r of rows) {
    if (r && typeof r.kode === "string") {
      rowMap.set(r.kode, r);
    }
  }

  const candidate: AturanStatusUsiaItem[] = DEFAULT_ATURAN_STATUS_USIA.map((def) => {
    const dbRow = rowMap.get(def.kode);
    if (!dbRow) {
      return { ...def };
    }
    return {
      ...def,
      batas_bawah: Number(dbRow.batas_bawah),
      batas_atas: dbRow.batas_atas === null || dbRow.batas_atas === undefined
        ? null
        : Number(dbRow.batas_atas),
    };
  });

  const validation = validateAturanStatusUsiaTahap1(candidate);
  if (!validation.valid) {
    return cloneDefaultAturanStatusUsia();
  }

  return candidate;
}

export type FormatRentangStyle =
  | "long"
  | "short"
  | "ascii"
  | "ascii-short"
  | "ascii-title";

/**
 * Memformat label rentang usia satu sasaran secara dinamis.
 * Contoh default:
 *   - long        : "0–11 bulan", "6–9 tahun", "≥ 60 tahun"
 *   - short       : "0–11 bln", "6–9 thn", "≥ 60 thn"
 *   - ascii       : "0-11 bulan", "6-9 tahun", ">= 60 tahun"
 *   - ascii-short : "0-11 bln", "6-9 thn", ">= 60 thn"
 *   - ascii-title : "0 - 11 Bulan", "6 - 9 Tahun", ">= 60 Tahun"
 */
export function formatRentangUsia(
  rule: Pick<AturanStatusUsiaItem, "satuan" | "batas_bawah" | "batas_atas">,
  style: FormatRentangStyle = "long",
): string {
  const unit =
    style === "short" || style === "ascii-short"
      ? rule.satuan === "bulan"
        ? "bln"
        : "thn"
      : style === "ascii-title"
        ? rule.satuan === "bulan"
          ? "Bulan"
          : "Tahun"
        : rule.satuan;

  if (rule.batas_atas === null) {
    const gte = style === "ascii" || style === "ascii-short" || style === "ascii-title"
      ? ">="
      : "≥";
    return `${gte} ${rule.batas_bawah} ${unit}`;
  }

  if (rule.batas_bawah === rule.batas_atas) {
    return `${rule.batas_bawah} ${unit}`;
  }

  const sep = style === "ascii-title" ? " - " : style === "ascii" || style === "ascii-short" ? "-" : "–";
  return `${rule.batas_bawah}${sep}${rule.batas_atas} ${unit}`;
}

/**
 * Menghasilkan seluruh label turunan dinamis dari aturan aktif.
 * Siap diserialisasi ke Client Component maupun response API.
 */
export function buildStatusUsiaLabels(
  rules?: readonly AturanStatusUsiaItem[] | null,
): StatusUsiaLabels {
  const normalized =
    rules && rules.length === URUTAN_STATUS_USIA.length
      ? cloneAturanStatusUsia(rules)
      : cloneDefaultAturanStatusUsia();
  const map = getAturanMap(normalized);

  const sasaranRangeLong = {} as Record<KodeStatusUsia, string>;
  const sasaranRangeShort = {} as Record<KodeStatusUsia, string>;
  for (const kode of URUTAN_STATUS_USIA) {
    sasaranRangeLong[kode] = formatRentangUsia(map[kode], "long");
    sasaranRangeShort[kode] = formatRentangUsia(map[kode], "short");
  }

  const balitaAprasRule = {
    satuan: "bulan" as const,
    batas_bawah: map.Balita.batas_bawah,
    batas_atas: map.Apras.batas_atas,
  };

  const bayiAscii = formatRentangUsia(map.Bayi, "ascii");
  const bayiLong = formatRentangUsia(map.Bayi, "long");
  const bayiShort = formatRentangUsia(map.Bayi, "short");

  const balitaAprasAscii = formatRentangUsia(balitaAprasRule, "ascii");
  const balitaAprasLong = formatRentangUsia(balitaAprasRule, "long");
  const balitaAprasShort = formatRentangUsia(balitaAprasRule, "short");

  const anakShort = formatRentangUsia(map.Anak, "short");
  const anakLong = formatRentangUsia(map.Anak, "long");
  const anakTitleRange = formatRentangUsia(map.Anak, "ascii-title");

  const remajaShort = formatRentangUsia(map.Remaja, "short");
  const remajaLong = formatRentangUsia(map.Remaja, "long");
  const remajaTitleRange = formatRentangUsia(map.Remaja, "ascii-title");

  const bayiBalitaAprasDesc = `Mencakup Sasaran Gabungan Bayi (${formatRentangUsia(map.Bayi, "ascii-short")}), Balita (${formatRentangUsia(map.Balita, "ascii-short")}), Apras (${formatRentangUsia(map.Apras, "ascii-short")})`;
  const anakRemajaDesc = `Mencakup sasaran usia ${formatRentangUsia(map.Anak, "ascii")} dan ${formatRentangUsia(map.Remaja, "ascii")} serta skrining kesehatan`;

  return {
    aturan: normalized,
    sasaranRangeLong,
    sasaranRangeShort,
    bayiAscii,
    bayiLong,
    bayiShort,
    balitaAprasAscii,
    balitaAprasLong,
    balitaAprasShort,
    aprasMaxBulan: map.Apras.batas_atas ?? TAHAP_1_LOCKED_BOUNDS.APRAS_MAX_BULAN,
    anakShort,
    anakLong,
    anakTitleRange,
    remajaShort,
    remajaLong,
    remajaTitleRange,
    bayiBalitaAprasDesc,
    anakRemajaDesc,
  };
}

/**
 * Menghasilkan daftar opsi dropdown filter sasaran secara dinamis
 * (selaras dengan kontrak SASARAN_OPTIONS di area-pengelolaan.tsx).
 */
export function buildSasaranFilterOptions(
  rules?: readonly AturanStatusUsiaItem[] | null,
): Array<{ value: string; label: string }> {
  const labels = buildStatusUsiaLabels(rules);
  return [
    { value: "", label: "Semua Sasaran" },
    { value: "Bayi", label: `Bayi (${labels.sasaranRangeShort.Bayi})` },
    { value: "Balita", label: `Balita (${labels.sasaranRangeShort.Balita})` },
    { value: "Apras", label: `Apras (${labels.sasaranRangeShort.Apras})` },
    { value: "Anak", label: `Anak (${labels.sasaranRangeShort.Anak})` },
    { value: "Remaja", label: `Remaja (${labels.sasaranRangeShort.Remaja})` },
    { value: "Dewasa", label: `Dewasa (${labels.sasaranRangeShort.Dewasa})` },
    { value: "Lansia", label: `Lansia (${labels.sasaranRangeShort.Lansia})` },
    { value: "Ibu Hamil", label: "Ibu Hamil" },
    { value: "Ibu Nifas", label: "Ibu Nifas" },
    { value: "Ibu Menyusui", label: "Ibu Menyusui" },
  ];
}

/** Membandingkan dua set aturan dan menghasilkan ringkasan perbedaan. */
export function formatAturanChangesSummary(
  before: readonly AturanStatusUsiaItem[],
  after: readonly AturanStatusUsiaItem[],
): AturanStatusUsiaChange[] {
  const beforeMap = getAturanMap(before);
  const afterMap = getAturanMap(after);
  const changes: AturanStatusUsiaChange[] = [];

  for (const kode of URUTAN_STATUS_USIA) {
    const prev = beforeMap[kode];
    const next = afterMap[kode];
    if (
      prev.batas_bawah !== next.batas_bawah ||
      prev.batas_atas !== next.batas_atas
    ) {
      changes.push({
        kode,
        nama: next.nama,
        satuan: next.satuan,
        batas_bawah_lama: prev.batas_bawah,
        batas_atas_lama: prev.batas_atas,
        batas_bawah_baru: next.batas_bawah,
        batas_atas_baru: next.batas_atas,
        label_lama: formatRentangUsia(prev, "long"),
        label_baru: formatRentangUsia(next, "long"),
      });
    }
  }

  return changes;
}

/** Mengubah daftar perubahan menjadi teks ringkas untuk audit log. */
export function buildRingkasanPerubahanText(
  changes: readonly AturanStatusUsiaChange[],
): string {
  if (changes.length === 0) {
    return "Tidak ada perubahan rentang usia.";
  }
  return changes
    .map((c) => `${c.nama}: ${c.label_lama} → ${c.label_baru}`)
    .join("; ");
}
