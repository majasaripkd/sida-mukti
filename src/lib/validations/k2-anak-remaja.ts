/**
 * Zod Schemas & Evaluation Helpers — Form K2 Anak/Remaja
 *
 * Sesuai _Global/K2_AnakRemaja.md:
 *   - Identitas (Usia snapshot, Nama Ayah, Nama Ibu, No HP, Riwayat 1x Manual)
 *   - Section 1 (Waktu ke Posyandu)
 *   - Section 2 (BB, TB, IMT dan Klasifikasi IMT)
 *   - Section 3 (Lingkar Perut, Sistole/Diastole, Tekanan Darah, Gula Darah)
 *   - Section 4 (Kadar Hb & Anemia untuk seluruh anak/remaja usia 6–17 tahun)
 *   - Section 5 (Skrining Gejala TBC: 4 gejala, minimal 2 gejala = Wajib Rujuk)
 *   - Section 6 (Skrining HEADSSS)
 *   - Section 7 (Edukasi dan Rujuk)
 *   - Section 8 / Evaluasi Indikator Bisnis Rujukan (kesimpulan_rujukan & indikator_tbc_positif)
 */

import { z } from "zod";

export const RIWAYAT_KELUARGA_PENYAKIT_OPTIONS = [
  "Hipertensi",
  "DM (Diabetes Melitus)",
  "Stroke",
  "Jantung",
  "Asma",
  "Kanker",
  "Kolesterol Tinggi",
] as const;

export const PERILAKU_BERISIKO_OPTIONS = [
  "Merokok",
  "Mengonsumsi alkohol",
  "Penyalahgunaan obat-obatan/narkoba",
  "Perilaku berkendara tidak aman (misal tidak menggunakan helm/balapan liar)",
  "Kurangnya aktivitas fisik (sedentary lifestyle) atau perilaku makan yang menyimpang",
] as const;

export const IMT_KLASIFIKASI_OPTIONS = [
  "Sangat Kurus (SK)",
  "Kurus (K)",
  "Normal (N)",
  "Gemuk (G)",
  "Obesitas (O)",
] as const;

export const TEKANAN_DARAH_OPTIONS = [
  "Rendah (R)",
  "Normal (N)",
  "Tinggi (T)",
] as const;

export type TekananDarahOption = (typeof TEKANAN_DARAH_OPTIONS)[number];

/**
 * Mengklasifikasikan nilai Sistole dan Diastole ke dalam kategori Tekanan Darah untuk Anak/Remaja (K2)
 * dengan penerapan hierarki risiko tertinggi:
 *   Tinggi (T) > Rendah (R) > Normal (N)
 *
 * Batasan angka operasional Anak/Remaja (K2):
 *   - Tinggi (T): Sistole >= 120 ATAU Diastole >= 90 mmHg
 *   - Rendah (R): Sistole < 90 ATAU Diastole < 50 mmHg (dan tidak memenuhi kriteria Tinggi)
 *   - Normal (N): Sistole 90–119 DAN Diastole 50–89 mmHg
 *
 * Urutan evaluasi:
 *   1. Jika Sistole >= 120 ATAU Diastole >= 90 -> "Tinggi (T)"
 *   2. Jika Sistole < 90 ATAU Diastole < 50 -> "Rendah (R)"
 *   3. Jika Sistole 90-119 DAN Diastole 50-89 -> "Normal (N)"
 *
 * Mengembalikan null apabila input belum lengkap, kosong, atau tidak valid.
 */
export function klasifikasiTekananDarahK2(
  sistoleInput: number | string | null | undefined,
  diastoleInput: number | string | null | undefined,
): TekananDarahOption | null {
  if (
    sistoleInput === null ||
    sistoleInput === undefined ||
    diastoleInput === null ||
    diastoleInput === undefined
  ) {
    return null;
  }

  const sistoleStr = String(sistoleInput).trim().replace(",", ".");
  const diastoleStr = String(diastoleInput).trim().replace(",", ".");

  if (!sistoleStr || !diastoleStr) return null;

  const sistole = parseFloat(sistoleStr);
  const diastole = parseFloat(diastoleStr);

  if (isNaN(sistole) || isNaN(diastole)) return null;

  // Hierarki risiko tertinggi: Tinggi (T) > Rendah (R) > Normal (N)
  // Tinggi (T): Sistole >= 120 ATAU Diastole >= 90 mmHg
  const isTinggi = sistole >= 120 || diastole >= 90;
  if (isTinggi) return "Tinggi (T)";

  // Rendah (R): Sistole < 90 ATAU Diastole < 50 mmHg
  const isRendah = sistole < 90 || diastole < 50;
  if (isRendah) return "Rendah (R)";

  // Normal (N): Sistole 90–119 DAN Diastole 50–89 mmHg
  return "Normal (N)";
}

