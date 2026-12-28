import "server-only";

import { randomUUID } from "node:crypto";
import prisma from "@/lib/prisma";
import {
  formasiPenugasanSchema,
  simpanRevisiRollingSchema,
  URUTAN_SLOT_PENUGASAN,
  type FormasiPenugasanInput,
  type SimpanRevisiRollingInput,
  type SlotPenugasanCanonical,
} from "@/lib/validations/kader";
import {
  extractRwCode,
  formatRwLabel,
  normalizeRwFilterValue,
  sortKodeWilayah,
} from "@/lib/wilayah-config";
import { type Prisma, type tugas_kader, status_keaktifan_kader } from "@prisma/client";
import { buildExactRwFieldFilter } from "@/server/wilayah";

/**
 * Mapping dua arah antara string label UI canonical dan Prisma tugas_kader enum.
 */
export const TUGAS_LABEL_TO_ENUM: Record<string, tugas_kader> = {
  "Meja Pendaftaran": "MEJA_PENDAFTARAN" as tugas_kader,
  "Meja Kluster 2": "MEJA_KLUSTER_2" as tugas_kader,
  "Meja Kluster 3": "MEJA_KLUSTER_3" as tugas_kader,
  "Pemeriksaan 1": "PEMERIKSAAN_1" as tugas_kader,
  "Pemeriksaan 2": "PEMERIKSAAN_2" as tugas_kader,
  "Status Cadangan": "STATUS_CADANGAN" as tugas_kader,
  MEJA_PENDAFTARAN: "MEJA_PENDAFTARAN" as tugas_kader,
  MEJA_KLUSTER_2: "MEJA_KLUSTER_2" as tugas_kader,
  MEJA_KLUSTER_3: "MEJA_KLUSTER_3" as tugas_kader,
  PEMERIKSAAN_1: "PEMERIKSAAN_1" as tugas_kader,
  PEMERIKSAAN_2: "PEMERIKSAAN_2" as tugas_kader,
  STATUS_CADANGAN: "STATUS_CADANGAN" as tugas_kader,
};

export const TUGAS_ENUM_TO_LABEL: Record<string, SlotPenugasanCanonical> = {
  MEJA_PENDAFTARAN: "Meja Pendaftaran",
  MEJA_KLUSTER_2: "Meja Kluster 2",
  MEJA_KLUSTER_3: "Meja Kluster 3",
  PEMERIKSAAN_1: "Pemeriksaan 1",
  PEMERIKSAAN_2: "Pemeriksaan 2",
  STATUS_CADANGAN: "Status Cadangan",
};

export interface PenugasanKaderItem {
  id: number;
  formasi_id?: string | null;
  rw_snapshot?: string | null;
  sumber_formasi?: string | null;
  kader_id: number | null;
  nama_kader_snapshot: string;
  tugas: SlotPenugasanCanonical;
  tugas_enum: tugas_kader;
  created_at: Date;
  kader?: {
    id: number;
    nik: string | null;
    nama_kader: string;
    rt_rw: string;
    jabatan: string;
    foto_profil: string | null;
    status_keaktifan_kader: status_keaktifan_kader;
  } | null;
}

export type ArsipSumberFilter = "SEMUA" | "ROLLING" | "REVISI";
export type ArsipSumberFormasi = "ROLLING" | "REVISI" | null;
export type ArsipStatusKader = "AKTIF" | "NONAKTIF" | "TERHAPUS" | "KOSONG";

export interface ArsipFormasiQueryParams {
  q?: string;
  rw?: string;
  sumber?: ArsipSumberFilter;
  startDate?: string;
  endDate?: string;
  onlyLatestPerDay?: boolean;
  limit?: number;
  offset?: number;
}

export interface ArsipFormasiSlotItem {
  id: number;
  kader_id: number | null;
  nama_kader_snapshot: string;
  nama_kader_terkini: string | null;
  tugas: SlotPenugasanCanonical;
  status_kader: ArsipStatusKader;
  rt_rw: string | null;
  rw_kader: string | null;
  is_lintas_rw: boolean;
}

export interface ArsipFormasiGroup {
  groupKey: string;
  formasi_id: string | null;
  created_at: string;
  tanggalWib: string;
  jamWib: string;
  waktuWibLengkap: string;
  rw_snapshot: string | null;
  sumber_formasi: ArsipSumberFormasi;
  campuranRw: boolean;
  rw_terdeteksi_kader: string[];
  rw_filter_fallback: boolean;
  isVersiAkhirHari: boolean;
  isHariIni: boolean;
  urutanPadaHari: number;
  totalFormasiHari: number;
  jumlahSlot: number;
  jumlahTerisi: number;
  jumlahKosong: number;
  jumlahNonaktif: number;
  jumlahTerhapus: number;
  slots: ArsipFormasiSlotItem[];
}

export interface ArsipFormasiGroupedResult {
  items: ArsipFormasiGroup[];
  total: number;
  hasMore: boolean;
  offset: number;
  limit: number;
  availableRw: string[];
  hasActiveToday: boolean;
  filters: {
    q: string;
    rw: string;
    sumber: ArsipSumberFilter;
    startDate: string;
    endDate: string;
    onlyLatestPerDay: boolean;
  };
}

const JAKARTA_TIME_ZONE = "Asia/Jakarta";
const DATE_YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_ARSIP_LIMIT = 8;
const MAX_ARSIP_LIMIT = 50;
const MAX_ARSIP_OFFSET = 10_000;

/**
 * Menormalisasi parameter RW menjadi label snapshot canonical ("RW 01") atau null.
 */
function normalizeRwSnapshot(rw?: string | null): string | null {
  const rwCode = normalizeRwFilterValue(rw);
  if (!rwCode) return null;
  return formatRwLabel(rwCode).slice(0, 20);
}

/**
 * Validasi tanggal kalender riil dalam format YYYY-MM-DD.
 */
