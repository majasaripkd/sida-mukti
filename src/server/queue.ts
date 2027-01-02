import "server-only";

import {
  Prisma,
  jenis_event_antrean,
  kategori_pelayanan_skrining,
  status_antrean,
  status_display,
  status_izin_display,
  status_medis,
  tugas_kader,
} from "@prisma/client";

import prisma from "@/lib/prisma";
import { hitungDerivedWarga, hitungStatusUsia } from "@/lib/usia";
import { getAmbangUsia, type AturanStatusUsiaItem } from "@/lib/status-usia-config";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";
import { resolveRiwayatDanDataAwalForWarga } from "@/server/riwayat-data-awal";
import { buildExactRtRwFieldFilter } from "@/server/wilayah";
import {
  normalizeRtFilterValue,
  normalizeRwFilterValue,
} from "@/lib/wilayah-config";
import {
  ALL_SASARAN_K2,
  ALL_SASARAN_K3,
  getFormYangDiizinkanUntukMeja,
  getKategoriPelayananUtama,
  isEligibleSharedFormKesehatanJiwa,
  KATEGORI_FORM_SKRINING,
  type JenisFormSkrining,
  type SasaranIndividu,
} from "@/lib/skrining";
import { hitungUsiaKehamilanSaatIni } from "@/lib/kehamilan";
import type { JarakAnakOption } from "@/lib/validations/k2-ibu-hamil";
import { type IdentitasData1xPersalinanInput } from "@/lib/validations/k2-ibu-nifas-menyusui";
import {
  evaluasiIndikatorSection2Aks,
  hitungTingkatKetergantunganAks,
  hitungTotalSkorAks,
} from "@/lib/validations/k3-aks";
import { evaluasiIndikatorSection2Skilas } from "@/lib/validations/k3-skilas";
import { evaluasiKesimpulanRujukanKesehatanJiwa } from "@/lib/validations/k3-kesehatan-jiwa";
import {
  queueCategories,
  type KlusterActiveSessionInfo,
  type KlusterDuaInsights,
  type KlusterDuaStatCards,
  type KlusterFollowUpItem,
  type KlusterFollowUpSource,
  type KlusterOperationalSummary,
  type KlusterQueueServiceTimes,
  type KlusterRwSummaryItem,
  type KlusterTigaInsights,
  type KlusterTigaStatCards,
  type KlusterWaitingPreview,
  type PublicDisplayAudioStatusSummary,
  type QueueCategory,
  type QueueCallSignal,
  type QueueChangeType,
  type QueueDashboardSynchronizationSnapshot,
  type QueueOperationalStatCards,
  type QueueStatus,
  type QueueSynchronizationSnapshot,
  type QueueTrendData,
  type QueueTrendPoint,
} from "@/types/queue";

const SYNCHRONIZATION_STATE_ID = "operational-queue";
export const GLOBAL_AUDIO_MASTER_STATE_ID = "global-audio-master";
export const GLOBAL_TV_AUDIO_STATE_ID = "global-tv-audio";
const PUBLIC_DISPLAY_FRESHNESS_MS = 90_000;
const PUBLIC_DISPLAY_SESSION_DURATION_MS = 24 * 60 * 60 * 1000;
const JAKARTA_TIME_ZONE = "Asia/Jakarta";
const MAX_TRANSACTION_RETRIES = 3;

type QueueTransaction = Prisma.TransactionClient;
type QueueDbClient = Prisma.TransactionClient | typeof prisma;

type DeskCategory = QueueCategory;

export interface QueueReceiptAllocation {
  allocationId: string;
  category: QueueCategory;
  confirmed: boolean;
  queueNumber: number;
  receiptNumber: string;
  residentName?: string | null;
  tempatPosyandu?: string;
  hari?: string;
  tanggal?: string;
  waktu?: string;
  statusUsia?: string | null;
  statusMedis?: string | null;
  sasaranIndividu?: string;
}

export interface ConfirmedQueueRegistration extends QueueReceiptAllocation {
  queueId: string;
  registrationId: number;
  version: string;
}

export interface QueueDeskEntry {
  category: QueueCategory;
  id: string;
  registrationId: number | null;
  queueNumber: number;
  receiptNumber: string;
  residentName: string | null;
  sasaranIndividu: string | null;
  status: QueueStatus;
  recalledAt?: Date | null;
  tempatPosyandu?: string;
  hari?: string;
  tanggal?: string;
  waktu?: string;
  statusUsia?: string | null;
  statusMedis?: string | null;
  nik?: string | null;
  noKk?: string | null;
  jenisKelamin?: string | null;
  domisili?: string | null;
  rtRw?: string | null;
  tanggalDaftar?: string | null;
  waktuDaftar?: string | null;
  waktuDilewati?: string | null;
  waktuSelesai?: string | null;
  waktuDipanggil?: string | null;
  waktuDiperiksa?: string | null;
  petugasKaderId?: number | null;
  petugasNamaSnapshot?: string | null;
}

export interface PetugasPendaftaranRef {
  kaderId: number;
  namaSnapshot: string;
}

/**
 * Format tanggal dan waktu untuk struk antrean (_Spesifik/Pendaftaran_Pendaftaran.md §11.2, _Global/02.md §17.1).
 */
export function formatStrukDateTime(now = new Date()): {
  hari: string;
  tanggal: string;
  waktu: string;
} {
  const hariFormatter = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    timeZone: JAKARTA_TIME_ZONE,
  });
  const tanggalFormatter = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: JAKARTA_TIME_ZONE,
  });
  const waktuFormatter = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: JAKARTA_TIME_ZONE,
  });

  return {
    hari: hariFormatter.format(now),
    tanggal: tanggalFormatter.format(now),
    waktu: `${waktuFormatter.format(now)} WIB`,
  };
}

export function getOperationalDate(now = new Date()): Date {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    day: "2-digit",
    month: "2-digit",
    timeZone: JAKARTA_TIME_ZONE,
    year: "numeric",
  });
  const parts = formatter.formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value;
  const year = part("year");
  const month = part("month");
  const day = part("day");

  if (!year || !month || !day) {
    throw new Error("Unable to determine the operational date.");
  }

  return new Date(`${year}-${month}-${day}T00:00:00.000Z`);
}

function sameOperationalDate(left: Date | null, right: Date): boolean {
  return left?.getTime() === right.getTime();
}

function mapCategory(category: kategori_pelayanan_skrining): QueueCategory {
  return category as QueueCategory;
}


function mapChangeType(type: QueueChangeType): jenis_event_antrean {
  return type as jenis_event_antrean;
}

function prefixForCategory(category: QueueCategory): "A" | "B" {
  return category === "KLUSTER_2" ? "A" : "B";
}

export function formatQueueNumber(category: QueueCategory, queueNumber: number): string {
  return `${prefixForCategory(category)}-${String(queueNumber).padStart(3, "0")}`;
}

async function runSerializable<T>(operation: (tx: QueueTransaction) => Promise<T>): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt < MAX_TRANSACTION_RETRIES; attempt += 1) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        timeout: 30000,
        maxWait: 20000,
      });
    } catch (error) {
      lastError = error;
      const isRetryable =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2034" || error.code === "P2028");
      const isTransactionStartTimeout =
        error instanceof Error &&
        error.message.includes("Unable to start a transaction in the given time");

      if (!isRetryable && !isTransactionStartTimeout) {
        throw error;
      }

      if (attempt < MAX_TRANSACTION_RETRIES - 1) {
        const jitter = Math.floor(Math.random() * 100);
        await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1) + jitter));
      }
    }
  }

  throw lastError;
}

export function getJakartaCurrentHour(now = new Date()): number {
  const formatter = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    hourCycle: "h23",
    timeZone: JAKARTA_TIME_ZONE,
  });
  const hourStr = formatter.format(now);
  const hour = parseInt(hourStr, 10);
  if (Number.isNaN(hour)) return (now.getUTCHours() + 7) % 24;
  return hour === 24 ? 0 : hour;
}

export async function recoverMissedScheduledTransitionsInTransaction(
  tx: QueueDbClient,
  operationalDate: Date,
  now = new Date(),
): Promise<{ waitingReset: number; fallbackActive: number }> {
  let waitingReset = 0;
  let fallbackActive = 0;

  // 1. Reset 00.00 recovery (§3.1, §10.8, §17.2): antrean Menunggu hari sebelumnya -> Dilewati
  const waitingQueues = await tx.antrean.findMany({
    where: {
      tanggal_operasional: { lt: operationalDate },
      status: status_antrean.MENUNGGU,
    },
    select: { id: true, kategori: true, riwayat_pendaftaran_id: true, status: true },
  });

  for (const queue of waitingQueues) {
    const version = await advanceSynchronizationVersion(tx, operationalDate, {
      category: queue.kategori,
      queueId: queue.id,
      type: jenis_event_antrean.RESET_HARIAN,
    });
    const changed = await tx.antrean.updateMany({
      where: { id: queue.id, status: status_antrean.MENUNGGU },
      data: { status: status_antrean.DILEWATI, versi_sinkronisasi: version },
    });
    if (changed.count === 1) {
      waitingReset += 1;
      if (queue.riwayat_pendaftaran_id !== null) {
        await tx.riwayat_pendaftaran.update({
          where: { id: queue.riwayat_pendaftaran_id },
          data: { status_antrean: status_antrean.DILEWATI, waktu_dilewati: now },
        });
      }
    }
  }

  const unlinkedWaiting = await tx.riwayat_pendaftaran.findMany({
    where: {
      tanggal_pendaftaran: { lt: operationalDate },
      status_antrean: status_antrean.MENUNGGU,
      antrean: null,
    },
    select: { id: true },
  });
  for (const reg of unlinkedWaiting) {
    await tx.riwayat_pendaftaran.update({
      where: { id: reg.id },
      data: { status_antrean: status_antrean.DILEWATI, waktu_dilewati: now },
    });
    waitingReset += 1;
  }

  // 2. Fallback 02.00 recovery (§10.8, §17.2): antrean menggantung (Dipanggil, Sedang Diperiksa) -> Dilewati
  const currentHour = getJakartaCurrentHour(now);
  if (currentHour >= 2) {
    const hangingQueues = await tx.antrean.findMany({
      where: {
        tanggal_operasional: { lt: operationalDate },
        status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
      },
      select: { id: true, kategori: true, riwayat_pendaftaran_id: true, status: true },
    });

    for (const queue of hangingQueues) {
      const version = await advanceSynchronizationVersion(tx, operationalDate, {
        category: queue.kategori,
        queueId: queue.id,
        type: jenis_event_antrean.DILEWATI,
      });
      const changed = await tx.antrean.updateMany({
        where: { id: queue.id, status: queue.status },
        data: { status: status_antrean.DILEWATI, versi_sinkronisasi: version },
      });
      if (changed.count === 1) {
        fallbackActive += 1;
        if (queue.riwayat_pendaftaran_id !== null) {
          await tx.riwayat_pendaftaran.update({
            where: { id: queue.riwayat_pendaftaran_id },
            data: { status_antrean: status_antrean.DILEWATI, waktu_dilewati: now },
          });
        }
      }
    }

    const unlinkedHanging = await tx.riwayat_pendaftaran.findMany({
      where: {
        tanggal_pendaftaran: { lt: operationalDate },
        status_antrean: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
        antrean: null,
      },
      select: { id: true },
    });
    for (const reg of unlinkedHanging) {
      await tx.riwayat_pendaftaran.update({
        where: { id: reg.id },
        data: { status_antrean: status_antrean.DILEWATI, waktu_dilewati: now },
      });
      fallbackActive += 1;
    }
  }

  return { waitingReset, fallbackActive };
}

async function ensureOperationalDay(
  tx: QueueDbClient,
  operationalDate: Date,
): Promise<void> {
  const state = await tx.status_sinkronisasi_antrean.findUnique({
    where: { id: SYNCHRONIZATION_STATE_ID },
  });

  if (!state) {
    await tx.status_sinkronisasi_antrean.create({
      data: { id: SYNCHRONIZATION_STATE_ID, tanggal_operasional: operationalDate, versi: 0 },
    });
    return;
  }

  if (sameOperationalDate(state.tanggal_operasional, operationalDate)) {
    return;
  }

  const nextState = await tx.status_sinkronisasi_antrean.update({
    where: { id: SYNCHRONIZATION_STATE_ID },
    data: { tanggal_operasional: operationalDate, versi: { increment: 1 } },
  });

  await tx.event_sinkronisasi_antrean.create({
    data: { jenis: jenis_event_antrean.RESET_HARIAN, versi: nextState.versi },
  });

  await recoverMissedScheduledTransitionsInTransaction(tx, operationalDate);
}

export async function advanceSynchronizationVersion(
  tx: QueueDbClient,
  operationalDate: Date,
  input: { category?: kategori_pelayanan_skrining; queueId?: string; type: jenis_event_antrean },
): Promise<bigint> {
  await ensureOperationalDay(tx, operationalDate);

  const state = await tx.status_sinkronisasi_antrean.update({
    where: { id: SYNCHRONIZATION_STATE_ID },
    data: { versi: { increment: 1 } },
  });

  await tx.event_sinkronisasi_antrean.create({
    data: {
      antrean_id: input.queueId,
      kategori: input.category,
      jenis: input.type,
      versi: state.versi,
    },
  });

  return state.versi;
}

async function getCurrentWargaCategory(
  tx: QueueDbClient,
  wargaId: number,
  preloadedAturanAktif?: AturanStatusUsiaItem[],
): Promise<{
  category: QueueCategory;
  rtRw: string;
  sasaranIndividu: string;
  nama: string;
  statusUsia: string;
  statusMedis: string | null;
}> {
  const warga = await tx.master_warga.findUniqueOrThrow({
    where: { id: wargaId },
    select: {
      nama: true,
      jenis_kelamin: true,
      rt_rw: true,
      status_medis: true,
      status_keaktifan_warga: true,
      tanggal_lahir: true,
      tanggal_meninggal: true,
    },
  });

  // §7. Proteksi Status Keaktifan Warga (§7.1 Kondisi Tidak Dapat Didaftarkan)
  // Backend wajib menolak proses pendaftaran antrean apabila status_keaktifan_warga = Meninggal atau Pindah
  if (
    warga.status_keaktifan_warga === "MENINGGAL" ||
    warga.status_keaktifan_warga === "PINDAH"
  ) {
    const statusLabel =
      warga.status_keaktifan_warga === "MENINGGAL" ? "Meninggal" : "Pindah";
    throw new Error(
      `Warga dengan status keaktifan ${statusLabel} tidak dapat didaftarkan ke antrean.`,
    );
  }
  const jenisKelaminLabel = warga.jenis_kelamin === "PEREMPUAN" ? "Perempuan" : "Laki-laki";
  const statusMedisLabel =
    warga.status_medis === "IBU_HAMIL"
      ? "Ibu Hamil"
      : warga.status_medis === "IBU_NIFAS"
        ? "Ibu Nifas"
        : warga.status_medis === "IBU_MENYUSUI"
          ? "Ibu Menyusui"
          : (warga.status_medis as string | null);

  const aturanAktif =
    preloadedAturanAktif ??
    (await getAturanStatusUsiaAktif({ db: tx as Prisma.TransactionClient }));
  const derived = hitungDerivedWarga(
    warga.tanggal_lahir,
    warga.tanggal_meninggal,
    statusMedisLabel,
    jenisKelaminLabel,
    aturanAktif,
  );

  return {
    category: getKategoriPelayananUtama(derived.sasaran_individu) === "K2" ? "KLUSTER_2" : "KLUSTER_3",
    rtRw: warga.rt_rw,
    sasaranIndividu: derived.sasaran_individu,
    nama: warga.nama,
    statusUsia: hitungStatusUsia(derived.usia_bulan, derived.usia, aturanAktif),
    statusMedis: statusMedisLabel,
  };
}

export async function getQueueSynchronizationSnapshotInTransaction(
  tx: QueueDbClient,
  categories: readonly QueueCategory[] = queueCategories,
  options?: { retainLastCalledForDisplay?: boolean; skipEnsureOperationalDay?: boolean },
): Promise<QueueSynchronizationSnapshot> {
  const operationalDate = getOperationalDate();
  if (!options?.skipEnsureOperationalDay) {
    await ensureOperationalDay(tx, operationalDate);
  }

  const [state, audioMasterState, tvAudioState, queues] = await Promise.all([
    tx.status_sinkronisasi_antrean.findUnique({
      where: { id: SYNCHRONIZATION_STATE_ID },
      select: { versi: true },
    }),
    tx.status_sinkronisasi_antrean.findUnique({
      where: { id: GLOBAL_AUDIO_MASTER_STATE_ID },
      select: { versi: true },
    }),
    tx.status_sinkronisasi_antrean.findUnique({
      where: { id: GLOBAL_TV_AUDIO_STATE_ID },
      select: { versi: true },
    }),
    tx.antrean.findMany({
      where: { kategori: { in: [...categories] }, tanggal_operasional: operationalDate },
      select: {
        id: true,
        kategori: true,
        nomor_antrean: true,
        status: true,
        dipanggil_pada: true,
        versi_sinkronisasi: true,
      },
    }),
  ]);

  return {
    categories: categories.map((category) => {
      const categoryQueues = queues.filter((queue) => queue.kategori === category);
      const activeQueue = categoryQueues
        .filter((queue) => queue.status === status_antrean.DIPANGGIL || queue.status === status_antrean.SEDANG_DIPERIKSA)
        .sort(
          (left, right) =>
            (right.dipanggil_pada?.getTime() ?? 0) - (left.dipanggil_pada?.getTime() ?? 0) ||
            Number(right.versi_sinkronisasi - left.versi_sinkronisasi) ||
            left.nomor_antrean - right.nomor_antrean,
        )[0];

      const displayedQueue =
        activeQueue ??
        (options?.retainLastCalledForDisplay
          ? categoryQueues
            .filter(
              (queue) =>
                (queue.status === status_antrean.SELESAI || queue.status === status_antrean.DILEWATI) &&
                queue.dipanggil_pada !== null,
            )
            .sort(
              (left, right) =>
                (right.dipanggil_pada?.getTime() ?? 0) - (left.dipanggil_pada?.getTime() ?? 0) ||
                Number(right.versi_sinkronisasi - left.versi_sinkronisasi) ||
                right.nomor_antrean - left.nomor_antrean,
            )[0] ??
          categoryQueues
            .filter((queue) => queue.status === status_antrean.SELESAI || queue.status === status_antrean.DILEWATI)
            .sort(
              (left, right) =>
                Number(right.versi_sinkronisasi - left.versi_sinkronisasi) ||
                right.nomor_antrean - left.nomor_antrean,
            )[0]
          : undefined);

      const activeNumber = displayedQueue?.nomor_antrean ?? null;
      const mappedCategory = mapCategory(category);
      return {
        activeQueueNumber: activeNumber,
        // ID antrean aktif (DIPANGGIL / SEDANG_DIPERIKSA) — digunakan untuk dinamisasi
        // menu navigasi Form Skrining agar langsung mengarah ke antrean yang sedang berjalan.
        activeQueueId: activeQueue?.id ?? null,
        category: mappedCategory,
        formattedActiveQueueNumber:
          activeNumber !== null ? formatQueueNumber(mappedCategory, activeNumber) : null,
        totalQueue: categoryQueues.length,
        waitingQueue: categoryQueues.filter((queue) => queue.status === status_antrean.MENUNGGU).length,
        status: displayedQueue?.status ? (displayedQueue.status as QueueStatus) : null,
      };
    }),
    generatedAt: new Date().toISOString(),
    version: state?.versi.toString() ?? "0",
    isAudioMasterEnabled: audioMasterState ? audioMasterState.versi !== BigInt(0) : true,
    isTvAudioEnabled: tvAudioState ? tvAudioState.versi !== BigInt(0) : true,
  };
}

