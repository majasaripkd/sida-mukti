/**
 * Service Layer — Pengelolaan Wilayah RT/RW Dinamis
 * server-only: import ini tidak boleh digunakan pada client components.
 *
 * Mengikuti pola arsitektur `src/server/status-usia.ts`:
 *   - Cache singkat in-memory (TTL 10 detik) dengan invalidasi otomatis saat mutasi.
 *   - Fallback baca aman bila tabel wilayah belum tersedia (sebelum migrasi SQL aditif).
 *   - Seluruh operasi mutasi berjalan dalam transaksi atomik `prisma.$transaction`.
 *   - Hapus permanen (hard-delete) hanya diizinkan bila total referensi di 6 tabel = 0;
 *     selain itu otomatis menggunakan nonaktif (soft-delete `is_active = false`).
 *   - Snapshot historis bulan lampau (`snapshot_sasaran_bulanan`) tidak pernah diubah.
 */

import "server-only";

import prisma from "@/lib/prisma";
import {
  DEFAULT_RW_CODES,
  formatRtRw,
  formatRwLabel,
  normalizeKodeWilayah,
  normalizeRtFilterValue,
  normalizeRwFilterValue,
  parseRtRwParts,
  sortKodeWilayah,
  type WilayahOptionsPayload,
  type WilayahRtItem,
  type WilayahRwItem,
} from "@/lib/wilayah-config";
import type {
  CreateWilayahInput,
  DeleteWilayahInput,
  PreviewWilayahInput,
  UpdateWilayahInput,
} from "@/lib/validations/wilayah";
import { recordLogAktivitas } from "@/server/log-aktivitas";
import type { Prisma } from "@prisma/client";

// ─── Constants & Errors ───────────────────────────────────────────────────────

const WILAYAH_CACHE_TTL_MS = 10_000;

export class WilayahTableNotReadyError extends Error {
  readonly statusCode = 503;

  constructor() {
    super(
      "Tabel wilayah RT/RW belum tersedia di database. Jalankan migrasi SQL aditif terlebih dahulu.",
    );
    this.name = "WilayahTableNotReadyError";
  }
}

export class WilayahValidationError extends Error {
  readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = "WilayahValidationError";
  }
}

export class WilayahConflictError extends Error {
  readonly statusCode = 409;

  constructor(message: string) {
    super(message);
    this.name = "WilayahConflictError";
  }
}

export class WilayahNotFoundError extends Error {
  readonly statusCode = 404;

  constructor(message: string) {
    super(message);
    this.name = "WilayahNotFoundError";
  }
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface WilayahReferenceBreakdown {
  master_warga: number;
  master_warga_aktif: number;
  master_warga_nonaktif: number;
  kader: number;
  bidan: number;
  riwayat_bidan: number;
  jadwal_posyandu: number;
  riwayat_pendaftaran: number;
  snapshot_sasaran_bulanan: number;
  total_referensi: number;
}

export interface WilayahRtDetail extends WilayahRtItem {
  referensi: WilayahReferenceBreakdown;
}

export interface WilayahRwDetail extends Omit<WilayahRwItem, "daftar_rt"> {
  referensi: WilayahReferenceBreakdown;
  daftar_rt: WilayahRtDetail[];
}

export interface RiwayatPerubahanWilayahItem {
  id: number;
  aksi: string;
  target_tipe: string;
  target_kode: string;
  detail_json: Prisma.JsonValue | null;
  ringkasan_perubahan: string;
  jumlah_warga_dampak: number;
  diubah_oleh_modul: string;
  nama_aktor_snapshot: string;
  diperbarui_pada: string;
}

export interface WilayahManagementOverview {
  rw_list: WilayahRwDetail[];
  options: WilayahOptionsPayload;
  riwayat: RiwayatPerubahanWilayahItem[];
  menggunakan_default_fallback: boolean;
  timestamp: string;
}

export interface WilayahPreviewResult {
  tipe: "RW" | "RT";
  kode_rw: string;
  kode_rt: string | null;
  target_label: string;
  aksi: PreviewWilayahInput["aksi"];
  referensi: WilayahReferenceBreakdown;
  can_hard_delete: boolean;
  mode_eksekusi: "HARD_DELETE" | "SOFT_DELETE" | "REASSIGN" | "REACTIVATE";
  alasan_mode: string;
  jumlah_warga_akan_dipindah: number;
  ke_rt_rw: string | null;
  sampel_warga: Array<{
    id: number;
    nama: string;
    rt_rw: string;
    status_keaktifan_warga: string;
  }>;
  peringatan: string[];
}

export interface WilayahMutationResult {
  mode?: "HARD_DELETE" | "SOFT_DELETE" | "CREATED" | "UPDATED" | "REASSIGNED";
  message: string;
  target_kode: string;
  jumlah_warga_dipindah?: number;
  referensi_sebelum?: WilayahReferenceBreakdown;
  referensi_sesudah?: WilayahReferenceBreakdown;
}

export interface WilayahActorInfo {
  actorModule?: string;
  namaAktorSnapshot?: string;
}

// ─── In-Memory Short TTL Cache ────────────────────────────────────────────────

const wilayahOptionsCache = new Map<
  string,
  { payload: WilayahOptionsPayload; expiresAt: number }
>();

export function invalidateWilayahCache(): void {
  wilayahOptionsCache.clear();
}

// ─── Low-Level Helpers ────────────────────────────────────────────────────────

type DbClient = Prisma.TransactionClient | typeof prisma;

function isMissingWilayahTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: string }).code;
  if (code === "P2021") return true;
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes("does not exist") &&
    (msg.includes("wilayah_rw") ||
      msg.includes("wilayah_rt") ||
      msg.includes("riwayat_perubahan_wilayah"))
  );
}

function emptyBreakdown(): WilayahReferenceBreakdown {
  return {
    master_warga: 0,
    master_warga_aktif: 0,
    master_warga_nonaktif: 0,
    kader: 0,
    bidan: 0,
    riwayat_bidan: 0,
    jadwal_posyandu: 0,
    riwayat_pendaftaran: 0,
    snapshot_sasaran_bulanan: 0,
    total_referensi: 0,
  };
}

function toJsonObject(obj: WilayahReferenceBreakdown): Prisma.InputJsonObject {
  return { ...obj };
}

function finalizeBreakdown(
  raw: Omit<WilayahReferenceBreakdown, "total_referensi">,
): WilayahReferenceBreakdown {
  return {
    ...raw,
    total_referensi:
      raw.master_warga +
      raw.kader +
      raw.bidan +
      raw.riwayat_bidan +
      raw.jadwal_posyandu +
      raw.riwayat_pendaftaran +
      raw.snapshot_sasaran_bulanan,
  };
}

function buildRtCandidates(kodeRt: string): string[] {
  const padded = kodeRt.padStart(2, "0");
  const unpadded = String(Number.parseInt(padded, 10));
  return padded !== unpadded ? [padded, unpadded] : [padded];
}

function buildRwCandidates(kodeRw: string): string[] {
  const padded = kodeRw.padStart(2, "0");
  const unpadded = String(Number.parseInt(padded, 10));
  return padded !== unpadded ? [padded, unpadded] : [padded];
}

// ─── Exact Prisma Filter Builders (Reusable Across All Server Modules) ────────

/**
 * Menghasilkan kondisi Prisma untuk mencocokkan nilai RW secara presisi pada segmen setelah `/`.
 * Untuk `snapshot_sasaran_bulanan.rt_rw_snapshot`, set `includeBareRw: true` agar nilai
 * historis lama yang hanya menyimpan `"01"` atau `"1"` tetap ikut cocok.
 */
export function buildExactRwFieldFilter(
  fieldName: "rt_rw" | "rt_rw_saat_daftar" | "rt_rw_snapshot",
  rwFilter?: string | null,
  options?: { includeBareRw?: boolean },
): Record<string, unknown> | null {
  const rwCode = normalizeRwFilterValue(rwFilter);
  if (!rwCode) return null;

  const candidates = buildRwCandidates(rwCode);
  const orClauses: Record<string, unknown>[] = candidates.map((c) => ({
    [fieldName]: { endsWith: `/${c}` },
  }));

  if (options?.includeBareRw) {
    orClauses.push({ [fieldName]: { in: candidates } });
  }

  return orClauses.length === 1 ? orClauses[0]! : { OR: orClauses };
}

/**
 * Menghasilkan kondisi Prisma untuk mencocokkan nilai RT secara presisi pada segmen sebelum `/`.
 * Menjamin RT `"01"` tidak pernah salah cocok dengan RW `"01"` (mis. `"02/01"`).
 */
