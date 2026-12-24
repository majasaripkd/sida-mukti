/**
 * Zod Schemas — Payload Submission Form Skrining
 *
 * Implementasi per 04.md:
 *   §7.1  — Validasi payload Bayi/Balita/Apras: usia_bulan required, usia optional/nullable.
 *   §7.2  — Validasi payload Anak/Remaja/Dewasa/Lansia/Status Medis: usia required.
 *            Nilai usia frontend hanya untuk validasi ketersediaan field dan representasi
 *            form; backend DILARANG KERAS mempercayai nilai ini sebagai penentu logika
 *            penyimpanan (§7.2 security override).
 *   §13   — Split payload: setiap Jenis Form Skrining disimpan sebagai baris terpisah.
 *            kategori_form_skrining merepresentasikan Jenis Form Skrining (§13.4),
 *            bukan K2/K3.
 *   §14.6 — Conditional validation: bypass validasi Form Kesehatan Jiwa apabila
 *            usia frontend < 18 atau sudah terisi pada tahun berjalan.
 *            Bypass tidak memblokir proses Simpan form utama K2/K3.
 *
 * §6.1 — Terminologi: Jenis Form Skrining TIDAK BOLEH digunakan sebagai sinonim
 *         Kategori Pelayanan Skrining K2/K3, Status Usia, maupun Status Medis.
 */

import { z } from "zod";
import { JENIS_FORM_SKRINING_VALUES } from "@/lib/skrining";

// ─── §7.1 — Identifier usia untuk Bayi, Balita, Apras ─────────────────────────

/**
 * §7.1 — Validasi ketersediaan `usia_bulan` dari payload frontend.
 *
 * Digunakan untuk Sasaran Individu: Bayi, Balita, Apras.
 *   - usia_bulan : WAJIB (required), integer ≥ 0.
 *   - usia       : OPSIONAL, boleh NULL — agar tidak memicu error saat form disubmit.
 *
 * Nilai ini bukan sumber kebenaran backend; nilai final mengikuti kalkulasi
 * backend berdasarkan tanggal_lahir dan Canonical Calendar Rule.
 */
export const identitasUsiaBayiBalitaAprasSchema = z.object({
  usia_bulan: z
    .number({
      required_error: "usia_bulan wajib tersedia untuk Sasaran Bayi/Balita/Apras.",
      invalid_type_error: "usia_bulan harus berupa angka.",
    })
    .int({ message: "usia_bulan harus berupa bilangan bulat." })
    .nonnegative({ message: "usia_bulan tidak boleh negatif." }),
  usia: z
    .number()
    .int({ message: "usia harus berupa bilangan bulat." })
    .nonnegative()
    .optional()
    .nullable(),
});

export type IdentitasUsiaBayiBalitaAprasInput = z.infer<
  typeof identitasUsiaBayiBalitaAprasSchema
>;

// ─── §7.2 — Identifier usia untuk Anak, Remaja, Dewasa, Lansia, Status Medis ──

/**
 * §7.2 — Validasi ketersediaan `usia` dari payload frontend.
 *
 * Digunakan untuk Sasaran Individu: Anak, Remaja, Dewasa, Lansia,
 * Ibu Hamil, Ibu Nifas, Ibu Menyusui.
 *   - usia : WAJIB (required), integer ≥ 0.
 *
 * SECURITY OVERRIDE (§7.2): Nilai ini HANYA digunakan untuk validasi
 * ketersediaan field dan representasi form pada sisi frontend.
 * Backend DILARANG KERAS mempercayai nilai ini sebagai dasar final penentuan:
 *   - eligibility
 *   - otorisasi
 *   - mapping
 *   - persistence
 * Backend wajib mengalkulasi ulang usia secara mandiri berdasarkan
 * tanggal_lahir warga dari database pada saat proses submit (§7.2).
 * Hasil kalkulasi backend TIDAK di-INSERT atau UPDATE ke master_warga (§7.2).
 */
export const identitasUsiaSchema = z.object({
  usia: z
    .number({
      required_error: "usia wajib tersedia untuk Sasaran Individu ini.",
      invalid_type_error: "usia harus berupa angka.",
    })
    .int({ message: "usia harus berupa bilangan bulat." })
    .nonnegative({ message: "usia tidak boleh negatif." }),
});

export type IdentitasUsiaInput = z.infer<typeof identitasUsiaSchema>;

// ─── §13 — Schema baris tunggal hasil skrining ────────────────────────────────

