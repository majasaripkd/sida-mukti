import type { StatusUsia } from "@/lib/skrining";

/**
 * Konfigurasi Canonical & Helper Murni — Status Usia (Tahap 1 & Tahap 2)
 *
 * Aman diimpor oleh Server Component, Route Handler, maupun Client Component.
 *
 * Tahap 2 (membuka seluruh batas usia termasuk lintas-form/kluster):
 *   - Seluruh transisi berantai dapat diedit (kecuali Lansia batas atas yang terbuka):
 *       · Bayi ↔ Balita ↔ Apras (satuan bulan)
 *       · Apras (bulan) ↔ Anak (tahun) — wajib kelipatan 12 bulan dikurangi 1 (mis. 59, 71, 83 bln)
 *       · Anak ↔ Remaja (satuan tahun)
 *       · Remaja ↔ Dewasa (satuan tahun) — menggeser ambang Form Dewasa/Lansia & Form Kesehatan Jiwa
 *       · Dewasa ↔ Lansia (satuan tahun) — menggeser batas atas Status Medis (< X thn) & ambang SKILAS/AKS (≥ X thn)
 *   - Batas bawah Status Medis tetap minimal 10 tahun (atau batas bawah Remaja jika > 10 tahun).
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
  /** null hanya berlaku untuk kategori terbuka paling atas (Lansia ≥ X tahun). */
  batas_atas: number | null;
  kelompok_form: KelompokFormStatusUsia;
  kluster: "K2" | "K3";
  /** True bila batas_atas boleh diubah pada Tahap 1 (dipertahankan untuk kompatibilitas). */
  editable_tahap_1: boolean;
  /** True bila batas_atas boleh diubah pada Tahap 2 (lintas-form dibuka). */
  editable_tahap_2?: boolean;
}

export interface AmbangUsiaTurunan {
  bayiMaxBulan: number;
  balitaMinBulan: number;
  balitaMaxBulan: number;
  aprasMinBulan: number;
  aprasMaxBulan: number;
  anakMinTahun: number;
  anakMaxTahun: number;
  remajaMinTahun: number;
  remajaMaxTahun: number;
  dewasaMinTahun: number;
  dewasaMaxTahun: number;
  lansiaMinTahun: number;
  /** Minimal 10 tahun secara medis, atau batas bawah Remaja jika disetel > 10. */
  statusMedisMinTahun: number;
  /** Tepat 1 tahun di bawah batas bawah Lansia (< lansiaMinTahun). */
  statusMedisMaxTahun: number;
}

export interface PerubahanLintasFormInfo {
  ada_perubahan_lintas_form: boolean;
  apras_ke_anak: boolean;
  remaja_ke_dewasa: boolean;
  dewasa_ke_lansia: boolean;
  label_batas_berubah: string[];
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
  lintas_form?: boolean;
}

export interface AturanStatusUsiaValidationResult {
  valid: boolean;
  errors: string[];
}

export interface StatusUsiaLabels {
  aturan: AturanStatusUsiaItem[];
  ambang: AmbangUsiaTurunan;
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
  dewasaShort: string;
  dewasaLong: string;
  lansiaShort: string;
  lansiaLong: string;
  statusMedisRangeLong: string;
  statusMedisRangeShort: string;
  bayiBalitaAprasDesc: string;
  anakRemajaDesc: string;
  dewasaLansiaDesc: string;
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

/** Batas terkunci default canonical (dipakai sebagai fallback & batas bawah medis). */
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

/** Kategori yang batas atasnya merupakan transisi lintas-form / lintas-kluster. */
export const CROSS_FORM_UPPER_BOUND_CODES: ReadonlySet<KodeStatusUsia> = new Set([
  "Apras",
  "Remaja",
  "Dewasa",
]);

/** Batas wajar Tahap 2 agar seluruh kategori tetap valid secara domain Posyandu. */
export const TAHAP_2_LIMITS = {
  APRAS_MIN_BULAN_UPPER: 23, // minimal 24 bln (2 thn) untuk ruang Bayi+Balita+Apras
  APRAS_MAX_BULAN_UPPER: 119, // maksimal 120 bln (10 thn)
  MAX_TAHUN_UPPER: 119,
  MIN_STATUS_MEDIS_MEDIS_MUTLAK: 10,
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
    editable_tahap_2: true,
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
    editable_tahap_2: true,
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
    editable_tahap_2: true,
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
    editable_tahap_2: true,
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
    editable_tahap_2: true,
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
    editable_tahap_2: true,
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
    editable_tahap_2: false,
  }),
]);

