import { z } from "zod";
import { getTodayJakartaDateString } from "@/lib/validations/bidan";

/**
 * Zod Schemas — Form Skrining K3: Kesehatan Jiwa
 * Dokumen Sumber: _Global/K3_Kesehatan_Jiwa.md §Identitas
 */

/**
 * Validasi nomor HP:
 * - Ditarik otomatis dari tabel master_warga.
 * - Jika data no_hp pada tabel master_warga kosong, kader dapat melengkapinya
 *   secara manual melalui Textbox pada saat skrining.
 * - Input text form wajib menggunakan validasi regex numerik ^[0-9]+$.
 * - Validasi Zod wajib dikonfigurasi dengan modifier opsional/nullable, seperti
 *   .optional().or(z.literal('')), agar proses submit tidak terblokir apabila input dibiarkan kosong.
 * - Input harus diperlakukan sebagai text/string, bukan numeric type, untuk mencegah hilangnya
 *   angka nol (0) di depan nomor telepon.
 * - Panjang nilai no_hp maksimal 15 digit untuk mengikuti batas field master_warga.no_hp.
 * (K3_Kesehatan_Jiwa.md §Identitas – No. HP)
 */
export const noHpKesehatanJiwaSchema = z
  .string()
  .regex(/^[0-9]+$/, "No. HP hanya boleh berisi angka (0-9).")
  .max(15, "Panjang No. HP maksimal 15 digit.")
  .optional()
  .or(z.literal(""));

export type NoHpKesehatanJiwaInput = z.infer<typeof noHpKesehatanJiwaSchema>;

/**
 * Validasi snapshot usia saat Simpan:
 * - Ditarik otomatis dari tabel master_warga.
 * - Nilai usia wajib dikunci (snapshotted).
 * - Pada saat tombol “Simpan” ditekan, nilai usia wajib disimpan sebagai data statis
 *   (hardcoded value) di dalam field JSONB payload_jawaban pada tabel hasil_skrining.
 * - Nilai usia yang telah tersimpan pada hasil skrining historis tidak boleh ikut
 *   berubah atau ter-update ketika usia warga bertambah secara dinamis di tabel master_warga.
 * - Tujuannya adalah agar usia yang tercantum pada dokumen hasil skrining di masa lalu tetap permanen.
 * - Seluruh hasil pengisian Form Kesehatan Jiwa wajib disimpan pada tabel hasil_skrining.
 * (K3_Kesehatan_Jiwa.md §Identitas – Usia)
 */
export const usiaSnapshotKesehatanJiwaSchema = z
  .number({
    required_error: "Usia wajib tersedia untuk snapshot hasil skrining.",
    invalid_type_error: "Usia harus berupa angka.",
  })
  .int("Usia harus berupa bilangan bulat.")
  .nonnegative("Usia tidak boleh bernilai negatif.");

export type UsiaSnapshotKesehatanJiwaInput = z.infer<
  typeof usiaSnapshotKesehatanJiwaSchema
>;

/**
 * Schema payload identitas untuk Form Skrining K3 Kesehatan Jiwa.
 */
export const identitasKesehatanJiwaPayloadSchema = z.object({
  usia: usiaSnapshotKesehatanJiwaSchema,
  no_hp: noHpKesehatanJiwaSchema,
});

export type IdentitasKesehatanJiwaPayloadInput = z.infer<
  typeof identitasKesehatanJiwaPayloadSchema
>;

/**
 * Section 1: Waktu ke Posyandu
 */
export const section1KesehatanJiwaSchema = z.object({
  waktu_ke_posyandu: z
    .string({ required_error: "Waktu ke posyandu wajib diisi" })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD.")
    .refine(
      (date) => {
        const todayYmd = getTodayJakartaDateString();
        return date <= todayYmd;
      },
      { message: "Tanggal tidak boleh di masa depan." }
    ),
});

/**
 * Section 2: Pertanyaan Skrining
 */
