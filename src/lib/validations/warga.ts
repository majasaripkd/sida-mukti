/**
 * Zod Schemas — master_warga
 *
 * Implementasi validasi frontend & backend per 02.md §1 dan §16.6.
 *
 * Ketentuan:
 *   - NIK: tepat 16 digit angka. Jika prefix "99" → NIK Sementara;
 *     bypass pemeriksaan kode wilayah Dukcapil (§1.2).
 *   - no_kk: tepat 16 digit angka (§1.8).
 *   - tanggal_lahir: DATE, tidak boleh setelah hari ini pada timezone
 *     Asia/Jakarta (§1.5).
 *   - rt_rw: format DD/RW, RT = 2 digit 01–99, RW = 2 digit 01–99 (validasi keaktifan RW/RT di server).
 *   - status_medis: hanya untuk Perempuan usia < 60 tahun (§1.17);
 *     validasi superRefine wajib pada backend.
 *   - status_keaktifan_warga: transition rules (§1.18, §1.19).
 *   - tanggal_meninggal: TIMESTAMP, tidak sebelum tanggal_lahir,
 *     tidak setelah waktu resmi aplikasi saat perubahan (§1.19).
 */

import { z } from "zod";
import { getAmbangUsia, type AturanStatusUsiaItem } from "@/lib/status-usia-config";
import {
  MAX_HAMIL_LOOKBACK_DAYS,
  MAX_PERSALINAN_LOOKBACK_DAYS,
  MIN_STATUS_MEDIS_DATE_YMD,
  dbDateToYmd,
  diffCalendarDays,
  getTodayJakartaYmd,
  isValidYmdString,
} from "@/lib/status-medis-periode";
import { TIMEZONE_CANONICAL } from "@/lib/usia";

// ─── Helper: tanggal hari ini pada timezone Asia/Jakarta ─────────────────────

/**
 * Mengembalikan string tanggal "YYYY-MM-DD" hari ini pada Asia/Jakarta.
 * Digunakan untuk validasi tanggal_lahir agar tidak melebihi hari ini (§1.5).
 */
function todayJakartaString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE_CANONICAL,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

// ─── Enum values ─────────────────────────────────────────────────────────────

export const JENIS_KELAMIN_VALUES = ["Laki-laki", "Perempuan"] as const;
export const JENIS_KELAMIN_IMPORT_VALUES = ["Laki-Laki", "Perempuan"] as const;
export type JenisKelaminImport = (typeof JENIS_KELAMIN_IMPORT_VALUES)[number];
export const STATUS_KELUARGA_VALUES = [
  "Kepala Keluarga",
  "Istri",
  "Anak",
  "Lainnya",
] as const;
export const STATUS_PERNIKAHAN_VALUES = [
  "Belum Kawin",
  "Kawin",
  "Cerai Hidup",
  "Cerai Mati",
] as const;
export const STATUS_MEDIS_VALUES = [
  "Ibu Hamil",
  "Ibu Nifas",
  "Ibu Menyusui",
] as const;
export const STATUS_KEAKTIFAN_VALUES = ["Aktif", "Pindah", "Meninggal"] as const;
export const DOMISILI_VALUES = ["Warga Asli", "Warga Luar"] as const;

// ─── Pesan Error Baku (§14.4) ────────────────────────────────────────────────
export const PESAN_NIK_SUDAH_TERDAFTAR = "NIK sudah terdaftar.";

// ─── Helper: validasi tanggal kalender nyata ─────────────────────────────────
export function isValidCalendarDate(dateStr: string): boolean {
  const parts = dateStr.split("-");
  if (parts.length !== 3) return false;
  const yearStr = parts[0];
  const monthStr = parts[1];
  const dayStr = parts[2];
  if (!yearStr || !monthStr || !dayStr) return false;
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const day = parseInt(dayStr, 10);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return false;
  if (month < 1 || month > 12 || day < 1) return false;
  const daysInTargetMonth = new Date(year, month, 0).getDate();
  return day <= daysInTargetMonth;
}