export const EDITABLE_KODE_TAHAP_1: ReadonlySet<KodeStatusUsia> = new Set([
  "Bayi",
  "Balita",
  "Anak",
]);

export const EDITABLE_KODE_TAHAP_2: ReadonlySet<KodeStatusUsia> = new Set([
  "Bayi",
  "Balita",
  "Apras",
  "Anak",
  "Remaja",
  "Dewasa",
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
  for (const def of DEFAULT_ATURAN_STATUS_USIA) {
    if (!map[def.kode]) {
      map[def.kode] = def;
    }
  }
  return map;
}

/**
 * Menghitung seluruh ambang usia turunan (termasuk ambang lintas-form, Status Medis,
 * Kesehatan Jiwa, SKILAS, dan AKS) dari 7 aturan aktif.
 */
export function getAmbangUsia(
  rules?: readonly AturanStatusUsiaItem[] | null,
): AmbangUsiaTurunan {
  const map = getAturanMap(rules);
  const bayiMaxBulan = map.Bayi.batas_atas ?? 11;
  const balitaMinBulan = map.Balita.batas_bawah;
  const balitaMaxBulan = map.Balita.batas_atas ?? 59;
  const aprasMinBulan = map.Apras.batas_bawah;
  const aprasMaxBulan = map.Apras.batas_atas ?? 71;
  const anakMinTahun = map.Anak.batas_bawah;
  const anakMaxTahun = map.Anak.batas_atas ?? 9;
  const remajaMinTahun = map.Remaja.batas_bawah;
  const remajaMaxTahun = map.Remaja.batas_atas ?? 17;
  const dewasaMinTahun = map.Dewasa.batas_bawah;
  const dewasaMaxTahun = map.Dewasa.batas_atas ?? 59;
  const lansiaMinTahun = map.Lansia.batas_bawah;

  // Batas bawah Status Medis tetap minimal 10 tahun secara medis,
  // kecuali batas bawah Remaja dinaikkan melebihi 10 tahun.
  const statusMedisMinTahun = Math.max(
    TAHAP_2_LIMITS.MIN_STATUS_MEDIS_MEDIS_MUTLAK,
    remajaMinTahun,
  );
  // Batas atas Status Medis mengikuti batas bawah Lansia (< lansiaMinTahun).
  const statusMedisMaxTahun = Math.max(statusMedisMinTahun, lansiaMinTahun - 1);

  return {
    bayiMaxBulan,
    balitaMinBulan,
    balitaMaxBulan,
    aprasMinBulan,
    aprasMaxBulan,
    anakMinTahun,
    anakMaxTahun,
    remajaMinTahun,
    remajaMaxTahun,
    dewasaMinTahun,
    dewasaMaxTahun,
    lansiaMinTahun,
    statusMedisMinTahun,
    statusMedisMaxTahun,
  };
}

/**
 * Validasi struktur dasar 7 kategori berurutan & kesinambungan penuh (dipakai Tahap 2).
 *   - Bayi mulai di 0 bulan
 *   - Balita = Bayi.max + 1; Apras = Balita.max + 1
 *   - Transisi Apras (bulan) ↔ Anak (tahun): (Apras.max + 1) % 12 === 0 DAN Anak.min === (Apras.max + 1) / 12
 *   - Remaja = Anak.max + 1; Dewasa = Remaja.max + 1; Lansia = Dewasa.max + 1
 *   - Lansia.batas_atas === null
 *   - Rentang Status Medis efektif tidak kosong (max(10, Remaja.min) <= Dewasa.max)
 */
export function validateAturanStatusUsia(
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
      errors.push(`Urutan kategori ke-${i + 1} harus '${expectedKode}'.`);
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

  // Kebijakan wajib Tahap 2: batas atas Apras harus kelipatan 12 bulan dikurangi 1 (mis. 59, 71, 83)
  if ((apras.batas_atas! + 1) % 12 !== 0) {
    errors.push(
      `Batas atas Apras (${apras.batas_atas} bln) wajib kelipatan 12 bulan dikurangi 1 (mis. 59, 71, 83 bulan) agar tersambung mulus ke satuan Tahun.`,
    );
  } else {
    const expectedAnakMin = (apras.batas_atas! + 1) / 12;
    if (anak.batas_bawah !== expectedAnakMin) {
      errors.push(
        `Batas bawah Anak (${anak.batas_bawah} thn) harus tepat ${expectedAnakMin} tahun sesuai batas atas Apras (${apras.batas_atas} bln).`,
      );
    }
  }

  if (apras.batas_atas! > TAHAP_2_LIMITS.APRAS_MAX_BULAN_UPPER) {
    errors.push(
      `Batas atas Apras maksimal ${TAHAP_2_LIMITS.APRAS_MAX_BULAN_UPPER} bulan (10 tahun).`,
    );
  }

  if (remaja.batas_bawah !== anak.batas_atas! + 1) {
    errors.push(
      `Batas bawah Remaja (${remaja.batas_bawah} thn) harus tepat setelah batas atas Anak (${anak.batas_atas} thn) agar tidak ada celah atau tumpang tindih.`,
    );
  }
  if (dewasa.batas_bawah !== remaja.batas_atas! + 1) {
    errors.push(
      `Batas bawah Dewasa (${dewasa.batas_bawah} thn) harus tepat setelah batas atas Remaja (${remaja.batas_atas} thn) agar tidak ada celah atau tumpang tindih.`,
    );
  }
  if (lansia.batas_bawah !== dewasa.batas_atas! + 1) {
    errors.push(
      `Batas bawah Lansia (${lansia.batas_bawah} thn) harus tepat setelah batas atas Dewasa (${dewasa.batas_atas} thn) agar tidak ada celah atau tumpang tindih.`,
    );
  }

  const effectiveStatusMedisMin = Math.max(
    TAHAP_2_LIMITS.MIN_STATUS_MEDIS_MEDIS_MUTLAK,
    remaja.batas_bawah,
  );
  if (effectiveStatusMedisMin >= lansia.batas_bawah) {
    errors.push(
      `Rentang Status Medis tidak valid: batas bawah Status Medis (${effectiveStatusMedisMin} thn) harus lebih kecil dari batas bawah Lansia (${lansia.batas_bawah} thn).`,
    );
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Validasi ketat Tahap 1 (dipertahankan untuk kompatibilitas pengujian lama).
 */
export function validateAturanStatusUsiaTahap1(
  rules: readonly AturanStatusUsiaItem[],
): AturanStatusUsiaValidationResult {
  const base = validateAturanStatusUsia(rules);
  if (!base.valid) return base;

  const errors: string[] = [];
  const map = getAturanMap(rules);

  if (map.Apras.batas_atas !== TAHAP_1_LOCKED_BOUNDS.APRAS_MAX_BULAN) {
    errors.push(
      `Pada Tahap 1, batas atas Apras wajib tetap ${TAHAP_1_LOCKED_BOUNDS.APRAS_MAX_BULAN} bulan (batas transisi lintas-form dikunci).`,
    );
  }
  if (map.Anak.batas_bawah !== TAHAP_1_LOCKED_BOUNDS.ANAK_MIN_TAHUN) {
    errors.push(
      `Pada Tahap 1, batas bawah Anak wajib tetap ${TAHAP_1_LOCKED_BOUNDS.ANAK_MIN_TAHUN} tahun (batas transisi lintas-form dikunci).`,
    );
  }
  if (map.Remaja.batas_atas !== TAHAP_1_LOCKED_BOUNDS.REMAJA_MAX_TAHUN) {
    errors.push(
      `Pada Tahap 1, batas atas Remaja wajib tetap ${TAHAP_1_LOCKED_BOUNDS.REMAJA_MAX_TAHUN} tahun (batas transisi lintas-kluster dikunci).`,
    );
  }
  if (
    map.Dewasa.batas_bawah !== TAHAP_1_LOCKED_BOUNDS.DEWASA_MIN_TAHUN ||
    map.Dewasa.batas_atas !== TAHAP_1_LOCKED_BOUNDS.DEWASA_MAX_TAHUN
  ) {
    errors.push(
      "Pada Tahap 1, rentang Dewasa wajib tetap 18–59 tahun (dibuka pada Tahap 2).",
    );
  }
  if (
    map.Lansia.batas_bawah !== TAHAP_1_LOCKED_BOUNDS.LANSIA_MIN_TAHUN ||
    map.Lansia.batas_atas !== null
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
 * Mengembalikan rentang nilai min/max (serta step bila kelipatan khusus) untuk
 * input `batas_atas` pada Tahap 2.
 */
export function getBatasAtasAllowedRange(
  rules: readonly AturanStatusUsiaItem[],
  kode: KodeStatusUsia,
): { min: number; max: number; step?: number } | null {
  const map = getAturanMap(rules);
  if (kode === "Bayi") {
    const balitaMax = map.Balita.batas_atas ?? 59;
    return {
      min: TAHAP_1_LOCKED_BOUNDS.BAYI_MIN_BULAN,
      max: Math.max(TAHAP_1_LOCKED_BOUNDS.BAYI_MIN_BULAN, balitaMax - 1),
    };
  }
  if (kode === "Balita") {
    const bayiMax = map.Bayi.batas_atas ?? 11;
    const aprasMax = map.Apras.batas_atas ?? 71;
    return {
      min: bayiMax + 1,
      max: Math.max(bayiMax + 1, aprasMax - 1),
    };
  }
  if (kode === "Apras") {
    const balitaMax = map.Balita.batas_atas ?? 59;
    const anakMax = map.Anak.batas_atas ?? 9;
    // Batas bawah Apras min harus >= balita.batas_bawah + 1, bulatkan naik ke kelipatan 12 - 1
    const rawMin = Math.max(TAHAP_2_LIMITS.APRAS_MIN_BULAN_UPPER, balitaMax + 1);
    const min = Math.ceil((rawMin + 1) / 12) * 12 - 1;
    // Batas atas Apras tidak boleh mendorong Anak.batas_bawah melewati Anak.batas_atas
    const rawMax = Math.min(TAHAP_2_LIMITS.APRAS_MAX_BULAN_UPPER, anakMax * 12 - 1);
    const max = Math.floor((rawMax + 1) / 12) * 12 - 1;
    return {
      min,
      max: Math.max(min, max),
      step: 12,
    };
  }
  if (kode === "Anak") {
    const remajaMax = map.Remaja.batas_atas ?? 17;
    return {
      min: map.Anak.batas_bawah,
      max: Math.max(map.Anak.batas_bawah, remajaMax - 1),
    };
  }
  if (kode === "Remaja") {
    const dewasaMax = map.Dewasa.batas_atas ?? 59;
    return {
      min: map.Remaja.batas_bawah,
      max: Math.max(map.Remaja.batas_bawah, dewasaMax - 1),
    };
  }
  if (kode === "Dewasa") {
    const minStatusMedis = Math.max(
      TAHAP_2_LIMITS.MIN_STATUS_MEDIS_MEDIS_MUTLAK,
      map.Remaja.batas_bawah,
    );
    return {
      min: Math.max(map.Dewasa.batas_bawah, minStatusMedis),
      max: TAHAP_2_LIMITS.MAX_TAHUN_UPPER,
    };
  }
  return null;
}

/**
 * Menerapkan perubahan berantai Tahap 2 (intra-form dan lintas-form):
 *   - Bayi → menggeser batas bawah Balita (+1)
 *   - Balita → menggeser batas bawah Apras (+1)
 *   - Apras → memperbarui batas atas Apras dan (bila kelipatan 12 - 1) menggeser batas bawah Anak
 *   - Anak → menggeser batas bawah Remaja (+1)
 *   - Remaja → menggeser batas bawah Dewasa (+1)
 *   - Dewasa → menggeser batas bawah Lansia (+1)
 *
 * Catatan: Untuk Apras, bila pengguna mengetik angka yang belum kelipatan 12 - 1,
 * nilai tetap disimpan apa adanya di draft agar validator langsung menampilkan pesan
 * peringatan yang jelas dan tombol Simpan dinonaktifkan.
 */
export function applyBatasAtasDraft(
  rules: readonly AturanStatusUsiaItem[],
  kode: KodeStatusUsia,
  nextBatasAtas: number,
  options?: { snapAprasToMultiple12?: boolean },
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
    const maxBayi = Math.max(0, (balita.batas_atas ?? 59) - 1);
    const clamped = Math.max(0, Math.min(maxBayi, parsed));
    bayi.batas_atas = clamped;
    balita.batas_bawah = clamped + 1;
    return next;
  }

  if (kode === "Balita") {
    const bayi = next[idxMap.get("Bayi")!]!;
    const balita = next[idxMap.get("Balita")!]!;
    const apras = next[idxMap.get("Apras")!]!;
    const minBalita = (bayi.batas_atas ?? 11) + 1;
    const maxBalita = Math.max(minBalita, (apras.batas_atas ?? 71) - 1);
    const clamped = Math.max(minBalita, Math.min(maxBalita, parsed));
    balita.batas_atas = clamped;
    apras.batas_bawah = clamped + 1;
    return next;
  }

  if (kode === "Apras") {
    const apras = next[idxMap.get("Apras")!]!;
    const anak = next[idxMap.get("Anak")!]!;
    let target = parsed;
    if (options?.snapAprasToMultiple12) {
      const range = getBatasAtasAllowedRange(next, "Apras");
      if (range) {
        const snapped = Math.round((parsed + 1) / 12) * 12 - 1;
        target = Math.max(range.min, Math.min(range.max, snapped));
      }
    }
    apras.batas_atas = Math.max(0, target);
    if ((apras.batas_atas + 1) % 12 === 0) {
      anak.batas_bawah = (apras.batas_atas + 1) / 12;
    }
    return next;
  }

  if (kode === "Anak") {
    const anak = next[idxMap.get("Anak")!]!;
    const remaja = next[idxMap.get("Remaja")!]!;
    const maxAnak = Math.max(anak.batas_bawah, (remaja.batas_atas ?? 17) - 1);
    const clamped = Math.max(anak.batas_bawah, Math.min(maxAnak, parsed));
    anak.batas_atas = clamped;
    remaja.batas_bawah = clamped + 1;
    return next;
  }

  if (kode === "Remaja") {
    const remaja = next[idxMap.get("Remaja")!]!;
    const dewasa = next[idxMap.get("Dewasa")!]!;
    const maxRemaja = Math.max(remaja.batas_bawah, (dewasa.batas_atas ?? 59) - 1);
    const clamped = Math.max(remaja.batas_bawah, Math.min(maxRemaja, parsed));
    remaja.batas_atas = clamped;
    dewasa.batas_bawah = clamped + 1;
    return next;
  }

  if (kode === "Dewasa") {
    const remaja = next[idxMap.get("Remaja")!]!;
    const dewasa = next[idxMap.get("Dewasa")!]!;
    const lansia = next[idxMap.get("Lansia")!]!;
    const minStatusMedis = Math.max(
      TAHAP_2_LIMITS.MIN_STATUS_MEDIS_MEDIS_MUTLAK,
      remaja.batas_bawah,
    );
    const minDewasa = Math.max(dewasa.batas_bawah, minStatusMedis);
    const clamped = Math.max(
      minDewasa,
      Math.min(TAHAP_2_LIMITS.MAX_TAHUN_UPPER, parsed),
    );
    dewasa.batas_atas = clamped;
    lansia.batas_bawah = clamped + 1;
    return next;
  }

  return next;
}

/**
 * Mendeteksi apakah terdapat perubahan pada batas transisi lintas-form / lintas-kluster:
 *   - Apras ↔ Anak (K2 Bulan → K2 Tahun)
 *   - Remaja ↔ Dewasa (K2 → K3, Form KJ & Dewasa/Lansia)
 *   - Dewasa ↔ Lansia (Status Medis atas, Form SKILAS & AKS)
 */
export function detectPerubahanLintasForm(
  before: readonly AturanStatusUsiaItem[],
  after: readonly AturanStatusUsiaItem[],
): PerubahanLintasFormInfo {
  const b = getAturanMap(before);
  const a = getAturanMap(after);

  const apras_ke_anak =
    b.Apras.batas_atas !== a.Apras.batas_atas ||
    b.Anak.batas_bawah !== a.Anak.batas_bawah;
  const remaja_ke_dewasa =
    b.Remaja.batas_atas !== a.Remaja.batas_atas ||
    b.Dewasa.batas_bawah !== a.Dewasa.batas_bawah;
  const dewasa_ke_lansia =
    b.Dewasa.batas_atas !== a.Dewasa.batas_atas ||
    b.Lansia.batas_bawah !== a.Lansia.batas_bawah;

  const label_batas_berubah: string[] = [];
  if (apras_ke_anak) {
    label_batas_berubah.push(
      `Apras ↔ Anak (${b.Apras.batas_atas} bln/${b.Anak.batas_bawah} thn → ${a.Apras.batas_atas} bln/${a.Anak.batas_bawah} thn)`,
    );
  }
  if (remaja_ke_dewasa) {
    label_batas_berubah.push(
      `Remaja ↔ Dewasa (${b.Remaja.batas_atas}/${b.Dewasa.batas_bawah} thn → ${a.Remaja.batas_atas}/${a.Dewasa.batas_bawah} thn)`,
    );
  }
  if (dewasa_ke_lansia) {
    label_batas_berubah.push(
      `Dewasa ↔ Lansia (${b.Dewasa.batas_atas}/${b.Lansia.batas_bawah} thn → ${a.Dewasa.batas_atas}/${a.Lansia.batas_bawah} thn)`,
    );
  }

  return {
    ada_perubahan_lintas_form:
      apras_ke_anak || remaja_ke_dewasa || dewasa_ke_lansia,
    apras_ke_anak,
    remaja_ke_dewasa,
    dewasa_ke_lansia,
    label_batas_berubah,
  };
}

/**
 * Menyusun 7 aturan canonical dari array row database (validasi Tahap 2),
 * dengan fallback aman ke aturan default canonical bila tidak lengkap/invalid.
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
      batas_atas:
        dbRow.batas_atas === null || dbRow.batas_atas === undefined
          ? null
          : Number(dbRow.batas_atas),
    };
  });

  const validation = validateAturanStatusUsia(candidate);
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
    const gte =
      style === "ascii" || style === "ascii-short" || style === "ascii-title"
        ? ">="
        : "≥";
    return `${gte} ${rule.batas_bawah} ${unit}`;
  }

  if (rule.batas_bawah === rule.batas_atas) {
    return `${rule.batas_bawah} ${unit}`;
  }

  const sep =
    style === "ascii-title"
      ? " - "
      : style === "ascii" || style === "ascii-short"
        ? "-"
        : "–";
  return `${rule.batas_bawah}${sep}${rule.batas_atas} ${unit}`;
}

/**
 * Menghasilkan seluruh label & ambang turunan dinamis dari aturan aktif.
 */
export function buildStatusUsiaLabels(
  rules?: readonly AturanStatusUsiaItem[] | null,
): StatusUsiaLabels {
  const normalized =
    rules && rules.length === URUTAN_STATUS_USIA.length
      ? cloneAturanStatusUsia(rules)
      : cloneDefaultAturanStatusUsia();
  const map = getAturanMap(normalized);
  const ambang = getAmbangUsia(normalized);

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

  const dewasaShort = formatRentangUsia(map.Dewasa, "short");
  const dewasaLong = formatRentangUsia(map.Dewasa, "long");
  const lansiaShort = formatRentangUsia(map.Lansia, "short");
  const lansiaLong = formatRentangUsia(map.Lansia, "long");

  const statusMedisRangeLong = `${ambang.statusMedisMinTahun}–${ambang.statusMedisMaxTahun} tahun`;
  const statusMedisRangeShort = `${ambang.statusMedisMinTahun}–${ambang.statusMedisMaxTahun} thn`;

  const bayiBalitaAprasDesc = `Mencakup Sasaran Gabungan Bayi (${formatRentangUsia(map.Bayi, "ascii-short")}), Balita (${formatRentangUsia(map.Balita, "ascii-short")}), Apras (${formatRentangUsia(map.Apras, "ascii-short")})`;
  const anakRemajaDesc = `Mencakup sasaran usia ${formatRentangUsia(map.Anak, "ascii")} dan ${formatRentangUsia(map.Remaja, "ascii")} serta skrining kesehatan`;
  const dewasaLansiaDesc = `Mencakup Usia Dewasa (${dewasaShort}), Lansia (${lansiaShort}), PUMA/PPOK, SKILAS, AKS, & Kesehatan Jiwa (≥ ${ambang.dewasaMinTahun} thn)`;

  return {
    aturan: normalized,
    ambang,
    sasaranRangeLong,
    sasaranRangeShort,
    bayiAscii,
    bayiLong,
    bayiShort,
    balitaAprasAscii,
    balitaAprasLong,
    balitaAprasShort,
    aprasMaxBulan: ambang.aprasMaxBulan,
    anakShort,
    anakLong,
    anakTitleRange,
    remajaShort,
    remajaLong,
    remajaTitleRange,
    dewasaShort,
    dewasaLong,
    lansiaShort,
    lansiaLong,
    statusMedisRangeLong,
    statusMedisRangeShort,
    bayiBalitaAprasDesc,
    anakRemajaDesc,
    dewasaLansiaDesc,
  };
}

/**
 * Menghasilkan daftar opsi dropdown filter sasaran secara dinamis.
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
      const isCross =
        (kode === "Apras" && prev.batas_atas !== next.batas_atas) ||
        (kode === "Anak" && prev.batas_bawah !== next.batas_bawah) ||
        (kode === "Remaja" && prev.batas_atas !== next.batas_atas) ||
        (kode === "Dewasa" &&
          (prev.batas_bawah !== next.batas_bawah ||
            prev.batas_atas !== next.batas_atas)) ||
        (kode === "Lansia" && prev.batas_bawah !== next.batas_bawah);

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
        lintas_form: isCross,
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
