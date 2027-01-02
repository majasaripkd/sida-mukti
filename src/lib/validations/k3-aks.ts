import { z } from "zod";
import { getCalendarDateInJakarta } from "@/lib/usia";

// ─── Konstanta Opsi Choice Chips — Data Riwayat dan Perilaku Form AKS ─────────
// Sumber: K3_Aks.md §Identitas > Aturan Pengisian Data Riwayat dan Perilaku

export const RIWAYAT_KELUARGA_PENYAKIT_K3_AKS_OPTIONS = [
  "Hipertensi",
  "DM (Diabetes Melitus)",
  "Stroke",
  "Jantung",
  "Asma",
  "Kanker",
  "Kolesterol Tinggi",
] as const;

export type RiwayatKeluargaPenyakitK3AksOption =
  (typeof RIWAYAT_KELUARGA_PENYAKIT_K3_AKS_OPTIONS)[number];

export const RIWAYAT_DIRI_SENDIRI_K3_AKS_OPTIONS = [
  "Hipertensi",
  "DM (Diabetes Melitus)",
  "Stroke",
  "Jantung",
  "Asma",
  "Kanker",
  "Kolesterol Tinggi",
] as const;

export type RiwayatDiriSendiriK3AksOption =
  (typeof RIWAYAT_DIRI_SENDIRI_K3_AKS_OPTIONS)[number];

export const PERILAKU_BERISIKO_K3_AKS_OPTIONS = [
  "Merokok (YA/TIDAK)",
  "Konsumsi Tinggi Gula (YA/TIDAK)",
  "Konsumsi Tinggi Garam (YA/TIDAK)",
  "Konsumsi Tinggi Lemak (YA/TIDAK)",
] as const;

export type PerilakuBerisikoK3AksOption =
  (typeof PERILAKU_BERISIKO_K3_AKS_OPTIONS)[number];

// ─── Validasi Field Identitas Opsional ─────────────────────────────────────────
// (K3_Aks.md §Identitas)

/**
 * Validasi nomor HP:
 * - Ditarik otomatis dari tabel master_warga.
 * - Jika data no_hp pada tabel master_warga kosong, kader dapat melengkapinya secara manual melalui Textbox pada saat skrining.
 * - Input manual no_hp wajib menggunakan validasi regex numerik khusus ^[0-9]+$.
 * - Validasi Zod wajib dikonfigurasi dengan modifier opsional/nullable, menggunakan pola seperti .optional().or(z.literal('')), agar tidak memblokir proses submit apabila input dibiarkan kosong.
 * - Input harus diperlakukan sebagai teks untuk mencegah hilangnya angka nol (0) di depan nomor telepon.
 * - Panjang nilai no_hp maksimal 15 digit untuk mengikuti batas field master_warga.no_hp.
 */
export const noHpAksSchema = z
  .string()
  .regex(/^[0-9]+$/, "No. HP hanya boleh berisi angka (0-9).")
  .max(15, "Panjang No. HP maksimal 15 digit.")
  .optional()
  .or(z.literal(""));

export type NoHpAksInput = z.infer<typeof noHpAksSchema>;

/**
 * Validasi snapshot usia saat Simpan.
 * - Ditarik otomatis dari tabel master_warga.
 * - Nilai usia wajib dikunci (snapshotted) dan disimpan sebagai data statis (hardcoded value) di dalam field JSONB payload_jawaban pada tabel hasil_skrining pada saat tombol “Simpan” ditekan.
 * - Tujuan snapshot adalah agar usia pada dokumen hasil skrining di masa lalu tetap permanen dan tidak ikut berubah atau ter-update ketika usia warga bertambah secara dinamis di tabel master_warga.
 */
export const usiaSnapshotAksSchema = z
  .number({
    required_error: "Usia wajib tersedia untuk snapshot hasil skrining.",
    invalid_type_error: "Usia harus berupa bilangan bulat positif.",
  })
  .int("Usia harus berupa bilangan bulat.")
  .nonnegative("Usia tidak boleh bernilai negatif.");

export type UsiaSnapshotAksInput = z.infer<typeof usiaSnapshotAksSchema>;

// ─── Validasi Data 1x Manual Riwayat dan Perilaku ─────────────────────────────
// (K3_Aks.md §Identitas > Aturan Pengisian Data Riwayat dan Perilaku)