// ─── Primitive field schemas ──────────────────────────────────────────────────

/**
 * NIK Sementara: prefix "99", total 16 digit.
 * Kode wilayah Dukcapil TIDAK diperiksa (§1.2).
 */
export const nikSementaraSchema = z
  .string()
  .regex(
    /^99\d{14}$/,
    "NIK Sementara harus diawali '99' dan berjumlah tepat 16 digit angka.",
  );

/**
 * NIK reguler: tepat 16 digit angka (bukan prefix "99").
 * Validasi kode wilayah Dukcapil TIDAK diterapkan di sini;
 * cukup panjang dan format numerik sesuai §1.2.
 */
export const nikRegulerSchema = z
  .string()
  .regex(/^\d{16}$/, "NIK harus berjumlah tepat 16 digit angka.");

/**
 * NIK (union): menerima NIK reguler maupun NIK Sementara.
 * Validator otomatis memilih berdasarkan prefix "99" (§1.2, §15.1).
 */
export const nikSchema = z
  .string()
  .length(16, "NIK harus berjumlah tepat 16 digit.")
  .regex(/^\d{16}$/, "NIK hanya boleh berisi angka.");

/** no_kk: tepat 16 digit angka (§1.8, §15.2). TANPA UNIQUE pada skema database. */
export const noKkSchema = z
  .string()
  .length(16, "Nomor KK harus berjumlah tepat 16 digit.")
  .regex(/^\d{16}$/, "Nomor KK hanya boleh berisi angka.");

/**
 * rt_rw: format "RT/RW".
 * RT: 2 digit numerik 01–99.
 * RW: 2 digit numerik 01–99 (keanggotaan aktif divalidasi terhadap tabel wilayah_rw/wilayah_rt di server).
 */
export const rtRwSchema = z
  .string()
  .regex(
    /^(0[1-9]|[1-9]\d)\/(0[1-9]|[1-9]\d)$/,
    "Format rt_rw tidak valid. Gunakan format DD/RW (contoh: 01/05). RT: 01–99, RW: 01–99.",
  );

/** Tanggal lahir: DATE, kalender valid, tidak setelah hari ini pada Asia/Jakarta (§1.5, §18.1, §18.3). */
export const tanggalLahirSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal lahir harus YYYY-MM-DD.")
  .refine(isValidCalendarDate, {
    message: "Tanggal lahir harus merupakan tanggal kalender yang valid.",
  })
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

// ─── Create Warga Schema ──────────────────────────────────────────────────────

/**
 * Schema untuk membuat warga baru (§1.1–§1.21).
 *
 * status_medis tidak termasuk dalam create schema karena:
 *   - NIK Sementara (bayi) tidak mungkin langsung berstatus medis.
 *   - Status medis di-update oleh kader di Meja Pendaftaran (§1.17).
 *
 * nik: jika payload tidak menyertakan nik (bayi baru lahir tanpa NIK KTP),
 *   backend akan auto-generate NIK Sementara; form bisa kirim `nik: undefined`
 *   atau backend dapat menerima flag `is_nik_sementara: true`.
 *   Schema ini memvalidasi NIK apabila disertakan.
 */