/**
 * Mengambil status Saklar Induk Global Audio Pemanggilan Antrean (§1.A).
 * Default true jika record belum ada.
 */
export async function getGlobalAudioMasterState(tx?: QueueTransaction): Promise<boolean> {
  const client = tx ?? prisma;
  const state = await client.status_sinkronisasi_antrean.findUnique({
    where: { id: GLOBAL_AUDIO_MASTER_STATE_ID },
    select: { versi: true },
  });
  if (!state) {
    return true;
  }
  return state.versi !== BigInt(0);
}

/**
 * Mengatur status Saklar Induk Global Audio Pemanggilan Antrean (§1.A).
 * versi: 1n = Aktif (Suara Diizinkan), 0n = Nonaktif (Suara Dibisukan Global).
 */
export async function setGlobalAudioMasterState(enabled: boolean): Promise<boolean> {
  const versi = enabled ? BigInt(1) : BigInt(0);
  await prisma.status_sinkronisasi_antrean.upsert({
    where: { id: GLOBAL_AUDIO_MASTER_STATE_ID },
    create: {
      id: GLOBAL_AUDIO_MASTER_STATE_ID,
      versi,
    },
    update: {
      versi,
    },
  });
  return enabled;
}

/**
 * Mengambil status global Audio 1 (Layar Publik / TV ruang tunggu).
 * Default true jika record belum ada di database.
 */
export async function getGlobalTvAudioState(tx?: QueueTransaction): Promise<boolean> {
  const client = tx ?? prisma;
  const state = await client.status_sinkronisasi_antrean.findUnique({
    where: { id: GLOBAL_TV_AUDIO_STATE_ID },
    select: { versi: true },
  });
  if (!state) {
    return true;
  }
  return state.versi !== BigInt(0);
}

/**
 * Mengatur status global Audio 1 (Layar Publik / TV ruang tunggu).
 * versi: 1n = Aktif, 0n = Nonaktif.
 *
 * Penanganan state legacy "global-audio-master":
 * - Saat mengaktifkan Audio 1 (true), sekaligus memastikan "global-audio-master" bernilai 1n (true)
 *   agar sistem tidak terkunci permanen oleh state lama yang sempat false.
 * - Saat menonaktifkan Audio 1 (false), hanya mengubah "global-tv-audio" menjadi 0n dan TIDAK
 *   mematikan "global-audio-master", agar Audio 2 (Meja Pendaftaran) di laptop tetap dapat digunakan.
 */
export async function setGlobalTvAudioState(enabled: boolean): Promise<boolean> {
  const versi = enabled ? BigInt(1) : BigInt(0);

  if (enabled) {
    await prisma.$transaction([
      prisma.status_sinkronisasi_antrean.upsert({
        where: { id: GLOBAL_TV_AUDIO_STATE_ID },
        create: {
          id: GLOBAL_TV_AUDIO_STATE_ID,
          versi,
        },
        update: {
          versi,
        },
      }),
      prisma.status_sinkronisasi_antrean.upsert({
        where: { id: GLOBAL_AUDIO_MASTER_STATE_ID },
        create: {
          id: GLOBAL_AUDIO_MASTER_STATE_ID,
          versi: BigInt(1),
        },
        update: {
          versi: BigInt(1),
        },
      }),
    ]);
  } else {
    await prisma.status_sinkronisasi_antrean.upsert({
      where: { id: GLOBAL_TV_AUDIO_STATE_ID },
      create: {
        id: GLOBAL_TV_AUDIO_STATE_ID,
        versi,
      },
      update: {
        versi,
      },
    });
  }

  return enabled;
}

export async function getQueueSynchronizationSnapshot(
  categories: readonly QueueCategory[] = queueCategories,
  options?: { retainLastCalledForDisplay?: boolean },
): Promise<QueueSynchronizationSnapshot> {
  return getQueueSynchronizationSnapshotInTransaction(prisma, categories, options);
}