/**
 * §13, §13.2, §13.4 — Schema untuk satu baris hasil skrining.
 *
 * Setiap baris merepresentasikan satu Jenis Form Skrining yang dikerjakan.
 * Pada split payload, seluruh baris hasil split mempertahankan
 * riwayat_pendaftaran_id dan tanggal_kunjungan yang identik (§13.2).
 *
 * §13.4 — kategori_form_skrining merepresentasikan Jenis Form Skrining,
 * BUKAN Kategori Pelayanan Skrining K2/K3. Nilai tidak boleh diisi 'K2' atau 'K3'.
 *
 * §13.2 — sesi_kehamilan_id wajib diisi untuk sasaran dengan Status Medis
 * (Ibu Hamil, Ibu Nifas, Ibu Menyusui), merujuk pada sesi kehamilan aktif
 * (is_active = TRUE) pada siklus_reproduksi. Untuk baris Form Kesehatan Jiwa
 * sebagai shared component K2 pada sasaran Status Medis, sesi_kehamilan_id
 * tetap wajib diisi (§13 baris 891, 895 doc sumber).
 */
export const barisHasilSkriningSchema = z.object({
  riwayat_pendaftaran_id: z
    .number({
      required_error: "riwayat_pendaftaran_id wajib diisi.",
      invalid_type_error: "riwayat_pendaftaran_id harus berupa angka.",
    })
    .int()
    .positive({ message: "riwayat_pendaftaran_id tidak valid." }),

  warga_id: z
    .number({
      required_error: "warga_id wajib diisi.",
      invalid_type_error: "warga_id harus berupa angka.",
    })
    .int()
    .positive({ message: "warga_id tidak valid." }),

  tanggal_kunjungan: z
    .string()
    .regex(
      /^\d{4}-\d{2}-\d{2}$/,
      "Format tanggal_kunjungan harus YYYY-MM-DD.",
    ),

  /**
   * §13.4 — Representasi Jenis Form Skrining canonical.
   * §6.1  — Terminologi: nilai harus salah satu dari Jenis Form Skrining yang
   *          ditetapkan; TIDAK BOLEH berisi 'K2' atau 'K3'.
   */
  kategori_form_skrining: z.enum(JENIS_FORM_SKRINING_VALUES, {
    errorMap: () => ({
      message:
        "kategori_form_skrining harus merupakan Jenis Form Skrining yang valid (bukan K2/K3).",
    }),
  }),

  payload_jawaban: z.record(z.string(), z.unknown()),

  kesimpulan_rujukan: z.boolean({
    required_error: "kesimpulan_rujukan wajib diisi.",
    invalid_type_error: "kesimpulan_rujukan harus berupa boolean.",
  }),

  indikator_tbc_positif: z.boolean().default(false),

  /**
   * §13.2 — Untuk sasaran berbasis Status Medis, wajib diisi dengan UUID
   * sesi kehamilan aktif. Untuk sasaran berbasis Status Usia, null/undefined.
   */
  sesi_kehamilan_id: z.string().uuid().optional().nullable(),
});

export type BarisHasilSkriningInput = z.infer<typeof barisHasilSkriningSchema>;

// ─── §14.6 — Sub-payload Form Kesehatan Jiwa (opsional/conditional) ───────────

/**
 * §14.6 — Sub-payload untuk Form Kesehatan Jiwa.
 *
 * Digunakan dalam konteks:
 *   1. K3 — Form Dewasa/Lansia + Form Kesehatan Jiwa sebagai form tahunan.
 *   2. K2 — Form Status Medis (Ibu Hamil/Nifas/Menyusui) usia ≥ 18 tahun
 *            sebagai shared component.
 *
 * Sub-payload ini bersifat opsional karena (§14.6):
 *   - bypass apabila usia < 18 tahun; atau
 *   - bypass apabila Form Kesehatan Jiwa sudah terisi pada tahun berjalan.
 * Bypass tidak memblokir proses Simpan form utama K2 atau K3.
 *
 * §13.2 — sesi_kehamilan_id: diisi apabila Form KJ digunakan sebagai shared
 * component K2 untuk sasaran dengan Status Medis.
 */
export const subPayloadKesehatanJiwaSchema = z.object({
  payload_jawaban: z.record(z.string(), z.unknown()),

  kesimpulan_rujukan: z.boolean({
    required_error: "kesimpulan_rujukan Form Kesehatan Jiwa wajib diisi.",
    invalid_type_error: "kesimpulan_rujukan harus berupa boolean.",
  }),

  indikator_tbc_positif: z.boolean().default(false),

  sesi_kehamilan_id: z.string().uuid().optional().nullable(),
});

