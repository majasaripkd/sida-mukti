/**
 * Business Logic & Excel Builder — Submenu Bidan "Hasil Skrining"
 * server-only: import ini tidak boleh digunakan pada client components.
 *
 * Prinsip Utama:
 *   - 1 baris = 1 catatan pada tabel `hasil_skrining` (berdasarkan `kategori_form_skrining`).
 *   - Read-only operational view (tidak mengubah skema DB maupun alur K2/K3).
 *   - Memakai metadata murni dari `src/lib/screening-form-definitions.ts` sebagai Single Source of Truth.
 *   - Ekspor Excel (.xlsx) menggunakan `exceljs` dengan struktur Multi-Sheet (Opsi B):
 *       * 5 form rutin/bulanan -> 1 sheet per bulan
 *       * 3 form tahunan (Form AKS, Form SKILAS, Form Kesehatan Jiwa) -> 1 sheet per tahun (default: semua tahun tersedia)
 *       * Header kolom pertanyaan panjang wajib teks pertanyaan penuh (wrapText + dynamic row height)
 */

import "server-only";

import ExcelJS from "exceljs";
import prisma from "@/lib/prisma";
import { domisili as PrismaDomisili, Prisma } from "@prisma/client";
import {
  HASIL_SKRINING_FORMS,
  extractScreeningFieldValue,
  formatScreeningFieldValue,
  getScreeningFormColumns,
  getScreeningFormMeta,
  isAnnualScreeningForm,
  isValidScreeningFormName,
  type ScreeningTableColumnDef,
} from "@/lib/screening-form-definitions";
import { hitungDerivedWarga } from "@/lib/usia";
import { formatJenisKelamin } from "@/lib/utils";
import type { JenisFormSkrining } from "@/lib/skrining";

// ─── Konstanta ────────────────────────────────────────────────────────────────

export const NAMA_BULAN_ID: Record<number, string> = {
  1: "Januari",
  2: "Februari",
  3: "Maret",
  4: "April",
  5: "Mei",
  6: "Juni",
  7: "Juli",
  8: "Agustus",
  9: "September",
  10: "Oktober",
  11: "November",
  12: "Desember",
};

export const DEFAULT_HASIL_SKRINING_FORM: JenisFormSkrining = "Form Dewasa/Lansia";
export const DEFAULT_HASIL_SKRINING_LIMIT = 25;
export const MAX_HASIL_SKRINING_LIMIT = 100;

// ─── Types ────────────────────────────────────────────────────────────────────

export type HasilSkriningStatusFilter = "ALL" | "RUJUK" | "TBC" | "NORMAL";
export type HasilSkriningSortOption = "terbaru" | "terlama" | "az" | "za";

export interface HasilSkriningQueryParams {
  kategoriForm?: string;
  /** Tahun kalender 4 digit, atau "ALL" untuk semua tahun. */
  tahun?: number | "ALL";
  /** Bulan 1–12, atau "ALL" untuk semua bulan. */
  bulan?: number | "ALL";
  /** Kode RW ("01"–"05"), kosong atau "SEMUA" untuk semua RW. */
  rw?: string;
  /** "Warga Asli" | "Warga Luar" | "Semua Domisili" | "SEMUA" */
  domisili?: string;
  /** Filter tindak lanjut hasil skrining. */
  status?: HasilSkriningStatusFilter;
  /** Filter sasaran saat daftar (kontekstual untuk form gabungan). */
  sasaran?: string;
  /** Partial search pada nama, NIK, atau No. KK. */
  q?: string;
  sort?: HasilSkriningSortOption;
  offset?: number;
  limit?: number;
}

export interface HasilSkriningWargaInfo {
  id: number;
  nik: string;
  nama: string;
  jenis_kelamin: string;
  tanggal_lahir: string;
  no_kk: string;
  status_keluarga: string;
  status_pernikahan: string;
  nama_pasangan: string | null;
  nama_ayah: string | null;
  nama_ibu: string | null;
  rt_rw: string;
  alamat: string | null;
  no_hp: string | null;
  domisili: string;
  status_medis: string | null;
  status_keaktifan_warga: string;
  tanggal_meninggal: string | null;
  created_at: string;
  updated_at: string | null;
  usia: number;
  usia_bulan: number;
  sasaran_individu: string;
  is_nik_sementara: boolean;
}

export interface HasilSkriningRowItem {
  hasilSkriningId: number;
  riwayatPendaftaranId: number;
  wargaId: number;
  kategoriForm: string;
  tanggalKunjungan: string;
  tahun: number;
  bulan: number;
  waktuSelesai: string | null;
  waktuDaftar: string | null;
  sasaranSaatDaftar: string | null;
  payloadJawaban: Record<string, unknown>;
  kesimpulanRujukan: boolean;
  indikatorTbcPositif: boolean;
  warga: HasilSkriningWargaInfo;
}

export interface HasilSkriningKpi {
  totalKunjungan: number;
  wargaUnik: number;
  perluRujukan: number;
  gejalaTbcPositif: number;
}

export interface ListHasilSkriningResult {
  items: HasilSkriningRowItem[];
  total: number;
  hasMore: boolean;
  offset: number;
  limit: number;
  kpi: HasilSkriningKpi;
  formCounts: Record<string, number>;
  availableYears: number[];
  kategoriForm: JenisFormSkrining;
  version: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function getCurrentWibYearMonth(): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());

  const now = new Date();
  return {
    year: parseInt(parts.find((p) => p.type === "year")?.value ?? String(now.getFullYear()), 10),
    month: parseInt(parts.find((p) => p.type === "month")?.value ?? String(now.getMonth() + 1), 10),
  };
}

