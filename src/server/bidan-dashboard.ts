import "server-only";

import prisma from "@/lib/prisma";
import { hitungDerivedWarga, TIMEZONE_CANONICAL } from "@/lib/usia";
import { isNikSementara } from "@/lib/nik-sementara";
import {
  KATEGORI_UTAMA_PER_SASARAN,
  type SasaranIndividu,
  ALL_SASARAN_K2,
  ALL_SASARAN_K3
} from "@/lib/skrining";
import { type AturanStatusUsiaItem } from "@/lib/status-usia-config";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";
import { getWilayahOptions } from "@/server/wilayah";
import {
  DEFAULT_WILAYAH_RW_LABELS,
  extractRwCode,
  formatRwLabel,
  sortKodeWilayah,
  type WilayahOptionsPayload,
} from "@/lib/wilayah-config";
import { getTodayJakartaDateString } from "@/lib/validations/jadwal";
import {
  hari_operasional,
  kategori_aktivitas,
  jenis_ikon_status,
} from "@prisma/client";

export { ALL_SASARAN_K2, ALL_SASARAN_K3 };

export interface BidanDashboardStatistik {
  totalWarga: {
    total: number;
    k2Percent: number;
    k3Percent: number;
  };
  skriningWarga: {
    persentaseTelahSkrining: number;
    persentaseBelumSkrining: number;
    semuaWargaTelahSkrining: boolean;
    telahSkriningCount: number;
    belumSkriningCount: number;
    totalWarga: number;
  };
  wargaSehat: {
    total: number;
    k2Percent: number;
    k3Percent: number;
  };
  sasaranDirujuk: {
    total: number;
  };
}

export interface TrenKehadiranBulanan {
  bulanIndex: number; // 0-11
  bulanNama: string;  // "Jan", "Feb", ...
  k2Count: number;
  k3Count: number;
  rincianK2: Record<string, number>;
  rincianK3: Record<string, number>;
}

export interface KehadiranPerRw {
  rw: string; // "RW 01", "RW 02", ...
  k2Count: number;
  k3Count: number;
  rincianK2: Record<string, number>;
  rincianK3: Record<string, number>;
}

export interface WargaBelumSkriningItem {
  id: number;
  nik: string;
  nama: string;
  no_kk: string;
  jenis_kelamin: string;
  rt_rw: string;
  domisili: string;
  isNikSementara: boolean;
  created_at: string;
}

export interface BidanNotifikasiItem {
  id: number;
  isi_notifikasi: string;
  status_baca: boolean;
  created_at: string;
}

export interface BidanRisikoKlinisBreakdown {
  tbcPositif: number;
  risikoOtomatis: number;
  rujukManual: number;
}

export interface BidanRisikoKlinisSummary extends BidanRisikoKlinisBreakdown {
  k2: BidanRisikoKlinisBreakdown;
  k3: BidanRisikoKlinisBreakdown;
}

export interface BidanSebaranSasaranItem {
  sasaran: string;
  kategori: "K2" | "K3";
  jumlah: number;
}

export interface BidanSebaranSasaranAktif {
  total: number;
  k2Total: number;
  k3Total: number;
  k2: BidanSebaranSasaranItem[];
  k3: BidanSebaranSasaranItem[];
}

export interface BidanKualitasDataSummary {
  belumSkrining1Tahun: number;
  totalNikSementaraAktif: number;
  nikSementaraBelumSkrining?: number;
}

export interface BidanJadwalTerdekatItem {
  id: number;
  hari: string;
  tanggalIso: string;
  tanggalLabel: string;
  jamBuka: string;
  jamTutup: string;
  rw: string;
  isHariIni: boolean;
}

export interface BidanLogAktivitasRingkasItem {
  id: string;
  kategoriAktivitas: "Autentikasi" | "Data Warga" | "Sistem";
  jenisIkonStatus: "Success" | "Info" | "Warning" | "Danger";
  namaAktorSnapshot: string;
  jabatanAktorSnapshot: string;
  deskripsiAktivitas: string;
  waktuAktivitas: string;
}

export interface BidanDashboardRingkasanSekunder {
  timestamp: string;
  jadwalTerdekat: BidanJadwalTerdekatItem[];
  aktivitasTerbaru: BidanLogAktivitasRingkasItem[];
}

export interface BidanDashboardSnapshot {
  version: string;
  timestamp: string;
  namaBidan: string;
  statistik: BidanDashboardStatistik;
  trenKehadiranTahunBerjalan: TrenKehadiranBulanan[];
  kehadiranPerRwBulanBerjalan: KehadiranPerRw[];
  daftarWargaBelumSkrining: WargaBelumSkriningItem[];
  daftarRw: string[];
  wilayahOptions?: WilayahOptionsPayload;
  notifikasi: {
    unreadCount: number;
    items: BidanNotifikasiItem[];
  };
  risikoKlinisBulanBerjalan?: BidanRisikoKlinisSummary;
  sebaranSasaranAktif?: BidanSebaranSasaranAktif;
  kualitasData?: BidanKualitasDataSummary;
}

const BULAN_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
];

const BULAN_FULL_INDONESIA = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

const HARI_ENUM_LABEL_MAP: Record<hari_operasional, string> = {
  [hari_operasional.SENIN]: "Senin",
  [hari_operasional.SELASA]: "Selasa",
  [hari_operasional.RABU]: "Rabu",
  [hari_operasional.KAMIS]: "Kamis",
  [hari_operasional.JUMAT]: "Jumat",
  [hari_operasional.SABTU]: "Sabtu",
  [hari_operasional.MINGGU]: "Minggu",
};

