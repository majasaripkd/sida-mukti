import { z } from "zod";
import { isAllowedUploadPhotoPath } from "@/lib/security";

export const KATEGORI_ORGANISASI_VALUES = ["PKD", "FKD"] as const;
export type KategoriOrganisasi = (typeof KATEGORI_ORGANISASI_VALUES)[number];

export const MAX_FOTO_STRUKTUR_SIZE = 1 * 1024 * 1024; // 1 MB
export const ALLOWED_FOTO_STRUKTUR_EXTENSIONS = [".jpg", ".jpeg", ".png"] as const;
export const ALLOWED_FOTO_STRUKTUR_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/jpg",
] as const;

export const fotoStrukturSchema = z
  .string()
  .max(255, "Nama file foto terlalu panjang.")
  .refine(
    (val) => {
      if (!val) return true;
      return (
        isAllowedUploadPhotoPath(val, "struktur") ||
        isAllowedUploadPhotoPath(val, "bidan")
      );
    },
    { message: "Format foto hanya boleh .jpg atau .png." }
  )
  .nullable()
  .optional();

export const anggotaStrukturSchema = z.object({
  id: z.number().int().optional(),
  kategori_organisasi: z.enum(KATEGORI_ORGANISASI_VALUES),
  kelompok_pokja: z.string().min(1, "Kelompok/Pokja wajib diisi.").max(100),
  nama_anggota: z.string().min(1, "Nama anggota wajib diisi.").max(100),
  jabatan: z.string().min(1, "Jabatan wajib diisi.").max(50),
  is_bidan: z.boolean().default(false),
  urutan_tampil: z.number().int().default(1),
  foto_profil: fotoStrukturSchema,
  nik: z
    .string()
    .max(16, "NIK maksimal 16 digit.")
    .regex(/^\d*$/, "NIK hanya boleh berisi angka.")
    .nullable()
    .optional(),
  no_hp: z.string().max(15, "Nomor HP maksimal 15 digit.").nullable().optional(),
});

export type AnggotaStrukturInput = z.infer<typeof anggotaStrukturSchema>;

export const kelompokStrukturSchema = z.object({
  kelompok_pokja: z.string().min(1, "Nama kelompok wajib diisi.").max(100),
  urutan_kelompok: z.number().int().default(1),
  anggota: z.array(anggotaStrukturSchema).max(100, "Maksimal 100 anggota per kelompok."),
});

export type KelompokStrukturInput = z.infer<typeof kelompokStrukturSchema>;

export const saveStrukturBatchSchema = z.object({
  kategori_organisasi: z.enum(KATEGORI_ORGANISASI_VALUES),
  kelompok: z.array(kelompokStrukturSchema).max(30, "Maksimal 30 kelompok per kategori."),
});

export type SaveStrukturBatchInput = z.infer<typeof saveStrukturBatchSchema>;
