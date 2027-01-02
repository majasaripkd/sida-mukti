import { z } from "zod";

export { z };

/**
 * Canonical credential boundary for Auth.js and Modul Publik Login (§8.2, §11.1).
 * Safe to reuse from React Hook Form on the client.
 */
export const loginCredentialsSchema = z.object({
  email_modul: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Email modul wajib diisi.")
    .email("Format email tidak valid."),
  password: z
    .string()
    .min(1, "Password wajib diisi.")
    .max(200, "Password maksimal 200 karakter."),
});

export type LoginCredentials = z.infer<typeof loginCredentialsSchema>;

export const publicDisplayScopeSchema = z.enum([
  "KLUSTER_2",
  "KLUSTER_3",
  "KLUSTER_2_AND_3"
]);

export const createPublicDisplayPairingSchema = z.object({
  scope: publicDisplayScopeSchema
});

export const publicDisplayConnectionActionSchema = z.object({
  action: z.enum(["connect", "disconnect"])
});

export const displayIdSchema = z.string().cuid();

export const displayCredentialSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/);

export type PublicDisplayScopeInput = z.infer<typeof publicDisplayScopeSchema>;

/**
 * §3.6, §3.12, _Global/01.md §19.5
 * Skema validasi terpusat untuk data real-time Kartu Informasi Beranda.
 */
export const jadwalTerdekatSchema = z.object({
  id: z.number().int().positive(),
  hari: z.string().min(1),
  tanggal: z.string().min(1),
  jam_buka: z.string().min(1),
  jam_tutup: z.string().min(1),
  rw: z.string().min(1),
});

export const sasaranSummarySchema = z.object({
  k2Count: z.number().int().nonnegative(),
  k2Percentage: z.number().min(0).max(100),
  k3Count: z.number().int().nonnegative(),
  k3Percentage: z.number().min(0).max(100),
});

export const berandaStatsSchema = z.object({
  totalWarga: z.number().int().nonnegative(),
  jadwalTerdekat: jadwalTerdekatSchema.nullable(),
  sasaranSummary: sasaranSummarySchema,
});

export type JadwalTerdekat = z.infer<typeof jadwalTerdekatSchema>;
export type SasaranSummary = z.infer<typeof sasaranSummarySchema>;
export type BerandaStats = z.infer<typeof berandaStatsSchema>;

// ─── Master Warga Schemas (§19.5, _Global/01.md) ──────────────────────────────
export {
  PESAN_NIK_SUDAH_TERDAFTAR,
  JENIS_KELAMIN_VALUES,
  JENIS_KELAMIN_IMPORT_VALUES,
  type JenisKelaminImport,
  STATUS_KELUARGA_VALUES,
  STATUS_PERNIKAHAN_VALUES,
  STATUS_MEDIS_VALUES,
  STATUS_KEAKTIFAN_VALUES,
  DOMISILI_VALUES,
  isValidCalendarDate,
  nikSementaraSchema,
  nikRegulerSchema,
  nikSchema,
  noKkSchema,
  rtRwSchema,
  tanggalLahirSchema,
  createWargaSchema,
  createWargaMejaPendaftaranSchema,
  updateWargaSchema,
  updateStatusMedisSchema,
  createStatusMedisRefinedSchema,
  updateStatusKeaktifanSchema,
  createStatusKeaktifanRefinedSchema,
  MAX_IMPORT_DATA_ROWS,
  MAX_IMPORT_FILE_SIZE_BYTES,
  IMPORT_WARGA_EXPECTED_HEADERS,
  importWargaRowSchema,
  type CreateWargaInput,
  type CreateWargaMejaPendaftaranInput,
  type UpdateWargaInput,
  type UpdateStatusMedisInput,
  type UpdateStatusKeaktifanInput,
  type ImportWargaRowInput,
  type ImportWargaErrorDetail,
  type ImportWargaPreviewRow,
  type ImportWargaValidationResult,
} from "./warga";