const KATEGORI_AKTIVITAS_LABEL_MAP: Record<
  kategori_aktivitas,
  "Autentikasi" | "Data Warga" | "Sistem"
> = {
  [kategori_aktivitas.AUTENTIKASI]: "Autentikasi",
  [kategori_aktivitas.DATA_WARGA]: "Data Warga",
  [kategori_aktivitas.SISTEM]: "Sistem",
};

const JENIS_IKON_STATUS_LABEL_MAP: Record<
  jenis_ikon_status,
  "Success" | "Info" | "Warning" | "Danger"
> = {
  [jenis_ikon_status.SUCCESS]: "Success",
  [jenis_ikon_status.INFO]: "Info",
  [jenis_ikon_status.WARNING]: "Warning",
  [jenis_ikon_status.DANGER]: "Danger",
};

function formatDateIsoUtc(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDateLabelIndonesiaUtc(date: Date): string {
  const day = date.getUTCDate();
  const month = BULAN_FULL_INDONESIA[date.getUTCMonth()] ?? "";
  const year = date.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

function formatTimeHHmmUtc(timeInput: Date): string {
  const hours = String(timeInput.getUTCHours()).padStart(2, "0");
  const minutes = String(timeInput.getUTCMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function checkNikSementaraFlag(nik: string): boolean {
  return isNikSementara(nik) || nik.startsWith("TEMP-") || nik.includes("TEMP");
}

export interface InputRisikoKlinisBulanBerjalan {
  activeWargaIdSet: Set<number>;
  wargaSasaranMap: Map<number, string>;
  skriningBulanBerjalan: Array<{
    warga_id: number;
    kesimpulan_rujukan: boolean;
    indikator_tbc_positif?: boolean | null;
    payload_jawaban?: unknown;
  }>;
}

/**
 * Menghitung ringkasan risiko klinis bulan berjalan berbasis warga aktif unik
 * tanpa query database tambahan.
 */
export function hitungRisikoKlinisBulanBerjalan(
  input: InputRisikoKlinisBulanBerjalan
): BidanRisikoKlinisSummary {
  const tbcAll = new Set<number>();
  const tbcK2 = new Set<number>();
  const tbcK3 = new Set<number>();

  const risikoAll = new Set<number>();
  const risikoK2 = new Set<number>();
  const risikoK3 = new Set<number>();

  const rujukAll = new Set<number>();
  const rujukK2 = new Set<number>();
  const rujukK3 = new Set<number>();

  for (const s of input.skriningBulanBerjalan) {
    if (!input.activeWargaIdSet.has(s.warga_id)) continue;

    const sasaran = input.wargaSasaranMap.get(s.warga_id) ?? "Dewasa";
    const kategori =
      KATEGORI_UTAMA_PER_SASARAN[sasaran as SasaranIndividu] ??
      (SASARAN_K2.has(sasaran) ? "K2" : "K3");
    const isK2 = kategori === "K2";

    if (s.indikator_tbc_positif === true) {
      tbcAll.add(s.warga_id);
      if (isK2) tbcK2.add(s.warga_id);
      else tbcK3.add(s.warga_id);
    }

    if (s.kesimpulan_rujukan === true) {
      risikoAll.add(s.warga_id);
      if (isK2) risikoK2.add(s.warga_id);
      else risikoK3.add(s.warga_id);
    }

    if (isSkriningDirujuk(s.payload_jawaban)) {
      rujukAll.add(s.warga_id);
      if (isK2) rujukK2.add(s.warga_id);
      else rujukK3.add(s.warga_id);
    }
  }

  return {
    tbcPositif: tbcAll.size,
    risikoOtomatis: risikoAll.size,
    rujukManual: rujukAll.size,
    k2: {
      tbcPositif: tbcK2.size,
      risikoOtomatis: risikoK2.size,
      rujukManual: rujukK2.size,
    },
    k3: {
      tbcPositif: tbcK3.size,
      risikoOtomatis: risikoK3.size,
      rujukManual: rujukK3.size,
    },
  };
}

/**
 * Menyusun sebaran warga aktif per masing-masing sasaran individu (8 K2 dan 2 K3).
 */
export function buildSebaranSasaranAktif(
  rincianK2: Record<string, number>,
  rincianK3: Record<string, number>
): BidanSebaranSasaranAktif {
  const k2: BidanSebaranSasaranItem[] = ALL_SASARAN_K2.map((sasaran) => ({
    sasaran,
    kategori: "K2",
    jumlah: Math.max(0, rincianK2[sasaran] ?? 0),
  }));
  const k3: BidanSebaranSasaranItem[] = ALL_SASARAN_K3.map((sasaran) => ({
    sasaran,
    kategori: "K3",
    jumlah: Math.max(0, rincianK3[sasaran] ?? 0),
  }));

  const k2Total = k2.reduce((sum, item) => sum + item.jumlah, 0);
  const k3Total = k3.reduce((sum, item) => sum + item.jumlah, 0);

  return {
    total: k2Total + k3Total,
    k2Total,
    k3Total,
    k2,
    k3,
  };
}



export const CANONICAL_RW_LIST = DEFAULT_WILAYAH_RW_LABELS;

const SASARAN_K2 = new Set<string>(ALL_SASARAN_K2);

/**
 * Mengekstrak label RW dinamis ("RW 01", "RW 06", dll.) dari format penyimpanan RT/RW (contoh: "01/05" atau "RW 06").
 */
export function extractRwCanonical(rtRw: string | null | undefined): string {
  const code = extractRwCode(rtRw);
  return code ? formatRwLabel(code) : "RW 01";
}

/**
 * Menghitung indeks bulan (0–11) berdasarkan waktu canonical dalam zona waktu Asia/Jakarta (WIB).
 * Sesuai _Global/02.md §17.1 & _Spesifik/Bidan_Dashboard.md §6.4.
 */
export function getJakartaMonthIndex(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE_CANONICAL,
    month: "numeric"
  }).format(date);
  return Math.max(0, Math.min(11, parseInt(parts, 10) - 1));
}

/**
 * Menentukan Kategori Pelayanan Skrining (K2 vs K3) berdasarkan nomor antrean & sasaran.
 * Sesuai _Global/02.md §10.3:
 * Prefix "A-" adalah penanda canonical K2, sedangkan prefix "B-" adalah penanda canonical K3.
 * Didukung mapping Sasaran Individu canonical K2 vs K3 (_Global/04.md §8.1).
 */
export function resolveKategoriPelayanan(
  nomorAntrean: string | null | undefined,
  sasaran: string
): "K2" | "K3" {
  if (nomorAntrean) {
    const upper = nomorAntrean.toUpperCase().trim();
    if (upper.startsWith("A")) return "K2";
    if (upper.startsWith("B")) return "K3";
  }
  if (SASARAN_K2.has(sasaran)) {
    return "K2";
  }
  return "K3";
}

/**
 * Membuat dictionary rincian Sasaran Individu default bernilai 0 untuk seluruh sasaran K2.
 */
export function createDefaultRincianK2(): Record<string, number> {
  const r: Record<string, number> = {};
  for (const s of ALL_SASARAN_K2) {
    r[s] = 0;
  }
  return r;
}

/**
 * Membuat dictionary rincian Sasaran Individu default bernilai 0 untuk seluruh sasaran K3.
 */
export function createDefaultRincianK3(): Record<string, number> {
  const r: Record<string, number> = {};
  for (const s of ALL_SASARAN_K3) {
    r[s] = 0;
  }
  return r;
}

/**
 * Menentukan rentang tanggal resmi aplikasi (Asia/Jakarta)
 * untuk periode tahun berjalan (1 Jan - 31 Des) dan 1 bulan berjalan (§15.1 & §15.2).
 */
export function getJakartaDates(refDate: Date = new Date()): {
  now: Date;
  currentYear: number;
  currentMonth: number;
  yearStart: Date;
  yearEnd: Date;
  monthStart: Date;
  monthEnd: Date;
  calendarYearStart: Date;
  calendarYearEnd: Date;
  calendarMonthStart: Date;
  calendarMonthEnd: Date;
  oneYearAgo: Date;
} {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE_CANONICAL,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  const parts = formatter.formatToParts(refDate);
  const getPart = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? "0");
  const year = getPart("year");
  const month = getPart("month"); // 1-12

  // 1 Januari - 31 Desember tahun berjalan waktu riil WIB (UTC+7) (§3.2.2 & §15.1)
  const yearStart = new Date(`${year}-01-01T00:00:00.000+07:00`);
  const yearEnd = new Date(`${year}-12-31T23:59:59.999+07:00`);

  // 1 bulan berjalan waktu riil WIB (UTC+7) (§3.3.1, §3.4.1, & §15.2)
  const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthStr = String(month).padStart(2, "0");
  const lastDayStr = String(lastDayOfMonth).padStart(2, "0");

  const monthStart = new Date(`${year}-${monthStr}-01T00:00:00.000+07:00`);
  const monthEnd = new Date(`${year}-${monthStr}-${lastDayStr}T23:59:59.999+07:00`);
  const oneYearAgo = new Date(refDate.getTime() - 365 * 24 * 60 * 60 * 1000);

  // Batas tanggal kalender database murni (@db.Date: tanggal_pendaftaran & tanggal_kunjungan)
  // Selaras dengan modul laporan posyandu (resolveRentangTahun & resolveRentangBulan)
  const calendarYearStart = new Date(Date.UTC(year, 0, 1));
  const calendarYearEnd = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
  const calendarMonthStart = new Date(Date.UTC(year, month - 1, 1));
  const calendarMonthEnd = new Date(Date.UTC(year, month - 1, lastDayOfMonth, 23, 59, 59, 999));

  return {
    now: refDate,
    currentYear: year,
    currentMonth: month,
    yearStart,
    yearEnd,
    monthStart,
    monthEnd,
    calendarYearStart,
    calendarYearEnd,
    calendarMonthStart,
    calendarMonthEnd,
    oneYearAgo
  };
}

/**
 * Menghitung tanggal batas 1 tahun terakhir berdasarkan tanggal kalender resmi aplikasi (Asia/Jakarta).
 * Sesuai Dokumen Spesifik _Spesifik/Bidan_Dashboard.md §9.2:
 * - Batas 1 tahun terakhir dihitung berdasarkan tanggal kalender pada timezone resmi aplikasi (Asia/Jakarta).
 * - waktu_selesai yang tepat berada pada tanggal batas (pukul 00.00.00.000 WIB) masih dianggap memenuhi periode 1 tahun terakhir.
 * - Menangani 29 Februari sesuai Canonical Calendar Rule _Global/02.md §1.6.1 & §17.1.
 */
export function getOneYearAgoBoundaryJakarta(refDate: Date = new Date()): Date {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE_CANONICAL,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  const parts = formatter.formatToParts(refDate);
  const getPart = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? "0");
  const year = getPart("year");
  const month = getPart("month");
  const day = getPart("day");

  const targetYear = year - 1;
  // Handle Feb 29 normalization per Canonical Calendar Rule (_Global/02.md §1.6.1)
  let targetDay = day;
  const maxDayInMonth = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
  if (targetDay > maxDayInMonth) {
    targetDay = maxDayInMonth;
  }

  const mm = String(month).padStart(2, "0");
  const dd = String(targetDay).padStart(2, "0");
  return new Date(`${targetYear}-${mm}-${dd}T00:00:00.000+07:00`);
}