export const createWargaSchema = z.object({
  nik: nikSchema.optional(),
  nama: z
    .string()
    .min(1, "Nama tidak boleh kosong.")
    .max(100, "Nama maksimal 100 karakter."),
  jenis_kelamin: z.enum(JENIS_KELAMIN_VALUES, {
    errorMap: () => ({ message: "Jenis kelamin harus 'Laki-laki' atau 'Perempuan'." }),
  }),
  tanggal_lahir: tanggalLahirSchema,
  no_kk: noKkSchema,
  status_keluarga: z.enum(STATUS_KELUARGA_VALUES, {
    errorMap: () => ({
      message: "Status keluarga tidak valid.",
    }),
  }),
  status_pernikahan: z.enum(STATUS_PERNIKAHAN_VALUES, {
    errorMap: () => ({
      message: "Status pernikahan tidak valid.",
    }),
  }),
  nama_pasangan: z
    .string()
    .max(100, "Nama pasangan maksimal 100 karakter.")
    .nullable()
    .optional(),
  nama_ayah: z
    .string()
    .max(100, "Nama ayah maksimal 100 karakter.")
    .nullable()
    .optional(),
  nama_ibu: z
    .string()
    .max(100, "Nama ibu maksimal 100 karakter.")
    .nullable()
    .optional(),
  rt_rw: rtRwSchema,
  domisili: z.enum(DOMISILI_VALUES, {
    errorMap: () => ({ message: "Domisili wajib dipilih ('Warga Asli' atau 'Warga Luar')." }),
  }).default("Warga Asli"),
  alamat: z
    .string()
    .max(255, "Alamat maksimal 255 karakter.")
    .nullable()
    .optional(),
  no_hp: z
    .string()
    .max(15, "Nomor HP maksimal 15 karakter.")
    .nullable()
    .optional(),
  status_medis: z.enum(STATUS_MEDIS_VALUES).nullable().optional().transform(() => undefined),
  status_keaktifan_warga: z.enum(STATUS_KEAKTIFAN_VALUES).optional(),
  tanggal_meninggal: z
    .string()
    .datetime({ offset: true, message: "Format tanggal meninggal harus ISO 8601 yang valid." })
    .nullable()
    .optional(),
  is_bayi_tanpa_nik: z.boolean().optional(),
});

export type CreateWargaInput = z.input<typeof createWargaSchema>;

/**
 * Schema untuk membuat warga baru dari Meja Pendaftaran (§4.1–§4.5, _Global/02.md §1.2–§1.19).
 * Memvalidasi kepatuhan opsi "Bayi Belum Punya NIK" vs NIK manual 16 digit.
 */
export const createWargaMejaPendaftaranSchema = createWargaSchema.superRefine((data, ctx) => {
  if (!data.is_bayi_tanpa_nik && (!data.nik || data.nik.trim().length === 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "NIK wajib diisi jika bukan bayi tanpa NIK.",
      path: ["nik"],
    });
  }
});

export type CreateWargaMejaPendaftaranInput = z.input<typeof createWargaMejaPendaftaranSchema>;

// ─── Update Warga Schema ──────────────────────────────────────────────────────

/**
 * Schema untuk memperbarui data warga.
 * NIK boleh diperbarui (saat NIK resmi diterima dari Dukcapil, §1.2).
 * Backend wajib memvalidasi keunikan NIK baru sebelum penyimpanan.
 */
export const updateWargaSchema = z.object({
  nik: nikSchema.optional(),
  nama: z.string().min(1).max(100).optional(),
  jenis_kelamin: z.enum(JENIS_KELAMIN_VALUES).optional(),
  tanggal_lahir: tanggalLahirSchema.optional(),
  no_kk: noKkSchema.optional(),
  status_keluarga: z.enum(STATUS_KELUARGA_VALUES).optional(),
  status_pernikahan: z.enum(STATUS_PERNIKAHAN_VALUES).optional(),
  nama_pasangan: z.string().max(100).nullable().optional(),
  nama_ayah: z.string().max(100).nullable().optional(),
  nama_ibu: z.string().max(100).nullable().optional(),
  rt_rw: rtRwSchema.optional(),
  domisili: z.enum(DOMISILI_VALUES).optional(),
  alamat: z.string().max(255, "Alamat maksimal 255 karakter.").nullable().optional(),
  no_hp: z.string().max(15).nullable().optional(),
});

export type UpdateWargaInput = z.infer<typeof updateWargaSchema>;

// ─── Update Status Medis Schema ───────────────────────────────────────────────

