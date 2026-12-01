import { z } from "zod";
import { TIMEZONE_CANONICAL } from "@/lib/usia";
import { isValidCalendarDate } from "./warga";

// ─── Constants & Enums ────────────────────────────────────────────────────────
export const STATUS_KEAKTIFAN_KADER_VALUES = ["Aktif", "Nonaktif"] as const;
export const KATEGORI_KADER_VALUES = ["Kader K2", "Kader K3"] as const;
export type KategoriKader = (typeof KATEGORI_KADER_VALUES)[number];
export const TUGAS_KADER_VALUES = [
  "Meja Pendaftaran",
  "Meja Kluster 2",
  "Meja Kluster 3",
  "Pemeriksaan 1",
  "Pemeriksaan 2",
  "Status Cadangan",
] as const;

// ─── Helpers ──────────────────────────────────────────────────────────────────
function todayJakartaString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE_CANONICAL,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/**
 * Validasi NIK Kader: Wajib 16 digit angka KTP.
 */
export const nikKaderSchema = z
  .string()
  .length(16, "NIK kader harus berjumlah tepat 16 digit.")
  .regex(/^\d{16}$/, "NIK kader hanya boleh berisi angka.");

/**
 * Validasi NIK Kader opsional: boleh kosong/null, namun jika diisi wajib 16 digit angka.
 */
export const nikKaderOptionalSchema = z
  .union([
    z
      .string()
      .trim()
      .refine(
        (val) => val === "" || (val.length === 16 && /^\d{16}$/.test(val)),
        "NIK kader harus berjumlah tepat 16 digit angka."
      )
      .transform((val) => (val === "" ? null : val)),
    z.null(),
    z.undefined(),
  ]);

/**
 * Validasi RT/RW (sama dengan warga).
 */
export const rtRwSchema = z
  .string()
  .regex(
    /^(0[1-9]|[1-9]\d)\/(0[1-5])$/,
    "Format rt_rw tidak valid. Gunakan format DD/RW (contoh: 01/05). RT: 01–99, RW: 01–05."
  );

/**
 * Validasi Jabatan Kader: Wajib diisi, maksimal 50 karakter.
 */
export const jabatanKaderSchema = z
  .string()
  .trim()
  .min(1, "Jabatan wajib diisi.")
  .max(50, "Jabatan maksimal 50 karakter.");

/**
 * Validasi Kategori Kader: Wajib dipilih ('Kader K2' atau 'Kader K3').
 */
export const kategoriKaderSchema = z.enum(KATEGORI_KADER_VALUES, {
  errorMap: () => ({
    message: "Kategori kader wajib dipilih ('Kader K2' atau 'Kader K3').",
  }),
});

/**
 * Validasi Tanggal Lahir (format non-kosong YYYY-MM-DD, tidak melebihi hari ini Asia/Jakarta).
 */
export const tanggalLahirKaderSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal lahir harus YYYY-MM-DD.")
  .refine(
    (val) => isValidCalendarDate(val),
    "Tanggal lahir tidak valid secara kalender."
  )
  .refine(
    (val) => {
      const today = todayJakartaString();
      return val <= today;
    },
    {
      message:
        "Tanggal lahir tidak boleh berada setelah tanggal hari ini (Asia/Jakarta).",
    }
  );

/**
 * Validasi Tanggal Lahir opsional: boleh kosong/null/undefined (menjadi null),
 * namun jika diisi wajib berformat YYYY-MM-DD valid dan tidak melebihi hari ini (Asia/Jakarta).
 */
export const tanggalLahirKaderOptionalSchema = z.union([
  z
    .string()
    .trim()
    .refine(
      (val) => val === "" || /^\d{4}-\d{2}-\d{2}$/.test(val),
      "Format tanggal lahir harus YYYY-MM-DD."
    )
    .refine(
      (val) => val === "" || isValidCalendarDate(val),
      "Tanggal lahir tidak valid secara kalender."
    )
    .refine(
      (val) => val === "" || val <= todayJakartaString(),
      "Tanggal lahir tidak boleh berada setelah tanggal hari ini (Asia/Jakarta)."
    )
    .transform((val) => (val === "" ? null : val)),
  z.null(),
  z.undefined(),
]);

// ─── Foto Profil Constants & Validation ────────────────────────────────────────
export const MAX_FOTO_KADER_SIZE = 1 * 1024 * 1024; // 1 MB (_Global/02.md §6.9)
export const ALLOWED_FOTO_KADER_EXTENSIONS = [".jpg", ".jpeg", ".png"] as const;
export const ALLOWED_FOTO_KADER_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/jpg",
] as const;
export const ERROR_FOTO_KADER_SIZE = "Batas max file foto profil 1 MB.";
export const ERROR_FOTO_KADER_FORMAT =
  "Format foto profil hanya boleh .jpg atau .png.";

/**
 * Validasi File Foto Profil (Frontend/Payload meta).
 * Backend akan tetap mengandalkan interceptor untuk file utuh (max 1 MB),
 * namun Zod schema ini dapat memvalidasi nama file atau type ekstensi apabila dikirim sebagai string.
 */
export const fotoProfilSchema = z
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
    { message: ERROR_FOTO_KADER_FORMAT }
  )
  .nullable()
  .optional();

/**
 * Helper validasi berkas upload foto kader (file size & extension/mime).
 */
export function validateFotoKaderFile(file: {
  size: number;
  name: string;
  type?: string;
}): { valid: boolean; error?: string } {
  if (file.size > MAX_FOTO_KADER_SIZE) {
    return { valid: false, error: ERROR_FOTO_KADER_SIZE };
  }
  const lowerName = file.name.toLowerCase();
  const hasValidExt = ALLOWED_FOTO_KADER_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext)
  );
  if (!hasValidExt) {
    return { valid: false, error: ERROR_FOTO_KADER_FORMAT };
  }
  if (file.type && !ALLOWED_FOTO_KADER_MIME_TYPES.includes(file.type as "image/jpeg" | "image/png" | "image/jpg")) {
    return { valid: false, error: ERROR_FOTO_KADER_FORMAT };
  }
  return { valid: true };
}