export const data1xRiwayatPerilakuAksSchema = z.object({
  riwayat_keluarga_penyakit: z
    .array(z.enum(RIWAYAT_KELUARGA_PENYAKIT_K3_AKS_OPTIONS))
    .default([]),
  riwayat_diri_sendiri: z
    .array(z.enum(RIWAYAT_DIRI_SENDIRI_K3_AKS_OPTIONS))
    .default([]),
  perilaku_berisiko_diri_sendiri: z
    .array(z.enum(PERILAKU_BERISIKO_K3_AKS_OPTIONS))
    .default([]),
});

export type Data1xRiwayatPerilakuAksInput = z.infer<
  typeof data1xRiwayatPerilakuAksSchema
>;

/**
 * Schema payload identitas untuk Form Skrining K3 - AKS.
 */
export const identitasAksPayloadSchema = z.object({
  usia: usiaSnapshotAksSchema,
  no_hp: noHpAksSchema,
  riwayat_keluarga_penyakit: z.array(z.string().max(100)).max(20).default([]),
  riwayat_diri_sendiri: z.array(z.string().max(100)).max(20).default([]),
  perilaku_berisiko_diri_sendiri: z.array(z.string().max(100)).max(20).default([]),
});

export type IdentitasAksPayloadInput = z.infer<
  typeof identitasAksPayloadSchema
>;

// ─── Section 1: Waktu ke Posyandu ─────────────────────────────────────────────
// (K3_Aks.md §Section 1)

/**
 * Validasi Section 1 Form AKS:
 * 1. Waktu ke Posyandu
 *    - Diisi manual menggunakan Datepicker.
 *    - Pada persistence, field "Waktu ke Posyandu" merupakan representasi UI dari
 *      riwayat_pendaftaran.waktu_daftar; nilai hasil_skrining.tanggal_kunjungan tetap
 *      ditetapkan oleh backend dari riwayat_pendaftaran.waktu_daftar menggunakan timezone resmi aplikasi.
 *    - Format input: tanggal/bulan/tahun.
 *    - Nilai default harus menggunakan hari ini (today).
 *    - Pengisian wajib melalui validasi ketat pada backend dan Zod schema.
 *    - Validasi wajib melarang pengisian tanggal di masa depan.
 *    - Tanggal maksimum yang diperbolehkan adalah tanggal hari ini.
 */
export const section1AksSchema = z.object({
  waktu_ke_posyandu: z.coerce
    .date({
      required_error: "Waktu ke Posyandu wajib diisi.",
      invalid_type_error: "Format tanggal tidak valid.",
    })
    .refine(
      (d) => {
        const { year, month, day } = getCalendarDateInJakarta(new Date());
        const todayEnd = new Date(
          Date.UTC(year, month - 1, day, 23, 59, 59, 999) - 7 * 60 * 60 * 1000,
        );
        return d <= todayEnd;
      },
      {
        message: "Tanggal maksimum yang diperbolehkan adalah tanggal hari ini.",
      },
    ),
});

export type Section1AksInput = z.infer<typeof section1AksSchema>;

// ─── Section 2: Barthel Index (Aktivitas Kehidupan Sehari-hari / AKS) ──────────
// (K3_Aks.md §Section 2)

export const AKS_BAB_OPTIONS = [
  "Skor 0: Tidak terkendali / tak teratur (perlu pencahar)",
  "Skor 1: Kadang-kadang tak terkendali (1x/minggu)",
  "Skor 2: Terkendali teratur",
] as const;
export type AksBabOption = (typeof AKS_BAB_OPTIONS)[number];

export const AKS_BAK_OPTIONS = [
  "Skor 0: Tidak terkendali / pakai kateter",
  "Skor 1: Kadang-kadang tak terkendali (hanya 1x/24 jam)",
  "Skor 2: Mandiri",
] as const;
export type AksBakOption = (typeof AKS_BAK_OPTIONS)[number];

export const AKS_MEMBERSIHKAN_DIRI_OPTIONS = [
  "Skor 0: Butuh pertolongan orang lain",
  "Skor 1: Mandiri",
] as const;
export type AksMembersihkanDiriOption =
  (typeof AKS_MEMBERSIHKAN_DIRI_OPTIONS)[number];

export const AKS_PENGGUNAAN_WC_OPTIONS = [
  "Skor 0: Tergantung pertolongan orang lain",
  "Skor 1: Perlu pertolongan pada beberapa kegiatan tetapi dapat mengerjakan sendiri beberapa kegiatan yang lain",
  "Skor 2: Mandiri",
] as const;
export type AksPenggunaanWcOption = (typeof AKS_PENGGUNAAN_WC_OPTIONS)[number];