export function isSkriningDirujuk(payload: unknown): boolean {
  if (!payload) return false;
  let parsed: unknown = payload;
  if (typeof payload === "string") {
    try {
      parsed = JSON.parse(payload);
    } catch {
      return false;
    }
  }
  if (!parsed || typeof parsed !== "object") return false;
  return (parsed as Record<string, unknown>).rujuk === "Ya";
}

export interface InputStatistikDashboardBidan {
  wargaAktifList: Array<{
    id: number;
    tanggal_lahir: Date;
    status_medis?: string | null;
    jenis_kelamin: string;
  }>;
  riwayatTahunBerjalan: Array<{
    warga_id: number;
    status_antrean: string;
  }>;
  skriningBulanBerjalan: Array<{
    warga_id: number;
    kesimpulan_rujukan: boolean;
    kategori_form_skrining: string;
    payload_jawaban?: unknown;
    riwayat_pendaftaran?: {
      status_antrean: string;
    } | null;
  }>;
  pendaftaranSelesaiBulanBerjalanWargaIds?: Set<number>;
}

/**
 * Fungsi kalkulasi statistik murni (Pure domain calculation)
 * Mengimplementasikan seluruh aturan perhitungan Stat Card sesuai Dokumen Spesifik §3, §4, §15, §16.
 */