export function buildExactRtFieldFilter(
  fieldName: "rt_rw" | "rt_rw_saat_daftar" | "rt_rw_snapshot",
  rtFilter?: string | null,
): Record<string, unknown> | null {
  const rtCode = normalizeRtFilterValue(rtFilter);
  if (!rtCode) return null;

  const candidates = buildRtCandidates(rtCode);
  const orClauses: Record<string, unknown>[] = candidates.map((c) => ({
    [fieldName]: { startsWith: `${c}/` },
  }));

  return orClauses.length === 1 ? orClauses[0]! : { OR: orClauses };
}

/**
 * Menghasilkan kondisi Prisma gabungan RW + RT secara presisi.
 * Apabila keduanya spesifik (mis. RT `"01"` & RW `"05"`), menggunakan pencocokan eksak
 * `"01/05"` (beserta varian tanpa leading zero bila ada data lama) agar optimal memakai indeks `master_warga(rt_rw)`.
 */
export function buildExactRtRwFieldFilter(
  fieldName: "rt_rw" | "rt_rw_saat_daftar" | "rt_rw_snapshot",
  rwFilter?: string | null,
  rtFilter?: string | null,
  options?: { includeBareRw?: boolean },
): Record<string, unknown> | null {
  const rwCode = normalizeRwFilterValue(rwFilter);
  const rtCode = normalizeRtFilterValue(rtFilter);

  if (rwCode && rtCode) {
    const exactPairs = new Set<string>();
    for (const rt of buildRtCandidates(rtCode)) {
      for (const rw of buildRwCandidates(rwCode)) {
        exactPairs.add(`${rt}/${rw}`);
      }
    }
    return { [fieldName]: { in: Array.from(exactPairs) } };
  }

  if (rtCode) {
    return buildExactRtFieldFilter(fieldName, rtCode);
  }

  if (rwCode) {
    return buildExactRwFieldFilter(fieldName, rwCode, options);
  }

  return null;
}

// ─── Actor Resolution ─────────────────────────────────────────────────────────

async function resolveActorSnapshot(
  actor?: WilayahActorInfo,
  db: DbClient = prisma,
): Promise<{ module: string; name: string }> {
  const actorModule = actor?.actorModule || "Bidan";
  if (actor?.namaAktorSnapshot?.trim()) {
    return { module: actorModule, name: actor.namaAktorSnapshot.trim() };
  }
  try {
    const bidan = await db.bidan.findFirst({
      select: { nama_bidan: true },
      orderBy: { id: "asc" },
    });
    if (bidan?.nama_bidan?.trim()) {
      return { module: actorModule, name: bidan.nama_bidan.trim() };
    }
  } catch {
    // Abaikan jika gagal membaca profil bidan
  }
  return { module: actorModule, name: "Bidan Desa" };
}

// ─── Payload Builder ──────────────────────────────────────────────────────────

function assemblePayload(
  rwList: WilayahRwItem[],
  includeHistorical: boolean,
  usingFallback: boolean,
): WilayahOptionsPayload {
  const sortedRws = [...rwList].sort((a, b) => {
    const na = Number.parseInt(a.kode_rw, 10);
    const nb = Number.parseInt(b.kode_rw, 10);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
    return a.kode_rw.localeCompare(b.kode_rw, "id");
  });

  const activeRwCodes: string[] = [];
  const allRwCodes: string[] = [];
  const allRtSet = new Set<string>();
  const rtByRw: Record<string, string[]> = {};
  const activeRtByRw: Record<string, string[]> = {};

  for (const rw of sortedRws) {
    rw.daftar_rt.sort((a, b) => {
      const na = Number.parseInt(a.kode_rt, 10);
      const nb = Number.parseInt(b.kode_rt, 10);
      if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
      return a.kode_rt.localeCompare(b.kode_rt, "id");
    });

    allRwCodes.push(rw.kode_rw);
    if (rw.is_active) {
      activeRwCodes.push(rw.kode_rw);
    }

    const rts = sortKodeWilayah(rw.daftar_rt.map((rt) => rt.kode_rt));
    const activeRts = sortKodeWilayah(
      rw.daftar_rt.filter((rt) => rt.is_active).map((rt) => rt.kode_rt),
    );

    rtByRw[rw.kode_rw] = rts;
    activeRtByRw[rw.kode_rw] = activeRts;

    if (includeHistorical) {
      rts.forEach((c) => allRtSet.add(c));
    } else if (rw.is_active) {
      activeRts.forEach((c) => allRtSet.add(c));
    }
  }

  return {
    rw_list: sortedRws,
    active_rw_codes: activeRwCodes,
    all_rw_codes: allRwCodes,
    all_rt_codes: sortKodeWilayah(allRtSet),
    rt_by_rw: rtByRw,
    active_rt_by_rw: activeRtByRw,
    include_historical: includeHistorical,
    menggunakan_default_fallback: usingFallback,
    timestamp: new Date().toISOString(),
  };
}

async function collectHistoricalPairs(
  db: DbClient = prisma,
  options?: { includeMasterWarga?: boolean; includeSnapshots?: boolean },
): Promise<{ rwCodes: Set<string>; rtRwPairs: Set<string> }> {
  const rwCodes = new Set<string>();
  const rtRwPairs = new Set<string>();
  const includeMasterWarga = options?.includeMasterWarga ?? true;
  const includeSnapshots = options?.includeSnapshots ?? true;

  const registerRaw = (raw?: string | null) => {
    const parsed = parseRtRwParts(raw);
    if (parsed.rw) {
      rwCodes.add(parsed.rw);
      if (parsed.rt) {
        rtRwPairs.add(formatRtRw(parsed.rt, parsed.rw));
      }
    }
  };

  try {
    const tasks: Promise<void>[] = [];
    if (includeMasterWarga) {
      tasks.push(
        db.master_warga
          .findMany({ distinct: ["rt_rw"], select: { rt_rw: true } })
          .then((rows) => rows.forEach((r) => registerRaw(r.rt_rw))),
      );
    }
    if (includeSnapshots) {
      tasks.push(
        db.snapshot_sasaran_bulanan
          .findMany({
            distinct: ["rt_rw_snapshot"],
            select: { rt_rw_snapshot: true },
          })
          .then((rows) => rows.forEach((r) => registerRaw(r.rt_rw_snapshot))),
      );
      tasks.push(
        db.riwayat_pendaftaran
          .findMany({
            distinct: ["rt_rw_saat_daftar"],
            select: { rt_rw_saat_daftar: true },
          })
          .then((rows) => rows.forEach((r) => registerRaw(r.rt_rw_saat_daftar))),
      );
    }
    await Promise.all(tasks);
  } catch {
    // Abaikan kegagalan parsial saat mengumpulkan riwayat tambahan
  }

  return { rwCodes, rtRwPairs };
}

function mergePairsIntoRwMap(
  rwMap: Map<string, WilayahRwItem>,
  extraRwCodes: Set<string>,
  extraRtRwPairs: Set<string>,
  markHistoricalOnly: boolean,
): void {
  for (const rwCode of extraRwCodes) {
    if (!rwMap.has(rwCode)) {
      rwMap.set(rwCode, {
        kode_rw: rwCode,
        label: formatRwLabel(rwCode),
        urutan: Number.parseInt(rwCode, 10) || 99,
        is_active: false,
        is_historical_only: markHistoricalOnly,
        daftar_rt: [],
      });
    } else if (markHistoricalOnly && !rwMap.get(rwCode)!.is_active) {
      rwMap.get(rwCode)!.is_historical_only = true;
    }
  }

  for (const pair of extraRtRwPairs) {
    const [kodeRt, kodeRw] = pair.split("/");
    if (!kodeRt || !kodeRw) continue;
    let rwEntry = rwMap.get(kodeRw);
    if (!rwEntry) {
      rwEntry = {
        kode_rw: kodeRw,
        label: formatRwLabel(kodeRw),
        urutan: Number.parseInt(kodeRw, 10) || 99,
        is_active: false,
        is_historical_only: markHistoricalOnly,
        daftar_rt: [],
      };
      rwMap.set(kodeRw, rwEntry);
    }
    const existingRt = rwEntry.daftar_rt.find((rt) => rt.kode_rt === kodeRt);
    if (!existingRt) {
      rwEntry.daftar_rt.push({
        kode_rt: kodeRt,
        kode_rw: kodeRw,
        rt_rw: pair,
        is_active: !markHistoricalOnly,
        is_historical_only: markHistoricalOnly,
      });
    } else if (markHistoricalOnly && !existingRt.is_active) {
      existingRt.is_historical_only = true;
    }
  }
}

// ─── Public Read API ──────────────────────────────────────────────────────────

/**
 * Mengambil opsi RW & RT dinamis untuk seluruh filter dropdown & form aplikasi.
 * Jika `includeHistorical = true`, menyertakan RW/RT nonaktif maupun pasangan yang
 * pernah tercatat pada snapshot/riwayat historis (khusus halaman Laporan & arsip).
 */
