/**
 * Zod Schemas — Form K2 Bayi/Balita/Apras
 *
 * Implementasi per K2_BayiBalitaApras.md §Identitas
 * > Aturan Pengisian Data Identitas yang Diisi 1x secara Manual:
 *
 *   1. Berat Badan Lahir — Number Input, suffix kg.
 *   2. Tinggi Badan Lahir — Number Input, suffix cm.
 *
 * Kedua field ini hanya diisi 1x pada saat skrining pertama.
 * Setelah tersimpan, nilai dibaca dari riwayat payload_jawaban hasil_skrining
 * sebelumnya dan ditampilkan sebagai teks biasa (read-only/terkunci) pada
 * kunjungan ke-2 dan seterusnya sampai status usia sasaran berakhir.
 *
 * Data tetap disimpan secara permanen sebagai arsip riwayat medis dan tidak
 * boleh dihapus oleh sistem.
 *
 * Field bersifat opsional pada Zod (tidak memblokir submit) karena:
 *   - Backend menentukan apakah ini kunjungan pertama atau bukan berdasarkan
 *     riwayat hasil_skrining di database.
 *   - Pada kunjungan ke-2+, nilai dikirim dari server (bukan diinput ulang).
 */

import { z } from "zod";
import { getCalendarDateInJakarta } from "@/lib/usia";

// ─── §Identitas — Data 1x Manual: Berat Badan Lahir & Tinggi Badan Lahir ────

/**
 * Schema untuk data identitas yang diisi 1x secara manual pada Form K2
 * Bayi/Balita/Apras: Berat Badan Lahir dan Tinggi Badan Lahir.
 *
 * Kedua field bersifat opsional pada level Zod:
 *   - Pada kunjungan pertama: kader mengisi kedua field secara manual.
 *   - Pada kunjungan ke-2+: field terkunci (read-only); nilai berasal dari
 *     server yang dibaca dari payload_jawaban hasil_skrining terdahulu.
 *   - Nilai disimpan di dalam payload_jawaban (JSONB) pada tabel hasil_skrining.
 */
export const identitasData1xManualSchema = z.object({
  /**
   * Berat Badan Lahir — Number Input, suffix kg.
   * Opsional: tidak memblokir submit apabila tidak diisi.
   */
  berat_badan_lahir: z
    .number({
      invalid_type_error: "Berat badan lahir harus berupa angka.",
    })
    .positive({ message: "Berat badan lahir harus berupa angka positif." })
    .optional()
    .nullable(),

  /**
   * Tinggi Badan Lahir — Number Input, suffix cm.
   * Opsional: tidak memblokir submit apabila tidak diisi.
   */
  tinggi_badan_lahir: z
    .number({
      invalid_type_error: "Tinggi badan lahir harus berupa angka.",
    })
    .positive({ message: "Tinggi badan lahir harus berupa angka positif." })
    .optional()
    .nullable(),
});

export type IdentitasData1xManualInput = z.infer<
  typeof identitasData1xManualSchema
>;

// ─── Section 1 ───────────────────────────────────────────────────────────────

/**
 * Schema untuk Section 1 Form K2 Bayi/Balita/Apras.
 *
 * Catatan: "Usia Bulan" ditarik otomatis dari master_warga dan snapshot
 * disimpan di backend, sehingga tidak perlu field form submission manual.
 */
export const section1Schema = z.object({
  /**
   * Waktu ke Posyandu — Date picker
   * Format: tanggal/bulan/tahun
   * Validasi ketat: masa depan dilarang, maks hari ini.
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
   * Checklist Perkembangan — Choice Chips horizontal (single-select)
   * Opsi: Lengkap | Tidak Lengkap
   */
  checklist_perkembangan: z.enum(["Lengkap", "Tidak Lengkap"], {
    required_error: "Checklist perkembangan wajib dipilih.",
  }),
});

export type Section1Input = z.infer<typeof section1Schema>;

// ─── Section 2 ───────────────────────────────────────────────────────────────

/**
 * Schema untuk Section 2 Form K2 Bayi/Balita/Apras.
 *
 * Semua field kesimpulan (Choice Chips) bersifat opsional/nullable:
 *   - Berlaku untuk seluruh sasaran: Bayi, Balita, dan Apras (0–71 bulan).
 *   - Kesimpulan Penimbangan BB (No. 2): opsional jika tidak ada riwayat bulan
 *     sebelumnya (nilai kosong disimpan sebagai NULL).
 *
 * Ref: K2_BayiBalitaApras.md §Section 2.
 */