// ─── Layanan Kesehatan & Dokumentasi Beranda Schemas (_Global/01.md §2.5) ────
export {
  MAX_LAYANAN_KESEHATAN_ITEMS,
  MAX_DOKUMENTASI_ITEMS,
  MAX_LABEL_FOKUS_LENGTH,
  MAX_DOKUMENTASI_SLOT_VALUE,
  LAYANAN_ICON_KEYS,
  DEFAULT_LAYANAN_ICON_KEY,
  LAYANAN_ICON_OPTIONS,
  layananIconKeySchema,
  KATEGORI_LAYANAN_VALUES,
  createLayananKesehatanSchema,
  updateLayananKesehatanSchema,
  updateDokumentasiBeranda,
  fotoPathUploadSchema,
  MAX_DOKUMENTASI_FILE_SIZE,
  ALLOWED_DOKUMENTASI_EXTENSIONS,
  ALLOWED_DOKUMENTASI_MIME_TYPES,
  ERROR_DOKUMENTASI_SIZE,
  ERROR_DOKUMENTASI_FORMAT,
  dokumentasiSlotSchema,
  dokumentasiFileSchema,
  validateDokumentasiFile,
  type LayananIconKey,
  type CreateLayananKesehatanInput,
  type UpdateLayananKesehatanInput,
  type UpdateDokumentasiBerandaInput,
  type DokumentasiFileInput,
} from "./layanan";

// ─── Jadwal Posyandu Schemas (_Spesifik/Bidan_Layanan.md §3, _Global/01.md §2.5) ─
export {
  RW_SASARAN_VALUES,
  HARI_OPERASIONAL_VALUES,
  getTodayJakartaDateString,
  getCurrentJakartaTimeMinutes,
  timeStringToMinutes,
  rwJadwalSchema,
  createJadwalPosyanduSchema,
  updateJadwalPosyanduSchema,
  type RwSasaran,
  type HariOperasional,
  type CreateJadwalPosyanduInput,
  type UpdateJadwalPosyanduInput,
  type JadwalPosyanduItem,
} from "./jadwal";

// ─── Data Kader & Penugasan Schemas (_Spesifik/Bidan_User.md §2, _Global/01.md §19.5, _Global/02.md §6) ─
export {
  STATUS_KEAKTIFAN_KADER_VALUES,
  KATEGORI_KADER_VALUES,
  TUGAS_KADER_VALUES,
  MAX_FOTO_KADER_SIZE,
  ALLOWED_FOTO_KADER_EXTENSIONS,
  ALLOWED_FOTO_KADER_MIME_TYPES,
  ERROR_FOTO_KADER_SIZE,
  ERROR_FOTO_KADER_FORMAT,
  nikKaderSchema,
  nikKaderOptionalSchema,
  rtRwSchema as rtRwKaderSchema,
  jabatanKaderSchema,
  kategoriKaderSchema,
  tanggalLahirKaderSchema,
  tanggalLahirKaderOptionalSchema,
  fotoProfilSchema,
  validateFotoKaderFile,
  createKaderSchema,
  updateKaderSchema,
  updateStatusKeaktifanKaderSchema,
  reorderKaderSchema,
  penugasanItemSchema,
  formasiPenugasanSchema,
  type KategoriKader,
  type CreateKaderInput,
  type UpdateKaderInput,
  type UpdateStatusKeaktifanKaderInput,
  type ReorderKaderInput,
  type PenugasanItemInput,
  type FormasiPenugasanInput,
} from "./kader";

// ─── Tab Account & Ubah Sandi Schemas (_Spesifik/Bidan_User.md §4, _Global/01.md §19.5, _Global/02.md §9) ─
export {
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_COMPLEXITY_CRITERIA,
  evaluatePasswordComplexity,
  sandiBaruSchema,
  ubahSandiSchema,
  type PasswordCriterion,
  type UbahSandiInput,
  type AkunModulItem,
} from "./account";

// ─── Tab Profile Bidan Schemas (_Spesifik/Bidan_User.md §5, _Global/01.md §19.5, _Global/02.md §8) ─
export {
  MAX_FOTO_BIDAN_SIZE,
  ALLOWED_FOTO_BIDAN_EXTENSIONS,
  ALLOWED_FOTO_BIDAN_MIME_TYPES,
  ERROR_FOTO_BIDAN_SIZE,
  ERROR_FOTO_BIDAN_FORMAT,
  nikBidanSchema,
  rtRwBidanSchema,
  tanggalLahirBidanSchema,
  fotoProfilBidanSchema,
  validateFotoBidanFile,
  createBidanSchema,
  updateBidanSchema,
  type CreateBidanInput,
  type UpdateBidanInput,
} from "./bidan";

