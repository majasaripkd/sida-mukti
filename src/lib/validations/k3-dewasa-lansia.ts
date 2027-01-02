import { z } from "zod";
import { getCalendarDateInJakarta } from "@/lib/usia";

// ─── Konstanta Opsi Choice Chips — Data Riwayat dan Perilaku K3 ──────────────
// Sumber: K3_DewasaLansia.md §Identitas > Aturan Pengisian Data Riwayat dan Perilaku

export const RIWAYAT_KELUARGA_PENYAKIT_K3_OPTIONS = [
  "Hipertensi",
  "DM (Diabetes Melitus)",
  "Stroke",
  "Jantung",
  "Asma",
  "Kanker",
  "Kolesterol Tinggi",
] as const;

export type RiwayatKeluargaPenyakitK3Option =
  (typeof RIWAYAT_KELUARGA_PENYAKIT_K3_OPTIONS)[number];

export const RIWAYAT_DIRI_SENDIRI_K3_OPTIONS = [
  "Hipertensi",
  "DM (Diabetes Melitus)",
  "Stroke",
  "Jantung",
  "Asma",
  "Kanker",
  "Kolesterol Tinggi",
] as const;

export type RiwayatDiriSendiriK3Option =
  (typeof RIWAYAT_DIRI_SENDIRI_K3_OPTIONS)[number];

export const PERILAKU_BERISIKO_K3_OPTIONS = [
  "Merokok (YA/TIDAK)",
  "Konsumsi Tinggi Gula (YA/TIDAK)",
  "Konsumsi Tinggi Garam (YA/TIDAK)",
  "Konsumsi Tinggi Lemak (YA/TIDAK)",
] as const;

export type PerilakuBerisikoK3Option =
  (typeof PERILAKU_BERISIKO_K3_OPTIONS)[number];

// ─── Validasi Field Identitas Opsional ─────────────────────────────────────────
// (K3_DewasaLansia.md §Identitas)

/**
 * Validasi nomor HP:
 * - Ditarik otomatis dari tabel master_warga.
 * - Jika kosong, kader dapat melengkapi manual melalui textbox saat skrining.
 * - Regex numerik khusus ^[0-9]+$; modifier opsional/nullable;
 * - Konfigurasi Zod: .optional().or(z.literal('')) agar submit tidak terblokir bila kosong.
 * - Digunakan untuk mencegah hilangnya angka nol di depan nomor telepon.
 * - Maksimal 15 digit mengikuti batas master_warga.no_hp.
 */
export const noHpDewasaLansiaSchema = z
  .string()
  .regex(/^[0-9]+$/, "Nomor HP hanya boleh berisi karakter angka.")
  .max(15, "Panjang nomor HP maksimal 15 digit.")
  .optional()
  .or(z.literal(""));

export const namaAyahDewasaLansiaSchema = z
  .string()
  .max(100, "Nama Ayah maksimal 100 karakter.")
  .optional()
  .or(z.literal(""));

export const namaIbuDewasaLansiaSchema = z
  .string()
  .max(100, "Nama Ibu maksimal 100 karakter.")
  .optional()
  .or(z.literal(""));

/**
 * Validasi snapshot usia saat Simpan.
 * Nilai usia wajib dikunci/snapshotted sebagai data statis (hardcoded value)
 * di dalam field JSONB payload_jawaban pada tabel hasil_skrining.
 */
export const usiaSnapshotDewasaLansiaSchema = z
  .number({
    required_error: "Usia wajib tersedia untuk snapshot hasil skrining.",
    invalid_type_error: "Usia harus berupa bilangan bulat positif.",
  })
  .int("Usia harus berupa bilangan bulat.")
  .nonnegative("Usia tidak boleh bernilai negatif.");

// ─── Validasi Data 1x Manual Riwayat dan Perilaku ─────────────────────────────
// (K3_DewasaLansia.md §Identitas > Aturan Pengisian Data Riwayat dan Perilaku)

export const data1xRiwayatPerilakuK3Schema = z.object({
  riwayat_keluarga_penyakit: z
    .array(z.enum(RIWAYAT_KELUARGA_PENYAKIT_K3_OPTIONS))
    .default([]),
  riwayat_diri_sendiri: z
    .array(z.enum(RIWAYAT_DIRI_SENDIRI_K3_OPTIONS))
    .default([]),
  perilaku_berisiko_diri_sendiri: z
    .array(z.enum(PERILAKU_BERISIKO_K3_OPTIONS))
    .default([]),
});

export type Data1xRiwayatPerilakuK3Input = z.infer<
  typeof data1xRiwayatPerilakuK3Schema
>;

/**
 * Schema payload identitas untuk Form Skrining K3 Dewasa/Lansia.
 */
export const identitasDewasaLansiaPayloadSchema = z.object({
  usia: usiaSnapshotDewasaLansiaSchema,
  nama_ayah: namaAyahDewasaLansiaSchema,
  nama_ibu: namaIbuDewasaLansiaSchema,
  no_hp: noHpDewasaLansiaSchema,
  riwayat_keluarga_penyakit: z.array(z.string().max(100)).max(20).default([]),
  riwayat_diri_sendiri: z.array(z.string().max(100)).max(20).default([]),
  perilaku_berisiko_diri_sendiri: z.array(z.string().max(100)).max(20).default([]),
});