export function parsePayloadObject(payload: unknown): Record<string, unknown> | null {
  if (!payload) return null;
  let parsed: unknown = payload;
  if (typeof payload === "string") {
    try {
      parsed = JSON.parse(payload);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  return parsed as Record<string, unknown>;
}

const MAX_REASONABLE_SERVICE_MINUTES = 12 * 60;
const FOLLOW_UP_LIMIT = 5;

const BALITA_BB_USIA_BERMASALAH = new Set([
  "Berat badan sangat kurang",
  "Berat badan kurang",
  "Risiko berat badan lebih",
]);

const BALITA_BB_PB_TB_BERMASALAH = new Set([
  "Gizi Buruk",
  "Gizi Kurang",
  "Berisiko Gizi Lebih",
  "Gizi Lebih",
  "Obesitas",
]);

function extractRwLabel(rtRw: string | null | undefined): string {
  if (!rtRw) return "Lainnya";
  const trimmed = rtRw.trim();
  if (!trimmed) return "Lainnya";
  const slashIdx = trimmed.indexOf("/");
  if (slashIdx >= 0) {
    const rawRw = trimmed.slice(slashIdx + 1).trim();
    if (!rawRw) return "Lainnya";
    const digits = rawRw.replace(/^RW\s*/i, "").trim();
    if (/^\d+$/.test(digits)) {
      return `RW ${digits.padStart(2, "0")}`;
    }
    return `RW ${digits}`;
  }
  const normalized = trimmed.replace(/^RW\s*/i, "").trim();
  if (/^\d+$/.test(normalized)) {
    return `RW ${normalized.padStart(2, "0")}`;
  }
  return trimmed;
}

function shortenFormLabel(jenisForm: string): string {
  return jenisForm.replace(/^Form\s+/i, "").trim() || jenisForm;
}

function roundToOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function mapStatusMedisLabel(statusMedis: status_medis | null | undefined): string | null {
  if (statusMedis === "IBU_HAMIL") return "Ibu Hamil";
  if (statusMedis === "IBU_NIFAS") return "Ibu Nifas";
  if (statusMedis === "IBU_MENYUSUI") return "Ibu Menyusui";
  return statusMedis ?? null;
}

interface TodayClusterQueueRow {
  id: string;
  kategori: kategori_pelayanan_skrining;
  nomor_antrean: number;
  status: status_antrean;
  dipanggil_pada: Date | null;
  versi_sinkronisasi: bigint;
  riwayat_pendaftaran: {
    warga_id: number;
    rt_rw_saat_daftar: string;
    nomor_antrean: string;
    sasaran_saat_daftar: string;
    waktu_daftar: Date;
    waktu_dipanggil: Date | null;
    waktu_selesai: Date | null;
    waktu_panggil_ulang: Date | null;
    master_warga: {
      nama: string;
      jenis_kelamin: string;
      tanggal_lahir: Date;
      tanggal_meninggal: Date | null;
      status_medis: status_medis | null;
    } | null;
  } | null;
}

interface TodayScreeningRow {
  warga_id: number;
  kategori_form_skrining: string;
  kesimpulan_rujukan: boolean;
  indikator_tbc_positif: boolean;
  payload_jawaban: Prisma.JsonValue;
  riwayat_pendaftaran: {
    nomor_antrean: string;
    sasaran_saat_daftar: string;
  } | null;
  master_warga: {
    nama: string;
  } | null;
}

function buildClusterOperationalSummary(
  category: QueueCategory,
  todayQueues: TodayClusterQueueRow[],
  screeningRows: TodayScreeningRow[],
): KlusterOperationalSummary {
  const categoryQueues = todayQueues.filter((q) => q.kategori === category);

  let menunggu = 0;
  let dipanggilAtauDiperiksa = 0;
  let selesai = 0;
  let dilewati = 0;

  let totalWaitMin = 0;
  let waitSamples = 0;
  let totalDurationMin = 0;
  let durationSamples = 0;

  const rwMap = new Map<string, number>();

  for (const q of categoryQueues) {
    if (q.status === status_antrean.MENUNGGU) menunggu += 1;
    else if (q.status === status_antrean.DIPANGGIL || q.status === status_antrean.SEDANG_DIPERIKSA) {
      dipanggilAtauDiperiksa += 1;
    } else if (q.status === status_antrean.SELESAI) selesai += 1;
    else if (q.status === status_antrean.DILEWATI) dilewati += 1;

    const rp = q.riwayat_pendaftaran;
    if (!rp) continue;

    const rwLabel = extractRwLabel(rp.rt_rw_saat_daftar);
    rwMap.set(rwLabel, (rwMap.get(rwLabel) ?? 0) + 1);

    if (rp.waktu_dipanggil && rp.waktu_daftar) {
      const waitMin = (rp.waktu_dipanggil.getTime() - rp.waktu_daftar.getTime()) / 60_000;
      if (Number.isFinite(waitMin) && waitMin >= 0 && waitMin <= MAX_REASONABLE_SERVICE_MINUTES) {
        totalWaitMin += waitMin;
        waitSamples += 1;
      }
    }

    if (rp.waktu_selesai && rp.waktu_dipanggil) {
      const durMin = (rp.waktu_selesai.getTime() - rp.waktu_dipanggil.getTime()) / 60_000;
      if (Number.isFinite(durMin) && durMin >= 0 && durMin <= MAX_REASONABLE_SERVICE_MINUTES) {
        totalDurationMin += durMin;
        durationSamples += 1;
      }
    }
  }

  const activeQueue = categoryQueues
    .filter(
      (q) => q.status === status_antrean.DIPANGGIL || q.status === status_antrean.SEDANG_DIPERIKSA,
    )
    .sort(
      (left, right) =>
        (right.dipanggil_pada?.getTime() ?? 0) - (left.dipanggil_pada?.getTime() ?? 0) ||
        Number(right.versi_sinkronisasi - left.versi_sinkronisasi) ||
        left.nomor_antrean - right.nomor_antrean,
    )[0];

  const sesiAktif: KlusterActiveSessionInfo | null = activeQueue
    ? {
        queueId: activeQueue.id,
        nomorAntrean: formatQueueNumber(category, activeQueue.nomor_antrean),
        namaWarga: activeQueue.riwayat_pendaftaran?.master_warga?.nama ?? "Warga",
        sasaranIndividu: activeQueue.riwayat_pendaftaran?.sasaran_saat_daftar ?? "-",
        status:
          activeQueue.status === status_antrean.SEDANG_DIPERIKSA
            ? "SEDANG_DIPERIKSA"
            : "DIPANGGIL",
        waktuDipanggil: (
          activeQueue.dipanggil_pada ??
          activeQueue.riwayat_pendaftaran?.waktu_dipanggil ??
          null
        )?.toISOString() ?? null,
      }
    : null;

  const firstWaiting = categoryQueues
    .filter((q) => q.status === status_antrean.MENUNGGU)
    .sort((left, right) => {
      const leftRecall = left.riwayat_pendaftaran?.waktu_panggil_ulang ?? null;
      const rightRecall = right.riwayat_pendaftaran?.waktu_panggil_ulang ?? null;
      if (leftRecall && !rightRecall) return -1;
      if (!leftRecall && rightRecall) return 1;
      if (leftRecall && rightRecall) {
        const diff = leftRecall.getTime() - rightRecall.getTime();
        if (diff !== 0) return diff;
      }
      const leftTime = left.riwayat_pendaftaran?.waktu_daftar?.getTime() ?? 0;
      const rightTime = right.riwayat_pendaftaran?.waktu_daftar?.getTime() ?? 0;
      if (leftTime !== rightTime) return leftTime - rightTime;
      return left.nomor_antrean - right.nomor_antrean;
    })[0];

  const pratinjauMenunggu: KlusterWaitingPreview | null = firstWaiting
    ? {
        queueId: firstWaiting.id,
        nomorAntrean: formatQueueNumber(category, firstWaiting.nomor_antrean),
        namaWarga: firstWaiting.riwayat_pendaftaran?.master_warga?.nama ?? "Warga",
        sasaranIndividu: firstWaiting.riwayat_pendaftaran?.sasaran_saat_daftar ?? "-",
        waktuDaftar: firstWaiting.riwayat_pendaftaran?.waktu_daftar?.toISOString() ?? null,
      }
    : null;

  const waktuLayanan: KlusterQueueServiceTimes = {
    rataRataTungguMenit: waitSamples > 0 ? roundToOneDecimal(totalWaitMin / waitSamples) : null,
    jumlahSampelTunggu: waitSamples,
    rataRataDurasiSkriningMenit:
      durationSamples > 0 ? roundToOneDecimal(totalDurationMin / durationSamples) : null,
    jumlahSampelDurasi: durationSamples,
  };

  // Agregasi daftar tindak lanjut unik per warga_id dengan label sumber eksplisit
  const followUpMap = new Map<
    number,
    {
      wargaId: number;
      nomorAntrean: string;
      namaWarga: string;
      sasaranIndividu: string;
      rujukManual: boolean;
      rujukOtomatis: boolean;
      tbcPositif: boolean;
      forms: Set<string>;
    }
  >();

  const rujukManualSet = new Set<number>();
  const rujukOtomatisSet = new Set<number>();
  const tbcPositifSet = new Set<number>();

  for (const row of screeningRows) {
    const parsed = parsePayloadObject(row.payload_jawaban);
    const isManual = parsed?.rujuk === "Ya";
    const isOtomatis = row.kesimpulan_rujukan === true;
    const isTbc = row.indikator_tbc_positif === true;

    if (isManual) rujukManualSet.add(row.warga_id);
    if (isOtomatis) rujukOtomatisSet.add(row.warga_id);
    if (isTbc) tbcPositifSet.add(row.warga_id);

    if (!isManual && !isOtomatis && !isTbc) continue;

    let entry = followUpMap.get(row.warga_id);
    if (!entry) {
      entry = {
        wargaId: row.warga_id,
        nomorAntrean: row.riwayat_pendaftaran?.nomor_antrean ?? "-",
        namaWarga: row.master_warga?.nama ?? "Warga",
        sasaranIndividu: row.riwayat_pendaftaran?.sasaran_saat_daftar ?? "-",
        rujukManual: false,
        rujukOtomatis: false,
        tbcPositif: false,
        forms: new Set<string>(),
      };
      followUpMap.set(row.warga_id, entry);
    }

    if (isManual) entry.rujukManual = true;
    if (isOtomatis) entry.rujukOtomatis = true;
    if (isTbc) entry.tbcPositif = true;
    entry.forms.add(shortenFormLabel(row.kategori_form_skrining));
  }

  const allFollowUps: KlusterFollowUpItem[] = Array.from(followUpMap.values())
    .map((item) => {
      let sumberRujukan: KlusterFollowUpSource | null = null;
      if (item.rujukManual && item.rujukOtomatis) sumberRujukan = "KEDUANYA";
      else if (item.rujukManual) sumberRujukan = "MANUAL";
      else if (item.rujukOtomatis) sumberRujukan = "OTOMATIS";

      return {
        wargaId: item.wargaId,
        nomorAntrean: item.nomorAntrean,
        namaWarga: item.namaWarga,
        sasaranIndividu: item.sasaranIndividu,
        rujukManual: item.rujukManual,
        rujukOtomatis: item.rujukOtomatis,
        tbcPositif: item.tbcPositif,
        sumberRujukan,
        formTerkait: Array.from(item.forms),
      };
    })
    .sort((a, b) => {
      const rank = (item: KlusterFollowUpItem): number => {
        if (item.tbcPositif && (item.rujukManual || item.rujukOtomatis)) return 0;
        if (item.tbcPositif) return 1;
        if (item.sumberRujukan === "KEDUANYA") return 2;
        if (item.sumberRujukan === "MANUAL") return 3;
        return 4;
      };
      const rDiff = rank(a) - rank(b);
      if (rDiff !== 0) return rDiff;
      return a.nomorAntrean.localeCompare(b.nomorAntrean, "id-ID", { numeric: true });
    });

  const sebaranRwHariIni: KlusterRwSummaryItem[] = Array.from(rwMap.entries())
    .map(([rw, total]) => ({ rw, total }))
    .sort((a, b) => a.rw.localeCompare(b.rw, "id-ID", { numeric: true }));

  return {
    sesiAktif,
    pratinjauMenunggu,
    distribusiStatus: {
      menunggu,
      dipanggilAtauDiperiksa,
      selesai,
      dilewati,
    },
    waktuLayanan,
    daftarTindakLanjut: allFollowUps.slice(0, FOLLOW_UP_LIMIT),
    totalTindakLanjut: allFollowUps.length,
    totalRujukManual: rujukManualSet.size,
    totalRujukOtomatis: rujukOtomatisSet.size,
    totalTbcPositif: tbcPositifSet.size,
    sebaranRwHariIni,
  };
}

function buildKlusterDuaInsights(
  screeningRows: TodayScreeningRow[],
  pengingatKesehatanJiwa: KlusterDuaInsights["pengingatKesehatanJiwa"],
): KlusterDuaInsights {
  const ibuHamilKek = new Set<number>();
  const ibuHamilKurvaBbTidakSesuai = new Set<number>();
  const ibuHamilKurvaTdTidakSesuai = new Set<number>();
  const balitaBbUsiaBermasalah = new Set<number>();
  const balitaBbPbTbBermasalah = new Set<number>();
  const anakRemajaAnemia = new Set<number>();
  const anakRemajaImtTidakNormal = new Set<number>();

  const bayiBalitaAprasDiperiksa = new Set<number>();
  const imunisasi = new Set<number>();
  const vitaminA = new Set<number>();
  const obatCacing = new Set<number>();
  const mtPanganLokal = new Set<number>();
  const asiEksklusif = new Set<number>();

  const ibuHamilDiperiksa = new Set<number>();
  const bumilDapatTtd = new Set<number>();
  const bumilKonsumsiTtdSetiapHari = new Set<number>();
  const bumilDapatPmt = new Set<number>();
  const bumilKonsumsiPmtSetiapHari = new Set<number>();

  const ibuNifasMenyusuiDiperiksa = new Set<number>();
  const kbPascaPersalinan = new Set<number>();

  for (const row of screeningRows) {
    const p = parsePayloadObject(row.payload_jawaban);
    const form = row.kategori_form_skrining;

    if (form === "Form Ibu Hamil") {
      ibuHamilDiperiksa.add(row.warga_id);
      if (!p) continue;
      if (p.kek === "< 23.5 cm") ibuHamilKek.add(row.warga_id);
      if (p.sesuai_kurva_bb === "Tidak") ibuHamilKurvaBbTidakSesuai.add(row.warga_id);
      if (p.sesuai_kurva_sistole_diastole === "Tidak") ibuHamilKurvaTdTidakSesuai.add(row.warga_id);
      if (p.ibu_hamil_mendapatkan_ttd === "Ya") bumilDapatTtd.add(row.warga_id);
      if (p.ibu_hamil_konsumsi_ttd === "Setiap Hari") bumilKonsumsiTtdSetiapHari.add(row.warga_id);
      if (p.ibu_hamil_mendapatkan_pmt === "Ya") bumilDapatPmt.add(row.warga_id);
      if (p.ibu_hamil_konsumsi_pmt === "Setiap Hari") bumilKonsumsiPmtSetiapHari.add(row.warga_id);
    } else if (form === "Form Bayi/Balita/Apras") {
      bayiBalitaAprasDiperiksa.add(row.warga_id);
      if (!p) continue;
      if (typeof p.kesimpulan_bb_usia === "string" && BALITA_BB_USIA_BERMASALAH.has(p.kesimpulan_bb_usia)) {
        balitaBbUsiaBermasalah.add(row.warga_id);
      }
      if (typeof p.kesimpulan_bb_pb_tb === "string" && BALITA_BB_PB_TB_BERMASALAH.has(p.kesimpulan_bb_pb_tb)) {
        balitaBbPbTbBermasalah.add(row.warga_id);
      }
      if (p.imunisasi === "Ya") imunisasi.add(row.warga_id);
      if (p.vitamin_a === "Ya") vitaminA.add(row.warga_id);
      if (p.obat_cacing === "Ya") obatCacing.add(row.warga_id);
      if (p.mt_pangan_lokal === "Ya") mtPanganLokal.add(row.warga_id);
      if (p.asi_eksklusif === "Ya") asiEksklusif.add(row.warga_id);
    } else if (form === "Form Anak/Remaja") {
      if (!p) continue;
      if (p.anemia === "Ya") anakRemajaAnemia.add(row.warga_id);
      const imtLabel =
        typeof p.klasifikasi_imt === "string"
          ? p.klasifikasi_imt
          : typeof p.imt_klasifikasi === "string"
            ? p.imt_klasifikasi
            : null;
      if (imtLabel && imtLabel.trim() !== "" && imtLabel !== "Normal (N)") {
        anakRemajaImtTidakNormal.add(row.warga_id);
      }
    } else if (form === "Form Ibu Nifas/Menyusui") {
      ibuNifasMenyusuiDiperiksa.add(row.warga_id);
      if (!p) continue;
      if (p.kb_pasca_persalinan === "Ya") kbPascaPersalinan.add(row.warga_id);
    }
  }

  return {
    risikoGiziKia: {
      ibuHamilKek: ibuHamilKek.size,
      ibuHamilKurvaBbTidakSesuai: ibuHamilKurvaBbTidakSesuai.size,
      ibuHamilKurvaTdTidakSesuai: ibuHamilKurvaTdTidakSesuai.size,
      balitaBbUsiaBermasalah: balitaBbUsiaBermasalah.size,
      balitaBbPbTbBermasalah: balitaBbPbTbBermasalah.size,
      anakRemajaAnemia: anakRemajaAnemia.size,
      anakRemajaImtTidakNormal: anakRemajaImtTidakNormal.size,
    },
    cakupanLayanan: {
      bayiBalitaAprasDiperiksa: bayiBalitaAprasDiperiksa.size,
      imunisasi: imunisasi.size,
      vitaminA: vitaminA.size,
      obatCacing: obatCacing.size,
      mtPanganLokal: mtPanganLokal.size,
      asiEksklusif: asiEksklusif.size,
      ibuHamilDiperiksa: ibuHamilDiperiksa.size,
      bumilDapatTtd: bumilDapatTtd.size,
      bumilKonsumsiTtdSetiapHari: bumilKonsumsiTtdSetiapHari.size,
      bumilDapatPmt: bumilDapatPmt.size,
      bumilKonsumsiPmtSetiapHari: bumilKonsumsiPmtSetiapHari.size,
      ibuNifasMenyusuiDiperiksa: ibuNifasMenyusuiDiperiksa.size,
      kbPascaPersalinan: kbPascaPersalinan.size,
    },
    pengingatKesehatanJiwa,
  };
}

function buildKlusterTigaInsights(
  todayK3Queues: TodayClusterQueueRow[],
  screeningRows: TodayScreeningRow[],
  aturanAktif: AturanStatusUsiaItem[],
): KlusterTigaInsights {
  const ambang = getAmbangUsia(aturanAktif);

  const totalWargaHadir = new Set<number>();
  const totalDewasaEligibleHadir = new Set<number>();
  const totalLansiaEligibleHadir = new Set<number>();

  for (const q of todayK3Queues) {
    const rp = q.riwayat_pendaftaran;
    if (!rp) continue;
    totalWargaHadir.add(rp.warga_id);

    const mw = rp.master_warga;
    if (mw) {
      const jkLabel = mw.jenis_kelamin === "PEREMPUAN" ? "Perempuan" : "Laki-laki";
      const derived = hitungDerivedWarga(
        mw.tanggal_lahir,
        mw.tanggal_meninggal,
        mapStatusMedisLabel(mw.status_medis),
        jkLabel,
        aturanAktif,
      );
      if (derived.usia >= ambang.dewasaMinTahun) {
        totalDewasaEligibleHadir.add(rp.warga_id);
      }
      if (derived.usia >= ambang.lansiaMinTahun) {
        totalLansiaEligibleHadir.add(rp.warga_id);
      }
    } else if (rp.sasaran_saat_daftar === "Lansia") {
      totalDewasaEligibleHadir.add(rp.warga_id);
      totalLansiaEligibleHadir.add(rp.warga_id);
    } else if (rp.sasaran_saat_daftar === "Dewasa") {
      totalDewasaEligibleHadir.add(rp.warga_id);
    }
  }

  const dewasaLansiaTerisi = new Set<number>();
  const kesehatanJiwaTerisi = new Set<number>();
  const skilasTerisi = new Set<number>();
  const aksTerisi = new Set<number>();

  const tekananDarahTinggi = new Set<number>();
  const gulaDarahTinggi = new Set<number>();
  const imtTidakNormal = new Set<number>();
  const imtObesitas = new Set<number>();
  const skorPumaLebihDari6 = new Set<number>();

  const aksByWarga = new Map<
    number,
    { tingkat: string | null; wajibRujuk: boolean }
  >();

  const skilasAdaRisiko = new Set<number>();
  const skilasLilaKurang21 = new Set<number>();
  const skilasGangguanDengar = new Set<number>();

  const kjPerluTindakLanjut = new Set<number>();
  const kjPikiranMengakhiriHidup = new Set<number>();

  for (const row of screeningRows) {
    const p = parsePayloadObject(row.payload_jawaban);
    const form = row.kategori_form_skrining;

    if (form === "Form Dewasa/Lansia") {
      dewasaLansiaTerisi.add(row.warga_id);
      if (!p) continue;
      if (p.tekanan_darah === "Tinggi (T)") tekananDarahTinggi.add(row.warga_id);
      if (p.gula_darah === "Tinggi (T)") gulaDarahTinggi.add(row.warga_id);
      const imtLabel =
        typeof p.imt_klasifikasi === "string"
          ? p.imt_klasifikasi
          : typeof p.klasifikasi_imt === "string"
            ? p.klasifikasi_imt
            : null;
      if (imtLabel && imtLabel.trim() !== "" && imtLabel !== "Normal (N)") {
        imtTidakNormal.add(row.warga_id);
      }
      if (imtLabel === "Obesitas (O)") {
        imtObesitas.add(row.warga_id);
      }
      const skorPumaRaw = p.skor_puma;
      const skorPuma =
        typeof skorPumaRaw === "number"
          ? skorPumaRaw
          : typeof skorPumaRaw === "string" && skorPumaRaw.trim() !== ""
            ? Number(skorPumaRaw)
            : NaN;
      if ((Number.isFinite(skorPuma) && skorPuma > 6) || p.puma_kategori === ">6") {
        skorPumaLebihDari6.add(row.warga_id);
      }
    } else if (form === "Form AKS") {
      aksTerisi.add(row.warga_id);
      if (!p) {
        if (!aksByWarga.has(row.warga_id)) {
          aksByWarga.set(row.warga_id, { tingkat: null, wajibRujuk: false });
        }
        continue;
      }
      const computedTotal = hitungTotalSkorAks(p);
      const rawTotal = typeof p.total_skor === "number" ? p.total_skor : null;
      const effectiveTotal = computedTotal ?? rawTotal;
      const tingkat =
        typeof p.tingkat_ketergantungan === "string" && p.tingkat_ketergantungan.trim() !== ""
          ? p.tingkat_ketergantungan
          : hitungTingkatKetergantunganAks(effectiveTotal);
      const wajibRujuk =
        evaluasiIndikatorSection2Aks(p) || (effectiveTotal !== null && effectiveTotal < 20);
      aksByWarga.set(row.warga_id, { tingkat, wajibRujuk });
    } else if (form === "Form SKILAS") {
      skilasTerisi.add(row.warga_id);
      if (!p) continue;
      if (evaluasiIndikatorSection2Skilas(p)) {
        skilasAdaRisiko.add(row.warga_id);
      }
      if (p.lila_kurang_21cm === "Ya") {
        skilasLilaKurang21.add(row.warga_id);
      }
      if (p.gangguan_pendengaran_tes_bisik === "Ya") {
        skilasGangguanDengar.add(row.warga_id);
      }
    } else if (form === "Form Kesehatan Jiwa") {
      kesehatanJiwaTerisi.add(row.warga_id);
      if (!p) continue;
      const evaluasi = evaluasiKesimpulanRujukanKesehatanJiwa(p);
      if (evaluasi.kesimpulanRujukan) {
        kjPerluTindakLanjut.add(row.warga_id);
      }
      const answers =
        p.jawaban_pertanyaan && typeof p.jawaban_pertanyaan === "object"
          ? (p.jawaban_pertanyaan as Record<string, unknown>)
          : p;
      const q15 = answers.q15;
      if (q15 === 1 || q15 === "1" || q15 === true) {
        kjPikiranMengakhiriHidup.add(row.warga_id);
      }
    }
  }

  let aksMandiri = 0;
  let aksRingan = 0;
  let aksSedang = 0;
  let aksBerat = 0;
  let aksTotalKetergantungan = 0;
  let aksWajibRujuk = 0;

  for (const item of aksByWarga.values()) {
    if (item.wajibRujuk) aksWajibRujuk += 1;
    const t = item.tingkat ?? "";
    if (t.startsWith("Mandiri")) aksMandiri += 1;
    else if (t.startsWith("Ringan")) aksRingan += 1;
    else if (t.startsWith("Sedang")) aksSedang += 1;
    else if (t.startsWith("Berat")) aksBerat += 1;
    else if (t.startsWith("Total")) aksTotalKetergantungan += 1;
  }

  return {
    cakupanForm: {
      totalWargaHadir: totalWargaHadir.size,
      totalDewasaEligibleHadir: totalDewasaEligibleHadir.size,
      totalLansiaEligibleHadir: totalLansiaEligibleHadir.size,
      dewasaLansiaTerisi: dewasaLansiaTerisi.size,
      kesehatanJiwaTerisi: kesehatanJiwaTerisi.size,
      skilasTerisi: skilasTerisi.size,
      aksTerisi: aksTerisi.size,
    },
    faktorRisikoPtm: {
      tekananDarahTinggi: tekananDarahTinggi.size,
      gulaDarahTinggi: gulaDarahTinggi.size,
      imtTidakNormal: imtTidakNormal.size,
      imtObesitas: imtObesitas.size,
      skorPumaLebihDari6: skorPumaLebihDari6.size,
    },
    fungsiLansia: {
      aksTotal: aksTerisi.size,
      aksMandiri,
      aksRingan,
      aksSedang,
      aksBerat,
      aksTotalKetergantungan,
      aksWajibRujuk,
      skilasTotal: skilasTerisi.size,
      skilasAdaRisiko: skilasAdaRisiko.size,
      skilasLilaKurang21: skilasLilaKurang21.size,
      skilasGangguanDengar: skilasGangguanDengar.size,
    },
    kesehatanJiwa: {
      sudahSkriningHariIni: kesehatanJiwaTerisi.size,
      perluTindakLanjut: kjPerluTindakLanjut.size,
      pikiranMengakhiriHidup: kjPikiranMengakhiriHidup.size,
    },
  };
}

export async function getPublicDisplayAudioStatusSummary(
  client: QueueDbClient = prisma,
  now = new Date(),
): Promise<PublicDisplayAudioStatusSummary> {
  const freshCutoff = new Date(now.getTime() - PUBLIC_DISPLAY_FRESHNESS_MS);
  const sessionCutoff = new Date(now.getTime() - PUBLIC_DISPLAY_SESSION_DURATION_MS);

  const connectedSessions = await client.sesi_public_display.findMany({
    where: {
      status: status_display.CONNECTED,
      dicabut_pada: null,
      OR: [{ berakhir_pada: null }, { berakhir_pada: { gt: now } }],
    },
    select: { id: true },
  });

  if (connectedSessions.length === 0) {
    return {
      connectedCount: 0,
      readyCount: 0,
      blockedCount: 0,
      unknownCount: 0,
      checkedAt: now.toISOString(),
    };
  }

  const activeDisplays = await client.public_display.findMany({
    where: {
      display_id: { in: connectedSessions.map((session) => session.id) },
      status_display: status_izin_display.AKTIF,
      last_seen_at: { gte: freshCutoff },
      OR: [
        { session_paired_at: null },
        { session_paired_at: { gt: sessionCutoff } },
      ],
    },
    select: {
      audio_autoplay_blocked: true,
    },
  });

  let readyCount = 0;
  let blockedCount = 0;
  let unknownCount = 0;

  for (const display of activeDisplays) {
    if (display.audio_autoplay_blocked === false) {
      readyCount += 1;
    } else if (display.audio_autoplay_blocked === true) {
      blockedCount += 1;
    } else {
      unknownCount += 1;
    }
  }

  return {
    connectedCount: activeDisplays.length,
    readyCount,
    blockedCount,
    unknownCount,
    checkedAt: now.toISOString(),
  };
}

export async function getQueueDashboardSynchronizationSnapshot(): Promise<QueueDashboardSynchronizationSnapshot> {
  const snapshot = await getQueueSynchronizationSnapshotInTransaction(prisma);
  const operationalDate = getOperationalDate();

  const [
    recentCallEvents,
    latestOverall,
    latestK2,
    latestK3,
    totalPendaftaranCount,
    totalK2Count,
    totalK3Count,
    waitingCount,
    waitingK2,
    waitingK3,
    selesaiCount,
    selesaiK2,
    selesaiK3,
    hasilSkriningK2,
    hasilSkriningK3,
    todayQueues,
    aturanAktif,
    publicDisplayAudioStatus,
  ] = await Promise.all([
    prisma.event_sinkronisasi_antrean.findMany({
      where: {
        antrean: { is: { tanggal_operasional: operationalDate } },
        jenis: { in: [jenis_event_antrean.DIPANGGIL, jenis_event_antrean.DIPANGGIL_ULANG] },
      },
      orderBy: { versi: "desc" },
      take: 10,
      select: { antrean: { select: { nomor_antrean: true } }, kategori: true, versi: true },
    }),
    // Stat Card 1: Antrean terakhir dialokasikan (§4.2)
    prisma.alokasi_nomor_antrean.findFirst({
      where: { tanggal_operasional: operationalDate },
      orderBy: { dibuat_pada: "desc" },
      select: { kategori: true, nomor_antrean: true },
    }),
    prisma.alokasi_nomor_antrean.findFirst({
      where: { tanggal_operasional: operationalDate, kategori: kategori_pelayanan_skrining.KLUSTER_2 },
      orderBy: { dibuat_pada: "desc" },
      select: { nomor_antrean: true },
    }),
    prisma.alokasi_nomor_antrean.findFirst({
      where: { tanggal_operasional: operationalDate, kategori: kategori_pelayanan_skrining.KLUSTER_3 },
      orderBy: { dibuat_pada: "desc" },
      select: { nomor_antrean: true },
    }),
    // Stat Card 2: Total pendaftaran hari ini (§4.2)
    prisma.riwayat_pendaftaran.count({
      where: { tanggal_pendaftaran: operationalDate },
    }),
    prisma.riwayat_pendaftaran.count({
      where: { tanggal_pendaftaran: operationalDate, nomor_antrean: { startsWith: "A-" } },
    }),
    prisma.riwayat_pendaftaran.count({
      where: { tanggal_pendaftaran: operationalDate, nomor_antrean: { startsWith: "B-" } },
    }),
    // Stat Card 3: Sisa antrean = jumlah antrean berstatus Menunggu (§4.2)
    prisma.antrean.count({
      where: { tanggal_operasional: operationalDate, status: status_antrean.MENUNGGU },
    }),
    prisma.antrean.count({
      where: { tanggal_operasional: operationalDate, kategori: kategori_pelayanan_skrining.KLUSTER_2, status: status_antrean.MENUNGGU },
    }),
    prisma.antrean.count({
      where: { tanggal_operasional: operationalDate, kategori: kategori_pelayanan_skrining.KLUSTER_3, status: status_antrean.MENUNGGU },
    }),
    // Stat Card 4: Antrean selesai (§4.2)
    prisma.antrean.count({
      where: { tanggal_operasional: operationalDate, status: status_antrean.SELESAI },
    }),
    prisma.antrean.count({
      where: { tanggal_operasional: operationalDate, kategori: kategori_pelayanan_skrining.KLUSTER_2, status: status_antrean.SELESAI },
    }),
    prisma.antrean.count({
      where: { tanggal_operasional: operationalDate, kategori: kategori_pelayanan_skrining.KLUSTER_3, status: status_antrean.SELESAI },
    }),
    // Kluster 2 Stat Cards & Insights: Hasil skrining K2 hari ini (§3.2, §3.3)
    prisma.hasil_skrining.findMany({
      where: {
        tanggal_kunjungan: operationalDate,
        riwayat_pendaftaran: {
          nomor_antrean: { startsWith: "A-" },
        },
      },
      select: {
        warga_id: true,
        kategori_form_skrining: true,
        kesimpulan_rujukan: true,
        indikator_tbc_positif: true,
        payload_jawaban: true,
        riwayat_pendaftaran: {
          select: {
            nomor_antrean: true,
            sasaran_saat_daftar: true,
          },
        },
        master_warga: {
          select: {
            nama: true,
          },
        },
      },
    }),
    // Kluster 3 Stat Cards & Insights: Hasil skrining K3 hari ini (§3.2, §3.3, §3.4)
    prisma.hasil_skrining.findMany({
      where: {
        tanggal_kunjungan: operationalDate,
        riwayat_pendaftaran: {
          nomor_antrean: { startsWith: "B-" },
        },
      },
      select: {
        warga_id: true,
        kategori_form_skrining: true,
        kesimpulan_rujukan: true,
        indikator_tbc_positif: true,
        payload_jawaban: true,
        riwayat_pendaftaran: {
          select: {
            nomor_antrean: true,
            sasaran_saat_daftar: true,
          },
        },
        master_warga: {
          select: {
            nama: true,
          },
        },
      },
    }),
    // Snapshot antrean hari ini untuk sesi aktif, distribusi status, waktu layanan, sebaran RW, dan eligibility K2/K3
    prisma.antrean.findMany({
      where: { tanggal_operasional: operationalDate },
      select: {
        id: true,
        kategori: true,
        nomor_antrean: true,
        status: true,
        dipanggil_pada: true,
        versi_sinkronisasi: true,
        riwayat_pendaftaran: {
          select: {
            warga_id: true,
            rt_rw_saat_daftar: true,
            nomor_antrean: true,
            sasaran_saat_daftar: true,
            waktu_daftar: true,
            waktu_dipanggil: true,
            waktu_selesai: true,
            waktu_panggil_ulang: true,
            master_warga: {
              select: {
                nama: true,
                jenis_kelamin: true,
                tanggal_lahir: true,
                tanggal_meninggal: true,
                status_medis: true,
              },
            },
          },
        },
      },
    }),
    getAturanStatusUsiaAktif(),
    getPublicDisplayAudioStatusSummary(prisma),
  ]);

  const statCards: QueueOperationalStatCards = {
    antreanTerakhirDialokasikan: {
      nomorAntrean: latestOverall
        ? formatQueueNumber(mapCategory(latestOverall.kategori), latestOverall.nomor_antrean)
        : null,
      kluster2: latestK2 ? formatQueueNumber("KLUSTER_2", latestK2.nomor_antrean) : null,
      kluster3: latestK3 ? formatQueueNumber("KLUSTER_3", latestK3.nomor_antrean) : null,
    },
    totalPendaftaranHariIni: {
      total: totalPendaftaranCount,
      kluster2: totalK2Count,
      kluster3: totalK3Count,
    },
    sisaAntrean: {
      total: waitingCount,
      kluster2: waitingK2,
      kluster3: waitingK3,
    },
    antreanSelesai: {
      total: selesaiCount,
      kluster2: selesaiK2,
      kluster3: selesaiK3,
    },
  };

  const recentCalls: QueueCallSignal[] = (recentCallEvents ?? [])
    .filter((e) => e.antrean && e.kategori)
    .map((e) => ({
      category: mapCategory(e.kategori!),
      queueNumber: e.antrean!.nomor_antrean,
      version: e.versi.toString(),
    }));

  const callSignal: QueueCallSignal | null = recentCalls[0] ?? null;

  const trendAntrean = await getQueueTrendDataInTransaction(prisma, operationalDate);

  const isSkriningDirujuk = (payload: unknown): boolean => {
    const parsed = parsePayloadObject(payload);
    return parsed?.rujuk === "Ya";
  };

  const sasaranWajibDirujukSet = new Set<number>();
  const skriningTbcPositifSet = new Set<number>();
  for (const h of hasilSkriningK2) {
    if (isSkriningDirujuk(h.payload_jawaban)) {
      sasaranWajibDirujukSet.add(h.warga_id);
    }
    if (h.indikator_tbc_positif === true) {
      skriningTbcPositifSet.add(h.warga_id);
    }
  }

  const kluster2StatCards: KlusterDuaStatCards = {
    totalAntrean: totalK2Count,
    sisaAntrean: waitingK2,
    wajibDirujuk: sasaranWajibDirujukSet.size,
    skriningTbcPositif: skriningTbcPositifSet.size,
  };

  const sasaranWajibDirujukK3Set = new Set<number>();
  const skriningTbcPositifK3Set = new Set<number>();
  for (const h of hasilSkriningK3) {
    if (isSkriningDirujuk(h.payload_jawaban)) {
      sasaranWajibDirujukK3Set.add(h.warga_id);
    }
    if (h.indikator_tbc_positif === true) {
      skriningTbcPositifK3Set.add(h.warga_id);
    }
  }

  const kluster3StatCards: KlusterTigaStatCards = {
    totalAntrean: totalK3Count,
    sisaAntrean: waitingK3,
    wajibDirujuk: sasaranWajibDirujukK3Set.size,
    skriningTbcPositif: skriningTbcPositifK3Set.size,
  };

  // Pengingat Skrining Bersama K2: Ibu Hamil / Ibu Nifas / Ibu Menyusui yang hadir hari ini
  // dan eligible Form Kesehatan Jiwa namun belum memiliki catatan di tahun berjalan.
  const todayK2Queues = todayQueues.filter(
    (q) => q.kategori === kategori_pelayanan_skrining.KLUSTER_2,
  );
  const todayK3Queues = todayQueues.filter(
    (q) => q.kategori === kategori_pelayanan_skrining.KLUSTER_3,
  );

  const eligibleSharedK2WargaSet = new Set<number>();
  for (const q of todayK2Queues) {
    const rp = q.riwayat_pendaftaran;
    const mw = rp?.master_warga;
    if (!rp || !mw) continue;
    const sasaran = rp.sasaran_saat_daftar as SasaranIndividu;
    const jkLabel = mw.jenis_kelamin === "PEREMPUAN" ? "Perempuan" : "Laki-laki";
    const derived = hitungDerivedWarga(
      mw.tanggal_lahir,
      mw.tanggal_meninggal,
      mapStatusMedisLabel(mw.status_medis),
      jkLabel,
      aturanAktif,
    );
    if (isEligibleSharedFormKesehatanJiwa(sasaran, derived.usia, true, aturanAktif)) {
      eligibleSharedK2WargaSet.add(rp.warga_id);
    }
  }

  let sudahSkriningKjTahunIni = 0;
  if (eligibleSharedK2WargaSet.size > 0) {
    const year = operationalDate.getUTCFullYear();
    const startOfYear = new Date(Date.UTC(year, 0, 1));
    const endOfYear = new Date(Date.UTC(year, 11, 31));
    const existingKjRows = await prisma.hasil_skrining.findMany({
      where: {
        warga_id: { in: Array.from(eligibleSharedK2WargaSet) },
        kategori_form_skrining: "Form Kesehatan Jiwa",
        tanggal_kunjungan: {
          gte: startOfYear,
          lte: endOfYear,
        },
      },
      select: { warga_id: true },
    });
    const completedSet = new Set<number>(existingKjRows.map((r) => r.warga_id));
    sudahSkriningKjTahunIni = completedSet.size;
  }

  const totalEligibleHadir = eligibleSharedK2WargaSet.size;
  const pengingatKesehatanJiwa = {
    totalEligibleHadir,
    sudahSkriningTahunIni: sudahSkriningKjTahunIni,
    belumSkriningTahunIni: Math.max(0, totalEligibleHadir - sudahSkriningKjTahunIni),
  };

  const kluster2Operational = buildClusterOperationalSummary(
    "KLUSTER_2",
    todayQueues,
    hasilSkriningK2,
  );
  const kluster3Operational = buildClusterOperationalSummary(
    "KLUSTER_3",
    todayQueues,
    hasilSkriningK3,
  );
  const kluster2Insights = buildKlusterDuaInsights(hasilSkriningK2, pengingatKesehatanJiwa);
  const kluster3Insights = buildKlusterTigaInsights(todayK3Queues, hasilSkriningK3, aturanAktif);

  return {
    ...snapshot,
    latestCall: callSignal,
    recentCalls,
    statCards,
    trendAntrean,
    kluster2StatCards,
    kluster3StatCards,
    kluster2Operational,
    kluster3Operational,
    kluster2Insights,
    kluster3Insights,
    publicDisplayAudioStatus,
  };
}

/**
 * Mengambil antrean aktif (status DIPANGGIL atau SEDANG_DIPERIKSA) hari ini
 * untuk meja kluster tertentu. Digunakan sebagai fallback cerdas pada
 * validasiReferensiAntreanUntukForm agar URL /form-skrining tanpa ?antrean
 * tetap dapat diarahkan ke antrean yang sedang berjalan.
 *
 * Mengembalikan { id } antrean aktif, atau null jika tidak ada.
 */
export async function getActiveDeskQueue(
  meja: "KLUSTER_2" | "KLUSTER_3",
): Promise<{ id: string } | null> {
  const operationalDate = getOperationalDate();
  const kategori =
    meja === "KLUSTER_2"
      ? kategori_pelayanan_skrining.KLUSTER_2
      : kategori_pelayanan_skrining.KLUSTER_3;

  const activeQueue = await prisma.antrean.findFirst({
    where: {
      kategori,
      tanggal_operasional: operationalDate,
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    select: { id: true, dipanggil_pada: true },
    orderBy: { dipanggil_pada: "desc" },
  });

  return activeQueue ? { id: activeQueue.id } : null;
}

function createDefaultSasaranK2(): Record<string, number> {
  const defaults: Record<string, number> = {};
  for (const s of ALL_SASARAN_K2) {
    defaults[s] = 0;
  }
  return defaults;
}

function createDefaultSasaranK3(): Record<string, number> {
  const defaults: Record<string, number> = {};
  for (const s of ALL_SASARAN_K3) {
    defaults[s] = 0;
  }
  return defaults;
}

function getJakartaHour(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    hourCycle: "h23",
    timeZone: JAKARTA_TIME_ZONE,
  }).format(date);
  const hour = parseInt(parts, 10);
  if (Number.isNaN(hour)) return (date.getUTCHours() + 7) % 24;
  return hour === 24 ? 0 : hour;
}

function getJakartaMonthIndex(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: JAKARTA_TIME_ZONE,
    month: "numeric",
  }).format(date);
  return Math.max(0, Math.min(11, parseInt(parts, 10) - 1));
}