export const YA_TIDAK_OPTIONS = ["Ya", "Tidak"] as const;
export type YaTidakOption = (typeof YA_TIDAK_OPTIONS)[number];

// ─── Identitas ───────────────────────────────────────────────────────────────

export const identitasAnakRemajaSchema = z.object({
  usia: z
    .number({ required_error: "Usia wajib di-snapshot." })
    .int()
    .nonnegative(),
  nama_ayah: z.string().max(100).optional().nullable(),
  nama_ibu: z.string().max(100).optional().nullable(),
  no_hp: z
    .string()
    .regex(/^[0-9]+$/, "No. HP hanya boleh berisi angka.")
    .max(15, "No. HP maksimal 15 digit.")
    .optional()
    .or(z.literal("")),
  riwayat_keluarga_penyakit: z.array(z.string().max(100)).max(20).optional().nullable(),
  perilaku_berisiko_diri_sendiri: z.array(z.string().max(200)).max(20).optional().nullable(),
});

// ─── Section 1 ───────────────────────────────────────────────────────────────

export const section1AnakRemajaSchema = z.object({
  waktu_ke_posyandu: z.string().min(1, "Waktu ke Posyandu wajib diisi."),
});

// ─── Section 2 ───────────────────────────────────────────────────────────────

export const section2AnakRemajaSchema = z.object({
  berat_badan: z
    .number({ invalid_type_error: "Berat badan harus berupa angka." })
    .positive("Berat badan harus lebih dari 0 kg.")
    .optional()
    .nullable(),
  tinggi_badan: z
    .number({ invalid_type_error: "Tinggi badan harus berupa angka." })
    .positive("Tinggi badan harus lebih dari 0 cm.")
    .optional()
    .nullable(),
  imt: z.number().optional().nullable(),
  klasifikasi_imt: z.enum(IMT_KLASIFIKASI_OPTIONS).optional().nullable(),
});

// ─── Section 3 ───────────────────────────────────────────────────────────────

export const section3AnakRemajaObjectSchema = z.object({
  lingkar_perut: z.number().optional().nullable(),
  sistole: z.number().optional().nullable(),
  diastole: z.number().optional().nullable(),
  tekanan_darah: z.enum(TEKANAN_DARAH_OPTIONS).optional().nullable(),
  kadar_gula_darah: z.number().optional().nullable(),
  gula_darah: z.enum(TEKANAN_DARAH_OPTIONS).optional().nullable(),
});

export const section3AnakRemajaSchema = section3AnakRemajaObjectSchema.superRefine((data, ctx) => {
  const hasSistole = typeof data.sistole === "number" && !isNaN(data.sistole);
  const hasDiastole = typeof data.diastole === "number" && !isNaN(data.diastole);
  if ((hasSistole || hasDiastole) && !data.tekanan_darah) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Klasifikasi Tekanan Darah wajib dipilih jika Sistole/Diastole diisi.",
      path: ["tekanan_darah"],
    });
  }
});

// ─── Section 4 (Hb / Anemia) ─────────────────────────────────────────────────

export const section4AnakRemajaSchema = z.object({
  kadar_hb: z.number().optional().nullable(),
  anemia: z.enum(YA_TIDAK_OPTIONS).optional().nullable(),
});

// ─── Section 5 (Gejala TBC) ──────────────────────────────────────────────────

export const section5AnakRemajaSchema = z.object({
  batuk_terus_menerus: z.enum(YA_TIDAK_OPTIONS).optional().nullable(),
  demam_lebih_2_minggu: z.enum(YA_TIDAK_OPTIONS).optional().nullable(),
  bb_tidak_naik_turun_2_bulan: z.enum(YA_TIDAK_OPTIONS).optional().nullable(),
  kontak_erat_tbc: z.enum(YA_TIDAK_OPTIONS).optional().nullable(),
});

// ─── Section 6 (HEADSSS) ─────────────────────────────────────────────────────

export const section6AnakRemajaSchema = z.object({
  home: z.enum(YA_TIDAK_OPTIONS).optional().nullable(),
  education: z.enum(YA_TIDAK_OPTIONS).optional().nullable(),
  eating: z.enum(YA_TIDAK_OPTIONS).optional().nullable(),
  activity: z.enum(YA_TIDAK_OPTIONS).optional().nullable(),
  drugs: z.enum(YA_TIDAK_OPTIONS).optional().nullable(),
  sexuality: z.enum(YA_TIDAK_OPTIONS).optional().nullable(),
  self_image: z.enum(YA_TIDAK_OPTIONS).optional().nullable(),
  safety: z.enum(YA_TIDAK_OPTIONS).optional().nullable(),
});

