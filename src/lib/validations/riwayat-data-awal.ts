import { z } from "zod";

import { getCalendarDateInJakarta } from "@/lib/usia";
import {
  RIWAYAT_KELUARGA_PENYAKIT_OPTIONS as RIWAYAT_KELUARGA_AR_OPTIONS,
  PERILAKU_BERISIKO_OPTIONS as PERILAKU_BERISIKO_AR_OPTIONS,
} from "@/lib/validations/k2-anak-remaja";
import { JARAK_ANAK_OPTIONS, type JarakAnakOption } from "@/lib/validations/k2-ibu-hamil";
import {
  CARA_PERSALINAN_OPTIONS,
  type CaraPersalinanOption,
} from "@/lib/validations/k2-ibu-nifas-menyusui";
import {
  RIWAYAT_KELUARGA_PENYAKIT_K3_OPTIONS,
  RIWAYAT_DIRI_SENDIRI_K3_OPTIONS,
} from "@/lib/validations/k3-dewasa-lansia";

// ─── Konstanta Blok & Kategori ───────────────────────────────────────────────

export const RIWAYAT_DATA_AWAL_BLOK_VALUES = [
  "K3_RIWAYAT_PERILAKU",
  "K2_ANAK_REMAJA_RIWAYAT_PERILAKU",
  "K2_BAYI_BALITA_APRAS_DATA_AWAL",
  "K2_IBU_HAMIL_DATA_AWAL",
  "K2_IBU_NIFAS_MENYUSUI_DATA_AWAL",
] as const;

export type RiwayatDataAwalBlok = (typeof RIWAYAT_DATA_AWAL_BLOK_VALUES)[number];

export const PERILAKU_BERISIKO_K3_ITEMS = [
  {
    key: "merokok",
    label: "Merokok",
    legacyLabel: "Merokok (YA/TIDAK)",
  },
  {
    key: "konsumsi_tinggi_gula",
    label: "Konsumsi Tinggi Gula",
    legacyLabel: "Konsumsi Tinggi Gula (YA/TIDAK)",
  },
  {
    key: "konsumsi_tinggi_garam",
    label: "Konsumsi Tinggi Garam",
    legacyLabel: "Konsumsi Tinggi Garam (YA/TIDAK)",
  },
  {
    key: "konsumsi_tinggi_lemak",
    label: "Konsumsi Tinggi Lemak",
    legacyLabel: "Konsumsi Tinggi Lemak (YA/TIDAK)",
  },
] as const;

export type PerilakuBerisikoK3Key = (typeof PERILAKU_BERISIKO_K3_ITEMS)[number]["key"];
export type YaTidakUpper = "YA" | "TIDAK";

/**
 * Nilai kanonis Perilaku Berisiko Diri Sendiri K3 (Dewasa/Lansia & AKS).
 * Format selaras dengan output UI saat ini: "<Label> (YA)" atau "<Label> (TIDAK)".
 */
export const PERILAKU_BERISIKO_K3_YA_TIDAK_VALUES = [
  "Merokok (YA)",
  "Merokok (TIDAK)",
  "Konsumsi Tinggi Gula (YA)",
  "Konsumsi Tinggi Gula (TIDAK)",
  "Konsumsi Tinggi Garam (YA)",
  "Konsumsi Tinggi Garam (TIDAK)",
  "Konsumsi Tinggi Lemak (YA)",
  "Konsumsi Tinggi Lemak (TIDAK)",
] as const;

export type PerilakuBerisikoK3YaTidakValue =
  (typeof PERILAKU_BERISIKO_K3_YA_TIDAK_VALUES)[number];

/**
 * Mem-parse array string perilaku berisiko K3 (termasuk format lama / legacy)
 * menjadi peta key -> "YA" | "TIDAK" | null.
 */
export function parsePerilakuBerisikoK3Map(
  rawValues: string[] | null | undefined,
): Record<PerilakuBerisikoK3Key, YaTidakUpper | null> {
  const result: Record<PerilakuBerisikoK3Key, YaTidakUpper | null> = {
    merokok: null,
    konsumsi_tinggi_gula: null,
    konsumsi_tinggi_garam: null,
    konsumsi_tinggi_lemak: null,
  };

  if (!rawValues || !Array.isArray(rawValues)) return result;

  for (const item of PERILAKU_BERISIKO_K3_ITEMS) {
    for (const v of rawValues) {
      if (typeof v !== "string") continue;
      const trimmed = v.trim();

      if (
        trimmed === `${item.label} (YA)` ||
        trimmed === `${item.label}: YA` ||
        trimmed === `${item.label} - YA` ||
        trimmed === `${item.label} (Ya)` ||
        trimmed === `${item.label}: Ya` ||
        trimmed === `${item.label} - Ya` ||
        trimmed === item.legacyLabel ||
        trimmed === item.label
      ) {
        result[item.key] = "YA";
        break;
      }
      if (
        trimmed === `${item.label} (TIDAK)` ||
        trimmed === `${item.label}: TIDAK` ||
        trimmed === `${item.label} - TIDAK` ||
        trimmed === `${item.label} (Tidak)` ||
        trimmed === `${item.label}: Tidak` ||
        trimmed === `${item.label} - Tidak`
      ) {
        result[item.key] = "TIDAK";
        break;
      }
    }
  }

  return result;
}

