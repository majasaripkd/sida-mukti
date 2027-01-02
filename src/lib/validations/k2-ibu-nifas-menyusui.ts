/**
 * Zod Schemas — Form K2 Ibu Nifas/Menyusui
 *
 * Implementasi per K2_Ibu_NifasMenyusui.md:
 *   §Identitas
 *   §Identitas › Aturan Pengisian Data Persalinan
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
// (K2_Ibu_NifasMenyusui.md §Identitas – Usia)

/**
 * Schema snapshot usia.
 *
 * Usia dikirim sebagai integer non-negatif saat submit agar tersimpan sebagai
 * data statis (hardcoded value) di dalam payload_jawaban JSONB pada tabel
 * hasil_skrining.
 * (K2_Ibu_NifasMenyusui.md §Identitas – Usia)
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
// (K2_Ibu_NifasMenyusui.md §Identitas – Nama Pasangan)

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
// apabila dibiarkan kosong: .optional().or(z.literal(''))
// Input menggunakan type="text" untuk mencegah hilangnya angka nol di depan.
// Panjang maksimal 15 digit mengikuti batas field master_warga.no_hp.
// (K2_Ibu_NifasMenyusui.md §Identitas – No. HP)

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

// ─── §Identitas › Aturan Pengisian Data Persalinan ────────────────────────────
//
// Data Anak Ke, Tempat Bersalin, Cara Persalinan, Berat Badan Sebelum Hamil,
// Tinggi Badan Sebelum Hamil, dan Tanggal Bersalin:
//   - Diisi secara manual hanya 1 kali pada saat skrining pertama.
//   - Setelah data tersimpan, sistem menampilkan data secara otomatis (statis)
//     pada setiap kunjungan selanjutnya sampai status medis sasaran berakhir.
//   - Kunjungan ke-2+: kolom input otomatis berubah menjadi teks biasa / read-only (terkunci).
//   - Setelah status medis berakhir, seluruh data tetap disimpan secara permanen
//     sebagai arsip riwayat medis dan tidak boleh dihapus oleh sistem.
// (K2_Ibu_NifasMenyusui.md §Identitas › Aturan Pengisian Data Persalinan)

/**
 * Opsi Dropdown "Cara Persalinan".
 * (K2_Ibu_NifasMenyusui.md §Identitas › Field dan Tipe Input)
 */
export const CARA_PERSALINAN_OPTIONS = [
  "Normal",
  "Persalinan dengan tindakan",
] as const;

export type CaraPersalinanOption = (typeof CARA_PERSALINAN_OPTIONS)[number];

/**
 * Schema untuk Data 1x Manual Persalinan Form K2 Ibu Nifas/Menyusui.
 *
 * Seluruh field bersifat optional/nullable pada level Zod karena:
 *   - Pada kunjungan pertama: kader mengisi secara manual.
 *   - Pada kunjungan ke-2+: field terkunci (read-only); nilai berasal dari
 *     server (riwayat payload_jawaban hasil_skrining terdahulu) dan tidak
 *     dikirim ulang sebagai input form.
 *
 * (K2_Ibu_NifasMenyusui.md §Identitas › Aturan Pengisian Data Persalinan)
 */
