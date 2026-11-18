/**
 * Validasi Kronologi Usia Kehamilan — Scope 22
 *
 * Digunakan oleh frontend (React Hook Form) untuk:
 *   - Memvalidasi bahwa tanggal_kunjungan_saat_ini tidak lebih awal
 *     dari tanggal_kunjungan_pertama (§22.1).
 *   - Menampilkan pesan error inline apabila kondisi tersebut terjadi (§22.2).
 *   - Kontrol unlock/lock field koreksi dilakukan di komponen; schema ini
 *     hanya menyediakan logika validasi (§22.3, §22.4).
 */

import { z } from "@/lib/validations/schema";

// ─── Schema untuk input manual kunjungan pertama ─────────────────────────────

/**
 * Schema untuk kunjungan pertama: usia_kehamilan_awal diinput manual (§19.1).
 */
export const kunjunganPertamaSchema = z.object({
  usia_kehamilan_awal: z
    .number({
      required_error: "Usia kehamilan awal wajib diisi.",
      invalid_type_error: "Usia kehamilan awal harus berupa angka.",
    })
    .int({ message: "Usia kehamilan harus berupa angka bulat (minggu)." })
    .min(1, { message: "Usia kehamilan minimal 1 minggu." })
    .max(45, { message: "Usia kehamilan tidak boleh lebih dari 45 minggu." }),
  tanggal_kunjungan_pertama: z.coerce.date({
    required_error: "Tanggal kunjungan pertama wajib diisi.",
  }),
});

export type KunjunganPertamaInput = z.infer<typeof kunjunganPertamaSchema>;

// ─── Schema untuk kunjungan berikutnya dengan validasi kronologi ─────────────

/**
 * Schema untuk kunjungan lanjutan; usia_kehamilan dihitung otomatis.
 * Validasi kronologi: tanggal_kunjungan_saat_ini TIDAK BOLEH lebih awal
 * dari tanggal_kunjungan_pertama (§22.1).
 *
 * Apabila kondisi ini terjadi, sistem menampilkan error inline dan membuka
 * field Tanggal Kunjungan Pertama + Usia Kehamilan awal untuk koreksi (§22.3).
 */
export const usiaKehamilanLanjutanSchema = z
  .object({
    tanggal_kunjungan_pertama: z.coerce.date({
      required_error: "Tanggal kunjungan pertama wajib diisi.",
    }),
    usia_kehamilan_awal: z
      .number({
        required_error: "Usia kehamilan awal wajib diisi.",
        invalid_type_error: "Usia kehamilan awal harus berupa angka.",
      })
      .int({ message: "Usia kehamilan harus berupa angka bulat (minggu)." })
      .min(1, { message: "Usia kehamilan minimal 1 minggu." })
      .max(45, { message: "Usia kehamilan tidak boleh lebih dari 45 minggu." }),
    tanggal_kunjungan_saat_ini: z.coerce.date({
      required_error: "Tanggal kunjungan saat ini wajib diisi.",
    }),
  })
  .superRefine((data, ctx) => {
    // §22.1 — Kondisi Error Tanggal
    if (data.tanggal_kunjungan_saat_ini < data.tanggal_kunjungan_pertama) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        // §22.2 — Error message inline
        message:
          "Tanggal kunjungan saat ini tidak boleh lebih awal dari tanggal kunjungan pertama. Harap koreksi tanggal.",
        path: ["tanggal_kunjungan_saat_ini"],
      });
    }
  });

export type UsiaKehamilanLanjutanInput = z.infer<
  typeof usiaKehamilanLanjutanSchema
>;

// ─── Helper: cek apakah terdapat error kronologi ──────────────────────────────

/**
 * Mengecek apabila tanggal kunjungan saat ini lebih awal dari kunjungan pertama.
 * Digunakan komponen untuk memutuskan kapan field koreksi harus di-unlock (§22.3).
 */
export function isKronologiError(
  tanggalKunjunganPertama: Date | null | undefined,
  tanggalKunjunganSaatIni: Date | null | undefined,
): boolean {
  if (!tanggalKunjunganPertama || !tanggalKunjunganSaatIni) return false;
  return tanggalKunjunganSaatIni < tanggalKunjunganPertama;
}