export function serializePerilakuBerisikoK3Map(
  state: Record<PerilakuBerisikoK3Key, YaTidakUpper | null>,
): PerilakuBerisikoK3YaTidakValue[] {
  const result: PerilakuBerisikoK3YaTidakValue[] = [];
  for (const item of PERILAKU_BERISIKO_K3_ITEMS) {
    const val = state[item.key];
    if (val === "YA" || val === "TIDAK") {
      result.push(`${item.label} (${val})` as PerilakuBerisikoK3YaTidakValue);
    }
  }
  return result;
}

/**
 * Helper unik tanpa mengubah urutan item.
 */
function dedupeStrings<T extends string>(items: T[]): T[] {
  return Array.from(new Set(items));
}

function getTodayJakartaYmd(): string {
  const { year, month, day } = getCalendarDateInJakarta(new Date());
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function isValidIsoCalendarDate(ymd: string): boolean {
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

// ─── Zod Schema Tiap Blok ────────────────────────────────────────────────────

/**
 * Blok 1: Riwayat & Perilaku K3 (berbagi antara Form Dewasa/Lansia dan Form AKS).
 */
export const k3RiwayatPerilakuDataSchema = z
  .object({
    riwayat_keluarga_penyakit: z
      .array(z.enum(RIWAYAT_KELUARGA_PENYAKIT_K3_OPTIONS))
      .transform(dedupeStrings),
    riwayat_diri_sendiri: z
      .array(z.enum(RIWAYAT_DIRI_SENDIRI_K3_OPTIONS))
      .transform(dedupeStrings),
    perilaku_berisiko_diri_sendiri: z
      .array(z.enum(PERILAKU_BERISIKO_K3_YA_TIDAK_VALUES))
      .transform(dedupeStrings)
      .superRefine((values, ctx) => {
        const seenLabels = new Set<string>();
        for (const val of values) {
          const baseLabel = val.replace(/\s*\((YA|TIDAK)\)$/, "");
          if (seenLabels.has(baseLabel)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Pilihan untuk "${baseLabel}" tidak boleh memiliki YA dan TIDAK sekaligus.`,
            });
            return;
          }
          seenLabels.add(baseLabel);
        }
      }),
  })
  .strict();

export type K3RiwayatPerilakuData = z.infer<typeof k3RiwayatPerilakuDataSchema>;

/**
 * Blok 2: Riwayat & Perilaku K2 Anak/Remaja (tanpa Riwayat Diri Sendiri).
 */
export const k2AnakRemajaRiwayatPerilakuDataSchema = z
  .object({
    riwayat_keluarga_penyakit: z
      .array(z.enum(RIWAYAT_KELUARGA_AR_OPTIONS))
      .transform(dedupeStrings),
    perilaku_berisiko_diri_sendiri: z
      .array(z.enum(PERILAKU_BERISIKO_AR_OPTIONS))
      .transform(dedupeStrings),
  })
  .strict();

export type K2AnakRemajaRiwayatPerilakuData = z.infer<
  typeof k2AnakRemajaRiwayatPerilakuDataSchema
>;

/**
 * Blok 3: Data Awal Bayi/Balita/Apras (BB Lahir & TB Lahir).
 */
export const k2BayiBalitaAprasDataAwalSchema = z
  .object({
    berat_badan_lahir: z
      .number({
        invalid_type_error: "Berat badan lahir harus berupa angka.",
      })
      .finite("Berat badan lahir harus berupa angka valid.")
      .positive("Berat badan lahir harus lebih dari 0 kg.")
      .max(30, "Berat badan lahir maksimal 30 kg.")
      .nullable(),
    tinggi_badan_lahir: z
      .number({
        invalid_type_error: "Tinggi badan lahir harus berupa angka.",
      })
      .finite("Tinggi badan lahir harus berupa angka valid.")
      .positive("Tinggi badan lahir harus lebih dari 0 cm.")
      .max(120, "Tinggi badan lahir maksimal 120 cm.")
      .nullable(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.berat_badan_lahir === null && data.tinggi_badan_lahir === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Minimal salah satu dari Berat Badan Lahir atau Tinggi Badan Lahir harus diisi.",
      });
    }
  });

export type K2BayiBalitaAprasDataAwal = z.infer<
  typeof k2BayiBalitaAprasDataAwalSchema
>;

/**
 * Blok 4: Data Awal Ibu Hamil (4 field + interlock Hamil Anak ke <-> Jarak Anak Sebelumnya).
 */
export const k2IbuHamilDataAwalSchema = z
  .object({
    jarak_anak_sebelumnya: z
      .enum(JARAK_ANAK_OPTIONS, {
        invalid_type_error: "Pilihan jarak anak sebelumnya tidak valid.",
      })
      .nullable(),
    hamil_anak_ke: z
      .number({
        invalid_type_error: "Hamil anak ke harus berupa angka.",
      })
      .int("Hamil anak ke harus berupa bilangan bulat.")
      .min(1, "Hamil anak ke minimal 1.")
      .max(30, "Hamil anak ke maksimal 30.")
      .nullable(),
    bb_sebelum_hamil: z
      .number({
        invalid_type_error: "Berat badan sebelum hamil harus berupa angka.",
      })
      .finite("Berat badan sebelum hamil harus berupa angka valid.")
      .positive("Berat badan sebelum hamil harus lebih dari 0 kg.")
      .max(300, "Berat badan sebelum hamil maksimal 300 kg.")
      .nullable(),
    tb_sebelum_hamil: z
      .number({
        invalid_type_error: "Tinggi badan sebelum hamil harus berupa angka.",
      })
      .finite("Tinggi badan sebelum hamil harus berupa angka valid.")
      .positive("Tinggi badan sebelum hamil harus lebih dari 0 cm.")
      .max(250, "Tinggi badan sebelum hamil maksimal 250 cm.")
      .nullable(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.jarak_anak_sebelumnya === null &&
      data.hamil_anak_ke === null &&
      data.bb_sebelum_hamil === null &&
      data.tb_sebelum_hamil === null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Minimal satu data awal kehamilan harus diisi.",
      });
      return;
    }

    if (
      data.hamil_anak_ke === 1 &&
      data.jarak_anak_sebelumnya !== "Kehamilan Pertama (Belum ada anak)"
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["jarak_anak_sebelumnya"],
        message:
          'Untuk Hamil Anak ke = 1, Jarak Anak Sebelumnya wajib "Kehamilan Pertama (Belum ada anak)".',
      });
    }

    if (
      data.hamil_anak_ke !== null &&
      data.hamil_anak_ke > 1 &&
      data.jarak_anak_sebelumnya === "Kehamilan Pertama (Belum ada anak)"
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["jarak_anak_sebelumnya"],
        message:
          'Untuk Hamil Anak ke lebih dari 1, opsi "Kehamilan Pertama (Belum ada anak)" tidak dapat dipilih.',
      });
    }
  });

export type K2IbuHamilDataAwal = {
  jarak_anak_sebelumnya: JarakAnakOption | null;
  hamil_anak_ke: number | null;
  bb_sebelum_hamil: number | null;
  tb_sebelum_hamil: number | null;
};

/**
 * Blok 5: Data Awal Ibu Nifas/Menyusui (6 field Data Persalinan).
 */
export const k2IbuNifasMenyusuiDataAwalSchema = z
  .object({
    anak_ke: z
      .number({
        invalid_type_error: "Anak ke harus berupa angka.",
      })
      .int("Anak ke harus berupa bilangan bulat.")
      .min(1, "Anak ke minimal 1.")
      .max(30, "Anak ke maksimal 30.")
      .nullable(),
    tempat_bersalin: z
      .string({
        invalid_type_error: "Tempat bersalin harus berupa teks.",
      })
      .trim()
      .max(150, "Tempat bersalin maksimal 150 karakter.")
      .nullable()
      .transform((val) => (val === "" ? null : val)),
    cara_persalinan: z
      .enum(CARA_PERSALINAN_OPTIONS, {
        invalid_type_error: "Pilihan cara persalinan tidak valid.",
      })
      .nullable(),
    bb_sebelum_hamil: z
      .number({
        invalid_type_error: "Berat badan sebelum hamil harus berupa angka.",
      })
      .finite("Berat badan sebelum hamil harus berupa angka valid.")
      .positive("Berat badan sebelum hamil harus lebih dari 0 kg.")
      .max(300, "Berat badan sebelum hamil maksimal 300 kg.")
      .nullable(),
    tb_sebelum_hamil: z
      .number({
        invalid_type_error: "Tinggi badan sebelum hamil harus berupa angka.",
      })
      .finite("Tinggi badan sebelum hamil harus berupa angka valid.")
      .positive("Tinggi badan sebelum hamil harus lebih dari 0 cm.")
      .max(250, "Tinggi badan sebelum hamil maksimal 250 cm.")
      .nullable(),
    tanggal_bersalin: z
      .string({
        invalid_type_error: "Format tanggal bersalin tidak valid.",
      })
      .trim()
      .nullable()
      .transform((val) => (val === "" ? null : val))
      .superRefine((val, ctx) => {
        if (val === null) return;
        if (!isValidIsoCalendarDate(val)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Tanggal bersalin harus berformat tanggal valid (YYYY-MM-DD).",
          });
          return;
        }
        const todayYmd = getTodayJakartaYmd();
        if (val > todayYmd) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Tanggal bersalin tidak boleh melebihi tanggal hari ini.",
          });
        }
      }),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.anak_ke === null &&
      data.tempat_bersalin === null &&
      data.cara_persalinan === null &&
      data.bb_sebelum_hamil === null &&
      data.tb_sebelum_hamil === null &&
      data.tanggal_bersalin === null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Minimal satu data awal persalinan harus diisi.",
      });
    }
  });

export type K2IbuNifasMenyusuiDataAwal = {
  anak_ke: number | null;
  tempat_bersalin: string | null;
  cara_persalinan: CaraPersalinanOption | null;
  bb_sebelum_hamil: number | null;
  tb_sebelum_hamil: number | null;
  tanggal_bersalin: string | null;
};

// ─── Discriminated Union Payload PATCH ───────────────────────────────────────

export const riwayatDataAwalPatchSchema = z.discriminatedUnion("blok", [
  z
    .object({
      category: z.literal("KLUSTER_3"),
      blok: z.literal("K3_RIWAYAT_PERILAKU"),
      data: k3RiwayatPerilakuDataSchema,
    })
    .strict(),
  z
    .object({
      category: z.literal("KLUSTER_2"),
      blok: z.literal("K2_ANAK_REMAJA_RIWAYAT_PERILAKU"),
      data: k2AnakRemajaRiwayatPerilakuDataSchema,
    })
    .strict(),
  z
    .object({
      category: z.literal("KLUSTER_2"),
      blok: z.literal("K2_BAYI_BALITA_APRAS_DATA_AWAL"),
      data: k2BayiBalitaAprasDataAwalSchema,
    })
    .strict(),
  z
    .object({
      category: z.literal("KLUSTER_2"),
      blok: z.literal("K2_IBU_HAMIL_DATA_AWAL"),
      data: k2IbuHamilDataAwalSchema,
    })
    .strict(),
  z
    .object({
      category: z.literal("KLUSTER_2"),
      blok: z.literal("K2_IBU_NIFAS_MENYUSUI_DATA_AWAL"),
      data: k2IbuNifasMenyusuiDataAwalSchema,
    })
    .strict(),
]);

export type RiwayatDataAwalPatchInput = z.infer<typeof riwayatDataAwalPatchSchema>;

export type RiwayatDataAwalSavedPayload =
  | {
      blok: "K3_RIWAYAT_PERILAKU";
      updatedAt: string;
      data: K3RiwayatPerilakuData;
    }
  | {
      blok: "K2_ANAK_REMAJA_RIWAYAT_PERILAKU";
      updatedAt: string;
      data: K2AnakRemajaRiwayatPerilakuData;
    }
  | {
      blok: "K2_BAYI_BALITA_APRAS_DATA_AWAL";
      updatedAt: string;
      data: K2BayiBalitaAprasDataAwal;
    }
  | {
      blok: "K2_IBU_HAMIL_DATA_AWAL";
      updatedAt: string;
      data: K2IbuHamilDataAwal;
    }
  | {
      blok: "K2_IBU_NIFAS_MENYUSUI_DATA_AWAL";
      updatedAt: string;
      data: K2IbuNifasMenyusuiDataAwal;
    };

export function isDataAwalHistorisBlok(blok: RiwayatDataAwalBlok): boolean {
  return (
    blok === "K2_BAYI_BALITA_APRAS_DATA_AWAL" ||
    blok === "K2_IBU_HAMIL_DATA_AWAL" ||
    blok === "K2_IBU_NIFAS_MENYUSUI_DATA_AWAL"
  );
}
