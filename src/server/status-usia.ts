/**
 * Service Layer — aturan_status_usia & riwayat_aturan_status_usia (Tahap 1)
 * server-only: import ini tidak boleh digunakan pada client components.
 *
 * Prinsip arsitektur:
 *   - Sumber aturan tunggal untuk 7 sasaran berbasis usia (Bayi..Lansia).
 *   - Fallback aman ke aturan default canonical Posyandu ILP bila tabel belum
 *     dimigrasi, kosong, atau tidak lengkap.
 *   - Kunci otomatis apabila pada tanggal operasional hari ini (Asia/Jakarta)
 *     masih ada minimal 1 antrean dengan status selain Selesai.
 *   - Tidak pernah mengubah arsip snapshot_sasaran_bulanan bulan lampau.
 *   - Saat aturan disimpan di tengah bulan, menyinkronkan sasaran_individu_snapshot
 *     khusus bulan berjalan secara atomik + mencatat audit log & log_aktivitas +
 *     menginvalidasi cache sasaran.
 */

import "server-only";

import prisma from "@/lib/prisma";
import {
  getCalendarDateInJakarta,
  getRefDate,
  hitungSasaranIndividu,
  hitungUsia,
  hitungUsiaBulan,
} from "@/lib/usia";
import {
  URUTAN_STATUS_USIA,
  buildAturanFromRawRows,
  buildRingkasanPerubahanText,
  cloneAturanStatusUsia,
  cloneDefaultAturanStatusUsia,
  formatAturanChangesSummary,
  validateAturanStatusUsiaTahap1,
  type AturanStatusUsiaChange,
  type AturanStatusUsiaItem,
  type KodeStatusUsia,
} from "@/lib/status-usia-config";
import { recordLogAktivitas } from "@/server/log-aktivitas";
import { isStatusMedis } from "@/lib/skrining";
import { type Prisma, type domisili, type status_antrean } from "@prisma/client";

// ─── Constants & Errors ───────────────────────────────────────────────────────

const ATURAN_CACHE_TTL_MS = 10_000;
const STATUS_USIA_ADVISORY_LOCK_KEY = 7101001;

export const ACTIVE_QUEUE_STATUSES_FOR_STATUS_USIA_LOCK: readonly status_antrean[] = [
  "MENUNGGU",
  "DIPANGGIL",
  "SEDANG_DIPERIKSA",
  "DILEWATI",
] as const;

const STATUS_ANTREAN_LABEL: Record<string, string> = {
  MENUNGGU: "Menunggu",
  DIPANGGIL: "Dipanggil",
  SEDANG_DIPERIKSA: "Sedang Diperiksa",
  DILEWATI: "Dilewati",
  SELESAI: "Selesai",
};

const FROM_PRISMA_JK: Record<string, string> = {
  LAKI_LAKI: "Laki-laki",
  PEREMPUAN: "Perempuan",
  "Laki-laki": "Laki-laki",
  "Laki-Laki": "Laki-laki",
  Perempuan: "Perempuan",
};

const FROM_PRISMA_SM: Record<string, string> = {
  IBU_HAMIL: "Ibu Hamil",
  IBU_NIFAS: "Ibu Nifas",
  IBU_MENYUSUI: "Ibu Menyusui",
};

export class AturanStatusUsiaLockedError extends Error {
  readonly statusCode = 409;
  readonly jumlahAntreanAktif: number;

  constructor(jumlahAntreanAktif: number) {
    super(buildPesanKunciAntreanAktif(jumlahAntreanAktif));
    this.name = "AturanStatusUsiaLockedError";
    this.jumlahAntreanAktif = jumlahAntreanAktif;
  }
}

export class AturanStatusUsiaValidationError extends Error {
  readonly statusCode = 400;
  readonly errors: string[];

  constructor(errors: string[]) {
    super(errors[0] ?? "Aturan status usia tidak valid.");
    this.name = "AturanStatusUsiaValidationError";
    this.errors = errors;
  }
}

export function buildPesanKunciAntreanAktif(jumlahAntreanAktif: number): string {
  return `Pengaturan status usia sementara dikunci karena masih ada ${jumlahAntreanAktif} antrean yang aktif hari ini. Perubahan dapat dilakukan kembali setelah seluruh antrean hari ini berstatus Selesai.`;
}

