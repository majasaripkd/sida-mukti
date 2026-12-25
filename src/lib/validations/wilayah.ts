/**
 * Zod Schemas — Pengelolaan Wilayah RT/RW Dinamis
 *
 * Digunakan bersama oleh modal Kelola RT/RW (client) dan Route Handler
 * khusus Bidan (`/api/bidan/master-warga/wilayah/**`).
 */

import { z } from "zod";
import {
  normalizeKodeWilayah,
  RT_CODE_REGEX,
  RW_CODE_REGEX,
  RT_RW_FORMAT_REGEX,
} from "@/lib/wilayah-config";

/** Kode RW 2 digit valid ("01"–"99"), menerima input "6" dan dinormalisasi menjadi "06". */
export const kodeRwInputSchema = z
  .string({ required_error: "Kode RW wajib diisi." })
  .trim()
  .min(1, "Kode RW wajib diisi.")
  .transform((val) => normalizeKodeWilayah(val) ?? val)
  .refine((val) => RW_CODE_REGEX.test(val), {
    message: "Kode RW harus berupa angka 2 digit antara 01 hingga 99.",
  });

/** Kode RT 2 digit valid ("01"–"99"), menerima input "1" dan dinormalisasi menjadi "01". */
export const kodeRtInputSchema = z
  .string({ required_error: "Kode RT wajib diisi." })
  .trim()
  .min(1, "Kode RT wajib diisi.")
  .transform((val) => normalizeKodeWilayah(val) ?? val)
  .refine((val) => RT_CODE_REGEX.test(val), {
    message: "Kode RT harus berupa angka 2 digit antara 01 hingga 99.",
  });

/** Format gabungan RT/RW 2 digit ("01/05"). */
export const rtRwDynamicFormatSchema = z
  .string({ required_error: "RT/RW wajib diisi." })
  .trim()
  .regex(
    RT_RW_FORMAT_REGEX,
    "Format RT/RW tidak valid. Gunakan format DD/RW (contoh: 01/05). RT: 01–99, RW: 01–99.",
  );

/** POST /api/bidan/master-warga/wilayah — tambah RW atau RT baru */
export const createWilayahSchema = z.discriminatedUnion("tipe", [
  z.object({
    tipe: z.literal("RW"),
    kode_rw: kodeRwInputSchema,
    label: z
      .string()
      .trim()
      .min(1, "Label RW tidak boleh kosong.")
      .max(30, "Label RW maksimal 30 karakter.")
      .optional(),
    /** Opsional: buat langsung daftar RT awal saat menambah RW baru */
    rt_awal: z.array(kodeRtInputSchema).max(50).optional(),
  }),
  z.object({
    tipe: z.literal("RT"),
    kode_rw: kodeRwInputSchema,
    kode_rt: kodeRtInputSchema,
  }),
]);

/** PATCH /api/bidan/master-warga/wilayah — ubah status aktif/nonaktif, label, atau reassign massal */
export const updateWilayahSchema = z.discriminatedUnion("aksi", [
  z.object({
    aksi: z.literal("SET_STATUS"),
    tipe: z.enum(["RW", "RT"]),
    kode_rw: kodeRwInputSchema,
    kode_rt: kodeRtInputSchema.optional(),
    is_active: z.boolean(),
    /** Opsional saat menonaktifkan RT: pindahkan warga aktif ke RT/RW tujuan terlebih dahulu */
    reassign_ke_rt_rw: rtRwDynamicFormatSchema.optional(),
    hanya_warga_aktif: z.boolean().optional().default(true),
  }),
  z.object({
    aksi: z.literal("UPDATE_LABEL"),
    tipe: z.literal("RW"),
    kode_rw: kodeRwInputSchema,
    label: z
      .string()
      .trim()
      .min(2, "Label RW minimal 2 karakter.")
      .max(30, "Label RW maksimal 30 karakter."),
  }),
  z.object({
    aksi: z.literal("REASSIGN_WARGA"),
    dari_rt_rw: rtRwDynamicFormatSchema,
    ke_rt_rw: rtRwDynamicFormatSchema,
    hanya_warga_aktif: z.boolean().optional().default(true),
    nonaktifkan_asal: z.boolean().optional().default(false),
  }),
]);

/** DELETE /api/bidan/master-warga/wilayah — hapus aman (hard-delete bila 0 ref, else soft-delete) */
export const deleteWilayahSchema = z
  .object({
    tipe: z.enum(["RW", "RT"]),
    kode_rw: kodeRwInputSchema,
    kode_rt: kodeRtInputSchema.optional(),
    /** Opsional: pindahkan warga aktif ke RT/RW tujuan sebelum menonaktifkan */
    reassign_ke_rt_rw: rtRwDynamicFormatSchema.optional(),
    hanya_warga_aktif: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.tipe === "RT" && !data.kode_rt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Kode RT wajib diisi untuk menghapus RT.",
        path: ["kode_rt"],
      });
    }
    if (data.tipe === "RW" && data.reassign_ke_rt_rw) {
      const targetRw = data.reassign_ke_rt_rw.split("/")[1];
      if (targetRw === data.kode_rw) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "RT/RW tujuan pemindahan tidak boleh berada di dalam RW yang sedang dinonaktifkan.",
          path: ["reassign_ke_rt_rw"],
        });
      }
    }
  });

/** POST /api/bidan/master-warga/wilayah/preview — pratinjau dampak sebelum aksi */
export const previewWilayahSchema = z
  .object({
    tipe: z.enum(["RW", "RT"]),
    kode_rw: kodeRwInputSchema,
    kode_rt: kodeRtInputSchema.optional(),
    aksi: z
      .enum(["NONAKTIFKAN", "HAPUS", "REASSIGN_WARGA", "AKTIFKAN"])
      .default("NONAKTIFKAN"),
    ke_rt_rw: rtRwDynamicFormatSchema.optional(),
    hanya_warga_aktif: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.tipe === "RT" && !data.kode_rt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Kode RT wajib diisi untuk pratinjau dampak RT.",
        path: ["kode_rt"],
      });
    }
  });

export type CreateWilayahInput = z.infer<typeof createWilayahSchema>;
export type UpdateWilayahInput = z.infer<typeof updateWilayahSchema>;
export type DeleteWilayahInput = z.infer<typeof deleteWilayahSchema>;
export type PreviewWilayahInput = z.infer<typeof previewWilayahSchema>;