export const section2Schema = z.object({
  /**
   * 1. Berat Badan Sasaran — Number Input, suffix kg.
   */
  berat_badan: z
    .number({ invalid_type_error: "Berat badan harus berupa angka." })
    .nonnegative({ message: "Berat badan tidak boleh negatif." })
    .optional()
    .nullable(),

  /**
   * 2. Kesimpulan Hasil Penimbangan BB sasaran dibandingkan bulan sebelumnya.
   * Berlaku untuk seluruh sasaran: Bayi, Balita, dan Apras (0–71 bulan).
   * Opsional jika tidak ada riwayat penimbangan bulan sebelumnya (kader boleh mengosongkan).
   */
  kesimpulan_penimbangan_bb: z
    .enum(["Berat badan naik (N)", "Berat badan tidak naik (T)"])
    .optional()
    .nullable(),

  /**
   * 3. Kesimpulan Hasil Pengukuran BB/Usia 0-71 bulan.
   * Berlaku untuk seluruh sasaran: Bayi, Balita, dan Apras.
   */
  kesimpulan_bb_usia: z
    .enum([
      "Berat badan sangat kurang",
      "Berat badan kurang",
      "Berat badan normal",
      "Risiko berat badan lebih",
    ])
    .optional()
    .nullable(),

  /**
   * 4. Panjang/Tinggi Badan Sasaran — Number Input, suffix cm.
   */
  panjang_tinggi_badan: z
    .number({ invalid_type_error: "Panjang/tinggi badan harus berupa angka." })
    .nonnegative({ message: "Panjang/tinggi badan tidak boleh negatif." })
    .optional()
    .nullable(),

  /**
   * 5. Kesimpulan Hasil Pengukuran PB/TB usia 0-71 bulan.
   * Berlaku untuk seluruh sasaran: Bayi, Balita, dan Apras.
   */
  kesimpulan_pb_tb: z
    .enum(["Sangat Pendek dan Pendek", "Normal", "Tinggi melebihi normal"])
    .optional()
    .nullable(),

  /**
   * 6. Kesimpulan Hasil Pengukuran BB/PB atau BB/TB.
   * Berlaku untuk seluruh sasaran: Bayi, Balita, dan Apras.
   */
  kesimpulan_bb_pb_tb: z
    .enum([
      "Gizi Buruk",
      "Gizi Kurang",
      "Gizi Baik",
      "Berisiko Gizi Lebih",
      "Gizi Lebih",
      "Obesitas",
    ])
    .optional()
    .nullable(),

  /**
   * 7. Lingkar Kepala Sasaran — Number Input, suffix cm.
   */
  lingkar_kepala: z
    .number({ invalid_type_error: "Lingkar kepala harus berupa angka." })
    .nonnegative({ message: "Lingkar kepala tidak boleh negatif." })
    .optional()
    .nullable(),

  /**
   * 8. Kesimpulan Hasil Pengukuran Lingkar Kepala 0-71 bulan.
   * Berlaku untuk seluruh sasaran: Bayi, Balita, dan Apras.
   */
  kesimpulan_lingkar_kepala: z
    .enum(["Melebihi normal", "Normal", "Kurang dari normal"])
    .optional()
    .nullable(),

  /**
   * 9. LiLA Sasaran — Number Input, suffix cm.
   * Dibuka untuk seluruh rentang usia 0-71 bulan (Bayi, Balita, dan Apras).
   */
  lila: z
    .number({ invalid_type_error: "LiLA harus berupa angka." })
    .nonnegative({ message: "LiLA tidak boleh negatif." })
    .optional()
    .nullable(),

  /**
   * 10. Hasil LiLA Sasaran — Choice Chips.
   * Dibuka untuk seluruh rentang usia 0-71 bulan (Bayi, Balita, dan Apras).
   */
  hasil_lila: z
    .enum(["Gizi Kurang", "Normal", "Gizi Buruk"])
    .optional()
    .nullable(),
});

export type Section2Input = z.infer<typeof section2Schema>;

// ─── Section 3 ───────────────────────────────────────────────────────────────