export type IdentitasDewasaLansiaPayloadInput = z.infer<
  typeof identitasDewasaLansiaPayloadSchema
>;

// ─── Section 1: Waktu ke Posyandu ─────────────────────────────────────────────
// (K3_DewasaLansia.md §Section 1)

/**
 * Validasi Section 1 Form Dewasa/Lansia:
 * 1. Waktu ke Posyandu
 *    - Diisi manual menggunakan Date picker.
 *    - Pada persistence, representasi UI dari riwayat_pendaftaran.waktu_daftar;
 *      nilai hasil_skrining.tanggal_kunjungan ditetapkan oleh backend dari
 *      riwayat_pendaftaran.waktu_daftar menggunakan timezone resmi aplikasi.
 *    - Format tanggal: tanggal/bulan/tahun.
 *    - Default nilai tanggal adalah hari ini (today).
 *    - Backend & Zod schema wajib melakukan validasi ketat.
 *    - Pengisian tanggal masa depan dilarang.
 *    - Nilai maksimum yang diperbolehkan adalah tanggal hari ini.
 */
export const section1DewasaLansiaSchema = z.object({
  waktu_ke_posyandu: z.coerce
    .date({
      required_error: "Waktu ke Posyandu wajib diisi.",
      invalid_type_error: "Format tanggal tidak valid.",
    })
    .refine(
      (d) => {
        const { year, month, day } = getCalendarDateInJakarta(new Date());
        const todayEnd = new Date(
          Date.UTC(year, month - 1, day, 23, 59, 59, 999) - 7 * 60 * 60 * 1000,
        );
        return d <= todayEnd;
      },
      {
        message: "Tanggal maksimum yang diperbolehkan adalah tanggal hari ini.",
      },
    ),
});

export const section1Schema = section1DewasaLansiaSchema;
export type Section1DewasaLansiaInput = z.infer<
  typeof section1DewasaLansiaSchema
>;
export type Section1Input = Section1DewasaLansiaInput;

// ─── Section 2: Antropometri (BB, TB, IMT) ────────────────────────────────────
// (K3_DewasaLansia.md §Section 2)

export const IMT_KLASIFIKASI_K3_OPTIONS = [
  "Sangat Kurus (SK)",
  "Kurus (K)",
  "Normal (N)",
  "Gemuk (G)",
  "Obesitas (O)",
] as const;

export type ImtKlasifikasiK3Option =
  (typeof IMT_KLASIFIKASI_K3_OPTIONS)[number];

/**
 * Mengklasifikasikan nilai IMT ke dalam 5 kategori standar Kemenkes/K3:
 * - Sangat Kurus (SK) : IMT < 17.0
 * - Kurus (K)        : 17.0 ≤ IMT < 18.5
 * - Normal (N)       : 18.5 ≤ IMT < 25.0
 * - Gemuk (G)        : 25.0 ≤ IMT < 27.0
 * - Obesitas (O)     : IMT ≥ 27.0
 * (K3_DewasaLansia.md §Section 2 poin 3)
 */
export function klasifikasiImtK3(imt: number): ImtKlasifikasiK3Option {
  if (imt < 17.0) return "Sangat Kurus (SK)";
  if (imt < 18.5) return "Kurus (K)";
  if (imt < 25.0) return "Normal (N)";
  if (imt < 27.0) return "Gemuk (G)";
  return "Obesitas (O)";
}

/**
 * Menghitung IMT secara otomatis dengan rumus:
 *   BB / (TB / 100)^2
 *
 * Ketentuan implementatif (K3_DewasaLansia.md §Section 2):
 * 1. Kalkulasi dilakukan setelah field Berat Badan terisi angka valid > 0
 *    dan field Tinggi Badan terisi angka valid > 0.
 * 2. Backend & fungsi wajib menerapkan batas minimum rasionalitas anatomis:
 *    - Berat Badan > 1 kg.
 *    - Tinggi Badan > 20 cm (sekaligus mencegah pembagian oleh nol).
 *    Validasi anatomis ini wajib dilewati SEBELUM rumus kalkulasi dieksekusi.
 * 3. Sanitasi input desimal awal untuk mencegah floating-point arithmetic error
 *    sebelum pembulatan hasil akhir IMT.
 * 4. Pembulatan (round) hingga maksimal 1 atau 2 angka di belakang koma
 *    menggunakan presisi desimal tanpa pembulatan integer prematur.
 * 5. Mengembalikan null apabila input belum lengkap, kosong, atau tidak memenuhi
 *    batas rasionalitas anatomis.
 */
export function hitungImtK3(
  bbInput: number | string | null | undefined,
  tbInput: number | string | null | undefined,
): number | null {
  if (
    bbInput === null ||
    bbInput === undefined ||
    tbInput === null ||
    tbInput === undefined
  ) {
    return null;
  }

  // Sanitasi input desimal awal (mengatasi pemisah koma atau titik dan spasi)
  const bbStr = String(bbInput).trim().replace(",", ".");
  const tbStr = String(tbInput).trim().replace(",", ".");

  if (!bbStr || !tbStr) return null;

  const bb = parseFloat(bbStr);
  const tb = parseFloat(tbStr);

  if (isNaN(bb) || isNaN(tb)) return null;

  // Batas rasionalitas anatomis manusia:
  // BB > 1 kg dan TB > 20 cm
  if (bb <= 1 || tb <= 20) return null;

  // Rumus kalkulasi IMT: BB / (TB/100)^2
  const tbMeter = tb / 100;
  const imtRaw = bb / (tbMeter * tbMeter);

  if (!isFinite(imtRaw) || isNaN(imtRaw)) return null;

  // Pembulatan 2 angka di belakang koma (presisi desimal)
  return Math.round(imtRaw * 100) / 100;
}