export const AKS_MAKAN_MINUM_OPTIONS = [
  "Skor 0: Tidak mampu",
  "Skor 1: Perlu ditolong memotong makanan",
  "Skor 2: Mandiri",
] as const;
export type AksMakanMinumOption = (typeof AKS_MAKAN_MINUM_OPTIONS)[number];

export const AKS_BERGERAK_OPTIONS = [
  "Skor 0: Tidak mampu",
  "Skor 1: Perlu banyak bantuan untuk bisa duduk (2 orang)",
  "Skor 2: Bantuan minimal 1 orang",
  "Skor 3: Mandiri",
] as const;
export type AksBergerakOption = (typeof AKS_BERGERAK_OPTIONS)[number];

export const AKS_BERJALAN_OPTIONS = [
  "Skor 0: Tidak mampu",
  "Skor 1: Bisa (pindah) dengan kursi roda",
  "Skor 2: Berjalan dengan bantuan 1 orang",
  "Skor 3: Mandiri",
] as const;
export type AksBerjalanOption = (typeof AKS_BERJALAN_OPTIONS)[number];

export const AKS_BERPAKAIAN_OPTIONS = [
  "Skor 0: Tergantung orang lain",
  "Skor 1: Sebagian dibantu (misal mengancing baju)",
  "Skor 2: Mandiri",
] as const;
export type AksBerpakaianOption = (typeof AKS_BERPAKAIAN_OPTIONS)[number];

export const AKS_NAIK_TURUN_TANGGA_OPTIONS = [
  "Skor 0: Tidak mampu",
  "Skor 1: Butuh pertolongan",
  "Skor 2: Mandiri",
] as const;
export type AksNaikTurunTanggaOption =
  (typeof AKS_NAIK_TURUN_TANGGA_OPTIONS)[number];

export const AKS_MANDI_OPTIONS = [
  "Skor 0: Tergantung orang lain",
  "Skor 1: Mandiri",
] as const;
export type AksMandiOption = (typeof AKS_MANDI_OPTIONS)[number];

export const TINGKAT_KETERGANTUNGAN_AKS_OPTIONS = [
  "Mandiri (M=20)",
  "Ringan (R=12-19)",
  "Sedang (S=9-11)",
  "Berat (B=5-8)",
  "Total (T=0-4)",
] as const;
export type TingkatKetergantunganAksOption =
  (typeof TINGKAT_KETERGANTUNGAN_AKS_OPTIONS)[number];

/**
 * Ekstraksi nilai skor numerik dari pilihan opsi atau string skor AKS.
 */
export function extractSkorAks(val?: string | number | null): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === "number") {
    return isNaN(val) ? null : val;
  }
  const match = val.match(/Skor\s*(\d+)/i);
  if (match && match[1] !== undefined) {
    return parseInt(match[1], 10);
  }
  // Fallback heuristik untuk teks opsi tanpa prefix Skor
  if (val.startsWith("Terkendali teratur") || val.startsWith("Mandiri")) {
    return null; // ambigu jika skor mandiri bervariasi (1, 2, atau 3), wajib melalui opsi/skor spesifik
  }
  return null;
}

/**
 * Menghitung skor total Barthel Index (0–20) dari 10 pertanyaan Section 2 Form AKS.
 * Mengembalikan null jika ada pertanyaan yang belum dijawab.
 */
export function hitungTotalSkorAks(
  data: Partial<Record<string, unknown>>,
): number | null {
  const scores = [
    extractSkorAks(data.bab as string | number),
    extractSkorAks(data.bak as string | number),
    extractSkorAks(data.membersihkan_diri as string | number),
    extractSkorAks(data.penggunaan_wc as string | number),
    extractSkorAks(data.makan_minum as string | number),
    extractSkorAks(data.bergerak as string | number),
    extractSkorAks(data.berjalan as string | number),
    extractSkorAks(data.berpakaian as string | number),
    extractSkorAks(data.naik_turun_tangga as string | number),
    extractSkorAks(data.mandi as string | number),
  ];

  if (scores.some((s) => s === null)) {
    return null;
  }

  return scores.reduce<number>((acc, s) => acc + (s ?? 0), 0);
}

/**
 * Menentukan Tingkat Ketergantungan (M/R/S/B/T) berdasarkan total skor Barthel Index:
 * - Mandiri (M=20)
 * - Ringan (R=12-19)
 * - Sedang (S=9-11)
 * - Berat (B=5-8)
 * - Total (T=0-4)
 */