// ─── Types ────────────────────────────────────────────────────────────────────

export type StatusUsiaCounts = Record<KodeStatusUsia, number>;

export interface StatusKunciAntreanAktif {
  terkunci: boolean;
  jumlah_antrean_aktif: number;
  rincian: Record<string, number>;
  tanggal_operasional: string;
  pesan: string | null;
}

export interface PerpindahanSasaranItem {
  dari: KodeStatusUsia;
  ke: KodeStatusUsia;
  jumlah: number;
}

export interface StatusUsiaPreviewFilter {
  rw?: string;
  domisili?: string;
}

export interface StatusUsiaPreviewResult {
  aturan_saat_ini: AturanStatusUsiaItem[];
  aturan_draft: AturanStatusUsiaItem[];
  perubahan: AturanStatusUsiaChange[];
  saat_ini: StatusUsiaCounts;
  estimasi: StatusUsiaCounts;
  delta: StatusUsiaCounts;
  total_warga_aktif: number;
  total_status_medis_dikecualikan: number;
  total_warga_berubah: number;
  perpindahan: PerpindahanSasaranItem[];
  status_kunci: StatusKunciAntreanAktif;
  filter: {
    rw: string;
    domisili: string;
  };
}

export interface RiwayatAturanStatusUsiaItem {
  id: number;
  aturan_snapshot_lama: AturanStatusUsiaItem[];
  aturan_snapshot_baru: AturanStatusUsiaItem[];
  ringkasan_perubahan: string;
  jumlah_warga_dampak: number;
  diubah_oleh_modul: string;
  nama_aktor_snapshot: string;
  diperbarui_pada: string;
}

export interface StatusUsiaOverview {
  aturan: AturanStatusUsiaItem[];
  menggunakan_default_fallback: boolean;
  status_kunci: StatusKunciAntreanAktif;
  jumlah_warga_saat_ini: StatusUsiaCounts;
  total_warga_aktif: number;
  total_status_medis_dikecualikan: number;
  riwayat: RiwayatAturanStatusUsiaItem[];
  timestamp: string;
}

export interface SaveAturanStatusUsiaResult {
  changed: boolean;
  aturan: AturanStatusUsiaItem[];
  perubahan: AturanStatusUsiaChange[];
  jumlah_warga_dampak: number;
  jumlah_snapshot_disinkronkan: number;
  status_kunci: StatusKunciAntreanAktif;
  riwayat_entry: RiwayatAturanStatusUsiaItem | null;
}

// ─── In-Memory Short TTL Cache ────────────────────────────────────────────────

interface AturanCacheEntry {
  aturan: AturanStatusUsiaItem[];
  usingFallback: boolean;
  expiresAt: number;
}

let aturanCache: AturanCacheEntry | null = null;

export function invalidateAturanStatusUsiaCache(): void {
  aturanCache = null;
}

// ─── Date & Helper Utilities ──────────────────────────────────────────────────

/** Mengembalikan tanggal operasional hari ini (Asia/Jakarta) sebagai UTC midnight Date. */
export function getOperationalDateJakarta(now: Date = new Date()): Date {
  const { year, month, day } = getCalendarDateInJakarta(now);
  return new Date(Date.UTC(year, month - 1, day));
}

function getCurrentMonthStartJakarta(now: Date = new Date()): Date {
  const { year, month } = getCalendarDateInJakarta(now);
  return new Date(Date.UTC(year, month - 1, 1));
}

function createZeroCounts(): StatusUsiaCounts {
  return {
    Bayi: 0,
    Balita: 0,
    Apras: 0,
    Anak: 0,
    Remaja: 0,
    Dewasa: 0,
    Lansia: 0,
  };
}

function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: string }).code;
  if (code === "P2021") return true;
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("does not exist") ||
    message.includes("aturan_status_usia") && message.includes("relation")
  );
}

type DbWithAturan = {
  aturan_status_usia?: {
    findMany: (args?: unknown) => Promise<
      Array<{
        kode: string;
        urutan: number;
        nama: string;
        satuan: string;
        batas_bawah: number;
        batas_atas: number | null;
        kelompok_form: string;
        kluster: string;
      }>
    >;
  };
};

// ─── Read Active Rules (with Safe Fallback) ───────────────────────────────────