const BULAN_NAMES = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"] as const;

/**
 * §6 Grafik Tren Antrean
 *
 * Mengagregasikan tren volume antrean berdasarkan Sasaran Individu untuk Kategori K2 dan K3.
 * Menghasilkan data per jam hari ini (operasional real-time), 7 hari terakhir (harian),
 * dan tahun berjalan (12 bulan).
 */
export async function getQueueTrendDataInTransaction(
  tx: QueueDbClient,
  operationalDate: Date
): Promise<QueueTrendData> {
  const startOfYear = new Date(Date.UTC(operationalDate.getUTCFullYear(), 0, 1));
  const sevenDaysAgo = new Date(operationalDate.getTime() - 6 * 86400000);

  const records = await tx.riwayat_pendaftaran.findMany({
    where: {
      tanggal_pendaftaran: {
        gte: startOfYear,
        lte: operationalDate,
      },
    },
    select: {
      tanggal_pendaftaran: true,
      waktu_daftar: true,
      nomor_antrean: true,
      sasaran_saat_daftar: true,
    },
    orderBy: { waktu_daftar: "asc" },
  });

  // 1. HOURLY TODAY (Jam 07:00 - 17:00 default)
  const defaultHours = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
  const todayRecords = records.filter((r) => sameOperationalDate(r.tanggal_pendaftaran, operationalDate));
  const activeHours = new Set(defaultHours);
  for (const r of todayRecords) {
    activeHours.add(getJakartaHour(new Date(r.waktu_daftar)));
  }
  const sortedHours = Array.from(activeHours).sort((a, b) => a - b);
  const hourlyMap = new Map<number, QueueTrendPoint>();
  for (const h of sortedHours) {
    const label = `${String(h).padStart(2, "0")}:00`;
    hourlyMap.set(h, {
      label,
      total: 0,
      k2Total: 0,
      k3Total: 0,
      sasaranK2: createDefaultSasaranK2(),
      sasaranK3: createDefaultSasaranK3(),
    });
  }

  for (const r of todayRecords) {
    const hour = getJakartaHour(new Date(r.waktu_daftar));
    const point = hourlyMap.get(hour);
    if (!point) continue;

    const isK2 = r.nomor_antrean.startsWith("A-");
    point.total++;
    if (isK2) {
      point.k2Total++;
      point.sasaranK2[r.sasaran_saat_daftar] = (point.sasaranK2[r.sasaran_saat_daftar] ?? 0) + 1;
    } else {
      point.k3Total++;
      point.sasaranK3[r.sasaran_saat_daftar] = (point.sasaranK3[r.sasaran_saat_daftar] ?? 0) + 1;
    }
  }

  const hourlyToday = Array.from(hourlyMap.values());

  // 2. DAILY LAST 7 DAYS
  const dailyMap = new Map<string, QueueTrendPoint>();
  const dayFormatter = new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    timeZone: JAKARTA_TIME_ZONE,
  });

  for (let i = 6; i >= 0; i--) {
    const d = new Date(operationalDate.getTime() - i * 86400000);
    const dateKey = d.toISOString().slice(0, 10);
    const label = dayFormatter.format(d);
    dailyMap.set(dateKey, {
      label,
      total: 0,
      k2Total: 0,
      k3Total: 0,
      sasaranK2: createDefaultSasaranK2(),
      sasaranK3: createDefaultSasaranK3(),
    });
  }

  for (const r of records) {
    if (r.tanggal_pendaftaran < sevenDaysAgo || r.tanggal_pendaftaran > operationalDate) continue;
    const dateKey = r.tanggal_pendaftaran.toISOString().slice(0, 10);
    const point = dailyMap.get(dateKey);
    if (!point) continue;

    const isK2 = r.nomor_antrean.startsWith("A-");
    point.total++;
    if (isK2) {
      point.k2Total++;
      point.sasaranK2[r.sasaran_saat_daftar] = (point.sasaranK2[r.sasaran_saat_daftar] ?? 0) + 1;
    } else {
      point.k3Total++;
      point.sasaranK3[r.sasaran_saat_daftar] = (point.sasaranK3[r.sasaran_saat_daftar] ?? 0) + 1;
    }
  }

  const dailyLast7Days = Array.from(dailyMap.values());

  // 3. MONTHLY THIS YEAR (12 Bulan)
  const monthlyThisYear: QueueTrendPoint[] = BULAN_NAMES.map((label) => ({
    label,
    total: 0,
    k2Total: 0,
    k3Total: 0,
    sasaranK2: createDefaultSasaranK2(),
    sasaranK3: createDefaultSasaranK3(),
  }));

  for (const r of records) {
    const monthIdx = getJakartaMonthIndex(new Date(r.waktu_daftar));
    const point = monthlyThisYear[monthIdx];
    if (!point) continue;

    const isK2 = r.nomor_antrean.startsWith("A-");
    point.total++;
    if (isK2) {
      point.k2Total++;
      point.sasaranK2[r.sasaran_saat_daftar] = (point.sasaranK2[r.sasaran_saat_daftar] ?? 0) + 1;
    } else {
      point.k3Total++;
      point.sasaranK3[r.sasaran_saat_daftar] = (point.sasaranK3[r.sasaran_saat_daftar] ?? 0) + 1;
    }
  }

  return {
    hourlyToday,
    dailyLast7Days,
    monthlyThisYear,
  };
}

export async function getQueueTrendData(): Promise<QueueTrendData> {
  return getQueueTrendDataInTransaction(prisma, getOperationalDate());
}

/**
 * §24.6 poin 9 & 10 — Persistence Interruption Recovery
 *
 * Mengambil status antrean terakhir yang telah berhasil dipersist.
 * Fungsi ini tidak melakukan perubahan status (idempoten), dan digunakan oleh
 * client untuk merekonsiliasi state internal mereka (misalnya setelah koneksi terputus).
 * Data yang belum dipersist oleh client tidak diakui; state resmi mengikuti hasil
 * dari fungsi ini.
 *
 * @param queueId ID Antrean
 * @returns { status: QueueStatus, version: string } state terakhir
 */
export async function getStatusAntreanTerkini(queueId: string): Promise<{ status: QueueStatus; version: string }> {
  const queue = await prisma.antrean.findUnique({
    where: { id: queueId },
    select: { status: true, versi_sinkronisasi: true },
  });

  if (!queue) {
    throw new Error("Antrean tidak ditemukan.");
  }

  return {
    status: queue.status as QueueStatus,
    version: queue.versi_sinkronisasi.toString(),
  };
}

/**
 * Menghasilkan pratinjau (preview) struk antrean saat pop-up baru terbuka
 * TANPA mengambil nomor dari mesin antrean (tidak mengubah/meng-increment counter_nomor_antrean)
 * dan tanpa membuat record antrean di database.
 */
export async function previewQueueReceipt(input: {
  wargaId: number;
  preventDuplicate?: boolean;
}): Promise<QueueReceiptAllocation> {
  // Baca aturan status usia di luar transaksi Serializable agar fallback aman
  // tidak pernah memicu transaksi aborted (25P02) apabila tabel aturan belum tersedia.
  const aturanAktif = await getAturanStatusUsiaAktif();

  return runSerializable(async (tx) => {
    const operationalDate = getOperationalDate();

    // Guard: Warga yang sudah memiliki antrean terkonfirmasi hari ini tidak dapat didaftarkan kembali
    if (input.preventDuplicate) {
      const existingRegistration = await tx.riwayat_pendaftaran.findFirst({
        where: {
          warga_id: input.wargaId,
          tanggal_pendaftaran: operationalDate,
        },
        select: { id: true, status_antrean: true },
      });

      if (existingRegistration) {
        throw new Error("Warga telah didaftarkan, silahkan daftar warga yang lain");
      }
    }

    const warga = await getCurrentWargaCategory(tx, input.wargaId, aturanAktif);

    // Intip nomor antrean berikutnya dari mesin tanpa meng-increment counter
    const currentCounter = await tx.counter_nomor_antrean.findUnique({
      where: {
        tanggal_operasional_kategori: {
          tanggal_operasional: operationalDate,
          kategori: warga.category,
        },
      },
      select: { nomor_terakhir: true },
    });

    const nextNumber = (currentCounter?.nomor_terakhir ?? 0) + 1;

    if (nextNumber > 999) {
      throw new Error(
        "Batas maksimum nomor antrean harian (999) telah tercapai untuk kategori pelayanan ini.",
      );
    }

    const now = new Date();
    const dt = formatStrukDateTime(now);

    return {
      allocationId: "",
      category: warga.category,
      confirmed: false,
      queueNumber: nextNumber,
      receiptNumber: formatQueueNumber(warga.category, nextNumber),
      residentName: warga.nama,
      tempatPosyandu: "Posyandu Prima Sida Mukti",
      hari: dt.hari,
      tanggal: dt.tanggal,
      waktu: dt.waktu,
      statusUsia: warga.statusUsia,
      statusMedis: warga.statusMedis,
      sasaranIndividu: warga.sasaranIndividu,
    };
  });
}

/** Allocates a receipt number without creating a permanent queue record. */
export async function allocateQueueReceipt(input: {
  idempotencyKey: string;
  wargaId: number;
  preventDuplicate?: boolean;
}): Promise<QueueReceiptAllocation> {
  if (!input.idempotencyKey || input.idempotencyKey.length > 100) {
    throw new Error("Kunci idempotensi pendaftaran tidak valid.");
  }

  return runSerializable(async (tx) => {
    const existing = await tx.alokasi_nomor_antrean.findUnique({
      where: { idempotency_key: input.idempotencyKey },
      select: { id: true, kategori: true, nomor_antrean: true, riwayat_pendaftaran_id: true, warga_id: true, dibuat_pada: true },
    });
    if (existing) {
      if (existing.warga_id !== input.wargaId) {
        throw new Error("Kunci idempotensi sudah digunakan untuk warga lain.");
      }
      const category = mapCategory(existing.kategori);
      const warga = await getCurrentWargaCategory(tx, existing.warga_id);
      const dt = formatStrukDateTime(existing.dibuat_pada ?? new Date());
      return {
        allocationId: existing.id,
        category,
        confirmed: existing.riwayat_pendaftaran_id !== null,
        queueNumber: existing.nomor_antrean,
        receiptNumber: formatQueueNumber(category, existing.nomor_antrean),
        residentName: warga.nama,
        tempatPosyandu: "Posyandu Prima Sida Mukti",
        hari: dt.hari,
        tanggal: dt.tanggal,
        waktu: dt.waktu,
        statusUsia: warga.statusUsia,
        statusMedis: warga.statusMedis,
        sasaranIndividu: warga.sasaranIndividu,
      };
    }

    const operationalDate = getOperationalDate();

    // Guard: Warga yang sudah memiliki antrean terkonfirmasi hari ini tidak dapat didaftarkan kembali
    if (input.preventDuplicate) {
      const existingRegistration = await tx.riwayat_pendaftaran.findFirst({
        where: {
          warga_id: input.wargaId,
          tanggal_pendaftaran: operationalDate,
        },
        select: { id: true, status_antrean: true },
      });

      if (existingRegistration) {
        throw new Error("Warga telah didaftarkan, silahkan daftar warga yang lain");
      }
    }

    const warga = await getCurrentWargaCategory(tx, input.wargaId);
    const counter = await tx.counter_nomor_antrean.upsert({
      where: {
        tanggal_operasional_kategori: {
          tanggal_operasional: operationalDate,
          kategori: warga.category,
        },
      },
      create: { tanggal_operasional: operationalDate, kategori: warga.category, nomor_terakhir: 1 },
      update: { nomor_terakhir: { increment: 1 } },
      select: { nomor_terakhir: true },
    });

    // _Global/02.md §10.3: Batas maksimum angka urut nomor_antrean adalah 999 per Kategori dan tanggal operasional
    if (counter.nomor_terakhir > 999) {
      throw new Error(
        "Batas maksimum nomor antrean harian (999) telah tercapai untuk kategori pelayanan ini.",
      );
    }

    const allocation = await tx.alokasi_nomor_antrean.create({
      data: {
        warga_id: input.wargaId,
        kategori: warga.category,
        tanggal_operasional: operationalDate,
        nomor_antrean: counter.nomor_terakhir,
        idempotency_key: input.idempotencyKey,
      },
      select: { id: true, dibuat_pada: true },
    });

    await advanceSynchronizationVersion(tx, operationalDate, {
      category: warga.category,
      type: jenis_event_antrean.DIBUAT,
    });

    const now = new Date();
    const dt = formatStrukDateTime(now);

    return {
      allocationId: allocation.id,
      category: warga.category,
      confirmed: false,
      queueNumber: counter.nomor_terakhir,
      receiptNumber: formatQueueNumber(warga.category, counter.nomor_terakhir),
      residentName: warga.nama,
      tempatPosyandu: "Posyandu Prima Sida Mukti",
      hari: dt.hari,
      tanggal: dt.tanggal,
      waktu: dt.waktu,
      statusUsia: warga.statusUsia,
      statusMedis: warga.statusMedis,
      sasaranIndividu: warga.sasaranIndividu,
    };
  });
}