/**
 * Schema untuk memperbarui status_medis — §1.17.
 *
 * Validasi superRefine (backend) wajib menolak payload apabila:
 *   - status_medis !== null, DAN
 *   - jenis_kelamin warga = 'Laki-laki' ATAU usia warga ≥ 60 tahun.
 *
 * `jenis_kelamin` dan `usia` tidak ada dalam payload; backend wajib
 * mengambilnya dari master_warga berdasarkan id warga sebelum validasi.
 *
 * Schema dasar ini memvalidasi format payload-nya saja.
 * superRefine diterapkan pada layer backend menggunakan
 * `createStatusMedisRefinement()` di bawah.
 */
const optionalStatusDateYmdSchema = z.preprocess(
  (val) => (typeof val === "string" && val.trim() === "" ? null : val),
  z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD.")
    .refine(isValidCalendarDate, {
      message: "Tanggal harus merupakan tanggal kalender yang valid.",
    })
    .nullable()
    .optional(),
);

const optionalCatatanStatusSchema = z.preprocess(
  (val) => {
    if (typeof val !== "string") return val;
    const cleaned = val.replace(/[\u0000-\u001F\u007F]/g, " ").trim();
    return cleaned === "" ? null : cleaned;
  },
  z
    .string()
    .max(255, "Catatan status maksimal 255 karakter.")
    .nullable()
    .optional(),
);

export const updateStatusMedisSchema = z.object({
  status_medis: z
    .enum(STATUS_MEDIS_VALUES)
    .nullable(),
  hpht: optionalStatusDateYmdSchema,
  tanggal_bersalin: optionalStatusDateYmdSchema,
  tanggal_mulai_efektif: optionalStatusDateYmdSchema,
  catatan_status: optionalCatatanStatusSchema,
});

export type UpdateStatusMedisInput = z.infer<typeof updateStatusMedisSchema>;

/**
 * Membuat schema dengan superRefine untuk validasi backend status_medis (§1.17)
 * termasuk validasi lintas field untuk metadata tanggal periode status medis.
 *
 * @param jenisKelaminWarga  Nilai dari master_warga.jenis_kelamin (DB label)
 * @param usiaWarga          Usia terkini warga (dari hitungUsia)
 * @param aturan             Konfigurasi aturan status usia aktif (opsional)
 * @param tanggalLahirWarga  Tanggal lahir warga untuk mencegah tanggal mulai < tanggal lahir (opsional)
 */
