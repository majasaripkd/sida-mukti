/**
 * Zod Schemas — layanan_kesehatan dan dokumentasi_beranda
 *
 * Mendukung manajemen dinamis (Tambah, Edit, Hapus) tanpa batas tetap 4 layanan / 5 slot,
 * dengan batas atas lunak yang wajar demi performa dan keterbacaan antarmuka.
 *
 * Ketentuan:
 *   - judul_layanan: VARCHAR(50), maks 50 karakter (§14.3).
 *   - deskripsi_layanan: VARCHAR(500), maks 500 karakter (§14.4).
 *   - label_fokus: VARCHAR(40), opsional, maks 40 karakter.
 *   - ikon_key: allowlist ikon outline kanonikal, opsional.
 *   - foto_path: hanya .jpg/.jpeg/.png untuk file upload, maks 1 MB di backend (§15.3).
 *   - Validasi backend wajib menjadi lapisan enforcement (§16.6).
 */

import { z } from "zod";
import { isAllowedUploadPhotoPath } from "@/lib/security";

// ─── Konstanta Batas Atas Lunak & Allowlist Ikon ──────────────────────────────

export const MAX_LAYANAN_KESEHATAN_ITEMS = 20;
export const MAX_DOKUMENTASI_ITEMS = 20;
export const MAX_LABEL_FOKUS_LENGTH = 40;
export const MAX_DOKUMENTASI_SLOT_VALUE = 32767; // Batas aman PostgreSQL SMALLINT

export const LAYANAN_ICON_KEYS = [
  "ibu_anak",
  "imunisasi",
  "usia_produktif",
  "lansia",
  "stetoskop",
  "gizi",
  "kesehatan_jiwa",
  "dokumen",
] as const;

export type LayananIconKey = (typeof LAYANAN_ICON_KEYS)[number];

export const DEFAULT_LAYANAN_ICON_KEY: LayananIconKey = "dokumen";

export const LAYANAN_ICON_OPTIONS: ReadonlyArray<{
  key: LayananIconKey;
  label: string;
}> = [
  { key: "ibu_anak", label: "Ibu & Anak" },
  { key: "imunisasi", label: "Imunisasi" },
  { key: "usia_produktif", label: "Usia Produktif" },
  { key: "lansia", label: "Lansia" },
  { key: "stetoskop", label: "Pemeriksaan" },
  { key: "gizi", label: "Gizi & Nutrisi" },
  { key: "kesehatan_jiwa", label: "Kesehatan Jiwa" },
  { key: "dokumen", label: "Layanan Umum" },
];

export const layananIconKeySchema = z.enum(LAYANAN_ICON_KEYS, {
  errorMap: () => ({ message: "Pilihan ikon layanan tidak valid." }),
});

// ─── layanan_kesehatan ────────────────────────────────────────────────────────

/**
 * Nilai enum kategori_layanan canonical yang tetap dipertahankan (§14.2).
 */
export const KATEGORI_LAYANAN_VALUES = [
  "Kesehatan Ibu & Anak",
  "Layanan Imunisasi Dasar",
  "Skrining Kesehatan Usia Produktif",
  "Kesehatan Lansia",
] as const;

const labelFokusFieldSchema = z
  .union([
    z
      .string()
      .trim()
      .max(
        MAX_LABEL_FOKUS_LENGTH,
        `Label singkat maksimal ${MAX_LABEL_FOKUS_LENGTH} karakter.`,
      ),
    z.null(),
  ])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val === "") return null;
    return val;
  });

const ikonKeyFieldSchema = z
  .union([layananIconKeySchema, z.literal(""), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val === "") return null;
    return val;
  });

/**
 * Schema untuk menambah layanan kesehatan dinamis baru.
 */
export const createLayananKesehatanSchema = z.object({
  judul_layanan: z
    .string()
    .trim()
    .min(1, "Judul layanan tidak boleh kosong.")
    .max(50, "Judul layanan maksimal 50 karakter."),
  deskripsi_layanan: z
    .string()
    .trim()
    .min(1, "Deskripsi layanan tidak boleh kosong.")
    .max(500, "Deskripsi layanan maksimal 500 karakter."),
  label_fokus: labelFokusFieldSchema,
  ikon_key: ikonKeyFieldSchema,
});

export type CreateLayananKesehatanInput = z.input<
  typeof createLayananKesehatanSchema
>;

/**
 * Schema untuk memperbarui layanan kesehatan — §14.3, §14.4.
 * label_fokus dan ikon_key bersifat opsional agar kompatibel dengan pembaruan parsial.
 */
export const updateLayananKesehatanSchema = z.object({
  judul_layanan: z
    .string()
    .trim()
    .min(1, "Judul layanan tidak boleh kosong.")
    .max(50, "Judul layanan maksimal 50 karakter."),
  deskripsi_layanan: z
    .string()
    .trim()
    .min(1, "Deskripsi layanan tidak boleh kosong.")
    .max(500, "Deskripsi layanan maksimal 500 karakter."),
  label_fokus: labelFokusFieldSchema,
  ikon_key: ikonKeyFieldSchema,
});

export type UpdateLayananKesehatanInput = z.input<
  typeof updateLayananKesehatanSchema
>;

// ─── dokumentasi_beranda ──────────────────────────────────────────────────────

/**
 * Schema untuk memperbarui foto_path pada record dokumentasi beranda — §15.3, §16.6.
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
 */
export const fotoPathUploadSchema = z
  .string()
  .max(255, "Path foto dokumentasi maksimal 255 karakter.")
  .refine(
    (val) => isAllowedUploadPhotoPath(val, "dokumentasi", { allowPlaceholder: true }),
    "Foto dokumentasi beranda hanya boleh berformat .jpg atau .png pada folder resmi.",
  );

// ─── Validasi File Upload Dokumentasi (_Spesifik/Bidan_Layanan.md §4.5, §4.6) ───

/**
 * Batas maksimal file foto dokumentasi: 1 MB (1,048,576 bytes).
 */
export const MAX_DOKUMENTASI_FILE_SIZE = 1 * 1024 * 1024;

export const ALLOWED_DOKUMENTASI_EXTENSIONS = [".jpg", ".jpeg", ".png"] as const;
export const ALLOWED_DOKUMENTASI_MIME_TYPES = ["image/jpeg", "image/png"] as const;

export const ERROR_DOKUMENTASI_SIZE = "Batas max file 1 MB";
export const ERROR_DOKUMENTASI_FORMAT = "Hanya file format .jpg dan .png yang diizinkan.";

/**
 * Validasi slot urutan dokumentasi beranda dinamis (integer positif >= 1, aman untuk SMALLINT).
 */
export const dokumentasiSlotSchema = z
  .number()
  .int("Slot urutan harus berupa bilangan bulat.")
  .min(1, "Slot urutan minimal 1.")
  .max(MAX_DOKUMENTASI_SLOT_VALUE, "Slot urutan tidak valid.");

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