function isValidCalendarYmd(value: string): boolean {
  if (!DATE_YMD_REGEX.test(value)) return false;
  const parts = value.split("-");
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    return false;
  }
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

function formatWibDateYmd(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: JAKARTA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function formatWibTimeLabel(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: JAKARTA_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${hour}:${minute} WIB`;
}

function formatWibFullLabel(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: JAKARTA_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    hourCycle: "h23",
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${pick("day")}/${pick("month")}/${pick("year")} ${pick("hour")}:${pick("minute")}:${pick("second")} WIB`;
}

function parseWibDayBounds(ymd: string): { start: Date; end: Date } {
  return {
    start: new Date(`${ymd}T00:00:00.000+07:00`),
    end: new Date(`${ymd}T23:59:59.999+07:00`),
  };
}

function normalizeSumberFormasi(value?: string | null): ArsipSumberFormasi {
  if (!value) return null;
  const upper = value.trim().toUpperCase();
  if (upper === "ROLLING") return "ROLLING";
  if (upper === "REVISI") return "REVISI";
  return null;
}

function getArsipGroupKey(row: {
  formasi_id: string | null;
  created_at: Date;
}): string {
  return row.formasi_id ?? row.created_at.toISOString();
}

/**
 * Bobot urutan slot untuk pengurutan canonical (§3.3, §3.4).
 */
function getSlotWeight(tugas: string): number {
  const label = TUGAS_ENUM_TO_LABEL[tugas] || tugas;
  const idx = URUTAN_SLOT_PENUGASAN.indexOf(label as SlotPenugasanCanonical);
  return idx >= 0 ? idx : 999;
}

/**
 * Mengecek apakah timestamp tertentu berada pada tanggal kalender hari ini
 * berdasarkan zona waktu operasional (Asia/Jakarta).
 */
export function isHariIniJakarta(date: Date, now = new Date()): boolean {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date) === formatter.format(now);
}

/**
 * Mendapatkan Jadwal Resmi Aktif (Formasi Terakhir Hari Ini) (§3.8, _Global/02.md §7.4).
 *
 * Sesuai Dokumen Spesifik §3.11 dan _Global/02.md §7.4:
 * - Formasi aktif adalah formasi resmi yang berhasil disimpan untuk hari operasional berjalan (hari ini di Asia/Jakarta).
 * - Seluruh record yang memiliki created_at sama merupakan satu kesatuan formasi.
 * - Formasi dari hari/kegiatan sebelumnya dianggap sebagai arsip lampau dan dikembalikan kosong ([]),
 *   sehingga antarmuka kembali ke kondisi awal (empty state §3.14).
 * - Dikembalikan terurut canonical: Meja Pendaftaran -> Kluster 2 -> Kluster 3 ->
 *   Pemeriksaan 1 -> Pemeriksaan 2 -> Status Cadangan.
 */
export async function getFormasiAktif(): Promise<PenugasanKaderItem[]> {
  const formasiTerbaru = await prisma.riwayat_penugasan.findFirst({
    orderBy: { created_at: "desc" },
    select: { created_at: true },
  });

  if (!formasiTerbaru) {
    return [];
  }

  // Jika formasi terbaru bukan dari hari operasional hari ini (Asia/Jakarta),
  // formasi tersebut adalah arsip lampau dan bukan formasi aktif hari ini.
  if (!isHariIniJakarta(formasiTerbaru.created_at)) {
    return [];
  }

  const records = await prisma.riwayat_penugasan.findMany({
    where: {
      created_at: formasiTerbaru.created_at,
    },
    include: {
      kader: {
        select: {
          id: true,
          nik: true,
          nama_kader: true,
          rt_rw: true,
          jabatan: true,
          foto_profil: true,
          status_keaktifan_kader: true,
        },
      },
    },
    orderBy: { id: "asc" },
  });

  // Sort canonical berdasarkan urutan slot (§3.3, §3.4)
  const sorted = records.sort((a, b) => {
    const wA = getSlotWeight(a.tugas);
    const wB = getSlotWeight(b.tugas);
    if (wA !== wB) return wA - wB;
    return a.id - b.id;
  });

  return sorted.map((r) => ({
    id: r.id,
    formasi_id: r.formasi_id ?? null,
    rw_snapshot: r.rw_snapshot ?? null,
    sumber_formasi: r.sumber_formasi ?? null,
    kader_id: r.kader_id,
    nama_kader_snapshot: r.nama_kader_snapshot,
    tugas: (TUGAS_ENUM_TO_LABEL[r.tugas] || r.tugas) as SlotPenugasanCanonical,
    tugas_enum: r.tugas,
    created_at: r.created_at,
    kader: r.kader,
  }));
}

/**
 * Mengambil formasi penugasan terakhir dari database (tanpa batasan hari ini),
 * digunakan sebagai titik acuan urutan rotasi sekuensial (+1 langkah) (§3.2).
 */
export async function getFormasiAcuanTerakhir(
  rw?: string
): Promise<PenugasanKaderItem[]> {
  let whereClause: Prisma.riwayat_penugasanWhereInput = {};
  const rwFilter = buildExactRwFieldFilter("rt_rw", rw);
  if (rwFilter) {
    whereClause = {
      kader: rwFilter as Prisma.kaderWhereInput,
    };
  }

  const formasiTerbaru = await prisma.riwayat_penugasan.findFirst({
    where: whereClause,
    orderBy: { created_at: "desc" },
    select: { created_at: true },
  });

  if (!formasiTerbaru) {
    return [];
  }

  const records = await prisma.riwayat_penugasan.findMany({
    where: {
      created_at: formasiTerbaru.created_at,
    },
    include: {
      kader: {
        select: {
          id: true,
          nik: true,
          nama_kader: true,
          rt_rw: true,
          jabatan: true,
          foto_profil: true,
          status_keaktifan_kader: true,
        },
      },
    },
    orderBy: { id: "asc" },
  });

  const sorted = records.sort((a, b) => {
    const wA = getSlotWeight(a.tugas);
    const wB = getSlotWeight(b.tugas);
    if (wA !== wB) return wA - wB;
    return a.id - b.id;
  });

  return sorted.map((r) => ({
    id: r.id,
    formasi_id: r.formasi_id ?? null,
    rw_snapshot: r.rw_snapshot ?? null,
    sumber_formasi: r.sumber_formasi ?? null,
    kader_id: r.kader_id,
    nama_kader_snapshot: r.nama_kader_snapshot,
    tugas: (TUGAS_ENUM_TO_LABEL[r.tugas] || r.tugas) as SlotPenugasanCanonical,
    tugas_enum: r.tugas,
    created_at: r.created_at,
    kader: r.kader,
  }));
}

