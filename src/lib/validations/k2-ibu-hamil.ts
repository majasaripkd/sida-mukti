/**
 * Zod Schemas — Form K2 Ibu Hamil
 *
 * Implementasi per K2_Ibu_Hamil.md:
 *   §Identitas
 *   §Identitas › Aturan Pengisian Data Kehamilan Satu Kali
 *   §Section 1
 *   §Section 2
 *   §Section 3
 *   §Section 4
 *   §Section 5
 *   §Section 6
 */

import { z } from "zod";
import { getCalendarDateInJakarta } from "@/lib/usia";

// ─── §Identitas — Auto-fill snapshot ─────────────────────────────────────────
//
// Field Nama, NIK, Tanggal Lahir, dan RT/RW ditarik otomatis dari
// master_warga dan bersifat read-only di form; tidak perlu Zod submission field.
//
// Field Usia ditarik otomatis dari master_warga namun wajib di-snapshot
// (disimpan sebagai hardcoded value) ke dalam payload_jawaban pada saat
// tombol "Simpan" ditekan, agar nilai usia yang tercatat pada hasil skrining
// tetap permanen dan tidak berubah ketika usia warga bertambah di master_warga.
// (K2_Ibu_Hamil.md §Identitas – Usia)

/**
 * Schema snapshot usia.
 *
 * Usia dikirim sebagai integer positif saat submit agar tersimpan sebagai
 * data statis (hardcoded value) di dalam payload_jawaban JSONB pada tabel
 * hasil_skrining.
 * (K2_Ibu_Hamil.md §Identitas – Usia)
 */
export const usiaSnapshotSchema = z.object({
  usia: z
    .number({
      required_error: "Usia wajib ada (snapshot dari master_warga).",
      invalid_type_error: "Usia harus berupa angka.",
    })
    .int({ message: "Usia harus berupa bilangan bulat." })
    .nonnegative({ message: "Usia tidak boleh negatif." }),
});

export type UsiaSnapshotInput = z.infer<typeof usiaSnapshotSchema>;

// ─── §Identitas — Nama Pasangan (opsional, editable jika kosong) ──────────────
//
// Ditarik otomatis dari master_warga.
// Jika nama_pasangan kosong, kader dapat melengkapi melalui Textbox.
// Field bersifat opsional; form tetap dapat disimpan meskipun kosong.
// (K2_Ibu_Hamil.md §Identitas – Nama Pasangan)

export const namaPasanganSchema = z.object({
  nama_pasangan: z.string().max(100).optional().nullable(),
});

export type NamaPasanganInput = z.infer<typeof namaPasanganSchema>;

// ─── §Identitas — No. HP (opsional, editable jika kosong) ────────────────────
//
// Ditarik otomatis dari master_warga.
// Jika no_hp kosong, kader dapat melengkapi melalui Textbox.
// Validasi regex numerik: ^[0-9]+$
// Dikonfigurasi dengan modifier opsional/nullable agar tidak memblokir submit
// apabila dibiarkan kosong.
// Input menggunakan type="text" untuk mencegah hilangnya angka nol di depan.
// Panjang maksimal 15 digit mengikuti batas field master_warga.no_hp.
// (K2_Ibu_Hamil.md §Identitas – No. HP)

export const noHpSchema = z.object({
  no_hp: z
    .string()
    .regex(/^[0-9]+$/, {
      message: "No. HP hanya boleh berisi angka (0-9).",
    })
    .max(15, { message: "No. HP maksimal 15 digit." })
    .optional()
    .or(z.literal("")),
});

export type NoHpInput = z.infer<typeof noHpSchema>;

// ─── §Identitas › Aturan Pengisian Data Kehamilan Satu Kali ──────────────────
//
// Data Jarak Anak Sebelumnya, Hamil Anak ke, Berat Badan Sebelum Hamil, dan
// Tinggi Badan Sebelum Hamil:
//   - Diisi secara manual hanya 1 kali pada skrining pertama.
//   - Kunjungan ke-2+: read-only/terkunci; nilai berasal dari riwayat.
//   - Data tetap disimpan secara permanen sebagai arsip riwayat medis.
//   - Data tidak boleh dihapus oleh sistem.
// (K2_Ibu_Hamil.md §Identitas › Aturan Pengisian Data Kehamilan Satu Kali)