/** Confirms a receipt via either Print or Continue Without Printing. */
export async function confirmQueueReceipt(
  allocationId: string,
  petugas?: PetugasPendaftaranRef,
): Promise<ConfirmedQueueRegistration> {
  return runSerializable(async (tx) => {
    const allocation = await tx.alokasi_nomor_antrean.findUnique({
      where: { id: allocationId },
      select: {
        id: true,
        kategori: true,
        nomor_antrean: true,
        tanggal_operasional: true,
        riwayat_pendaftaran_id: true,
        warga_id: true,
      },
    });
    if (!allocation) {
      throw new Error("Alokasi nomor antrean tidak ditemukan.");
    }

    const category = mapCategory(allocation.kategori);
    if (allocation.riwayat_pendaftaran_id !== null) {
      const queue = await tx.antrean.findUnique({
        where: { riwayat_pendaftaran_id: allocation.riwayat_pendaftaran_id },
        select: { id: true, versi_sinkronisasi: true },
      });
      if (!queue) {
        throw new Error("Konfirmasi antrean sebelumnya tidak konsisten.");
      }
      return {
        allocationId: allocation.id,
        category,
        confirmed: true,
        queueId: queue.id,
        queueNumber: allocation.nomor_antrean,
        receiptNumber: formatQueueNumber(category, allocation.nomor_antrean),
        registrationId: allocation.riwayat_pendaftaran_id,
        version: queue.versi_sinkronisasi.toString(),
      };
    }

    const operationalDate = getOperationalDate();
    if (!sameOperationalDate(allocation.tanggal_operasional, operationalDate)) {
      throw new Error("Alokasi antrean sudah melewati tanggal operasionalnya. Daftarkan warga kembali.");
    }

    // Cegah pendaftaran ganda warga yang sama pada hari operasional yang sama
    const existingSameDay = await tx.riwayat_pendaftaran.findFirst({
      where: {
        warga_id: allocation.warga_id,
        tanggal_pendaftaran: operationalDate,
      },
      select: { id: true },
    });
    if (existingSameDay) {
      throw new Error("Warga telah didaftarkan, silahkan daftar warga yang lain");
    }

    const warga = await getCurrentWargaCategory(tx, allocation.warga_id);
    if (warga.category !== category) {
      throw new Error("Kategori pelayanan warga berubah. Daftarkan warga kembali.");
    }

    const registration = await tx.riwayat_pendaftaran.create({
      data: {
        warga_id: allocation.warga_id,
        rt_rw_saat_daftar: warga.rtRw,
        nomor_antrean: formatQueueNumber(category, allocation.nomor_antrean),
        sasaran_saat_daftar: warga.sasaranIndividu,
        status_antrean: status_antrean.MENUNGGU,
        tanggal_pendaftaran: operationalDate,
        petugas_kader_id: petugas?.kaderId ?? null,
        petugas_nama_snapshot: petugas?.namaSnapshot?.trim().slice(0, 100) || null,
      },
      select: { id: true },
    });
    const queue = await tx.antrean.create({
      data: {
        riwayat_pendaftaran_id: registration.id,
        kategori: category,
        nomor_antrean: allocation.nomor_antrean,
        tanggal_operasional: operationalDate,
        status: status_antrean.MENUNGGU,
      },
      select: { id: true },
    });
    const version = await advanceSynchronizationVersion(tx, operationalDate, {
      category,
      queueId: queue.id,
      type: jenis_event_antrean.DIBUAT,
    });
    await tx.antrean.update({
      where: { id: queue.id },
      data: { versi_sinkronisasi: version },
    });
    await tx.alokasi_nomor_antrean.update({
      where: { id: allocation.id },
      data: { dikonfirmasi_pada: new Date(), riwayat_pendaftaran_id: registration.id },
    });

    return {
      allocationId: allocation.id,
      category,
      confirmed: true,
      queueId: queue.id,
      queueNumber: allocation.nomor_antrean,
      receiptNumber: formatQueueNumber(category, allocation.nomor_antrean),
      registrationId: registration.id,
      version: version.toString(),
    };
  });
}

/**
 * Mengambil nomor antrean dari mesin (meng-increment counter_nomor_antrean)
 * dan mendaftarkan antrean secara atomik SAAT tombol 'Cetak Struk' atau
 * 'Lanjutkan Tanpa Cetak Struk' diklik.
 */
export async function registerAndConfirmQueueReceipt(input: {
  wargaId: number;
  idempotencyKey?: string;
  petugas?: PetugasPendaftaranRef;
}): Promise<ConfirmedQueueRegistration> {
  try {
    return await runSerializable(async (tx) => {
    const operationalDate = getOperationalDate();

    // 1. Guard idempotensi jika idempotencyKey telah diproses
    if (input.idempotencyKey) {
      const existingAllocation = await tx.alokasi_nomor_antrean.findUnique({
        where: { idempotency_key: input.idempotencyKey },
        select: {
          id: true,
          kategori: true,
          nomor_antrean: true,
          riwayat_pendaftaran_id: true,
          warga_id: true,
        },
      });

      if (existingAllocation) {
        if (existingAllocation.warga_id !== input.wargaId) {
          throw new Error("Kunci idempotensi sudah digunakan untuk warga lain.");
        }
        if (existingAllocation.riwayat_pendaftaran_id !== null) {
          const queue = await tx.antrean.findUnique({
            where: { riwayat_pendaftaran_id: existingAllocation.riwayat_pendaftaran_id },
            select: { id: true, versi_sinkronisasi: true },
          });
          const category = mapCategory(existingAllocation.kategori);
          const warga = await getCurrentWargaCategory(tx, input.wargaId);
          const dt = formatStrukDateTime(new Date());
          return {
            allocationId: existingAllocation.id,
            category,
            confirmed: true,
            queueId: queue?.id ?? "",
            queueNumber: existingAllocation.nomor_antrean,
            receiptNumber: formatQueueNumber(category, existingAllocation.nomor_antrean),
            registrationId: existingAllocation.riwayat_pendaftaran_id,
            version: queue?.versi_sinkronisasi.toString() ?? "0",
            residentName: warga.nama,
            tempatPosyandu: "Posyandu Prima Sida Mukti",
            hari: dt.hari,
            tanggal: dt.tanggal,
            waktu: dt.waktu,
            statusUsia: warga.statusUsia,
            statusMedis: warga.statusMedis,
            sasaranIndividu: warga.sasaranIndividu,
          };
        }
      }
    }

    // 2. Guard antrean aktif ganda hari ini
    const existingRegistration = await tx.riwayat_pendaftaran.findFirst({
      where: {
        warga_id: input.wargaId,
        tanggal_pendaftaran: operationalDate,
      },
      select: { id: true, status_antrean: true },
    });

    if (existingRegistration) {
      throw new Error("Warga telah didaftarkan, silahkan daftar warga yang lain");
    }

    // 3. Ambil data profil dan kategori warga
    const warga = await getCurrentWargaCategory(tx, input.wargaId);

    // 4. ATOMIK: Ambil nomor baru dari mesin antrean tepat saat tombol diklik (§10.3)
    const counter = await tx.counter_nomor_antrean.upsert({
      where: {
        tanggal_operasional_kategori: {
          tanggal_operasional: operationalDate,
          kategori: warga.category,
        },
      },
      create: { tanggal_operasional: operationalDate, kategori: warga.category, nomor_terakhir: 1 },
      update: { nomor_terakhir: { increment: 1 } },
      select: { nomor_terakhir: true },
    });

    if (counter.nomor_terakhir > 999) {
      throw new Error(
        "Batas maksimum nomor antrean harian (999) telah tercapai untuk kategori pelayanan ini.",
      );
    }

    const receiptNumber = formatQueueNumber(warga.category, counter.nomor_terakhir);

    // 5. Buat riwayat pendaftaran
    const registration = await tx.riwayat_pendaftaran.create({
      data: {
        warga_id: input.wargaId,
        rt_rw_saat_daftar: warga.rtRw,
        nomor_antrean: receiptNumber,
        sasaran_saat_daftar: warga.sasaranIndividu,
        status_antrean: status_antrean.MENUNGGU,
        tanggal_pendaftaran: operationalDate,
        petugas_kader_id: input.petugas?.kaderId ?? null,
        petugas_nama_snapshot: input.petugas?.namaSnapshot?.trim().slice(0, 100) || null,
      },
      select: { id: true },
    });

    // 6. Buat antrean di meja kluster
    const queue = await tx.antrean.create({
      data: {
        riwayat_pendaftaran_id: registration.id,
        kategori: warga.category,
        nomor_antrean: counter.nomor_terakhir,
        tanggal_operasional: operationalDate,
        status: status_antrean.MENUNGGU,
      },
      select: { id: true },
    });

    // 7. Tingkatkan versi sinkronisasi
    const version = await advanceSynchronizationVersion(tx, operationalDate, {
      category: warga.category,
      queueId: queue.id,
      type: jenis_event_antrean.DIBUAT,
    });

    await tx.antrean.update({
      where: { id: queue.id },
      data: { versi_sinkronisasi: version },
    });

    // 8. Catat alokasi nomor antrean yang telah dikonfirmasi
    const key =
      input.idempotencyKey ||
      `confirm-${input.wargaId}-${counter.nomor_terakhir}-${Date.now()}`;
    const allocation = await tx.alokasi_nomor_antrean.create({
      data: {
        warga_id: input.wargaId,
        kategori: warga.category,
        tanggal_operasional: operationalDate,
        nomor_antrean: counter.nomor_terakhir,
        idempotency_key: key,
        dikonfirmasi_pada: new Date(),
        riwayat_pendaftaran_id: registration.id,
      },
      select: { id: true },
    });

    const now = new Date();
    const dt = formatStrukDateTime(now);

    return {
      allocationId: allocation.id,
      category: warga.category,
      confirmed: true,
      queueId: queue.id,
      queueNumber: counter.nomor_terakhir,
      receiptNumber,
      registrationId: registration.id,
      version: version.toString(),
      residentName: warga.nama,
      tempatPosyandu: "Posyandu Prima Sida Mukti",
      hari: dt.hari,
      tanggal: dt.tanggal,
      waktu: dt.waktu,
      statusUsia: warga.statusUsia,
      statusMedis: warga.statusMedis,
      sasaranIndividu: warga.sasaranIndividu,
    };
    });
  } catch (error) {
    if (
      input.idempotencyKey &&
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existingAllocation = await prisma.alokasi_nomor_antrean.findUnique({
        where: { idempotency_key: input.idempotencyKey },
        select: {
          id: true,
          kategori: true,
          nomor_antrean: true,
          riwayat_pendaftaran_id: true,
          warga_id: true,
        },
      });
      if (existingAllocation) {
        if (existingAllocation.warga_id !== input.wargaId) {
          throw new Error("Kunci idempotensi sudah digunakan untuk warga lain.");
        }
        if (existingAllocation.riwayat_pendaftaran_id !== null) {
          const queue = await prisma.antrean.findUnique({
            where: { riwayat_pendaftaran_id: existingAllocation.riwayat_pendaftaran_id },
            select: { id: true, versi_sinkronisasi: true },
          });
          const category = mapCategory(existingAllocation.kategori);
          const warga = await getCurrentWargaCategory(prisma, input.wargaId);
          const dt = formatStrukDateTime(new Date());
          return {
            allocationId: existingAllocation.id,
            category,
            confirmed: true,
            queueId: queue?.id ?? "",
            queueNumber: existingAllocation.nomor_antrean,
            receiptNumber: formatQueueNumber(category, existingAllocation.nomor_antrean),
            registrationId: existingAllocation.riwayat_pendaftaran_id,
            version: queue?.versi_sinkronisasi.toString() ?? "0",
            residentName: warga.nama,
            tempatPosyandu: "Posyandu Prima Sida Mukti",
            hari: dt.hari,
            tanggal: dt.tanggal,
            waktu: dt.waktu,
            statusUsia: warga.statusUsia,
            statusMedis: warga.statusMedis,
            sasaranIndividu: warga.sasaranIndividu,
          };
        }
      }
    }
    throw error;
  }
}

async function getCurrentQueue(
  tx: QueueDbClient,
  queueId: string,
  expectedDesk?: DeskCategory,
): Promise<{
  id: string;
  kategori: kategori_pelayanan_skrining;
  riwayat_pendaftaran_id: number | null;
  status: status_antrean;
  tanggal_operasional: Date;
  versi_sinkronisasi: bigint;
}> {
  const queue = await tx.antrean.findUnique({
    where: { id: queueId },
    select: {
      id: true,
      kategori: true,
      riwayat_pendaftaran_id: true,
      status: true,
      tanggal_operasional: true,
      versi_sinkronisasi: true,
    },
  });
  if (!queue) throw new Error("Antrean tidak ditemukan.");
  if (!sameOperationalDate(queue.tanggal_operasional, getOperationalDate())) {
    throw new Error("Antrean hanya dapat diproses pada tanggal operasionalnya.");
  }
  if (expectedDesk && queue.kategori !== expectedDesk) {
    throw new Error("Meja pelayanan tidak berwenang memproses antrean ini.");
  }
  if (queue.riwayat_pendaftaran_id === null) {
    throw new Error("Antrean tidak memiliki riwayat pendaftaran yang valid.");
  }
  return queue;
}

async function setQueueState(input: {
  desk?: DeskCategory;
  event: jenis_event_antrean;
  expected: status_antrean | status_antrean[];
  next: status_antrean;
  queueId: string;
}): Promise<{ version: string }> {
  return runSerializable(async (tx) => {
    const queue = await getCurrentQueue(tx, input.queueId, input.desk);
    if (input.next === status_antrean.SEDANG_DIPERIKSA && queue.status === status_antrean.SEDANG_DIPERIKSA) {
      return { version: queue.versi_sinkronisasi.toString() };
    }
    const allowedPrevious = Array.isArray(input.expected) ? input.expected : [input.expected];
    if (!allowedPrevious.includes(queue.status)) {
      throw new Error("Transition status antrean tidak diizinkan.");
    }

    if (input.next === status_antrean.DIPANGGIL) {
      const active = await tx.antrean.findFirst({
        where: {
          id: { not: queue.id },
          kategori: queue.kategori,
          tanggal_operasional: queue.tanggal_operasional,
          status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
        },
        select: { id: true },
      });
      if (active) {
        throw new Error("Masih ada antrean aktif pada kategori pelayanan ini.");
      }
    }

    const now = new Date();
    const version = await advanceSynchronizationVersion(tx, queue.tanggal_operasional, {
      category: queue.kategori,
      queueId: queue.id,
      type: input.event,
    });
    const update = await tx.antrean.updateMany({
      where: { id: queue.id, status: { in: allowedPrevious } },
      data: {
        status: input.next,
        versi_sinkronisasi: version,
        ...(input.next === status_antrean.DIPANGGIL ? { dipanggil_pada: now } : {}),
      },
    });
    if (update.count !== 1) {
      throw new Error("Status antrean telah berubah. Sinkronkan ulang dashboard.");
    }

    const registrationUpdate = {
      status_antrean: input.next,
      ...(input.next === status_antrean.DIPANGGIL ? { waktu_dipanggil: now } : {}),
      ...(input.next === status_antrean.SEDANG_DIPERIKSA ? { waktu_diperiksa: now } : {}),
      ...(input.next === status_antrean.SELESAI ? { waktu_selesai: now } : {}),
      ...(input.next === status_antrean.DILEWATI ? { waktu_dilewati: now } : {}),
      ...(input.event === jenis_event_antrean.DIPANGGIL_ULANG ||
        (allowedPrevious.includes(status_antrean.DILEWATI) && input.next === status_antrean.MENUNGGU)
        ? { waktu_panggil_ulang: now, waktu_dilewati: null }
        : {}),
    };
    await tx.riwayat_pendaftaran.update({
      where: { id: queue.riwayat_pendaftaran_id! },
      data: registrationUpdate,
    });

    return { version: version.toString() };
  });
}


interface AudioQueueEntry {
  category: DeskCategory;
  run: () => Promise<{ version: string }>;
  resolve: (value: { version: string }) => void;
  reject: (reason?: unknown) => void;
}

interface AudioQueueCoordinatorState {
  activeAudioDesk: DeskCategory | null;
  activeAudioFinishTimestamp: number;
  isAudioQueueProcessing: boolean;
  audioPlaybackDurationMs: number;
  audioQueue: AudioQueueEntry[];
}

const globalForAudioQueue = globalThis as unknown as {
  __audioQueueCoordinatorState?: AudioQueueCoordinatorState;
};

if (!globalForAudioQueue.__audioQueueCoordinatorState) {
  globalForAudioQueue.__audioQueueCoordinatorState = {
    activeAudioDesk: null,
    activeAudioFinishTimestamp: 0,
    isAudioQueueProcessing: false,
    audioPlaybackDurationMs: 5000,
    audioQueue: [],
  };
}

const audioCoordinator = globalForAudioQueue.__audioQueueCoordinatorState;

export const AUDIO_PLAYBACK_DURATION_MS = 5000;

export function setAudioPlaybackDurationMsForTesting(ms: number): void {
  audioCoordinator.audioPlaybackDurationMs = ms;
}

export function resetAudioCallQueueForTesting(): void {
  audioCoordinator.activeAudioDesk = null;
  audioCoordinator.activeAudioFinishTimestamp = 0;
  audioCoordinator.audioQueue.length = 0;
  audioCoordinator.isAudioQueueProcessing = false;
  audioCoordinator.audioPlaybackDurationMs = 5000;
}

export function getAudioQueueStatus(): {
  activeDesk: DeskCategory | null;
  isBusy: boolean;
  remainingMs: number;
  queueLength: number;
} {
  const now = Date.now();
  const isBusy = audioCoordinator.activeAudioFinishTimestamp > now;
  return {
    activeDesk: isBusy ? audioCoordinator.activeAudioDesk : null,
    isBusy,
    remainingMs: isBusy ? audioCoordinator.activeAudioFinishTimestamp - now : 0,
    queueLength: audioCoordinator.audioQueue.length,
  };
}