export function hitungStatistikDashboardBidan(
  input: InputStatistikDashboardBidan,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): BidanDashboardStatistik {
  // ─── 1. STAT CARD: TOTAL WARGA (§3.1, §4, §14.1, §16.1) ───────────
  // Data utama: Jumlah seluruh warga dengan status_keaktifan_warga = "Aktif"
  const totalWargaAktif = input.wargaAktifList.length;
  const activeWargaIdSet = new Set(input.wargaAktifList.map((w) => w.id));
  const wargaSasaranMap = new Map<number, SasaranIndividu>();

  let totalK2 = 0;

  for (const w of input.wargaAktifList) {
    const derived = hitungDerivedWarga(w.tanggal_lahir, null, w.status_medis, w.jenis_kelamin, aturan);
    wargaSasaranMap.set(w.id, derived.sasaran_individu);
    const kategori = KATEGORI_UTAMA_PER_SASARAN[derived.sasaran_individu] ?? "K3";
    if (kategori === "K2") {
      totalK2++;
    }
  }

  // Zero-State Persentase (§4 & §16.1):
  // Apabila totalWargaAktif === 0, jangan jalankan pembagian di latar belakang; kembalikan 0%.
  let totalWargaK2Percent = 0;
  let totalWargaK3Percent = 0;
  if (totalWargaAktif > 0) {
    totalWargaK2Percent = Math.round((totalK2 / totalWargaAktif) * 100);
    totalWargaK3Percent = 100 - totalWargaK2Percent;
  }

  // ─── 2. STAT CARD: SKRINING WARGA (§3.2, §4, §14.2, §15.1, §16.1, §16.2) ──
  // Periode: 1 Januari sampai 31 Desember tahun berjalan (§3.2.2)
  // Kriteria: status_antrean = "Selesai", deduplikasi warga_id, numerator & denominator warga aktif (§3.2.3)
  const wargaTelahSkriningIdSet = new Set<number>();
  for (const r of input.riwayatTahunBerjalan) {
    const status = (r.status_antrean || "").toUpperCase();
    if (status === "SELESAI" && activeWargaIdSet.has(r.warga_id)) {
      wargaTelahSkriningIdSet.add(r.warga_id);
    }
  }

  const telahSkriningCount = wargaTelahSkriningIdSet.size;
  const belumSkriningCount = Math.max(0, totalWargaAktif - telahSkriningCount);

  let persentaseTelahSkrining = 0;
  let persentaseBelumSkrining = 0;
  let semuaWargaTelahSkrining = false;

  if (totalWargaAktif > 0) {
    persentaseTelahSkrining = Math.min(100, Math.round((telahSkriningCount / totalWargaAktif) * 100));
    persentaseBelumSkrining = Math.max(0, 100 - persentaseTelahSkrining);
    // Kondisi seluruh warga telah melakukan skrining (§3.2.5 & §16.2)
    // Hanya boleh diterapkan apabila sistem terlebih dahulu memvalidasi Total Warga > 0
    semuaWargaTelahSkrining = telahSkriningCount >= totalWargaAktif;
  }

  // ─── 4. STAT CARD: SASARAN DIRUJUK (§3.4, §14.3, §15.2) ───────────
  // Periode: 1 bulan berjalan (§3.4.1)
  // Kategori data: K2 dan K3 (§3.4.2)
  // Kriteria: Berdasarkan pilihan kader pada choice chip (payload_jawaban.rujuk === "Ya"), deduplikasi warga_id (§3.4.3)
  const dirujukWargaIds = new Set<number>();
  for (const s of input.skriningBulanBerjalan) {
    if (activeWargaIdSet.has(s.warga_id) && isSkriningDirujuk(s.payload_jawaban)) {
      dirujukWargaIds.add(s.warga_id);
    }
  }
  const totalSasaranDirujuk = dirujukWargaIds.size;

  // ─── 3. STAT CARD: WARGA SEHAT (§3.3, §4, §15.2, §16.1) ───────────
  // Periode: 1 bulan berjalan berdasarkan hasil_skrining.tanggal_kunjungan (§3.3.1)
  // Definisi Warga Sehat (§3.3.2):
  // 1. Telah menyelesaikan seluruh rangkaian skrining yang Wajib dan Eligible
  //    (memiliki minimal 1 form dan kunjungan pendaftaran Selesai di bulan berjalan).
  // 2. Warga yang dirujuk (rujuk === "Ya") dipastikan BUKAN warga sehat.
  // 3. Warga yang tidak dirujuk (rujuk === "Tidak") namun memiliki indikator fisik merah (kesimpulan_rujukan = TRUE)
  //    tetap TIDAK dihitung sebagai warga sehat karena kondisi kesehatannya berisiko.
  // 4. Seluruh indikator klinis harus hijau (kesimpulan_rujukan = FALSE) DAN tidak dirujuk.
  // 5. Deduplikasi pada level warga_id.
  const skriningPerWargaMap = new Map<number, Array<{
    kesimpulan_rujukan: boolean;
    kategori_form_skrining: string;
    payload_jawaban?: unknown;
    status_antrean?: string;
  }>>();

  for (const s of input.skriningBulanBerjalan) {
    if (!activeWargaIdSet.has(s.warga_id)) continue;
    if (!skriningPerWargaMap.has(s.warga_id)) {
      skriningPerWargaMap.set(s.warga_id, []);
    }
    skriningPerWargaMap.get(s.warga_id)!.push({
      kesimpulan_rujukan: s.kesimpulan_rujukan,
      kategori_form_skrining: s.kategori_form_skrining,
      payload_jawaban: s.payload_jawaban,
      status_antrean: s.riwayat_pendaftaran?.status_antrean
    });
  }

  const sehatWargaIds = new Set<number>();
  let sehatK2Count = 0;

  for (const [wId, items] of skriningPerWargaMap.entries()) {
    // Warga yang dirujuk tidak boleh dikategorikan sebagai Warga Sehat
    if (dirujukWargaIds.has(wId)) continue;
    if (items.some((it) => isSkriningDirujuk(it.payload_jawaban))) continue;

    // Wajib memiliki minimal satu Jenis Form Skrining Wajib & Eligible di bulan berjalan
    if (items.length === 0) continue;

    // Seluruh hasil skrining di bulan berjalan harus berstatus kesimpulan_rujukan = FALSE
    // (indikator fisik harus hijau semua; jika ada indikator merah meski tidak dirujuk, bukan Warga Sehat)
    const allTidakWajibRujuk = items.every((it) => it.kesimpulan_rujukan === false);
    if (!allTidakWajibRujuk) continue;

    // Harus menyelesaikan seluruh rangkaian pendaftaran (kunjungan berstatus Selesai)
    const hasCompletedVisit = input.pendaftaranSelesaiBulanBerjalanWargaIds
      ? input.pendaftaranSelesaiBulanBerjalanWargaIds.has(wId)
      : items.some((it) => (it.status_antrean || "").toUpperCase() === "SELESAI");

    if (!hasCompletedVisit) continue;

    sehatWargaIds.add(wId);

    // Alokasi ke satu Kategori Pelayanan Skrining canonical (§3.3.3)
    const sasaran = wargaSasaranMap.get(wId) ?? "Dewasa";
    const kategoriUtama = KATEGORI_UTAMA_PER_SASARAN[sasaran] ?? "K3";
    if (kategoriUtama === "K2") {
      sehatK2Count++;
    }
  }

  const totalWargaSehat = sehatWargaIds.size;

  // Zero-State Persentase (§4 & §16.1):
  // Apabila Total Warga Sehat === 0, jangan jalankan pembagian di latar belakang; kembalikan 0%.
  // Total persentase K2 dan K3 wajib sama dengan 100% apabila Total Warga Sehat > 0 (§3.3.3).
  let wargaSehatK2Percent = 0;
  let wargaSehatK3Percent = 0;
  if (totalWargaSehat > 0) {
    wargaSehatK2Percent = Math.round((sehatK2Count / totalWargaSehat) * 100);
    wargaSehatK3Percent = 100 - wargaSehatK2Percent;
  }

  return {
    totalWarga: {
      total: totalWargaAktif,
      k2Percent: totalWargaK2Percent,
      k3Percent: totalWargaK3Percent
    },
    skriningWarga: {
      persentaseTelahSkrining,
      persentaseBelumSkrining,
      semuaWargaTelahSkrining,
      telahSkriningCount,
      belumSkriningCount,
      totalWarga: totalWargaAktif
    },
    wargaSehat: {
      total: totalWargaSehat,
      k2Percent: wargaSehatK2Percent,
      k3Percent: wargaSehatK3Percent
    },
    sasaranDirujuk: {
      total: totalSasaranDirujuk
    }
  };
}

