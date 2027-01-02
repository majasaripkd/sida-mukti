import { z } from "zod";
import { getCalendarDateInJakarta } from "@/lib/usia";

/**
 * Validasi nomor HP:
 * - Ditarik otomatis dari tabel master_warga.
 * - Jika kosong, kader dapat melengkapi manual melalui textbox saat skrining.
 * - Regex numerik khusus ^[0-9]+$; modifier opsional/nullable;
 * - Konfigurasi Zod: .optional().or(z.literal('')) agar submit tidak terblokir bila kosong.
 * - Digunakan untuk mencegah hilangnya angka nol di depan nomor telepon.
 * - Maksimal 15 digit mengikuti batas master_warga.no_hp.
 */
export const noHpSkilasSchema = z
  .string()
  .regex(/^[0-9]+$/, "Nomor HP hanya boleh berisi karakter angka.")
  .max(15, "Panjang nomor HP maksimal 15 digit.")
  .optional()
  .or(z.literal(""));

export type NoHpSkilasInput = z.infer<typeof noHpSkilasSchema>;

/**
 * Validasi snapshot usia saat Simpan.
 * Nilai usia wajib dikunci/snapshotted sebagai data statis (hardcoded value)
 * di dalam field JSONB payload_jawaban pada tabel hasil_skrining.
 * Nilai usia yang disimpan pada payload_jawaban tidak boleh tetap terikat pada nilai usia dinamis di master_warga.
 */
export const usiaSnapshotSkilasSchema = z
  .number({
    required_error: "Usia wajib tersedia untuk snapshot hasil skrining.",
    invalid_type_error: "Usia harus berupa bilangan bulat positif.",
  })
  .int("Usia harus berupa bilangan bulat.")
  .nonnegative("Usia tidak boleh bernilai negatif.");

export type UsiaSnapshotSkilasInput = z.infer<typeof usiaSnapshotSkilasSchema>;

export const formSkilasIdentitasSchema = z.object({
  usia_snapshot: usiaSnapshotSkilasSchema,
  no_hp: noHpSkilasSchema,
});

export type FormSkilasIdentitasInput = z.infer<typeof formSkilasIdentitasSchema>;

// ─── Section 1: Waktu ke Posyandu ─────────────────────────────────────────────
// (K3_Skilas.md §Section 1)

/**
 * Validasi Section 1 Form SKILAS:
 * 1. Waktu ke Posyandu
 *    - Diisi manual menggunakan Date picker.
 *    - Pada persistence, merupakan representasi UI dari riwayat_pendaftaran.waktu_daftar;
 *      nilai hasil_skrining.tanggal_kunjungan ditetapkan oleh backend dari
 *      riwayat_pendaftaran.waktu_daftar menggunakan timezone resmi aplikasi.
 *    - Format tampilan/input tanggal: tanggal/bulan/tahun.
 *    - Default nilai tanggal: hari ini (today).
 *    - Wajib dilakukan validasi ketat pada backend dan Zod schema.
 *    - Tanggal yang diinput tidak boleh berada di masa depan.
 *    - Nilai maksimum tanggal yang diperbolehkan adalah tanggal hari ini.
 */