export async function getWilayahOptions(options?: {
  includeHistorical?: boolean;
  bypassCache?: boolean;
  db?: DbClient;
}): Promise<WilayahOptionsPayload> {
  const includeHistorical = Boolean(options?.includeHistorical);
  const hasCustomDb = Boolean(options?.db);
  const cacheKey = includeHistorical ? "with_historical" : "active_only";

  if (!options?.bypassCache && !hasCustomDb) {
    const cached = wilayahOptionsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.payload;
    }
  }

  const client = options?.db ?? prisma;

  try {
    const rwRows = await client.wilayah_rw.findMany({
      include: {
        daftar_rt: {
          orderBy: { kode_rt: "asc" },
        },
      },
      orderBy: [{ urutan: "asc" }, { kode_rw: "asc" }],
    });

    const rwMap = new Map<string, WilayahRwItem>();
    for (const row of rwRows) {
      rwMap.set(row.kode_rw, {
        id: row.id,
        kode_rw: row.kode_rw,
        label: row.label,
        urutan: row.urutan,
        is_active: row.is_active,
        is_historical_only: false,
        daftar_rt: row.daftar_rt.map((rt) => ({
          id: rt.id,
          kode_rt: rt.kode_rt,
          kode_rw: rt.kode_rw,
          rt_rw: formatRtRw(rt.kode_rt, rt.kode_rw),
          is_active: rt.is_active,
          is_historical_only: false,
        })),
      });
    }

    if (includeHistorical) {
      const { rwCodes, rtRwPairs } = await collectHistoricalPairs(client, {
        includeMasterWarga: true,
        includeSnapshots: true,
      });
      mergePairsIntoRwMap(rwMap, rwCodes, rtRwPairs, true);
    }

    const payload = assemblePayload(
      Array.from(rwMap.values()),
      includeHistorical,
      false,
    );

    // Jangan simpan hasil kosong ke cache agar data yang baru di-seed segera terbaca
    if (!hasCustomDb && payload.rw_list.length > 0) {
      wilayahOptionsCache.set(cacheKey, {
        payload,
        expiresAt: Date.now() + WILAYAH_CACHE_TTL_MS,
      });
    } else if (!hasCustomDb && payload.rw_list.length === 0) {
      console.warn(
        "[wilayah] Tabel wilayah_rw kosong; cache tidak disimpan agar pembaruan/seed segera terbaca.",
      );
    }

    return payload;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    if (hasCustomDb) {
      console.warn(
        "[wilayah] Gagal membaca tabel wilayah_rw/wilayah_rt di dalam transaksi/client kustom:",
        errorMessage,
      );
      throw error;
    }
    if (isMissingWilayahTableError(error)) {
      console.warn(
        "[wilayah] Tabel wilayah_rw/wilayah_rt belum tersedia di database, menggunakan fallback aman:",
        errorMessage,
      );
    } else {
      console.warn(
        "[wilayah] Gagal membaca tabel wilayah_rw/wilayah_rt, menggunakan fallback aman:",
        errorMessage,
      );
    }

    // Fallback aman sebelum migrasi SQL aditif dijalankan di environment tertentu
    const rwMap = new Map<string, WilayahRwItem>();
    DEFAULT_RW_CODES.forEach((code, idx) => {
      rwMap.set(code, {
        kode_rw: code,
        label: formatRwLabel(code),
        urutan: idx + 1,
        is_active: true,
        daftar_rt: [],
      });
    });

    const { rwCodes, rtRwPairs } = await collectHistoricalPairs(client, {
      includeMasterWarga: true,
      includeSnapshots: includeHistorical,
    });
    for (const rwCode of rwCodes) {
      if (!rwMap.has(rwCode)) {
        rwMap.set(rwCode, {
          kode_rw: rwCode,
          label: formatRwLabel(rwCode),
          urutan: Number.parseInt(rwCode, 10) || 99,
          is_active: true,
          daftar_rt: [],
        });
      }
    }
    for (const pair of rtRwPairs) {
      const [kodeRt, kodeRw] = pair.split("/");
      if (!kodeRt || !kodeRw) continue;
      const rwEntry = rwMap.get(kodeRw);
      if (rwEntry && !rwEntry.daftar_rt.some((rt) => rt.kode_rt === kodeRt)) {
        rwEntry.daftar_rt.push({
          kode_rt: kodeRt,
          kode_rw: kodeRw,
          rt_rw: pair,
          is_active: true,
        });
      }
    }

    const fallbackPayload = assemblePayload(
      Array.from(rwMap.values()),
      includeHistorical,
      true,
    );
    return fallbackPayload;
  }
}

/**
 * Mengembalikan daftar kode RW aktif dari single source of truth (fallback ke 01–05 bila tabel belum ada).
 */
export async function getActiveRwCodes(options?: {
  db?: DbClient;
  bypassCache?: boolean;
}): Promise<string[]> {
  const payload = await getWilayahOptions({
    includeHistorical: false,
    db: options?.db,
    bypassCache: options?.bypassCache,
  });
  return payload.active_rw_codes.length > 0
    ? payload.active_rw_codes
    : [...DEFAULT_RW_CODES];
}

/**
 * Validasi sisi server apakah nilai `rt_rw` mengacu pada RW aktif & bukan RT nonaktif.
 * Tetap aman pada mode fallback (sebelum migrasi tabel wilayah dijalankan).
 */
export async function assertRtRwSelectable(
  rtRw: string,
  options?: { db?: DbClient; allowExisting?: string | null },
): Promise<void> {
  const trimmed = rtRw.trim();
  const parsed = parseRtRwParts(trimmed);
  if (!parsed.rt || !parsed.rw) {
    throw new WilayahValidationError(
      "Format RT/RW tidak valid. Gunakan format DD/RW (contoh: 01/05). RT: 01–99, RW: 01–99.",
    );
  }

  // Izinkan mempertahankan nilai lama warga/kader/bidan saat mengedit field lain
  if (options?.allowExisting) {
    const prev = parseRtRwParts(options.allowExisting);
    if (prev.rt === parsed.rt && prev.rw === parsed.rw) {
      return;
    }
  }

  const hasCustomDb = Boolean(options?.db);
  const client = options?.db ?? prisma;
  try {
    const rwRecord = await client.wilayah_rw.findUnique({
      where: { kode_rw: parsed.rw },
      include: {
        daftar_rt: {
          where: { kode_rt: parsed.rt },
          take: 1,
        },
      },
    });

    if (!rwRecord) {
      throw new WilayahValidationError(
        `RW ${parsed.rw} belum terdaftar pada pengelolaan RT/RW.`,
      );
    }
    if (!rwRecord.is_active) {
      throw new WilayahValidationError(
        `RW ${parsed.rw} sedang dinonaktifkan dan tidak dapat dipilih untuk data baru.`,
      );
    }
    const rtRecord = rwRecord.daftar_rt[0];
    if (rtRecord && !rtRecord.is_active) {
      throw new WilayahValidationError(
        `RT ${parsed.rt}/RW ${parsed.rw} sedang dinonaktifkan dan tidak dapat dipilih untuk data baru.`,
      );
    }
  } catch (error) {
    if (error instanceof WilayahValidationError) throw error;
    if (isMissingWilayahTableError(error)) {
      if (hasCustomDb) {
        console.warn(
          "[wilayah] Tabel wilayah_rw/wilayah_rt belum tersedia saat validasi RT/RW di dalam transaksi/client kustom.",
        );
        throw error;
      }
      console.warn(
        "[wilayah] Tabel wilayah_rw/wilayah_rt belum tersedia saat validasi RT/RW, melanjutkan mode fallback.",
      );
      return;
    }
    throw error;
  }
}

/**
 * Validasi sisi server apakah kode RW tunggal (mis. `jadwal_posyandu.rw`) aktif.
 */
export async function assertRwSelectable(
  rwRaw: string,
  options?: { db?: DbClient; allowExisting?: string | null },
): Promise<string> {
  const rwCode = normalizeKodeWilayah(rwRaw);
  if (!rwCode) {
    throw new WilayahValidationError(
      "Wilayah RW harus berupa angka 2 digit antara 01 hingga 99.",
    );
  }

  if (options?.allowExisting) {
    const prevRw = normalizeKodeWilayah(options.allowExisting);
    if (prevRw === rwCode) return rwCode;
  }

  const hasCustomDb = Boolean(options?.db);
  const client = options?.db ?? prisma;
  try {
    const rwRecord = await client.wilayah_rw.findUnique({
      where: { kode_rw: rwCode },
      select: { kode_rw: true, is_active: true },
    });
    if (!rwRecord) {
      throw new WilayahValidationError(
        `RW ${rwCode} belum terdaftar pada pengelolaan RT/RW.`,
      );
    }
    if (!rwRecord.is_active) {
      throw new WilayahValidationError(
        `RW ${rwCode} sedang dinonaktifkan dan tidak dapat dipilih untuk jadwal baru.`,
      );
    }
  } catch (error) {
    if (error instanceof WilayahValidationError) throw error;
    if (isMissingWilayahTableError(error)) {
      if (hasCustomDb) {
        console.warn(
          "[wilayah] Tabel wilayah_rw belum tersedia saat validasi RW di dalam transaksi/client kustom.",
        );
        throw error;
      }
      console.warn(
        "[wilayah] Tabel wilayah_rw belum tersedia saat validasi RW, melanjutkan mode fallback.",
      );
      return rwCode;
    }
    throw error;
  }

  return rwCode;
}