export type SubPayloadKesehatanJiwaInput = z.infer<
  typeof subPayloadKesehatanJiwaSchema
>;

// ─── §13 — Sub-payload Form SKILAS & AKS (form tahunan, usia ≥ 60) ────────────

/**
 * §13 — Sub-payload untuk Form SKILAS (form tahunan K3, usia ≥ 60).
 * §14.5 — Form SKILAS hanya dapat diproses 1 kali dalam satu tahun berjalan.
 */
export const subPayloadSkilasSchema = z.object({
  payload_jawaban: z.record(z.string(), z.unknown()),
  kesimpulan_rujukan: z.boolean({
    required_error: "kesimpulan_rujukan Form SKILAS wajib diisi.",
    invalid_type_error: "kesimpulan_rujukan harus berupa boolean.",
  }),
  indikator_tbc_positif: z.boolean().default(false),
});

export type SubPayloadSkilasInput = z.infer<typeof subPayloadSkilasSchema>;

/**
 * §13 — Sub-payload untuk Form AKS (form tahunan K3, usia ≥ 60).
 */
export const subPayloadAksSchema = z.object({
  payload_jawaban: z.record(z.string(), z.unknown()),
  kesimpulan_rujukan: z.boolean({
    required_error: "kesimpulan_rujukan Form AKS wajib diisi.",
    invalid_type_error: "kesimpulan_rujukan harus berupa boolean.",
  }),
  indikator_tbc_positif: z.boolean().default(false),
});

export type SubPayloadAksInput = z.infer<typeof subPayloadAksSchema>;

// ─── §13 + §14.6 — Split Payload K2 ──────────────────────────────────────────

/**
 * §13 — Split Payload untuk Kategori Pelayanan K2.
 * §14.6 — Conditional validation Form Kesehatan Jiwa sebagai shared component.
 *
 * Struktur:
 *   - payload_utama        : Form K2 utama (Bayi/Balita/Apras | Anak/Remaja |
 *                            Ibu Hamil | Ibu Nifas/Menyusui).
 *   - payload_kesehatan_jiwa: Opsional. Ada ketika Form KJ diisi sebagai
 *                            shared component (sasaran Status Medis usia ≥ 18).
 *
 * §14.6 Conditional bypass:
 *   - Apabila sudah_terisi_kj_tahun_ini = true, validasi payload_kesehatan_jiwa
 *     di-bypass. Form utama K2 tetap dapat disimpan.
 *   - Apabila usia_frontend < 18 (batas default; backend selalu memvalidasi
 *     ulang terhadap aturan Status Usia aktif), validasi payload_kesehatan_jiwa di-bypass.
 *   - Bypass tidak memblokir proses Simpan form utama K2 (§14.6).
 *   - Bypass tidak menghapus, mengubah, atau menggantikan hasil Form KJ
 *     yang telah tersimpan pada hasil_skrining (§14.6).
 *
 * §7.2 — usia_frontend: hanya untuk keperluan §14.6 bypass check di sisi frontend.
 *         Backend DILARANG mempercayai nilai ini untuk logika penyimpanan.
 *
 * §13.2 — sudah_terisi_kj_tahun_ini: flag dari backend, bukan input user.
 */
export const splitPayloadK2Schema = z
  .object({
    /**
     * §13 — Form K2 utama; wajib ada.
     * §7.1/§7.2 — Validasi age fields dilakukan terpisah sebelum payload ini dirakit.
     */
    payload_utama: barisHasilSkriningSchema,

    /**
     * §14.6 — Flag backend: apakah Form KJ sudah terisi tahun berjalan.
     * Jika true, validasi payload_kesehatan_jiwa wajib di-bypass.
     */
    sudah_terisi_kj_tahun_ini: z.boolean().optional().default(false),

    /**
     * §7.2 — Usia frontend hanya untuk §14.6 bypass check sisi frontend.
     * Backend DILARANG mempercayai nilai ini untuk logika penyimpanan.
     */
    usia_frontend: z.number().int().nonnegative().optional(),

    /**
     * §13 — Sub-payload Form KJ (shared component K2). Null/undefined = tidak diisi.
     */
    payload_kesehatan_jiwa: subPayloadKesehatanJiwaSchema
      .optional()
      .nullable(),
  })
  .superRefine((data) => {
    // §14.6 — Tentukan apakah validasi Form KJ di-bypass (default canonical < 18;
    // backend selalu memvalidasi ulang terhadap aturan Status Usia aktif).
    const bypassKj =
      data.sudah_terisi_kj_tahun_ini === true ||
      (data.usia_frontend !== undefined && data.usia_frontend < 18);

    if (bypassKj) {
      // Bypass: validasi payload_kesehatan_jiwa tidak dijalankan.
      // Proses Simpan form utama K2 tidak diblokir.
      return;
    }

    // Jika tidak bypass dan payload_kesehatan_jiwa disertakan, validasi struktur
    // sub-payload sudah dilakukan oleh subPayloadKesehatanJiwaSchema di atas.
    // Tidak ada constraint tambahan yang perlu di-enforce di sini.
  });