// ─── Schemas ──────────────────────────────────────────────────────────────────

/**
 * Schema pembuatan kader baru.
 */
export const createKaderSchema = z.object({
  nik: nikKaderOptionalSchema.default(null),
  nama_kader: z.string().trim().min(1, "Nama kader wajib diisi.").max(100),
  tanggal_lahir: tanggalLahirKaderOptionalSchema.default(null),
  rt_rw: rtRwSchema,
  no_hp: z.string().max(15).nullable().optional(),
  jabatan: jabatanKaderSchema,
  kategori_kader: kategoriKaderSchema,
  foto_profil: fotoProfilSchema,
  status_keaktifan_kader: z
    .enum(STATUS_KEAKTIFAN_KADER_VALUES)
    .optional()
    .default("Aktif"),
});
export type CreateKaderInput = z.infer<typeof createKaderSchema>;

/**
 * Schema update kader.
 */
export const updateKaderSchema = z.object({
  nik: nikKaderOptionalSchema,
  nama_kader: z.string().trim().min(1, "Nama kader wajib diisi.").max(100).optional(),
  tanggal_lahir: tanggalLahirKaderOptionalSchema,
  rt_rw: rtRwSchema.optional(),
  no_hp: z.string().max(15).nullable().optional(),
  jabatan: jabatanKaderSchema.optional(),
  kategori_kader: kategoriKaderSchema.optional(),
  foto_profil: fotoProfilSchema,
  status_keaktifan_kader: z.enum(STATUS_KEAKTIFAN_KADER_VALUES).optional(),
});
export type UpdateKaderInput = z.infer<typeof updateKaderSchema>;

/**
 * Schema perubahan urutan tampil data kader.
 */
export const reorderKaderSchema = z.object({
  orderedIds: z
    .array(z.number().int().positive("ID kader tidak valid."))
    .min(1, "Daftar urutan kader tidak boleh kosong.")
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Daftar urutan kader tidak boleh mengandung ID duplikat."
    ),
});
export type ReorderKaderInput = z.infer<typeof reorderKaderSchema>;

/**
 * Schema update status keaktifan kader.
 */
export const updateStatusKeaktifanKaderSchema = z.object({
  status_keaktifan_kader: z.enum(STATUS_KEAKTIFAN_KADER_VALUES, {
    errorMap: () => ({
      message: "Status keaktifan harus 'Aktif' atau 'Nonaktif'.",
    }),
  }),
});
export type UpdateStatusKeaktifanKaderInput = z.infer<
  typeof updateStatusKeaktifanKaderSchema
>;

/**
 * Schema Payload per satu penugasan (dalam list formasi).
 */
export const penugasanItemSchema = z.object({
  kader_id: z.number().int().positive("kader_id tidak valid."),
  tugas: z.enum(TUGAS_KADER_VALUES, {
    errorMap: () => ({
      message: "Tugas tidak valid atau di luar nilai Enum yang diizinkan.",
    }),
  }),
});
export type PenugasanItemInput = z.infer<typeof penugasanItemSchema>;

/**
 * Urutan Slot Penugasan Canonical (§3.3, §3.4):
 * 1. Meja Pendaftaran
 * 2. Meja Kluster 2
 * 3. Meja Kluster 3
 * 4. Pemeriksaan 1 (Pendamping Kluster 2)
 * 5. Pemeriksaan 2 (Pendamping Kluster 3)
 * 6. Status Cadangan
 */
export const URUTAN_SLOT_PENUGASAN = [
  "Meja Pendaftaran",
  "Meja Kluster 2",
  "Meja Kluster 3",
  "Pemeriksaan 1",
  "Pemeriksaan 2",
  "Status Cadangan",
] as const;

export type SlotPenugasanCanonical = (typeof URUTAN_SLOT_PENUGASAN)[number];

/**
 * Teks Empty State sebelum Rolling pertama kali dilakukan (§3.14).
 */
export const EMPTY_STATE_ROLLING_TEXT =
  "Tekan tombol Rolling untuk memulai pembuatan jadwal baru.";

/**
 * Schema Payload pembentukan formasi (Rolling Tugas).
 */
export const formasiPenugasanSchema = z.object({
  formasi: z
    .array(penugasanItemSchema)
    .min(1, "Formasi minimal harus memiliki 1 penugasan kader."),
});
export type FormasiPenugasanInput = z.infer<typeof formasiPenugasanSchema>;

/**
 * Schema Payload revisi penugasan kader (Revisi Rolling).
 * Memungkinkan kader_id bernilai null apabila terjadi kekurangan kader (§3.5).
 */
export const revisiPenugasanItemSchema = z.object({
  kader_id: z.number().int().positive().nullable(),
  tugas: z.enum(TUGAS_KADER_VALUES, {
    errorMap: () => ({
      message: "Tugas tidak valid atau di luar nilai Enum yang diizinkan.",
    }),
  }),
});
export type RevisiPenugasanItemInput = z.infer<typeof revisiPenugasanItemSchema>;

export const simpanRevisiRollingSchema = z.object({
  formasi: z
    .array(revisiPenugasanItemSchema)
    .min(1, "Formasi minimal harus memiliki 1 penugasan."),
  acuanCreatedAt: z.union([z.string(), z.date()]).optional(),
});
export type SimpanRevisiRollingInput = z.infer<typeof simpanRevisiRollingSchema>;