// ─── Reference Counting Across All 6 Operational & Historical Tables ──────────

export async function countWilayahReferences(
  params: { tipe: "RW" | "RT"; kode_rw: string; kode_rt?: string },
  db: DbClient = prisma,
): Promise<WilayahReferenceBreakdown> {
  const kodeRw = normalizeKodeWilayah(params.kode_rw);
  const kodeRt =
    params.tipe === "RT" && params.kode_rt
      ? normalizeKodeWilayah(params.kode_rt)
      : null;

  if (!kodeRw) return emptyBreakdown();
  if (params.tipe === "RT" && !kodeRt) return emptyBreakdown();

  const wargaWhere = buildExactRtRwFieldFilter("rt_rw", kodeRw, kodeRt) ?? {};
  const riwayatWhere =
    buildExactRtRwFieldFilter("rt_rw_saat_daftar", kodeRw, kodeRt) ?? {};
  const snapshotWhere =
    buildExactRtRwFieldFilter("rt_rw_snapshot", kodeRw, kodeRt, {
      includeBareRw: params.tipe === "RW",
    }) ?? {};

  const rwCandidates = buildRwCandidates(kodeRw);

  const [
    masterWargaAktif,
    masterWargaNonaktif,
    kaderCount,
    bidanCount,
    riwayatBidanCount,
    jadwalCount,
    riwayatCount,
    snapshotCount,
  ] = await Promise.all([
    db.master_warga.count({
      where: {
        AND: [wargaWhere, { status_keaktifan_warga: "AKTIF" }],
      },
    }),
    db.master_warga.count({
      where: {
        AND: [wargaWhere, { status_keaktifan_warga: { not: "AKTIF" } }],
      },
    }),
    db.kader.count({ where: wargaWhere }),
    db.bidan.count({ where: wargaWhere }),
    db.riwayat_bidan.count({ where: wargaWhere }),
    params.tipe === "RW"
      ? db.jadwal_posyandu.count({ where: { rw: { in: rwCandidates } } })
      : Promise.resolve(0),
    db.riwayat_pendaftaran.count({ where: riwayatWhere }),
    db.snapshot_sasaran_bulanan.count({ where: snapshotWhere }),
  ]);

  return finalizeBreakdown({
    master_warga: masterWargaAktif + masterWargaNonaktif,
    master_warga_aktif: masterWargaAktif,
    master_warga_nonaktif: masterWargaNonaktif,
    kader: kaderCount,
    bidan: bidanCount,
    riwayat_bidan: riwayatBidanCount,
    jadwal_posyandu: jadwalCount,
    riwayat_pendaftaran: riwayatCount,
    snapshot_sasaran_bulanan: snapshotCount,
  });
}

/**
 * Mengambil seluruh data wilayah + jumlah referensi lintas tabel (per RW & per RT) + audit log.
 */
export async function getWilayahManagementOverview(): Promise<WilayahManagementOverview> {
  const options = await getWilayahOptions({
    includeHistorical: false,
    bypassCache: true,
  });

  if (options.menggunakan_default_fallback) {
    return {
      rw_list: options.rw_list.map((rw) => ({
        ...rw,
        referensi: emptyBreakdown(),
        daftar_rt: rw.daftar_rt.map((rt) => ({
          ...rt,
          referensi: emptyBreakdown(),
        })),
      })),
      options,
      riwayat: [],
      menggunakan_default_fallback: true,
      timestamp: new Date().toISOString(),
    };
  }

  // Ambil agregasi lintas tabel sekali untuk efisiensi (hindari N+1 query!)
  const [
    wargaRows,
    kaderRows,
    bidanRows,
    riwayatBidanRows,
    jadwalRows,
    riwayatRows,
    snapshotRows,
    auditRows,
  ] = await Promise.all([
    prisma.master_warga.groupBy({
      by: ["rt_rw", "status_keaktifan_warga"],
      _count: { _all: true },
    }),
    prisma.kader.groupBy({ by: ["rt_rw"], _count: { _all: true } }),
    prisma.bidan.groupBy({ by: ["rt_rw"], _count: { _all: true } }),
    prisma.riwayat_bidan.groupBy({ by: ["rt_rw"], _count: { _all: true } }),
    prisma.jadwal_posyandu.groupBy({ by: ["rw"], _count: { _all: true } }),
    prisma.riwayat_pendaftaran.groupBy({
      by: ["rt_rw_saat_daftar"],
      _count: { _all: true },
    }),
    prisma.snapshot_sasaran_bulanan.groupBy({
      by: ["rt_rw_snapshot"],
      _count: { _all: true },
    }),
    prisma.riwayat_perubahan_wilayah.findMany({
      orderBy: [{ diperbarui_pada: "desc" }, { id: "desc" }],
      take: 30,
    }),
  ]);

  const rwStats = new Map<string, Omit<WilayahReferenceBreakdown, "total_referensi">>();
  const rtStats = new Map<string, Omit<WilayahReferenceBreakdown, "total_referensi">>();

  const ensureStat = (
    map: Map<string, Omit<WilayahReferenceBreakdown, "total_referensi">>,
    key: string,
  ) => {
    let existing = map.get(key);
    if (!existing) {
      existing = {
        master_warga: 0,
        master_warga_aktif: 0,
        master_warga_nonaktif: 0,
        kader: 0,
        bidan: 0,
        riwayat_bidan: 0,
        jadwal_posyandu: 0,
        riwayat_pendaftaran: 0,
        snapshot_sasaran_bulanan: 0,
      };
      map.set(key, existing);
    }
    return existing;
  };

  for (const row of wargaRows) {
    const parsed = parseRtRwParts(row.rt_rw);
    const count = row._count._all;
    const isAktif = row.status_keaktifan_warga === "AKTIF";
    if (parsed.rw) {
      const s = ensureStat(rwStats, parsed.rw);
      s.master_warga += count;
      if (isAktif) s.master_warga_aktif += count;
      else s.master_warga_nonaktif += count;
      if (parsed.rt) {
        const rs = ensureStat(rtStats, formatRtRw(parsed.rt, parsed.rw));
        rs.master_warga += count;
        if (isAktif) rs.master_warga_aktif += count;
        else rs.master_warga_nonaktif += count;
      }
    }
  }

  for (const row of kaderRows) {
    const parsed = parseRtRwParts(row.rt_rw);
    const count = row._count._all;
    if (parsed.rw) {
      ensureStat(rwStats, parsed.rw).kader += count;
      if (parsed.rt) ensureStat(rtStats, formatRtRw(parsed.rt, parsed.rw)).kader += count;
    }
  }

  for (const row of bidanRows) {
    const parsed = parseRtRwParts(row.rt_rw);
    const count = row._count._all;
    if (parsed.rw) {
      ensureStat(rwStats, parsed.rw).bidan += count;
      if (parsed.rt) ensureStat(rtStats, formatRtRw(parsed.rt, parsed.rw)).bidan += count;
    }
  }

  for (const row of riwayatBidanRows) {
    const parsed = parseRtRwParts(row.rt_rw);
    const count = row._count._all;
    if (parsed.rw) {
      ensureStat(rwStats, parsed.rw).riwayat_bidan += count;
      if (parsed.rt) {
        ensureStat(rtStats, formatRtRw(parsed.rt, parsed.rw)).riwayat_bidan += count;
      }
    }
  }

  for (const row of jadwalRows) {
    const rwCode = normalizeKodeWilayah(row.rw);
    if (rwCode) ensureStat(rwStats, rwCode).jadwal_posyandu += row._count._all;
  }

  for (const row of riwayatRows) {
    const parsed = parseRtRwParts(row.rt_rw_saat_daftar);
    const count = row._count._all;
    if (parsed.rw) {
      ensureStat(rwStats, parsed.rw).riwayat_pendaftaran += count;
      if (parsed.rt) {
        ensureStat(rtStats, formatRtRw(parsed.rt, parsed.rw)).riwayat_pendaftaran += count;
      }
    }
  }

  for (const row of snapshotRows) {
    const parsed = parseRtRwParts(row.rt_rw_snapshot);
    const count = row._count._all;
    if (parsed.rw) {
      ensureStat(rwStats, parsed.rw).snapshot_sasaran_bulanan += count;
      if (parsed.rt) {
        ensureStat(rtStats, formatRtRw(parsed.rt, parsed.rw)).snapshot_sasaran_bulanan += count;
      }
    }
  }

  const rwListDetailed: WilayahRwDetail[] = options.rw_list.map((rw) => ({
    ...rw,
    referensi: finalizeBreakdown(ensureStat(rwStats, rw.kode_rw)),
    daftar_rt: rw.daftar_rt.map((rt) => ({
      ...rt,
      referensi: finalizeBreakdown(ensureStat(rtStats, rt.rt_rw)),
    })),
  }));

  const riwayat: RiwayatPerubahanWilayahItem[] = auditRows.map((row) => ({
    id: row.id,
    aksi: row.aksi,
    target_tipe: row.target_tipe,
    target_kode: row.target_kode,
    detail_json: row.detail_json,
    ringkasan_perubahan: row.ringkasan_perubahan,
    jumlah_warga_dampak: row.jumlah_warga_dampak,
    diubah_oleh_modul: row.diubah_oleh_modul,
    nama_aktor_snapshot: row.nama_aktor_snapshot,
    diperbarui_pada: row.diperbarui_pada.toISOString(),
  }));

  return {
    rw_list: rwListDetailed,
    options,
    riwayat,
    menggunakan_default_fallback: false,
    timestamp: new Date().toISOString(),
  };
}