/**
 * Mengambil Arsip Formasi Lampau (§3.13).
 */
export async function getArsipFormasi() {
  const formasiTerbaru = await prisma.riwayat_penugasan.findFirst({
    orderBy: { created_at: "desc" },
    select: { created_at: true },
  });

  if (!formasiTerbaru) {
    return [];
  }

  const isFormasiTerbaruHariIni = isHariIniJakarta(formasiTerbaru.created_at);

  const whereClause = isFormasiTerbaruHariIni
    ? {
      created_at: {
        lt: formasiTerbaru.created_at,
      },
    }
    : {};

  return prisma.riwayat_penugasan.findMany({
    where: whereClause,
    orderBy: { created_at: "desc" },
    include: {
      kader: {
        select: {
          id: true,
          nama_kader: true,
          nik: true,
          rt_rw: true,
          jabatan: true,
        },
      },
    },
  });
}

/**
 * Mengambil Arsip Formasi Penugasan terkelompok per formasi (bukan baris mentah).
 *
 * - Kunci grup: `formasi_id ?? created_at.toISOString()` (mendukung fallback data lama NULL).
 * - Mengecualikan formasi aktif terbaru hari ini (Asia/Jakarta); formasi lama yang
 *   terganti di hari yang sama tetap muncul di arsip.
 * - Paginasi berbasis jumlah formasi sehingga satu formasi tidak pernah terpotong.
 * - Tidak pernah memilih atau mengembalikan `nik` maupun `no_hp` kader.
 */
