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
import { hitungDerivedWarga, hitungStatusUsia } from "@/lib/usia";
import { getAmbangUsia, type AturanStatusUsiaItem } from "@/lib/status-usia-config";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";
import { formatJenisKelamin } from "@/lib/utils";
import {
  canUseStatusMedis,
  getFormEligible,
  isStatusMedis,
  type JenisFormSkrining,
  type KategoriPelayananSkrining,
} from "@/lib/skrining";
import { IDENTITAS_DOKUMEN, STYLES, cariDanBacaLogo } from "./excel";
import { neutralizeSpreadsheetFormula } from "@/lib/security";
import { formatTerakhirDiubah } from "@/lib/petugas-format";
import {
  extractRwCode,
  matchesRtFilter,
  matchesRwFilter,
  normalizeRtFilterValue as normalizeRtWilayahValue,
  normalizeRwFilterValue as normalizeRwWilayahValue,
} from "@/lib/wilayah-config";
import { buildExactRtRwFieldFilter } from "@/server/wilayah";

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
  /** Kode RW dinamis (mis. "01", "06"), kosong atau "SEMUA" untuk semua RW. */
  rw?: string;
  /** Kode RT dinamis (mis. "01", "02"), kosong atau "SEMUA" untuk semua RT. */
  rt?: string;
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
  rtRwSaatDaftar: string | null;
  payloadJawaban: Record<string, unknown>;
  kesimpulanRujukan: boolean;
  indikatorTbcPositif: boolean;
  petugasPendaftaranNama: string | null;
  pencatatKaderId: number | null;
  pencatatNamaSnapshot: string | null;
  pengeditKaderId: number | null;
  pengeditNamaSnapshot: string | null;
  pengeditModul: string | null;
  diperbaruiPada: string | null;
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
  return normalizeRwWilayahValue(rw);
}

export function normalizeRtFilterValue(rt?: string | null): string | null {
  return normalizeRtWilayahValue(rt);
}

/**
 * Mengekstrak angka RW setelah tanda `/` dari nilai `RT/RW` (contoh: "03/05" -> 5).
 * Mengembalikan -1 jika kosong atau tidak valid agar otomatis ditempatkan di akhir
 * saat pengurutan menurun (descending).
 */
export function extractRwNumber(rtRw?: string | null): number {
  if (!rtRw) return -1;
  const trimmed = rtRw.trim();
  if (!trimmed) return -1;
  const part = trimmed.includes("/") ? trimmed.split("/")[1] : trimmed;
  if (!part) return -1;
  const digits = part.replace(/\D/g, "");
  if (!digits) return -1;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : -1;
}

function compareHasilSkriningTerbaru(
  a: {
    id: number;
    tanggalKunjungan: string;
    rtRwSaatDaftar: string | null;
    waktuSelesai: string | null;
  },
  b: {
    id: number;
    tanggalKunjungan: string;
    rtRwSaatDaftar: string | null;
    waktuSelesai: string | null;
  },
): number {
  // 1. Tanggal Kunjungan (descending)
  if (a.tanggalKunjungan !== b.tanggalKunjungan) {
    return b.tanggalKunjungan.localeCompare(a.tanggalKunjungan);
  }

  // 2. Angka RW dari rt_rw_saat_daftar (descending)
  const rwA = extractRwNumber(a.rtRwSaatDaftar);
  const rwB = extractRwNumber(b.rtRwSaatDaftar);
  if (rwA !== rwB) {
    return rwB - rwA;
  }

  // 3. Waktu Selesai dari riwayat_pendaftaran (descending, null di paling bawah)
  const tA = a.waktuSelesai ? Date.parse(a.waktuSelesai) : Number.NEGATIVE_INFINITY;
  const tB = b.waktuSelesai ? Date.parse(b.waktuSelesai) : Number.NEGATIVE_INFINITY;
  const validA = Number.isFinite(tA) ? tA : Number.NEGATIVE_INFINITY;
  const validB = Number.isFinite(tB) ? tB : Number.NEGATIVE_INFINITY;
  if (validA !== validB) {
    return validB - validA;
  }

  // 4. Tie-breaker deterministik berdasarkan ID terbaru
  return b.id - a.id;
}