// ─── Preview Impact ───────────────────────────────────────────────────────────

export async function previewWilayahImpact(
  input: PreviewWilayahInput,
): Promise<WilayahPreviewResult> {
  const referensi = await countWilayahReferences({
    tipe: input.tipe,
    kode_rw: input.kode_rw,
    kode_rt: input.kode_rt,
  });

  const targetLabel =
    input.tipe === "RW"
      ? formatRwLabel(input.kode_rw)
      : `RT ${input.kode_rt}/RW ${input.kode_rw}`;

  const wargaWhere =
    buildExactRtRwFieldFilter("rt_rw", input.kode_rw, input.kode_rt) ?? {};

  const sampelWarga = await prisma.master_warga.findMany({
    where: input.hanya_warga_aktif
      ? { AND: [wargaWhere, { status_keaktifan_warga: "AKTIF" }] }
      : wargaWhere,
    select: {
      id: true,
      nama: true,
      rt_rw: true,
      status_keaktifan_warga: true,
    },
    orderBy: { nama: "asc" },
    take: 10,
  });

  const jumlahWargaAkanDipindah = input.ke_rt_rw
    ? input.hanya_warga_aktif
      ? referensi.master_warga_aktif
      : referensi.master_warga
    : 0;

  const peringatan: string[] = [];

  if (input.aksi === "AKTIFKAN") {
    return {
      tipe: input.tipe,
      kode_rw: input.kode_rw,
      kode_rt: input.kode_rt ?? null,
      target_label: targetLabel,
      aksi: input.aksi,
      referensi,
      can_hard_delete: false,
      mode_eksekusi: "REACTIVATE",
      alasan_mode: `${targetLabel} akan diaktifkan kembali dan tersedia pada seluruh dropdown input & filter.`,
      jumlah_warga_akan_dipindah: 0,
      ke_rt_rw: null,
      sampel_warga: sampelWarga.map((w) => ({
        ...w,
        status_keaktifan_warga:
          w.status_keaktifan_warga === "AKTIF"
            ? "Aktif"
            : w.status_keaktifan_warga === "PINDAH"
              ? "Pindah"
              : "Meninggal",
      })),
      peringatan,
    };
  }

  if (input.aksi === "REASSIGN_WARGA") {
    if (input.ke_rt_rw) {
      peringatan.push(
        `Pemindahan hanya memperbarui kolom RT/RW pada tabel master_warga (${jumlahWargaAkanDipindah} warga). Snapshot laporan bulan lampau tetap tidak berubah.`,
      );
    }
    return {
      tipe: input.tipe,
      kode_rw: input.kode_rw,
      kode_rt: input.kode_rt ?? null,
      target_label: targetLabel,
      aksi: input.aksi,
      referensi,
      can_hard_delete: false,
      mode_eksekusi: "REASSIGN",
      alasan_mode: `${jumlahWargaAkanDipindah} warga akan dipindahkan ke ${input.ke_rt_rw ?? "-"}.`,
      jumlah_warga_akan_dipindah: jumlahWargaAkanDipindah,
      ke_rt_rw: input.ke_rt_rw ?? null,
      sampel_warga: sampelWarga.map((w) => ({
        ...w,
        status_keaktifan_warga:
          w.status_keaktifan_warga === "AKTIF"
            ? "Aktif"
            : w.status_keaktifan_warga === "PINDAH"
              ? "Pindah"
              : "Meninggal",
      })),
      peringatan,
    };
  }

  const canHardDelete = referensi.total_referensi === 0;
  if (input.aksi === "HAPUS" && canHardDelete) {
    return {
      tipe: input.tipe,
      kode_rw: input.kode_rw,
      kode_rt: input.kode_rt ?? null,
      target_label: targetLabel,
      aksi: input.aksi,
      referensi,
      can_hard_delete: true,
      mode_eksekusi: "HARD_DELETE",
      alasan_mode: `${targetLabel} tidak memiliki data terkait di seluruh 6 tabel (0 referensi), sehingga aman dihapus permanen.`,
      jumlah_warga_akan_dipindah: 0,
      ke_rt_rw: null,
      sampel_warga: [],
      peringatan,
    };
  }

  if (input.aksi === "HAPUS" && !canHardDelete) {
    peringatan.push(
      `Hapus permanen diblokir karena masih terdapat ${referensi.total_referensi} referensi data. Sistem otomatis menggunakan penonaktifan (soft-delete) agar histori & laporan lama tetap utuh.`,
    );
  }
  if (referensi.master_warga_aktif > 0 && !input.ke_rt_rw) {
    peringatan.push(
      `Masih ada ${referensi.master_warga_aktif} warga aktif di ${targetLabel}. Anda dapat memindahkan mereka ke RT/RW tujuan sebelum menonaktifkan.`,
    );
  }
  if (referensi.kader > 0 || referensi.bidan > 0) {
    peringatan.push(
      `Terdapat ${referensi.kader} data kader dan ${referensi.bidan} data bidan yang masih merujuk ${targetLabel}.`,
    );
  }
  if (referensi.riwayat_bidan > 0) {
    peringatan.push(
      `Terdapat ${referensi.riwayat_bidan} data arsip riwayat bidan yang masih merujuk ${targetLabel}.`,
    );
  }
  if (referensi.snapshot_sasaran_bulanan > 0) {
    peringatan.push(
      `Terdapat ${referensi.snapshot_sasaran_bulanan} catatan arsip laporan yang tetap aman dan dapat difilter di halaman Laporan.`,
    );
  }

  return {
    tipe: input.tipe,
    kode_rw: input.kode_rw,
    kode_rt: input.kode_rt ?? null,
    target_label: targetLabel,
    aksi: input.aksi,
    referensi,
    can_hard_delete: canHardDelete,
    mode_eksekusi: "SOFT_DELETE",
    alasan_mode: `${targetLabel} akan dinonaktifkan (is_active = false) sehingga tidak muncul untuk input baru, namun seluruh histori & laporan lama tetap utuh.`,
    jumlah_warga_akan_dipindah: jumlahWargaAkanDipindah,
    ke_rt_rw: input.ke_rt_rw ?? null,
    sampel_warga: sampelWarga.map((w) => ({
      ...w,
      status_keaktifan_warga:
        w.status_keaktifan_warga === "AKTIF"
          ? "Aktif"
          : w.status_keaktifan_warga === "PINDAH"
            ? "Pindah"
            : "Meninggal",
    })),
    peringatan,
  };
}

// ─── Internal Reassign Helper (Within Transaction) ────────────────────────────