export const section1SkilasSchema = z.object({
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

export type Section1SkilasInput = z.infer<typeof section1SkilasSchema>;

// ─── Section 2: Indikator Skrining SKILAS ──────────────────────────────────────
// (K3_Skilas.md §Section 2)

export const INDIKATOR_KEMAMPUAN_OPTIONS = ["Ya", "Tidak"] as const;
export type IndikatorKemampuanOption = (typeof INDIKATOR_KEMAMPUAN_OPTIONS)[number];

export const INDIKATOR_GEJALA_OPTIONS = ["Ya", "Tidak"] as const;
export type IndikatorGejalaOption = (typeof INDIKATOR_GEJALA_OPTIONS)[number];

export const TES_BISIK_OPTIONS = [
  "Ya",
  "Tidak",
  "Tidak Dapat Dilakukan",
] as const;
export type TesBisikOption = (typeof TES_BISIK_OPTIONS)[number];

/**
 * Zod Schema untuk Section 2 Form SKILAS:
 *
 * 1. Indikator Kemampuan/Fungsional:
 *    1.1. Orientasi waktu dan tempat (Ya | Tidak)
 *    1.2. Mengulang ketiga kata (Ya | Tidak)
 *    1.3. Tes Berdiri dari Kursi (Ya | Tidak)
 *    1.4. Tes Melihat (Ya | Tidak)
 *
 * 2. Indikator Gejala & Risiko:
 *    2.1. BB berkurang >3kg dalam 3 bulan terakhir atau pakaian jadi lebih longgar (Ya | Tidak)
 *    2.2. Hilang nafsu makan/kesulitan makan (Ya | Tidak)
 *    2.3. LiLA < 21 cm (Ya | Tidak)
 *    2.4. Masalah pada mata (sulit lihat jauh, membaca, penyakit mata, sedang dalam pengobatan Hipertensi/diabetes) (Ya | Tidak)
 *    2.5. Gangguan pendengaran, TES BISIK (Ya | Tidak | Tidak Dapat Dilakukan)
 *    2.6. Perasaan sedih, tertekan, atau putus asa (Ya | Tidak)
 *    2.7. Sedikit minat atau kesenangan dalam melakukan sesuatu (Ya | Tidak)
 */
export const section2SkilasSchema = z.object({
  // 1. Indikator Kemampuan/Fungsional
  orientasi_waktu_tempat: z.enum(INDIKATOR_KEMAMPUAN_OPTIONS).optional().nullable(),
  mengulang_ketiga_kata: z.enum(INDIKATOR_KEMAMPUAN_OPTIONS).optional().nullable(),
  tes_berdiri_kursi: z.enum(INDIKATOR_KEMAMPUAN_OPTIONS).optional().nullable(),
  tes_melihat: z.enum(INDIKATOR_KEMAMPUAN_OPTIONS).optional().nullable(),

  // 2. Indikator Gejala & Risiko
  bb_berkurang_3kg: z.enum(INDIKATOR_GEJALA_OPTIONS).optional().nullable(),
  hilang_nafsu_makan: z.enum(INDIKATOR_GEJALA_OPTIONS).optional().nullable(),
  lila_kurang_21cm: z.enum(INDIKATOR_GEJALA_OPTIONS).optional().nullable(),
  masalah_pada_mata: z.enum(INDIKATOR_GEJALA_OPTIONS).optional().nullable(),
  gangguan_pendengaran_tes_bisik: z.enum(TES_BISIK_OPTIONS).optional().nullable(),
  perasaan_sedih_tertekan: z.enum(INDIKATOR_GEJALA_OPTIONS).optional().nullable(),
  sedikit_minat_kesenangan: z.enum(INDIKATOR_GEJALA_OPTIONS).optional().nullable(),
});

export type Section2SkilasInput = z.infer<typeof section2SkilasSchema>;

/**
 * Mengevaluasi indikator Section 2 Form SKILAS:
 *
 * * Kondisi Wajib Rujuk (mengembalikan true):
 *   Apabila terdapat minimal satu kondisi berikut:
 *   - Sasaran menjawab “Tidak” pada salah satu Indikator Kemampuan/Fungsional.
 *   - Sasaran menjawab “Ya” pada salah satu Indikator Gejala & Risiko.
 *   Prinsip bisnis: Jika ditemukan 1 indikator bermasalah, maka sasaran wajib dirujuk.
 *
 * * Kondisi Tidak Wajib Rujuk (mengembalikan false):
 *   Hanya apabila:
 *   - seluruh Indikator Kemampuan/Fungsional dijawab “Ya”; dan
 *   - seluruh Indikator Gejala & Risiko dijawab “Tidak”.
 *
 * * Pengecualian pada Tes Bisik:
 *   - Opsi “Tidak Dapat Dilakukan” harus diabaikan dalam evaluasi indikator.
 *   - Opsi “Tidak Dapat Dilakukan” bersifat netral.
 *   - Pemilihan “Tidak Dapat Dilakukan” pada Tes Bisik tidak memicu status “Wajib Rujuk!”.
 *
 * Status indikator bisnis hasil evaluasi pada section ini menjadi bagian dari
 * dasar penentuan kesimpulan_rujukan oleh backend sesuai spesifikasi database;
 * warna, titik indikator, dan label UI tidak menjadi source of truth.
 *
 * @param data Section2SkilasInput atau Record<string, unknown>
 * @returns boolean - true jika wajib rujuk, false jika tidak wajib rujuk
 */
export function evaluasiIndikatorSection2Skilas(
  data: Partial<Section2SkilasInput> | Record<string, unknown>,
): boolean {
  // 1. Cek apakah ada masalah pada Indikator Kemampuan/Fungsional (dijawab "Tidak")
  const adaMasalahKemampuan =
    data.orientasi_waktu_tempat === "Tidak" ||
    data.mengulang_ketiga_kata === "Tidak" ||
    data.tes_berdiri_kursi === "Tidak" ||
    data.tes_melihat === "Tidak";

  if (adaMasalahKemampuan) {
    return true;
  }

  // 2. Cek apakah ada masalah pada Indikator Gejala & Risiko (dijawab "Ya")
  // Catatan: gangguan_pendengaran_tes_bisik dengan opsi "Tidak Dapat Dilakukan"
  // diabaikan / netral dan TIDAK memicu wajib rujuk.
  const adaMasalahGejala =
    data.bb_berkurang_3kg === "Ya" ||
    data.hilang_nafsu_makan === "Ya" ||
    data.lila_kurang_21cm === "Ya" ||
    data.masalah_pada_mata === "Ya" ||
    data.gangguan_pendengaran_tes_bisik === "Ya" ||
    data.perasaan_sedih_tertekan === "Ya" ||
    data.sedikit_minat_kesenangan === "Ya";

  if (adaMasalahGejala) {
    return true;
  }

  return false;
}

// ─── Section 3: Edukasi dan Rujuk ─────────────────────────────────────────────
// (K3_Skilas.md §Section 3)

export const EDUKASI_RUJUK_SKILAS_OPTIONS = ["Ya", "Tidak"] as const;
export type EdukasiRujukSkilasOption = (typeof EDUKASI_RUJUK_SKILAS_OPTIONS)[number];

/**
 * Zod Schema untuk Section 3 Form SKILAS:
 *
 * 1. Edukasi
 *    - Komponen UI: Choice Chips horizontal (single-select: Ya | Tidak).
 *    - Jika “Ya”: tampilkan Text Area dengan helper text: “Tulis edukasi yang diberikan”
 *    - Jika “Tidak”: tampilkan Text Area dengan helper text: “Tulis alasan mengapa tidak diberikan edukasi”
 *
 * 2. Rujuk
 *    - Komponen UI: Choice Chips horizontal (single-select: Ya | Tidak).
 *    - Jika “Ya”: tampilkan Text Area dengan helper text: “Tulis rujukan yang diberikan”
 *    - Jika “Tidak”: tampilkan Text Area dengan helper text: “Alasan/Keterangan (opsional)”
 */
export const section3SkilasSchema = z
  .object({
    edukasi: z.enum(EDUKASI_RUJUK_SKILAS_OPTIONS, {
      required_error: "Edukasi wajib dipilih.",
      invalid_type_error: "Pilihan edukasi tidak valid.",
    }),
    keterangan_edukasi: z.string().max(1000, "Keterangan edukasi maksimal 1000 karakter.").optional().nullable(),
    rujuk: z.enum(EDUKASI_RUJUK_SKILAS_OPTIONS, {
      required_error: "Rujuk wajib dipilih.",
      invalid_type_error: "Pilihan rujuk tidak valid.",
    }),
    keterangan_rujuk: z.string().max(1000, "Keterangan rujuk maksimal 1000 karakter.").optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.edukasi === "Ya" && (!data.keterangan_edukasi || !data.keterangan_edukasi.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Tulis edukasi yang diberikan wajib diisi.",
        path: ["keterangan_edukasi"],
      });
    }
    if (data.edukasi === "Tidak" && (!data.keterangan_edukasi || !data.keterangan_edukasi.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Tulis alasan mengapa tidak diberikan edukasi wajib diisi.",
        path: ["keterangan_edukasi"],
      });
    }
    if (data.rujuk === "Ya" && (!data.keterangan_rujuk || !data.keterangan_rujuk.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Tulis rujukan yang diberikan wajib diisi.",
        path: ["keterangan_rujuk"],
      });
    }
  });