export function hitungTingkatKetergantunganAks(
  totalSkor: number | null,
): TingkatKetergantunganAksOption | null {
  if (totalSkor === null || totalSkor < 0 || totalSkor > 20) return null;
  if (totalSkor === 20) return "Mandiri (M=20)";
  if (totalSkor >= 12 && totalSkor <= 19) return "Ringan (R=12-19)";
  if (totalSkor >= 9 && totalSkor <= 11) return "Sedang (S=9-11)";
  if (totalSkor >= 5 && totalSkor <= 8) return "Berat (B=5-8)";
  return "Total (T=0-4)";
}

/**
 * Mengevaluasi indikator rujukan Section 2 Form AKS:
 * - Helper text: "Jika hasil perhitungan skor <20, maka sasaran wajib dirujuk".
 * - Status wajib rujuk mengikuti ketentuan indikator pada Section 2, yaitu apabila
 *   hasil perhitungan skor <20, maka sasaran wajib dirujuk.
 * - Mengembalikan true jika wajib rujuk (skor < 20 / 0 s.d. 19), dan false jika tidak wajib rujuk (skor >= 20 / Mandiri).
 */
export function evaluasiIndikatorSection2Aks(
  data: Partial<Record<string, unknown>>,
): boolean {
  const total = hitungTotalSkorAks(data);
  if (total !== null) {
    return total < 20;
  }
  if (typeof data.total_skor === "number") {
    return data.total_skor < 20;
  }
  return false;
}

export const section2AksSchema = z.object({
  bab: z.string().max(200).optional().nullable(),
  bak: z.string().max(200).optional().nullable(),
  membersihkan_diri: z.string().max(200).optional().nullable(),
  penggunaan_wc: z.string().max(250).optional().nullable(),
  makan_minum: z.string().max(200).optional().nullable(),
  bergerak: z.string().max(200).optional().nullable(),
  berjalan: z.string().max(200).optional().nullable(),
  berpakaian: z.string().max(200).optional().nullable(),
  naik_turun_tangga: z.string().max(200).optional().nullable(),
  mandi: z.string().max(200).optional().nullable(),
  total_skor: z.number().int().min(0).max(20).optional().nullable(),
  tingkat_ketergantungan: z
    .enum(TINGKAT_KETERGANTUNGAN_AKS_OPTIONS)
    .optional()
    .nullable(),
});

export type Section2AksInput = z.infer<typeof section2AksSchema>;

// ─── Section 3: Edukasi dan Rujuk ─────────────────────────────────────────────
// (K3_Aks.md §Section 3)

export const EDUKASI_RUJUK_AKS_OPTIONS = ["Ya", "Tidak"] as const;
export type EdukasiRujukAksOption = (typeof EDUKASI_RUJUK_AKS_OPTIONS)[number];

/**
 * Zod Schema untuk Section 3 Form AKS:
 *
 * 1. Edukasi
 *    - UI menggunakan Choice Chips horizontal (single-select: Ya | Tidak).
 *    - Jika memilih “Ya”, tampilkan text area dengan helper text: “Tulis edukasi yang diberikan”
 *    - Jika memilih “Tidak”, tampilkan text area dengan helper text: “Tulis alasan mengapa tidak diberikan edukasi”
 *
 * 2. Rujuk
 *    - UI menggunakan Choice Chips horizontal (single-select: Ya | Tidak).
 *    - Jika memilih “Ya”, tampilkan text area dengan helper text: “Tulis rujukan yang diberikan”
 *    - Jika memilih “Tidak”, tampilkan text area dengan helper text: “Alasan/Keterangan (opsional)”
 */
export const section3AksSchema = z.object({
  edukasi: z.enum(EDUKASI_RUJUK_AKS_OPTIONS).optional().nullable(),
  keterangan_edukasi: z.string().max(1000, "Keterangan edukasi maksimal 1000 karakter.").optional().nullable(),
  rujuk: z.enum(EDUKASI_RUJUK_AKS_OPTIONS).optional().nullable(),
  keterangan_rujuk: z.string().max(1000, "Keterangan rujuk maksimal 1000 karakter.").optional().nullable(),
});

export type Section3AksInput = z.infer<typeof section3AksSchema>;

// ─── Full Form AKS Schema ─────────────────────────────────────────────────────

export const formAksFullSchema = identitasAksPayloadSchema
  .merge(section1AksSchema)
  .merge(section2AksSchema)
  .merge(section3AksSchema);

export type FormAksFullInput = z.infer<typeof formAksFullSchema>;