export async function getArsipFormasiGrouped(
  params: ArsipFormasiQueryParams = {}
): Promise<ArsipFormasiGroupedResult> {
  const rawQ = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const normalizedQ = rawQ.toLowerCase();

  const rawRwCode =
    typeof params.rw === "string" ? normalizeRwFilterValue(params.rw) : null;
  const normalizedRwFilter = rawRwCode ? formatRwLabel(rawRwCode) : "";

  const normalizedSumber: ArsipSumberFilter =
    params.sumber === "ROLLING" || params.sumber === "REVISI"
      ? params.sumber
      : "SEMUA";

  const rawStartDate =
    typeof params.startDate === "string" && isValidCalendarYmd(params.startDate.trim())
      ? params.startDate.trim()
      : "";
  const rawEndDate =
    typeof params.endDate === "string" && isValidCalendarYmd(params.endDate.trim())
      ? params.endDate.trim()
      : "";

  const onlyLatestPerDay = Boolean(params.onlyLatestPerDay);

  const safeLimit =
    typeof params.limit === "number" && Number.isFinite(params.limit)
      ? Math.max(1, Math.min(MAX_ARSIP_LIMIT, Math.trunc(params.limit)))
      : DEFAULT_ARSIP_LIMIT;
  const safeOffset =
    typeof params.offset === "number" && Number.isFinite(params.offset)
      ? Math.max(0, Math.min(MAX_ARSIP_OFFSET, Math.trunc(params.offset)))
      : 0;

  const emptyFilters = {
    q: rawQ,
    rw: normalizedRwFilter,
    sumber: normalizedSumber,
    startDate: rawStartDate,
    endDate: rawEndDate,
    onlyLatestPerDay,
  };

  if (rawStartDate && rawEndDate && rawStartDate > rawEndDate) {
    return {
      items: [],
      total: 0,
      hasMore: false,
      offset: safeOffset,
      limit: safeLimit,
      availableRw: [],
      hasActiveToday: false,
      filters: emptyFilters,
    };
  }

  const latestRow = await prisma.riwayat_penugasan.findFirst({
    orderBy: [{ created_at: "desc" }, { id: "desc" }],
    select: { created_at: true, formasi_id: true },
  });

  if (!latestRow) {
    return {
      items: [],
      total: 0,
      hasMore: false,
      offset: safeOffset,
      limit: safeLimit,
      availableRw: [],
      hasActiveToday: false,
      filters: emptyFilters,
    };
  }

  const now = new Date();
  const todayWib = formatWibDateYmd(now);
  const hasActiveToday = isHariIniJakarta(latestRow.created_at, now);
  const activeGroupKey = hasActiveToday ? getArsipGroupKey(latestRow) : null;

  const createdAtFilter: Prisma.DateTimeFilter = {};
  if (rawStartDate) {
    createdAtFilter.gte = parseWibDayBounds(rawStartDate).start;
  }
  if (rawEndDate) {
    createdAtFilter.lte = parseWibDayBounds(rawEndDate).end;
  }

  const whereClause: Prisma.riwayat_penugasanWhereInput =
    rawStartDate || rawEndDate ? { created_at: createdAtFilter } : {};

  // Sengaja hanya memilih field non-sensitif (tanpa nik / no_hp).
  const rows = await prisma.riwayat_penugasan.findMany({
    where: whereClause,
    orderBy: [{ created_at: "desc" }, { id: "asc" }],
    select: {
      id: true,
      formasi_id: true,
      rw_snapshot: true,
      sumber_formasi: true,
      kader_id: true,
      nama_kader_snapshot: true,
      tugas: true,
      created_at: true,
      kader: {
        select: {
          id: true,
          nama_kader: true,
          rt_rw: true,
          status_keaktifan_kader: true,
        },
      },
    },
  });

  type RawArsipRow = (typeof rows)[number];
  interface RawGroupBucket {
    groupKey: string;
    formasi_id: string | null;
    createdAt: Date;
    maxId: number;
    rwSnapshotRaw: string | null;
    sumberFormasi: ArsipSumberFormasi;
    rows: RawArsipRow[];
  }

  const bucketMap = new Map<string, RawGroupBucket>();
  for (const row of rows) {
    const key = getArsipGroupKey(row);
    const existing = bucketMap.get(key);
    if (!existing) {
      bucketMap.set(key, {
        groupKey: key,
        formasi_id: row.formasi_id ?? null,
        createdAt: row.created_at,
        maxId: row.id,
        rwSnapshotRaw: row.rw_snapshot ?? null,
        sumberFormasi: normalizeSumberFormasi(row.sumber_formasi),
        rows: [row],
      });
    } else {
      existing.rows.push(row);
      if (row.created_at.getTime() > existing.createdAt.getTime()) {
        existing.createdAt = row.created_at;
      }
      if (row.id > existing.maxId) {
        existing.maxId = row.id;
      }
      if (!existing.rwSnapshotRaw && row.rw_snapshot) {
        existing.rwSnapshotRaw = row.rw_snapshot;
      }
      if (!existing.sumberFormasi && row.sumber_formasi) {
        existing.sumberFormasi = normalizeSumberFormasi(row.sumber_formasi);
      }
    }
  }

  // Urutkan seluruh formasi terbaru -> terlama secara deterministik.
  const allBuckets = Array.from(bucketMap.values()).sort((a, b) => {
    const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
    if (timeDiff !== 0) return timeDiff;
    return b.maxId - a.maxId;
  });

  // Hitung urutan dan total formasi per tanggal WIB (mencakup formasi aktif hari ini
  // agar label "Versi Akhir" / urutan batch tidak pernah menyesatkan).
  const dayBucketsMap = new Map<string, RawGroupBucket[]>();
  for (const bucket of allBuckets) {
    const tanggalWib = formatWibDateYmd(bucket.createdAt);
    const list = dayBucketsMap.get(tanggalWib);
    if (list) {
      list.push(bucket);
    } else {
      dayBucketsMap.set(tanggalWib, [bucket]);
    }
  }

  const dayMetaMap = new Map<
    string,
    { urutanPadaHari: number; totalFormasiHari: number; isVersiAkhirHari: boolean }
  >();
  for (const [, dayBuckets] of dayBucketsMap) {
    const totalFormasiHari = dayBuckets.length;
    // dayBuckets saat ini terbaru -> terlama; balik indeks untuk urutan kronologis 1..N.
    for (let i = 0; i < totalFormasiHari; i++) {
      const b = dayBuckets[i]!;
      dayMetaMap.set(b.groupKey, {
        urutanPadaHari: totalFormasiHari - i,
        totalFormasiHari,
        isVersiAkhirHari: i === 0,
      });
    }
  }

  const availableRwCodes = new Set<string>();
  const archiveGroups: ArsipFormasiGroup[] = [];

  for (const bucket of allBuckets) {
    // Kecualikan formasi aktif terbaru hari ini (ditampilkan di area Formasi Aktif).
    if (activeGroupKey && bucket.groupKey === activeGroupKey) {
      continue;
    }

    const tanggalWib = formatWibDateYmd(bucket.createdAt);
    const rwSnapshotCode = bucket.rwSnapshotRaw
      ? normalizeRwFilterValue(bucket.rwSnapshotRaw)
      : null;
    const rwSnapshotLabel = rwSnapshotCode
      ? formatRwLabel(rwSnapshotCode)
      : bucket.rwSnapshotRaw?.trim() || null;

    if (rwSnapshotCode) {
      availableRwCodes.add(rwSnapshotCode);
    }

    // Urutkan slot secara canonical.
    const sortedRows = [...bucket.rows].sort((a, b) => {
      const wA = getSlotWeight(a.tugas);
      const wB = getSlotWeight(b.tugas);
      if (wA !== wB) return wA - wB;
      return a.id - b.id;
    });

    const rwCodesInGroup = new Set<string>();
    let jumlahTerisi = 0;
    let jumlahKosong = 0;
    let jumlahNonaktif = 0;
    let jumlahTerhapus = 0;

    const slots: ArsipFormasiSlotItem[] = sortedRows.map((r) => {
      const snapshotTrimmed = (r.nama_kader_snapshot ?? "").trim();
      const isEmptySnapshot = snapshotTrimmed === "" || snapshotTrimmed === "-";

      let statusKader: ArsipStatusKader;
      if (r.kader_id !== null && r.kader) {
        statusKader =
          r.kader.status_keaktifan_kader === status_keaktifan_kader.AKTIF
            ? "AKTIF"
            : "NONAKTIF";
      } else if (!isEmptySnapshot) {
        statusKader = "TERHAPUS";
      } else {
        statusKader = "KOSONG";
      }

      if (statusKader === "KOSONG") {
        jumlahKosong++;
      } else {
        jumlahTerisi++;
        if (statusKader === "NONAKTIF") jumlahNonaktif++;
        if (statusKader === "TERHAPUS") jumlahTerhapus++;
      }

      const rtRw = r.kader?.rt_rw ?? null;
      const kaderRwCode = rtRw ? extractRwCode(rtRw) : null;
      const rwKaderLabel = kaderRwCode ? formatRwLabel(kaderRwCode) : null;
      if (kaderRwCode) {
        rwCodesInGroup.add(kaderRwCode);
      }

      const isLintasRw = Boolean(
        rwSnapshotCode && kaderRwCode && kaderRwCode !== rwSnapshotCode
      );

      return {
        id: r.id,
        kader_id: r.kader_id,
        nama_kader_snapshot: r.nama_kader_snapshot,
        nama_kader_terkini: r.kader?.nama_kader ?? null,
        tugas: (TUGAS_ENUM_TO_LABEL[r.tugas] || r.tugas) as SlotPenugasanCanonical,
        status_kader: statusKader,
        rt_rw: rtRw,
        rw_kader: rwKaderLabel,
        is_lintas_rw: isLintasRw,
      };
    });

    const rwTerdeteksiKader = sortKodeWilayah(rwCodesInGroup).map((c) =>
      formatRwLabel(c)
    );

    const campuranRw = rwSnapshotCode
      ? Array.from(rwCodesInGroup).some((code) => code !== rwSnapshotCode)
      : rwCodesInGroup.size > 1;

    // Filter sumber formasi.
    if (normalizedSumber !== "SEMUA" && bucket.sumberFormasi !== normalizedSumber) {
      continue;
    }

    // Filter RW: prioritaskan rw_snapshot; jika NULL, fallback jujur hanya bila
    // seluruh kader yang diketahui RW-nya berada di RW target.
    let rwFilterFallback = false;
    if (rawRwCode) {
      if (rwSnapshotCode) {
        if (rwSnapshotCode !== rawRwCode) {
          continue;
        }
      } else if (rwCodesInGroup.size === 1 && rwCodesInGroup.has(rawRwCode)) {
        rwFilterFallback = true;
      } else {
        continue;
      }
    }

    // Filter pencarian nama kader (snapshot historis atau nama kader terkini).
    if (normalizedQ) {
      const matched = slots.some((slot) => {
        const snapshotMatch = slot.nama_kader_snapshot
          .toLowerCase()
          .includes(normalizedQ);
        const currentMatch = slot.nama_kader_terkini
          ? slot.nama_kader_terkini.toLowerCase().includes(normalizedQ)
          : false;
        return snapshotMatch || currentMatch;
      });
      if (!matched) {
        continue;
      }
    }

    const dayMeta = dayMetaMap.get(bucket.groupKey) ?? {
      urutanPadaHari: 1,
      totalFormasiHari: 1,
      isVersiAkhirHari: true,
    };

    archiveGroups.push({
      groupKey: bucket.groupKey,
      formasi_id: bucket.formasi_id,
      created_at: bucket.createdAt.toISOString(),
      tanggalWib,
      jamWib: formatWibTimeLabel(bucket.createdAt),
      waktuWibLengkap: formatWibFullLabel(bucket.createdAt),
      rw_snapshot: rwSnapshotLabel,
      sumber_formasi: bucket.sumberFormasi,
      campuranRw,
      rw_terdeteksi_kader: rwTerdeteksiKader,
      rw_filter_fallback: rwFilterFallback,
      isVersiAkhirHari: dayMeta.isVersiAkhirHari,
      isHariIni: tanggalWib === todayWib,
      urutanPadaHari: dayMeta.urutanPadaHari,
      totalFormasiHari: dayMeta.totalFormasiHari,
      jumlahSlot: slots.length,
      jumlahTerisi,
      jumlahKosong,
      jumlahNonaktif,
      jumlahTerhapus,
      slots,
    });
  }

  // Filter opsional: tampilkan versi akhir per hari saja (formasi terbaru per tanggalWib).
  let finalGroups = archiveGroups;
  if (onlyLatestPerDay) {
    const seenDates = new Set<string>();
    finalGroups = archiveGroups.filter((g) => {
      if (seenDates.has(g.tanggalWib)) return false;
      seenDates.add(g.tanggalWib);
      return true;
    });
  }

  const total = finalGroups.length;
  const pagedItems = finalGroups.slice(safeOffset, safeOffset + safeLimit);
  const availableRw = sortKodeWilayah(availableRwCodes).map((c) =>
    formatRwLabel(c)
  );

  return {
    items: pagedItems,
    total,
    hasMore: safeOffset + pagedItems.length < total,
    offset: safeOffset,
    limit: safeLimit,
    availableRw,
    hasActiveToday,
    filters: emptyFilters,
  };
}