export {
  kodeRwInputSchema,
  kodeRtInputSchema,
  rtRwDynamicFormatSchema,
  createWilayahSchema,
  updateWilayahSchema,
  deleteWilayahSchema,
  previewWilayahSchema,
  type CreateWilayahInput,
  type UpdateWilayahInput,
  type DeleteWilayahInput,
  type PreviewWilayahInput,
} from "./wilayah";

// ─── Pendaftaran Antrean Schemas (_Global/01.md §2.5, §19.5, _Spesifik/Pendaftaran_Pendaftaran.md §1) ─
export const allocateQueueReceiptSchema = z.object({
  idempotencyKey: z
    .string()
    .min(1, "Idempotency key wajib diisi.")
    .max(100, "Idempotency key maksimal 100 karakter."),
  wargaId: z.number().int().positive("ID warga tidak valid."),
  preventDuplicate: z.boolean().optional(),
});

export const confirmQueueReceiptSchema = z
  .object({
    allocationId: z.string().max(100, "Allocation ID maksimal 100 karakter.").optional(),
    wargaId: z.number().int().positive().optional(),
    idempotencyKey: z.string().max(100, "Idempotency key maksimal 100 karakter.").optional(),
  })
  .refine((data) => Boolean(data.allocationId || data.wargaId), {
    message: "Allocation ID atau Warga ID wajib diisi.",
  });

export const panggilUlangAntreanSchema = z.object({
  queueId: z.string().min(1, "Queue ID wajib diisi.").max(100, "Queue ID maksimal 100 karakter."),
});

export type AllocateQueueReceiptInput = z.infer<typeof allocateQueueReceiptSchema>;
export type ConfirmQueueReceiptInput = z.infer<typeof confirmQueueReceiptSchema>;
export type PanggilUlangAntreanInput = z.infer<typeof panggilUlangAntreanSchema>;

// ─── Skema Validasi Skrining & K3 (_Global/01.md §2.5, §19.5, _Global/02.md §3, §16.6) ─
export {
  identitasUsiaBayiBalitaAprasSchema,
  identitasUsiaSchema,
  barisHasilSkriningSchema,
  subPayloadKesehatanJiwaSchema,
  subPayloadSkilasSchema,
  subPayloadAksSchema,
  splitPayloadK2Schema,
  splitPayloadK3Schema,
  type IdentitasUsiaBayiBalitaAprasInput,
  type IdentitasUsiaInput,
  type BarisHasilSkriningInput,
  type SubPayloadKesehatanJiwaInput,
  type SubPayloadSkilasInput,
  type SubPayloadAksInput,
  type SplitPayloadK2Input,
  type SplitPayloadK2Output,
  type SplitPayloadK3Input,
  type SplitPayloadK3Output,
} from "./skrining";

