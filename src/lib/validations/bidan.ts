/**
 * Zod Schemas — bidan
 *
 * Implementasi validasi frontend & backend per 02.md §8 dan §16.6.
 *
 * Ketentuan:
 *   - nik: tepat 16 digit angka KTP (§8.2).
 *   - email: format email valid, UNIQUE (§8.9).
 *   - foto_profil: format .jpg/.png, maks 1 MB (§8.10, §16.6).
 *   - Validasi backend wajib menjadi lapisan enforcement terhadap constraint
 *     dan business rule yang dinyatakan pada spesifikasi (§16.6).
 */

import { z } from "zod";
import { TIMEZONE_CANONICAL } from "@/lib/usia";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function todayJakartaString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE_CANONICAL,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

// ─── Primitive field schemas ──────────────────────────────────────────────────

/** NIK bidan: tepat 16 digit angka KTP (§8.2). */
export const nikBidanSchema = z
  .string()
  .length(16, "NIK bidan harus berjumlah tepat 16 digit.")
  .regex(/^\d{16}$/, "NIK bidan hanya boleh berisi angka.");

/** RT/RW bidan (§8.7): format DD/RW, RT: 01–99, RW: 01–99 (validasi aktif di server). */
export const rtRwBidanSchema = z
  .string()
  .regex(
    /^(0[1-9]|[1-9]\d)\/(0[1-9]|[1-9]\d)$/,
    "Format rt_rw tidak valid. Gunakan format DD/RW (contoh: 01/05). RT: 01–99, RW: 01–99.",
  );

/** Tanggal lahir bidan (§8.4): tidak setelah hari ini. */
export const tanggalLahirBidanSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal lahir harus YYYY-MM-DD.")
  .refine(
    (val) => {
      const today = todayJakartaString();
      return val <= today;
    },
    {
      message:
        "Tanggal lahir tidak boleh berada setelah tanggal hari ini (Asia/Jakarta).",
    },
  );

// ─── Foto Profil Constants & Validation ───────────────────────────────────────
export const MAX_FOTO_BIDAN_SIZE = 1 * 1024 * 1024; // 1 MB (_Global/02.md §8.10)
export const ALLOWED_FOTO_BIDAN_EXTENSIONS = [".jpg", ".jpeg", ".png"] as const;
export const ALLOWED_FOTO_BIDAN_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/jpg",
] as const;
export const ERROR_FOTO_BIDAN_SIZE = "Batas max file foto profil 1 MB.";
export const ERROR_FOTO_BIDAN_FORMAT =
  "Format foto profil hanya boleh .jpg atau .png.";

/**
 * Foto profil bidan — §8.10, §16.6.
 * Format: .jpg atau .png.
 * Upload wajib ditolak apabila ukuran file melebihi 1 MB (dilakukan di handler upload).
 */
export const fotoProfilBidanSchema = z
  .string()
  .max(255, "Nama file foto terlalu panjang.")
  .refine(
    (val) => {
      if (!val) return true;
      const lower = val.toLowerCase();
      return (
        lower.endsWith(".jpg") ||
        lower.endsWith(".jpeg") ||
        lower.endsWith(".png")
      );
    },
    { message: ERROR_FOTO_BIDAN_FORMAT }
  )
  .nullable()
  .optional();

/**
 * Helper validasi berkas upload foto bidan (file size & extension/mime).
 */
export function validateFotoBidanFile(file: {
  size: number;
  name: string;
  type?: string;
}): { valid: boolean; error?: string } {
  if (file.size > MAX_FOTO_BIDAN_SIZE) {
    return { valid: false, error: ERROR_FOTO_BIDAN_SIZE };
  }
  const lowerName = file.name.toLowerCase();
  const hasValidExt = ALLOWED_FOTO_BIDAN_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext)
  );
  if (!hasValidExt) {
    return { valid: false, error: ERROR_FOTO_BIDAN_FORMAT };
  }
  if (
    file.type &&
    !ALLOWED_FOTO_BIDAN_MIME_TYPES.includes(
      file.type as "image/jpeg" | "image/png" | "image/jpg"
    )
  ) {
    return { valid: false, error: ERROR_FOTO_BIDAN_FORMAT };
  }
  return { valid: true };
}

// ─── Schemas ──────────────────────────────────────────────────────────────────

/**
 * Schema pembuatan/update profil bidan — §8.1–§8.12.
 *
 * usia tidak termasuk karena merupakan Derived Attribute (§8.5, §16.3).
 */
export const createBidanSchema = z.object({
  nik: nikBidanSchema,
  nama_bidan: z
    .string()
    .min(1, "Nama bidan wajib diisi.")
    .max(100, "Nama bidan maksimal 100 karakter."),
  tanggal_lahir: tanggalLahirBidanSchema,
  alamat: z
    .string()
    .min(1, "Alamat wajib diisi.")
    .max(255, "Alamat maksimal 255 karakter."),
  rt_rw: rtRwBidanSchema,
  no_hp: z
    .string()
    .min(1, "Nomor HP wajib diisi.")
    .max(15, "Nomor HP maksimal 15 karakter."),
  email: z
    .string()
    .email("Format email tidak valid.")
    .max(150, "Email maksimal 150 karakter."),
  foto_profil: fotoProfilBidanSchema,
});

export type CreateBidanInput = z.infer<typeof createBidanSchema>;

/**
 * Schema update profil bidan — field opsional.
 * Backend wajib memvalidasi ketersediaan email baru sebelum sinkronisasi (§9.3).
 */
export const updateBidanSchema = z.object({
  nik: nikBidanSchema.optional(),
  nama_bidan: z.string().min(1, "Nama bidan wajib diisi.").max(100, "Nama bidan maksimal 100 karakter.").optional(),
  tanggal_lahir: tanggalLahirBidanSchema.optional(),
  alamat: z.string().min(1, "Alamat wajib diisi.").max(255, "Alamat maksimal 255 karakter.").optional(),
  rt_rw: rtRwBidanSchema.optional(),
  no_hp: z.string().min(1, "Nomor HP wajib diisi.").max(15, "Nomor HP maksimal 15 karakter.").optional(),
  email: z.string().email("Format email tidak valid.").max(150, "Email maksimal 150 karakter.").optional(),
  foto_profil: fotoProfilBidanSchema,
});

export type UpdateBidanInput = z.infer<typeof updateBidanSchema>;

/**
 * Schema serah terima / pergantian personil Bidan baru.
 * Mewajibkan NIK 16 digit lengkap, identitas baru, serta kata sandi akun saat ini untuk otorisasi.
 */
export const gantiBidanSchema = z.object({
  nik: nikBidanSchema,
  nama_bidan: z
    .string()
    .min(1, "Nama bidan baru wajib diisi.")
    .max(100, "Nama bidan maksimal 100 karakter."),
  tanggal_lahir: tanggalLahirBidanSchema,
  alamat: z
    .string()
    .min(1, "Alamat baru wajib diisi.")
    .max(255, "Alamat maksimal 255 karakter."),
  rt_rw: rtRwBidanSchema,
  no_hp: z
    .string()
    .min(1, "Nomor HP baru wajib diisi.")
    .max(15, "Nomor HP maksimal 15 karakter."),
  email: z
    .string()
    .email("Format email tidak valid.")
    .max(150, "Email maksimal 150 karakter."),
  foto_profil: fotoProfilBidanSchema,
  password_konfirmasi: z
    .string()
    .min(1, "Kata sandi akun saat ini wajib diisi untuk verifikasi serah terima jabatan."),
});

export type GantiBidanInput = z.infer<typeof gantiBidanSchema>;