export interface RekomendasiRollingItem {
  kader_id: number | null;
  nama_kader_snapshot: string;
  tugas: SlotPenugasanCanonical;
  tugas_enum: tugas_kader;
  jabatan?: string;
  kader?: {
    id: number;
    nik: string | null;
    nama_kader: string;
    rt_rw: string;
    jabatan: string;
    foto_profil: string | null;
  } | null;
}

export interface HasilRekomendasiRolling {
  formasi: RekomendasiRollingItem[];
  warning?: string;
  jumlahKaderAktif: number;
  jumlahSlot: number;
}

/**
 * Menghitung Rekomendasi Formasi Rolling Tugas Secara Deterministik (§3.2, §3.3, §3.4, §3.5, §3.7, §3.12).
 *
 * Algoritma:
 * 1. Hanya kader Aktif yang diikutsertakan. Kader Nonaktif (soft delete) wajib dikecualikan (§2.4, §6.10).
 * 2. Urutan slot penugasan canonical (§3.3):
 *    Slot 0: Meja Pendaftaran
 *    Slot 1: Meja Kluster 2
 *    Slot 2: Meja Kluster 3
 *    Slot 3: Pemeriksaan 1 (pendamping Kluster 2, §3.4)
 *    Slot 4: Pemeriksaan 2 (pendamping Kluster 3, §3.4)
 *    Slot >= 5: Status Cadangan (§3.5)
 * 3. Kekurangan kader (< 5 kader): Peringatan slot kosong ditampilkan, dan slot kosong
 *    dibiarkan tanpa kader (kader_id: null, snapshot: '-') tanpa menentukan perangkapan tugas sendiri (§3.5).
 * 4. Kondisi awal (belum ada formasi):
 *    - Kader diurutkan secara deterministik (id ASC).
 * 5. Kondisi rolling berikutnya:
 *    - Pergeseran sekuensial (+1 langkah) dari posisi formasi acuan (§3.2).
 *    - Penanganan alur rotasi kader absen/sakit atau pengganti manual tetap mengacu pada
 *      urutan rotasi sekuensial (+1 langkah) (§3.12).
 * 6. Kader tanpa riwayat penugasan (§3.7):
 *    - Prioritas 1: Slot kosong.
 *    - Prioritas 2: Frekuensi penugasan terendah.
 */