export type SplitPayloadK2Input = z.input<typeof splitPayloadK2Schema>;
export type SplitPayloadK2Output = z.output<typeof splitPayloadK2Schema>;

// ─── §13 + §14.6 — Split Payload K3 ──────────────────────────────────────────

/**
 * §13 — Split Payload untuk Kategori Pelayanan K3.
 * §14.6 — Conditional validation Form Kesehatan Jiwa + form tahunan lainnya.
 *
 * Struktur:
 *   - payload_utama         : Form Dewasa/Lansia (form utama K3, bulanan).
 *   - payload_kesehatan_jiwa: Opsional. Form KJ tahunan.
 *   - payload_skilas        : Opsional. Form SKILAS tahunan (usia ≥ batas bawah Lansia aktif, default 60).
 *   - payload_aks           : Opsional. Form AKS tahunan (usia ≥ batas bawah Lansia aktif, default 60).
 *
 * §14.6 Conditional bypass (sama dengan K2):
 *   - Apabila sudah_terisi_kj_tahun_ini = true atau usia_frontend < batas bawah Dewasa aktif (default 18),
 *     validasi payload_kesehatan_jiwa di-bypass.
 *   - Bypass tidak memblokir Simpan form utama K3.
 *
 * §7.2 — usia_frontend hanya untuk bypass check; backend mengalkulasi ulang.
 */
export const splitPayloadK3Schema = z
  .object({
    /**
     * §13 — Form K3 utama (Form Dewasa/Lansia); wajib ada.
     */
    payload_utama: barisHasilSkriningSchema,

    /**
     * §14.6 — Flag backend bypass Form KJ.
     */
    sudah_terisi_kj_tahun_ini: z.boolean().optional().default(false),

    /**
     * §14.5 — Flag backend apakah Form SKILAS sudah terisi tahun berjalan.
     */
    sudah_terisi_skilas_tahun_ini: z.boolean().optional().default(false),

    /**
     * Flag backend apakah Form AKS sudah terisi tahun berjalan.
     */
    sudah_terisi_aks_tahun_ini: z.boolean().optional().default(false),

    /**
     * §7.2 — Usia frontend hanya untuk §14.6 bypass check.
     * Backend DILARANG mempercayai nilai ini untuk logika penyimpanan.
     */
    usia_frontend: z.number().int().nonnegative().optional(),

    /**
     * §13 — Sub-payload Form Kesehatan Jiwa (form tahunan K3).
     */
    payload_kesehatan_jiwa: subPayloadKesehatanJiwaSchema
      .optional()
      .nullable(),

    /**
     * §13 — Sub-payload Form SKILAS (form tahunan, usia ≥ 60). §14.5.
     */
    payload_skilas: subPayloadSkilasSchema.optional().nullable(),

    /**
     * §13 — Sub-payload Form AKS (form tahunan, usia ≥ 60).
     */
    payload_aks: subPayloadAksSchema.optional().nullable(),
  })
  .superRefine((data) => {
    // §14.6 — Bypass validasi Form KJ (default canonical < 18; backend selalu
    // memvalidasi ulang terhadap aturan Status Usia aktif).
    const bypassKj =
      data.sudah_terisi_kj_tahun_ini === true ||
      (data.usia_frontend !== undefined && data.usia_frontend < 18);

    if (bypassKj) {
      // Bypass: tidak memblokir Simpan form utama K3.
      return;
    }
  });

export type SplitPayloadK3Input = z.input<typeof splitPayloadK3Schema>;
export type SplitPayloadK3Output = z.output<typeof splitPayloadK3Schema>;