export const section2KesehatanJiwaSchema = z.object({
  q1: z.coerce.number().int().min(0).max(1),
  q2: z.coerce.number().int().min(0).max(1),
  q3: z.coerce.number().int().min(0).max(1),
  q4: z.coerce.number().int().min(0).max(1),
  q5: z.coerce.number().int().min(0).max(1),
  q6: z.coerce.number().int().min(0).max(1),
  q7: z.coerce.number().int().min(0).max(1),
  q8: z.coerce.number().int().min(0).max(1),
  q9: z.coerce.number().int().min(0).max(1),
  q10: z.coerce.number().int().min(0).max(1),
  q11: z.coerce.number().int().min(0).max(1),
  q12: z.coerce.number().int().min(0).max(1),
  q13: z.coerce.number().int().min(0).max(1),
  q14: z.coerce.number().int().min(0).max(1),
  q15: z.coerce.number().int().min(0).max(1),
  q16: z.coerce.number().int().min(0).max(1),
  q17: z.coerce.number().int().min(0).max(1),
  q18: z.coerce.number().int().min(0).max(1),
});

/**
 * Section 3: Edukasi dan Rujuk
 */
export const section3KesehatanJiwaSchema = z
  .object({
    edukasi: z.enum(["Ya", "Tidak"], {
      required_error: "Pilihan edukasi wajib diisi",
    }),
    edukasi_diberikan: z.string().max(1000, "Edukasi maksimal 1000 karakter.").optional(),
    alasan_edukasi_tidak_diberikan: z.string().max(1000, "Alasan maksimal 1000 karakter.").optional(),
    rujuk: z.enum(["Ya", "Tidak"], {
      required_error: "Pilihan rujuk wajib diisi",
    }),
    rujukan_diberikan: z.string().max(1000, "Rujukan maksimal 1000 karakter.").optional(),
    alasan_rujukan_tidak_diberikan: z.string().max(1000, "Alasan maksimal 1000 karakter.").optional(),
  })
  .superRefine((data, ctx) => {
    if (data.edukasi === "Ya" && !data.edukasi_diberikan?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Edukasi yang diberikan wajib diisi.",
        path: ["edukasi_diberikan"],
      });
    }
    if (data.edukasi === "Tidak" && !data.alasan_edukasi_tidak_diberikan?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Alasan mengapa tidak diberikan edukasi wajib diisi.",
        path: ["alasan_edukasi_tidak_diberikan"],
      });
    }
    if (data.rujuk === "Ya" && !data.rujukan_diberikan?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Tulis rujukan yang diberikan wajib diisi.",
        path: ["rujukan_diberikan"],
      });
    }
  });

/**
 * Schema payload lengkap untuk Form Skrining K3 Kesehatan Jiwa.
 */
export const kesehatanJiwaPayloadSchema = identitasKesehatanJiwaPayloadSchema
  .merge(section1KesehatanJiwaSchema)
  .merge(section2KesehatanJiwaSchema)
  .and(section3KesehatanJiwaSchema);

export type KesehatanJiwaPayloadInput = z.infer<
  typeof kesehatanJiwaPayloadSchema
>;

/**
 * Evaluasi server-side kesimpulan_rujukan Form Kesehatan Jiwa.
 * Sumber: K3_Kesehatan_Jiwa.md §Section 2 & _Global/02.md §3.8:
 * - Total jawaban "Ya" (nilai 1) >= 6 ATAU jawaban "Ya" pada pertanyaan 15
 *   ("Apakah Anda mempunyai Pikiran Mengakhiri Hidup?").
 * - Form Kesehatan Jiwa tidak memuat skrining gejala TBC, sehingga
 *   indikator_tbc_positif selalu bernilai false.
 */
export function evaluasiKesimpulanRujukanKesehatanJiwa(
  payload: Record<string, unknown>,
): { kesimpulanRujukan: boolean; indikatorTbcPositif: boolean; totalYa: number } {
  const answers =
    payload.jawaban_pertanyaan && typeof payload.jawaban_pertanyaan === "object"
      ? (payload.jawaban_pertanyaan as Record<string, unknown>)
      : payload;

  let totalYa = 0;
  let q15Ya = false;

  for (let i = 1; i <= 18; i++) {
    const val = answers[`q${i}`];
    if (val === 1 || val === "1" || val === true) {
      totalYa++;
      if (i === 15) {
        q15Ya = true;
      }
    }
  }

  const kesimpulanRujukan = totalYa >= 6 || q15Ya;

  return {
    kesimpulanRujukan,
    indikatorTbcPositif: false,
    totalYa,
  };
}