/**
 * Schema untuk Section 3 Form K2 Bayi/Balita/Apras.
 *
 * Menggunakan Choice Chips horizontal (single-select) dengan opsi Ya/Tidak.
 */
export const section3Schema = z.object({
  batuk_terus_menerus: z.enum(["Ya", "Tidak"], {
    required_error: "Batuk terus menerus wajib dipilih.",
  }),
  demam_lebih_2_minggu: z.enum(["Ya", "Tidak"], {
    required_error: "Demam lebih dari ≥2 minggu wajib dipilih.",
  }),
  bb_tidak_naik_turun_2_bulan: z.enum(["Ya", "Tidak"], {
    required_error: "Berat Badan tidak naik/turun 2 bulan wajib dipilih.",
  }),
  kontak_erat_pasien_tbc: z.enum(["Ya", "Tidak"], {
    required_error: "Kontak erat dengan pasien TBC wajib dipilih.",
  }),
});

export type Section3Input = z.infer<typeof section3Schema>;

// ─── Section 4 ───────────────────────────────────────────────────────────────

/**
 * Schema untuk Section 4 Form K2 Bayi/Balita/Apras.
 * Seluruh opsi pilihan (ASI Eksklusif, MP ASI, Obat Cacing, dll.) berlaku untuk seluruh sasaran: Bayi, Balita, dan Apras (0–71 bulan).
 */
export const section4ObjectSchema = z.object({
  asi_eksklusif: z.enum(["Ya", "Tidak"]).optional().nullable(),
  mp_asi: z.enum(["Ya", "Tidak"]).optional().nullable(),
  imunisasi: z.enum(["Ya", "Tidak"], {
    required_error: "Imunisasi wajib dipilih.",
  }),
  jenis_imunisasi: z.string().max(500).optional().nullable(),
  vitamin_a: z.enum(["Ya", "Tidak"]).optional().nullable(),
  obat_cacing: z.enum(["Ya", "Tidak"]).optional().nullable(),
  mt_pangan_lokal: z.enum(["Ya", "Tidak"], {
    required_error: "MT Pangan Lokal wajib dipilih.",
  }),
  porsi_mt_pangan_lokal: z.string().max(500).optional().nullable(),
  gejala_sakit: z.enum(["Ya", "Tidak"], {
    required_error: "Gejala Sakit wajib dipilih.",
  }),
  deskripsi_gejala_sakit: z.string().max(1000).optional().nullable(),
});

export const section4Schema = section4ObjectSchema.superRefine((data, ctx) => {
  if (data.imunisasi === "Ya" && !data.jenis_imunisasi?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Jenis imunisasi wajib diisi jika memilih Ya.",
      path: ["jenis_imunisasi"],
    });
  }
  if (data.mt_pangan_lokal === "Ya" && !data.porsi_mt_pangan_lokal?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Porsi MT wajib diisi jika memilih Ya.",
      path: ["porsi_mt_pangan_lokal"],
    });
  }
  if (data.gejala_sakit === "Ya" && !data.deskripsi_gejala_sakit?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Gejala penyakit wajib diisi jika memilih Ya.",
      path: ["deskripsi_gejala_sakit"],
    });
  }
});

export type Section4Input = z.infer<typeof section4Schema>;

// ─── Section 5 ───────────────────────────────────────────────────────────────

/**
 * Schema untuk Section 5 Form K2 Bayi/Balita/Apras.
 */
export const section5ObjectSchema = z.object({
  edukasi: z.enum(["Ya", "Tidak"], {
    required_error: "Edukasi wajib dipilih.",
  }),
  deskripsi_edukasi: z.string().max(1000).optional().nullable(),
  rujuk: z.enum(["Ya", "Tidak"], {
    required_error: "Rujuk wajib dipilih.",
  }),
  deskripsi_rujuk: z.string().max(1000).optional().nullable(),
});

export const section5Schema = section5ObjectSchema.superRefine((data, ctx) => {
  if (data.edukasi === "Ya" && !data.deskripsi_edukasi?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Keterangan edukasi wajib diisi jika memilih Ya.",
      path: ["deskripsi_edukasi"],
    });
  }
  if (data.edukasi === "Tidak" && !data.deskripsi_edukasi?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Alasan tidak diberikan edukasi wajib diisi jika memilih Tidak.",
      path: ["deskripsi_edukasi"],
    });
  }
  if (data.rujuk === "Ya" && !data.deskripsi_rujuk?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Tulis rujukan yang diberikan wajib diisi jika memilih Ya.",
      path: ["deskripsi_rujuk"],
    });
  }
});

