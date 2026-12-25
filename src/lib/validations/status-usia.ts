import { z } from "zod";
import {
  DEFAULT_ATURAN_STATUS_USIA,
  URUTAN_STATUS_USIA,
  validateAturanStatusUsia,
  type AturanStatusUsiaItem,
  type KodeStatusUsia,
} from "@/lib/status-usia-config";

export const kodeStatusUsiaSchema = z.enum([
  "Bayi",
  "Balita",
  "Apras",
  "Anak",
  "Remaja",
  "Dewasa",
  "Lansia",
]);

export const aturanStatusUsiaItemSchema = z.object({
  kode: kodeStatusUsiaSchema,
  batas_bawah: z
    .number({ invalid_type_error: "Batas bawah harus berupa angka." })
    .int("Batas bawah harus berupa bilangan bulat.")
    .min(0, "Batas bawah tidak boleh negatif.")
    .max(120, "Batas bawah melebihi batas wajar."),
  batas_atas: z
    .number({ invalid_type_error: "Batas atas harus berupa angka." })
    .int("Batas atas harus berupa bilangan bulat.")
    .min(0, "Batas atas tidak boleh negatif.")
    .max(120, "Batas atas melebihi batas wajar.")
    .nullable(),
});

/**
 * Mengonversi array input Zod yang sudah tervalidasi menjadi struktur lengkap
 * AturanStatusUsiaItem[] mengikuti metadata canonical.
 */
export function hydrateAturanFromInput(
  items: ReadonlyArray<{
    kode: KodeStatusUsia;
    batas_bawah: number;
    batas_atas: number | null;
  }>,
): AturanStatusUsiaItem[] {
  const byKode = new Map(items.map((item) => [item.kode, item]));
  return DEFAULT_ATURAN_STATUS_USIA.map((def) => {
    const incoming = byKode.get(def.kode);
    if (!incoming) {
      return { ...def };
    }
    return {
      ...def,
      batas_bawah: incoming.batas_bawah,
      batas_atas: incoming.batas_atas,
    };
  });
}

export const aturanStatusUsiaArraySchema = z
  .array(aturanStatusUsiaItemSchema)
  .length(
    URUTAN_STATUS_USIA.length,
    "Daftar aturan status usia harus memuat tepat 7 kategori.",
  )
  .superRefine((items, ctx) => {
    const orderedMatches = items.every(
      (item, idx) => item.kode === URUTAN_STATUS_USIA[idx],
    );
    if (!orderedMatches) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Urutan aturan status usia harus: Bayi, Balita, Apras, Anak, Remaja, Dewasa, Lansia.",
      });
      return;
    }

    const hydrated = hydrateAturanFromInput(items);
    const validation = validateAturanStatusUsia(hydrated);
    if (!validation.valid) {
      for (const msg of validation.errors) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: msg,
        });
      }
    }
  });

export const previewStatusUsiaSchema = z.object({
  aturan: aturanStatusUsiaArraySchema,
  rw: z.string().trim().max(20).optional(),
  rt: z.string().trim().max(20).optional(),
  domisili: z.string().trim().max(30).optional(),
});

export const updateStatusUsiaSchema = z.object({
  aturan: aturanStatusUsiaArraySchema,
  /** Wajib true jika perubahan menyentuh batas lintas-form (konfirmasi ganda Tahap 2). */
  konfirmasi_lintas_form: z.boolean().optional(),
});

export type PreviewStatusUsiaInput = z.infer<typeof previewStatusUsiaSchema>;
export type UpdateStatusUsiaInput = z.infer<typeof updateStatusUsiaSchema>;