export async function hitungRekomendasiRolling(
  rw?: string
): Promise<HasilRekomendasiRolling> {
  // 1. Ambil data master kader aktif (dengan filter RW jika disediakan)
  const rwFilter = buildExactRwFieldFilter("rt_rw", rw);
  const whereKader: Prisma.kaderWhereInput = rwFilter
    ? {
        AND: [
          { status_keaktifan_kader: status_keaktifan_kader.AKTIF },
          rwFilter as Prisma.kaderWhereInput,
        ],
      }
    : {
        status_keaktifan_kader: status_keaktifan_kader.AKTIF,
      };

  const activeKaderList = await prisma.kader.findMany({
    where: whereKader,
    orderBy: { id: "asc" },
  });

  const jumlahKaderAktif = activeKaderList.length;
  if (jumlahKaderAktif === 0) {
    const rwLabel = rw ? (rw.toUpperCase().startsWith("RW") ? rw.toUpperCase() : `RW ${rw}`) : "";
    return {
      formasi: [],
      warning: rwLabel
        ? `Tidak ada kader aktif yang terdaftar di ${rwLabel}.`
        : "Tidak ada kader aktif yang terdaftar di sistem.",
      jumlahKaderAktif: 0,
      jumlahSlot: 0,
    };
  }

  const kaderMap = new Map(activeKaderList.map((k) => [k.id, k]));

  // 2. Ambil formasi acuan terakhir sebagai titik acuan rotasi sekuensial (§3.2)
  const currentFormasi = await getFormasiAcuanTerakhir(rw);

  // Tentukan 5 slot utama canonical
  const primarySlots: SlotPenugasanCanonical[] = [
    "Meja Pendaftaran",
    "Meja Kluster 2",
    "Meja Kluster 3",
    "Pemeriksaan 1",
    "Pemeriksaan 2",
  ];

  let warning: string | undefined;
  if (jumlahKaderAktif < 5) {
    warning = `Peringatan: Jumlah kader aktif (${jumlahKaderAktif}) tidak mencukupi untuk seluruh meja penugasan (minimal 5 slot). Terdapat slot kosong.`;
  }

  // 3. Kasus A: Belum ada formasi sebelumnya (First Rolling)
  if (currentFormasi.length === 0) {
    const items: RekomendasiRollingItem[] = [];

    // Isi 5 slot utama
    for (let i = 0; i < 5; i++) {
      const tugas = primarySlots[i]!;
      const kader = activeKaderList[i];

      items.push({
        kader_id: kader ? kader.id : null,
        nama_kader_snapshot: kader ? kader.nama_kader : "-",
        tugas,
        tugas_enum: TUGAS_LABEL_TO_ENUM[tugas]!,
        jabatan: kader?.jabatan,
        kader: kader || null,
      });
    }

    // Kader ke-6 dst masuk ke Status Cadangan (§3.5)
    for (let i = 5; i < activeKaderList.length; i++) {
      const kader = activeKaderList[i]!;
      items.push({
        kader_id: kader.id,
        nama_kader_snapshot: kader.nama_kader,
        tugas: "Status Cadangan",
        tugas_enum: TUGAS_LABEL_TO_ENUM["Status Cadangan"]!,
        jabatan: kader.jabatan,
        kader,
      });
    }

    return {
      formasi: items,
      warning,
      jumlahKaderAktif,
      jumlahSlot: items.length,
    };
  }

  // 4. Kasus B: Rolling berikutnya (+1 langkah rotasi sekuensial)
  // Urutan penugasan pada formasi acuan
  const baseSlots = currentFormasi.map((f) => ({
    kader_id: f.kader_id,
    tugas: f.tugas,
  }));

  // Hitung total posisi putaran rotasi: max(5, jumlah kader aktif)
  const totalPositions = Math.max(5, jumlahKaderAktif);

  // Buat array penugasan kosong sejumlah totalPositions
  const newAssignments: (RekomendasiRollingItem | null)[] = Array(
    totalPositions
  ).fill(null);

  // Cari kader aktif yang sebelumnya sudah memiliki slot di formasi acuan
  const assignedKaderIds = new Set<number>();

  // Geser setiap kader yang masih Aktif sebesar +1 langkah
  for (let oldIdx = 0; oldIdx < baseSlots.length; oldIdx++) {
    const slot = baseSlots[oldIdx]!;
    if (!slot.kader_id) continue;

    const kader = kaderMap.get(slot.kader_id);
    if (!kader) {
      // Kader telah Nonaktif / dihapus, abaikan dari rolling (§2.4, §6.10)
      continue;
    }

    if (assignedKaderIds.has(kader.id)) {
      // Kader ini telah dialokasikan, hindari duplikasi
      continue;
    }

    // Pergeseran sekuensial: (+1 langkah mod totalPositions)
    const newIdx = (oldIdx + 1) % totalPositions;

    let targetTask: SlotPenugasanCanonical;
    if (newIdx < 5) {
      targetTask = primarySlots[newIdx]!;
    } else {
      targetTask = "Status Cadangan";
    }

    // Jika slot target belum terisi
    if (!newAssignments[newIdx]) {
      newAssignments[newIdx] = {
        kader_id: kader.id,
        nama_kader_snapshot: kader.nama_kader,
        tugas: targetTask,
        tugas_enum: TUGAS_LABEL_TO_ENUM[targetTask]!,
        jabatan: kader.jabatan,
        kader,
      };
      assignedKaderIds.add(kader.id);
    } else {
      // Jika terjadi tubrukan (misal akibat perubahan jumlah kader cadangan),
      // cari slot Status Cadangan terdekat yang masih kosong
      let placed = false;
      for (let j = 5; j < totalPositions; j++) {
        if (!newAssignments[j]) {
          newAssignments[j] = {
            kader_id: kader.id,
            nama_kader_snapshot: kader.nama_kader,
            tugas: "Status Cadangan",
            tugas_enum: TUGAS_LABEL_TO_ENUM["Status Cadangan"]!,
            jabatan: kader.jabatan,
            kader,
          };
          assignedKaderIds.add(kader.id);
          placed = true;
          break;
        }
      }
      if (!placed) {
        // Fallback ke slot kosong manapun
        for (let j = 0; j < totalPositions; j++) {
          if (!newAssignments[j]) {
            const task = j < 5 ? primarySlots[j]! : "Status Cadangan";
            newAssignments[j] = {
              kader_id: kader.id,
              nama_kader_snapshot: kader.nama_kader,
              tugas: task,
              tugas_enum: TUGAS_LABEL_TO_ENUM[task]!,
              jabatan: kader.jabatan,
              kader,
            };
            assignedKaderIds.add(kader.id);
            break;
          }
        }
      }
    }
  }

  // 5. Tangani Kader Tanpa Riwayat Penugasan (§3.7)
  const unassignedActiveKader = activeKaderList.filter(
    (k) => !assignedKaderIds.has(k.id)
  );

  // Prioritas 1 (§3.7): Isi slot utama yang kosong (slot 0–4)
  for (let i = 0; i < 5 && unassignedActiveKader.length > 0; i++) {
    if (!newAssignments[i]) {
      const kader = unassignedActiveKader.shift()!;
      const task = primarySlots[i]!;
      newAssignments[i] = {
        kader_id: kader.id,
        nama_kader_snapshot: kader.nama_kader,
        tugas: task,
        tugas_enum: TUGAS_LABEL_TO_ENUM[task]!,
        jabatan: kader.jabatan,
        kader,
      };
      assignedKaderIds.add(kader.id);
    }
  }

  // Prioritas 2 (§3.7): Tempatkan di posisi cadangan (frekuensi penugasan terendah)
  for (let i = 5; i < totalPositions && unassignedActiveKader.length > 0; i++) {
    if (!newAssignments[i]) {
      const kader = unassignedActiveKader.shift()!;
      newAssignments[i] = {
        kader_id: kader.id,
        nama_kader_snapshot: kader.nama_kader,
        tugas: "Status Cadangan",
        tugas_enum: TUGAS_LABEL_TO_ENUM["Status Cadangan"]!,
        jabatan: kader.jabatan,
        kader,
      };
      assignedKaderIds.add(kader.id);
    }
  }

  // Jika masih ada kader yang belum teralokasi, tambahkan sebagai Status Cadangan
  while (unassignedActiveKader.length > 0) {
    const kader = unassignedActiveKader.shift()!;
    newAssignments.push({
      kader_id: kader.id,
      nama_kader_snapshot: kader.nama_kader,
      tugas: "Status Cadangan",
      tugas_enum: TUGAS_LABEL_TO_ENUM["Status Cadangan"]!,
      jabatan: kader.jabatan,
      kader,
    });
  }

  // Isi slot utama 0–4 yang masih belum terisi kader sebagai slot kosong (§3.5)
  for (let i = 0; i < 5; i++) {
    if (!newAssignments[i]) {
      const task = primarySlots[i]!;
      newAssignments[i] = {
        kader_id: null,
        nama_kader_snapshot: "-",
        tugas: task,
        tugas_enum: TUGAS_LABEL_TO_ENUM[task]!,
        kader: null,
      };
    }
  }

  // Filter nilai null yang tidak sengaja terbentuk dan susun canonical
  const finalFormasi = newAssignments
    .filter((item): item is RekomendasiRollingItem => item !== null)
    .sort((a, b) => getSlotWeight(a.tugas) - getSlotWeight(b.tugas));

  return {
    formasi: finalFormasi,
    warning,
    jumlahKaderAktif,
    jumlahSlot: finalFormasi.length,
  };
}