export {
  RIWAYAT_KELUARGA_PENYAKIT_K3_OPTIONS,
  RIWAYAT_DIRI_SENDIRI_K3_OPTIONS,
  PERILAKU_BERISIKO_K3_OPTIONS,
  IMT_KLASIFIKASI_K3_OPTIONS,
  TEKANAN_DARAH_KLASIFIKASI_K3_OPTIONS,
  GULA_DARAH_K3_OPTIONS,
  TES_FUNGSI_INDERA_K3_OPTIONS,
  PUMA_JENIS_KELAMIN_OPTIONS,
  PUMA_USIA_OPTIONS,
  PUMA_MEROKOK_OPTIONS,
  PUMA_YA_TIDAK_OPTIONS,
  GEJALA_TBC_K3_OPTIONS,
  KONTRASEPSI_K3_OPTIONS,
  EDUKASI_RUJUK_K3_OPTIONS,
  noHpDewasaLansiaSchema,
  namaAyahDewasaLansiaSchema,
  namaIbuDewasaLansiaSchema,
  usiaSnapshotDewasaLansiaSchema,
  data1xRiwayatPerilakuK3Schema,
  identitasDewasaLansiaPayloadSchema,
  section1DewasaLansiaSchema,
  section2DewasaLansiaSchema,
  section3DewasaLansiaSchema,
  section4DewasaLansiaSchema,
  section5DewasaLansiaSchema,
  section6DewasaLansiaSchema,
  section7DewasaLansiaSchema,
  section8DewasaLansiaSchema,
  formDewasaLansiaFullSchema,
  klasifikasiImtK3,
  hitungImtK3,
  klasifikasiTekananDarahK3,
  evaluasiIndikatorSection3DewasaLansia,
  getChipPumaJenisKelamin,
  getChipPumaUsia,
  hitungSkorPumaK3,
  getKategoriPumaK3,
  evaluasiIndikatorSection5DewasaLansia,
  evaluasiIndikatorSection6DewasaLansia,
  type RiwayatKeluargaPenyakitK3Option,
  type RiwayatDiriSendiriK3Option,
  type PerilakuBerisikoK3Option,
  type ImtKlasifikasiK3Option,
  type TekananDarahKlasifikasiK3Option,
  type GulaDarahK3Option,
  type TesFungsiInderaK3Option,
  type GejalaTbcK3Option,
  type KontrasepsiK3Option,
  type EdukasiRujukK3Option,
  type FormDewasaLansiaFullInput,
} from "./k3-dewasa-lansia";

export {
  INDIKATOR_KEMAMPUAN_OPTIONS,
  INDIKATOR_GEJALA_OPTIONS,
  TES_BISIK_OPTIONS,
  EDUKASI_RUJUK_SKILAS_OPTIONS,
  noHpSkilasSchema,
  usiaSnapshotSkilasSchema,
  formSkilasIdentitasSchema,
  section1SkilasSchema,
  section2SkilasSchema,
  section3SkilasSchema,
  formSkilasFullSchema,
  evaluasiIndikatorSection2Skilas,
  type IndikatorKemampuanOption,
  type IndikatorGejalaOption,
  type TesBisikOption,
  type EdukasiRujukSkilasOption,
  type FormSkilasFullInput,
} from "./k3-skilas";

export {
  RIWAYAT_KELUARGA_PENYAKIT_K3_AKS_OPTIONS,
  RIWAYAT_DIRI_SENDIRI_K3_AKS_OPTIONS,
  PERILAKU_BERISIKO_K3_AKS_OPTIONS,
  TINGKAT_KETERGANTUNGAN_AKS_OPTIONS,
  EDUKASI_RUJUK_AKS_OPTIONS,
  noHpAksSchema,
  usiaSnapshotAksSchema,
  data1xRiwayatPerilakuAksSchema,
  identitasAksPayloadSchema,
  section1AksSchema,
  section2AksSchema,
  section3AksSchema,
  formAksFullSchema,
  extractSkorAks,
  hitungTotalSkorAks,
  hitungTingkatKetergantunganAks,
  evaluasiIndikatorSection2Aks,
  type RiwayatKeluargaPenyakitK3AksOption,
  type RiwayatDiriSendiriK3AksOption,
  type PerilakuBerisikoK3AksOption,
  type TingkatKetergantunganAksOption,
  type EdukasiRujukAksOption,
  type FormAksFullInput,
} from "./k3-aks";

export {
  noHpKesehatanJiwaSchema,
  usiaSnapshotKesehatanJiwaSchema,
  identitasKesehatanJiwaPayloadSchema,
  section1KesehatanJiwaSchema,
  section2KesehatanJiwaSchema,
  section3KesehatanJiwaSchema,
  kesehatanJiwaPayloadSchema,
  evaluasiKesimpulanRujukanKesehatanJiwa,
  type NoHpKesehatanJiwaInput,
  type UsiaSnapshotKesehatanJiwaInput,
  type IdentitasKesehatanJiwaPayloadInput,
  type KesehatanJiwaPayloadInput,
} from "./k3-kesehatan-jiwa";