export function createStatusMedisRefinedSchema(
  jenisKelaminWarga: string,
  usiaWarga: number,
  aturan?: readonly AturanStatusUsiaItem[] | null,
  tanggalLahirWarga?: Date | string | null,
) {
  const ambang = getAmbangUsia(aturan);
  const todayYmd = getTodayJakartaYmd();
  const birthYmd = tanggalLahirWarga ? dbDateToYmd(tanggalLahirWarga) : null;

  return updateStatusMedisSchema.superRefine((data, ctx) => {
    if (data.status_medis != null) {
      if (jenisKelaminWarga === "Laki-laki") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Status medis Ibu Hamil/Nifas/Menyusui tidak berlaku untuk warga berjenis kelamin Laki-laki.",
          path: ["status_medis"],
        });
      }
      if (usiaWarga < ambang.statusMedisMinTahun) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Status medis tidak berlaku untuk warga berusia di bawah ${ambang.statusMedisMinTahun} tahun.`,
          path: ["status_medis"],
        });
      }
      if (usiaWarga > ambang.statusMedisMaxTahun) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Status medis tidak berlaku untuk warga berusia ${ambang.lansiaMinTahun} tahun atau lebih.`,
          path: ["status_medis"],
        });
      }
    }

    const validateStartDate = (
      field: "hpht" | "tanggal_bersalin" | "tanggal_mulai_efektif",
      value: string,
      label: string,
      maxPastDays: number,
    ) => {
      if (!isValidYmdString(value)) return;
      if (value > todayYmd) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} tidak boleh berada di masa depan (WIB).`,
          path: [field],
        });
        return;
      }
      if (value < MIN_STATUS_MEDIS_DATE_YMD) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} tidak valid (minimal tahun 2000).`,
          path: [field],
        });
        return;
      }
      if (birthYmd && value < birthYmd) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} tidak boleh lebih awal daripada tanggal lahir warga.`,
          path: [field],
        });
        return;
      }
      if (diffCalendarDays(value, todayYmd) > maxPastDays) {
        const maxYearsLabel = maxPastDays === MAX_HAMIL_LOOKBACK_DAYS ? "2 tahun" : "5 tahun";
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${label} terlalu lampau (maksimal ${maxYearsLabel} sebelum hari ini).`,
          path: [field],
        });
      }
    };

    if (data.hpht != null) {
      if (data.status_medis !== "Ibu Hamil") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "HPHT hanya berlaku untuk status Ibu Hamil.",
          path: ["hpht"],
        });
      } else {
        validateStartDate("hpht", data.hpht, "HPHT", MAX_HAMIL_LOOKBACK_DAYS);
      }
    }

    if (data.tanggal_bersalin != null) {
      if (
        data.status_medis !== "Ibu Nifas" &&
        data.status_medis !== "Ibu Menyusui"
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Tanggal bersalin hanya berlaku untuk status Ibu Nifas atau Ibu Menyusui.",
          path: ["tanggal_bersalin"],
        });
      } else {
        validateStartDate(
          "tanggal_bersalin",
          data.tanggal_bersalin,
          "Tanggal bersalin",
          MAX_PERSALINAN_LOOKBACK_DAYS,
        );
      }
    }

    if (data.tanggal_mulai_efektif != null) {
      if (data.status_medis === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Tanggal mulai tidak berlaku untuk status None (Status Usia).",
          path: ["tanggal_mulai_efektif"],
        });
      } else {
        const maxDays =
          data.status_medis === "Ibu Hamil"
            ? MAX_HAMIL_LOOKBACK_DAYS
            : MAX_PERSALINAN_LOOKBACK_DAYS;
        validateStartDate(
          "tanggal_mulai_efektif",
          data.tanggal_mulai_efektif,
          "Tanggal mulai status",
          maxDays,
        );
      }
    }
  });
}

// ─── Update Status Keaktifan Schema ──────────────────────────────────────────

/**
 * Schema untuk memperbarui status_keaktifan_warga — §1.18, §1.19.
 *
 * Ketentuan transition:
 *   - → Meninggal: wajib menyertakan tanggal_meninggal (TIMESTAMP string ISO).
 *     tanggal_meninggal tidak boleh sebelum tanggal_lahir warga (§1.19).
 *     tanggal_meninggal tidak boleh setelah waktu saat ini (§1.19).
 *   - → Aktif (dari Pindah): tidak perlu tanggal_meninggal.
 *   - Transition AKTIF → MENINGGAL: hanya dari status sebelumnya apapun.
 *   - Transition ke PINDAH: diizinkan.
 *   - Perubahan MENINGGAL → AKTIF/PINDAH: hanya kembali ke AKTIF via
 *     backend business logic (reset tanggal_meninggal dan status_medis).
 *
 * Catatan: backend wajib menerapkan constraint transition lebih ketat
 * sesuai §1.18. Schema ini hanya memvalidasi format payload.
 */
export const updateStatusKeaktifanSchema = z
  .object({
    status_keaktifan_warga: z.enum(STATUS_KEAKTIFAN_VALUES, {
      errorMap: () => ({
        message:
          "Status keaktifan harus salah satu dari: Aktif, Pindah, Meninggal.",
      }),
    }),
    tanggal_meninggal: z.string().datetime({ offset: true }).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status_keaktifan_warga === "Meninggal") {
      if (!data.tanggal_meninggal) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Tanggal meninggal wajib diisi saat mengubah status menjadi Meninggal.",
          path: ["tanggal_meninggal"],
        });
        return;
      }

      const tsMeninggal = new Date(data.tanggal_meninggal);
      const now = new Date();

      if (tsMeninggal > now) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Tanggal meninggal tidak boleh berada setelah waktu resmi aplikasi saat ini.",
          path: ["tanggal_meninggal"],
        });
      }
    }
  });