/**
 * Eksekusi Pemicu Rolling Tugas (§3.1, _Global/01.md §20.1, _Global/02.md §7.4, §16.2).
 *
 * Requirements:
 * - Menghitung rotasi sekuensial (+1 langkah).
 * - Diproses dalam Atomic Transaction (Prisma $transaction).
 * - Menetapkan satu nilai `created_at` yang sama persis sebagai Identitas Formasi.
 * - Menyimpan snapshot nama kader pada `nama_kader_snapshot`.
 * - Menolak kader Nonaktif.
 */
export async function eksekusiRollingTugas(rw?: string) {
  const rekomendasi = await hitungRekomendasiRolling(rw);
  if (rekomendasi.formasi.length === 0) {
    throw new Error(
      rekomendasi.warning || "Gagal melakukan rolling: tidak ada kader aktif."
    );
  }

  return prisma.$transaction(async (tx) => {
    const identitasFormasi = new Date();
    const formasiId = randomUUID();
    const rwSnapshot = normalizeRwSnapshot(rw);
    const sumberFormasi = "ROLLING" as const;

    const insertData = rekomendasi.formasi.map((item) => ({
      formasi_id: formasiId,
      rw_snapshot: rwSnapshot,
      sumber_formasi: sumberFormasi,
      kader_id: item.kader_id,
      nama_kader_snapshot: item.nama_kader_snapshot,
      tugas: item.tugas_enum,
      created_at: identitasFormasi,
    }));

    await tx.riwayat_penugasan.createMany({
      data: insertData,
    });

    return {
      message: "Rolling tugas berhasil dilakukan.",
      identitasFormasi,
      formasiId,
      jumlahPenugasan: insertData.length,
      warning: rekomendasi.warning,
    };
  }, {
    maxWait: 15000,
    timeout: 30000,
  });
}