function extractRwDigits(rtRw?: string | null): string | null {
  return extractRwCode(rtRw);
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
  rtCode: string | null;
  bulanFilter: number | null;
} {
  const where: Prisma.hasil_skriningWhereInput = {};
  const rwCode = normalizeRwFilterValue(params.rw);
  const rtCode = normalizeRtFilterValue(params.rt);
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

  const rtRwCondition = buildExactRtRwFieldFilter("rt_rw", rwCode, rtCode);
  if (rtRwCondition) {
    const cond = rtRwCondition as Prisma.master_wargaWhereInput;
    if (wargaWhere.AND) {
      if (Array.isArray(wargaWhere.AND)) wargaWhere.AND.push(cond);
      else wargaWhere.AND = [wargaWhere.AND, cond];
    } else {
      wargaWhere.AND = [cond];
    }
  }

  if (Object.keys(wargaWhere).length > 0) {
    where.master_warga = wargaWhere;
  }

  return { where, rwCode, rtCode, bulanFilter };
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
        rt_rw_saat_daftar: true;
        petugas_nama_snapshot: true;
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
    rtRwSaatDaftar: r.riwayat_pendaftaran?.rt_rw_saat_daftar ?? null,
    payloadJawaban: (r.payload_jawaban ?? {}) as Record<string, unknown>,
    kesimpulanRujukan: r.kesimpulan_rujukan,
    indikatorTbcPositif: r.indikator_tbc_positif,
    petugasPendaftaranNama: r.riwayat_pendaftaran?.petugas_nama_snapshot ?? null,
    pencatatKaderId: r.pencatat_kader_id ?? null,
    pencatatNamaSnapshot: r.pencatat_nama_snapshot ?? null,
    pengeditKaderId: r.pengedit_kader_id ?? null,
    pengeditNamaSnapshot: r.pengedit_nama_snapshot ?? null,
    pengeditModul: r.pengedit_modul ?? null,
    diperbaruiPada: r.diperbarui_pada ? r.diperbarui_pada.toISOString() : null,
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
  const { where: baseWhereForCounts, rwCode, rtCode, bulanFilter } = buildPrismaWhereBase({
    ...params,
    sasaran: undefined,
  });
  const { where: baseWhereForActive } = buildPrismaWhereBase(params);
  const activeWhere: Prisma.hasil_skriningWhereInput = {
    ...baseWhereForActive,
    kategori_form_skrining: kategoriForm,
  };

  // Jika tahun === "ALL" dan bulanFilter spesifik dipilih, atau filter RW/RT aktif, filter presisi di JS
  const needJsFilter =
    (params.tahun === "ALL" && bulanFilter !== null) ||
    rwCode !== null ||
    rtCode !== null;

  const needWargaRtRw = rwCode !== null || rtCode !== null;

  const [rawCountsRows, allActiveMatchingIds, availableYears] = await Promise.all([
    prisma.hasil_skrining.findMany({
      where: baseWhereForCounts,
      select: {
        kategori_form_skrining: true,
        tanggal_kunjungan: true,
        master_warga: needWargaRtRw ? { select: { rt_rw: true } } : false,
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
        master_warga: needWargaRtRw ? { select: { rt_rw: true } } : false,
        riwayat_pendaftaran: {
          select: {
            rt_rw_saat_daftar: true,
            waktu_selesai: true,
          },
        },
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
    if (needWargaRtRw && row.master_warga) {
      const rtRwVal = (row.master_warga as { rt_rw: string }).rt_rw;
      if (!matchesRwFilter(rtRwVal, rwCode) || !matchesRtFilter(rtRwVal, rtCode)) continue;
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
        if (needWargaRtRw && r.master_warga) {
          const rtRwVal = (r.master_warga as { rt_rw: string }).rt_rw;
          if (!matchesRwFilter(rtRwVal, rwCode) || !matchesRtFilter(rtRwVal, rtCode)) return false;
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
    const sortMode = params.sort ?? "terbaru";
    if (sortMode === "terbaru") {
      const sortedIds = [...validActiveRows]
        .sort((a, b) =>
          compareHasilSkriningTerbaru(
            {
              id: a.id,
              tanggalKunjungan: a.tanggal_kunjungan.toISOString().slice(0, 10),
              rtRwSaatDaftar: a.riwayat_pendaftaran?.rt_rw_saat_daftar ?? null,
              waktuSelesai: a.riwayat_pendaftaran?.waktu_selesai?.toISOString() ?? null,
            },
            {
              id: b.id,
              tanggalKunjungan: b.tanggal_kunjungan.toISOString().slice(0, 10),
              rtRwSaatDaftar: b.riwayat_pendaftaran?.rt_rw_saat_daftar ?? null,
              waktuSelesai: b.riwayat_pendaftaran?.waktu_selesai?.toISOString() ?? null,
            },
          ),
        )
        .map((r) => r.id);
      const pageIds = sortedIds.slice(offset, offset + limit);
      if (pageIds.length > 0) {
        const fetched = await prisma.hasil_skrining.findMany({
          where: { id: { in: pageIds } },
          include: {
            master_warga: true,
            riwayat_pendaftaran: {
              select: {
                waktu_selesai: true,
                waktu_daftar: true,
                sasaran_saat_daftar: true,
                rt_rw_saat_daftar: true,
                petugas_nama_snapshot: true,
              },
            },
          },
        });
        const orderIndex = new Map<number, number>();
        pageIds.forEach((id, idx) => orderIndex.set(id, idx));
        records = fetched.sort(
          (a, b) => (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0),
        );
      }
    } else {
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
              rt_rw_saat_daftar: true,
              petugas_nama_snapshot: true,
            },
          },
        },
        orderBy: buildOrderBy(sortMode),
        skip: offset,
        take: limit,
      });
    }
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
  const { where: baseWhere, rwCode, rtCode, bulanFilter } = buildPrismaWhereBase(params);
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
          rt_rw_saat_daftar: true,
          petugas_nama_snapshot: true,
        },
      },
    },
    orderBy: [{ tanggal_kunjungan: "desc" }, { id: "desc" }],
  });

  const mapped = records.map(mapRecordToRowItem);
  return mapped
    .filter((item) => {
      if (params.tahun === "ALL" && bulanFilter !== null && item.bulan !== bulanFilter) {
        return false;
      }
      if (rwCode && extractRwDigits(item.warga.rt_rw) !== rwCode) {
        return false;
      }
      if (rtCode && !matchesRtFilter(item.warga.rt_rw, rtCode)) {
        return false;
      }
      return true;
    })
    .sort((a, b) =>
      compareHasilSkriningTerbaru(
        {
          id: a.hasilSkriningId,
          tanggalKunjungan: a.tanggalKunjungan,
          rtRwSaatDaftar: a.rtRwSaatDaftar,
          waktuSelesai: a.waktuSelesai,
        },
        {
          id: b.hasilSkriningId,
          tanggalKunjungan: b.tanggalKunjungan,
          rtRwSaatDaftar: b.rtRwSaatDaftar,
          waktuSelesai: b.waktuSelesai,
        },
      ),
    );
}

// ─── Excel Multi-Sheet Builder (Opsi B) ───────────────────────────────────────

export interface ExportHasilSkriningParams {
  kategoriForm: string;
  tahun?: number | "ALL";
  bulan?: number | "ALL";
  rw?: string;
  rt?: string;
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
  const rtCode = normalizeRtFilterValue(params.rt);
  const rwPart = rwCode ? `RW_${rwCode}` : "Semua_RW";
  const rtPart = rtCode ? `_RT_${rtCode}` : "";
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