export type UpdateStatusKeaktifanInput = z.infer<
  typeof updateStatusKeaktifanSchema
>;

/**
 * Membuat schema dengan superRefine tambahan untuk validasi
 * tanggal_meninggal ≥ tanggal_lahir warga (§1.19).
 *
 * @param tanggalLahirWarga  Nilai dari master_warga.tanggal_lahir
 */
export function createStatusKeaktifanRefinedSchema(tanggalLahirWarga: Date) {
  return updateStatusKeaktifanSchema.superRefine((data, ctx) => {
    if (data.status_keaktifan_warga === "Meninggal" && data.tanggal_meninggal) {
      const tsMeninggal = new Date(data.tanggal_meninggal);
      if (tsMeninggal < tanggalLahirWarga) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Tanggal meninggal tidak boleh lebih awal daripada tanggal lahir warga.",
          path: ["tanggal_meninggal"],
        });
      }
    }
  });
}

// ─── Import Warga Schemas & Types (§12–§22, §24.2) ────────────────────────────

/**
 * Batas file dan kuota import data warga (§12.1):
 * - Format: .xlsx
 * - Maksimal jumlah data: 1.000 data
 * - Maksimal ukuran file: 5 MB (5 * 1024 * 1024 bytes)
 */
export const MAX_IMPORT_DATA_ROWS = 1000;
export const MAX_IMPORT_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Header kanonikal 14 kolom template import warga (§11.3):
 * nama, nik, jenis_kelamin, rt_rw, no_kk, tanggal_lahir, status_keluarga,
 * sasaran_individu (informatif/diabaikan), status_keaktifan_warga, status_pernikahan,
 * no_hp, nama_ayah, nama_ibu, nama_pasangan
 */
export const IMPORT_WARGA_EXPECTED_HEADERS = [
  "nama",
  "nik",
  "jenis_kelamin",
  "rt_rw",
  "domisili",
  "no_kk",
  "tanggal_lahir",
  "status_keluarga",
  "sasaran_individu",
  "status_keaktifan_warga",
  "status_pernikahan",
  "no_hp",
  "nama_ayah",
  "nama_ibu",
  "nama_pasangan",
  "alamat",
] as const;

/**
 * Skema validasi baris import warga (§13–§21).
 *
 * 9 Kolom Wajib (§17):
 * 1. nama
 * 2. nik
 * 3. jenis_kelamin
 * 4. rt_rw
 * 5. no_kk
 * 6. tanggal_lahir
 * 7. status_keluarga
 * 8. status_keaktifan_warga
 * 9. status_pernikahan
 *
 * Kolom Nullable/Opsional pada import awal (§21):
 * - no_hp
 * - nama_ayah
 * - nama_ibu
 * - nama_pasangan
 * - alamat
 *
 * Kolom Derived / Khusus:
 * - sasaran_individu: diabaikan dari input, dihitung ulang (§20.2)
 * - status_medis: tidak tersedia pada import awal, disimpan NULL (§22.1)
 */