async function processAudioQueue(): Promise<void> {
  if (audioCoordinator.isAudioQueueProcessing) return;
  audioCoordinator.isAudioQueueProcessing = true;

  try {
    while (audioCoordinator.audioQueue.length > 0) {
      const item = audioCoordinator.audioQueue[0];
      if (!item) break;
      const now = Date.now();

      // Prioritas FIFO & Isolasi Antar-Meja:
      // Jika meja lain sedang memutar audio panggilan, meja yang memanggil belakangan
      // ditahan (loading) hingga pemutaran audio meja pertama selesai seutuhnya.
      let waitMs = 0;
      if (
        audioCoordinator.activeAudioDesk !== null &&
        audioCoordinator.activeAudioDesk !== item.category &&
        audioCoordinator.activeAudioFinishTimestamp > now
      ) {
        waitMs = Math.max(waitMs, audioCoordinator.activeAudioFinishTimestamp - now);
      }

      // Jika in-memory tidak sedang menunggu meja lain, cek koordinasi database lintas-proses
      if (waitMs === 0) {
        try {
          const operationalDate = getOperationalDate();
          const otherCategory =
            item.category === "KLUSTER_2"
              ? kategori_pelayanan_skrining.KLUSTER_3
              : kategori_pelayanan_skrining.KLUSTER_2;

          const latestOtherCall = await prisma.event_sinkronisasi_antrean.findFirst({
            where: {
              antrean: { is: { tanggal_operasional: operationalDate } },
              kategori: otherCategory,
              jenis: { in: [jenis_event_antrean.DIPANGGIL, jenis_event_antrean.DIPANGGIL_ULANG] },
            },
            orderBy: { versi: "desc" },
            select: { terjadi_pada: true },
          });

          if (latestOtherCall?.terjadi_pada) {
            const elapsed = Date.now() - latestOtherCall.terjadi_pada.getTime();
            if (elapsed < audioCoordinator.audioPlaybackDurationMs) {
              waitMs = audioCoordinator.audioPlaybackDurationMs - elapsed;
            }
          }
        } catch {
          // Fallback aman jika query DB event gagal
        }
      }

      if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }

      audioCoordinator.audioQueue.shift();

      // Tandai meja ini aktif sebelum/saat eksekusi agar pemanggilan lain yang masuk seketika
      // langsung terkoordinasi secara thread-safe
      audioCoordinator.activeAudioDesk = item.category;
      audioCoordinator.activeAudioFinishTimestamp = Date.now() + audioCoordinator.audioPlaybackDurationMs;

      try {
        const result = await item.run();
        // Perbarui timestamp selesai pemutaran audio dihitung dari selesainya eksekusi
        audioCoordinator.activeAudioDesk = item.category;
        audioCoordinator.activeAudioFinishTimestamp = Date.now() + audioCoordinator.audioPlaybackDurationMs;
        item.resolve(result);
      } catch (error) {
        audioCoordinator.activeAudioDesk = null;
        audioCoordinator.activeAudioFinishTimestamp = 0;
        item.reject(error);
      }
    }
  } finally {
    audioCoordinator.isAudioQueueProcessing = false;
    if (audioCoordinator.audioQueue.length > 0) {
      void processAudioQueue();
    }
  }
}

export function enqueueAudioCall(
  category: DeskCategory,
  operation: () => Promise<{ version: string }>,
): Promise<{ version: string }> {
  return new Promise<{ version: string }>((resolve, reject) => {
    // Sinkron: Jika saat ini tidak ada audio aktif yang sedang berbunyi,
    // langsung tandai meja pemanggil ini sebagai active audio desk
    const now = Date.now();
    if (audioCoordinator.activeAudioFinishTimestamp <= now) {
      audioCoordinator.activeAudioDesk = category;
      audioCoordinator.activeAudioFinishTimestamp = now + audioCoordinator.audioPlaybackDurationMs;
    }

    audioCoordinator.audioQueue.push({
      category,
      run: operation,
      resolve,
      reject,
    });
    void processAudioQueue();
  });
}

export function callOperationalQueue(queueId: string, desk: DeskCategory): Promise<{ version: string }> {
  return enqueueAudioCall(desk, () =>
    setQueueState({
      desk,
      event: jenis_event_antrean.DIPANGGIL,
      expected: status_antrean.MENUNGGU,
      next: status_antrean.DIPANGGIL,
      queueId,
    }),
  );
}

/** Called only by a genuine form-value change, never by form rendering or focus. */
export function startQueueScreening(queueId: string, desk: DeskCategory): Promise<{ version: string }> {
  return setQueueState({
    desk,
    event: jenis_event_antrean.STATUS_BERUBAH,
    expected: status_antrean.DIPANGGIL,
    next: status_antrean.SEDANG_DIPERIKSA,
    queueId,
  });
}

/** The form-persistence layer calls this only after its database transaction succeeds. */
export function completeQueueScreening(queueId: string, desk: DeskCategory): Promise<{ version: string }> {
  return setQueueState({
    desk,
    event: jenis_event_antrean.SELESAI,
    expected: [status_antrean.SEDANG_DIPERIKSA, status_antrean.DIPANGGIL],
    next: status_antrean.SELESAI,
    queueId,
  });
}

export function skipOperationalQueue(queueId: string, desk: DeskCategory): Promise<{ version: string }> {
  return setQueueState({
    desk,
    event: jenis_event_antrean.DILEWATI,
    expected: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA],
    next: status_antrean.DILEWATI,
    queueId,
  });
}

export function reannounceOperationalQueue(queueId: string, desk: DeskCategory): Promise<{ version: string }> {
  return enqueueAudioCall(desk, () =>
    runSerializable(async (tx) => {
      const queue = await getCurrentQueue(tx, queueId, desk);
      if (queue.status !== status_antrean.DIPANGGIL && queue.status !== status_antrean.SEDANG_DIPERIKSA) {
        throw new Error("Panggilan ulang hanya dapat dilakukan untuk antrean yang sedang aktif.");
      }

      const version = await advanceSynchronizationVersion(tx, queue.tanggal_operasional, {
        category: queue.kategori,
        queueId: queue.id,
        type: jenis_event_antrean.DIPANGGIL_ULANG,
      });

      await tx.antrean.update({
        where: { id: queue.id },
        data: { versi_sinkronisasi: version },
      });

      if (queue.riwayat_pendaftaran_id) {
        await tx.riwayat_pendaftaran.update({
          where: { id: queue.riwayat_pendaftaran_id },
          data: { waktu_panggil_ulang: new Date() },
        });
      }

      return { version: version.toString() };
    }),
  );
}

export function recallOperationalQueue(queueId: string): Promise<{ version: string }> {
  return setQueueState({
    event: jenis_event_antrean.STATUS_BERUBAH,
    expected: status_antrean.DILEWATI,
    next: status_antrean.MENUNGGU,
    queueId,
  });
}

/** Compatibility boundary for callers that already use a typed transition. */
export interface UpdateOperationalQueueInput {
  changeType: Exclude<QueueChangeType, "DIBUAT" | "RESET_HARIAN">;
  queueId: string;
  status: QueueStatus;
}

export function updateOperationalQueue(input: UpdateOperationalQueueInput): Promise<{ version: string }> {
  const event = mapChangeType(input.changeType);
  if (input.changeType === "DIPANGGIL" && input.status === "DIPANGGIL") {
    return setQueueState({ event, expected: status_antrean.MENUNGGU, next: status_antrean.DIPANGGIL, queueId: input.queueId });
  }
  if (input.changeType === "DIPANGGIL_ULANG" && input.status === "MENUNGGU") {
    return recallOperationalQueue(input.queueId);
  }
  if (input.changeType === "SELESAI" && input.status === "SELESAI") {
    return setQueueState({ event, expected: [status_antrean.SEDANG_DIPERIKSA, status_antrean.DIPANGGIL], next: status_antrean.SELESAI, queueId: input.queueId });
  }
  if (input.changeType === "DILEWATI" && input.status === "DILEWATI") {
    return setQueueState({ event, expected: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA], next: status_antrean.DILEWATI, queueId: input.queueId });
  }
  if (input.changeType === "STATUS_BERUBAH" && input.status === "SEDANG_DIPERIKSA") {
    return setQueueState({ event, expected: status_antrean.DIPANGGIL, next: status_antrean.SEDANG_DIPERIKSA, queueId: input.queueId });
  }
  throw new Error("Transition status antrean tidak diizinkan.");
}

export interface QueueScreeningContext {
  forms: Array<{ jenisForm: JenisFormSkrining; ownerCategory: "K2" | "K3" }>;
  identity: {
    jenisKelamin: string;
    jabatan: string | null;
    nama: string;
    namaAyah: string | null;
    namaBidan: string | null;
    namaIbu: string | null;
    namaKader: string | null;
    namaPasangan: string | null;
    nik: string;
    noHp: string | null;
    rtRw: string;
    statusPernikahan: string | null;
    tanggalLahir: string;
  };
  /**
   * Data identitas yang diisi 1x secara manual (K2_BayiBalitaApras.md §Identitas).
   *
   * Tersedia hanya untuk sasaran Bayi/Balita/Apras; null untuk sasaran lain.
   * Jika non-null, form wajib menampilkan nilai ini sebagai read-only (terkunci)
   * karena data telah diisi pada kunjungan pertama.
   */
  bbLahir: number | null;
  tbLahir: number | null;
  /**
   * Berat badan dari kunjungan bulan sebelumnya untuk komparasi otomatis
   * Kesimpulan Hasil Penimbangan BB (Section 2, No. 2).
   *
   * null = tidak ada riwayat penimbangan bulan sebelumnya; kader harus
   * mengisi manual (field tetap terbuka, validasi opsional).
   * non-null = nilai dihitung otomatis oleh backend saat input BB diisi.
   *
   * Ref: K2_BayiBalitaApras.md §Section 2, No. 2.
   */
  bbBulanSebelumnya: number | null;
  /**
   * Status kehadiran penimbangan bulan sebelumnya untuk Bayi/Balita/Apras:
   * - "HADIR_RUTIN": Hadir tepat di bulan kalender sebelumnya (diff = 1 bulan) -> BB bulan lalu tersedia
   * - "ABSEN_LEWAT_BULAN": Memiliki riwayat penimbangan lama, tapi absen bulan sebelumnya (diff > 1 bulan) -> Status O
   * - "BELUM_ADA_RIWAYAT": Belum pernah ditimbang sebelumnya (kunjungan pertama / tidak ada riwayat)
   */
  statusPenimbanganSebelumnya: "HADIR_RUTIN" | "ABSEN_LEWAT_BULAN" | "BELUM_ADA_RIWAYAT";
  /**
   * Data Riwayat Keluarga (Penyakit) yang diisi 1x secara manual
   * (K2_AnakRemaja.md §Identitas › Aturan Pengisian Data Satu Kali).
   *
   * Tersedia hanya untuk sasaran Anak/Remaja; null untuk sasaran lain.
   * Jika non-null, form wajib menampilkan nilai ini sebagai read-only (terkunci)
   * karena data telah diisi pada kunjungan pertama.
   */
  riwayatKeluargaPenyakit: string[] | null;
  /**
   * Data Perilaku Berisiko Diri Sendiri yang diisi 1x secara manual
   * (K2_AnakRemaja.md §Identitas › Aturan Pengisian Data Satu Kali).
   *
   * Tersedia hanya untuk sasaran Anak/Remaja; null untuk sasaran lain.
   * Jika non-null, form wajib menampilkan nilai ini sebagai read-only (terkunci)
   * karena data telah diisi pada kunjungan pertama.
   */
  perilakuBerisikoDiriSendiri: string[] | null;
  /**
   * Data Riwayat Diri Sendiri yang diisi 1x secara manual
   * (K3_DewasaLansia.md §Identitas › Aturan Pengisian Data Riwayat dan Perilaku).
   *
   * Tersedia untuk sasaran Dewasa/Lansia; null jika belum pernah diisi atau sasaran lain.
   */
  riwayatDiriSendiri: string[] | null;
  /** Catatan referensi evaluasi Section 4 (Kadar Hb & Anemia) untuk Anak/Remaja */
  riwayatEvaluasiTahunan: boolean;
  catatanEvaluasiSebelumnya: string | null;
  /**
   * Data identitas kehamilan 1x manual (K2_Ibu_Hamil.md §Identitas).
   * Tersedia untuk sasaran Ibu Hamil; null jika belum pernah diisi.
   */
  data1xIbuHamil: {
    jarak_anak_sebelumnya: JarakAnakOption | null;
    hamil_anak_ke: number | null;
    bb_sebelum_hamil: number | null;
    tb_sebelum_hamil: number | null;
  } | null;
  /**
   * Konteks siklus reproduksi/kehamilan aktif (K2_Ibu_Hamil.md §Section 1).
   */
  kehamilanSiklus: {
    id_sesi_kehamilan: string;
    tanggal_kunjungan_pertama: string | null;
    usia_kehamilan_awal: number | null;
    isKunjunganPertama: boolean;
    isKalkulasiFrozen: boolean;
    usiaKehamilanKalkulasi: number | null;
  } | null;
  nomorAntrean: string;
  queueId: string;
  residentName: string;
  sasaranIndividu: string;
  status: QueueStatus;
  usia: number;
  usiaBulan: number;
  wargaId: number;
  riwayatPendaftaranId: number;
  sudahTerisiKjTahunIni?: boolean;
  sudahTerisiSkilasTahunIni?: boolean;
  sudahTerisiAksTahunIni?: boolean;
  isPrimarySaved?: boolean;
  pendingAnnualForms?: string[];
  primaryPayloadAnswers?: Record<string, unknown> | null;
  /**
   * Data persalinan yang diisi 1x manual (K2_Ibu_NifasMenyusui.md §Identitas › Aturan Pengisian Data Persalinan).
   * Tersedia untuk sasaran Ibu Nifas/Menyusui; null jika belum pernah diisi (kunjungan pertama)
   * atau sasaran bukan Ibu Nifas/Menyusui.
   */
  data1xNifasMenyusui: IdentitasData1xPersalinanInput | null;
}

/**
 * Resolves the form menu from the individual target of the confirmed queue.
 * A queue can be opened only after it is Dipanggil or Sedang Diperiksa; form
 * rendering itself never changes the status.
 */