function formatTimestampWib(date: Date): string {
  return (
    new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date) + " WIB"
  );
}

function formatDateDmy(iso: string): string {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return iso || "-";
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function normalizeRwFilterValue(rw?: string | null): string | null {
  if (!rw) return null;
  const trimmed = rw.trim();
  if (!trimmed) return null;
  const upper = trimmed.toUpperCase();
  if (upper === "SEMUA" || upper === "ALL" || upper === "SEMUA RW") return null;
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  return digits.padStart(2, "0");
}

function extractRwDigits(rtRw?: string | null): string | null {
  if (!rtRw) return null;
  const trimmed = rtRw.trim();
  if (!trimmed) return null;
  const part = trimmed.includes("/") ? trimmed.split("/")[1] : trimmed;
  if (!part) return null;
  const digits = part.replace(/\D/g, "");
  if (!digits) return null;
  return digits.padStart(2, "0");
}

function mapPrismaStatusMedis(val: string | null): string | null {
  if (val === "IBU_HAMIL") return "Ibu Hamil";
  if (val === "IBU_NIFAS") return "Ibu Nifas";
  if (val === "IBU_MENYUSUI") return "Ibu Menyusui";
  return val;
}

function mapPrismaDomisili(val: string | null): string {
  if (val === "WARGA_LUAR") return "Warga Luar";
  return "Warga Asli";
}

function mapPrismaStatusKeaktifan(val: string): string {
  if (val === "PINDAH") return "Pindah";
  if (val === "MENINGGAL") return "Meninggal";
  return "Aktif";
}

function mapPrismaStatusKeluarga(val: string): string {
  if (val === "KEPALA_KELUARGA") return "Kepala Keluarga";
  if (val === "ISTRI") return "Istri";
  if (val === "ANAK") return "Anak";
  return "Lainnya";
}

function mapPrismaStatusPernikahan(val: string): string {
  if (val === "BELUM_KAWIN") return "Belum Kawin";
  if (val === "KAWIN") return "Kawin";
  if (val === "CERAI_HIDUP") return "Cerai Hidup";
  if (val === "CERAI_MATI") return "Cerai Mati";
  return val;
}

function normalizeKategoriForm(raw?: string | null): JenisFormSkrining {
  if (raw && isValidScreeningFormName(raw)) {
    return raw;
  }
  return DEFAULT_HASIL_SKRINING_FORM;
}

function sanitizeSheetName(name: string): string {
  const cleaned = name.replace(/[:\\/?*[\]]/g, "-").trim();
  return cleaned.length > 31 ? cleaned.slice(0, 31) : cleaned || "Sheet";
}

function buildPrismaWhereBase(params: HasilSkriningQueryParams): {
  where: Prisma.hasil_skriningWhereInput;
  rwCode: string | null;
  bulanFilter: number | null;
} {
  const where: Prisma.hasil_skriningWhereInput = {};
  const rwCode = normalizeRwFilterValue(params.rw);
  const bulanFilter =
    typeof params.bulan === "number" && params.bulan >= 1 && params.bulan <= 12
      ? params.bulan
      : null;

  // Filter tanggal kunjungan berbasis UTC midnight DATE
  if (typeof params.tahun === "number" && Number.isInteger(params.tahun) && params.tahun >= 2000 && params.tahun <= 2100) {
    if (bulanFilter !== null) {
      where.tanggal_kunjungan = {
        gte: new Date(Date.UTC(params.tahun, bulanFilter - 1, 1)),
        lt: new Date(Date.UTC(params.tahun, bulanFilter, 1)),
      };
    } else {
      where.tanggal_kunjungan = {
        gte: new Date(Date.UTC(params.tahun, 0, 1)),
        lt: new Date(Date.UTC(params.tahun + 1, 0, 1)),
      };
    }
  }

  // Filter tindak lanjut
  const status = params.status ?? "ALL";
  if (status === "RUJUK") {
    where.kesimpulan_rujukan = true;
  } else if (status === "TBC") {
    where.indikator_tbc_positif = true;
  } else if (status === "NORMAL") {
    where.kesimpulan_rujukan = false;
    where.indikator_tbc_positif = false;
  }

  // Filter sasaran saat daftar (opsional / kontekstual)
  const sasaranTrim = params.sasaran?.trim();
  if (sasaranTrim && sasaranTrim.toUpperCase() !== "SEMUA" && sasaranTrim.toUpperCase() !== "ALL") {
    where.riwayat_pendaftaran = {
      sasaran_saat_daftar: sasaranTrim,
    };
  }

  // Filter master_warga (domisili, search q, rw)
  const wargaWhere: Prisma.master_wargaWhereInput = {};
  const domTrim = params.domisili?.trim();
  if (domTrim === "Warga Asli") {
    wargaWhere.domisili = PrismaDomisili.WARGA_ASLI;
  } else if (domTrim === "Warga Luar") {
    wargaWhere.domisili = PrismaDomisili.WARGA_LUAR;
  }

  const qTrim = params.q?.trim();
  if (qTrim) {
    wargaWhere.OR = [
      { nama: { contains: qTrim, mode: "insensitive" } },
      { nik: { contains: qTrim, mode: "insensitive" } },
      { no_kk: { contains: qTrim, mode: "insensitive" } },
    ];
  }

  if (rwCode) {
    const rwInt = String(parseInt(rwCode, 10));
    const rwConditions: Prisma.master_wargaWhereInput[] = [
      { rt_rw: { endsWith: `/${rwCode}` } },
      { rt_rw: { endsWith: `/0${rwCode}` } },
      { rt_rw: { endsWith: `/${rwInt}` } },
      { rt_rw: { contains: `RW ${rwCode}`, mode: "insensitive" } },
      { rt_rw: { contains: `RW${rwCode}`, mode: "insensitive" } },
    ];
    if (wargaWhere.AND) {
      if (Array.isArray(wargaWhere.AND)) wargaWhere.AND.push({ OR: rwConditions });
      else wargaWhere.AND = [wargaWhere.AND, { OR: rwConditions }];
    } else {
      wargaWhere.AND = [{ OR: rwConditions }];
    }
  }

  if (Object.keys(wargaWhere).length > 0) {
    where.master_warga = wargaWhere;
  }

  return { where, rwCode, bulanFilter };
}

function buildOrderBy(sort?: HasilSkriningSortOption): Prisma.hasil_skriningOrderByWithRelationInput[] {
  switch (sort) {
    case "terlama":
      return [{ tanggal_kunjungan: "asc" }, { id: "asc" }];
    case "az":
      return [{ master_warga: { nama: "asc" } }, { tanggal_kunjungan: "desc" }, { id: "desc" }];
    case "za":
      return [{ master_warga: { nama: "desc" } }, { tanggal_kunjungan: "desc" }, { id: "desc" }];
    case "terbaru":
    default:
      return [{ tanggal_kunjungan: "desc" }, { id: "desc" }];
  }
}

type RawHasilSkriningRecord = Prisma.hasil_skriningGetPayload<{
  include: {
    master_warga: true;
    riwayat_pendaftaran: {
      select: {
        waktu_selesai: true;
        waktu_daftar: true;
        sasaran_saat_daftar: true;
      };
    };
  };
}>;

function mapRecordToRowItem(r: RawHasilSkriningRecord): HasilSkriningRowItem {
  const w = r.master_warga;
  const jenisKelamin = formatJenisKelamin(w.jenis_kelamin);
  const statusMedis = mapPrismaStatusMedis(w.status_medis);
  const derived = hitungDerivedWarga(
    w.tanggal_lahir,
    w.tanggal_meninggal,
    statusMedis,
    jenisKelamin === "Perempuan" ? "Perempuan" : "Laki-laki",
  );
  const tglKunjunganIso = r.tanggal_kunjungan.toISOString().slice(0, 10);
  const tahun = parseInt(tglKunjunganIso.slice(0, 4), 10);
  const bulan = parseInt(tglKunjunganIso.slice(5, 7), 10);

  return {
    hasilSkriningId: r.id,
    riwayatPendaftaranId: r.riwayat_pendaftaran_id,
    wargaId: r.warga_id,
    kategoriForm: r.kategori_form_skrining,
    tanggalKunjungan: tglKunjunganIso,
    tahun,
    bulan,
    waktuSelesai: r.riwayat_pendaftaran?.waktu_selesai?.toISOString() ?? null,
    waktuDaftar: r.riwayat_pendaftaran?.waktu_daftar?.toISOString() ?? null,
    sasaranSaatDaftar: r.riwayat_pendaftaran?.sasaran_saat_daftar ?? null,
    payloadJawaban: (r.payload_jawaban ?? {}) as Record<string, unknown>,
    kesimpulanRujukan: r.kesimpulan_rujukan,
    indikatorTbcPositif: r.indikator_tbc_positif,
    warga: {
      id: w.id,
      nik: w.nik,
      nama: w.nama,
      jenis_kelamin: jenisKelamin,
      tanggal_lahir: w.tanggal_lahir.toISOString().slice(0, 10),
      no_kk: w.no_kk,
      status_keluarga: mapPrismaStatusKeluarga(w.status_keluarga),
      status_pernikahan: mapPrismaStatusPernikahan(w.status_pernikahan),
      nama_pasangan: w.nama_pasangan ?? null,
      nama_ayah: w.nama_ayah ?? null,
      nama_ibu: w.nama_ibu ?? null,
      rt_rw: w.rt_rw,
      alamat: w.alamat ?? null,
      no_hp: w.no_hp ?? null,
      domisili: mapPrismaDomisili(w.domisili),
      status_medis: statusMedis,
      status_keaktifan_warga: mapPrismaStatusKeaktifan(w.status_keaktifan_warga),
      tanggal_meninggal: w.tanggal_meninggal ? w.tanggal_meninggal.toISOString() : null,
      created_at: w.created_at.toISOString(),
      updated_at: w.updated_at ? w.updated_at.toISOString() : null,
      usia: derived.usia,
      usia_bulan: derived.usia_bulan,
      sasaran_individu: derived.sasaran_individu,
      is_nik_sementara: w.nik.startsWith("99"),
    },
  };
}

// ─── Query Functions ──────────────────────────────────────────────────────────

/**
 * Mengambil daftar tahun unik yang benar-benar memiliki data di `hasil_skrining`
 * untuk jenis form tertentu (diurutkan menurun / terbaru ke terlama).
 */
export async function getAvailableYearsForForm(
  kategoriForm: string,
): Promise<number[]> {
  const rows = await prisma.hasil_skrining.findMany({
    where: { kategori_form_skrining: kategoriForm },
    select: { tanggal_kunjungan: true },
    distinct: ["tanggal_kunjungan"],
    orderBy: { tanggal_kunjungan: "desc" },
  });

  const years = new Set<number>();
  for (const row of rows) {
    years.add(row.tanggal_kunjungan.getUTCFullYear());
  }
  return Array.from(years).sort((a, b) => b - a);
}

/**
 * Mengambil daftar hasil skrining lintas warga (1 baris = 1 kunjungan),
 * beserta KPI ringkasan, jumlah per 8 jenis form, dan daftar tahun tersedia.
 */
export async function listHasilSkrining(
  params: HasilSkriningQueryParams = {},
): Promise<ListHasilSkriningResult> {
  const kategoriForm = normalizeKategoriForm(params.kategoriForm);
  const offset = Math.max(0, Math.floor(params.offset ?? 0));
  const limit = Math.min(
    MAX_HASIL_SKRINING_LIMIT,
    Math.max(1, Math.floor(params.limit ?? DEFAULT_HASIL_SKRINING_LIMIT)),
  );

  // Untuk hitung formCounts across 8 form, jangan ikutkan filter `sasaran` (karena kontekstual per form)
  const { where: baseWhereForCounts, rwCode, bulanFilter } = buildPrismaWhereBase({
    ...params,
    sasaran: undefined,
  });
  const { where: baseWhereForActive } = buildPrismaWhereBase(params);
  const activeWhere: Prisma.hasil_skriningWhereInput = {
    ...baseWhereForActive,
    kategori_form_skrining: kategoriForm,
  };

  // Jika tahun === "ALL" dan bulanFilter spesifik dipilih, kita filter bulan secara presisi di JS
  const needJsFilter = (params.tahun === "ALL" && bulanFilter !== null) || rwCode !== null;

  const [rawCountsRows, allActiveMatchingIds, availableYears] = await Promise.all([
    prisma.hasil_skrining.findMany({
      where: baseWhereForCounts,
      select: {
        kategori_form_skrining: true,
        tanggal_kunjungan: true,
        master_warga: rwCode ? { select: { rt_rw: true } } : false,
      },
    }),
    prisma.hasil_skrining.findMany({
      where: activeWhere,
      select: {
        id: true,
        warga_id: true,
        tanggal_kunjungan: true,
        kesimpulan_rujukan: true,
        indikator_tbc_positif: true,
        master_warga: rwCode ? { select: { rt_rw: true } } : false,
      },
    }),
    getAvailableYearsForForm(kategoriForm),
  ]);

  const formCounts: Record<string, number> = {};
  for (const form of HASIL_SKRINING_FORMS) {
    formCounts[form.canonical] = 0;
  }

  for (const row of rawCountsRows) {
    if (params.tahun === "ALL" && bulanFilter !== null) {
      if (row.tanggal_kunjungan.getUTCMonth() + 1 !== bulanFilter) continue;
    }
    if (rwCode && row.master_warga) {
      if (extractRwDigits((row.master_warga as { rt_rw: string }).rt_rw) !== rwCode) continue;
    }
    if (formCounts[row.kategori_form_skrining] !== undefined) {
      formCounts[row.kategori_form_skrining]! += 1;
    }
  }

  const validActiveRows = needJsFilter
    ? allActiveMatchingIds.filter((r) => {
        if (params.tahun === "ALL" && bulanFilter !== null) {
          if (r.tanggal_kunjungan.getUTCMonth() + 1 !== bulanFilter) return false;
        }
        if (rwCode && r.master_warga) {
          if (extractRwDigits((r.master_warga as { rt_rw: string }).rt_rw) !== rwCode) return false;
        }
        return true;
      })
    : allActiveMatchingIds;

  const uniqueWargaSet = new Set<number>();
  let perluRujukan = 0;
  let gejalaTbcPositif = 0;
  for (const r of validActiveRows) {
    uniqueWargaSet.add(r.warga_id);
    if (r.kesimpulan_rujukan) perluRujukan += 1;
    if (r.indikator_tbc_positif) gejalaTbcPositif += 1;
  }

  const total = validActiveRows.length;
  const kpi: HasilSkriningKpi = {
    totalKunjungan: total,
    wargaUnik: uniqueWargaSet.size,
    perluRujukan,
    gejalaTbcPositif,
  };

  let records: RawHasilSkriningRecord[] = [];
  if (total > 0) {
    const allowedIds = validActiveRows.map((r) => r.id);
    records = await prisma.hasil_skrining.findMany({
      where: { id: { in: allowedIds } },
      include: {
        master_warga: true,
        riwayat_pendaftaran: {
          select: {
            waktu_selesai: true,
            waktu_daftar: true,
            sasaran_saat_daftar: true,
          },
        },
      },
      orderBy: buildOrderBy(params.sort),
      skip: offset,
      take: limit,
    });
  }

  const items = records.map(mapRecordToRowItem);
  const currentYear = getCurrentWibYearMonth().year;
  const uiYears = Array.from(new Set([...availableYears, currentYear])).sort((a, b) => b - a);

  return {
    items,
    total,
    hasMore: offset + items.length < total,
    offset,
    limit,
    kpi,
    formCounts,
    availableYears: uiYears,
    kategoriForm,
    version: Date.now(),
  };
}

/**
 * Mengambil seluruh baris kunjungan tanpa paginasi untuk keperluan Ekspor Excel (.xlsx).
 */
export async function listAllHasilSkriningForExport(
  params: Omit<HasilSkriningQueryParams, "offset" | "limit">,
): Promise<HasilSkriningRowItem[]> {
  const kategoriForm = normalizeKategoriForm(params.kategoriForm);
  const { where: baseWhere, rwCode, bulanFilter } = buildPrismaWhereBase(params);
  const where: Prisma.hasil_skriningWhereInput = {
    ...baseWhere,
    kategori_form_skrining: kategoriForm,
  };

  const records = await prisma.hasil_skrining.findMany({
    where,
    include: {
      master_warga: true,
      riwayat_pendaftaran: {
        select: {
          waktu_selesai: true,
          waktu_daftar: true,
          sasaran_saat_daftar: true,
        },
      },
    },
    orderBy: [{ tanggal_kunjungan: "asc" }, { master_warga: { nama: "asc" } }, { id: "asc" }],
  });

  const mapped = records.map(mapRecordToRowItem);
  return mapped.filter((item) => {
    if (params.tahun === "ALL" && bulanFilter !== null && item.bulan !== bulanFilter) {
      return false;
    }
    if (rwCode && extractRwDigits(item.warga.rt_rw) !== rwCode) {
      return false;
    }
    return true;
  });
}

// ─── Excel Multi-Sheet Builder (Opsi B) ───────────────────────────────────────

export interface ExportHasilSkriningParams {
  kategoriForm: string;
  tahun?: number | "ALL";
  bulan?: number | "ALL";
  rw?: string;
  domisili?: string;
  status?: HasilSkriningStatusFilter;
  sasaran?: string;
  q?: string;
}

export function generateHasilSkriningFilename(params: ExportHasilSkriningParams): string {
  const kategoriForm = normalizeKategoriForm(params.kategoriForm);
  const meta = getScreeningFormMeta(kategoriForm);
  const formSlug = meta?.fileSlug ?? kategoriForm.replace(/[^a-zA-Z0-9]+/g, "-");
  const rwCode = normalizeRwFilterValue(params.rw);
  const rwPart = rwCode ? `RW_${rwCode}` : "Semua_RW";
  const isAnnual = isAnnualScreeningForm(kategoriForm);

  let periodPart = "Semua_Tahun";
  if (isAnnual) {
    periodPart =
      typeof params.tahun === "number" ? `Tahunan_${params.tahun}` : "Semua_Tahun";
  } else {
    const hasMonth =
      typeof params.bulan === "number" && params.bulan >= 1 && params.bulan <= 12;
    if (typeof params.tahun === "number" && hasMonth) {
      periodPart = `${NAMA_BULAN_ID[params.bulan as number]}_${params.tahun}`;
    } else if (typeof params.tahun === "number") {
      periodPart = `Bulanan_Jan-Des_${params.tahun}`;
    } else if (hasMonth) {
      periodPart = `${NAMA_BULAN_ID[params.bulan as number]}_Semua_Tahun`;
    } else {
      periodPart = "Semua_Periode";
    }
  }

  return `Hasil_Skrining_${formSlug}_${rwPart}_${periodPart}.xlsx`;
}

function estimateColumnWidth(headerText: string): number {
  const length = headerText.trim().length;
  if (length <= 14) return 16;
  if (length <= 28) return 22;
  if (length <= 50) return 28;
  return 34;
}

function estimateWrappedLines(text: string, colWidth: number): number {
  const charsPerLine = Math.max(10, Math.floor(colWidth - 3));
  return text
    .split(/\r?\n/)
    .reduce((acc, line) => acc + Math.max(1, Math.ceil(line.length / charsPerLine)), 0);
}

interface ExcelIdentityColDef {
  header: string;
  width: number;
  groupTitle: string;
  isText?: boolean;
}

function populateSheetForHasilSkrining(options: {
  workbook: ExcelJS.Workbook;
  sheetName: string;
  kategoriForm: JenisFormSkrining;
  periodLabel: string;
  rwLabel: string;
  domisiliLabel: string;
  statusLabel: string;
  downloadTimestamp: string;
  hasTbcIndicator: boolean;
  paramColumns: ScreeningTableColumnDef[];
  rows: HasilSkriningRowItem[];
  emptyMessage: string;
}): void {
  const {
    workbook,
    sheetName,
    kategoriForm,
    periodLabel,
    rwLabel,
    domisiliLabel,
    statusLabel,
    downloadTimestamp,
    hasTbcIndicator,
    paramColumns,
    rows,
    emptyMessage,
  } = options;

  const meta = getScreeningFormMeta(kategoriForm);
  const ws = workbook.addWorksheet(sanitizeSheetName(sheetName), {
    views: [{ state: "frozen", xSplit: 4, ySplit: 5, showGridLines: true }],
  });

  const identityCols: ExcelIdentityColDef[] = [
    { header: "No", width: 6, groupTitle: "Identitas Warga & Kunjungan" },
    { header: "Tgl Kunjungan", width: 15, groupTitle: "Identitas Warga & Kunjungan" },
    { header: "Periode", width: 16, groupTitle: "Identitas Warga & Kunjungan" },
    { header: "Nama Warga", width: 26, groupTitle: "Identitas Warga & Kunjungan" },
    { header: "NIK", width: 20, groupTitle: "Identitas Warga & Kunjungan", isText: true },
    { header: "No. KK", width: 20, groupTitle: "Identitas Warga & Kunjungan", isText: true },
    { header: "Jenis Kelamin", width: 14, groupTitle: "Identitas Warga & Kunjungan" },
    { header: "Tgl Lahir", width: 14, groupTitle: "Identitas Warga & Kunjungan" },
    { header: "RT/RW", width: 10, groupTitle: "Identitas Warga & Kunjungan" },
    { header: "Domisili", width: 15, groupTitle: "Identitas Warga & Kunjungan" },
    { header: "Sasaran Saat Daftar", width: 18, groupTitle: "Identitas Warga & Kunjungan" },
    { header: "Rujukan", width: 14, groupTitle: "Identitas Warga & Kunjungan" },
  ];

  if (hasTbcIndicator) {
    identityCols.push({
      header: "Indikator TBC (≥ 2 Gejala)",
      width: 18,
      groupTitle: "Identitas Warga & Kunjungan",
    });
  }

  const totalCols = identityCols.length + paramColumns.length;

  // Atur lebar kolom
  identityCols.forEach((col, idx) => {
    ws.getColumn(idx + 1).width = col.width;
  });
  const paramWidths: number[] = [];
  paramColumns.forEach((col, idx) => {
    const w = estimateColumnWidth(col.label);
    paramWidths.push(w);
    ws.getColumn(identityCols.length + idx + 1).width = w;
  });

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: "thin", color: { argb: "FFD1D5DB" } },
    left: { style: "thin", color: { argb: "FFD1D5DB" } },
    bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
    right: { style: "thin", color: { argb: "FFD1D5DB" } },
  };

  // ── Baris 1: Judul Utama ──
  ws.mergeCells(1, 1, 1, totalCols);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = `DATA HASIL SKRINING — ${kategoriForm.toUpperCase()} (${meta?.kategori ?? ""})`;
  titleCell.font = { name: "Calibri", bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF15803D" } };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 30;

  // ── Baris 2: Identitas Dokumen & Filter ──
  ws.mergeCells(2, 1, 2, totalCols);
  const subCell = ws.getCell(2, 1);
  subCell.value = `Posyandu Sida Mukti • Majasari, Bukateja, Purbalingga, 53382 • Wilayah: ${rwLabel} • Domisili: ${domisiliLabel} • Tindak Lanjut: ${statusLabel} • Periode: ${periodLabel} • Diunduh: ${downloadTimestamp}`;
  subCell.font = { name: "Calibri", italic: true, size: 10, color: { argb: "FF1F2937" } };
  subCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDF4" } };
  subCell.alignment = { vertical: "middle", horizontal: "left", indent: 1, wrapText: true };
  subCell.border = thinBorder;
  ws.getRow(2).height = 22;

  // ── Baris 3: Spacer tipis ──
  ws.getRow(3).height = 8;

  // ── Baris 4: Header Tier 1 (Section Grouping) ──
  const rowTier1 = ws.getRow(4);
  rowTier1.height = 26;

  ws.mergeCells(4, 1, 4, identityCols.length);
  const idGroupCell = ws.getCell(4, 1);
  idGroupCell.value = "Identitas Warga & Konteks Kunjungan";
  idGroupCell.font = { name: "Calibri", bold: true, size: 10, color: { argb: "FF14532D" } };
  idGroupCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDCFCE7" } };
  idGroupCell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  for (let c = 1; c <= identityCols.length; c++) {
    ws.getCell(4, c).border = thinBorder;
  }

  let runStart = 0;
  while (runStart < paramColumns.length) {
    const groupTitle = paramColumns[runStart]!.sectionTitle || paramColumns[runStart]!.sectionBadge;
    let runEnd = runStart;
    while (
      runEnd + 1 < paramColumns.length &&
      (paramColumns[runEnd + 1]!.sectionTitle || paramColumns[runEnd + 1]!.sectionBadge) === groupTitle
    ) {
      runEnd += 1;
    }

    const excelStartCol = identityCols.length + runStart + 1;
    const excelEndCol = identityCols.length + runEnd + 1;
    if (excelEndCol > excelStartCol) {
      ws.mergeCells(4, excelStartCol, 4, excelEndCol);
    }
    const gCell = ws.getCell(4, excelStartCol);
    gCell.value = groupTitle;
    gCell.font = { name: "Calibri", bold: true, size: 10, color: { argb: "FF14532D" } };
    gCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFBBF7D0" } };
    gCell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    for (let c = excelStartCol; c <= excelEndCol; c++) {
      ws.getCell(4, c).border = thinBorder;
    }

    runStart = runEnd + 1;
  }

  // ── Baris 5: Header Tier 2 (TEKS PERTANYAAN PENUH, wrapText + tinggi dinamis) ──
  const rowTier2 = ws.getRow(5);
  let maxLines = 2;

  identityCols.forEach((col, idx) => {
    const cell = ws.getCell(5, idx + 1);
    cell.value = col.header;
    cell.font = { name: "Calibri", bold: true, size: 10, color: { argb: "FF111827" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = thinBorder;
    maxLines = Math.max(maxLines, estimateWrappedLines(col.header, col.width));
  });

  paramColumns.forEach((col, idx) => {
    const excelCol = identityCols.length + idx + 1;
    const cell = ws.getCell(5, excelCol);
    // WAJIB: teks pertanyaan penuh (bukan kode singkat Q1/Q2)
    cell.value = col.label;
    cell.font = { name: "Calibri", bold: true, size: 10, color: { argb: "FF111827" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFECFDF5" } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = thinBorder;
    maxLines = Math.max(maxLines, estimateWrappedLines(col.label, paramWidths[idx] ?? 24));
  });

  rowTier2.height = Math.min(140, Math.max(38, maxLines * 15 + 14));

  // ── Baris Data (6+) — 1 baris = 1 kunjungan ──
  if (rows.length === 0) {
    ws.mergeCells(6, 1, 6, totalCols);
    const emptyCell = ws.getCell(6, 1);
    emptyCell.value = emptyMessage;
    emptyCell.font = { name: "Calibri", italic: true, size: 10, color: { argb: "FF6B7280" } };
    emptyCell.alignment = { vertical: "middle", horizontal: "center" };
    emptyCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF9FAFB" } };
    for (let c = 1; c <= totalCols; c++) {
      ws.getCell(6, c).border = thinBorder;
    }
    ws.getRow(6).height = 28;
    return;
  }

  rows.forEach((item, rowIdx) => {
    const rNum = 6 + rowIdx;
    const excelRow = ws.getRow(rNum);
    const isAnnual = isAnnualScreeningForm(kategoriForm);
    const periodeText = isAnnual
      ? `Tahun ${item.tahun}`
      : `${NAMA_BULAN_ID[item.bulan] ?? item.bulan} ${item.tahun}`;

    const rowBg = item.kesimpulanRujukan
      ? "FFFFF1F2"
      : item.indikatorTbcPositif
        ? "FFFFFBEB"
        : rowIdx % 2 === 1
          ? "FFF9FAFB"
          : "FFFFFFFF";

    const idValues: Array<string | number> = [
      rowIdx + 1,
      formatDateDmy(item.tanggalKunjungan),
      periodeText,
      item.warga.nama,
      item.warga.nik,
      item.warga.no_kk,
      item.warga.jenis_kelamin,
      formatDateDmy(item.warga.tanggal_lahir),
      item.warga.rt_rw,
      item.warga.domisili,
      item.sasaranSaatDaftar ?? item.warga.sasaran_individu,
      item.kesimpulanRujukan ? "Ya (Dirujuk)" : "Tidak",
    ];
    if (hasTbcIndicator) {
      idValues.push(item.indikatorTbcPositif ? "Positif (≥ 2)" : "Negatif");
    }

    idValues.forEach((val, idx) => {
      const col = identityCols[idx]!;
      const cell = ws.getCell(rNum, idx + 1);
      cell.value = val;
      cell.font = { name: "Calibri", size: 10, color: { argb: "FF111827" } };
      cell.border = thinBorder;
      cell.alignment = {
        vertical: "middle",
        horizontal: idx === 3 ? "left" : "center",
        wrapText: true,
      };
      if (col.isText) {
        cell.numFmt = "@";
      }

      let cellBg = rowBg;
      if (col.header === "Rujukan") {
        cellBg = item.kesimpulanRujukan ? "FFFEE2E2" : "FFDCFCE7";
        cell.font = {
          name: "Calibri",
          bold: true,
          size: 10,
          color: { argb: item.kesimpulanRujukan ? "FF991B1B" : "FF166534" },
        };
      } else if (col.header === "Indikator TBC (≥ 2 Gejala)" && item.indikatorTbcPositif) {
        cellBg = "FFFEF3C7";
        cell.font = { name: "Calibri", bold: true, size: 10, color: { argb: "FF92400E" } };
      }

      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: cellBg } };
    });

    paramColumns.forEach((col, idx) => {
      const excelCol = identityCols.length + idx + 1;
      const rawVal = extractScreeningFieldValue(item.payloadJawaban, col);
      const formattedVal = formatScreeningFieldValue(rawVal, col);
      const cell = ws.getCell(rNum, excelCol);
      cell.value = formattedVal;
      cell.font = { name: "Calibri", size: 10, color: { argb: "FF111827" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: rowBg } };
      cell.border = thinBorder;
      cell.alignment = {
        vertical: "middle",
        horizontal: col.type === "textarea" ? "left" : "center",
        wrapText: true,
      };
    });

    excelRow.height = 24;
  });
}

/**
 * Membangun workbook Excel `.xlsx` Multi-Sheet (Opsi B) untuk 1 Jenis Form Skrining.
 *
 * - 5 form bulanan -> 1 sheet per bulan (Januari–Desember atau bulan terpilih)
 * - 3 form tahunan (AKS, SKILAS, Kesehatan Jiwa) -> 1 sheet per tahun (default: semua tahun tersedia)
 */
export async function buildHasilSkriningExcelWorkbook(
  params: ExportHasilSkriningParams,
): Promise<{ workbook: ExcelJS.Workbook; filename: string; totalRows: number; sheetCount: number }> {
  const kategoriForm = normalizeKategoriForm(params.kategoriForm);
  const meta = getScreeningFormMeta(kategoriForm);
  const isAnnual = isAnnualScreeningForm(kategoriForm);
  const hasTbcIndicator = meta?.hasTbcIndicator ?? false;
  const paramColumns = getScreeningFormColumns(kategoriForm);
  const current = getCurrentWibYearMonth();

  // Default cakupan 3 form tahunan = SEMUA TAHUN TERSEDIA
  const effectiveTahun: number | "ALL" = isAnnual
    ? typeof params.tahun === "number"
      ? params.tahun
      : "ALL"
    : typeof params.tahun === "number"
      ? params.tahun
      : params.tahun === "ALL"
        ? "ALL"
        : current.year;

  const effectiveBulan: number | "ALL" = isAnnual
    ? "ALL"
    : typeof params.bulan === "number" && params.bulan >= 1 && params.bulan <= 12
      ? params.bulan
      : "ALL";

  const effectiveParams: ExportHasilSkriningParams = {
    ...params,
    kategoriForm,
    tahun: effectiveTahun,
    bulan: effectiveBulan,
  };

  const rows = await listAllHasilSkriningForExport({
    kategoriForm,
    tahun: effectiveTahun,
    bulan: effectiveBulan,
    rw: params.rw,
    domisili: params.domisili,
    status: params.status,
    sasaran: params.sasaran,
    q: params.q,
  });

  const rwCode = normalizeRwFilterValue(params.rw);
  const rwLabel = rwCode ? `RW ${rwCode}` : "Semua RW";
  const domisiliLabel =
    params.domisili && params.domisili !== "SEMUA" && params.domisili !== "Semua Domisili"
      ? params.domisili
      : "Semua Domisili";
  const statusLabel =
    params.status === "RUJUK"
      ? "Perlu Rujukan"
      : params.status === "TBC"
        ? "Gejala TBC ≥ 2"
        : params.status === "NORMAL"
          ? "Normal / Aman"
          : "Semua Hasil";
  const now = new Date();
  const downloadTimestamp = formatTimestampWib(now);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SIPM Posyandu Sida Mukti";
  workbook.created = now;
  workbook.modified = now;

  let sheetCount = 0;

  if (isAnnual) {
    // 3 Form Tahunan: 1 sheet per tahun (default: semua tahun tersedia)
    let yearsToBuild: number[];
    if (typeof effectiveTahun === "number") {
      yearsToBuild = [effectiveTahun];
    } else {
      const yearsInRows = Array.from(new Set(rows.map((r) => r.tahun))).sort((a, b) => a - b);
      if (yearsInRows.length > 0) {
        yearsToBuild = yearsInRows;
      } else {
        const dbYears = (await getAvailableYearsForForm(kategoriForm)).sort((a, b) => a - b);
        yearsToBuild = dbYears.length > 0 ? dbYears : [current.year];
      }
    }

    for (const yr of yearsToBuild) {
      const yearRows = rows.filter((r) => r.tahun === yr);
      populateSheetForHasilSkrining({
        workbook,
        sheetName: `${yr}`,
        kategoriForm,
        periodLabel: `Tahun ${yr}`,
        rwLabel,
        domisiliLabel,
        statusLabel,
        downloadTimestamp,
        hasTbcIndicator,
        paramColumns,
        rows: yearRows,
        emptyMessage: `Belum ada data kunjungan ${kategoriForm} pada Tahun ${yr}.`,
      });
      sheetCount += 1;
    }
  } else {
    // 5 Form Rutin/Bulanan: 1 sheet per bulan (Opsi B)
    if (typeof effectiveTahun === "number" && typeof effectiveBulan === "number") {
      const monthName = NAMA_BULAN_ID[effectiveBulan] ?? `Bulan ${effectiveBulan}`;
      const monthRows = rows.filter((r) => r.tahun === effectiveTahun && r.bulan === effectiveBulan);
      populateSheetForHasilSkrining({
        workbook,
        sheetName: `${monthName} ${effectiveTahun}`,
        kategoriForm,
        periodLabel: `${monthName} ${effectiveTahun}`,
        rwLabel,
        domisiliLabel,
        statusLabel,
        downloadTimestamp,
        hasTbcIndicator,
        paramColumns,
        rows: monthRows,
        emptyMessage: `Belum ada data kunjungan ${kategoriForm} pada bulan ${monthName} ${effectiveTahun}.`,
      });
      sheetCount += 1;
    } else if (typeof effectiveTahun === "number") {
      // Semua bulan dalam 1 tahun terpilih -> 12 tab (Januari–Desember)
      for (let m = 1; m <= 12; m += 1) {
        const monthName = NAMA_BULAN_ID[m]!;
        const monthRows = rows.filter((r) => r.tahun === effectiveTahun && r.bulan === m);
        populateSheetForHasilSkrining({
          workbook,
          sheetName: monthName,
          kategoriForm,
          periodLabel: `${monthName} ${effectiveTahun}`,
          rwLabel,
          domisiliLabel,
          statusLabel,
          downloadTimestamp,
          hasTbcIndicator,
          paramColumns,
          rows: monthRows,
          emptyMessage: `Belum ada data kunjungan ${kategoriForm} pada bulan ${monthName} ${effectiveTahun}.`,
        });
        sheetCount += 1;
      }
    } else {
      // Semua tahun -> 1 sheet per pasangan (tahun, bulan) yang memiliki data
      const keys = Array.from(
        new Set(rows.map((r) => `${r.tahun}-${String(r.bulan).padStart(2, "0")}`)),
      ).sort();
      if (keys.length === 0) {
        const monthName = NAMA_BULAN_ID[current.month] ?? `Bulan ${current.month}`;
        populateSheetForHasilSkrining({
          workbook,
          sheetName: `${monthName} ${current.year}`,
          kategoriForm,
          periodLabel: `${monthName} ${current.year}`,
          rwLabel,
          domisiliLabel,
          statusLabel,
          downloadTimestamp,
          hasTbcIndicator,
          paramColumns,
          rows: [],
          emptyMessage: `Belum ada data kunjungan ${kategoriForm} untuk filter yang dipilih.`,
        });
        sheetCount += 1;
      } else {
        for (const key of keys) {
          const [yStr, mStr] = key.split("-");
          const yr = parseInt(yStr!, 10);
          const mn = parseInt(mStr!, 10);
          const monthName = NAMA_BULAN_ID[mn] ?? `Bln ${mn}`;
          const monthRows = rows.filter((r) => r.tahun === yr && r.bulan === mn);
          populateSheetForHasilSkrining({
            workbook,
            sheetName: `${monthName} ${yr}`,
            kategoriForm,
            periodLabel: `${monthName} ${yr}`,
            rwLabel,
            domisiliLabel,
            statusLabel,
            downloadTimestamp,
            hasTbcIndicator,
            paramColumns,
            rows: monthRows,
            emptyMessage: `Belum ada data kunjungan ${kategoriForm} pada ${monthName} ${yr}.`,
          });
          sheetCount += 1;
        }
      }
    }
  }

  return {
    workbook,
    filename: generateHasilSkriningFilename(effectiveParams),
    totalRows: rows.length,
    sheetCount,
  };
}