export const importWargaRowSchema = z.object({
  nama: z
    .string({ required_error: "Kolom nama tidak boleh kosong." })
    .trim()
    .min(1, "Kolom nama tidak boleh kosong.")
    .max(100, "Nama maksimal 100 karakter."),
  nik: z
    .string({ required_error: "Kolom NIK tidak boleh kosong." })
    .trim()
    .length(16, "NIK harus berjumlah tepat 16 digit.")
    .regex(/^\d{16}$/, "NIK hanya boleh berisi angka."),
  jenis_kelamin: z.enum(JENIS_KELAMIN_IMPORT_VALUES, {
    errorMap: () => ({
      message: "Jenis kelamin harus 'Laki-Laki' atau 'Perempuan'.",
    }),
  }),
  rt_rw: rtRwSchema,
  domisili: z.enum(DOMISILI_VALUES, {
    errorMap: () => ({
      message: "Domisili harus 'Warga Asli' atau 'Warga Luar'.",
    }),
  }).optional().default("Warga Asli"),
  no_kk: z
    .string({ required_error: "Kolom no_kk tidak boleh kosong." })
    .trim()
    .length(16, "Nomor KK harus berjumlah tepat 16 digit.")
    .regex(/^\d{16}$/, "Nomor KK hanya boleh berisi angka."),
  tanggal_lahir: tanggalLahirSchema,
  status_keluarga: z.enum(STATUS_KELUARGA_VALUES, {
    errorMap: () => ({
      message: "Status keluarga tidak valid.",
    }),
  }),
  status_keaktifan_warga: z.enum(STATUS_KEAKTIFAN_VALUES, {
    errorMap: () => ({
      message:
        "Status keaktifan harus salah satu dari: Aktif, Pindah, Meninggal.",
    }),
  }),
  status_pernikahan: z.enum(STATUS_PERNIKAHAN_VALUES, {
    errorMap: () => ({
      message: "Status pernikahan tidak valid.",
    }),
  }),
  no_hp: z
    .string()
    .trim()
    .max(15, "Nomor HP maksimal 15 karakter.")
    .nullable()
    .optional(),
  nama_ayah: z
    .string()
    .trim()
    .max(100, "Nama ayah maksimal 100 karakter.")
    .nullable()
    .optional(),
  nama_ibu: z
    .string()
    .trim()
    .max(100, "Nama ibu maksimal 100 karakter.")
    .nullable()
    .optional(),
  nama_pasangan: z
    .string()
    .trim()
    .max(100, "Nama pasangan maksimal 100 karakter.")
    .nullable()
    .optional(),
  alamat: z
    .string()
    .trim()
    .max(255, "Alamat maksimal 255 karakter.")
    .nullable()
    .optional(),
  sasaran_individu: z.string().nullable().optional(),
});

export type ImportWargaRowInput = z.infer<typeof importWargaRowSchema>;

/**
 * Detail error penandaan pada baris dan sel Excel (§13.3).
 * severity: 'warning' (Kuning) untuk duplikasi; 'danger' (Merah) untuk format/kolom kosong.
 */
export interface ImportWargaErrorDetail {
  rowNumber: number; // Baris Excel (1-indexed, data dimulai dari baris 2)
  field: string;
  value?: string | number | null;
  message: string;
  severity: "warning" | "danger";
}

/**
 * Baris representasi preview data yang diimport (§12.2).
 */
export interface ImportWargaPreviewRow {
  rowNumber: number;
  nama: string;
  nik: string;
  jenis_kelamin: string;
  rt_rw: string;
  domisili?: string;
  no_kk: string;
  tanggal_lahir: string;
  status_keluarga: string;
  sasaran_individu: string; // Dihitung otomatis oleh backend (§20.2, §20.3)
  status_keaktifan_warga: string;
  status_pernikahan: string;
  no_hp: string | null;
  nama_ayah: string | null;
  nama_ibu: string | null;
  nama_pasangan: string | null;
  alamat?: string | null;
  usia?: number;
  usia_bulan?: number;
  errors: ImportWargaErrorDetail[];
  isValid: boolean;
}

/**
 * Hasil agregasi validasi file import secara all-or-nothing (§13.1–§13.4).
 */
export interface ImportWargaValidationResult {
  isValid: boolean;
  totalRows: number;
  validCount: number;
  errorCount: number;
  rows: ImportWargaPreviewRow[];
  errors: ImportWargaErrorDetail[];
  fileStats: {
    filename: string;
    sizeBytes: number;
    rowCount: number;
  };
}