async function fetchAturanWithMeta(options?: {
  bypassCache?: boolean;
  db?: Prisma.TransactionClient | typeof prisma;
}): Promise<{ aturan: AturanStatusUsiaItem[]; usingFallback: boolean }> {
  const hasCustomDb = Boolean(options?.db);
  const bypassCache = Boolean(options?.bypassCache) || hasCustomDb;

  if (!bypassCache && aturanCache && aturanCache.expiresAt > Date.now()) {
    return {
      aturan: cloneAturanStatusUsia(aturanCache.aturan),
      usingFallback: aturanCache.usingFallback,
    };
  }

  const client = (options?.db ?? prisma) as unknown as DbWithAturan;
  if (typeof client?.aturan_status_usia?.findMany !== "function") {
    return {
      aturan: cloneDefaultAturanStatusUsia(),
      usingFallback: true,
    };
  }

  try {
    const rows = await client.aturan_status_usia.findMany({
      orderBy: { urutan: "asc" },
    });

    if (!rows || rows.length !== URUTAN_STATUS_USIA.length) {
      const fallback = cloneDefaultAturanStatusUsia();
      if (!hasCustomDb) {
        aturanCache = {
          aturan: fallback,
          usingFallback: true,
          expiresAt: Date.now() + ATURAN_CACHE_TTL_MS,
        };
      }
      return { aturan: cloneAturanStatusUsia(fallback), usingFallback: true };
    }

    const normalized = buildAturanFromRawRows(rows);
    const isValidFromDb = rows.length === URUTAN_STATUS_USIA.length;

    if (!hasCustomDb) {
      aturanCache = {
        aturan: normalized,
        usingFallback: !isValidFromDb,
        expiresAt: Date.now() + ATURAN_CACHE_TTL_MS,
      };
    }

    return {
      aturan: cloneAturanStatusUsia(normalized),
      usingFallback: !isValidFromDb,
    };
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.warn(
        "[status-usia] Gagal membaca tabel aturan_status_usia, fallback ke default canonical:",
        error instanceof Error ? error.message : String(error),
      );
    }
    return {
      aturan: cloneDefaultAturanStatusUsia(),
      usingFallback: true,
    };
  }
}

/**
 * Mengambil 7 aturan Status Usia aktif (cache singkat + fallback aman ke default canonical).
 */
export async function getAturanStatusUsiaAktif(options?: {
  bypassCache?: boolean;
  db?: Prisma.TransactionClient | typeof prisma;
}): Promise<AturanStatusUsiaItem[]> {
  const result = await fetchAturanWithMeta(options);
  return result.aturan;
}

// ─── Active Queue Lock Check (Global, Asia/Jakarta) ───────────────────────────

/**
 * Memeriksa apakah terdapat minimal 1 antrean aktif (status selain Selesai)
 * pada tanggal operasional hari ini (`Asia/Jakarta`).
 */
export async function getStatusKunciAntreanAktif(
  db: Pick<typeof prisma, "antrean"> | Prisma.TransactionClient = prisma,
): Promise<StatusKunciAntreanAktif> {
  const operationalDate = getOperationalDateJakarta();
  const tanggalOperasionalStr = operationalDate.toISOString().slice(0, 10);

  const grouped = await db.antrean.groupBy({
    by: ["status"],
    where: {
      tanggal_operasional: operationalDate,
      status: {
        in: [...ACTIVE_QUEUE_STATUSES_FOR_STATUS_USIA_LOCK],
      },
    },
    _count: { _all: true },
  });

  const rincian: Record<string, number> = {
    Menunggu: 0,
    Dipanggil: 0,
    "Sedang Diperiksa": 0,
    Dilewati: 0,
  };

  let totalAktif = 0;
  for (const row of grouped) {
    const count = row._count._all;
    const label = STATUS_ANTREAN_LABEL[row.status] ?? String(row.status);
    rincian[label] = (rincian[label] ?? 0) + count;
    totalAktif += count;
  }

  const terkunci = totalAktif > 0;
  return {
    terkunci,
    jumlah_antrean_aktif: totalAktif,
    rincian,
    tanggal_operasional: tanggalOperasionalStr,
    pesan: terkunci ? buildPesanKunciAntreanAktif(totalAktif) : null,
  };
}