/**
 * Opsi Dropdown "Jarak Anak Sebelumnya dengan Kehamilan Saat Ini".
 * (K2_Ibu_Hamil.md §Identitas › Field dan Tipe Input)
 */
export const JARAK_ANAK_OPTIONS = [
  "Kehamilan Pertama (Belum ada anak)",
  "Kurang dari 2 Tahun (< 24 Bulan)",
  "2 Tahun atau Lebih (≥ 24 Bulan)",
] as const;

export type JarakAnakOption = (typeof JARAK_ANAK_OPTIONS)[number];

/**
 * Schema untuk Data 1x Manual Identitas Form K2 Ibu Hamil.
 *
 * Seluruh field bersifat optional/nullable pada level Zod karena:
 *   - Pada kunjungan pertama: kader mengisi secara manual.
 *   - Pada kunjungan ke-2+: field terkunci (read-only); nilai berasal dari
 *     server (riwayat payload_jawaban hasil_skrining terdahulu) dan tidak
 *     dikirim ulang sebagai input form.
 *
 * (K2_Ibu_Hamil.md §Identitas › Aturan Pengisian Data Kehamilan Satu Kali)
 */
export const identitasData1xManualSchema = z.object({
  /**
   * Jarak Anak Sebelumnya dengan Kehamilan Saat Ini — Dropdown.
   * Pilihan: tiga opsi tetap sesuai JARAK_ANAK_OPTIONS.
   * Interlock dengan hamil_anak_ke: lihat komponen form untuk detail logika.
   */
  jarak_anak_sebelumnya: z
    .enum(JARAK_ANAK_OPTIONS, {
      invalid_type_error: "Pilihan jarak anak tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * Hamil Anak ke — Number Input, bilangan bulat positif > 0.
   * Mengontrol field jarak_anak_sebelumnya secara interlock (lihat komponen).
   */
  hamil_anak_ke: z
    .number({
      invalid_type_error: "Hamil Anak ke harus berupa angka.",
    })
    .int({ message: "Hamil Anak ke harus berupa bilangan bulat." })
    .min(1, { message: "Hamil Anak ke minimal 1." })
    .optional()
    .nullable(),

  /**
   * Berat Badan Sebelum Hamil — Number Input, suffix "kg".
   */
  bb_sebelum_hamil: z
    .number({
      invalid_type_error: "Berat badan sebelum hamil harus berupa angka.",
    })
    .positive({ message: "Berat badan sebelum hamil harus berupa angka positif." })
    .optional()
    .nullable(),

  /**
   * Tinggi Badan Sebelum Hamil — Number Input, suffix "cm".
   */
  tb_sebelum_hamil: z
    .number({
      invalid_type_error: "Tinggi badan sebelum hamil harus berupa angka.",
    })
    .positive({ message: "Tinggi badan sebelum hamil harus berupa angka positif." })
    .optional()
    .nullable(),
});

export type IdentitasData1xManualInput = z.infer<
  typeof identitasData1xManualSchema
>;

// ─── Section 1 ───────────────────────────────────────────────────────────────

/**
 * Schema untuk Section 1 Form K2 Ibu Hamil.
 *
 * 1. Waktu ke Posyandu — Date picker
 *    - Representasi UI dari riwayat_pendaftaran.waktu_daftar.
 *    - Format: tanggal/bulan/tahun.
 *    - Default: hari ini.
 *    - Validasi ketat: tanggal masa depan dilarang; maks hari ini.
 *    (K2_Ibu_Hamil.md §Section 1 — Waktu ke Posyandu)
 *
 * 2. Usia Kehamilan — Number Input
 *    - Prefix "Minggu ke-".
 *    - Kunjungan pertama: diisi manual.
 *    - Kunjungan berikutnya: dihitung otomatis oleh sistem (frontend menampilkan
 *      nilai kalkulasi; field bersifat read-only/computed).
 *    - Kalkulasi: selisih waktu ke posyandu kunjungan ini dengan
 *      tanggal_kunjungan_pertama (dalam minggu), dijumlahkan dengan
 *      usia_kehamilan_awal dari tabel siklus_reproduksi.
 *    - Kalkulasi dihentikan/freeze apabila status medis berubah dari
 *      "Ibu Hamil" ke "Ibu Nifas" atau dihapus.
 *    (K2_Ibu_Hamil.md §Section 1 — Usia Kehamilan)
 */
export const section1Schema = z.object({
  /**
   * Waktu ke Posyandu — Date picker.
   * Representasi UI dari riwayat_pendaftaran.waktu_daftar.
   * Maks: hari ini (masa depan dilarang).
   * (K2_Ibu_Hamil.md §Section 1 — Waktu ke Posyandu)
   */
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

  /**
   * Usia Kehamilan — Number Input, prefix "Minggu ke-".
   * Bilangan bulat positif > 0.
   * Opsional/nullable: pada kunjungan berikutnya nilai dikirim dari hasil
   * kalkulasi sistem, bukan dari input manual kader.
   * (K2_Ibu_Hamil.md §Section 1 — Usia Kehamilan)
   */
  usia_kehamilan: z
    .number({
      required_error: "Usia kehamilan wajib diisi.",
      invalid_type_error: "Usia kehamilan harus berupa angka.",
    })
    .int({ message: "Usia kehamilan harus berupa bilangan bulat." })
    .min(1, { message: "Usia kehamilan minimal 1 minggu." })
    .optional()
    .nullable(),
});

export type Section1Input = z.infer<typeof section1Schema>;

// ─── Section 2 ───────────────────────────────────────────────────────────────

/**
 * Opsi Choice Chips "Sesuai Kurva Buku KIA" (evaluasi BB dan Sistole/Diastole).
 * (K2_Ibu_Hamil.md §Section 2 — No. 2, No. 6)
 */
export const SESUAI_KURVA_OPTIONS = ["Ya", "Tidak"] as const;
export type SesuaiKurvaOption = (typeof SESUAI_KURVA_OPTIONS)[number];

/**
 * Opsi Choice Chips KEK.
 * (K2_Ibu_Hamil.md §Section 2 — No. 4)
 */
export const KEK_OPTIONS = ["< 23.5 cm", "≥ 23.5 cm"] as const;
export type KekOption = (typeof KEK_OPTIONS)[number];

/**
 * Schema untuk Section 2 Form K2 Ibu Hamil.
 *
 * 1. Berat Badan — Number Input, suffix "kg".
 * 2. Sesuai Kurva Buku KIA (evaluasi BB) — Choice Chips single-select: Ya/Tidak.
 * 3. LiLA — Number Input, suffix "cm".
 * 4. KEK — Choice Chips single-select, ditentukan otomatis dari LiLA:
 *    - LiLA < 23.5 cm → "< 23.5 cm"
 *    - LiLA ≥ 23.5 cm → "≥ 23.5 cm"
 *    - Dapat di-override manual (Manual Override via Pop-Up Dialog).
 * 5. Sistole — Number Input, suffix "mmHg".
 *    Diastole — Number Input, suffix "mmHg".
 * 6. Sesuai Kurva Buku KIA (evaluasi Sistole/Diastole) — Choice Chips single-select.
 *
 * Indikator rujukan otomatis (multi-parameter):
 *   Merah jika:
 *     - sesuai_kurva_bb === "Tidak", ATAU
 *     - sesuai_kurva_sistole_diastole === "Tidak", ATAU
 *     - kek === "< 23.5 cm".
 *   Hijau Daun Segar jika seluruh kondisi pemicu bernilai false.
 *   (K2_Ibu_Hamil.md §Section 2 — Indikator rujukan otomatis)
 *
 * (K2_Ibu_Hamil.md §Section 2)
 */
export const section2Schema = z.object({
  /**
   * 1. Berat Badan — Number Input, suffix "kg".
   */
  berat_badan: z
    .number({ invalid_type_error: "Berat badan harus berupa angka." })
    .nonnegative({ message: "Berat badan tidak boleh negatif." })
    .optional()
    .nullable(),

  /**
   * 2. Sesuai Kurva Buku KIA — evaluasi Berat Badan.
   * Choice Chips single-select: Ya | Tidak.
   * (K2_Ibu_Hamil.md §Section 2 — No. 2)
   */
  sesuai_kurva_bb: z
    .enum(SESUAI_KURVA_OPTIONS, {
      invalid_type_error: "Pilihan Sesuai Kurva BB tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 3. LiLA — Number Input, suffix "cm".
   * Nilai ini mengontrol auto-seleksi KEK.
   */
  lila: z
    .number({ invalid_type_error: "LiLA harus berupa angka." })
    .nonnegative({ message: "LiLA tidak boleh negatif." })
    .optional()
    .nullable(),

  /**
   * 4. KEK — Choice Chips single-select.
   * Ditentukan otomatis dari LiLA; dapat di-override manual.
   * (K2_Ibu_Hamil.md §Section 2 — No. 4)
   */
  kek: z
    .enum(KEK_OPTIONS, {
      invalid_type_error: "Pilihan KEK tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 5a. Sistole — Number Input, suffix "mmHg".
   * (K2_Ibu_Hamil.md §Section 2 — No. 5)
   */
  sistole: z
    .number({ invalid_type_error: "Sistole harus berupa angka." })
    .nonnegative({ message: "Sistole tidak boleh negatif." })
    .optional()
    .nullable(),

  /**
   * 5b. Diastole — Number Input, suffix "mmHg".
   * (K2_Ibu_Hamil.md §Section 2 — No. 5)
   */
  diastole: z
    .number({ invalid_type_error: "Diastole harus berupa angka." })
    .nonnegative({ message: "Diastole tidak boleh negatif." })
    .optional()
    .nullable(),

  /**
   * 6. Sesuai Kurva Buku KIA — evaluasi Sistole/Diastole.
   * Choice Chips single-select: Ya | Tidak.
   * (K2_Ibu_Hamil.md §Section 2 — No. 6)
   */
  sesuai_kurva_sistole_diastole: z
    .enum(SESUAI_KURVA_OPTIONS, {
      invalid_type_error: "Pilihan Sesuai Kurva Sistole/Diastole tidak valid.",
    })
    .optional()
    .nullable(),
});

export type Section2Input = z.infer<typeof section2Schema>;

/**
 * Evaluasi Indikator Rujukan Otomatis Section 2 Form K2 Ibu Hamil.
 *
 * Indikator wajib menjadi Merah (Wajib Rujuk!) jika salah satu kondisi terpenuhi:
 *   - Sesuai Kurva Buku KIA BB == "Tidak"
 *   - Sesuai Kurva Buku KIA Sistole/Diastole == "Tidak"
 *   - KEK == "< 23.5 cm"
 *
 * Jika seluruh kondisi pemicu di atas bernilai false, sistem merender indikator
 * Hijau Daun Segar (Tidak Wajib Rujuk).
 * (K2_Ibu_Hamil.md §Section 2 — Indikator rujukan otomatis)
 */
export function evaluasiIndikatorSection2IbuHamil(params: {
  sesuai_kurva_bb?: SesuaiKurvaOption | null;
  sesuai_kurva_sistole_diastole?: SesuaiKurvaOption | null;
  kek?: KekOption | null;
}): boolean {
  return (
    params.sesuai_kurva_bb === "Tidak" ||
    params.sesuai_kurva_sistole_diastole === "Tidak" ||
    params.kek === "< 23.5 cm"
  );
}

// ─── Section 3 ───────────────────────────────────────────────────────────────

/**
 * Opsi Choice Chips Gejala TBC / Pertanyaan Ya-Tidak Section 3.
 * (K2_Ibu_Hamil.md §Section 3)
 */
export const YA_TIDAK_OPTIONS = ["Ya", "Tidak"] as const;
export type YaTidakOption = (typeof YA_TIDAK_OPTIONS)[number];

/**
 * Schema untuk Section 3 Form K2 Ibu Hamil.
 *
 * 1. Batuk terus menerus — Choice Chips horizontal, single-select: Ya | Tidak
 * 2. Demam lebih dari ≥2 minggu — Choice Chips horizontal, single-select: Ya | Tidak
 * 3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut — Choice Chips horizontal, single-select: Ya | Tidak
 * 4. Kontak erat dengan Pasien TBC — Choice Chips horizontal, single-select: Ya | Tidak
 *
 * (K2_Ibu_Hamil.md §Section 3)
 */
export const section3Schema = z.object({
  /**
   * 1. Batuk terus menerus — Ya | Tidak
   */
  batuk_terus_menerus: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error: "Pilihan batuk terus menerus tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 2. Demam lebih dari ≥2 minggu — Ya | Tidak
   */
  demam_lebih_2_minggu: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error: "Pilihan demam lebih dari ≥2 minggu tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut — Ya | Tidak
   */
  bb_tidak_naik_turun_2_bulan: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error:
        "Pilihan berat badan tidak naik atau turun dalam 2 bulan berturut-turut tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 4. Kontak erat dengan Pasien TBC — Ya | Tidak
   */
  kontak_erat_tbc: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error: "Pilihan kontak erat dengan pasien TBC tidak valid.",
    })
    .optional()
    .nullable(),
});

export type Section3Input = z.infer<typeof section3Schema>;

/**
 * Evaluasi Indikator Rujukan Otomatis & Indikator TBC Positif Section 3 Form K2 Ibu Hamil.
 *
 * "Jika 2 gejala terpenuhi, maka sasaran wajib rujuk."
 * Indikator menjadi:
 *   - Merah = "Wajib Rujuk!" jika kriteria terpenuhi (≥ 2 gejala bernilai "Ya");
 *   - Hijau Daun Segar = "Tidak Wajib Rujuk" jika kriteria tidak terpenuhi (< 2 gejala bernilai "Ya").
 *
 * Status indikator bisnis hasil evaluasi pada section ini menjadi bagian dari dasar penentuan
 * `kesimpulan_rujukan` oleh backend sesuai spesifikasi database; warna, titik indikator, dan
 * label UI tidak menjadi source of truth.
 *
 * Backend juga wajib menetapkan `indikator_tbc_positif` = true pada tabel `hasil_skrining`
 * apabila minimal 2 gejala terpenuhi (ref: _Global/02.md §3.9).
 * (K2_Ibu_Hamil.md §Section 3 — Indikator rujukan otomatis)
 */
export function evaluasiIndikatorSection3IbuHamil(params: {
  batuk_terus_menerus?: YaTidakOption | null;
  demam_lebih_2_minggu?: YaTidakOption | null;
  bb_tidak_naik_turun_2_bulan?: YaTidakOption | null;
  kontak_erat_tbc?: YaTidakOption | null;
}): boolean {
  let gejalaYaCount = 0;
  if (params.batuk_terus_menerus === "Ya") gejalaYaCount++;
  if (params.demam_lebih_2_minggu === "Ya") gejalaYaCount++;
  if (params.bb_tidak_naik_turun_2_bulan === "Ya") gejalaYaCount++;
  if (params.kontak_erat_tbc === "Ya") gejalaYaCount++;
  return gejalaYaCount >= 2;
}

// ─── Section 4 ───────────────────────────────────────────────────────────────

/**
 * Opsi Choice Chips Kepatuhan Konsumsi TTD & PMT Section 4.
 * (K2_Ibu_Hamil.md §Section 4 — No. 2, No. 4)
 */
export const KONSUMSI_OPTIONS = ["Setiap Hari", "Tidak"] as const;
export type KonsumsiOption = (typeof KONSUMSI_OPTIONS)[number];

/**
 * Schema untuk Section 4 Form K2 Ibu Hamil.
 *
 * 1. Ibu Hamil mendapatkan TTD? — Choice Chips single-select: Ya | Tidak
 *    Jika "Ya" -> Number Input: jumlah tablet TTD.
 * 2. Ibu Hamil konsumsi TTD? — Choice Chips single-select: Setiap Hari | Tidak
 *    Jika mendapatkan TTD "Tidak" -> field dikunci, icon gembok, tooltip, nilai di-deselect.
 * 3. Ibu Hamil mendapatkan PMT Bumil KEK? — Choice Chips single-select: Ya | Tidak
 *    Jika "Ya" -> Text Area: Komposisi dan Jumlah Porsi.
 * 4. Ibu Hamil konsumsi PMT Bumil KEK? — Choice Chips single-select: Setiap Hari | Tidak
 *    Jika mendapatkan PMT "Tidak" -> field dikunci, icon gembok, tooltip, nilai di-deselect.
 *
 * (K2_Ibu_Hamil.md §Section 4)
 */
export const section4Schema = z.object({
  /**
   * 1a. Ibu Hamil mendapatkan TTD? — Ya | Tidak
   */
  ibu_hamil_mendapatkan_ttd: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error: "Pilihan mendapatkan TTD tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 1b. Jumlah tablet TTD — Number Input (muncul jika mendapatkan TTD = "Ya")
   * Helper text: “Tuliskan jumlah tablet TTD”.
   */
  jumlah_tablet_ttd: z
    .number({ invalid_type_error: "Jumlah tablet TTD harus berupa angka." })
    .int({ message: "Jumlah tablet TTD harus berupa bilangan bulat." })
    .nonnegative({ message: "Jumlah tablet TTD tidak boleh negatif." })
    .optional()
    .nullable(),

  /**
   * 2. Ibu Hamil konsumsi TTD? — Setiap Hari | Tidak
   * Ketergantungan terhadap field mendapatkan TTD:
   * Jika tidak mendapatkan TTD, field terkunci/disabled, di-deselect, dan
   * memenuhi kriteria pemicu edukasi TTD.
   */
  ibu_hamil_konsumsi_ttd: z
    .enum(KONSUMSI_OPTIONS, {
      invalid_type_error: "Pilihan konsumsi TTD tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 3a. Ibu Hamil mendapatkan PMT Bumil KEK? — Ya | Tidak
   */
  ibu_hamil_mendapatkan_pmt: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error: "Pilihan mendapatkan PMT tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 3b. Komposisi dan Jumlah Porsi PMT — Text Area (muncul jika mendapatkan PMT = "Ya")
   * Helper text: “Tuliskan Komposisi dan Jumlah Porsi”.
   */
  komposisi_jumlah_porsi_pmt: z.string().max(500).optional().nullable(),

  /**
   * 4. Ibu Hamil konsumsi PMT Bumil KEK? — Setiap Hari | Tidak
   * Ketergantungan terhadap field mendapatkan PMT:
   * Jika tidak mendapatkan PMT, field terkunci/disabled, di-deselect.
   */
  ibu_hamil_konsumsi_pmt: z
    .enum(KONSUMSI_OPTIONS, {
      invalid_type_error: "Pilihan konsumsi PMT tidak valid.",
    })
    .optional()
    .nullable(),
});

export type Section4Input = z.infer<typeof section4Schema>;

/**
 * Evaluasi Kriteria Pemicu Edukasi TTD Section 4.
 *
 * Helper text: "Jika Tidak Konsumsi Setiap Hari, maka berikan Edukasi".
 *
 * Ketergantungan:
 * "Jika sasaran tidak mendapatkan TTD, sistem otomatis memperlakukan kondisi tersebut
 *  sebagai memenuhi kriteria pemicu edukasi TTD."
 * (K2_Ibu_Hamil.md §Section 4 — No. 2)
 */
export function evaluasiKriteriaEdukasiTtd(params: {
  ibu_hamil_mendapatkan_ttd?: YaTidakOption | null;
  ibu_hamil_konsumsi_ttd?: KonsumsiOption | null;
}): boolean {
  if (params.ibu_hamil_mendapatkan_ttd === "Tidak") return true;
  if (params.ibu_hamil_konsumsi_ttd === "Tidak") return true;
  return false;
}

/**
 * Evaluasi Kriteria Pemicu Edukasi PMT Section 4.
 *
 * Helper text: "Jika Tidak Konsumsi Setiap Hari, maka berikan Edukasi".
 * (K2_Ibu_Hamil.md §Section 4)
 */
export function evaluasiKriteriaEdukasiPmt(params: {
  ibu_hamil_konsumsi_pmt?: KonsumsiOption | null;
}): boolean {
  return params.ibu_hamil_konsumsi_pmt === "Tidak";
}

// ─── Section 5 ───────────────────────────────────────────────────────────────

/**
 * Schema untuk Section 5 Form K2 Ibu Hamil.
 *
 * Helper text: “Jika Tidak mengikuti kelas ibu hamil, berikan edukasi”
 * 1. Mengikuti Kelas Ibu? — Choice Chips horizontal, single-select: Ya | Tidak
 *
 * (K2_Ibu_Hamil.md §Section 5)
 */
export const section5Schema = z.object({
  /**
   * 1. Mengikuti Kelas Ibu? — Ya | Tidak
   */
  mengikuti_kelas_ibu: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error: "Pilihan mengikuti kelas ibu tidak valid.",
    })
    .optional()
    .nullable(),
});

export type Section5Input = z.infer<typeof section5Schema>;

/**
 * Evaluasi Kriteria Pemicu Edukasi Kelas Ibu Section 5.
 *
 * Helper text: "Jika Tidak mengikuti kelas ibu hamil, berikan edukasi".
 * (K2_Ibu_Hamil.md §Section 5)
 */
export function evaluasiKriteriaEdukasiKelasIbu(params: {
  mengikuti_kelas_ibu?: YaTidakOption | null;
}): boolean {
  return params.mengikuti_kelas_ibu === "Tidak";
}

// ─── Section 6 ───────────────────────────────────────────────────────────────

/**
 * Schema untuk Section 6 Form K2 Ibu Hamil.
 *
 * 1. Edukasi — Choice Chips horizontal, single-select: Ya | Tidak
 *    Jika "Ya" -> Text Area, helper text: “Tulis edukasi yang diberikan”
 *    Jika "Tidak" -> Text Area, helper text: “Tulis alasan mengapa tidak diberikan edukasi”
 *
 * 2. Rujuk — Choice Chips horizontal, single-select: Ya | Tidak
 *    Jika "Ya" -> Text Area, helper text: “Tulis rujukan yang diberikan”
 *    Jika "Tidak" -> Text Area, helper text: “Alasan/Keterangan (opsional)”
 *
 * (K2_Ibu_Hamil.md §Section 6)
 */
export const section6Schema = z.object({
  /**
   * 1. Edukasi — Choice Chips horizontal, single-select: Ya | Tidak
   */
  edukasi: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error: "Pilihan edukasi tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * Text Area Edukasi
   * Mendukung alias keterangan_edukasi dan deskripsi_edukasi.
   */
  keterangan_edukasi: z.string().max(1000).optional().nullable(),
  deskripsi_edukasi: z.string().max(1000).optional().nullable(),

  /**
   * 2. Rujuk — Choice Chips horizontal, single-select: Ya | Tidak
   */
  rujuk: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error: "Pilihan rujuk tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * Text Area Rujuk
   * Mendukung alias keterangan_rujuk dan deskripsi_rujuk.
   */
  keterangan_rujuk: z.string().max(1000).optional().nullable(),
  deskripsi_rujuk: z.string().max(1000).optional().nullable(),
});

export type Section6Input = z.infer<typeof section6Schema>;

// ─── Full Schema ─────────────────────────────────────────────────────────────

export const formIbuHamilFullSchema = usiaSnapshotSchema
  .merge(namaPasanganSchema)
  .merge(noHpSchema)
  .merge(identitasData1xManualSchema)
  .merge(section1Schema)
  .merge(section2Schema)
  .merge(section3Schema)
  .merge(section4Schema)
  .merge(section5Schema)
  .merge(section6Schema);

export type FormIbuHamilFullInput = z.infer<typeof formIbuHamilFullSchema>;

// ─── Business Rule Evaluators ────────────────────────────────────────────────

export function evaluasiKesimpulanRujukanIbuHamil(payload: Record<string, unknown>): {
  kesimpulanRujukan: boolean;
  indikatorTbcPositif: boolean;
} {
  const isS2Rujuk = evaluasiIndikatorSection2IbuHamil({
    sesuai_kurva_bb: payload["sesuai_kurva_bb"] as SesuaiKurvaOption | null,
    sesuai_kurva_sistole_diastole: payload["sesuai_kurva_sistole_diastole"] as SesuaiKurvaOption | null,
    kek: payload["kek"] as KekOption | null,
  });

  const isS3Rujuk = evaluasiIndikatorSection3IbuHamil({
    batuk_terus_menerus: payload["batuk_terus_menerus"] as YaTidakOption | null,
    demam_lebih_2_minggu: payload["demam_lebih_2_minggu"] as YaTidakOption | null,
    bb_tidak_naik_turun_2_bulan: payload["bb_tidak_naik_turun_2_bulan"] as YaTidakOption | null,
    kontak_erat_tbc: (payload["kontak_erat_tbc"] ?? payload["kontak_erat_pasien_tbc"]) as YaTidakOption | null,
  });

  return {
    kesimpulanRujukan: isS2Rujuk || isS3Rujuk,
    indikatorTbcPositif: isS3Rujuk,
  };
}