/**
 * Zod Schema untuk Section 2 Form Dewasa/Lansia:
 * - Berat Badan: number > 1 kg (suffix kg)
 * - Tinggi Badan: number > 20 cm (suffix cm)
 * - IMT: number positif, presisi desimal (opsional/nullable)
 * - Klasifikasi IMT: enum pilihan Choice Chips (opsional/nullable)
 * - is_imt_overridden: boolean audit flag
 */
export const section2DewasaLansiaSchema = z.object({
  berat_badan: z
    .number({
      required_error: "Berat Badan wajib diisi.",
      invalid_type_error: "Berat Badan harus berupa angka.",
    })
    .gt(1, "Berat Badan harus lebih dari 1 kg (batas rasionalitas anatomis)."),
  tinggi_badan: z
    .number({
      required_error: "Tinggi Badan wajib diisi.",
      invalid_type_error: "Tinggi Badan harus berupa angka.",
    })
    .gt(20, "Tinggi Badan harus lebih dari 20 cm (batas rasionalitas anatomis)."),
  imt: z
    .number({ invalid_type_error: "Nilai IMT harus berupa angka desimal." })
    .positive("Nilai IMT harus bernilai positif.")
    .optional()
    .nullable(),
  imt_klasifikasi: z.enum(IMT_KLASIFIKASI_K3_OPTIONS).optional().nullable(),
  is_imt_overridden: z.boolean().optional().default(false),
});

export const section2Schema = section2DewasaLansiaSchema;
export type Section2DewasaLansiaInput = z.infer<
  typeof section2DewasaLansiaSchema
>;
export type Section2Input = Section2DewasaLansiaInput;

// ─── Section 3: Pemeriksaan Fisik & Laboratorium Sederhana ────────────────────
// (K3_DewasaLansia.md §Section 3)

/**
 * Opsi klasifikasi Tekanan Darah (Choice Chips horizontal, single-select).
 * (K3_DewasaLansia.md §Section 3 poin 3)
 */
export const TEKANAN_DARAH_KLASIFIKASI_K3_OPTIONS = [
  "Rendah (R)",
  "Normal (N)",
  "Tinggi (T)",
] as const;

export type TekananDarahKlasifikasiK3Option =
  (typeof TEKANAN_DARAH_KLASIFIKASI_K3_OPTIONS)[number];

/**
 * Opsi Gula Darah (Choice Chips horizontal, single-select).
 * (K3_DewasaLansia.md §Section 3 poin 4)
 */
export const GULA_DARAH_K3_OPTIONS = [
  "Rendah (R)",
  "Normal (N)",
  "Tinggi (T)",
] as const;

export type GulaDarahK3Option = (typeof GULA_DARAH_K3_OPTIONS)[number];

/**
 * Mengklasifikasikan nilai Sistole dan Diastole ke dalam kategori Tekanan Darah
 * dengan penerapan hierarki risiko tertinggi:
 *   Tinggi (T) > Rendah (R) > Normal (N)
 *
 * Aturan klasifikasi operasional Dewasa/Lansia (K3):
 *   - Rendah (R): Sistole < 100 ATAU Diastole < 60 mmHg.
 *   - Normal (N): Sistole 100–139 DAN Diastole 60–89 mmHg.
 *   - Tinggi (T): Sistole >= 140 ATAU Diastole >= 90 mmHg.
 *
 * Apabila klasifikasi Sistole dan Diastole berada pada kategori berbeda,
 * sistem wajib mengambil kesimpulan berdasarkan hierarki risiko tertinggi:
 *   Tinggi (T) > Rendah (R) > Normal (N)
 *
 * Mengembalikan null apabila input belum lengkap, kosong, atau tidak valid.
 */
export function klasifikasiTekananDarahK3(
  sistoleInput: number | string | null | undefined,
  diastoleInput: number | string | null | undefined,
): TekananDarahKlasifikasiK3Option | null {
  if (
    sistoleInput === null ||
    sistoleInput === undefined ||
    diastoleInput === null ||
    diastoleInput === undefined
  ) {
    return null;
  }

  const sistoleStr = String(sistoleInput).trim().replace(",", ".");
  const diastoleStr = String(diastoleInput).trim().replace(",", ".");

  if (!sistoleStr || !diastoleStr) return null;

  const sistole = parseFloat(sistoleStr);
  const diastole = parseFloat(diastoleStr);

  if (isNaN(sistole) || isNaN(diastole)) return null;

  // Hierarki risiko tertinggi: Tinggi (T) > Rendah (R) > Normal (N)
  // Tinggi (T): Sistole >= 140 ATAU Diastole >= 90 mmHg
  const isTinggi = sistole >= 140 || diastole >= 90;
  if (isTinggi) return "Tinggi (T)";

  // Rendah (R): Sistole < 100 ATAU Diastole < 60 mmHg
  const isRendah = sistole < 100 || diastole < 60;
  if (isRendah) return "Rendah (R)";

  // Normal (N): Sistole 100–139 DAN Diastole 60–89 mmHg
  return "Normal (N)";
}