export type Section5Input = z.infer<typeof section5Schema>;

// ─── Full Schema ─────────────────────────────────────────────────────────────

export const formBayiBalitaAprasFullSchema = identitasData1xManualSchema
  .merge(section1Schema)
  .merge(section2Schema)
  .merge(section3Schema)
  .merge(section4ObjectSchema)
  .merge(section5ObjectSchema);

export type FormBayiBalitaAprasFullInput = z.infer<
  typeof formBayiBalitaAprasFullSchema
>;

// ─── Business Rule Evaluators ────────────────────────────────────────────────

export function evaluasiIndikatorSection2BayiBalitaApras(params: {
  kesimpulan_penimbangan_bb?: string | null;
  kesimpulan_bb_usia?: string | null;
  kesimpulan_pb_tb?: string | null;
  kesimpulan_bb_pb_tb?: string | null;
  kesimpulan_lingkar_kepala?: string | null;
  hasil_lila?: string | null;
}): boolean {
  return (
    params.kesimpulan_penimbangan_bb === "Berat badan tidak naik (T)" ||
    params.kesimpulan_bb_usia === "Berat badan sangat kurang" ||
    params.kesimpulan_bb_usia === "Risiko berat badan lebih" ||
    params.kesimpulan_pb_tb === "Sangat Pendek dan Pendek" ||
    params.kesimpulan_bb_pb_tb === "Gizi Buruk" ||
    params.kesimpulan_bb_pb_tb === "Gizi Kurang" ||
    params.kesimpulan_bb_pb_tb === "Berisiko Gizi Lebih" ||
    params.kesimpulan_bb_pb_tb === "Gizi Lebih" ||
    params.kesimpulan_bb_pb_tb === "Obesitas" ||
    params.kesimpulan_lingkar_kepala === "Melebihi normal" ||
    params.kesimpulan_lingkar_kepala === "Kurang dari normal" ||
    params.hasil_lila === "Gizi Buruk" ||
    params.hasil_lila === "Gizi Kurang"
  );
}

export function evaluasiIndikatorSection3BayiBalitaApras(params: {
  batuk_terus_menerus?: string | null;
  demam_lebih_2_minggu?: string | null;
  bb_tidak_naik_turun_2_bulan?: string | null;
  kontak_erat_pasien_tbc?: string | null;
}): boolean {
  const count = [
    params.batuk_terus_menerus,
    params.demam_lebih_2_minggu,
    params.bb_tidak_naik_turun_2_bulan,
    params.kontak_erat_pasien_tbc,
  ].filter((v) => v === "Ya").length;
  return count >= 2;
}

export function evaluasiKesimpulanRujukanBayiBalitaApras(payload: Record<string, unknown>): {
  kesimpulanRujukan: boolean;
  indikatorTbcPositif: boolean;
} {
  const isS2Rujuk = evaluasiIndikatorSection2BayiBalitaApras({
    kesimpulan_penimbangan_bb: payload["kesimpulan_penimbangan_bb"] as string | null,
    kesimpulan_bb_usia: payload["kesimpulan_bb_usia"] as string | null,
    kesimpulan_pb_tb: payload["kesimpulan_pb_tb"] as string | null,
    kesimpulan_bb_pb_tb: payload["kesimpulan_bb_pb_tb"] as string | null,
    kesimpulan_lingkar_kepala: payload["kesimpulan_lingkar_kepala"] as string | null,
    hasil_lila: payload["hasil_lila"] as string | null,
  });

  const isS3Rujuk = evaluasiIndikatorSection3BayiBalitaApras({
    batuk_terus_menerus: payload["batuk_terus_menerus"] as string | null,
    demam_lebih_2_minggu: payload["demam_lebih_2_minggu"] as string | null,
    bb_tidak_naik_turun_2_bulan: payload["bb_tidak_naik_turun_2_bulan"] as string | null,
    kontak_erat_pasien_tbc: (payload["kontak_erat_pasien_tbc"] ?? payload["kontak_erat_tbc"]) as string | null,
  });

  return {
    kesimpulanRujukan: isS2Rujuk || isS3Rujuk,
    indikatorTbcPositif: isS3Rujuk,
  };
}