export type Section3SkilasInput = z.infer<typeof section3SkilasSchema>;

// ─── Full Form SKILAS Schema ──────────────────────────────────────────────────

export const formSkilasFullSchema = formSkilasIdentitasSchema
  .merge(section1SkilasSchema)
  .merge(section2SkilasSchema)
  .merge(
    z.object({
      edukasi: z.enum(EDUKASI_RUJUK_SKILAS_OPTIONS).optional().nullable(),
      keterangan_edukasi: z.string().max(1000, "Keterangan edukasi maksimal 1000 karakter.").optional().nullable(),
      rujuk: z.enum(EDUKASI_RUJUK_SKILAS_OPTIONS).optional().nullable(),
      keterangan_rujuk: z.string().max(1000, "Keterangan rujuk maksimal 1000 karakter.").optional().nullable(),
    }),
  );

export type FormSkilasFullInput = z.infer<typeof formSkilasFullSchema>;

/**
 * Schema ketat untuk validasi kelengkapan form SKILAS sebelum disimpan.
 * Seluruh 11 indikator Section 2 wajib terisi dan Section 3 wajib lengkap.
 */
export const formSkilasStrictSchema = z
  .object({
    usia: usiaSnapshotSkilasSchema,
    no_hp: noHpSkilasSchema,
    waktu_ke_posyandu: z.string().refine(
      (val) => {
        if (!val) return false;
        const d = new Date(val);
        if (Number.isNaN(d.getTime())) return false;
        const { year, month, day } = getCalendarDateInJakarta(new Date());
        const todayEnd = new Date(
          Date.UTC(year, month - 1, day, 23, 59, 59, 999) - 7 * 60 * 60 * 1000,
        );
        return d <= todayEnd;
      },
      { message: "Tanggal maksimum yang diperbolehkan adalah tanggal hari ini." },
    ),
    // Section 2 - 11 Indikator Wajib
    orientasi_waktu_tempat: z.enum(INDIKATOR_KEMAMPUAN_OPTIONS, {
      required_error: "Orientasi waktu dan tempat wajib dijawab.",
    }),
    mengulang_ketiga_kata: z.enum(INDIKATOR_KEMAMPUAN_OPTIONS, {
      required_error: "Mengulang ketiga kata wajib dijawab.",
    }),
    tes_berdiri_kursi: z.enum(INDIKATOR_KEMAMPUAN_OPTIONS, {
      required_error: "Tes Berdiri dari Kursi wajib dijawab.",
    }),
    tes_melihat: z.enum(INDIKATOR_KEMAMPUAN_OPTIONS, {
      required_error: "Tes Melihat wajib dijawab.",
    }),
    bb_berkurang_3kg: z.enum(INDIKATOR_GEJALA_OPTIONS, {
      required_error: "BB berkurang >3kg wajib dijawab.",
    }),
    hilang_nafsu_makan: z.enum(INDIKATOR_GEJALA_OPTIONS, {
      required_error: "Hilang nafsu makan/kesulitan makan wajib dijawab.",
    }),
    lila_kurang_21cm: z.enum(INDIKATOR_GEJALA_OPTIONS, {
      required_error: "LiLA < 21 cm wajib dijawab.",
    }),
    masalah_pada_mata: z.enum(INDIKATOR_GEJALA_OPTIONS, {
      required_error: "Masalah pada mata wajib dijawab.",
    }),
    gangguan_pendengaran_tes_bisik: z.enum(TES_BISIK_OPTIONS, {
      required_error: "Gangguan pendengaran (TES BISIK) wajib dijawab.",
    }),
    perasaan_sedih_tertekan: z.enum(INDIKATOR_GEJALA_OPTIONS, {
      required_error: "Perasaan sedih, tertekan, atau putus asa wajib dijawab.",
    }),
    sedikit_minat_kesenangan: z.enum(INDIKATOR_GEJALA_OPTIONS, {
      required_error: "Sedikit minat atau kesenangan wajib dijawab.",
    }),
    // Section 3
    edukasi: z.enum(EDUKASI_RUJUK_SKILAS_OPTIONS, {
      required_error: "Edukasi wajib dipilih.",
    }),
    keterangan_edukasi: z.string().max(1000, "Keterangan edukasi maksimal 1000 karakter.").optional().nullable(),
    rujuk: z.enum(EDUKASI_RUJUK_SKILAS_OPTIONS, {
      required_error: "Rujuk wajib dipilih.",
    }),
    keterangan_rujuk: z.string().max(1000, "Keterangan rujuk maksimal 1000 karakter.").optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.edukasi === "Ya" && (!data.keterangan_edukasi || !data.keterangan_edukasi.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Tulis edukasi yang diberikan wajib diisi.",
        path: ["keterangan_edukasi"],
      });
    }
    if (data.edukasi === "Tidak" && (!data.keterangan_edukasi || !data.keterangan_edukasi.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Tulis alasan mengapa tidak diberikan edukasi wajib diisi.",
        path: ["keterangan_edukasi"],
      });
    }
    if (data.rujuk === "Ya" && (!data.keterangan_rujuk || !data.keterangan_rujuk.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Tulis rujukan yang diberikan wajib diisi.",
        path: ["keterangan_rujuk"],
      });
    }
  });

export type FormSkilasStrictInput = z.infer<typeof formSkilasStrictSchema>;