/**
 * Evaluasi Indikator Rujukan Otomatis Section 3 Form K3 Dewasa/Lansia.
 *
 * Helper text: "Jika hasil pemeriksan Tekanan Darah/Gula Darah tergolong tinggi,
 * maka sasaran wajib rujuk."
 *
 * Indikator menjadi Merah ("Wajib Rujuk!") jika:
 *   - tekanan_darah === "Tinggi (T)", ATAU
 *   - gula_darah === "Tinggi (T)".
 *
 * Indikator menjadi Hijau Daun Segar ("Tidak Wajib Rujuk") jika kriteria
 * di atas tidak terpenuhi.
 *
 * Catatan: warna, titik indikator, dan label UI tidak menjadi source of truth;
 * status ini menjadi bagian dasar penentuan kesimpulan_rujukan oleh backend.
 * (K3_DewasaLansia.md §Section 3 — Aturan indikator rujuk)
 */
export function evaluasiIndikatorSection3DewasaLansia(params: {
  tekanan_darah?: TekananDarahKlasifikasiK3Option | null;
  gula_darah?: GulaDarahK3Option | null;
}): boolean {
  return (
    params.tekanan_darah === "Tinggi (T)" ||
    params.gula_darah === "Tinggi (T)"
  );
}

/**
 * Zod Schema untuk Section 3 Form Dewasa/Lansia:
 * 1. Lingkar Perut:     Number Input, suffix "cm" (opsional/nullable).
 * 2. Sistole:           Number Input, suffix "mmHg" (opsional/nullable).
 * 3. Diastole:          Number Input, suffix "mmHg" (opsional/nullable).
 * 4. Tekanan Darah:     enum klasifikasi (opsional/nullable).
 * 5. Kadar Gula Darah:  Number Input, suffix "mg/dL" (opsional/nullable).
 * 6. Gula Darah:        enum pilihan (opsional/nullable).
 * (K3_DewasaLansia.md §Section 3)
 */
export const section3DewasaLansiaObjectSchema = z.object({
  /**
   * 1. Lingkar Perut — Number Input, suffix "cm".
   * (K3_DewasaLansia.md §Section 3 poin 1)
   */
  lingkar_perut: z
    .number({ invalid_type_error: "Lingkar Perut harus berupa angka." })
    .positive("Lingkar Perut harus bernilai positif.")
    .optional()
    .nullable(),

  /**
   * 2a. Sistole — Number Input, suffix "mmHg".
   * (K3_DewasaLansia.md §Section 3 poin 2)
   */
  sistole: z
    .number({ invalid_type_error: "Sistole harus berupa angka." })
    .nonnegative("Sistole tidak boleh negatif.")
    .optional()
    .nullable(),

  /**
   * 2b. Diastole — Number Input, suffix "mmHg".
   * (K3_DewasaLansia.md §Section 3 poin 2)
   */
  diastole: z
    .number({ invalid_type_error: "Diastole harus berupa angka." })
    .nonnegative("Diastole tidak boleh negatif.")
    .optional()
    .nullable(),

  /**
   * 3. Tekanan Darah — klasifikasi manual oleh kader.
   * Choice Chips horizontal, single-select: Rendah (R) | Normal (N) | Tinggi (T).
   * Wajib dipilih jika Sistole atau Diastole diisi.
   */
  tekanan_darah: z
    .enum(TEKANAN_DARAH_KLASIFIKASI_K3_OPTIONS, {
      invalid_type_error: "Pilihan Tekanan Darah tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 4. Kadar Gula Darah — Number Input, suffix "mg/dL".
   */
  kadar_gula_darah: z
    .number({ invalid_type_error: "Kadar Gula Darah harus berupa angka." })
    .nonnegative("Kadar Gula Darah tidak boleh negatif.")
    .optional()
    .nullable(),

  /**
   * 5. Gula Darah — Choice Chips horizontal, single-select: Rendah (R) | Normal (N) | Tinggi (T).
   * (K3_DewasaLansia.md §Section 3 poin 4)
   */
  gula_darah: z
    .enum(GULA_DARAH_K3_OPTIONS, {
      invalid_type_error: "Pilihan Gula Darah tidak valid.",
    })
    .optional()
    .nullable(),
});

export const section3DewasaLansiaSchema = section3DewasaLansiaObjectSchema.superRefine((data, ctx) => {
  const hasSistole = typeof data.sistole === "number" && !isNaN(data.sistole);
  const hasDiastole = typeof data.diastole === "number" && !isNaN(data.diastole);
  if ((hasSistole || hasDiastole) && !data.tekanan_darah) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Klasifikasi Tekanan Darah wajib dipilih jika Sistole/Diastole diisi.",
      path: ["tekanan_darah"],
    });
  }
});

export const section3Schema = section3DewasaLansiaSchema;
export type Section3DewasaLansiaInput = z.infer<
  typeof section3DewasaLansiaSchema
>;
export type Section3Input = Section3DewasaLansiaInput;

// ─── Section 4: Pemeriksaan Indera ────────────────────────────────────────────
// (K3_DewasaLansia.md §Section 4)

/**
 * Opsi Tes Fungsi Indera: Tes Hitungan Jari Tangan & Tes Berbisik.
 * (K3_DewasaLansia.md §Section 4)
 */