async function executeBulkReassignTx(
  tx: Prisma.TransactionClient,
  params: {
    tipe: "RW" | "RT";
    kode_rw: string;
    kode_rt?: string;
    ke_rt_rw: string;
    hanya_warga_aktif: boolean;
    actorName: string;
  },
): Promise<{ count: number; targetRw: string; targetRt: string }> {
  const parsedTarget = parseRtRwParts(params.ke_rt_rw);
  if (!parsedTarget.rt || !parsedTarget.rw) {
    throw new WilayahValidationError("Format RT/RW tujuan tidak valid.");
  }

  const targetFormatted = formatRtRw(parsedTarget.rt, parsedTarget.rw);

  // Pastikan target RW dan RT ada dan aktif
  const targetRwRecord = await tx.wilayah_rw.findUnique({
    where: { kode_rw: parsedTarget.rw },
    include: {
      daftar_rt: { where: { kode_rt: parsedTarget.rt }, take: 1 },
    },
  });

  if (!targetRwRecord || !targetRwRecord.is_active) {
    throw new WilayahValidationError(
      `RW tujuan (RW ${parsedTarget.rw}) belum terdaftar atau sedang dinonaktifkan.`,
    );
  }

  let targetRtRecord = targetRwRecord.daftar_rt[0];
  if (targetRtRecord && !targetRtRecord.is_active) {
    throw new WilayahValidationError(
      `RT/RW tujuan (${targetFormatted}) sedang dinonaktifkan.`,
    );
  }

  if (!targetRtRecord) {
    targetRtRecord = await tx.wilayah_rt.create({
      data: {
        rw_id: targetRwRecord.id,
        kode_rw: parsedTarget.rw,
        kode_rt: parsedTarget.rt,
        is_active: true,
        updated_by: params.actorName,
      },
    });
  }

  if (params.tipe === "RT" && params.kode_rt) {
    const sourceFormatted = formatRtRw(params.kode_rt, params.kode_rw);
    if (sourceFormatted === targetFormatted) {
      throw new WilayahValidationError(
        "RT/RW tujuan tidak boleh sama dengan RT/RW asal.",
      );
    }
  } else if (params.tipe === "RW" && parsedTarget.rw === params.kode_rw) {
    throw new WilayahValidationError(
      "RT/RW tujuan tidak boleh berada di RW yang sama.",
    );
  }

  const sourceWhere =
    buildExactRtRwFieldFilter("rt_rw", params.kode_rw, params.kode_rt) ?? {};
  const finalWhere: Prisma.master_wargaWhereInput = params.hanya_warga_aktif
    ? { AND: [sourceWhere, { status_keaktifan_warga: "AKTIF" }] }
    : sourceWhere;

  const updated = await tx.master_warga.updateMany({
    where: finalWhere,
    data: {
      rt_rw: targetFormatted,
    },
  });

  return {
    count: updated.count,
    targetRw: parsedTarget.rw,
    targetRt: parsedTarget.rt,
  };
}

// ─── Mutations (Bidan Only, Atomic Transactions + Audit Log) ──────────────────

export async function createWilayahItem(
  input: CreateWilayahInput,
  actor?: WilayahActorInfo,
): Promise<WilayahMutationResult> {
  const actorInfo = await resolveActorSnapshot(actor);

  try {
    const result = await prisma.$transaction(async (tx) => {
      if (input.tipe === "RW") {
        const existing = await tx.wilayah_rw.findUnique({
          where: { kode_rw: input.kode_rw },
        });
        if (existing) {
          throw new WilayahConflictError(
            existing.is_active
              ? `RW ${input.kode_rw} sudah terdaftar.`
              : `RW ${input.kode_rw} sudah ada namun sedang nonaktif. Silakan aktifkan kembali.`,
          );
        }

        const label = input.label?.trim() || formatRwLabel(input.kode_rw);
        const createdRw = await tx.wilayah_rw.create({
          data: {
            kode_rw: input.kode_rw,
            label,
            urutan: Number.parseInt(input.kode_rw, 10) || 99,
            is_active: true,
            updated_by: actorInfo.name,
          },
        });

        const rtCreated: string[] = [];
        const uniqueInitialRts = sortKodeWilayah(input.rt_awal ?? []);
        for (const rtCode of uniqueInitialRts) {
          await tx.wilayah_rt.create({
            data: {
              rw_id: createdRw.id,
              kode_rw: input.kode_rw,
              kode_rt: rtCode,
              is_active: true,
              updated_by: actorInfo.name,
            },
          });
          rtCreated.push(formatRtRw(rtCode, input.kode_rw));
        }

        const summary =
          rtCreated.length > 0
            ? `Menambahkan ${label} beserta RT awal: ${rtCreated.join(", ")}.`
            : `Menambahkan ${label}.`;

        await tx.riwayat_perubahan_wilayah.create({
          data: {
            aksi: "TAMBAH_RW",
            target_tipe: "RW",
            target_kode: input.kode_rw,
            detail_json: { label, rt_awal: rtCreated },
            ringkasan_perubahan: summary,
            jumlah_warga_dampak: 0,
            diubah_oleh_modul: actorInfo.module,
            nama_aktor_snapshot: actorInfo.name,
          },
        });

        return {
          mode: "CREATED" as const,
          target_kode: input.kode_rw,
          message: `${label} berhasil ditambahkan.`,
          summary,
        };
      }

      // tipe === "RT"
      const parentRw = await tx.wilayah_rw.findUnique({
        where: { kode_rw: input.kode_rw },
      });
      if (!parentRw) {
        throw new WilayahNotFoundError(
          `RW ${input.kode_rw} belum terdaftar. Tambahkan RW terlebih dahulu.`,
        );
      }
      if (!parentRw.is_active) {
        throw new WilayahValidationError(
          `RW ${input.kode_rw} sedang nonaktif. Aktifkan RW terlebih dahulu sebelum menambahkan RT.`,
        );
      }

      const existingRt = await tx.wilayah_rt.findUnique({
        where: {
          kode_rw_kode_rt: {
            kode_rw: input.kode_rw,
            kode_rt: input.kode_rt,
          },
        },
      });
      if (existingRt) {
        throw new WilayahConflictError(
          existingRt.is_active
            ? `RT ${input.kode_rt}/RW ${input.kode_rw} sudah terdaftar.`
            : `RT ${input.kode_rt}/RW ${input.kode_rw} sudah ada namun sedang nonaktif. Silakan aktifkan kembali.`,
        );
      }

      await tx.wilayah_rt.create({
        data: {
          rw_id: parentRw.id,
          kode_rw: input.kode_rw,
          kode_rt: input.kode_rt,
          is_active: true,
          updated_by: actorInfo.name,
        },
      });

      const pair = formatRtRw(input.kode_rt, input.kode_rw);
      const summary = `Menambahkan RT ${input.kode_rt} di bawah RW ${input.kode_rw} (${pair}).`;

      await tx.riwayat_perubahan_wilayah.create({
        data: {
          aksi: "TAMBAH_RT",
          target_tipe: "RT",
          target_kode: pair,
          detail_json: { kode_rw: input.kode_rw, kode_rt: input.kode_rt },
          ringkasan_perubahan: summary,
          jumlah_warga_dampak: 0,
          diubah_oleh_modul: actorInfo.module,
          nama_aktor_snapshot: actorInfo.name,
        },
      });

      return {
        mode: "CREATED" as const,
        target_kode: pair,
        message: `RT ${input.kode_rt}/RW ${input.kode_rw} berhasil ditambahkan.`,
        summary,
      };
    });

    invalidateWilayahCache();
    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Success",
      nama_aktor_snapshot: actorInfo.name,
      jabatan_aktor_snapshot: actorInfo.module,
      deskripsi_aktivitas: result.summary,
    });

    return {
      mode: result.mode,
      target_kode: result.target_kode,
      message: result.message,
    };
  } catch (error) {
    if (isMissingWilayahTableError(error)) {
      throw new WilayahTableNotReadyError();
    }
    throw error;
  }
}