/**
 * Daftar Pilihan Kader Pengganti untuk Mode Edit Revisi Rolling (§3.6, §3.10).
 *
 * Mengelompokkan kader aktif ke dalam:
 * 1. `isRekomendasiCadangan`: Kader yang saat ini berada di Status Cadangan formasi aktif.
 * 2. `isLuarJadwal`: Kader aktif yang tidak bertugas pada formasi aktif saat ini.
 * 3. `tugasAktif`: Penugasan meja berjalan saat ini jika ada.
 */
export async function getPilihanKaderPengganti() {
  const activeKaderList = await prisma.kader.findMany({
    where: { status_keaktifan_kader: status_keaktifan_kader.AKTIF },
    orderBy: { nama_kader: "asc" },
  });

  const formasiAktif = await getFormasiAktif();

  const assignedMap = new Map<number, SlotPenugasanCanonical>();
  for (const item of formasiAktif) {
    if (item.kader_id) {
      assignedMap.set(item.kader_id, item.tugas);
    }
  }

  return activeKaderList.map((kader) => {
    const tugasAktif = assignedMap.get(kader.id);
    const isCadangan = tugasAktif === "Status Cadangan";
    const isLuarJadwal = !tugasAktif;

    return {
      id: kader.id,
      nik: kader.nik,
      nama_kader: kader.nama_kader,
      jabatan: kader.jabatan,
      rt_rw: kader.rt_rw,
      foto_profil: kader.foto_profil,
      tugasAktif: tugasAktif || null,
      isRekomendasiCadangan: isCadangan,
      isLuarJadwal,
    };
  });
}

/**
 * Menyimpan Hasil Revisi Rolling (§3.11, §3.12, _Global/02.md §7.4, §16.2).
 *
 * Requirements:
 * - Menjalankan validasi formasi melalui Zod.
 * - Menggunakan Atomic Transaction ($transaction).
 * - Validasi versi / formasi aktif terakhir atomik untuk mencegah menimpa formasi yang lebih baru.
 * - Membentuk Identitas Formasi baru melalui `created_at` tunggal.
 * - Menyimpan snapshot nama kader (`nama_kader_snapshot`).
 * - Formasi lama tetap tersimpan sebagai arsip riwayat (§3.11, §3.13).
 */
export async function simpanRevisiRolling(payload: SimpanRevisiRollingInput) {
  const validated = simpanRevisiRollingSchema.parse(payload);

  return prisma.$transaction(async (tx) => {
    // 1. Validasi Concurrency Formasi Aktif Terakhir (§3.11)
    let inheritedRwSnapshot: string | null = null;
    if (validated.acuanCreatedAt) {
      const acuanDate = new Date(validated.acuanCreatedAt);
      const latestFormasi = await tx.riwayat_penugasan.findFirst({
        orderBy: { created_at: "desc" },
        select: { created_at: true, rw_snapshot: true },
      });

      if (
        latestFormasi &&
        Math.abs(latestFormasi.created_at.getTime() - acuanDate.getTime()) > 1000
      ) {
        throw new Error(
          "Formasi penugasan telah diperbarui oleh operasi lain. Silakan muat ulang halaman sebelum menyimpan revisi."
        );
      }

      inheritedRwSnapshot = latestFormasi?.rw_snapshot ?? null;
    }

    // 2. Ambil master data kader untuk validasi keaktifan dan snapshot nama
    const kaderIds = validated.formasi
      .map((item) => item.kader_id)
      .filter((id): id is number => typeof id === "number" && id > 0);

    const kaderList =
      kaderIds.length > 0
        ? await tx.kader.findMany({
          where: { id: { in: kaderIds } },
        })
        : [];

    const kaderMap = new Map(kaderList.map((k) => [k.id, k]));

    // 3. Siapkan satu identitas formasi tunggal pada awal transaksi
    const identitasFormasi = new Date();
    const formasiId = randomUUID();
    const sumberFormasi = "REVISI" as const;

    const insertData = validated.formasi.map((item) => {
      if (item.kader_id) {
        const kader = kaderMap.get(item.kader_id);
        if (!kader) {
          throw new Error(`Kader dengan ID ${item.kader_id} tidak ditemukan.`);
        }
        if (kader.status_keaktifan_kader === status_keaktifan_kader.NONAKTIF) {
          throw new Error(
            `Kader '${kader.nama_kader}' berstatus Nonaktif dan tidak dapat ditugaskan.`
          );
        }

        return {
          formasi_id: formasiId,
          rw_snapshot: inheritedRwSnapshot,
          sumber_formasi: sumberFormasi,
          kader_id: item.kader_id,
          nama_kader_snapshot: kader.nama_kader,
          tugas: TUGAS_LABEL_TO_ENUM[item.tugas] || (item.tugas as tugas_kader),
          created_at: identitasFormasi,
        };
      }

      // Slot kosong (misal kader < 5) (§3.5)
      return {
        formasi_id: formasiId,
        rw_snapshot: inheritedRwSnapshot,
        sumber_formasi: sumberFormasi,
        kader_id: null,
        nama_kader_snapshot: "-",
        tugas: TUGAS_LABEL_TO_ENUM[item.tugas] || (item.tugas as tugas_kader),
        created_at: identitasFormasi,
      };
    });

    await tx.riwayat_penugasan.createMany({
      data: insertData,
    });

    return {
      message: "Formasi hasil revisi berhasil disimpan sebagai jadwal resmi.",
      identitasFormasi,
      formasiId,
      jumlahPenugasan: insertData.length,
    };
  }, {
    maxWait: 15000,
    timeout: 30000,
  });
}

/**
 * Alias kompatibilitas untuk `buatFormasiPenugasan` yang sudah ada sebelumnya.
 */
export async function buatFormasiPenugasan(payload: FormasiPenugasanInput) {
  const validated = formasiPenugasanSchema.parse(payload);
  return simpanRevisiRolling({
    formasi: validated.formasi,
  });
}