/**
 * Mengambil snapshot data lengkap Dashboard Bidan
 */
export async function getBidanDashboardSnapshot(): Promise<BidanDashboardSnapshot> {
  const {
    yearStart,
    yearEnd,
    monthStart,
    monthEnd,
    calendarYearStart,
    calendarYearEnd,
    calendarMonthStart,
    calendarMonthEnd
  } = getJakartaDates();

  // 1. Ambil seluruh data master_warga aktif
  const wargaAktifList = await prisma.master_warga.findMany({
    where: {
      status_keaktifan_warga: "AKTIF"
    },
    select: {
      id: true,
      nik: true,
      nama: true,
      no_kk: true,
      jenis_kelamin: true,
      tanggal_lahir: true,
      rt_rw: true,
      domisili: true,
      status_medis: true,
      created_at: true
    }
  });

  const aturanAktif = await getAturanStatusUsiaAktif();

  const wargaSasaranMap = new Map<number, string>();
  const activeWargaIdSet = new Set<number>();
  const rincianK2Aktif = createDefaultRincianK2();
  const rincianK3Aktif = createDefaultRincianK3();
  let totalNikSementaraAktif = 0;

  for (const w of wargaAktifList) {
    activeWargaIdSet.add(w.id);
    const derived = hitungDerivedWarga(w.tanggal_lahir, null, w.status_medis, w.jenis_kelamin, aturanAktif);
    wargaSasaranMap.set(w.id, derived.sasaran_individu);

    const kategori = KATEGORI_UTAMA_PER_SASARAN[derived.sasaran_individu] ?? "K3";
    if (kategori === "K2") {
      rincianK2Aktif[derived.sasaran_individu] = (rincianK2Aktif[derived.sasaran_individu] ?? 0) + 1;
    } else {
      rincianK3Aktif[derived.sasaran_individu] = (rincianK3Aktif[derived.sasaran_individu] ?? 0) + 1;
    }

    if (checkNikSementaraFlag(w.nik)) {
      totalNikSementaraAktif++;
    }
  }

  const sebaranSasaranAktif = buildSebaranSasaranAktif(rincianK2Aktif, rincianK3Aktif);

  // 2. Ambil riwayat pendaftaran selesai di tahun berjalan
  // §6.4: hanya status_antrean = "Selesai" yang dihitung sebagai kehadiran
  // Field tanggal/waktu canonical untuk tren bulanan adalah waktu_daftar
  const riwayatTahunBerjalan = await prisma.riwayat_pendaftaran.findMany({
    where: {
      status_antrean: "SELESAI",
      OR: [
        {
          waktu_daftar: {
            gte: yearStart,
            lte: yearEnd
          }
        },
        {
          tanggal_pendaftaran: {
            gte: calendarYearStart,
            lte: calendarYearEnd
          }
        }
      ]
    },
    select: {
      id: true,
      warga_id: true,
      nomor_antrean: true,
      status_antrean: true,
      waktu_daftar: true,
      rt_rw_saat_daftar: true,
      sasaran_saat_daftar: true
    }
  });

  // 3. Ambil riwayat pendaftaran selesai di bulan berjalan
  const riwayatBulanBerjalan = await prisma.riwayat_pendaftaran.findMany({
    where: {
      status_antrean: "SELESAI",
      OR: [
        {
          waktu_daftar: {
            gte: monthStart,
            lte: monthEnd
          }
        },
        {
          tanggal_pendaftaran: {
            gte: calendarMonthStart,
            lte: calendarMonthEnd
          }
        }
      ]
    },
    select: {
      id: true,
      warga_id: true,
      nomor_antrean: true,
      status_antrean: true,
      waktu_daftar: true,
      rt_rw_saat_daftar: true,
      sasaran_saat_daftar: true
    }
  });

  const pendaftaranSelesaiBulanBerjalanWargaIds = new Set(
    riwayatBulanBerjalan.map((r) => r.warga_id)
  );

  // 4. Warga Sehat & Sasaran Dirujuk bulan berjalan
  const skriningBulanBerjalan = await prisma.hasil_skrining.findMany({
    where: {
      tanggal_kunjungan: {
        gte: calendarMonthStart,
        lte: calendarMonthEnd
      }
    },
    select: {
      warga_id: true,
      kesimpulan_rujukan: true,
      indikator_tbc_positif: true,
      kategori_form_skrining: true,
      payload_jawaban: true,
      riwayat_pendaftaran: {
        select: {
          status_antrean: true
        }
      }
    }
  });

  // Hitung 4 Stat Card secara deterministik sesuai aturan spesifikasi
  const statistik = hitungStatistikDashboardBidan({
    wargaAktifList,
    riwayatTahunBerjalan,
    skriningBulanBerjalan,
    pendaftaranSelesaiBulanBerjalanWargaIds
  }, aturanAktif);

  // Hitung ringkasan risiko klinis bulan berjalan tanpa query tambahan
  const risikoKlinisBulanBerjalan = hitungRisikoKlinisBulanBerjalan({
    activeWargaIdSet,
    wargaSasaranMap,
    skriningBulanBerjalan,
  });


  // 4. Grafik Tren Kehadiran Tahun Berjalan (12 bulan) (§6 & §8.1)
  const trenKehadiranTahunBerjalan: TrenKehadiranBulanan[] = BULAN_NAMES.map((name, index) => ({
    bulanIndex: index,
    bulanNama: name,
    k2Count: 0,
    k3Count: 0,
    rincianK2: createDefaultRincianK2(),
    rincianK3: createDefaultRincianK3()
  }));

  for (const r of riwayatTahunBerjalan) {
    if (r.status_antrean !== "SELESAI") continue; // §6.4: hanya status_antrean = "Selesai"
    const monthIdx = getJakartaMonthIndex(new Date(r.waktu_daftar));
    const bucket = trenKehadiranTahunBerjalan[monthIdx];
    if (!bucket) continue;

    const sasaran = r.sasaran_saat_daftar || wargaSasaranMap.get(r.warga_id) || "Dewasa";
    const kategori = resolveKategoriPelayanan(r.nomor_antrean, sasaran);

    if (kategori === "K2") {
      bucket.k2Count++;
      bucket.rincianK2[sasaran] = (bucket.rincianK2[sasaran] ?? 0) + 1;
    } else {
      bucket.k3Count++;
      bucket.rincianK3[sasaran] = (bucket.rincianK3[sasaran] ?? 0) + 1;
    }
  }

  // 5. Grafik Kehadiran Berdasarkan RW Bulan Berjalan (menggunakan master wilayah dinamis)
  const wilayahOptions = await getWilayahOptions({ includeHistorical: false });
  const activeRwCodesSorted = sortKodeWilayah(
    wilayahOptions.active_rw_codes.length > 0
      ? wilayahOptions.active_rw_codes
      : CANONICAL_RW_LIST.map((r) => r.replace(/\D/g, "").padStart(2, "0")),
  );
  const dynamicRwLabels = activeRwCodesSorted.map((code) => formatRwLabel(code));

  const rwMap = new Map<string, {
    k2Count: number;
    k3Count: number;
    rincianK2: Record<string, number>;
    rincianK3: Record<string, number>;
  }>();

  for (const rw of dynamicRwLabels) {
    rwMap.set(rw, {
      k2Count: 0,
      k3Count: 0,
      rincianK2: createDefaultRincianK2(),
      rincianK3: createDefaultRincianK3()
    });
  }

  for (const r of riwayatBulanBerjalan) {
    if (r.status_antrean !== "SELESAI") continue; // §6.4: hanya status_antrean = "Selesai"
    // §7.2: Pengelompokan RW untuk histori kehadiran wajib menggunakan riwayat_pendaftaran.rt_rw_saat_daftar
    const rwCode = extractRwCode(r.rt_rw_saat_daftar);
    if (!rwCode) continue;
    const rwKey = formatRwLabel(rwCode);
    let rwItem = rwMap.get(rwKey);
    if (!rwItem) {
      rwItem = {
        k2Count: 0,
        k3Count: 0,
        rincianK2: createDefaultRincianK2(),
        rincianK3: createDefaultRincianK3()
      };
      rwMap.set(rwKey, rwItem);
    }
    const sasaran = r.sasaran_saat_daftar || wargaSasaranMap.get(r.warga_id) || "Dewasa";
    const kategori = resolveKategoriPelayanan(r.nomor_antrean, sasaran);

    if (kategori === "K2") {
      rwItem.k2Count++;
      rwItem.rincianK2[sasaran] = (rwItem.rincianK2[sasaran] ?? 0) + 1;
    } else {
      rwItem.k3Count++;
      rwItem.rincianK3[sasaran] = (rwItem.rincianK3[sasaran] ?? 0) + 1;
    }
  }

  const kehadiranPerRwBulanBerjalan: KehadiranPerRw[] = Array.from(rwMap.entries())
    .sort((a, b) => {
      const na = Number.parseInt(a[0].replace(/\D/g, ""), 10);
      const nb = Number.parseInt(b[0].replace(/\D/g, ""), 10);
      if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
      return a[0].localeCompare(b[0], "id");
    })
    .map(([rw, data]) => ({
      rw,
      k2Count: data.k2Count,
      k3Count: data.k3Count,
      rincianK2: data.rincianK2,
      rincianK3: data.rincianK3
    }));

  // 6. Daftar Warga Belum Melakukan Skrining dalam 1 Tahun Terakhir (§9, §9.2, §9.2.1, §9.2.2)
  // Batas 1 tahun terakhir dihitung berdasarkan tanggal kalender Asia/Jakarta (§9.2)
  // Kriteria riwayat valid (§9.2.1): status_antrean = "SELESAI" dan waktu_selesai valid (not null)
  const oneYearBoundary = getOneYearAgoBoundaryJakarta(new Date());

  const riwayat1TahunTerakhir = await prisma.riwayat_pendaftaran.findMany({
    where: {
      status_antrean: "SELESAI",
      waktu_selesai: {
        not: null,
        gte: oneYearBoundary
      }
    },
    select: {
      warga_id: true
    }
  });

  const wargaPernahSkrining1TahunSet = new Set(riwayat1TahunTerakhir.map((r) => r.warga_id));

  const daftarWargaBelumSkrining: WargaBelumSkriningItem[] = wargaAktifList
    .filter((w) => !wargaPernahSkrining1TahunSet.has(w.id))
    .map((w) => ({
      id: w.id,
      nik: w.nik,
      nama: w.nama,
      no_kk: w.no_kk || "",
      jenis_kelamin: w.jenis_kelamin,
      rt_rw: w.rt_rw || "-",
      domisili: w.domisili === "WARGA_LUAR" ? "Warga Luar" : "Warga Asli",
      isNikSementara: checkNikSementaraFlag(w.nik),
      created_at: w.created_at ? w.created_at.toISOString() : new Date().toISOString()
    }));

  const kualitasData: BidanKualitasDataSummary = {
    belumSkrining1Tahun: daftarWargaBelumSkrining.length,
    totalNikSementaraAktif,
    nikSementaraBelumSkrining: daftarWargaBelumSkrining.filter((w) => w.isNikSementara).length,
  };

  // 7. Data Notifikasi untuk Modul Bidan (§2.3)
  let notifikasiItems: BidanNotifikasiItem[] = [];
  let unreadCount = 0;

  try {
    const rawNotif = await prisma.notifikasi.findMany({
      where: {
        akun_modul: {
          nama_modul: "Bidan",
        },
      },
      orderBy: {
        created_at: "desc",
      },
      take: 20,
    });

    if (rawNotif.length > 0) {
      notifikasiItems = rawNotif.map((row) => ({
        id: row.id,
        isi_notifikasi: row.isi_notifikasi,
        status_baca: Boolean(row.status_baca),
        created_at: row.created_at.toISOString(),
      }));
      unreadCount = notifikasiItems.filter((item) => !item.status_baca).length;
    }
  } catch (err) {
    console.warn("Error fetching notifikasi:", err);
  }

  let namaBidan = "Bidan Desa Sida Mukti";
  try {
    const bidanRec = await prisma.bidan.findFirst({
      select: { nama_bidan: true },
      orderBy: { id: "asc" }
    });
    if (bidanRec?.nama_bidan) {
      namaBidan = bidanRec.nama_bidan;
    }
  } catch (err) {
    console.warn("Error fetching bidan name:", err);
  }

  const nowJakarta = new Date();
  const timestampStr = nowJakarta.toISOString();
  const version = `${Date.now()}`;

  return {
    version,
    timestamp: timestampStr,
    namaBidan,
    statistik,
    trenKehadiranTahunBerjalan,
    kehadiranPerRwBulanBerjalan,
    daftarWargaBelumSkrining,
    daftarRw: dynamicRwLabels,
    wilayahOptions,
    notifikasi: {
      unreadCount,
      items: notifikasiItems,
    },
    risikoKlinisBulanBerjalan,
    sebaranSasaranAktif,
    kualitasData,
  };
}