export async function updateWilayahItem(
  input: UpdateWilayahInput,
  actor?: WilayahActorInfo,
): Promise<WilayahMutationResult> {
  const actorInfo = await resolveActorSnapshot(actor);

  try {
    const result = await prisma.$transaction(async (tx) => {
      if (input.aksi === "UPDATE_LABEL") {
        const existingRw = await tx.wilayah_rw.findUnique({
          where: { kode_rw: input.kode_rw },
        });
        if (!existingRw) {
          throw new WilayahNotFoundError(`RW ${input.kode_rw} tidak ditemukan.`);
        }
        const newLabel = input.label.trim();
        await tx.wilayah_rw.update({
          where: { id: existingRw.id },
          data: { label: newLabel, updated_by: actorInfo.name },
        });
        const summary = `Mengubah label RW ${input.kode_rw} dari "${existingRw.label}" menjadi "${newLabel}".`;
        await tx.riwayat_perubahan_wilayah.create({
          data: {
            aksi: "UBAH_LABEL_RW",
            target_tipe: "RW",
            target_kode: input.kode_rw,
            detail_json: { label_lama: existingRw.label, label_baru: newLabel },
            ringkasan_perubahan: summary,
            jumlah_warga_dampak: 0,
            diubah_oleh_modul: actorInfo.module,
            nama_aktor_snapshot: actorInfo.name,
          },
        });
        return {
          mode: "UPDATED" as const,
          target_kode: input.kode_rw,
          jumlah_warga_dipindah: 0,
          message: `Label RW ${input.kode_rw} berhasil diperbarui.`,
          summary,
        };
      }

      if (input.aksi === "REASSIGN_WARGA") {
        const parsedFrom = parseRtRwParts(input.dari_rt_rw);
        if (!parsedFrom.rt || !parsedFrom.rw) {
          throw new WilayahValidationError("Format RT/RW asal tidak valid.");
        }
        const fromPair = formatRtRw(parsedFrom.rt, parsedFrom.rw);
        const reassignRes = await executeBulkReassignTx(tx, {
          tipe: "RT",
          kode_rw: parsedFrom.rw,
          kode_rt: parsedFrom.rt,
          ke_rt_rw: input.ke_rt_rw,
          hanya_warga_aktif: input.hanya_warga_aktif ?? true,
          actorName: actorInfo.name,
        });

        let deactivatedSource = false;
        if (input.nonaktifkan_asal) {
          const sourceRt = await tx.wilayah_rt.findUnique({
            where: {
              kode_rw_kode_rt: {
                kode_rw: parsedFrom.rw,
                kode_rt: parsedFrom.rt,
              },
            },
          });
          if (sourceRt && sourceRt.is_active) {
            await tx.wilayah_rt.update({
              where: { id: sourceRt.id },
              data: { is_active: false, updated_by: actorInfo.name },
            });
            deactivatedSource = true;
          }
        }

        const targetFormatted = formatRtRw(reassignRes.targetRt, reassignRes.targetRw);
        const summary = `Memindahkan ${reassignRes.count} warga${input.hanya_warga_aktif ? " aktif" : ""} dari ${fromPair} ke ${targetFormatted}${deactivatedSource ? " sekaligus menonaktifkan wilayah asal" : ""}.`;

        await tx.riwayat_perubahan_wilayah.create({
          data: {
            aksi: "PINDAH_WARGA_MASSAL",
            target_tipe: "RT",
            target_kode: fromPair,
            detail_json: {
              dari_rt_rw: fromPair,
              ke_rt_rw: targetFormatted,
              hanya_warga_aktif: input.hanya_warga_aktif ?? true,
              nonaktifkan_asal: deactivatedSource,
              jumlah_warga_dipindah: reassignRes.count,
            },
            ringkasan_perubahan: summary,
            jumlah_warga_dampak: reassignRes.count,
            diubah_oleh_modul: actorInfo.module,
            nama_aktor_snapshot: actorInfo.name,
          },
        });

        return {
          mode: "REASSIGNED" as const,
          target_kode: fromPair,
          jumlah_warga_dipindah: reassignRes.count,
          message: `${reassignRes.count} warga berhasil dipindahkan dari ${fromPair} ke ${targetFormatted}.`,
          summary,
        };
      }

      // aksi === "SET_STATUS"
      if (input.tipe === "RW") {
        const existingRw = await tx.wilayah_rw.findUnique({
          where: { kode_rw: input.kode_rw },
        });
        if (!existingRw) {
          throw new WilayahNotFoundError(`RW ${input.kode_rw} tidak ditemukan.`);
        }

        let movedCount = 0;
        if (!input.is_active && input.reassign_ke_rt_rw) {
          const reassigned = await executeBulkReassignTx(tx, {
            tipe: "RW",
            kode_rw: input.kode_rw,
            ke_rt_rw: input.reassign_ke_rt_rw,
            hanya_warga_aktif: input.hanya_warga_aktif ?? true,
            actorName: actorInfo.name,
          });
          movedCount = reassigned.count;
        }

        const refs = await countWilayahReferences(
          { tipe: "RW", kode_rw: input.kode_rw },
          tx,
        );

        await tx.wilayah_rw.update({
          where: { id: existingRw.id },
          data: { is_active: input.is_active, updated_by: actorInfo.name },
        });

        const aksiAudit = input.is_active ? "AKTIFKAN_RW" : "NONAKTIFKAN_RW";
        const summary = input.is_active
          ? `Mengaktifkan kembali RW ${input.kode_rw}.`
          : `Menonaktifkan RW ${input.kode_rw} (${refs.total_referensi} referensi tetap aman)${movedCount > 0 ? ` dan memindahkan ${movedCount} warga ke ${input.reassign_ke_rt_rw}` : ""}.`;

        await tx.riwayat_perubahan_wilayah.create({
          data: {
            aksi: aksiAudit,
            target_tipe: "RW",
            target_kode: input.kode_rw,
            detail_json: {
              is_active: input.is_active,
              referensi: toJsonObject(refs),
              jumlah_warga_dipindah: movedCount,
              ke_rt_rw: input.reassign_ke_rt_rw ?? null,
            },
            ringkasan_perubahan: summary,
            jumlah_warga_dampak: movedCount || refs.master_warga,
            diubah_oleh_modul: actorInfo.module,
            nama_aktor_snapshot: actorInfo.name,
          },
        });

        return {
          mode: input.is_active ? ("UPDATED" as const) : ("SOFT_DELETE" as const),
          target_kode: input.kode_rw,
          jumlah_warga_dipindah: movedCount,
          message: input.is_active
            ? `RW ${input.kode_rw} berhasil diaktifkan kembali.`
            : `RW ${input.kode_rw} berhasil dinonaktifkan.`,
          summary,
        };
      }

      // tipe === "RT"
      if (!input.kode_rt) {
        throw new WilayahValidationError("Kode RT wajib diisi.");
      }
      const parentRw = await tx.wilayah_rw.findUnique({
        where: { kode_rw: input.kode_rw },
      });
      if (!parentRw) {
        throw new WilayahNotFoundError(`RW ${input.kode_rw} tidak ditemukan.`);
      }
      if (input.is_active && !parentRw.is_active) {
        throw new WilayahValidationError(
          `Aktifkan RW ${input.kode_rw} terlebih dahulu sebelum mengaktifkan RT ${input.kode_rt}.`,
        );
      }

      const existingRt = await tx.wilayah_rt.findUnique({
        where: {
          kode_rw_kode_rt: {
            kode_rw: input.kode_rw,
            kode_rt: input.kode_rt,
          },
        },
      });
      if (!existingRt) {
        throw new WilayahNotFoundError(
          `RT ${input.kode_rt}/RW ${input.kode_rw} tidak ditemukan.`,
        );
      }

      let movedCount = 0;
      if (!input.is_active && input.reassign_ke_rt_rw) {
        const reassigned = await executeBulkReassignTx(tx, {
          tipe: "RT",
          kode_rw: input.kode_rw,
          kode_rt: input.kode_rt,
          ke_rt_rw: input.reassign_ke_rt_rw,
          hanya_warga_aktif: input.hanya_warga_aktif ?? true,
          actorName: actorInfo.name,
        });
        movedCount = reassigned.count;
      }

      const pair = formatRtRw(input.kode_rt, input.kode_rw);
      const refs = await countWilayahReferences(
        { tipe: "RT", kode_rw: input.kode_rw, kode_rt: input.kode_rt },
        tx,
      );

      await tx.wilayah_rt.update({
        where: { id: existingRt.id },
        data: { is_active: input.is_active, updated_by: actorInfo.name },
      });

      const aksiAudit = input.is_active ? "AKTIFKAN_RT" : "NONAKTIFKAN_RT";
      const summary = input.is_active
        ? `Mengaktifkan kembali RT ${input.kode_rt}/RW ${input.kode_rw}.`
        : `Menonaktifkan RT ${input.kode_rt}/RW ${input.kode_rw} (${refs.total_referensi} referensi tetap aman)${movedCount > 0 ? ` dan memindahkan ${movedCount} warga ke ${input.reassign_ke_rt_rw}` : ""}.`;

      await tx.riwayat_perubahan_wilayah.create({
        data: {
          aksi: aksiAudit,
          target_tipe: "RT",
          target_kode: pair,
          detail_json: {
            is_active: input.is_active,
            referensi: toJsonObject(refs),
            jumlah_warga_dipindah: movedCount,
            ke_rt_rw: input.reassign_ke_rt_rw ?? null,
          },
          ringkasan_perubahan: summary,
          jumlah_warga_dampak: movedCount || refs.master_warga,
          diubah_oleh_modul: actorInfo.module,
          nama_aktor_snapshot: actorInfo.name,
        },
      });

      return {
        mode: input.is_active ? ("UPDATED" as const) : ("SOFT_DELETE" as const),
        target_kode: pair,
        jumlah_warga_dipindah: movedCount,
        message: input.is_active
          ? `RT ${input.kode_rt}/RW ${input.kode_rw} berhasil diaktifkan kembali.`
          : `RT ${input.kode_rt}/RW ${input.kode_rw} berhasil dinonaktifkan.`,
        summary,
      };
    });

    invalidateWilayahCache();
    if (result.jumlah_warga_dipindah > 0) {
      try {
        const { invalidateSasaranCache } = await import("@/server/warga");
        invalidateSasaranCache();
      } catch {
        // Ignore circular import safety
      }
    }

    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: result.mode === "SOFT_DELETE" ? "Warning" : "Info",
      nama_aktor_snapshot: actorInfo.name,
      jabatan_aktor_snapshot: actorInfo.module,
      deskripsi_aktivitas: result.summary,
    });

    return {
      mode: result.mode,
      target_kode: result.target_kode,
      jumlah_warga_dipindah: result.jumlah_warga_dipindah,
      message: result.message,
    };
  } catch (error) {
    if (isMissingWilayahTableError(error)) {
      throw new WilayahTableNotReadyError();
    }
    throw error;
  }
}