export async function getQueueScreeningContext(
  queueId: string,
  desk: DeskCategory,
): Promise<QueueScreeningContext> {
  const queue = await prisma.antrean.findUnique({
    where: { id: queueId },
    include: {
      riwayat_pendaftaran: {
        include: {
          master_warga: {
            select: {
              id: true,
              jenis_kelamin: true,
              nama: true,
              nama_ayah: true,
              nama_ibu: true,
              nama_pasangan: true,
              nik: true,
              no_hp: true,
              rt_rw: true,
              status_medis: true,
              status_pernikahan: true,
              tanggal_lahir: true,
              tanggal_meninggal: true,
            },
          },
        },
      },
    },
  });
  if (!queue || queue.kategori !== desk || !sameOperationalDate(queue.tanggal_operasional, getOperationalDate())) {
    throw new Error("Referensi antrean tidak valid untuk meja pelayanan ini.");
  }
  if (
    queue.status !== status_antrean.DIPANGGIL &&
    queue.status !== status_antrean.SEDANG_DIPERIKSA &&
    queue.status !== status_antrean.SELESAI
  ) {
    throw new Error("Form skrining hanya dapat dibuka untuk antrean yang telah Dipanggil.");
  }

  const warga = queue.riwayat_pendaftaran?.master_warga;
  if (!warga) {
    throw new Error("Data warga untuk antrean ini tidak tersedia.");
  }
  const rawStatusMedis = warga.status_medis as string | null;
  const normalizedStatusMedis: "Ibu Hamil" | "Ibu Nifas" | "Ibu Menyusui" | null =
    rawStatusMedis === "IBU_HAMIL" || rawStatusMedis === "Ibu Hamil"
      ? "Ibu Hamil"
      : rawStatusMedis === "IBU_NIFAS" || rawStatusMedis === "Ibu Nifas"
        ? "Ibu Nifas"
        : rawStatusMedis === "IBU_MENYUSUI" || rawStatusMedis === "Ibu Menyusui"
          ? "Ibu Menyusui"
          : null;

  const rawJenisKelamin = warga.jenis_kelamin as string;
  const normalizedJenisKelamin =
    rawJenisKelamin === "PEREMPUAN" || rawJenisKelamin === "Perempuan"
      ? "Perempuan"
      : "Laki-laki";

  const aturanAktif = await getAturanStatusUsiaAktif();
  const ambangAktif = getAmbangUsia(aturanAktif);
  const derived = hitungDerivedWarga(
    warga.tanggal_lahir,
    warga.tanggal_meninggal,
    normalizedStatusMedis,
    normalizedJenisKelamin,
    aturanAktif,
  );
  const forms = getFormYangDiizinkanUntukMeja(
    desk,
    {
      usia: derived.usia,
      jenis_kelamin: normalizedJenisKelamin,
      status_usia: hitungStatusUsia(derived.usia_bulan, derived.usia, aturanAktif),
      sasaran_individu: derived.sasaran_individu,
      status_medis: normalizedStatusMedis,
    },
    aturanAktif,
  );

  if (forms.length === 0) {
    throw new Error("Sasaran tidak memenuhi syarat (eligibility) atau otoritas meja untuk skrining ini.");
  }

  const tugasMeja = desk === "KLUSTER_2"
    ? tugas_kader.MEJA_KLUSTER_2
    : tugas_kader.MEJA_KLUSTER_3;

  // ── Data 1x Manual: Berat Badan Lahir & Tinggi Badan Lahir ──────────────────
  // Hanya relevan untuk sasaran Bayi/Balita/Apras (Form Bayi/Balita/Apras).
  // Cari hasil_skrining terdahulu yang mengandung data ini agar dapat
  // ditampilkan sebagai teks biasa (read-only/terkunci) pada kunjungan ke-2+.
  // Query dibatasi pada Form Bayi/Balita/Apras untuk warga_id yang bersangkutan.
  // Data disimpan secara permanen dan tidak pernah dihapus oleh sistem.
  const isBayiBalitaApras = ["Bayi", "Balita", "Apras"].includes(
    derived.sasaran_individu,
  );

  const isAnakRemaja = ["Anak", "Remaja"].includes(derived.sasaran_individu);

  const isIbuHamil =
    forms.some((f) => f.jenis_form === "Form Ibu Hamil") ||
    derived.sasaran_individu === "Ibu Hamil" ||
    warga.status_medis === status_medis.IBU_HAMIL;

  // Flag: apakah sasaran adalah Ibu Nifas atau Ibu Menyusui
  // (K2_Ibu_NifasMenyusui.md §Identitas › Aturan Pengisian Data Persalinan)
  const isIbuNifasMenyusui =
    forms.some((f) => f.jenis_form === "Form Ibu Nifas/Menyusui") ||
    derived.sasaran_individu === "Ibu Nifas" ||
    derived.sasaran_individu === "Ibu Menyusui" ||
    warga.status_medis === status_medis.IBU_NIFAS ||
    warga.status_medis === status_medis.IBU_MENYUSUI;

  const isDewasaLansia =
    ["Dewasa", "Lansia"].includes(derived.sasaran_individu) ||
    forms.some((f) => f.jenis_form === "Form Dewasa/Lansia" || f.jenis_form === "Form AKS");

  const [
    bidan,
    penugasanAktif,
    riwayatDataAwal,
    riwayatBbBulanSebelumnya,
    riwayatEvaluasiAnemiaAnakRemaja,
    siklusKehamilan,
    riwayatKjTahunIni,
    riwayatSkilasTahunIni,
    riwayatAksTahunIni,
    riwayatUtamaKunjungan,
  ] = await Promise.all([
    prisma.bidan.findFirst({ select: { nama_bidan: true } }),
    prisma.riwayat_penugasan.findFirst({
      where: { tugas: tugasMeja },
      orderBy: { created_at: "desc" },
      include: { kader: { select: { jabatan: true, nama_kader: true } } },
    }),
    // Prioritaskan profil_riwayat_skrining_warga, lalu fallback ke hasil_skrining TERBARU (DESC).
    // Membedakan tegas belum pernah diisi (null) vs sudah diisi tapi kosong ([]).
    resolveRiwayatDanDataAwalForWarga({
      wargaId: warga.id,
      isBayiBalitaApras,
      isAnakRemaja,
      isIbuHamil,
      isIbuNifasMenyusui,
      isDewasaLansia,
    }),
    // Query BB bulan sebelumnya: ambil hasil_skrining terbaru sebelum tanggal operasional antrean saat ini
    // untuk mendapatkan tanggal_kunjungan dan berat_badan dari payload_jawaban.
    // Digunakan hanya untuk sasaran Bayi/Balita/Apras; null untuk sasaran lain.
    // Ref: K2_BayiBalitaApras.md §Section 2, No. 2.
    isBayiBalitaApras
      ? prisma.hasil_skrining.findFirst({
        where: {
          warga_id: warga.id,
          kategori_form_skrining: "Form Bayi/Balita/Apras",
          tanggal_kunjungan: { lt: queue.tanggal_operasional },
        },
        orderBy: { tanggal_kunjungan: "desc" },
        select: { tanggal_kunjungan: true, payload_jawaban: true },
      })
      : Promise.resolve(null),
    // Query riwayat evaluasi Section 4 (Kadar Hb & Anemia) untuk seluruh Anak/Remaja (referensi historis).
    // Kita ambil beberapa hasil skrining terbaru untuk mencari record yang memiliki data kadar_hb atau anemia.
    isAnakRemaja
      ? prisma.hasil_skrining.findMany({
        where: {
          warga_id: warga.id,
          kategori_form_skrining: "Form Anak/Remaja",
        },
        orderBy: { tanggal_kunjungan: "desc" },
        select: { tanggal_kunjungan: true, payload_jawaban: true },
        take: 10,
      })
      : Promise.resolve([]),
    // Query siklus reproduksi aktif hanya untuk sasaran Ibu Hamil.
    isIbuHamil
      ? prisma.siklus_reproduksi.findFirst({
        where: { warga_id: warga.id, is_active: true },
        orderBy: { created_at: "desc" },
        select: {
          id_sesi_kehamilan: true,
          tanggal_kunjungan_pertama: true,
          usia_kehamilan_awal: true,
        },
      })
      : Promise.resolve(null),
    // Query riwayat Form Kesehatan Jiwa tahun berjalan (§14.2, §14.3, §14.4)
    prisma.hasil_skrining.findFirst({
      where: {
        warga_id: warga.id,
        kategori_form_skrining: "Form Kesehatan Jiwa",
        tanggal_kunjungan: {
          gte: new Date(Date.UTC(getOperationalDate().getFullYear(), 0, 1)),
          lt: new Date(Date.UTC(getOperationalDate().getFullYear() + 1, 0, 1)),
        },
      },
      select: { id: true },
    }),
    // Query riwayat Form SKILAS tahun berjalan (§14.5)
    prisma.hasil_skrining.findFirst({
      where: {
        warga_id: warga.id,
        kategori_form_skrining: "Form SKILAS",
        tanggal_kunjungan: {
          gte: new Date(Date.UTC(getOperationalDate().getFullYear(), 0, 1)),
          lt: new Date(Date.UTC(getOperationalDate().getFullYear() + 1, 0, 1)),
        },
      },
      select: { id: true },
    }),
    // Query riwayat Form AKS tahun berjalan
    prisma.hasil_skrining.findFirst({
      where: {
        warga_id: warga.id,
        kategori_form_skrining: "Form AKS",
        tanggal_kunjungan: {
          gte: new Date(Date.UTC(getOperationalDate().getFullYear(), 0, 1)),
          lt: new Date(Date.UTC(getOperationalDate().getFullYear() + 1, 0, 1)),
        },
      },
      select: { id: true },
    }),
    // Query apakah form utama kunjungan ini sudah tersimpan di hasil_skrining
    prisma.hasil_skrining.findFirst({
      where: {
        riwayat_pendaftaran_id: queue.riwayat_pendaftaran_id!,
        kategori_form_skrining:
          desk === "KLUSTER_3"
            ? "Form Dewasa/Lansia"
            : { in: ["Form Bayi/Balita/Apras", "Form Anak/Remaja", "Form Ibu Hamil", "Form Ibu Nifas/Menyusui"] },
      },
      select: { id: true, payload_jawaban: true },
    }),
  ]);

  const {
    bbLahir,
    tbLahir,
    riwayatKeluargaPenyakit,
    riwayatDiriSendiri,
    perilakuBerisikoDiriSendiri,
    data1xIbuHamil,
    data1xNifasMenyusui,
  } = riwayatDataAwal;

  // Evaluasi riwayat penimbangan bulan sebelumnya untuk Bayi/Balita/Apras:
  // - HADIR_RUTIN: Kunjungan terakhir tepat pada bulan kalender sebelumnya (diff = 1 bulan) -> bbBulanSebelumnya diisi
  // - ABSEN_LEWAT_BULAN: Memiliki riwayat lama, tetapi absen pada bulan sebelumnya (diff > 1 bulan) -> Status O (bbBulanSebelumnya null)
  // - BELUM_ADA_RIWAYAT: Belum ada riwayat penimbangan sebelumnya (kunjungan pertama) -> bbBulanSebelumnya null
  let bbBulanSebelumnya: number | null = null;
  let statusPenimbanganSebelumnya: "HADIR_RUTIN" | "ABSEN_LEWAT_BULAN" | "BELUM_ADA_RIWAYAT" = "BELUM_ADA_RIWAYAT";

  if (isBayiBalitaApras && riwayatBbBulanSebelumnya?.payload_jawaban) {
    const payload = riwayatBbBulanSebelumnya.payload_jawaban as Record<string, unknown>;
    const lastBb = typeof payload["berat_badan"] === "number" ? payload["berat_badan"] : null;

    if (lastBb !== null) {
      const prevDate = new Date(riwayatBbBulanSebelumnya.tanggal_kunjungan);
      const currentDate = new Date(queue.tanggal_operasional);

      const currentYear = currentDate.getUTCFullYear();
      const currentMonth = currentDate.getUTCMonth();
      const prevYear = prevDate.getUTCFullYear();
      const prevMonth = prevDate.getUTCMonth();

      const selisihBulan = (currentYear - prevYear) * 12 + (currentMonth - prevMonth);

      if (selisihBulan === 1) {
        statusPenimbanganSebelumnya = "HADIR_RUTIN";
        bbBulanSebelumnya = lastBb;
      } else if (selisihBulan > 1) {
        statusPenimbanganSebelumnya = "ABSEN_LEWAT_BULAN";
        bbBulanSebelumnya = null; // Status O tidak dinilai terhadap BB lama
      } else {
        // selisihBulan <= 0 (kunjungan ulang pada bulan yang sama)
        statusPenimbanganSebelumnya = "HADIR_RUTIN";
        bbBulanSebelumnya = lastBb;
      }
    }
  }

  // Evaluasi Section 4 (Kadar Hb & Anemia) untuk seluruh Anak/Remaja (6-17 tahun, semua jenis kelamin).
  // Data evaluasi Hb sebelumnya murni sebagai informasi referensi historis tanpa memblokir pengisian baru.
  const riwayatEvaluasiTahunan = false;
  let catatanEvaluasiSebelumnya: string | null = null;

  if (Array.isArray(riwayatEvaluasiAnemiaAnakRemaja) && riwayatEvaluasiAnemiaAnakRemaja.length > 0) {
    const latestEvaluasi = riwayatEvaluasiAnemiaAnakRemaja.find(
      (r) =>
        r.payload_jawaban &&
        ((r.payload_jawaban as Record<string, unknown>)["kadar_hb"] !== undefined ||
          (r.payload_jawaban as Record<string, unknown>)["anemia"] !== undefined)
    );

    if (latestEvaluasi) {
      const payload = latestEvaluasi.payload_jawaban as Record<string, unknown>;
      const hb = payload["kadar_hb"] ?? "-";
      const anemia = payload["anemia"] ?? "-";
      const formatter = new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Asia/Jakarta",
      });
      const tanggalFormat = formatter.format(latestEvaluasi.tanggal_kunjungan);

      catatanEvaluasiSebelumnya = `Catatan Evaluasi Sebelumnya (${tanggalFormat}): Kadar Hb ${hb} g/dL (${anemia} - Anemia).`;
    }
  }

  // ── Konteks siklus kehamilan aktif ───────────────────────────────────────────
  // null apabila sasaran bukan Ibu Hamil atau tidak ada sesi kehamilan aktif.
  // isKunjunganPertama = true jika belum ada tanggal_kunjungan_pertama tersimpan.
  // isKalkulasiFrozen = true jika sesi masih ada (is_active) namun status medis
  //   warga sudah bukan "Ibu Hamil" (berubah ke Ibu Nifas atau dihapus).
  // usiaKehamilanKalkulasi = kalkulasi otomatis untuk kunjungan ke-2+;
  //   null apabila data tidak cukup untuk kalkulasi.
  // Ref: K2_Ibu_Hamil.md §Section 1 – Usia Kehamilan.
  let kehamilanSiklus: QueueScreeningContext["kehamilanSiklus"] = null;
  if (isIbuHamil && siklusKehamilan) {
    const isKunjunganPertama = siklusKehamilan.tanggal_kunjungan_pertama === null;
    // Freeze jika sesi ada namun status medis sudah bukan "Ibu Hamil"
    const isKalkulasiFrozen = warga.status_medis !== status_medis.IBU_HAMIL;
    let usiaKehamilanKalkulasi: number | null = null;
    if (
      !isKunjunganPertama &&
      !isKalkulasiFrozen &&
      siklusKehamilan.usia_kehamilan_awal != null &&
      siklusKehamilan.tanggal_kunjungan_pertama != null
    ) {
      const tglPertama = siklusKehamilan.tanggal_kunjungan_pertama;
      const tglSaatIni = getOperationalDate();
      usiaKehamilanKalkulasi = hitungUsiaKehamilanSaatIni(
        siklusKehamilan.usia_kehamilan_awal,
        tglPertama,
        tglSaatIni,
      );
    } else if (isKalkulasiFrozen && siklusKehamilan.usia_kehamilan_awal != null && siklusKehamilan.tanggal_kunjungan_pertama != null) {
      // Frozen: kembalikan nilai kalkulasi terakhir saat freeze terjadi
      const tglPertama = siklusKehamilan.tanggal_kunjungan_pertama;
      const tglSaatIni = getOperationalDate();
      usiaKehamilanKalkulasi = hitungUsiaKehamilanSaatIni(
        siklusKehamilan.usia_kehamilan_awal,
        tglPertama,
        tglSaatIni,
      );
    }
    kehamilanSiklus = {
      id_sesi_kehamilan: siklusKehamilan.id_sesi_kehamilan,
      tanggal_kunjungan_pertama: siklusKehamilan.tanggal_kunjungan_pertama?.toISOString().slice(0, 10) ?? null,
      usia_kehamilan_awal: siklusKehamilan.usia_kehamilan_awal ?? null,
      isKunjunganPertama,
      isKalkulasiFrozen,
      usiaKehamilanKalkulasi,
    };
  }

  const sudahTerisiKjTahunIni = riwayatKjTahunIni !== null;
  const sudahTerisiSkilasTahunIni = riwayatSkilasTahunIni !== null;
  const sudahTerisiAksTahunIni = riwayatAksTahunIni !== null;

  const filteredForms = forms.filter((form) => {
    // §14.2: Kunci/nonaktifkan Form Kesehatan Jiwa jika sudah terisi pada tahun berjalan
    if (form.jenis_form === "Form Kesehatan Jiwa" && sudahTerisiKjTahunIni) {
      return false;
    }
    // §14.5: Kunci/nonaktifkan Form SKILAS jika sudah terisi pada tahun berjalan
    if (form.jenis_form === "Form SKILAS" && sudahTerisiSkilasTahunIni) {
      return false;
    }
    // Kunci/nonaktifkan Form AKS jika sudah terisi pada tahun berjalan
    if (form.jenis_form === "Form AKS" && sudahTerisiAksTahunIni) {
      return false;
    }
    return true;
  });

  const isPrimarySaved = riwayatUtamaKunjungan !== null;
  const primaryPayloadAnswers =
    (riwayatUtamaKunjungan?.payload_jawaban as Record<string, unknown> | null) ?? null;

  const pendingAnnualFormsK3: string[] = [];
  if (derived.usia >= ambangAktif.dewasaMinTahun) {
    if (!sudahTerisiKjTahunIni) {
      pendingAnnualFormsK3.push("Form Kesehatan Jiwa");
    }
  }
  if (derived.usia >= ambangAktif.lansiaMinTahun) {
    if (!sudahTerisiSkilasTahunIni) {
      pendingAnnualFormsK3.push("Form SKILAS");
    }
    if (!sudahTerisiAksTahunIni) {
      pendingAnnualFormsK3.push("Form AKS");
    }
  }

  const pendingAnnualForms =
    desk === "KLUSTER_3"
      ? pendingAnnualFormsK3
      : (!sudahTerisiKjTahunIni && derived.usia >= ambangAktif.dewasaMinTahun
        ? ["Form Kesehatan Jiwa"]
        : []);

  if (queue.status === status_antrean.SELESAI && pendingAnnualForms.length === 0) {
    throw new Error("Form skrining hanya dapat dibuka untuk antrean yang telah Dipanggil.");
  }

  return {
    forms: filteredForms.map((form) => ({
      jenisForm: form.jenis_form,
      ownerCategory: KATEGORI_FORM_SKRINING[form.jenis_form],
    })),
    identity: {
      jenisKelamin: normalizedJenisKelamin,
      jabatan: penugasanAktif?.kader?.jabatan ?? null,
      nama: warga.nama,
      namaAyah: warga.nama_ayah,
      namaBidan: bidan?.nama_bidan ?? null,
      namaIbu: warga.nama_ibu,
      namaKader: penugasanAktif?.kader?.nama_kader ?? null,
      namaPasangan: warga.nama_pasangan,
      nik: warga.nik,
      noHp: warga.no_hp,
      rtRw: warga.rt_rw,
      statusPernikahan: (warga.status_pernikahan as string | null) ?? null,
      tanggalLahir: warga.tanggal_lahir.toISOString(),
    },
    bbLahir,
    tbLahir,
    bbBulanSebelumnya,
    statusPenimbanganSebelumnya,
    riwayatKeluargaPenyakit,
    riwayatDiriSendiri,
    perilakuBerisikoDiriSendiri,
    riwayatEvaluasiTahunan,
    catatanEvaluasiSebelumnya,
    data1xIbuHamil,
    kehamilanSiklus,
    data1xNifasMenyusui,
    nomorAntrean:
      queue.riwayat_pendaftaran?.nomor_antrean ??
      formatQueueNumber(mapCategory(queue.kategori), queue.nomor_antrean),
    queueId: queue.id,
    residentName: warga.nama,
    usiaBulan: derived.usia_bulan,
    sasaranIndividu: derived.sasaran_individu,
    status: queue.status as QueueStatus,
    usia: derived.usia,
    wargaId: warga.id,
    riwayatPendaftaranId: queue.riwayat_pendaftaran_id!,
    sudahTerisiKjTahunIni,
    sudahTerisiSkilasTahunIni,
    sudahTerisiAksTahunIni,
    isPrimarySaved,
    pendingAnnualForms,
    primaryPayloadAnswers,
  };
}

export async function getDeskQueues(category: DeskCategory): Promise<QueueDeskEntry[]> {
  const operationalDate = getOperationalDate();
  const queues = await prisma.antrean.findMany({
    where: { kategori: category, tanggal_operasional: operationalDate },
    include: {
      riwayat_pendaftaran: {
        include: { master_warga: { select: { nama: true } } },
      },
    },
  });

  return queues
    .map((queue) => ({
      category: mapCategory(queue.kategori),
      id: queue.id,
      registrationId: queue.riwayat_pendaftaran_id,
      queueNumber: queue.nomor_antrean,
      receiptNumber: formatQueueNumber(category, queue.nomor_antrean),
      residentName: queue.riwayat_pendaftaran?.master_warga?.nama ?? null,
      sasaranIndividu: queue.riwayat_pendaftaran?.sasaran_saat_daftar ?? null,
      status: queue.status as QueueStatus,
      recalledAt: queue.riwayat_pendaftaran?.waktu_panggil_ulang ?? null,
      waktuDaftar: queue.riwayat_pendaftaran?.waktu_daftar
        ? queue.riwayat_pendaftaran.waktu_daftar.toISOString()
        : null,
      petugasKaderId: queue.riwayat_pendaftaran?.petugas_kader_id ?? null,
      petugasNamaSnapshot: queue.riwayat_pendaftaran?.petugas_nama_snapshot ?? null,
    }))
    .sort((left, right) => {
      // Prioritas Pengurutan Berdasarkan Status Operasional:
      // 1. DIPANGGIL / SEDANG_DIPERIKSA (kartu aktif butuh aksi "Lanjutkan Skrining")
      // 2. MENUNGGU (kartu aktif butuh aksi "Panggil Warga")
      // 3. DILEWATI (kartu non-aktif / dilewati di posisi bawah)
      // 4. SELESAI (kartu selesai pelayanan di posisi paling bawah)
      const statusPriority: Record<QueueStatus, number> = {
        DIPANGGIL: 1,
        SEDANG_DIPERIKSA: 1,
        MENUNGGU: 2,
        DILEWATI: 3,
        SELESAI: 4,
      };

      const leftPriority = statusPriority[left.status] ?? 99;
      const rightPriority = statusPriority[right.status] ?? 99;

      if (leftPriority !== rightPriority) {
        return leftPriority - rightPriority;
      }

      // §13.1 Kriteria Pengurutan Utama: waktu_panggil_ulang ASC NULLS LAST
      if (left.recalledAt && !right.recalledAt) return -1;
      if (!left.recalledAt && right.recalledAt) return 1;
      if (left.recalledAt && right.recalledAt) {
        const leftRecallTime = new Date(left.recalledAt).getTime();
        const rightRecallTime = new Date(right.recalledAt).getTime();
        const diff = leftRecallTime - rightRecallTime;
        if (diff !== 0) return diff;
      }
      // §13.2 & §13.3 Kriteria Pengurutan Sekunder: waktu_daftar ASC
      // §13.4 Nomor antrean TIDAK digunakan sebagai kriteria pengurutan alternatif
      const leftTime = left.waktuDaftar ? new Date(left.waktuDaftar).getTime() : 0;
      const rightTime = right.waktuDaftar ? new Date(right.waktuDaftar).getTime() : 0;
      return leftTime - rightTime;
    });
}

function mapDomisiliLabel(value: string | null | undefined): string | null {
  if (value === "WARGA_ASLI" || value === "Warga Asli") return "Warga Asli";
  if (value === "WARGA_LUAR" || value === "Warga Luar") return "Warga Luar";
  return null;
}

