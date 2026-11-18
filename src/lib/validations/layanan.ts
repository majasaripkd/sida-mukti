/**
 * Zod Schemas — layanan_kesehatan dan dokumentasi_beranda
 *
 * Implementasi validasi frontend & backend per 02.md §14, §15, dan §16.6.
 *
 * Ketentuan:
 *   - judul_layanan: VARCHAR(50), maks 50 karakter (§14.3). Validasi wajib
 *     pada frontend (Zod) dan backend (§14.3, §16.6).
 *   - deskripsi_layanan: VARCHAR(500), maks 500 karakter (§14.4).
 *   - foto_path: hanya .jpg/.png untuk file upload, maks 1 MB di backend (§15.3).
 *     Untuk tautan foto dokumentasi, backend memvalidasi sebagai URL valid (§15.3).
 *   - Validasi backend wajib menjadi lapisan enforcement (§16.6).
 */

import { z } from "zod";

// ─── layanan_kesehatan ────────────────────────────────────────────────────────

/**
 * Nilai enum kategori_layanan yang valid (§14.2).
 * Digunakan untuk memastikan update hanya menyentuh kategori yang ada.
 */
export const KATEGORI_LAYANAN_VALUES = [
  "Kesehatan Ibu & Anak",
  "Layanan Imunisasi Dasar",
  "Skrining Kesehatan Usia Produktif",
  "Kesehatan Lansia",
] as const;

/**
 * Schema untuk memperbarui teks layanan kesehatan — §14.3, §14.4.
 *
 * judul_layanan  : maks 50 karakter (§14.3).
 * deskripsi_layanan: maks 500 karakter (§14.4).
 *
 * Validasi panjang wajib diterapkan pada frontend (Zod) dan backend (§14.3, §16.6).
 */
export const updateLayananKesehatanSchema = z.object({
  judul_layanan: z
    .string()
    .min(1, "Judul layanan tidak boleh kosong.")
    .max(50, "Judul layanan maksimal 50 karakter."),
  deskripsi_layanan: z
    .string()
    .min(1, "Deskripsi layanan tidak boleh kosong.")
    .max(500, "Deskripsi layanan maksimal 500 karakter."),
});

export type UpdateLayananKesehatanInput = z.infer<
  typeof updateLayananKesehatanSchema
>;

// ─── dokumentasi_beranda ──────────────────────────────────────────────────────

/**
 * Schema untuk memperbarui foto_path pada slot dokumentasi beranda — §15.3, §16.6.
 *
 * Dua kasus (§15.3):
 *   1. File upload path: nama file wajib berakhir dengan .jpg/.png.
 *      Backend wajib menolak file > 1 MB (validasi ukuran tidak bisa dilakukan Zod
 *      terhadap string path; dilakukan di layer upload handler).
 *   2. Tautan foto dokumentasi: string berupa URL valid.
 *
 * Zod schema ini memvalidasi bahwa nilai adalah non-empty string.
 * Layer backend wajib membedakan kedua kasus dan menerapkan constraint
 * format/ukuran yang sesuai.
 */
export const updateDokumentasiBeranda = z.object({
  foto_path: z
    .string()
    .min(1, "foto_path tidak boleh kosong.")
    .max(255, "foto_path maksimal 255 karakter."),
});

export type UpdateDokumentasiBerandaInput = z.infer<
  typeof updateDokumentasiBeranda
>;

/**
 * Schema untuk validasi path file upload foto dokumentasi beranda.
 * Hanya berlaku apabila nilai foto_path bukan tautan URL (§15.3).
 * Format yang diizinkan: .jpg, .png.
 */
export const fotoPathUploadSchema = z
  .string()
  .regex(
    /\.(jpg|jpeg|png)$/i,
    "Foto dokumentasi beranda hanya boleh berformat .jpg atau .png.",
  );

// ─── Validasi File Upload Dokumentasi (_Spesifik/Bidan_Layanan.md §4.5, §4.6) ───

/**
 * Batas maksimal file foto dokumentasi: 1 MB (§4.5, §4.6, _Global/02.md §15.3).
 * 1 MB = 1 * 1024 * 1024 = 1,048,576 bytes.
 */
export const MAX_DOKUMENTASI_FILE_SIZE = 1 * 1024 * 1024;

export const ALLOWED_DOKUMENTASI_EXTENSIONS = [".jpg", ".jpeg", ".png"] as const;
export const ALLOWED_DOKUMENTASI_MIME_TYPES = ["image/jpeg", "image/png"] as const;

export const ERROR_DOKUMENTASI_SIZE = "Batas max file 1 MB";
export const ERROR_DOKUMENTASI_FORMAT = "Hanya file format .jpg dan .png yang diizinkan.";

/**
 * Validasi slot urutan dokumentasi beranda (1 sampai 5) — _Global/02.md §15.2.
 */
export const dokumentasiSlotSchema = z
  .number()
  .int()
  .min(1, "Slot urutan minimal 1.")
  .max(5, "Slot urutan maksimal 5.");

/**
 * Zod schema untuk validasi metadata berkas foto dokumentasi di frontend & backend.
 */
export const dokumentasiFileSchema = z.object({
  name: z
    .string()
    .regex(/\.(jpg|jpeg|png)$/i, ERROR_DOKUMENTASI_FORMAT),
  size: z
    .number()
    .max(MAX_DOKUMENTASI_FILE_SIZE, ERROR_DOKUMENTASI_SIZE),
  type: z
    .string()
    .refine(
      (t) => !t || (ALLOWED_DOKUMENTASI_MIME_TYPES as readonly string[]).includes(t),
      ERROR_DOKUMENTASI_FORMAT,
    ),
});

export type DokumentasiFileInput = z.infer<typeof dokumentasiFileSchema>;

/**
 * Helper validasi berkas foto dokumentasi yang digunakan di client maupun server.
 */
export function validateDokumentasiFile(file: {
  name: string;
  size: number;
  type?: string;
}) {
  return dokumentasiFileSchema.safeParse({
    name: file.name,
    size: file.size,
    type: file.type || "",
  });
}