  return `Hasil_Skrining_${formSlug}_${rwPart}${rtPart}_${periodPart}.xlsx`;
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

// Cache ID gambar logo per workbook agar tidak menggandakan binary PNG di multi-sheet
const workbookLogoCache = new WeakMap<
  ExcelJS.Workbook,
  { pemkabId: number | null; posyanduId: number | null }
>();

function getWorkbookLogoIds(workbook: ExcelJS.Workbook): {
  pemkabId: number | null;
  posyanduId: number | null;
} {
  const cached = workbookLogoCache.get(workbook);
  if (cached) return cached;

  const bufPemkab = cariDanBacaLogo("logo_pemkab.png");
  const bufPosyandu = cariDanBacaLogo("logo_posyandu.png");

  const pemkabId = bufPemkab
    ? workbook.addImage({
        buffer: bufPemkab as unknown as ExcelJS.Buffer,
        extension: "png",
      })
    : null;
  const posyanduId = bufPosyandu
    ? workbook.addImage({
        buffer: bufPosyandu as unknown as ExcelJS.Buffer,
        extension: "png",
      })
    : null;

  const entry = { pemkabId, posyanduId };
  workbookLogoCache.set(workbook, entry);
  return entry;
}

/**
 * Merender header identitas dokumen Posyandu Sida Mukti.
 * - Jika `keteranganBaris4` diisi (ekspor massal): baris 1–4 header lengkap + baris 5 spacer.
 * - Jika `keteranganBaris4` dikosongkan (ekspor individu): baris 1–3 judul/subjudul/alamat + baris 4 spacer tipis.
 */
function renderHasilSkriningDocumentHeader(options: {
  worksheet: ExcelJS.Worksheet;
  workbook: ExcelJS.Workbook;
  judulUtama: string;
  keteranganBaris4?: string;
  totalCols: number;
  columnWidths: number[];
}): void {
  const { worksheet, workbook, judulUtama, keteranganBaris4, totalCols, columnWidths } = options;

  const mergeStartCol = totalCols >= 3 ? 2 : 1;
  const mergeEndCol = totalCols >= 3 ? totalCols - 1 : totalCols;
  const mergedSpanWidth = columnWidths
    .slice(mergeStartCol - 1, mergeEndCol)
    .reduce((sum, w) => sum + w, 0);

  // Row 1: Judul Utama (huruf kapital, Calibri bold 14pt, center & middle)
  const rowJudul = worksheet.getRow(1);
  if (mergeEndCol > mergeStartCol) {
    worksheet.mergeCells(1, mergeStartCol, 1, mergeEndCol);
  }
  const cellJudul = worksheet.getCell(1, mergeStartCol);
  cellJudul.value = judulUtama.toUpperCase();
  cellJudul.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FF000000" } };
  cellJudul.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  rowJudul.height = Math.max(24, estimateWrappedLines(judulUtama.toUpperCase(), mergedSpanWidth * 0.85) * 18 + 6);

  // Row 2: Subjudul Posyandu Sida Mukti (Calibri bold 12pt, center & middle)
  const rowSubjudul = worksheet.getRow(2);
  rowSubjudul.height = 18;
  if (mergeEndCol > mergeStartCol) {
    worksheet.mergeCells(2, mergeStartCol, 2, mergeEndCol);
  }
  const cellSubjudul = worksheet.getCell(2, mergeStartCol);
  cellSubjudul.value = IDENTITAS_DOKUMEN.SUBJUDUL;
  cellSubjudul.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FF000000" } };
  cellSubjudul.alignment = { horizontal: "center", vertical: "middle" };

  // Row 3: Alamat (Calibri 10pt, center & middle)
  const rowAlamat = worksheet.getRow(3);
  rowAlamat.height = 16;
  if (mergeEndCol > mergeStartCol) {
    worksheet.mergeCells(3, mergeStartCol, 3, mergeEndCol);
  }
  const cellAlamat = worksheet.getCell(3, mergeStartCol);
  cellAlamat.value = IDENTITAS_DOKUMEN.ALAMAT;
  cellAlamat.font = { name: "Calibri", size: 10, color: { argb: "FF000000" } };
  cellAlamat.alignment = { horizontal: "center", vertical: "middle" };

  if (keteranganBaris4 && keteranganBaris4.trim().length > 0) {
    // Row 4: Keterangan wilayah / periode (Calibri bold 10pt, center & middle)
    const rowKet = worksheet.getRow(4);
    if (mergeEndCol > mergeStartCol) {
      worksheet.mergeCells(4, mergeStartCol, 4, mergeEndCol);
    }
    const cellKet = worksheet.getCell(4, mergeStartCol);
    cellKet.value = keteranganBaris4;
    cellKet.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };
    cellKet.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    rowKet.height = Math.max(16, estimateWrappedLines(keteranganBaris4, Math.max(30, mergedSpanWidth)) * 14 + 4);

    // Row 5: Spacer Row
    worksheet.getRow(5).height = 10;
  } else {
    // Row 4: Spacer tipis langsung di bawah alamat (untuk dokumen individu)
    worksheet.getRow(4).height = 10;
  }

  // Logo simetris kiri (logo_pemkab.png) & kanan (logo_posyandu.png)
  const { pemkabId, posyanduId } = getWorkbookLogoIds(workbook);
  if (pemkabId !== null) {
    worksheet.addImage(pemkabId, {
      tl: { col: 0.1, row: 0.1 },
      ext: { width: 62, height: 62 },
    });
  }
  if (posyanduId !== null) {
    const colRight = Math.max(1, totalCols - 1);
    worksheet.addImage(posyanduId, {
      tl: { col: colRight + 0.1, row: 0.1 },
      ext: { width: 62, height: 62 },
    });
  }
}

function styleStandardHeaderCell(cell: ExcelJS.Cell): void {
  cell.fill = STYLES.headerFill;
  cell.font = STYLES.headerFont;
  cell.alignment = STYLES.headerAlignment;
  cell.border = STYLES.thinBorder;
}

/**
 * Merender header tabel 2 tingkat (Tier 1 pengelompokan section, Tier 2 teks pertanyaan penuh)
 * dengan gaya seragam Tabel Rekapitulasi / Data Register (#EFEFEF, Calibri bold 10pt hitam,
 * center & middle align, wrapText, tinggi baris dinamis, border tipis #BFBFBF).
 */