/**
 * Menghapus wilayah RT/RW secara aman:
 * - Bila total referensi lintas 6 tabel === 0 → HAPUS PERMANEN (hard-delete).
 * - Bila total referensi > 0 → DILARANG hard-delete, otomatis NONAKTIF (soft-delete).
 */
export async function deleteWilayahItem(
  input: DeleteWilayahInput,
  actor?: WilayahActorInfo,
): Promise<WilayahMutationResult> {
  const actorInfo = await resolveActorSnapshot(actor);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const targetKode =
        input.tipe === "RW"
          ? input.kode_rw
          : formatRtRw(input.kode_rt!, input.kode_rw);
      const targetLabel =
        input.tipe === "RW"
          ? formatRwLabel(input.kode_rw)
          : `RT ${input.kode_rt}/RW ${input.kode_rw}`;

      const refsBefore = await countWilayahReferences(
        {
          tipe: input.tipe,
          kode_rw: input.kode_rw,
          kode_rt: input.kode_rt,
        },
        tx,
      );

      let movedCount = 0;
      if (input.reassign_ke_rt_rw) {
        const reassigned = await executeBulkReassignTx(tx, {
          tipe: input.tipe,
          kode_rw: input.kode_rw,
          kode_rt: input.kode_rt,
          ke_rt_rw: input.reassign_ke_rt_rw,
          hanya_warga_aktif: input.hanya_warga_aktif ?? true,
          actorName: actorInfo.name,
        });
        movedCount = reassigned.count;
      }

      const refsAfter = movedCount > 0
        ? await countWilayahReferences(
            {
              tipe: input.tipe,
              kode_rw: input.kode_rw,
              kode_rt: input.kode_rt,
            },
            tx,
          )
        : refsBefore;

      const canHardDelete = refsAfter.total_referensi === 0;

      if (input.tipe === "RW") {
        const existingRw = await tx.wilayah_rw.findUnique({
          where: { kode_rw: input.kode_rw },
        });
        if (!existingRw) {
          throw new WilayahNotFoundError(`RW ${input.kode_rw} tidak ditemukan.`);
        }

        if (canHardDelete) {
          await tx.wilayah_rt.deleteMany({ where: { rw_id: existingRw.id } });
          await tx.wilayah_rw.delete({ where: { id: existingRw.id } });

          const summary = `Menghapus permanen ${targetLabel} (0 referensi di seluruh tabel)${movedCount > 0 ? ` setelah memindahkan ${movedCount} warga ke ${input.reassign_ke_rt_rw}` : ""}.`;
          await tx.riwayat_perubahan_wilayah.create({
            data: {
              aksi: "HAPUS_RW",
              target_tipe: "RW",
              target_kode: targetKode,
              detail_json: {
                mode: "HARD_DELETE",
                referensi_sebelum: toJsonObject(refsBefore),
                referensi_sesudah: toJsonObject(refsAfter),
                jumlah_warga_dipindah: movedCount,
              },
              ringkasan_perubahan: summary,
              jumlah_warga_dampak: movedCount,
              diubah_oleh_modul: actorInfo.module,
              nama_aktor_snapshot: actorInfo.name,
            },
          });
          return {
            mode: "HARD_DELETE" as const,
            target_kode: targetKode,
            jumlah_warga_dipindah: movedCount,
            referensi_sebelum: refsBefore,
            referensi_sesudah: refsAfter,
            message: `${targetLabel} dihapus permanen karena tidak memiliki data terkait.`,
            summary,
          };
        }

        await tx.wilayah_rw.update({
          where: { id: existingRw.id },
          data: { is_active: false, updated_by: actorInfo.name },
        });
        const summary = `Menonaktifkan ${targetLabel} secara aman (masih ada ${refsAfter.total_referensi} referensi data, hapus permanen diblokir)${movedCount > 0 ? ` setelah memindahkan ${movedCount} warga ke ${input.reassign_ke_rt_rw}` : ""}.`;
        await tx.riwayat_perubahan_wilayah.create({
          data: {
            aksi: "NONAKTIFKAN_RW",
            target_tipe: "RW",
            target_kode: targetKode,
            detail_json: {
              mode: "SOFT_DELETE",
              referensi_sebelum: toJsonObject(refsBefore),
              referensi_sesudah: toJsonObject(refsAfter),
              jumlah_warga_dipindah: movedCount,
            },
            ringkasan_perubahan: summary,
            jumlah_warga_dampak: movedCount || refsAfter.master_warga,
            diubah_oleh_modul: actorInfo.module,
            nama_aktor_snapshot: actorInfo.name,
          },
        });
        return {
          mode: "SOFT_DELETE" as const,
          target_kode: targetKode,
          jumlah_warga_dipindah: movedCount,
          referensi_sebelum: refsBefore,
          referensi_sesudah: refsAfter,
          message: `${targetLabel} dinonaktifkan (bukan dihapus permanen) karena masih dirujuk ${refsAfter.total_referensi} data.`,
          summary,
        };
      }

      // tipe === "RT"
      const existingRt = await tx.wilayah_rt.findUnique({
        where: {
          kode_rw_kode_rt: {
            kode_rw: input.kode_rw,
            kode_rt: input.kode_rt!,
          },
        },
      });
      if (!existingRt) {
        throw new WilayahNotFoundError(`${targetLabel} tidak ditemukan.`);
      }

      if (canHardDelete) {
        await tx.wilayah_rt.delete({ where: { id: existingRt.id } });
        const summary = `Menghapus permanen ${targetLabel} (0 referensi di seluruh tabel)${movedCount > 0 ? ` setelah memindahkan ${movedCount} warga ke ${input.reassign_ke_rt_rw}` : ""}.`;
        await tx.riwayat_perubahan_wilayah.create({
          data: {
            aksi: "HAPUS_RT",
            target_tipe: "RT",
            target_kode: targetKode,
            detail_json: {
              mode: "HARD_DELETE",
              referensi_sebelum: toJsonObject(refsBefore),
              referensi_sesudah: toJsonObject(refsAfter),
              jumlah_warga_dipindah: movedCount,
            },
            ringkasan_perubahan: summary,
            jumlah_warga_dampak: movedCount,
            diubah_oleh_modul: actorInfo.module,
            nama_aktor_snapshot: actorInfo.name,
          },
        });
        return {
          mode: "HARD_DELETE" as const,
          target_kode: targetKode,
          jumlah_warga_dipindah: movedCount,
          referensi_sebelum: refsBefore,
          referensi_sesudah: refsAfter,
          message: `${targetLabel} dihapus permanen karena tidak memiliki data terkait.`,
          summary,
        };
      }

      await tx.wilayah_rt.update({
        where: { id: existingRt.id },
        data: { is_active: false, updated_by: actorInfo.name },
      });
      const summary = `Menonaktifkan ${targetLabel} secara aman (masih ada ${refsAfter.total_referensi} referensi data, hapus permanen diblokir)${movedCount > 0 ? ` setelah memindahkan ${movedCount} warga ke ${input.reassign_ke_rt_rw}` : ""}.`;
      await tx.riwayat_perubahan_wilayah.create({
        data: {
          aksi: "NONAKTIFKAN_RT",
          target_tipe: "RT",
          target_kode: targetKode,
          detail_json: {
            mode: "SOFT_DELETE",
            referensi_sebelum: toJsonObject(refsBefore),
            referensi_sesudah: toJsonObject(refsAfter),
            jumlah_warga_dipindah: movedCount,
          },
          ringkasan_perubahan: summary,
          jumlah_warga_dampak: movedCount || refsAfter.master_warga,
          diubah_oleh_modul: actorInfo.module,
          nama_aktor_snapshot: actorInfo.name,
        },
      });
      return {
        mode: "SOFT_DELETE" as const,
        target_kode: targetKode,
        jumlah_warga_dipindah: movedCount,
        referensi_sebelum: refsBefore,
        referensi_sesudah: refsAfter,
        message: `${targetLabel} dinonaktifkan (bukan dihapus permanen) karena masih dirujuk ${refsAfter.total_referensi} data.`,
        summary,
      };
    });

    invalidateWilayahCache();
    if (result.jumlah_warga_dipindah > 0) {
      try {
        const { invalidateSasaranCache } = await import("@/server/warga");
        invalidateSasaranCache();
      } catch {
        // Ignore circular import safety
      }
    }

    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: result.mode === "HARD_DELETE" ? "Danger" : "Warning",
      nama_aktor_snapshot: actorInfo.name,
      jabatan_aktor_snapshot: actorInfo.module,
      deskripsi_aktivitas: result.summary,
    });

    return {
      mode: result.mode,
      target_kode: result.target_kode,
      jumlah_warga_dipindah: result.jumlah_warga_dipindah,
      referensi_sebelum: result.referensi_sebelum,
      referensi_sesudah: result.referensi_sesudah,
      message: result.message,
    };
  } catch (error) {
    if (isMissingWilayahTableError(error)) {
      throw new WilayahTableNotReadyError();
    }
    throw error;
  }
}