export const identitasData1xPersalinanSchema = z.object({
  /**
   * Anak Ke — Number Input, bilangan bulat positif ≥ 1.
   * (K2_Ibu_NifasMenyusui.md §Identitas › Field dan Tipe Input)
   */
  anak_ke: z
    .number({
      invalid_type_error: "Anak Ke harus berupa angka.",
    })
    .int({ message: "Anak Ke harus berupa bilangan bulat." })
    .min(1, { message: "Anak Ke minimal 1." })
    .optional()
    .nullable(),

  /**
   * Tempat Bersalin — Textbox.
   * (K2_Ibu_NifasMenyusui.md §Identitas › Field dan Tipe Input)
   */
  tempat_bersalin: z.string().max(200).optional().nullable(),

  /**
   * Cara Persalinan — Dropdown.
   * Pilihan: Normal | Persalinan dengan tindakan.
   * (K2_Ibu_NifasMenyusui.md §Identitas › Field dan Tipe Input)
   */
  cara_persalinan: z
    .enum(CARA_PERSALINAN_OPTIONS, {
      invalid_type_error: "Pilihan cara persalinan tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * Berat Badan Sebelum Hamil — Number Input, suffix "kg".
   * (K2_Ibu_NifasMenyusui.md §Identitas › Field dan Tipe Input)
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
   * (K2_Ibu_NifasMenyusui.md §Identitas › Field dan Tipe Input)
   */
  tb_sebelum_hamil: z
    .number({
      invalid_type_error: "Tinggi badan sebelum hamil harus berupa angka.",
    })
    .positive({ message: "Tinggi badan sebelum hamil harus berupa angka positif." })
    .optional()
    .nullable(),

  /**
   * Tanggal Bersalin — Datepicker, format tanggal/bulan/tahun (UI).
   * Disimpan sebagai Date (ISO string) di payload_jawaban.
   * (K2_Ibu_NifasMenyusui.md §Identitas › Field dan Tipe Input)
   */
  tanggal_bersalin: z.coerce
    .date({
      invalid_type_error: "Format tanggal bersalin tidak valid.",
    })
    .optional()
    .nullable(),
});

export type IdentitasData1xPersalinanInput = z.infer<
  typeof identitasData1xPersalinanSchema
>;

// ─── Section 1 ───────────────────────────────────────────────────────────────

/**
 * Schema untuk Section 1 Form K2 Ibu Nifas/Menyusui.
 *
 * 1. Waktu ke Posyandu — Date picker
 *    - Diisi manual menggunakan Date picker.
 *    - Pada persistence, field "Waktu ke Posyandu" merupakan representasi UI dari
 *      riwayat_pendaftaran.waktu_daftar; nilai hasil_skrining.tanggal_kunjungan
 *      tetap ditetapkan oleh backend dari riwayat_pendaftaran.waktu_daftar
 *      menggunakan timezone resmi aplikasi.
 *    - Format: tanggal/bulan/tahun.
 *    - Datepicker dapat mengisi dengan default hari ini (today).
 *    - Backend wajib menerapkan validasi ketat.
 *    - Zod schema wajib menerapkan validasi yang melarang pengisian tanggal di masa depan.
 *    - Tanggal maksimal yang diperbolehkan adalah tanggal hari ini.
 * (K2_Ibu_NifasMenyusui.md §Section 1)
 */
export const section1Schema = z.object({
  /**
   * Waktu ke Posyandu — Date picker.
   * Representasi UI dari riwayat_pendaftaran.waktu_daftar.
   * Maks: hari ini (masa depan dilarang).
   * (K2_Ibu_NifasMenyusui.md §Section 1 — Waktu ke Posyandu)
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
});

export type Section1Input = z.infer<typeof section1Schema>;

// ─── Section 2 ───────────────────────────────────────────────────────────────

/**
 * Opsi Choice Chips "Sesuai Kurva Buku KIA" (evaluasi BB dan Sistole/Diastole).
 * (K2_Ibu_NifasMenyusui.md §Section 2 — No. 2, No. 6)
 */
export const SESUAI_KURVA_OPTIONS = ["Ya", "Tidak"] as const;
export type SesuaiKurvaOption = (typeof SESUAI_KURVA_OPTIONS)[number];

/**
 * Opsi Choice Chips KEK.
 * (K2_Ibu_NifasMenyusui.md §Section 2 — No. 4)
 */
export const KEK_OPTIONS = ["< 23.5 cm", "≥ 23.5 cm"] as const;
export type KekOption = (typeof KEK_OPTIONS)[number];

/**
 * Schema untuk Section 2 Form K2 Ibu Nifas/Menyusui.
 *
 * 1. Berat Badan — Number Input, suffix "kg".
 * 2. Sesuai Kurva Buku KIA (evaluasi BB) — Choice Chips horizontal, single-select: Ya (Hijau) | Tidak (Merah).
 * 3. LiLA — Number Input, suffix "cm".
 * 4. KEK — Choice Chips horizontal, single-select, ditentukan otomatis dari LiLA:
 *    - LiLA < 23.5 cm → "< 23.5 cm"
 *    - LiLA ≥ 23.5 cm → "≥ 23.5 cm"
 *    - Dapat di-override manual (Manual Override via Pop-Up Dialog "LAKUKAN PERUBAHAN OPSI?").
 * 5. Sistole / Diastole — dua kolom Number Input terpisah disejajarkan dengan "/" di antara keduanya, suffix "mmHg".
 * 6. Sesuai Kurva Buku KIA (evaluasi Sistole/Diastole) — Choice Chips horizontal, single-select: Ya (Hijau) | Tidak (Merah).
 *
 * Indikator rujukan otomatis (multi-parameter):
 *   Merah (Wajib Rujuk!) jika:
 *     - sesuai_kurva_bb === "Tidak", ATAU
 *     - sesuai_kurva_sistole_diastole === "Tidak", ATAU
 *     - kek === "< 23.5 cm".
 *   Hijau Daun Segar (Tidak Wajib Rujuk) jika seluruh kondisi pemicu di atas bernilai false.
 *   (K2_Ibu_NifasMenyusui.md §Section 2 — Logika Sistem untuk Indikator)
 *
 * (K2_Ibu_NifasMenyusui.md §Section 2)
 */
export const section2Schema = z.object({
  /**
   * 1. Berat Badan — Number Input, suffix "kg".
   * (K2_Ibu_NifasMenyusui.md §Section 2 — No. 1)
   */
  berat_badan: z
    .number({ invalid_type_error: "Berat badan harus berupa angka." })
    .nonnegative({ message: "Berat badan tidak boleh negatif." })
    .optional()
    .nullable(),

  /**
   * 2. Sesuai Kurva Buku KIA — evaluasi Berat Badan.
   * Choice Chips horizontal single-select: Ya | Tidak.
   * (K2_Ibu_NifasMenyusui.md §Section 2 — No. 2)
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
   * (K2_Ibu_NifasMenyusui.md §Section 2 — No. 3)
   */
  lila: z
    .number({ invalid_type_error: "LiLA harus berupa angka." })
    .nonnegative({ message: "LiLA tidak boleh negatif." })
    .optional()
    .nullable(),

  /**
   * 4. KEK — Choice Chips horizontal single-select.
   * Ditentukan otomatis dari LiLA; dapat di-override manual.
   * (K2_Ibu_NifasMenyusui.md §Section 2 — No. 4)
   */
  kek: z
    .enum(KEK_OPTIONS, {
      invalid_type_error: "Pilihan KEK tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 5a. Sistole — Number Input, suffix "mmHg".
   * (K2_Ibu_NifasMenyusui.md §Section 2 — No. 5)
   */
  sistole: z
    .number({ invalid_type_error: "Sistole harus berupa angka." })
    .nonnegative({ message: "Sistole tidak boleh negatif." })
    .optional()
    .nullable(),

  /**
   * 5b. Diastole — Number Input, suffix "mmHg".
   * (K2_Ibu_NifasMenyusui.md §Section 2 — No. 5)
   */
  diastole: z
    .number({ invalid_type_error: "Diastole harus berupa angka." })
    .nonnegative({ message: "Diastole tidak boleh negatif." })
    .optional()
    .nullable(),

  /**
   * 6. Sesuai Kurva Buku KIA — evaluasi Sistole/Diastole.
   * Choice Chips horizontal single-select: Ya | Tidak.
   * (K2_Ibu_NifasMenyusui.md §Section 2 — No. 6)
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
 * Evaluasi Indikator Rujukan Otomatis Section 2 Form K2 Ibu Nifas/Menyusui.
 *
 * Indikator bernilai:
 *   - Merah (Wajib Rujuk!) jika salah satu kriteria terpenuhi:
 *     - Value Sesuai Kurva Buku KIA pada evaluasi Berat Badan == "Tidak"; ATAU
 *     - Value Sesuai Kurva Buku KIA pada evaluasi Sistole/Diastole == "Tidak"; ATAU
 *     - Value KEK == "< 23.5 cm".
 *   - Hijau Daun Segar (Tidak Wajib Rujuk) jika seluruh kondisi pemicu di atas bernilai false.
 *
 * Status indikator bisnis hasil evaluasi pada section ini menjadi bagian dari dasar penentuan
 * kesimpulan_rujukan oleh backend sesuai spesifikasi database; warna, titik indikator, dan
 * label UI tidak menjadi source of truth.
 *
 * (K2_Ibu_NifasMenyusui.md §Section 2 — Logika Sistem untuk Indikator)
 */
export function evaluasiIndikatorSection2IbuNifasMenyusui(params: {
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

// ─── Konstanta Umum: Ya / Tidak ───────────────────────────────────────────────

export const YA_TIDAK_OPTIONS = ["Ya", "Tidak"] as const;
export type YaTidakOption = (typeof YA_TIDAK_OPTIONS)[number];

// ─── Section 3 ───────────────────────────────────────────────────────────────

/**
 * Schema untuk Section 3 Form K2 Ibu Nifas/Menyusui (Gejala TBC).
 *
 * Helper text: “Jika 2 gejala terpenuhi, maka sasaran wajib rujuk”.
 *
 * 1. Batuk terus menerus — Choice Chips horizontal, single-select: Ya | Tidak
 * 2. Demam lebih dari ≥2 minggu — Choice Chips horizontal, single-select: Ya | Tidak
 * 3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut — Choice Chips horizontal, single-select: Ya | Tidak
 * 4. Kontak erat dengan Pasien TBC — Choice Chips horizontal, single-select: Ya | Tidak
 *
 * Indikator otomatis:
 *   - Merah (Wajib Rujuk!) jika kriteria terpenuhi (≥ 2 gejala bernilai "Ya").
 *   - Hijau Daun Segar (Tidak Wajib Rujuk) jika kriteria tidak terpenuhi (< 2 gejala bernilai "Ya").
 *
 * (K2_Ibu_NifasMenyusui.md §Section 3)
 */
export const section3Schema = z.object({
  /**
   * 1. Batuk terus menerus — Choice Chips horizontal, single-select: Ya | Tidak
   */
  batuk_terus_menerus: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error: "Pilihan batuk terus menerus tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 2. Demam lebih dari ≥2 minggu — Choice Chips horizontal, single-select: Ya | Tidak
   */
  demam_lebih_2_minggu: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error: "Pilihan demam lebih dari ≥2 minggu tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut — Choice Chips horizontal, single-select: Ya | Tidak
   */
  bb_tidak_naik_turun_2_bulan: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error:
        "Pilihan berat badan tidak naik atau turun dalam 2 bulan berturut-turut tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 4. Kontak erat dengan Pasien TBC — Choice Chips horizontal, single-select: Ya | Tidak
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
 * Evaluasi Indikator Rujukan Otomatis Section 3 Form K2 Ibu Nifas/Menyusui.
 *
 * Indikator bernilai:
 *   - Merah (Wajib Rujuk!) jika kriteria terpenuhi (jumlah gejala "Ya" ≥ 2).
 *   - Hijau Daun Segar (Tidak Wajib Rujuk) jika kriteria tidak terpenuhi (jumlah gejala "Ya" < 2).
 *
 * (K2_Ibu_NifasMenyusui.md §Section 3 — Logika Sistem untuk Indikator)
 */
export function evaluasiIndikatorSection3IbuNifasMenyusui(params: {
  batuk_terus_menerus?: YaTidakOption | null;
  demam_lebih_2_minggu?: YaTidakOption | null;
  bb_tidak_naik_turun_2_bulan?: YaTidakOption | null;
  kontak_erat_tbc?: YaTidakOption | null;
}): boolean {
  let countGejala = 0;
  if (params.batuk_terus_menerus === "Ya") countGejala++;
  if (params.demam_lebih_2_minggu === "Ya") countGejala++;
  if (params.bb_tidak_naik_turun_2_bulan === "Ya") countGejala++;
  if (params.kontak_erat_tbc === "Ya") countGejala++;
  return countGejala >= 2;
}

// ─── Section 4 ───────────────────────────────────────────────────────────────

/**
 * Schema untuk Section 4 Form K2 Ibu Nifas/Menyusui.
 *
 * Helper text: “Jika tidak konsumsi Vitamin A, Menyusui, dan tidak mengikuti KB, maka berikan edukasi”.
 *
 * Logika Sistem:
 *   - Pertanyaan 1 dan 2 selalu aktif baik untuk sasaran berstatus Ibu Nifas maupun Ibu Menyusui.
 *   - Pertanyaan 2 (Konsumsi Vitamin A) dapat dipilih bebas (Ya | Tidak) tanpa penguncian.
 *   - Evaluasi kriteria edukasi berlaku setara bagi Ibu Nifas maupun Ibu Menyusui berdasarkan data riil konsumsi Vitamin A.
 *   - Pemicu edukasi memvalidasi parameter:
 *       1. status konsumsi Vitamin A
 *       2. status Menyusui
 *       3. status KB
 *
 * 1. Ibu Nifas mendapatkan Vitamin A? — Choice Chips horizontal (Ya | Tidak).
 *    Jika "Ya", Number Input jumlah kapsul (helper text: "Tuliskan jumlah kapsul").
 * 2. Konsumsi Vitamin A? — Choice Chips horizontal (Ya | Tidak).
 * 3. Menyusui? — Choice Chips horizontal (Ya | Tidak).
 * 4. Mengikuti KB Pasca Persalinan? — Choice Chips horizontal (Ya | Tidak).
 *
 * (K2_Ibu_NifasMenyusui.md §Section 4)
 */
export const section4Schema = z.object({
  /**
   * 1. Ibu Nifas mendapatkan Vitamin A? — Ya | Tidak
   */
  ibu_nifas_dapat_vit_a: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error: "Pilihan mendapatkan Vitamin A tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * Jumlah kapsul Vitamin A (jika mendapatkan Vitamin A == "Ya")
   * Helper text: "Tuliskan jumlah kapsul".
   */
  jumlah_kapsul_vit_a: z
    .number({
      invalid_type_error: "Jumlah kapsul harus berupa angka.",
    })
    .int({ message: "Jumlah kapsul harus berupa bilangan bulat." })
    .positive({ message: "Jumlah kapsul harus berupa angka positif." })
    .optional()
    .nullable(),

  /**
   * 2. Konsumsi Vitamin A? — Ya | Tidak
   */
  konsumsi_vit_a: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error: "Pilihan konsumsi Vitamin A tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 3. Menyusui? — Ya | Tidak
   */
  menyusui: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error: "Pilihan menyusui tidak valid.",
    })
    .optional()
    .nullable(),

  /**
   * 4. Mengikuti KB Pasca Persalinan? — Ya | Tidak
   */
  kb_pasca_persalinan: z
    .enum(YA_TIDAK_OPTIONS, {
      invalid_type_error: "Pilihan mengikuti KB pasca persalinan tidak valid.",
    })
    .optional()
    .nullable(),
});

export type Section4Input = z.infer<typeof section4Schema>;

/**
 * Evaluasi Kriteria Pemicu Edukasi Section 4 Form K2 Ibu Nifas/Menyusui.
 *
 * Helper text: “Jika tidak konsumsi Vitamin A, Menyusui, dan tidak mengikuti KB, maka berikan edukasi”.
 *
 * Logika Sistem:
 *   - Evaluasi berlaku setara dan konsisten bagi Ibu Nifas maupun Ibu Menyusui berdasarkan data riil konsumsi Vitamin A.
 *   - Sasaran dievaluasi tidak konsumsi Vitamin A jika:
 *       1. Menjawab "Tidak" pada konsumsi Vitamin A; ATAU
 *       2. Menjawab "Tidak" pada penerimaan Vitamin A (dan konsumsi Vitamin A bukan "Ya").
 *   - Parameter pemicu edukasi:
 *       1. status konsumsi Vitamin A: true jika konsumsi_vit_a === "Tidak" ATAU (ibu_nifas_dapat_vit_a === "Tidak" && konsumsi_vit_a !== "Ya").
 *       2. status Menyusui: true jika menyusui === "Ya".
 *       3. status KB: true jika kb_pasca_persalinan === "Tidak".
 *
 * (K2_Ibu_NifasMenyusui.md §Section 4)
 */
export function evaluasiKriteriaEdukasiSection4IbuNifasMenyusui(params: {
  statusMedis?: string | null;
  ibu_nifas_dapat_vit_a?: YaTidakOption | null;
  konsumsi_vit_a?: YaTidakOption | null;
  menyusui?: YaTidakOption | null;
  kb_pasca_persalinan?: YaTidakOption | null;
}): boolean {
  // 1. Status konsumsi Vitamin A:
  // Berlaku konsisten dan setara bagi Ibu Nifas maupun Ibu Menyusui berdasarkan data riil.
  let vitATidakKonsumsi = false;
  if (params.konsumsi_vit_a === "Tidak") {
    vitATidakKonsumsi = true;
  } else if (params.ibu_nifas_dapat_vit_a === "Tidak" && params.konsumsi_vit_a !== "Ya") {
    vitATidakKonsumsi = true;
  }

  // 2. Status Menyusui ("Menyusui")
  const isMenyusui = params.menyusui === "Ya";

  // 3. Status KB ("tidak mengikuti KB")
  const isTidakKb = params.kb_pasca_persalinan === "Tidak";

  return vitATidakKonsumsi && isMenyusui && isTidakKb;
}

// ─── Section 5 ───────────────────────────────────────────────────────────────

/**
 * Schema untuk Section 5 Form K2 Ibu Nifas/Menyusui.
 *
 * 1. Edukasi — Choice Chips horizontal, single-select: Ya | Tidak
 *    Jika "Ya" -> Text Area, helper text: “Tulis edukasi yang diberikan”
 *    Jika "Tidak" -> Text Area, helper text: “Tulis alasan mengapa tidak diberikan edukasi”
 *
 * 2. Rujuk — Choice Chips horizontal, single-select: Ya | Tidak
 *    Jika "Ya" -> Text Area, helper text: “Tulis rujukan yang diberikan”
 *    Jika "Tidak" -> Text Area, helper text: “Alasan/Keterangan (opsional)”
 *
 * (K2_Ibu_NifasMenyusui.md §Section 5)
 */
export const section5Schema = z.object({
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
   * Text Area Edukasi (helper text tergantung pilihan Ya / Tidak).
   */
  keterangan_edukasi: z.string().max(1000).optional().nullable(),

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
   * Text Area Rujuk (helper text tergantung pilihan Ya / Tidak).
   */
  keterangan_rujuk: z.string().max(1000).optional().nullable(),
});

export type Section5Input = z.infer<typeof section5Schema>;

/**
 * Combined Schema Form K2 Ibu Nifas/Menyusui mencakup seluruh section:
 * Identitas Snapshot, Data 1x Manual, Section 1, Section 2, Section 3, Section 4, Section 5.
 */
export const formIbuNifasMenyusuiFullSchema = usiaSnapshotSchema
  .merge(namaPasanganSchema)
  .merge(noHpSchema)
  .merge(identitasData1xPersalinanSchema)
  .merge(section1Schema)
  .merge(section2Schema)
  .merge(section3Schema)
  .merge(section4Schema)
  .merge(section5Schema);

export type FormIbuNifasMenyusuiFullInput = z.infer<
  typeof formIbuNifasMenyusuiFullSchema
>;

export function evaluasiKesimpulanRujukanIbuNifasMenyusui(payload: Record<string, unknown>): {
  kesimpulanRujukan: boolean;
  indikatorTbcPositif: boolean;
} {
  const isS2Rujuk = evaluasiIndikatorSection2IbuNifasMenyusui({
    sesuai_kurva_bb: payload["sesuai_kurva_bb"] as SesuaiKurvaOption | null,
    sesuai_kurva_sistole_diastole: payload["sesuai_kurva_sistole_diastole"] as SesuaiKurvaOption | null,
    kek: payload["kek"] as KekOption | null,
  });

  const isS3Rujuk = evaluasiIndikatorSection3IbuNifasMenyusui({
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