// ─── Filter Helper for Preview ────────────────────────────────────────────────

function buildActiveWargaWhereForPreview(
  filter?: StatusUsiaPreviewFilter,
): Prisma.master_wargaWhereInput {
  const whereConditions: Prisma.master_wargaWhereInput[] = [
    { status_keaktifan_warga: "AKTIF" },
  ];

  const domRaw = filter?.domisili?.trim().toUpperCase() ?? "";
  if (domRaw === "WARGA ASLI" || domRaw === "WARGA_ASLI") {
    whereConditions.push({ domisili: "WARGA_ASLI" as domisili });
  } else if (domRaw === "WARGA LUAR" || domRaw === "WARGA_LUAR") {
    whereConditions.push({ domisili: "WARGA_LUAR" as domisili });
  }

  const rwRaw = filter?.rw?.trim() ?? "";
  const rwUpper = rwRaw.toUpperCase();
  if (
    rwRaw &&
    rwUpper !== "SEMUA" &&
    rwUpper !== "ALL" &&
    rwUpper !== "SEMUA RW"
  ) {
    const rwClean = rwRaw.replace(/^RW\s*/i, "").trim();
    if (rwClean) {
      const rwPadded = rwClean.padStart(2, "0");
      const rwNum = parseInt(rwClean, 10);
      const rwUnpadded = Number.isNaN(rwNum) ? rwClean : String(rwNum);
      if (rwPadded !== rwUnpadded) {
        whereConditions.push({
          OR: [
            { rt_rw: { endsWith: `/${rwPadded}` } },
            { rt_rw: { endsWith: `/${rwUnpadded}` } },
          ],
        });
      } else {
        whereConditions.push({ rt_rw: { endsWith: `/${rwClean}` } });
      }
    }
  }

  return whereConditions.length === 1
    ? whereConditions[0]!
    : { AND: whereConditions };
}

function normalizeFilterLabels(filter?: StatusUsiaPreviewFilter): {
  rw: string;
  domisili: string;
} {
  const rwRaw = filter?.rw?.trim() ?? "";
  const rwUpper = rwRaw.toUpperCase();
  const rw =
    !rwRaw || rwUpper === "SEMUA" || rwUpper === "ALL" || rwUpper === "SEMUA RW"
      ? ""
      : rwRaw.replace(/^RW\s*/i, "").trim().padStart(2, "0");

  const domRaw = filter?.domisili?.trim() ?? "";
  const domUpper = domRaw.toUpperCase();
  const domisiliLabel =
    domUpper === "WARGA ASLI" || domUpper === "WARGA_ASLI"
      ? "Warga Asli"
      : domUpper === "WARGA LUAR" || domUpper === "WARGA_LUAR"
        ? "Warga Luar"
        : "Semua Domisili";

  return { rw, domisili: domisiliLabel };
}

// ─── Count & Impact Simulation ────────────────────────────────────────────────