export const TES_FUNGSI_INDERA_K3_OPTIONS = ["Normal", "Gangguan"] as const;

export type TesFungsiInderaK3Option =
  (typeof TES_FUNGSI_INDERA_K3_OPTIONS)[number];

/**
 * Zod Schema untuk Section 4 Form Dewasa/Lansia:
 * 1. Tes Hitungan Jari Tangan (Mata Kanan): Choice Chips horizontal, single-select.
 * 2. Tes Hitungan Jari Tangan (Mata Kiri):  Choice Chips horizontal, single-select.
 * 3. Tes Berbisik (Telinga Kanan):           Choice Chips horizontal, single-select.
 * 4. Tes Berbisik (Telinga Kiri):            Choice Chips horizontal, single-select.
 * Opsi masing-masing: Normal | Gangguan.
 * Seluruh field opsional/nullable.
 * (K3_DewasaLansia.md §Section 4)
 */
export const section4DewasaLansiaSchema = z.object({
  /**
   * 1. Tes Hitungan Jari Tangan (Mata Kanan).
   * (K3_DewasaLansia.md §Section 4 poin 1)
   */
  tes_hitungan_jari_mata_kanan: z
    .enum(TES_FUNGSI_INDERA_K3_OPTIONS, {
      invalid_type_error: "Pilihan Tes Hitungan Jari Tangan (Mata Kanan) tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 2. Tes Hitungan Jari Tangan (Mata Kiri).
   * (K3_DewasaLansia.md §Section 4 poin 2)
   */
  tes_hitungan_jari_mata_kiri: z
    .enum(TES_FUNGSI_INDERA_K3_OPTIONS, {
      invalid_type_error: "Pilihan Tes Hitungan Jari Tangan (Mata Kiri) tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 3. Tes Berbisik (Telinga Kanan).
   * (K3_DewasaLansia.md §Section 4 poin 3)
   */
  tes_berbisik_telinga_kanan: z
    .enum(TES_FUNGSI_INDERA_K3_OPTIONS, {
      invalid_type_error: "Pilihan Tes Berbisik (Telinga Kanan) tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 4. Tes Berbisik (Telinga Kiri).
   * (K3_DewasaLansia.md §Section 4 poin 4)
   */
  tes_berbisik_telinga_kiri: z
    .enum(TES_FUNGSI_INDERA_K3_OPTIONS, {
      invalid_type_error: "Pilihan Tes Berbisik (Telinga Kiri) tidak valid.",
    })
    .optional()
    .nullable(),
});

export const section4Schema = section4DewasaLansiaSchema;
export type Section4DewasaLansiaInput = z.infer<
  typeof section4DewasaLansiaSchema
>;
export type Section4Input = Section4DewasaLansiaInput;

// ─── Section 5: Kuesioner PUMA/PPOK (Sasaran Usia >= 40 Tahun) ────────────────
// (K3_DewasaLansia.md §Section 5)

/**
 * Opsi Jenis Kelamin pada Kuesioner PUMA (K3_DewasaLansia.md §Section 5 poin 1).
 * Auto-selected dari Master Warga:
 * - Perempuan = 0 (bobot 0)
 * - Laki-Laki = 1 / Laki–Laki = 1 (bobot 1)
 */
export const PUMA_JENIS_KELAMIN_OPTIONS = [
  "Perempuan = 0",
  "Laki-Laki = 1",
] as const;

export type PumaJenisKelaminOption = (typeof PUMA_JENIS_KELAMIN_OPTIONS)[number];

/**
 * Opsi Usia pada Kuesioner PUMA (K3_DewasaLansia.md §Section 5 poin 2).
 * Auto-selected dari kalkulasi atribut turunan usia Master Warga:
 * - 40-49 = 0 (bobot 0)
 * - 50-59 = 1 (bobot 1)
 * - >= 60 = 2 (bobot 2)
 */
export const PUMA_USIA_OPTIONS = [
  "40-49 = 0",
  "50-59 = 1",
  ">= 60 = 2",
] as const;

export type PumaUsiaOption = (typeof PUMA_USIA_OPTIONS)[number];

/**
 * Opsi Merokok pada Kuesioner PUMA (K3_DewasaLansia.md §Section 5 poin 3).
 * Choice Chips vertikal (single-select).
 */
export const PUMA_MEROKOK_OPTIONS = [
  "Tidak = 0",
  "< 20 Bungkus pertahun = 0",
  "20-30 Bungkus pertahun = 1",
  "> 30 Bungkus pertahun = 2",
] as const;

export type PumaMerokokOption = (typeof PUMA_MEROKOK_OPTIONS)[number];

/**
 * Opsi Ya / Tidak untuk Pertanyaan 4–7 PUMA (K3_DewasaLansia.md §Section 5 poin 4–7).
 * Choice Chips horizontal (single-select): Tidak = 0 | Ya = 1.
 */
export const PUMA_YA_TIDAK_OPTIONS = ["Tidak = 0", "Ya = 1"] as const;

export type PumaYaTidakOption = (typeof PUMA_YA_TIDAK_OPTIONS)[number];

/**
 * Mendapatkan bobot PUMA untuk Jenis Kelamin dari Master Warga:
 * - Laki-laki / Laki–Laki = 1
 * - Perempuan = 0
 * (K3_DewasaLansia.md §Section 5 poin 1)
 */
export function getBobotPumaJenisKelamin(
  jenisKelamin: string | null | undefined,
): number {
  if (!jenisKelamin) return 0;
  const normalized = jenisKelamin.trim().toLowerCase();
  if (normalized.includes("laki")) return 1;
  return 0;
}

/**
 * Mendapatkan chip Jenis Kelamin PUMA dari Master Warga:
 */
export function getChipPumaJenisKelamin(
  jenisKelamin: string | null | undefined,
): PumaJenisKelaminOption {
  const bobot = getBobotPumaJenisKelamin(jenisKelamin);
  return bobot === 1 ? "Laki-Laki = 1" : "Perempuan = 0";
}

/**
 * Mendapatkan bobot PUMA untuk Usia:
 * - 40–49 tahun = 0
 * - 50–59 tahun = 1
 * - >= 60 tahun = 2
 * - < 40 tahun = null (tidak eligible)
 * (K3_DewasaLansia.md §Section 5 poin 2)
 */
export function getBobotPumaUsia(
  usiaInput: number | string | null | undefined,
): number | null {
  if (usiaInput === null || usiaInput === undefined || usiaInput === "") {
    return null;
  }
  const str = String(usiaInput).trim();
  if (str.includes(">= 60") || str.endsWith("= 2")) return 2;
  if (str.includes("50-59") || str.endsWith("= 1")) return 1;
  if (str.includes("40-49") || str.endsWith("= 0")) return 0;

  const usia = typeof usiaInput === "number" ? usiaInput : parseInt(str, 10);
  if (isNaN(usia) || usia < 40) return null;
  if (usia <= 49) return 0;
  if (usia <= 59) return 1;
  return 2;
}

/**
 * Mendapatkan chip Usia PUMA berdasarkan atribut turunan usia:
 */
export function getChipPumaUsia(
  usiaInput: number | string | null | undefined,
): PumaUsiaOption | null {
  const bobot = getBobotPumaUsia(usiaInput);
  if (bobot === null) return null;
  if (bobot === 0) return "40-49 = 0";
  if (bobot === 1) return "50-59 = 1";
  return ">= 60 = 2";
}

/**
 * Mendapatkan bobot Merokok PUMA:
 * - "Tidak = 0" -> 0
 * - "< 20 Bungkus pertahun = 0" -> 0
 * - "20-30 Bungkus pertahun = 1" -> 1
 * - "> 30 Bungkus pertahun = 2" -> 2
 */
export function getBobotPumaMerokok(merokok: string | null | undefined): number {
  if (!merokok) return 0;
  if (merokok.includes("> 30")) return 2;
  if (merokok.includes("20-30")) return 1;
  return 0;
}

/**
 * Mendapatkan bobot pertanyaan biner PUMA (Pertanyaan 4–7):
 * - "Ya = 1" -> 1
 * - "Tidak = 0" -> 0
 */
export function getBobotPumaPertanyaanBiner(jawaban: string | null | undefined): number {
  if (!jawaban) return 0;
  if (jawaban.startsWith("Ya") || jawaban.endsWith("1")) return 1;
  return 0;
}

/**
 * Kalkulasi otomatis Skor PUMA/PPOK (K3_DewasaLansia.md §Section 5 poin 8).
 *
 * Kalkulasi dipicu melalui dua kondisi:
 *
 * ### Kondisi 1 — Merokok = Tidak:
 * - Trigger disable berdasarkan identifikasi teks/string "Tidak" (BUKAN akumulasi skor "0").
 * - Sistem mengunci sisa pertanyaan, menetapkan bobot sisa pertanyaan bernilai 0.
 * - Langsung menghitung total skor berdasarkan: Jenis Kelamin + Usia + Merokok (0) + 0.
 *
 * ### Kondisi 2 — Sasaran merupakan perokok:
 * - Pilihan: "< 20 Bungkus pertahun = 0", "20-30 Bungkus pertahun = 1", "> 30 Bungkus pertahun = 2".
 * - Sistem menunggu sampai seluruh pertanyaan kuesioner (4, 5, 6, 7) diisi lengkap.
 * - Setelah lengkap, sistem otomatis menghitung total skor:
 *   Jenis Kelamin + Usia + Merokok + P4 + P5 + P6 + P7.
 * - Jika pertanyaan 4–7 belum lengkap, mengembalikan null.
 *
 * Mengembalikan null apabila:
 * - Usia < 40 tahun (Section 5 disabled).
 * - Opsi Merokok belum dipilih.
 * - Perokok aktif namun sisa pertanyaan 4–7 belum lengkap.
 */
export function hitungSkorPumaK3(params: {
  jenisKelamin?: string | null;
  usia?: number | string | null;
  merokok?: string | null;
  napasPendek?: string | null;
  dahak?: string | null;
  batuk?: string | null;
  spirometri?: string | null;
}): number | null {
  const bobotUsia = getBobotPumaUsia(params.usia);
  if (bobotUsia === null) return null; // Usia < 40 tahun tidak mengisi Section 5

  if (!params.merokok) return null;

  const bobotJK = getBobotPumaJenisKelamin(params.jenisKelamin);

  // Trigger Kondisi 1 — Identifikasi teks "Tidak" (BUKAN angka 0)
  const isTidakMerokok = params.merokok.trim().startsWith("Tidak");

  if (isTidakMerokok) {
    // Sisa pertanyaan bernilai 0
    return bobotJK + bobotUsia + 0;
  }

  // Kondisi 2 — Sasaran perokok aktif
  // Sistem menunggu sampai seluruh pertanyaan kuesioner diisi lengkap
  if (
    !params.napasPendek ||
    !params.dahak ||
    !params.batuk ||
    !params.spirometri
  ) {
    return null;
  }

  const bobotMerokok = getBobotPumaMerokok(params.merokok);
  const bobotP4 = getBobotPumaPertanyaanBiner(params.napasPendek);
  const bobotP5 = getBobotPumaPertanyaanBiner(params.dahak);
  const bobotP6 = getBobotPumaPertanyaanBiner(params.batuk);
  const bobotP7 = getBobotPumaPertanyaanBiner(params.spirometri);

  return bobotJK + bobotUsia + bobotMerokok + bobotP4 + bobotP5 + bobotP6 + bobotP7;
}

/**
 * Kategori skor PUMA:
 * - <=6
 * - >6
 * (K3_DewasaLansia.md §Section 5 poin 8)
 */
export function getKategoriPumaK3(skor: number | null): "<=6" | ">6" | null {
  if (skor === null) return null;
  return skor > 6 ? ">6" : "<=6";
}

/**
 * Evaluasi Indikator Rujuk Section 5 Form K3 Dewasa/Lansia.
 *
 * Helper text: "Kuesioner PUMA/PPOK hanya diisi usia 40 tahun keatas,
 * Jika sasaran menjawab dengan score >6, maka sasaran wajib dirujuk."
 *
 * Indikator:
 * - Merah: "Wajib Rujuk!" jika skor > 6.
 * - Hijau Daun Segar: "Tidak Wajib Rujuk" jika skor <= 6 atau belum terpenuhi.
 *
 * (K3_DewasaLansia.md §Section 5 — Aturan Section 5)
 */
export function evaluasiIndikatorSection5DewasaLansia(
  skorPuma: number | null,
): boolean {
  if (skorPuma === null) return false;
  return skorPuma > 6;
}

/**
 * Zod Schema untuk Section 5 Form Dewasa/Lansia.
 * Seluruh field wajib opsional/nullable agar:
 * - Sasaran usia 18–39 tahun (Section 5 dikunci penuh) tidak terblokir saat simpan data.
 * - Sasaran usia >= 40 tahun yang memilih Merokok = Tidak (field 4–7 dikunci) tidak terblokir.
 * (K3_DewasaLansia.md §Section 5)
 */
export const section5DewasaLansiaSchema = z.object({
  puma_jenis_kelamin: z.string().max(64).optional().nullable(),
  puma_usia: z.string().max(64).optional().nullable(),
  puma_merokok: z.string().max(64).optional().nullable(),
  puma_napas_pendek: z.string().max(64).optional().nullable(),
  puma_dahak: z.string().max(64).optional().nullable(),
  puma_batuk: z.string().max(64).optional().nullable(),
  puma_spirometri: z.string().max(64).optional().nullable(),
  skor_puma: z.number().int().nonnegative().max(100).optional().nullable(),
  puma_kategori: z.string().max(32).optional().nullable(),
});

export const section5Schema = section5DewasaLansiaSchema;
export type Section5DewasaLansiaInput = z.infer<
  typeof section5DewasaLansiaSchema
>;
export type Section5Input = Section5DewasaLansiaInput;

// ─── Section 6: Skrining Gejala TBC ───────────────────────────────────────────
// (K3_DewasaLansia.md §Section 6)

export const GEJALA_TBC_K3_OPTIONS = ["Ya", "Tidak"] as const;
export type GejalaTbcK3Option = (typeof GEJALA_TBC_K3_OPTIONS)[number];

/**
 * Evaluasi Indikator Rujuk Section 6 Form K3 Dewasa/Lansia.
 *
 * Helper text: "Jika 2 gejala terpenuhi, maka sasaran wajib rujuk".
 *
 * Indikator:
 * - Merah: "Wajib Rujuk!" jika count "Ya" >= 2.
 * - Hijau Daun Segar: "Tidak Wajib Rujuk" jika count "Ya" < 2.
 *
 * (K3_DewasaLansia.md §Section 6 — Aturan indikator rujuk)
 */
export function evaluasiIndikatorSection6DewasaLansia(params: {
  batuk_terus_menerus?: string | null;
  demam_lebih_2_minggu?: string | null;
  bb_tidak_naik_atau_turun_2_bulan?: string | null;
  kontak_erat_pasien_tbc?: string | null;
}): boolean {
  let countYa = 0;
  if (params.batuk_terus_menerus === "Ya") countYa += 1;
  if (params.demam_lebih_2_minggu === "Ya") countYa += 1;
  if (params.bb_tidak_naik_atau_turun_2_bulan === "Ya") countYa += 1;
  if (params.kontak_erat_pasien_tbc === "Ya") countYa += 1;
  return countYa >= 2;
}

/**
 * Zod Schema untuk Section 6 Form Dewasa/Lansia.
 * 1. Batuk terus menerus: Ya | Tidak (opsional/nullable).
 * 2. Demam lebih dari >=2 minggu: Ya | Tidak (opsional/nullable).
 * 3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut: Ya | Tidak (opsional/nullable).
 * 4. Kontak erat dengan Pasien TBC: Ya | Tidak (opsional/nullable).
 * (K3_DewasaLansia.md §Section 6)
 */
export const section6DewasaLansiaSchema = z.object({
  batuk_terus_menerus: z.enum(GEJALA_TBC_K3_OPTIONS).optional().nullable(),
  demam_lebih_2_minggu: z.enum(GEJALA_TBC_K3_OPTIONS).optional().nullable(),
  bb_tidak_naik_atau_turun_2_bulan: z
    .enum(GEJALA_TBC_K3_OPTIONS)
    .optional()
    .nullable(),
  kontak_erat_pasien_tbc: z.enum(GEJALA_TBC_K3_OPTIONS).optional().nullable(),
});

export const section6Schema = section6DewasaLansiaSchema;
export type Section6DewasaLansiaInput = z.infer<
  typeof section6DewasaLansiaSchema
>;
export type Section6Input = Section6DewasaLansiaInput;

// ─── Section 7: Kontrasepsi / KB ──────────────────────────────────────────────
// (K3_DewasaLansia.md §Section 7)

export const KONTRASEPSI_K3_OPTIONS = ["Ya", "Tidak"] as const;
export type KontrasepsiK3Option = (typeof KONTRASEPSI_K3_OPTIONS)[number];

/**
 * Zod Schema untuk Section 7 Form Dewasa/Lansia.
 * 1. Usia Dewasa yang menggunakan Alat Kontrasepsi (Pil / Kondom / Lainnya).
 *    Choice Chips horizontal (single-select): Ya | Tidak.
 *    Jika usia >= 60 tahun, dikunci dengan visual outline icon & tooltip "Diisi status usia 18-59 tahun".
 *    Field bersifat opsional/nullable agar proses simpan tidak terblokir.
 * (K3_DewasaLansia.md §Section 7)
 */
export const section7DewasaLansiaSchema = z.object({
  usia_dewasa_alat_kontrasepsi: z
    .enum(KONTRASEPSI_K3_OPTIONS)
    .optional()
    .nullable(),
});

export const section7Schema = section7DewasaLansiaSchema;
export type Section7DewasaLansiaInput = z.infer<
  typeof section7DewasaLansiaSchema
>;
export type Section7Input = Section7DewasaLansiaInput;

// ─── Section 8: Edukasi dan Rujuk ─────────────────────────────────────────────
// (K3_DewasaLansia.md §Section 8)

export const EDUKASI_RUJUK_K3_OPTIONS = ["Ya", "Tidak"] as const;
export type EdukasiRujukK3Option = (typeof EDUKASI_RUJUK_K3_OPTIONS)[number];

/**
 * Zod Schema untuk Section 8 Form Dewasa/Lansia:
 * 1. Edukasi: Ya | Tidak.
 *    - Jika "Ya": textarea dengan helper text "Tulis edukasi yang diberikan".
 *    - Jika "Tidak": textarea dengan helper text "Tulis alasan mengapa tidak diberikan edukasi".
 * 2. Rujuk: Ya | Tidak.
 *    - Jika "Ya": textarea dengan helper text "Tulis rujukan yang diberikan".
 *    - Jika "Tidak": textarea dengan helper text "Alasan/Keterangan (opsional)".
 * (K3_DewasaLansia.md §Section 8)
 */
export const section8DewasaLansiaSchema = z.object({
  edukasi: z.enum(EDUKASI_RUJUK_K3_OPTIONS).optional().nullable(),
  keterangan_edukasi: z.string().max(1000, "Keterangan edukasi maksimal 1000 karakter.").optional().nullable(),
  rujuk: z.enum(EDUKASI_RUJUK_K3_OPTIONS).optional().nullable(),
  keterangan_rujuk: z.string().max(1000, "Keterangan rujuk maksimal 1000 karakter.").optional().nullable(),
});

export const section8Schema = section8DewasaLansiaSchema;
export type Section8DewasaLansiaInput = z.infer<
  typeof section8DewasaLansiaSchema
>;
export type Section8Input = Section8DewasaLansiaInput;

// ─── Full Screening Schema Form Dewasa/Lansia ─────────────────────────────────

/**
 * Combined Schema Form K3 Dewasa/Lansia mencakup seluruh section:
 * Identitas, Section 1, Section 2, Section 3, Section 4, Section 5, Section 6, Section 7, Section 8.
 */
export const formDewasaLansiaFullSchema = identitasDewasaLansiaPayloadSchema
  .merge(section1DewasaLansiaSchema)
  .merge(section2DewasaLansiaSchema)
  .merge(section3DewasaLansiaObjectSchema)
  .merge(section4DewasaLansiaSchema)
  .merge(section5DewasaLansiaSchema)
  .merge(section6DewasaLansiaSchema)
  .merge(section7DewasaLansiaSchema)
  .merge(section8DewasaLansiaSchema)
  .superRefine((data, ctx) => {
    const hasSistole = typeof data.sistole === "number" && !isNaN(data.sistole);
    const hasDiastole = typeof data.diastole === "number" && !isNaN(data.diastole);
    if ((hasSistole || hasDiastole) && !data.tekanan_darah) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Klasifikasi Tekanan Darah wajib dipilih jika Sistole/Diastole diisi.",
        path: ["tekanan_darah"],
      });
    }
  });

export type FormDewasaLansiaFullInput = z.infer<
  typeof formDewasaLansiaFullSchema
>;