export async function getRegistrationQueues(): Promise<QueueDeskEntry[]> {
  const operationalDate = getOperationalDate();
  const queues = await prisma.antrean.findMany({
    where: { tanggal_operasional: operationalDate },
    orderBy: [
      { nomor_antrean: "asc" },
      { id: "asc" },
    ],
    include: {
      riwayat_pendaftaran: {
        include: {
          master_warga: {
            select: {
              nik: true,
              no_kk: true,
              nama: true,
              jenis_kelamin: true,
              domisili: true,
              status_medis: true,
              tanggal_lahir: true,
              tanggal_meninggal: true,
              rt_rw: true,
            },
          },
        },
      },
    },
  });

  const aturanAktif = await getAturanStatusUsiaAktif();

  return queues
    .map((queue) => {
      const rp = queue.riwayat_pendaftaran;
      const mw = rp?.master_warga;
      let statusUsia: string | null = null;
      let statusMedis: string | null = null;
      if (mw) {
        statusMedis =
          mw.status_medis === "IBU_HAMIL"
            ? "Ibu Hamil"
            : mw.status_medis === "IBU_NIFAS"
              ? "Ibu Nifas"
              : mw.status_medis === "IBU_MENYUSUI"
                ? "Ibu Menyusui"
                : (mw.status_medis as string | null);
        const derived = hitungDerivedWarga(
          mw.tanggal_lahir,
          mw.tanggal_meninggal,
          statusMedis,
          mw.jenis_kelamin === "PEREMPUAN" ? "Perempuan" : "Laki-laki",
          aturanAktif,
        );
        statusUsia = hitungStatusUsia(derived.usia_bulan, derived.usia, aturanAktif);
      }

      const waktuDaftar = rp?.waktu_daftar ?? new Date();
      const dt = formatStrukDateTime(waktuDaftar);

      return {
        category: mapCategory(queue.kategori),
        id: queue.id,
        registrationId: queue.riwayat_pendaftaran_id,
        queueNumber: queue.nomor_antrean,
        receiptNumber: formatQueueNumber(mapCategory(queue.kategori), queue.nomor_antrean),
        residentName: mw?.nama ?? null,
        sasaranIndividu: rp?.sasaran_saat_daftar ?? null,
        status: queue.status as QueueStatus,
        recalledAt: rp?.waktu_panggil_ulang ?? null,
        tempatPosyandu: "Posyandu Prima Sida Mukti",
        hari: dt.hari,
        tanggal: dt.tanggal,
        waktu: dt.waktu,
        statusUsia,
        statusMedis,
        nik: mw?.nik ?? null,
        noKk: mw?.no_kk ?? null,
        jenisKelamin: mw?.jenis_kelamin === "PEREMPUAN" ? "Perempuan" : mw?.jenis_kelamin === "LAKI_LAKI" ? "Laki-laki" : null,
        domisili: mapDomisiliLabel(mw?.domisili),
        // Utamakan snapshot historis rt_rw_saat_daftar agar selaras dengan arsip dan filter wilayah
        rtRw: rp?.rt_rw_saat_daftar || mw?.rt_rw || null,
        tanggalDaftar: rp?.tanggal_pendaftaran ? rp.tanggal_pendaftaran.toISOString().split("T")[0] : dt.tanggal,
        waktuDaftar: rp?.waktu_daftar ? rp.waktu_daftar.toISOString() : null,
        waktuDilewati: rp?.waktu_dilewati ? rp.waktu_dilewati.toISOString() : null,
        waktuSelesai: rp?.waktu_selesai ? rp.waktu_selesai.toISOString() : null,
        waktuDipanggil: rp?.waktu_dipanggil ? rp.waktu_dipanggil.toISOString() : null,
        waktuDiperiksa: rp?.waktu_diperiksa ? rp.waktu_diperiksa.toISOString() : null,
        petugasKaderId: rp?.petugas_kader_id ?? null,
        petugasNamaSnapshot: rp?.petugas_nama_snapshot ?? null,
      };
    })
    .sort((left, right) => {
      if (left.recalledAt && !right.recalledAt) return -1;
      if (!left.recalledAt && right.recalledAt) return 1;
      if (left.recalledAt && right.recalledAt) {
        const diff = left.recalledAt.getTime() - right.recalledAt.getTime();
        if (diff !== 0) return diff;
      }
      const numDiff = left.queueNumber - right.queueNumber;
      if (numDiff !== 0) return numDiff;
      return left.id.localeCompare(right.id);
    });
}

export type ArchiveSortOrder = "terbaru" | "terlama" | "nomor" | "nama-az";

export type PendaftaranPeriodeFilter = "HARI_INI" | "MTD" | "YTD" | "SEMUA";

/**
 * Mengambil histori pendaftaran dari tabel riwayat_pendaftaran.
 *
 * Mendukung mode terpadu `Data Pendaftaran` (`HARI_INI`, `MTD`, `YTD`, `SEMUA`, serta rentang tanggal kustom)
 * dengan batas atas inklusif sampai hari operasional berjalan (selaras dengan Data Riwayat K2/K3).
 * - Untuk tanggal hari sebelumnya (< hari operasional berjalan), hanya status akhir SELESAI/DILEWATI yang dimuat.
 * - Untuk hari operasional berjalan (= hari operasional berjalan), seluruh status termasuk aktif ikut dimuat
 *   bila `status` bernilai `"ALL"` / tidak diisi.
 * - Filter sasaran menggunakan field snapshot `sasaran_saat_daftar`.
 * - Filter RW/RT menggunakan snapshot `rt_rw_saat_daftar` secara presisi via `buildExactRtRwFieldFilter`.
 * - Filter domisili membaca nilai terkini dari `master_warga.domisili`.
 * Mendukung pemuatan data bertahap / pagination dinamis via limit dan offset.
 */
export async function getRegistrationArchiveQueues(options?: {
  search?: string;
  status?: status_antrean | "ALL";
  tanggalDari?: Date;
  tanggalSampai?: Date;
  sasaran?: string;
  periode?: PendaftaranPeriodeFilter;
  rw?: string;
  rt?: string;
  kluster?: "KLUSTER_2" | "KLUSTER_3" | "A" | "B";
  domisili?: string;
  sort?: ArchiveSortOrder;
  limit?: number;
  offset?: number;
}): Promise<QueueDeskEntry[]> {
  const operationalDate = getOperationalDate();
  const currentYear = operationalDate.getUTCFullYear();
  const currentMonth = operationalDate.getUTCMonth();
  const nextOperationalDate = new Date(
    Date.UTC(currentYear, currentMonth, operationalDate.getUTCDate() + 1),
  );
  const startOfMonth = new Date(Date.UTC(currentYear, currentMonth, 1));
  const startOfYear = new Date(Date.UTC(currentYear, 0, 1));

  // Gunakan daftar AND eksplisit agar klausa OR dari filter wilayah & pencarian tidak saling menimpa
  const andConditions: Prisma.riwayat_pendaftaranWhereInput[] = [];

  // Status filter adaptif:
  // - Hari sebelumnya (< operationalDate): hanya status akhir SELESAI atau DILEWATI.
  // - Hari operasional berjalan (= operationalDate): semua status ikut tampil bila ALL.
  if (
    options?.status === status_antrean.SELESAI ||
    options?.status === status_antrean.DILEWATI
  ) {
    andConditions.push({ status_antrean: options.status });
  } else if (
    options?.status === status_antrean.MENUNGGU ||
    options?.status === status_antrean.DIPANGGIL ||
    options?.status === status_antrean.SEDANG_DIPERIKSA
  ) {
    andConditions.push({
      status_antrean: options.status,
      tanggal_pendaftaran: operationalDate,
    });
  } else {
    andConditions.push({
      OR: [
        {
          tanggal_pendaftaran: { lt: operationalDate },
          status_antrean: {
            in: [status_antrean.SELESAI, status_antrean.DILEWATI],
          },
        },
        {
          tanggal_pendaftaran: operationalDate,
        },
      ],
    });
  }

  // Filter rentang tanggal kustom atau periode HARI_INI/MTD/YTD/SEMUA (inklusif sampai hari operasional berjalan)
  if (options?.tanggalDari || options?.tanggalSampai) {
    const tanggalFilter: Prisma.DateTimeFilter<"riwayat_pendaftaran"> & { lt?: Date } = {
      lt: nextOperationalDate,
    };
    if (options.tanggalDari) {
      tanggalFilter.gte = options.tanggalDari;
    }
    if (options.tanggalSampai) {
      // Batas atas inklusif menggunakan UTC agar bebas pergeseran zona waktu server
      const batasAtas = new Date(
        Date.UTC(
          options.tanggalSampai.getUTCFullYear(),
          options.tanggalSampai.getUTCMonth(),
          options.tanggalSampai.getUTCDate() + 1,
        ),
      );
      tanggalFilter.lt = batasAtas < nextOperationalDate ? batasAtas : nextOperationalDate;
    }
    andConditions.push({ tanggal_pendaftaran: tanggalFilter });
  } else if (options?.periode === "HARI_INI") {
    andConditions.push({
      tanggal_pendaftaran: operationalDate,
    });
  } else if (options?.periode === "YTD") {
    andConditions.push({
      tanggal_pendaftaran: {
        gte: startOfYear,
        lt: nextOperationalDate,
      },
    });
  } else if (options?.periode === "SEMUA") {
    andConditions.push({
      tanggal_pendaftaran: {
        lt: nextOperationalDate,
      },
    });
  } else {
    // Default backward-compatible: MTD (Month-to-Date), inklusif hari operasional berjalan
    andConditions.push({
      tanggal_pendaftaran: {
        gte: startOfMonth,
        lt: nextOperationalDate,
      },
    });
  }

  // §8.3: Filter sasaran menggunakan snapshot sasaran_saat_daftar (pencocokan presisi / exact match)
  if (options?.sasaran && options.sasaran.trim()) {
    andConditions.push({
      sasaran_saat_daftar: {
        equals: options.sasaran.trim(),
        mode: "insensitive",
      },
    });
  }

  // Filter wilayah RW/RT menggunakan snapshot historis rt_rw_saat_daftar secara eksak
  const rwCode = normalizeRwFilterValue(options?.rw);
  const rtCode = normalizeRtFilterValue(options?.rt);
  const rtRwWhere = buildExactRtRwFieldFilter("rt_rw_saat_daftar", rwCode, rtCode);
  if (rtRwWhere) {
    andConditions.push(rtRwWhere as Prisma.riwayat_pendaftaranWhereInput);
  }

  // Filter kluster / jalur antrean berdasarkan prefix nomor antrean
  const klusterRaw = options?.kluster?.trim().toUpperCase();
  if (klusterRaw === "KLUSTER_2" || klusterRaw === "A") {
    andConditions.push({ nomor_antrean: { startsWith: "A" } });
  } else if (klusterRaw === "KLUSTER_3" || klusterRaw === "B") {
    andConditions.push({ nomor_antrean: { startsWith: "B" } });
  }

  // Filter domisili membaca nilai terkini master_warga.domisili
  if (options?.domisili) {
    const domUpper = options.domisili.trim().toUpperCase();
    if (domUpper === "WARGA ASLI" || domUpper === "WARGA_ASLI") {
      andConditions.push({ master_warga: { domisili: "WARGA_ASLI" } });
    } else if (domUpper === "WARGA LUAR" || domUpper === "WARGA_LUAR") {
      andConditions.push({ master_warga: { domisili: "WARGA_LUAR" } });
    }
  }

  // Pencarian teks (awalan/startsWith case-insensitive untuk nomor antrean dan nama warga, partial search untuk NIK dan No. KK)
  if (options?.search && options.search.trim()) {
    const q = options.search.trim();
    andConditions.push({
      OR: [
        { nomor_antrean: { startsWith: q, mode: "insensitive" } },
        { master_warga: { nama: { startsWith: q, mode: "insensitive" } } },
        { master_warga: { nik: { contains: q } } },
        { master_warga: { no_kk: { contains: q } } },
      ],
    });
  }

  const whereClause: Prisma.riwayat_pendaftaranWhereInput =
    andConditions.length === 1 ? andConditions[0]! : { AND: andConditions };

  const sortOrder: ArchiveSortOrder = options?.sort ?? "terbaru";
  let orderByClause: Prisma.riwayat_pendaftaranOrderByWithRelationInput[];
  if (sortOrder === "terlama") {
    orderByClause = [
      { tanggal_pendaftaran: "asc" },
      { waktu_daftar: "asc" },
      { id: "asc" },
    ];
  } else if (sortOrder === "nomor") {
    orderByClause = [
      { nomor_antrean: "asc" },
      { tanggal_pendaftaran: "desc" },
      { id: "desc" },
    ];
  } else if (sortOrder === "nama-az") {
    orderByClause = [
      { master_warga: { nama: "asc" } },
      { tanggal_pendaftaran: "desc" },
      { id: "desc" },
    ];
  } else {
    orderByClause = [
      { tanggal_pendaftaran: "desc" },
      { waktu_daftar: "desc" },
      { id: "desc" },
    ];
  }

  const records = await prisma.riwayat_pendaftaran.findMany({
    where: whereClause,
    orderBy: orderByClause,
    take: options?.limit !== undefined ? Math.max(1, options.limit) : undefined,
    skip: options?.offset !== undefined ? Math.max(0, options.offset) : undefined,
    include: {
      master_warga: {
        select: {
          nik: true,
          no_kk: true,
          nama: true,
          jenis_kelamin: true,
          domisili: true,
          status_medis: true,
          tanggal_lahir: true,
          tanggal_meninggal: true,
          rt_rw: true,
        },
      },
    },
  });

  const aturanAktif = await getAturanStatusUsiaAktif();

  const mapped = records.map((rp) => {
    const mw = rp.master_warga;
    let statusUsia: string | null = null;
    let statusMedis: string | null = null;
    if (mw) {
      statusMedis =
        mw.status_medis === "IBU_HAMIL"
          ? "Ibu Hamil"
          : mw.status_medis === "IBU_NIFAS"
            ? "Ibu Nifas"
            : mw.status_medis === "IBU_MENYUSUI"
              ? "Ibu Menyusui"
              : (mw.status_medis as string | null);
      const derived = hitungDerivedWarga(
        mw.tanggal_lahir,
        mw.tanggal_meninggal,
        statusMedis,
        mw.jenis_kelamin === "PEREMPUAN" ? "Perempuan" : "Laki-laki",
        aturanAktif,
      );
      statusUsia = hitungStatusUsia(derived.usia_bulan, derived.usia, aturanAktif);
    }

    const dt = formatStrukDateTime(rp.waktu_daftar);
    const category: QueueCategory = rp.nomor_antrean.startsWith("A") ? "KLUSTER_2" : "KLUSTER_3";
    const numPart = parseInt(rp.nomor_antrean.replace(/^[AB]-?/, ""), 10) || 0;

    return {
      category,
      id: `rp-${rp.id}`,
      registrationId: rp.id,
      queueNumber: numPart,
      receiptNumber: rp.nomor_antrean,
      residentName: mw?.nama ?? null,
      sasaranIndividu: rp.sasaran_saat_daftar, // Snapshot saat pendaftaran (§8.3, §12.3)
      status: rp.status_antrean as QueueStatus,
      recalledAt: rp.waktu_panggil_ulang ?? null,
      tempatPosyandu: "Posyandu Prima Sida Mukti",
      hari: dt.hari,
      tanggal: dt.tanggal,
      waktu: dt.waktu,
      statusUsia,
      statusMedis,
      nik: mw?.nik ?? null,
      noKk: mw?.no_kk ?? null,
      jenisKelamin: mw?.jenis_kelamin === "PEREMPUAN" ? "Perempuan" : mw?.jenis_kelamin === "LAKI_LAKI" ? "Laki-laki" : null,
      domisili: mapDomisiliLabel(mw?.domisili),
      // Utamakan snapshot historis rt_rw_saat_daftar agar selaras dengan filter wilayah arsip
      rtRw: rp.rt_rw_saat_daftar || mw?.rt_rw || null,
      tanggalDaftar: rp.tanggal_pendaftaran.toISOString().split("T")[0],
      waktuDaftar: rp.waktu_daftar.toISOString(),
      waktuDilewati: rp.waktu_dilewati ? rp.waktu_dilewati.toISOString() : null,
      waktuSelesai: rp.waktu_selesai ? rp.waktu_selesai.toISOString() : null,
      waktuDipanggil: rp.waktu_dipanggil ? rp.waktu_dipanggil.toISOString() : null,
      waktuDiperiksa: rp.waktu_diperiksa ? rp.waktu_diperiksa.toISOString() : null,
      petugasKaderId: rp.petugas_kader_id ?? null,
      petugasNamaSnapshot: rp.petugas_nama_snapshot ?? null,
    };
  });

  // Pastikan pengurutan nomor antrean bersifat numerik deterministik
  if (sortOrder === "nomor") {
    return mapped.sort((left, right) => {
      if (left.category !== right.category) {
        return left.category.localeCompare(right.category);
      }
      const numDiff = left.queueNumber - right.queueNumber;
      if (numDiff !== 0) return numDiff;
      const dateDiff = (right.tanggalDaftar ?? "").localeCompare(left.tanggalDaftar ?? "");
      if (dateDiff !== 0) return dateDiff;
      return (right.registrationId ?? 0) - (left.registrationId ?? 0);
    });
  }

  return mapped;
}

async function transitionExpiredQueues(source: status_antrean[], event: jenis_event_antrean): Promise<number> {
  return runSerializable(async (tx) => {
    const operationalDate = getOperationalDate();
    await ensureOperationalDay(tx, operationalDate);
    const queues = await tx.antrean.findMany({
      where: { tanggal_operasional: { lt: operationalDate }, status: { in: source } },
      select: { id: true, kategori: true, riwayat_pendaftaran_id: true, status: true, tanggal_operasional: true },
    });
    let updated = 0;

    for (const queue of queues) {
      const version = await advanceSynchronizationVersion(tx, operationalDate, {
        category: queue.kategori,
        queueId: queue.id,
        type: event,
      });
      const changed = await tx.antrean.updateMany({
        where: { id: queue.id, status: queue.status },
        data: { status: status_antrean.DILEWATI, versi_sinkronisasi: version },
      });
      if (changed.count !== 1) continue;
      if (queue.riwayat_pendaftaran_id !== null) {
        await tx.riwayat_pendaftaran.update({
          where: { id: queue.riwayat_pendaftaran_id },
          data: { status_antrean: status_antrean.DILEWATI, waktu_dilewati: new Date() },
        });
      }
      updated += 1;
    }

    // Tangani riwayat_pendaftaran yang tidak terhubung dengan antrean (jika ada) dari hari operasional sebelumnya
    const unlinkedRegistrations = await tx.riwayat_pendaftaran.findMany({
      where: {
        tanggal_pendaftaran: { lt: operationalDate },
        status_antrean: { in: source },
        antrean: null,
      },
      select: { id: true },
    });
    for (const reg of unlinkedRegistrations) {
      await tx.riwayat_pendaftaran.update({
        where: { id: reg.id },
        data: { status_antrean: status_antrean.DILEWATI, waktu_dilewati: new Date() },
      });
      updated += 1;
    }

    return updated;
  });
}

/** 00.00: only waiting queues from the previous operational day are skipped. */
export function resetExpiredWaitingQueues(): Promise<number> {
  return transitionExpiredQueues([status_antrean.MENUNGGU], jenis_event_antrean.RESET_HARIAN);
}

/** 02.00 fallback: active but unfinished queues from previous days are skipped. */
export function fallbackExpiredActiveQueues(): Promise<number> {
  return transitionExpiredQueues(
    [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA],
    jenis_event_antrean.DILEWATI,
  );
}

export async function recordDailyQueueReset(): Promise<{ version: string }> {
  await resetExpiredWaitingQueues();
  const state = await prisma.status_sinkronisasi_antrean.findUnique({
    where: { id: SYNCHRONIZATION_STATE_ID },
    select: { versi: true },
  });
  return { version: state?.versi.toString() ?? "0" };
}

/**
 * Pemulihan transisi terjadwal yang terlewat (§17.2).
 * Mengeksekusi transisi 00.00 dan fallback 02.00 untuk record masa lalu secara aman dan idempoten.
 */
export async function recoverMissedScheduledTransitions(
  now = new Date(),
): Promise<{ waitingReset: number; fallbackActive: number }> {
  return runSerializable(async (tx) => {
    const operationalDate = getOperationalDate(now);
    await ensureOperationalDay(tx, operationalDate);
    return recoverMissedScheduledTransitionsInTransaction(tx, operationalDate, now);
  });
}