async function hitungDistribusiSasaranUsia(
  aturanLama: readonly AturanStatusUsiaItem[],
  aturanBaru: readonly AturanStatusUsiaItem[],
  filter?: StatusUsiaPreviewFilter,
  db: Pick<typeof prisma, "master_warga"> | Prisma.TransactionClient = prisma,
): Promise<{
  saat_ini: StatusUsiaCounts;
  estimasi: StatusUsiaCounts;
  delta: StatusUsiaCounts;
  total_warga_aktif: number;
  total_status_medis_dikecualikan: number;
  total_warga_berubah: number;
  perpindahan: PerpindahanSasaranItem[];
}> {
  const whereClause = buildActiveWargaWhereForPreview(filter);
  const rows = await db.master_warga.findMany({
    where: whereClause,
    select: {
      tanggal_lahir: true,
      tanggal_meninggal: true,
      status_medis: true,
      jenis_kelamin: true,
    },
  });

  const saatIni = createZeroCounts();
  const estimasi = createZeroCounts();
  const transitionMap = new Map<string, PerpindahanSasaranItem>();
  const defaultRefDate = getRefDate(null);

  let totalStatusMedis = 0;
  let totalBerubah = 0;

  for (const row of rows) {
    const jk = FROM_PRISMA_JK[row.jenis_kelamin] ?? String(row.jenis_kelamin);
    const sm = row.status_medis
      ? (FROM_PRISMA_SM[row.status_medis] ?? String(row.status_medis))
      : null;

    const refDate = row.tanggal_meninggal
      ? getRefDate(row.tanggal_meninggal)
      : defaultRefDate;
    const usia = hitungUsia(row.tanggal_lahir, refDate);
    const usiaBulan = hitungUsiaBulan(row.tanggal_lahir, refDate);

    const sasaranLama = hitungSasaranIndividu(
      usiaBulan,
      usia,
      sm,
      jk,
      aturanLama,
    );
    const sasaranBaru = hitungSasaranIndividu(
      usiaBulan,
      usia,
      sm,
      jk,
      aturanBaru,
    );

    if (isStatusMedis(sasaranLama) || isStatusMedis(sasaranBaru)) {
      totalStatusMedis += 1;
      continue;
    }

    const fromKey = sasaranLama as KodeStatusUsia;
    const toKey = sasaranBaru as KodeStatusUsia;
    saatIni[fromKey] += 1;
    estimasi[toKey] += 1;

    if (fromKey !== toKey) {
      totalBerubah += 1;
      const key = `${fromKey}__${toKey}`;
      const existing = transitionMap.get(key);
      if (existing) {
        existing.jumlah += 1;
      } else {
        transitionMap.set(key, { dari: fromKey, ke: toKey, jumlah: 1 });
      }
    }
  }

  const delta = createZeroCounts();
  for (const kode of URUTAN_STATUS_USIA) {
    delta[kode] = estimasi[kode] - saatIni[kode];
  }

  const perpindahan = Array.from(transitionMap.values()).sort(
    (a, b) => b.jumlah - a.jumlah || a.dari.localeCompare(b.dari),
  );

  return {
    saat_ini: saatIni,
    estimasi,
    delta,
    total_warga_aktif: rows.length,
    total_status_medis_dikecualikan: totalStatusMedis,
    total_warga_berubah: totalBerubah,
    perpindahan,
  };
}

/**
 * Simulasi dampak perubahan draft aturan Status Usia terhadap warga aktif.
 * Tidak mengubah database sama sekali.
 */
export async function previewDampakAturanStatusUsia(
  draftRules: readonly AturanStatusUsiaItem[],
  filter?: StatusUsiaPreviewFilter,
): Promise<StatusUsiaPreviewResult> {
  const validation = validateAturanStatusUsiaTahap1(draftRules);
  if (!validation.valid) {
    throw new AturanStatusUsiaValidationError(validation.errors);
  }

  const [aturanSaatIni, statusKunci] = await Promise.all([
    getAturanStatusUsiaAktif({ bypassCache: true }),
    getStatusKunciAntreanAktif(),
  ]);

  const distribusi = await hitungDistribusiSasaranUsia(
    aturanSaatIni,
    draftRules,
    filter,
  );

  const perubahan = formatAturanChangesSummary(aturanSaatIni, draftRules);

  return {
    aturan_saat_ini: aturanSaatIni,
    aturan_draft: cloneAturanStatusUsia(draftRules),
    perubahan,
    ...distribusi,
    status_kunci: statusKunci,
    filter: normalizeFilterLabels(filter),
  };
}

// ─── History Retrieval ────────────────────────────────────────────────────────

function parseSnapshotArray(raw: Prisma.JsonValue): AturanStatusUsiaItem[] {
  if (!Array.isArray(raw)) return cloneDefaultAturanStatusUsia();
  const rows = raw
    .filter(
      (item): item is Prisma.JsonObject =>
        Boolean(item && typeof item === "object" && !Array.isArray(item)),
    )
    .map((item) => ({
      kode: String(item.kode ?? ""),
      urutan: Number(item.urutan ?? 0),
      nama: String(item.nama ?? ""),
      satuan: String(item.satuan ?? ""),
      batas_bawah: Number(item.batas_bawah ?? 0),
      batas_atas:
        item.batas_atas === null || item.batas_atas === undefined
          ? null
          : Number(item.batas_atas),
      kelompok_form: String(item.kelompok_form ?? ""),
      kluster: String(item.kluster ?? ""),
    }));
  return buildAturanFromRawRows(rows);
}

/**
 * Mengambil riwayat perubahan aturan Status Usia (terbaru → terlama).
 */