/**
 * Mengambil ringkasan sekunder read-only untuk Dashboard Bidan:
 * - Maksimal 3 jadwal posyandu terdekat (tanggal >= hari ini zona Asia/Jakarta, TANPA auto-delete)
 * - 5 catatan log_aktivitas terbaru (id BigInt dikonversi ke string agar aman serialisasi JSON)
 */
export async function getBidanDashboardRingkasanSekunder(): Promise<BidanDashboardRingkasanSekunder> {
  const todayJakarta = getTodayJakartaDateString();
  const todayDateUtc = new Date(`${todayJakarta}T00:00:00.000Z`);

  const [rawJadwal, rawLogs] = await Promise.all([
    prisma.jadwal_posyandu.findMany({
      where: {
        tanggal: {
          gte: todayDateUtc,
        },
      },
      orderBy: [
        { tanggal: "asc" },
        { jam_buka: "asc" },
        { created_at: "asc" },
      ],
      take: 3,
      select: {
        id: true,
        hari: true,
        tanggal: true,
        jam_buka: true,
        jam_tutup: true,
        rw: true,
      },
    }),
    prisma.log_aktivitas.findMany({
      orderBy: [
        { waktu_aktivitas: "desc" },
        { id: "desc" },
      ],
      take: 5,
      select: {
        id: true,
        kategori_aktivitas: true,
        jenis_ikon_status: true,
        nama_aktor_snapshot: true,
        jabatan_aktor_snapshot: true,
        deskripsi_aktivitas: true,
        waktu_aktivitas: true,
      },
    }),
  ]);

  const jadwalTerdekat: BidanJadwalTerdekatItem[] = rawJadwal.map((row) => {
    const tanggalIso = formatDateIsoUtc(row.tanggal);
    const trimmedRw = (row.rw ?? "").trim();
    const rwDisplay = /^\d{1,2}$/.test(trimmedRw)
      ? formatRwLabel(trimmedRw.padStart(2, "0"))
      : trimmedRw || "-";

    return {
      id: row.id,
      hari: HARI_ENUM_LABEL_MAP[row.hari] ?? String(row.hari),
      tanggalIso,
      tanggalLabel: formatDateLabelIndonesiaUtc(row.tanggal),
      jamBuka: formatTimeHHmmUtc(row.jam_buka),
      jamTutup: formatTimeHHmmUtc(row.jam_tutup),
      rw: rwDisplay,
      isHariIni: tanggalIso === todayJakarta,
    };
  });

  const aktivitasTerbaru: BidanLogAktivitasRingkasItem[] = rawLogs.map((row) => ({
    id: row.id.toString(),
    kategoriAktivitas: KATEGORI_AKTIVITAS_LABEL_MAP[row.kategori_aktivitas] ?? "Sistem",
    jenisIkonStatus: JENIS_IKON_STATUS_LABEL_MAP[row.jenis_ikon_status] ?? "Info",
    namaAktorSnapshot: row.nama_aktor_snapshot,
    jabatanAktorSnapshot: row.jabatan_aktor_snapshot,
    deskripsiAktivitas: row.deskripsi_aktivitas,
    waktuAktivitas: row.waktu_aktivitas.toISOString(),
  }));

  return {
    timestamp: new Date().toISOString(),
    jadwalTerdekat,
    aktivitasTerbaru,
  };
}

/**
 * Memperbarui status baca notifikasi menjadi TRUE ketika dilihat oleh Bidan (§2.3.2)
 */
export async function markBidanNotificationsAsRead(): Promise<void> {
  try {
    const bidanAcc = await prisma.akun_modul.findUnique({
      where: { nama_modul: "Bidan" },
      select: { id: true },
    });
    if (bidanAcc) {
      await prisma.notifikasi.updateMany({
        where: {
          akun_modul_id: bidanAcc.id,
          status_baca: false,
        },
        data: {
          status_baca: true,
        },
      });
    }
  } catch (err) {
    console.warn("Failed to mark notifications as read:", err);
  }
}

/**
 * Menghapus seluruh notifikasi untuk Modul Bidan
 */
export async function deleteAllBidanNotifications(): Promise<void> {
  try {
    const bidanAcc = await prisma.akun_modul.findUnique({
      where: { nama_modul: "Bidan" },
      select: { id: true },
    });
    if (bidanAcc) {
      await prisma.notifikasi.deleteMany({
        where: {
          akun_modul_id: bidanAcc.id,
        },
      });
    }
  } catch (err) {
    console.warn("Failed to delete notifications:", err);
    throw err;
  }
}