// ─── Section 7 (Edukasi & Rujuk) ─────────────────────────────────────────────

export const section7AnakRemajaSchema = z.object({
  edukasi: z.enum(YA_TIDAK_OPTIONS).optional().nullable(),
  keterangan_edukasi: z.string().max(1000).optional().nullable(),
  rujuk: z.enum(YA_TIDAK_OPTIONS).optional().nullable(),
  keterangan_rujuk: z.string().max(1000).optional().nullable(),
});

// ─── Full Schema ─────────────────────────────────────────────────────────────

export const formAnakRemajaFullSchema = identitasAnakRemajaSchema
  .merge(section1AnakRemajaSchema)
  .merge(section2AnakRemajaSchema)
  .merge(section3AnakRemajaObjectSchema)
  .merge(section4AnakRemajaSchema)
  .merge(section5AnakRemajaSchema)
  .merge(section6AnakRemajaSchema)
  .merge(section7AnakRemajaSchema)
  .superRefine((data, ctx) => {
    const hasSistole = typeof data.sistole === "number" && !isNaN(data.sistole);
    const hasDiastole = typeof data.diastole === "number" && !isNaN(data.diastole);
    if ((hasSistole || hasDiastole) && !data.tekanan_darah) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Klasifikasi Tekanan Darah wajib dipilih jika Sistole/Diastole diisi.",
        path: ["tekanan_darah"],
      });
    }
  });

export type FormAnakRemajaFullInput = z.infer<typeof formAnakRemajaFullSchema>;

// ─── Business Rule Evaluators ────────────────────────────────────────────────

export function evaluasiIndikatorSection4AnakRemaja(params: {
  anemia?: YaTidakOption | null;
}): boolean {
  return params.anemia === "Ya";
}

export function evaluasiIndikatorSection5AnakRemaja(params: {
  batuk_terus_menerus?: YaTidakOption | null;
  demam_lebih_2_minggu?: YaTidakOption | null;
  bb_tidak_naik_turun_2_bulan?: YaTidakOption | null;
  kontak_erat_tbc?: YaTidakOption | null;
}): boolean {
  const count = [
    params.batuk_terus_menerus,
    params.demam_lebih_2_minggu,
    params.bb_tidak_naik_turun_2_bulan,
    params.kontak_erat_tbc,
  ].filter((v) => v === "Ya").length;
  return count >= 2;
}

export function evaluasiIndikatorSection6AnakRemaja(params: {
  home?: YaTidakOption | null;
  activity?: YaTidakOption | null;
  education?: YaTidakOption | null;
  eating?: YaTidakOption | null;
  drugs?: YaTidakOption | null;
  sexuality?: YaTidakOption | null;
  self_image?: YaTidakOption | null;
  safety?: YaTidakOption | null;
}): boolean {
  return (
    params.home === "Tidak" ||
    params.activity === "Tidak" ||
    params.education === "Ya" ||
    params.eating === "Ya" ||
    params.drugs === "Ya" ||
    params.sexuality === "Ya" ||
    params.self_image === "Ya" ||
    params.safety === "Ya"
  );
}

export function evaluasiKesimpulanRujukanAnakRemaja(payload: Record<string, unknown>): {
  kesimpulanRujukan: boolean;
  indikatorTbcPositif: boolean;
} {
  const isS4Rujuk = evaluasiIndikatorSection4AnakRemaja({
    anemia: payload["anemia"] as YaTidakOption | null,
  });

  const isS5Rujuk = evaluasiIndikatorSection5AnakRemaja({
    batuk_terus_menerus: payload["batuk_terus_menerus"] as YaTidakOption | null,
    demam_lebih_2_minggu: payload["demam_lebih_2_minggu"] as YaTidakOption | null,
    bb_tidak_naik_turun_2_bulan: payload["bb_tidak_naik_turun_2_bulan"] as YaTidakOption | null,
    kontak_erat_tbc: payload["kontak_erat_tbc"] as YaTidakOption | null,
  });

  const isS6Rujuk = evaluasiIndikatorSection6AnakRemaja({
    home: payload["home"] as YaTidakOption | null,
    activity: payload["activity"] as YaTidakOption | null,
    education: payload["education"] as YaTidakOption | null,
    eating: payload["eating"] as YaTidakOption | null,
    drugs: payload["drugs"] as YaTidakOption | null,
    sexuality: payload["sexuality"] as YaTidakOption | null,
    self_image: payload["self_image"] as YaTidakOption | null,
    safety: payload["safety"] as YaTidakOption | null,
  });

  return {
    kesimpulanRujukan: isS4Rujuk || isS5Rujuk || isS6Rujuk,
    indikatorTbcPositif: isS5Rujuk,
  };
}