export async function getRiwayatAturanStatusUsia(
  limit = 30,
): Promise<RiwayatAturanStatusUsiaItem[]> {
  const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
  try {
    const rows = await prisma.riwayat_aturan_status_usia.findMany({
      orderBy: [{ diperbarui_pada: "desc" }, { id: "desc" }],
      take: safeLimit,
    });

    return rows.map((row) => ({
      id: row.id,
      aturan_snapshot_lama: parseSnapshotArray(row.aturan_snapshot_lama),
      aturan_snapshot_baru: parseSnapshotArray(row.aturan_snapshot_baru),
      ringkasan_perubahan: row.ringkasan_perubahan,
      jumlah_warga_dampak: row.jumlah_warga_dampak,
      diubah_oleh_modul: row.diubah_oleh_modul,
      nama_aktor_snapshot: row.nama_aktor_snapshot,
      diperbarui_pada: row.diperbarui_pada.toISOString(),
    }));
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.warn(
        "[status-usia] Gagal membaca riwayat_aturan_status_usia:",
        error instanceof Error ? error.message : String(error),
      );
    }
    return [];
  }
}

// ─── Overview for Submenu Page ────────────────────────────────────────────────

/**
 * Mengambil seluruh data awal untuk halaman submenu Status Usia.
 */
export async function getStatusUsiaOverview(): Promise<StatusUsiaOverview> {
  const [{ aturan, usingFallback }, statusKunci, riwayat] = await Promise.all([
    fetchAturanWithMeta({ bypassCache: true }),
    getStatusKunciAntreanAktif(),
    getRiwayatAturanStatusUsia(20),
  ]);

  const distribusi = await hitungDistribusiSasaranUsia(aturan, aturan);

  return {
    aturan,
    menggunakan_default_fallback: usingFallback,
    status_kunci: statusKunci,
    jumlah_warga_saat_ini: distribusi.saat_ini,
    total_warga_aktif: distribusi.total_warga_aktif,
    total_status_medis_dikecualikan: distribusi.total_status_medis_dikecualikan,
    riwayat,
    timestamp: new Date().toISOString(),
  };
}

// ─── Save Rules Atomically ────────────────────────────────────────────────────

/**
 * Menyinkronkan `sasaran_individu_snapshot` khusus **bulan berjalan** saja.
 * Arsip `snapshot_sasaran_bulanan` bulan lampau tetap immutable dan TIDAK disentuh.
 */
async function sinkronkanSnapshotBulanBerjalanDenganAturan(
  nextRules: readonly AturanStatusUsiaItem[],
  tx: Prisma.TransactionClient,
): Promise<number> {
  const bulanTahunBerjalan = getCurrentMonthStartJakarta();
  const defaultRefDate = getRefDate(null);

  const snapshots = await tx.snapshot_sasaran_bulanan.findMany({
    where: {
      bulan_tahun: bulanTahunBerjalan,
    },
    select: {
      id: true,
      jenis_kelamin_snapshot: true,
      tanggal_lahir_snapshot: true,
      status_medis_snapshot: true,
      status_keaktifan_snapshot: true,
      sasaran_individu_snapshot: true,
      master_warga: {
        select: {
          tanggal_meninggal: true,
        },
      },
    },
  });

  if (snapshots.length === 0) {
    return 0;
  }

  const updateIdsBySasaran = new Map<string, number[]>();

  for (const snap of snapshots) {
    const jk =
      FROM_PRISMA_JK[snap.jenis_kelamin_snapshot] ??
      String(snap.jenis_kelamin_snapshot);
    const sm = snap.status_medis_snapshot
      ? (FROM_PRISMA_SM[snap.status_medis_snapshot] ??
        String(snap.status_medis_snapshot))
      : null;

    const freezeDate =
      snap.status_keaktifan_snapshot === "MENINGGAL"
        ? snap.master_warga?.tanggal_meninggal ?? null
        : null;
    const refDate = freezeDate ? getRefDate(freezeDate) : defaultRefDate;

    const usia = hitungUsia(snap.tanggal_lahir_snapshot, refDate);
    const usiaBulan = hitungUsiaBulan(snap.tanggal_lahir_snapshot, refDate);
    const sasaranBaru = hitungSasaranIndividu(
      usiaBulan,
      usia,
      sm,
      jk,
      nextRules,
    );

    if (sasaranBaru !== snap.sasaran_individu_snapshot) {
      const ids = updateIdsBySasaran.get(sasaranBaru) ?? [];
      ids.push(snap.id);
      updateIdsBySasaran.set(sasaranBaru, ids);
    }
  }

  let updatedCount = 0;
  for (const [sasaranBaru, ids] of updateIdsBySasaran.entries()) {
    const BATCH_SIZE = 500;
    for (let i = 0; i < ids.length; i += BATCH_SIZE) {
      const chunk = ids.slice(i, i + BATCH_SIZE);
      const res = await tx.snapshot_sasaran_bulanan.updateMany({
        where: {
          id: { in: chunk },
          // Pengaman ganda: pastikan tidak pernah menyentuh bulan lampau
          bulan_tahun: bulanTahunBerjalan,
        },
        data: {
          sasaran_individu_snapshot: sasaranBaru,
        },
      });
      updatedCount += res.count;
    }
  }

  return updatedCount;
}