function renderTwoTierTableHeaders(options: {
  ws: ExcelJS.Worksheet;
  tier1RowNum: number;
  tier2RowNum: number;
  fixedGroupTitle: string;
  fixedCols: Array<{ header: string; width: number }>;
  paramColumns: ScreeningTableColumnDef[];
  paramWidths: number[];
}): void {
  const { ws, tier1RowNum, tier2RowNum, fixedGroupTitle, fixedCols, paramColumns, paramWidths } =
    options;

  // Tier 1: Pengelompokan section
  let maxTier1Lines = 1;
  if (fixedCols.length > 1) {
    ws.mergeCells(tier1RowNum, 1, tier1RowNum, fixedCols.length);
  }
  const fixedGroupWidth = fixedCols.reduce((acc, col) => acc + col.width, 0);
  const fixedGroupCell = ws.getCell(tier1RowNum, 1);
  fixedGroupCell.value = fixedGroupTitle;
  for (let c = 1; c <= fixedCols.length; c++) {
    styleStandardHeaderCell(ws.getCell(tier1RowNum, c));
  }
  maxTier1Lines = Math.max(maxTier1Lines, estimateWrappedLines(fixedGroupTitle, fixedGroupWidth));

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

    const excelStartCol = fixedCols.length + runStart + 1;
    const excelEndCol = fixedCols.length + runEnd + 1;
    const spanWidth = paramWidths
      .slice(runStart, runEnd + 1)
      .reduce((acc, w) => acc + w, 0);
    if (excelEndCol > excelStartCol) {
      ws.mergeCells(tier1RowNum, excelStartCol, tier1RowNum, excelEndCol);
    }
    const gCell = ws.getCell(tier1RowNum, excelStartCol);
    gCell.value = groupTitle;
    for (let c = excelStartCol; c <= excelEndCol; c++) {
      styleStandardHeaderCell(ws.getCell(tier1RowNum, c));
    }
    maxTier1Lines = Math.max(maxTier1Lines, estimateWrappedLines(groupTitle, spanWidth));

    runStart = runEnd + 1;
  }
  ws.getRow(tier1RowNum).height = Math.min(80, Math.max(26, maxTier1Lines * 15 + 10));

  // Tier 2: Nama kolom / teks pertanyaan penuh (wrapText + tinggi dinamis)
  let maxTier2Lines = 2;
  fixedCols.forEach((col, idx) => {
    const cell = ws.getCell(tier2RowNum, idx + 1);
    cell.value = col.header;
    styleStandardHeaderCell(cell);
    maxTier2Lines = Math.max(maxTier2Lines, estimateWrappedLines(col.header, col.width));
  });

  paramColumns.forEach((col, idx) => {
    const excelCol = fixedCols.length + idx + 1;
    const cell = ws.getCell(tier2RowNum, excelCol);
    // WAJIB: teks pertanyaan penuh (bukan kode singkat Q1/Q2)
    cell.value = col.label;
    styleStandardHeaderCell(cell);
    maxTier2Lines = Math.max(maxTier2Lines, estimateWrappedLines(col.label, paramWidths[idx] ?? 24));
  });

  ws.getRow(tier2RowNum).height = Math.min(160, Math.max(38, maxTier2Lines * 15 + 14));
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
  // Samakan view worksheet dengan Tabel Rekapitulasi / Data Register (tanpa frozen pane tak lengkap)
  const ws = workbook.addWorksheet(sanitizeSheetName(sheetName), {
    views: [{ showGridLines: true }],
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

  identityCols.push(
    {
      header: "Petugas Pendaftaran",
      width: 22,
      groupTitle: "Identitas Warga & Kunjungan",
    },
    {
      header: "Kader Pencatat",
      width: 22,
      groupTitle: "Identitas Warga & Kunjungan",
    },
    {
      header: "Terakhir Diubah Oleh",
      width: 30,
      groupTitle: "Identitas Warga & Kunjungan",
    },
  );

  const totalCols = identityCols.length + paramColumns.length;
  const columnWidths: number[] = [];

  // Atur lebar kolom
  identityCols.forEach((col, idx) => {
    columnWidths.push(col.width);
    ws.getColumn(idx + 1).width = col.width;
  });
  const paramWidths: number[] = [];
  paramColumns.forEach((col, idx) => {
    const w = estimateColumnWidth(col.label);
    paramWidths.push(w);
    columnWidths.push(w);
    ws.getColumn(identityCols.length + idx + 1).width = w;
  });

  // ── Baris 1–5: Identitas Dokumen & Logo Simetris (seragam Tabel Rekapitulasi / Data Register) ──
  const judulUtama = `Data Hasil Skrining ${kategoriForm}${meta?.kategori ? ` (${meta.kategori})` : ""}`;
  const keteranganBaris4 = `Wilayah: ${rwLabel} • Periode: ${periodLabel} • Domisili: ${domisiliLabel} • Tindak Lanjut: ${statusLabel} • Diunduh: ${downloadTimestamp}`;

  renderHasilSkriningDocumentHeader({
    worksheet: ws,
    workbook,
    judulUtama,
    keteranganBaris4,
    totalCols,
    columnWidths,
  });

  // ── Baris 6 & 7: Header Tabel 2 Tingkat (#EFEFEF, Calibri bold 10pt hitam, wrapText + tinggi dinamis) ──
  renderTwoTierTableHeaders({
    ws,
    tier1RowNum: 6,
    tier2RowNum: 7,
    fixedGroupTitle: "Identitas Warga & Konteks Kunjungan",
    fixedCols: identityCols,
    paramColumns,
    paramWidths,
  });

  // ── Baris Data (8+) — 1 baris = 1 kunjungan ──
  const dataStartRow = 8;
  if (rows.length === 0) {
    ws.mergeCells(dataStartRow, 1, dataStartRow, totalCols);
    const emptyCell = ws.getCell(dataStartRow, 1);
    emptyCell.value = emptyMessage;
    emptyCell.font = { name: "Calibri", italic: true, size: 10, color: { argb: "FF6B7280" } };
    emptyCell.alignment = { vertical: "middle", horizontal: "center" };
    emptyCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF9FAFB" } };
    for (let c = 1; c <= totalCols; c++) {
      ws.getCell(dataStartRow, c).border = STYLES.thinBorder;
    }
    ws.getRow(dataStartRow).height = 28;
    return;
  }

  rows.forEach((item, rowIdx) => {
    const rNum = dataStartRow + rowIdx;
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
    idValues.push(
      item.petugasPendaftaranNama || "-",
      item.pencatatNamaSnapshot || "-",
      formatTerakhirDiubah(
        item.pengeditNamaSnapshot,
        item.pengeditModul,
        item.diperbaruiPada,
      ) || "-",
    );

    idValues.forEach((val, idx) => {
      const col = identityCols[idx]!;
      const cell = ws.getCell(rNum, idx + 1);
      cell.value = neutralizeSpreadsheetFormula(val);
      cell.font = { name: "Calibri", size: 10, color: { argb: "FF111827" } };
      cell.border = STYLES.thinBorder;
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
      cell.value = neutralizeSpreadsheetFormula(formattedVal);
      cell.font = { name: "Calibri", size: 10, color: { argb: "FF111827" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: rowBg } };
      cell.border = STYLES.thinBorder;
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
    rt: params.rt,
    domisili: params.domisili,
    status: params.status,
    sasaran: params.sasaran,
    q: params.q,
  });

  const rwCode = normalizeRwFilterValue(params.rw);
  const rtCode = normalizeRtFilterValue(params.rt);
  const rwLabelBase = rwCode ? `RW ${rwCode}` : "Semua RW";
  const rwLabel = rtCode ? `${rwLabelBase} • RT ${rtCode}` : rwLabelBase;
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

// ─── Kelayakan & Ekspor Excel Hasil Skrining Per-Individu ─────────────────────

export interface IndividualFormAvailabilityItem {
  canonical: JenisFormSkrining;
  label: string;
  fileSlug: string;
  kategori: KategoriPelayananSkrining;
  frekuensi: "bulanan" | "tahunan";
  recordCount: number;
  hasHistory: boolean;
  isEligible: boolean;
  canExport: boolean;
  disabledReason: string | null;
  tooltip: string;
}

export interface IndividualFormAvailabilityResult {
  warga: {
    id: number;
    nama: string;
    nik: string;
    jenis_kelamin: string;
    usia: number;
    usia_bulan: number;
    sasaran_individu: string;
    status_medis: string | null;
  };
  forms: IndividualFormAvailabilityItem[];
  aturan_status_usia?: AturanStatusUsiaItem[];
}

function buildDisabledReasonForForm(options: {
  canonical: JenisFormSkrining;
  label: string;
  jenisKelamin: string;
  usia: number;
  usiaBulan: number;
  isEligible: boolean;
  aturan?: readonly AturanStatusUsiaItem[] | null;
}): string {
  const { canonical, label, jenisKelamin, usia, usiaBulan, isEligible, aturan } = options;
  const ambang = getAmbangUsia(aturan);
  const smRange = `${ambang.statusMedisMinTahun}–${ambang.statusMedisMaxTahun} tahun`;
  const anakRemajaRange = `${ambang.anakMinTahun}–${ambang.remajaMaxTahun} tahun`;
  const isMale =
    jenisKelamin.toLowerCase().includes("laki") ||
    jenisKelamin.trim().toLowerCase() === "l";

  if (canonical === "Form Ibu Hamil" || canonical === "Form Ibu Nifas/Menyusui") {
    const peruntukan = canonical === "Form Ibu Hamil" ? "ibu hamil" : "ibu nifas/menyusui";
    if (isMale) {
      return `Tidak tersedia untuk warga laki-laki. Form ${label} khusus untuk ${peruntukan} (perempuan usia ${smRange}) dan belum memiliki riwayat data.`;
    }
    if (!canUseStatusMedis(jenisKelamin, usia, aturan)) {
      if (usia < ambang.statusMedisMinTahun) {
        return `Belum tersedia karena usia warga saat ini ${usia} tahun (khusus perempuan usia ${smRange}) dan belum memiliki riwayat ${label}.`;
      }
      return `Tidak tersedia untuk usia ${usia} tahun (khusus perempuan usia ${smRange}) karena warga belum memiliki riwayat ${label}.`;
    }
    if (isEligible) {
      return `Warga belum memiliki riwayat hasil skrining ${label} yang dapat diunduh.`;
    }
    return `Warga belum memiliki riwayat ${label} dan status medis saat ini bukan ${peruntukan === "ibu hamil" ? "Ibu Hamil" : "Ibu Nifas/Menyusui"}.`;
  }

  if (canonical === "Form Dewasa/Lansia" || canonical === "Form Kesehatan Jiwa") {
    if (usia < ambang.dewasaMinTahun) {
      return `Belum tersedia karena usia warga saat ini ${usia} tahun (khusus usia ≥ ${ambang.dewasaMinTahun} tahun) dan belum memiliki riwayat ${label}.`;
    }
    return `Warga belum memiliki riwayat hasil skrining ${label} yang dapat diunduh.`;
  }

  if (canonical === "Form SKILAS" || canonical === "Form AKS") {
    if (usia < ambang.lansiaMinTahun) {
      return `Belum tersedia karena usia warga saat ini ${usia} tahun (khusus lansia usia ≥ ${ambang.lansiaMinTahun} tahun) dan belum memiliki riwayat ${label}.`;
    }
    return `Warga belum memiliki riwayat hasil skrining ${label} yang dapat diunduh.`;
  }

  if (canonical === "Form Bayi/Balita/Apras") {
    if (usiaBulan > ambang.aprasMaxBulan) {
      return `Tidak tersedia karena usia warga saat ini ${usia} tahun (di atas rentang 0–${ambang.aprasMaxBulan} bulan) dan belum memiliki riwayat ${label}.`;
    }
    return `Warga belum memiliki riwayat hasil skrining ${label} yang dapat diunduh.`;
  }

  if (canonical === "Form Anak/Remaja") {
    if (usiaBulan <= ambang.aprasMaxBulan) {
      return `Belum tersedia karena usia warga saat ini ${usiaBulan} bulan (khusus usia ${anakRemajaRange}) dan belum memiliki riwayat ${label}.`;
    }
    if (usia >= ambang.dewasaMinTahun) {
      return `Tidak tersedia karena usia warga saat ini ${usia} tahun (di atas rentang ${anakRemajaRange}) dan belum memiliki riwayat ${label}.`;
    }
    return `Warga belum memiliki riwayat hasil skrining ${label} yang dapat diunduh.`;
  }

  return `Warga belum memiliki riwayat hasil skrining ${label} yang dapat diunduh.`;
}

/**
 * Mengecek ketersediaan & kelayakan ekspor Excel per-individu untuk seluruh 8 form skrining.
 * Menggabungkan aturan kelayakan resmi (`canUseStatusMedis` & `getFormEligible`) dengan
 * pengecekan riwayat aktual di tabel `hasil_skrining` milik warga tersebut.
 */
export async function getIndividualFormAvailability(
  wargaId: number,
): Promise<IndividualFormAvailabilityResult | null> {
  const [warga, groupedCounts, aturanAktif] = await Promise.all([
    prisma.master_warga.findUnique({ where: { id: wargaId } }),
    prisma.hasil_skrining.groupBy({
      by: ["kategori_form_skrining"],
      where: { warga_id: wargaId },
      _count: { _all: true },
    }),
    getAturanStatusUsiaAktif(),
  ]);

  if (!warga) return null;

  const jenisKelamin = formatJenisKelamin(warga.jenis_kelamin);
  const statusMedisRaw = mapPrismaStatusMedis(warga.status_medis);
  const derived = hitungDerivedWarga(
    warga.tanggal_lahir,
    warga.tanggal_meninggal,
    statusMedisRaw,
    jenisKelamin === "Perempuan" ? "Perempuan" : "Laki-laki",
    aturanAktif,
  );
  const statusUsia = hitungStatusUsia(derived.usia_bulan, derived.usia, aturanAktif);
  const statusMedisValid = isStatusMedis(statusMedisRaw) ? statusMedisRaw : null;

  const eligibleForms = getFormEligible(
    {
      usia: derived.usia,
      jenis_kelamin: jenisKelamin,
      status_usia: statusUsia,
      sasaran_individu: derived.sasaran_individu,
      status_medis: statusMedisValid,
    },
    aturanAktif,
  );
  const eligibleSet = new Set<string>(eligibleForms.map((f) => f.jenis_form));

  const countMap = new Map<string, number>();
  for (const row of groupedCounts) {
    countMap.set(row.kategori_form_skrining, row._count._all);
  }

  const forms: IndividualFormAvailabilityItem[] = HASIL_SKRINING_FORMS.map((form) => {
    const recordCount = countMap.get(form.canonical) ?? 0;
    const hasHistory = recordCount > 0;
    const isEligible = eligibleSet.has(form.canonical);
    // Warga dengan riwayat aktual tetap boleh mengunduh arsip form lama meski sudah naik usia/berubah status.
    const canExport = hasHistory;
    const disabledReason = canExport
      ? null
      : buildDisabledReasonForForm({
          canonical: form.canonical,
          label: form.label,
          jenisKelamin,
          usia: derived.usia,
          usiaBulan: derived.usia_bulan,
          isEligible,
          aturan: aturanAktif,
        });
    const tooltip = canExport
      ? `Unduh Excel riwayat ${form.canonical} (${recordCount} kunjungan)`
      : disabledReason!;

    return {
      canonical: form.canonical,
      label: form.label,
      fileSlug: form.fileSlug,
      kategori: form.kategori,
      frekuensi: form.frekuensi,
      recordCount,
      hasHistory,
      isEligible,
      canExport,
      disabledReason,
      tooltip,
    };
  });

  return {
    warga: {
      id: warga.id,
      nama: warga.nama,
      nik: warga.nik,
      jenis_kelamin: jenisKelamin,
      usia: derived.usia,
      usia_bulan: derived.usia_bulan,
      sasaran_individu: derived.sasaran_individu,
      status_medis: statusMedisRaw,
    },
    forms,
  };
}

function sanitizeFilenameSegment(raw: string, maxLength = 40): string {
  const cleaned = raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!cleaned) return "Warga";
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength).replace(/_+$/, "") : cleaned;
}

export function generateIndividualHasilSkriningFilename(params: {
  kategoriForm: string;
  namaWarga: string;
  years: number[];
}): string {
  const kategoriForm = normalizeKategoriForm(params.kategoriForm);
  const meta = getScreeningFormMeta(kategoriForm);
  const formSlug = (meta?.fileSlug ?? kategoriForm).replace(/[^a-zA-Z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  const nameSlug = sanitizeFilenameSegment(params.namaWarga, 40);
  const isAnnual = isAnnualScreeningForm(kategoriForm);

  const uniqueYears = Array.from(new Set(params.years)).sort((a, b) => a - b);
  let periodPart = isAnnual ? "Tahunan" : "Individu";
  if (uniqueYears.length === 1) {
    periodPart = isAnnual ? `Tahunan_${uniqueYears[0]}` : `${uniqueYears[0]}`;
  } else if (uniqueYears.length > 1) {
    const range = `${uniqueYears[0]}-${uniqueYears[uniqueYears.length - 1]}`;
    periodPart = isAnnual ? `Tahunan_${range}` : range;
  }

  return `Hasil_Skrining_Individu_${formSlug}_${nameSlug}_${periodPart}.xlsx`;
}

function renderIndividualIdentityBlock(options: {
  ws: ExcelJS.Worksheet;
  totalCols: number;
  columnWidths: number[];
  warga: HasilSkriningWargaInfo;
  periodeLabel: string;
}): number {
  const { ws, totalCols, columnWidths, warga, periodeLabel } = options;

  const identityItems: Array<{ label: string; value: string; isText?: boolean }> = [
    { label: "Nama Warga", value: warga.nama },
    { label: "NIK", value: warga.nik, isText: true },
    { label: "No. KK", value: warga.no_kk, isText: true },
    { label: "Jenis Kelamin", value: warga.jenis_kelamin },
    { label: "Tanggal Lahir", value: formatDateDmy(warga.tanggal_lahir) },
    { label: "RT/RW", value: warga.rt_rw },
    { label: "Domisili", value: warga.domisili },
    { label: "Periode", value: periodeLabel },
  ];

  // Susun berurutan ke bawah di sisi kiri (label kolom A, nilai merge B..E secukupnya)
  // tanpa warna fill abu-abu tabel maupun garis kotak tabel berat.
  const valStartCol = 2;
  const valEndCol = Math.max(valStartCol, Math.min(totalCols, 5));
  const valWidth = columnWidths
    .slice(valStartCol - 1, valEndCol)
    .reduce((sum, w) => sum + w, 0);

  const startRow = 5;
  identityItems.forEach((item, idx) => {
    const rowNum = startRow + idx;
    const labelText = `${item.label}:`;

    const labelCell = ws.getCell(rowNum, 1);
    labelCell.value = labelText;
    labelCell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF111827" } };
    labelCell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };

    if (valEndCol > valStartCol) {
      ws.mergeCells(rowNum, valStartCol, rowNum, valEndCol);
    }
    const valCell = ws.getCell(rowNum, valStartCol);
    valCell.value = item.value;
    valCell.font = { name: "Calibri", size: 10, color: { argb: "FF111827" } };
    valCell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    if (item.isText) {
      valCell.numFmt = "@";
    }

    const labelLines = estimateWrappedLines(labelText, columnWidths[0] ?? 20);
    const valLines = estimateWrappedLines(item.value, Math.max(24, valWidth));
    const maxLines = Math.max(labelLines, valLines);
    ws.getRow(rowNum).height = Math.max(18, maxLines * 14 + 4);
  });

  // Baris 13: Spacer tipis sebelum header tabel utama
  const spacerRow = startRow + identityItems.length;
  ws.getRow(spacerRow).height = 10;

  return spacerRow + 1;
}

function populateIndividualSheet(options: {
  workbook: ExcelJS.Workbook;
  sheetName: string;
  kategoriForm: JenisFormSkrining;
  warga: HasilSkriningWargaInfo;
  periodeLabel: string;
  isAnnual: boolean;
  hasTbcIndicator: boolean;
  paramColumns: ScreeningTableColumnDef[];
  visitRows: HasilSkriningRowItem[];
  tahunSheet?: number;
}): void {
  const {
    workbook,
    sheetName,
    kategoriForm,
    warga,
    periodeLabel,
    isAnnual,
    hasTbcIndicator,
    paramColumns,
    visitRows,
  } = options;

  const ws = workbook.addWorksheet(sanitizeSheetName(sheetName), {
    views: [{ showGridLines: true }],
  });

  const fixedCols: Array<{ header: string; width: number }> = [
    { header: isAnnual ? "Tahun" : "Bulan", width: 20 },
    { header: "Tgl Kunjungan", width: 15 },
    { header: "Sasaran Saat Daftar", width: 18 },
    { header: "Rujukan", width: 14 },
  ];
  if (hasTbcIndicator) {
    fixedCols.push({ header: "Indikator TBC (≥ 2 Gejala)", width: 18 });
  }
  fixedCols.push(
    { header: "Petugas Pendaftaran", width: 22 },
    { header: "Kader Pencatat", width: 22 },
    { header: "Terakhir Diubah Oleh", width: 30 },
  );

  const totalCols = fixedCols.length + paramColumns.length;
  const columnWidths: number[] = [];
  fixedCols.forEach((col, idx) => {
    columnWidths.push(col.width);
    ws.getColumn(idx + 1).width = col.width;
  });
  const paramWidths: number[] = [];
  paramColumns.forEach((col, idx) => {
    const w = estimateColumnWidth(col.label);
    paramWidths.push(w);
    columnWidths.push(w);
    ws.getColumn(fixedCols.length + idx + 1).width = w;
  });

  // Baris 1–4: Header Dokumen Standar Posyandu Sida Mukti + Logo Simetris + Spacer tipis
  // (tanpa mengulang nama warga di baris 4 agar tidak duplikat dengan daftar identitas di bawahnya)
  const meta = getScreeningFormMeta(kategoriForm);
  const judulUtama = `Hasil Skrining Individu ${kategoriForm}${meta?.kategori ? ` (${meta.kategori})` : ""}`;
  renderHasilSkriningDocumentHeader({
    worksheet: ws,
    workbook,
    judulUtama,
    totalCols,
    columnWidths,
  });

  // Baris 5–12: Identitas Warga tersusun rapi ke bawah rata kiri (NIK & No. KK berformat teks "@")
  // Baris 13: Spacer sebelum header tabel utama
  const tier1RowNum = renderIndividualIdentityBlock({
    ws,
    totalCols,
    columnWidths,
    warga,
    periodeLabel,
  });
  const tier2RowNum = tier1RowNum + 1;

  // Baris 14–15: Header Tabel 2 Tingkat (#EFEFEF, teks pertanyaan penuh)
  renderTwoTierTableHeaders({
    ws,
    tier1RowNum,
    tier2RowNum,
    fixedGroupTitle: isAnnual ? "Periode Tahun & Status Kunjungan" : "Periode Bulan & Status Kunjungan",
    fixedCols,
    paramColumns,
    paramWidths,
  });

  const writeDataRow = (
    rowNum: number,
    periodCellText: string | number,
    item: HasilSkriningRowItem | null,
    rowIdxForStripe: number,
  ) => {
    const excelRow = ws.getRow(rowNum);
    const rowBg = item
      ? item.kesimpulanRujukan
        ? "FFFFF1F2"
        : item.indikatorTbcPositif
          ? "FFFFFBEB"
          : rowIdxForStripe % 2 === 1
            ? "FFF9FAFB"
            : "FFFFFFFF"
      : rowIdxForStripe % 2 === 1
        ? "FFF9FAFB"
        : "FFFFFFFF";

    const fixedValues: Array<string | number> = item
      ? [
          periodCellText,
          formatDateDmy(item.tanggalKunjungan),
          item.sasaranSaatDaftar ?? item.warga.sasaran_individu,
          item.kesimpulanRujukan ? "Ya (Dirujuk)" : "Tidak",
        ]
      : [periodCellText, "-", "-", "-"];
    if (hasTbcIndicator) {
      fixedValues.push(item ? (item.indikatorTbcPositif ? "Positif (≥ 2)" : "Negatif") : "-");
    }
    fixedValues.push(
      item ? item.petugasPendaftaranNama || "-" : "-",
      item ? item.pencatatNamaSnapshot || "-" : "-",
      item
        ? formatTerakhirDiubah(
            item.pengeditNamaSnapshot,
            item.pengeditModul,
            item.diperbaruiPada,
          ) || "-"
        : "-",
    );

    fixedValues.forEach((val, idx) => {
      const col = fixedCols[idx]!;
      const cell = ws.getCell(rowNum, idx + 1);
      cell.value = neutralizeSpreadsheetFormula(val);
      cell.font = {
        name: "Calibri",
        size: 10,
        bold: idx === 0,
        color: { argb: item ? "FF111827" : idx === 0 ? "FF374151" : "FF9CA3AF" },
      };
      cell.border = STYLES.thinBorder;
      cell.alignment = {
        vertical: "middle",
        horizontal: "center",
        wrapText: true,
      };

      let cellBg = rowBg;
      if (item && col.header === "Rujukan") {
        cellBg = item.kesimpulanRujukan ? "FFFEE2E2" : "FFDCFCE7";
        cell.font = {
          name: "Calibri",
          bold: true,
          size: 10,
          color: { argb: item.kesimpulanRujukan ? "FF991B1B" : "FF166534" },
        };
      } else if (item && col.header === "Indikator TBC (≥ 2 Gejala)" && item.indikatorTbcPositif) {
        cellBg = "FFFEF3C7";
        cell.font = { name: "Calibri", bold: true, size: 10, color: { argb: "FF92400E" } };
      }

      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: cellBg } };
    });

    paramColumns.forEach((col, idx) => {
      const excelCol = fixedCols.length + idx + 1;
      const cell = ws.getCell(rowNum, excelCol);
      if (item) {
        const rawVal = extractScreeningFieldValue(item.payloadJawaban, col);
        cell.value = neutralizeSpreadsheetFormula(formatScreeningFieldValue(rawVal, col));
        cell.font = { name: "Calibri", size: 10, color: { argb: "FF111827" } };
      } else {
        cell.value = "-";
        cell.font = { name: "Calibri", size: 10, color: { argb: "FF9CA3AF" } };
      }
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: rowBg } };
      cell.border = STYLES.thinBorder;
      cell.alignment = {
        vertical: "middle",
        horizontal: item && col.type === "textarea" ? "left" : "center",
        wrapText: true,
      };
    });

    excelRow.height = 24;
  };

  let currentRow = tier2RowNum + 1;
  let stripeIdx = 0;

  if (isAnnual) {
    // 3 Form Tahunan: 1 sheet, baris per tahun (urut kronologis ascending)
    if (visitRows.length === 0) {
      ws.mergeCells(currentRow, 1, currentRow, totalCols);
      const emptyCell = ws.getCell(currentRow, 1);
      emptyCell.value = `Belum ada riwayat ${kategoriForm} untuk warga ini.`;
      emptyCell.font = { name: "Calibri", italic: true, size: 10, color: { argb: "FF6B7280" } };
      emptyCell.alignment = { vertical: "middle", horizontal: "center" };
      for (let c = 1; c <= totalCols; c++) {
        ws.getCell(currentRow, c).border = STYLES.thinBorder;
      }
      ws.getRow(currentRow).height = 28;
      return;
    }

    for (const item of visitRows) {
      writeDataRow(currentRow, item.tahun, item, stripeIdx);
      currentRow += 1;
      stripeIdx += 1;
    }
  } else {
    // 5 Form Bulanan: 12 bulan (Januari–Desember); >1 kunjungan dalam 1 bulan ditampilkan semua berurutan
    for (let m = 1; m <= 12; m += 1) {
      const monthName = NAMA_BULAN_ID[m]!;
      const monthVisits = visitRows.filter((r) => r.bulan === m);
      if (monthVisits.length === 0) {
        writeDataRow(currentRow, monthName, null, stripeIdx);
        currentRow += 1;
        stripeIdx += 1;
      } else {
        for (const item of monthVisits) {
          writeDataRow(currentRow, monthName, item, stripeIdx);
          currentRow += 1;
          stripeIdx += 1;
        }
      }
    }
  }
}