export interface SaveAturanStatusUsiaOptions {
  actorModule?: string;
  namaAktorSnapshot?: string;
}

/**
 * Menyimpan perubahan 7 aturan Status Usia secara atomik:
 *   1. Validasi ketat Tahap 1 (anti gap, anti overlap, batas lintas-form terkunci).
 *   2. Kunci transaksi (advisory lock) + verifikasi ulang tidak ada antrean aktif hari ini.
 *   3. Hitung dampak warga aktif.
 *   4. Upsert 7 baris `aturan_status_usia`.
 *   5. Sinkronkan `snapshot_sasaran_bulanan.sasaran_individu_snapshot` khusus bulan berjalan.
 *   6. Catat `riwayat_aturan_status_usia`.
 *   7. Invalidasi cache aturan, cache sasaran warga, cache beranda, dan catat `log_aktivitas`.
 */
export async function simpanAturanStatusUsia(
  draftRules: readonly AturanStatusUsiaItem[],
  options: SaveAturanStatusUsiaOptions = {},
): Promise<SaveAturanStatusUsiaResult> {
  const validation = validateAturanStatusUsiaTahap1(draftRules);
  if (!validation.valid) {
    throw new AturanStatusUsiaValidationError(validation.errors);
  }

  const actorModule = options.actorModule?.trim() || "Bidan";

  const txResult = await prisma.$transaction(
    async (tx) => {
      // Cegah race condition antar penyimpanan aturan secara paralel
      if (typeof tx.$queryRaw === "function") {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(${STATUS_USIA_ADVISORY_LOCK_KEY})::text`;
      }

      // Wajib cek ulang antrean aktif di dalam transaksi (anti race condition)
      const statusKunci = await getStatusKunciAntreanAktif(tx);
      if (statusKunci.terkunci) {
        throw new AturanStatusUsiaLockedError(statusKunci.jumlah_antrean_aktif);
      }

      const aturanLama = await getAturanStatusUsiaAktif({
        bypassCache: true,
        db: tx,
      });

      const perubahan = formatAturanChangesSummary(aturanLama, draftRules);
      if (perubahan.length === 0) {
        return {
          changed: false,
          aturan: aturanLama,
          perubahan: [],
          jumlah_warga_dampak: 0,
          jumlah_snapshot_disinkronkan: 0,
          status_kunci: statusKunci,
          riwayat_entry: null,
          namaAktorSnapshot: "",
          ringkasan: "",
        };
      }

      // Hitung dampak warga aktif dalam transaksi yang sama
      const distribusi = await hitungDistribusiSasaranUsia(
        aturanLama,
        draftRules,
        undefined,
        tx,
      );

      // Resolusi nama aktor dari sesi/database (bukan input bebas client)
      let namaAktorSnapshot = options.namaAktorSnapshot?.trim() || "";
      if (!namaAktorSnapshot) {
        const bidan = await tx.bidan.findFirst({
          orderBy: { id: "asc" },
          select: { nama_bidan: true },
        });
        namaAktorSnapshot = bidan?.nama_bidan?.trim() || "Bidan Desa";
      }

      // Upsert 7 baris aturan secara atomik
      for (const rule of draftRules) {
        await tx.aturan_status_usia.upsert({
          where: { kode: rule.kode },
          update: {
            urutan: rule.urutan,
            nama: rule.nama,
            satuan: rule.satuan,
            batas_bawah: rule.batas_bawah,
            batas_atas: rule.batas_atas,
            kelompok_form: rule.kelompok_form,
            kluster: rule.kluster,
            updated_by: namaAktorSnapshot,
          },
          create: {
            kode: rule.kode,
            urutan: rule.urutan,
            nama: rule.nama,
            satuan: rule.satuan,
            batas_bawah: rule.batas_bawah,
            batas_atas: rule.batas_atas,
            kelompok_form: rule.kelompok_form,
            kluster: rule.kluster,
            updated_by: namaAktorSnapshot,
          },
        });
      }

      // Sinkronkan snapshot sasaran khusus bulan berjalan (arsip bulan lampau tetap immutable)
      const jumlahSnapshotDisinkronkan =
        await sinkronkanSnapshotBulanBerjalanDenganAturan(draftRules, tx);

      const ringkasan = buildRingkasanPerubahanText(perubahan);

      const riwayatRow = await tx.riwayat_aturan_status_usia.create({
        data: {
          aturan_snapshot_lama:
            cloneAturanStatusUsia(aturanLama) as unknown as Prisma.InputJsonValue,
          aturan_snapshot_baru:
            cloneAturanStatusUsia(draftRules) as unknown as Prisma.InputJsonValue,
          ringkasan_perubahan: ringkasan,
          jumlah_warga_dampak: distribusi.total_warga_berubah,
          diubah_oleh_modul: actorModule,
          nama_aktor_snapshot: namaAktorSnapshot,
        },
      });

      const riwayatEntry: RiwayatAturanStatusUsiaItem = {
        id: riwayatRow.id,
        aturan_snapshot_lama: cloneAturanStatusUsia(aturanLama),
        aturan_snapshot_baru: cloneAturanStatusUsia(draftRules),
        ringkasan_perubahan: riwayatRow.ringkasan_perubahan,
        jumlah_warga_dampak: riwayatRow.jumlah_warga_dampak,
        diubah_oleh_modul: riwayatRow.diubah_oleh_modul,
        nama_aktor_snapshot: riwayatRow.nama_aktor_snapshot,
        diperbarui_pada: riwayatRow.diperbarui_pada.toISOString(),
      };

      return {
        changed: true,
        aturan: cloneAturanStatusUsia(draftRules),
        perubahan,
        jumlah_warga_dampak: distribusi.total_warga_berubah,
        jumlah_snapshot_disinkronkan: jumlahSnapshotDisinkronkan,
        status_kunci: statusKunci,
        riwayat_entry: riwayatEntry,
        namaAktorSnapshot,
        ringkasan,
      };
    },
    {
      maxWait: 15_000,
      timeout: 30_000,
    },
  );

  // Invalidasi cache & pencatatan log aktivitas setelah transaksi commit
  if (txResult.changed) {
    invalidateAturanStatusUsiaCache();

    // Import dinamis untuk menghindari circular dependency module level
    try {
      const { invalidateSasaranCache } = await import("@/server/warga");
      invalidateSasaranCache();
    } catch (err) {
      console.warn("[status-usia] Gagal invalidasi sasaranCountCache:", err);
    }

    try {
      const { clearBerandaStatsCache } = await import("@/server/beranda");
      clearBerandaStatsCache();
    } catch (err) {
      console.warn("[status-usia] Gagal invalidasi berandaStatsCache:", err);
    }

    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Warning",
      nama_aktor_snapshot: txResult.namaAktorSnapshot,
      jabatan_aktor_snapshot: actorModule,
      deskripsi_aktivitas: `Memperbarui aturan Status Usia (${txResult.ringkasan}) — ${txResult.jumlah_warga_dampak} warga terdampak`,
    });
  }

  return {
    changed: txResult.changed,
    aturan: txResult.aturan,
    perubahan: txResult.perubahan,
    jumlah_warga_dampak: txResult.jumlah_warga_dampak,
    jumlah_snapshot_disinkronkan: txResult.jumlah_snapshot_disinkronkan,
    status_kunci: txResult.status_kunci,
    riwayat_entry: txResult.riwayat_entry,
  };
}