/**
 * Membangun workbook Excel (.xlsx) riwayat hasil skrining per-individu:
 *   - 5 Form Bulanan -> 1 sheet per tahun yang memiliki data, baris Januari–Desember
 *     (jika >1 kunjungan di bulan yang sama, seluruh kunjungan ditampilkan berurutan).
 *   - 3 Form Tahunan -> 1 sheet, baris per tahun, teks pertanyaan penuh.
 */
export async function buildIndividualHasilSkriningExcelWorkbook(params: {
  wargaId: number;
  kategoriForm: string;
}): Promise<{ workbook: ExcelJS.Workbook; filename: string; totalRows: number; sheetCount: number }> {
  const kategoriForm = normalizeKategoriForm(params.kategoriForm);
  const meta = getScreeningFormMeta(kategoriForm);
  const isAnnual = isAnnualScreeningForm(kategoriForm);
  const hasTbcIndicator = meta?.hasTbcIndicator ?? false;
  const paramColumns = getScreeningFormColumns(kategoriForm);

  const records = await prisma.hasil_skrining.findMany({
    where: {
      warga_id: params.wargaId,
      kategori_form_skrining: kategoriForm,
    },
    include: {
      master_warga: true,
      riwayat_pendaftaran: {
        select: {
          waktu_selesai: true,
          waktu_daftar: true,
          sasaran_saat_daftar: true,
          rt_rw_saat_daftar: true,
          petugas_nama_snapshot: true,
        },
      },
    },
    orderBy: [{ tanggal_kunjungan: "asc" }, { id: "asc" }],
  });

  if (records.length === 0) {
    throw new Error(`Warga belum memiliki riwayat hasil skrining ${kategoriForm}.`);
  }

  const rows = records.map(mapRecordToRowItem).sort((a, b) => {
    if (a.tanggalKunjungan !== b.tanggalKunjungan) {
      return a.tanggalKunjungan.localeCompare(b.tanggalKunjungan);
    }
    const tA = a.waktuSelesai ? Date.parse(a.waktuSelesai) : Number.POSITIVE_INFINITY;
    const tB = b.waktuSelesai ? Date.parse(b.waktuSelesai) : Number.POSITIVE_INFINITY;
    const validA = Number.isFinite(tA) ? tA : Number.POSITIVE_INFINITY;
    const validB = Number.isFinite(tB) ? tB : Number.POSITIVE_INFINITY;
    if (validA !== validB) return validA - validB;
    return a.hasilSkriningId - b.hasilSkriningId;
  });

  const warga = rows[0]!.warga;
  const years = Array.from(new Set(rows.map((r) => r.tahun))).sort((a, b) => a - b);

  const now = new Date();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SIPM Posyandu Sida Mukti";
  workbook.created = now;
  workbook.modified = now;

  let sheetCount = 0;

  if (isAnnual) {
    const periodeLabel =
      years.length === 1
        ? `Tahun ${years[0]}`
        : `Semua Tahun (${years[0]}–${years[years.length - 1]})`;
    populateIndividualSheet({
      workbook,
      sheetName: "Riwayat Tahunan",
      kategoriForm,
      warga,
      periodeLabel,
      isAnnual: true,
      hasTbcIndicator,
      paramColumns,
      visitRows: rows,
    });
    sheetCount = 1;
  } else {
    for (const yr of years) {
      const yearRows = rows.filter((r) => r.tahun === yr);
      populateIndividualSheet({
        workbook,
        sheetName: `${yr}`,
        kategoriForm,
        warga,
        periodeLabel: `Tahun ${yr}`,
        isAnnual: false,
        hasTbcIndicator,
        paramColumns,
        visitRows: yearRows,
        tahunSheet: yr,
      });
      sheetCount += 1;
    }
  }

  return {
    workbook,
    filename: generateIndividualHasilSkriningFilename({
      kategoriForm,
      namaWarga: warga.nama,
      years,
    }),
    totalRows: rows.length,
    sheetCount,
  };
}
