import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import bcrypt from "bcryptjs";
import {
  Prisma,
  jenis_event_antrean,
  kategori_pelayanan_skrining,
  status_display,
  status_izin_display
} from "@prisma/client";

import prisma from "@/lib/prisma";
import {
  queueCategories,
  type CreatedPublicDisplayPairing,
  type PublicDisplayPairingStatus,
  type PublicDisplayScope,
  type QueueCallSignal,
  type QueueCategory,
  type QueueSynchronizationSnapshot
} from "@/types/queue";

import {
  getOperationalDate,
  getQueueSynchronizationSnapshotInTransaction,
} from "./queue";

const DISPLAY_SESSION_DURATION_MS = 24 * 60 * 60 * 1000;
export const PAIRING_TIMEOUT_MS = 30 * 60 * 1000; // Batas kedaluwarsa tiket pairing belum terverifikasi (30 menit)
const LAST_SEEN_THROTTLE_MS = 30_000; // Throttle pencatatan status last_seen_at (30 detik)
const EXPIRE_SWEEP_THROTTLE_MS = 60_000; // Throttle global pembersihan sesi kedaluwarsa (1 menit)
const MAX_LAST_SEEN_THROTTLE_ENTRIES = 500;
const MAX_CREDENTIAL_LENGTH = 128;

let lastExpireSweepAtMs = 0;

function setLastSeenThrottle(displayId: string, timestampMs: number): void {
  if (lastSeenThrottleMap.has(displayId)) {
    lastSeenThrottleMap.delete(displayId);
  }
  while (lastSeenThrottleMap.size >= MAX_LAST_SEEN_THROTTLE_ENTRIES) {
    const oldestKey = lastSeenThrottleMap.keys().next().value;
    if (oldestKey === undefined) break;
    lastSeenThrottleMap.delete(oldestKey);
  }
  lastSeenThrottleMap.set(displayId, timestampMs);
}

async function expireDisplaySessionsThrottled(): Promise<void> {
  const nowMs = Date.now();
  if (nowMs - lastExpireSweepAtMs < EXPIRE_SWEEP_THROTTLE_MS) {
    return;
  }
  lastExpireSweepAtMs = nowMs;
  await expireDisplaySessions();
}

function hashSessionToken(credential: string): string {
  return createHash("sha256").update(credential).digest("hex");
}

function verifySessionToken(credential: string, expectedHash: string): boolean {
  const computedHash = hashSessionToken(credential);
  if (computedHash.length !== expectedHash.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(computedHash, "utf-8"), Buffer.from(expectedHash, "utf-8"));
}

const lastSeenThrottleMap = new Map<string, number>();

export class PublicDisplayAuthorizationError extends Error {
  constructor(
    readonly reason: "disconnected" | "expired" | "invalid"
  ) {
    super(
      reason === "expired"
        ? "Display session has expired."
        : reason === "disconnected"
          ? "Display connection has been disconnected."
          : "Invalid display credential."
    );
  }
}

function getCategoriesForScope(scope: PublicDisplayScope): readonly QueueCategory[] {
  return scope === "KLUSTER_2_AND_3" ? queueCategories : [scope];
}

function isExpired(session: {
  berakhir_pada: Date | null;
  dicabut_pada: Date | null;
  status: status_display;
  dibuat_pada?: Date | null;
}): boolean {
  return (
    session.status === status_display.EXPIRED ||
    session.dicabut_pada !== null ||
    (session.berakhir_pada !== null && session.berakhir_pada.getTime() <= Date.now()) ||
    (session.status === status_display.PAIRING &&
      Boolean(session.dibuat_pada) &&
      Date.now() - (session.dibuat_pada as Date).getTime() >= PAIRING_TIMEOUT_MS)
  );
}

export async function expireDisplaySessions(): Promise<void> {
  const now = new Date();
  const sessionCutoff = new Date(now.getTime() - DISPLAY_SESSION_DURATION_MS);
  const pairingCutoff = new Date(now.getTime() - PAIRING_TIMEOUT_MS);

  const expiredIds = await prisma.$transaction(async (tx) => {
    // 1. Nonaktifkan display pada tabel canonical jika durasi sesi 24 jam telah habis
    await tx.public_display.updateMany({
      where: {
        session_paired_at: { lte: sessionCutoff }
      },
      data: {
        status_display: status_izin_display.TIDAK_AKTIF,
        session_token_hash: null,
        session_paired_at: null,
        updated_at: now
      }
    });

    // 2. Tandai EXPIRED untuk sesi aktif yang telah melewati batas berakhir_pada
    await tx.sesi_public_display.updateMany({
      where: {
        status: { not: status_display.EXPIRED },
        berakhir_pada: { lte: now }
      },
      data: {
        credential_hash: null,
        status: status_display.EXPIRED
      }
    });

    // 3. Batas Kedaluwarsa Otomatis (Timeout Pairing): Sesi PAIRING yang tidak kunjung
    // diverifikasi dalam batas waktu (15-30 menit) otomatis menjadi EXPIRED.
    const expiredPairings = await tx.sesi_public_display.findMany({
      where: {
        status: status_display.PAIRING,
        dibuat_pada: { lte: pairingCutoff }
      },
      select: { id: true }
    });

    if (expiredPairings.length === 0) {
      return [] as string[];
    }

    const ids = expiredPairings.map((p) => p.id);

    await tx.sesi_public_display.updateMany({
      where: { id: { in: ids } },
      data: {
        credential_hash: null,
        status: status_display.EXPIRED
      }
    });

    await tx.public_display.updateMany({
      where: {
        display_id: { in: ids },
        session_paired_at: null
      },
      data: {
        status_display: status_izin_display.TIDAK_AKTIF,
        updated_at: now
      }
    });

    return ids;
  });

  for (const id of expiredIds) {
    lastSeenThrottleMap.delete(id);
  }
}

/**
 * Membersihkan riwayat display yang berstatus EXPIRED dari basis data.
 * Jika displayId disertakan, hanya menghapus riwayat sesi kedaluwarsa spesifik tersebut.
 * Jika displayId tidak disertakan, membersihkan seluruh riwayat sesi yang kedaluwarsa.
 */
export async function clearExpiredPublicDisplayPairings(
  displayId?: string
): Promise<{ deletedCount: number }> {
  await expireDisplaySessions();

  const deletedIds = await prisma.$transaction(async (tx) => {
    const whereClause: Prisma.sesi_public_displayWhereInput = {
      status: status_display.EXPIRED,
      ...(displayId ? { id: displayId } : {})
    };

    const expiredSessions = await tx.sesi_public_display.findMany({
      where: whereClause,
      select: { id: true }
    });

    if (expiredSessions.length === 0) {
      return [] as string[];
    }

    const ids = expiredSessions.map((s) => s.id);

    // 1. Hapus dari tabel sesi_public_display
    await tx.sesi_public_display.deleteMany({
      where: { id: { in: ids } }
    });

    // 2. Hapus entitas terkait dari tabel canonical public_display
    await tx.public_display.deleteMany({
      where: { display_id: { in: ids } }
    });

    return ids;
  });

  // 3. Bersihkan cache throttle
  for (const id of deletedIds) {
    lastSeenThrottleMap.delete(id);
  }

  return { deletedCount: deletedIds.length };
}

function serializePairing(session: {
  id: string;
  scope: PublicDisplayScope;
  status: status_display;
  dipasangkan_pada: Date | null;
  berakhir_pada: Date | null;
}): PublicDisplayPairingStatus {
  return {
    displayId: session.id,
    expiresAt: session.berakhir_pada?.toISOString() ?? null,
    pairedAt: session.dipasangkan_pada?.toISOString() ?? null,
    scope: session.scope,
    status: session.status
  };
}

/**
 * Starts a pairing session. The returned credential is intentionally available
 * only from this call; the database retains its bcrypt hash, never the secret.
 *
 * Integrates canonical table `public_display` (_Global/02.md §11) alongside
 * session tracking.
 */
export async function createPublicDisplayPairing(
  scope: PublicDisplayScope,
  namaDisplay?: string
): Promise<CreatedPublicDisplayPairing> {
  const credential = randomBytes(32).toString("base64url");
  const credentialHash = await bcrypt.hash(credential, 12);

  const defaultNamaDisplay =
    namaDisplay ||
    (scope === "KLUSTER_2"
      ? "TV Kluster 2"
      : scope === "KLUSTER_3"
        ? "TV Kluster 3"
        : "TV Ruang Tunggu (Kluster 2 & 3)");

  const session = await prisma.$transaction(async (tx) => {
    const createdSession = await tx.sesi_public_display.create({
      data: {
        credential_hash: credentialHash,
        scope,
        status: status_display.PAIRING
      }
    });

    await tx.public_display.upsert({
      where: { display_id: createdSession.id },
      create: {
        display_id: createdSession.id,
        nama_display: defaultNamaDisplay,
        status_display: status_izin_display.AKTIF,
        display_scope: scope,
        credential_hash: credentialHash,
        session_token_hash: null,
        session_paired_at: null,
        last_seen_at: null
      },
      update: {
        nama_display: defaultNamaDisplay,
        status_display: status_izin_display.AKTIF,
        display_scope: scope,
        credential_hash: credentialHash,
        session_token_hash: null,
        session_paired_at: null,
        updated_at: new Date()
      }
    });

    return createdSession;
  });

  return {
    credential,
    displayId: session.id,
    expiresAt: null,
    scope: session.scope
  };
}

export async function listPublicDisplayPairings(): Promise<PublicDisplayPairingStatus[]> {
  await expireDisplaySessions();

  const sessions = await prisma.sesi_public_display.findMany({
    orderBy: [
      { dipasangkan_pada: "desc" },
      { dibuat_pada: "desc" }
    ],
    select: {
      id: true,
      scope: true,
      status: true,
      dipasangkan_pada: true,
      berakhir_pada: true
    }
  });

  return sessions.map(serializePairing);
}

export async function disconnectPublicDisplay(displayId: string): Promise<void> {
  await expireDisplaySessions();

  await prisma.$transaction(async (tx) => {
    const result = await tx.sesi_public_display.updateMany({
      where: {
        id: displayId,
        status: { not: status_display.EXPIRED }
      },
      data: { status: status_display.DISCONNECTED }
    });

    if (result.count === 0) {
      throw new PublicDisplayAuthorizationError("expired");
    }

    await tx.public_display.updateMany({
      where: { display_id: displayId },
      data: {
        status_display: status_izin_display.TIDAK_AKTIF,
        audio_autoplay_blocked: null,
        audio_status_reported_at: null,
        updated_at: new Date()
      }
    });
  });

  lastSeenThrottleMap.delete(displayId);
}

/**
 * Lets the authenticated registration desk reactivate a display that it
 * intentionally disconnected. The display must verify its own credential
 * again before the session can return to Connected.
 */
export async function activatePublicDisplay(displayId: string): Promise<void> {
  await expireDisplaySessions();

  await prisma.$transaction(async (tx) => {
    // Validasi state sesi_public_display SEBELUM mengaktifkan kembali public_display
    const result = await tx.sesi_public_display.updateMany({
      where: {
        id: displayId,
        status: status_display.DISCONNECTED
      },
      data: { status: status_display.PAIRING }
    });

    if (result.count === 0) {
      throw new PublicDisplayAuthorizationError("expired");
    }

    await tx.public_display.updateMany({
      where: { display_id: displayId },
      data: {
        status_display: status_izin_display.AKTIF,
        updated_at: new Date()
      }
    });
  });

  lastSeenThrottleMap.delete(displayId);
}

/**
 * Ending a session irreversibly invalidates its credential. Expired is used for
 * revoked sessions as well, so a display always returns to Unpaired.
 */
export async function revokePublicDisplay(displayId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const result = await tx.sesi_public_display.updateMany({
      where: {
        id: displayId,
        status: { not: status_display.EXPIRED }
      },
      data: {
        credential_hash: null,
        dicabut_pada: new Date(),
        status: status_display.EXPIRED
      }
    });

    if (result.count === 0) {
      throw new PublicDisplayAuthorizationError("expired");
    }

    await tx.public_display.updateMany({
      where: { display_id: displayId },
      data: {
        status_display: status_izin_display.TIDAK_AKTIF,
        session_token_hash: null,
        session_paired_at: null,
        audio_autoplay_blocked: null,
        audio_status_reported_at: null,
        updated_at: new Date()
      }
    });
  });

  lastSeenThrottleMap.delete(displayId);
}

export async function getLatestCallSignalForScope(
  client: Prisma.TransactionClient | typeof prisma,
  scope: PublicDisplayScope,
  operationalDate: Date
): Promise<QueueCallSignal | null> {
  const allowedCategories = getCategoriesForScope(scope);

  const event = await client.event_sinkronisasi_antrean.findFirst({
    where: {
      antrean: { is: { tanggal_operasional: operationalDate } },
      jenis: { in: [jenis_event_antrean.DIPANGGIL, jenis_event_antrean.DIPANGGIL_ULANG] },
      kategori: { in: [...allowedCategories] as kategori_pelayanan_skrining[] },
    },
    orderBy: { versi: "desc" },
    select: {
      antrean: { select: { nomor_antrean: true } },
      kategori: true,
      versi: true,
    },
  });

  if (!event?.antrean || !event.kategori) {
    return null;
  }

  return {
    category: event.kategori as QueueCategory,
    queueNumber: event.antrean.nomor_antrean,
    version: event.versi.toString(),
  };
}

export async function getRecentCallSignalsForScope(
  client: Prisma.TransactionClient | typeof prisma,
  scope: PublicDisplayScope,
  operationalDate: Date,
  limit = 10,
): Promise<QueueCallSignal[]> {
  const allowedCategories = getCategoriesForScope(scope);

  const events = await client.event_sinkronisasi_antrean.findMany({
    where: {
      antrean: { is: { tanggal_operasional: operationalDate } },
      jenis: { in: [jenis_event_antrean.DIPANGGIL, jenis_event_antrean.DIPANGGIL_ULANG] },
      kategori: { in: [...allowedCategories] as kategori_pelayanan_skrining[] },
    },
    orderBy: { versi: "desc" },
    take: limit,
    select: {
      antrean: { select: { nomor_antrean: true } },
      kategori: true,
      versi: true,
    },
  });

  return events
    .filter((e) => e.antrean && e.kategori)
    .map((e) => ({
      category: e.kategori as QueueCategory,
      queueNumber: e.antrean!.nomor_antrean,
      version: e.versi.toString(),
    }));
}

export async function getPublicDisplayQueueSnapshot(input: {
  credential: string;
  displayId: string;
  autoplayBlocked?: boolean;
}): Promise<QueueSynchronizationSnapshot> {
  // Batasi panjang kredensial sebelum bcrypt.compare untuk mencegah beban CPU DoS
  if (
    typeof input.credential !== "string" ||
    input.credential.length === 0 ||
    input.credential.length > MAX_CREDENTIAL_LENGTH
  ) {
    throw new PublicDisplayAuthorizationError("invalid");
  }

  // 1. Validasi awal status izin pada tabel canonical public_display (§11.4, §11.7.1, §11.12)
  const displayRecord = await prisma.public_display.findUnique({
    where: { display_id: input.displayId }
  });

  if (displayRecord) {
    if (displayRecord.status_display === status_izin_display.TIDAK_AKTIF) {
      throw new PublicDisplayAuthorizationError("disconnected");
    }
    if (
      displayRecord.session_paired_at &&
      Date.now() - displayRecord.session_paired_at.getTime() >= DISPLAY_SESSION_DURATION_MS
    ) {
      await expireDisplaySessionsThrottled();
      throw new PublicDisplayAuthorizationError("expired");
    }
  }

  // 2. Validasi sesi aktif (JANGAN memicu tulis DB saat candidate === null untuk mencegah amplifikasi)
  const candidate = await prisma.sesi_public_display.findUnique({
    where: { id: input.displayId },
    select: {
      id: true,
      credential_hash: true,
      scope: true,
      status: true,
      berakhir_pada: true,
      dicabut_pada: true,
      dibuat_pada: true
    }
  });

  if (!candidate) {
    throw new PublicDisplayAuthorizationError("expired");
  }

  if (isExpired(candidate)) {
    await expireDisplaySessionsThrottled();
    throw new PublicDisplayAuthorizationError("expired");
  }

  if (candidate.status === status_display.DISCONNECTED) {
    throw new PublicDisplayAuthorizationError("disconnected");
  }

  // 3. Verifikasi token sesi hemat daya untuk sesi yang sudah CONNECTED:
  // Menghilangkan proses komparasi bcrypt.compare berat yang boros CPU setiap detik.
  if (candidate.status === status_display.CONNECTED) {
    if (displayRecord?.session_token_hash) {
      const isTokenValid = verifySessionToken(input.credential, displayRecord.session_token_hash);
      if (!isTokenValid) {
        // Kompatibilitas mundur: jika token hash masih format bcrypt warisan ($2...)
        if (
          displayRecord.session_token_hash.startsWith("$2") &&
          (await bcrypt.compare(input.credential, displayRecord.session_token_hash))
        ) {
          // Migrasi otomatis ke fast token hash (SHA-256)
          const fastTokenHash = hashSessionToken(input.credential);
          await prisma.public_display.updateMany({
            where: { display_id: input.displayId },
            data: { session_token_hash: fastTokenHash }
          });
        } else {
          throw new PublicDisplayAuthorizationError("invalid");
        }
      }
    } else {
      // Jika session_token_hash belum ada tetapi sesi CONNECTED, verifikasi sekali lalu simpan
      if (!candidate.credential_hash || !(await bcrypt.compare(input.credential, candidate.credential_hash))) {
        throw new PublicDisplayAuthorizationError("invalid");
      }
      const fastTokenHash = hashSessionToken(input.credential);
      await prisma.public_display.updateMany({
        where: { display_id: input.displayId },
        data: { session_token_hash: fastTokenHash }
      });
    }

    // 4. Throttle pencatatan last_seen_at (tiap 30 detik) dan simpan status autoplay secara hemat tulis:
    // tulis langsung jika nilai autoplay berubah / belum pernah tercatat, atau ikut pembaruan last_seen_at 30 detik.
    const hasAutoplayReport = typeof input.autoplayBlocked === "boolean";
    const lastSeenTime = Math.max(
      lastSeenThrottleMap.get(candidate.id) ?? 0,
      displayRecord?.last_seen_at?.getTime() ?? 0
    );
    const nowMs = Date.now();
    const shouldRefreshLastSeen = nowMs - lastSeenTime >= LAST_SEEN_THROTTLE_MS;
    const shouldWriteAutoplayStatus =
      hasAutoplayReport &&
      (displayRecord?.audio_autoplay_blocked !== input.autoplayBlocked ||
        displayRecord?.audio_status_reported_at === null ||
        displayRecord?.audio_status_reported_at === undefined);

    if (shouldRefreshLastSeen || shouldWriteAutoplayStatus) {
      const nowDate = new Date(nowMs);
      const updateData: Prisma.public_displayUpdateManyMutationInput = {
        last_seen_at: nowDate
      };

      if (hasAutoplayReport) {
        updateData.audio_autoplay_blocked = input.autoplayBlocked;
        updateData.audio_status_reported_at = nowDate;
      }

      setLastSeenThrottle(candidate.id, nowMs);
      await prisma.public_display.updateMany({
        where: { display_id: candidate.id },
        data: updateData
      });
    }

    // Mengambil snapshot antrean dan sinyal panggilan terbaru dalam satu transaksi
    // baca RepeatableRead agar version, isAudioMasterEnabled, isTvAudioEnabled, dan recentCalls selalu konsisten satu versi
    const categories = getCategoriesForScope(candidate.scope);
    const operationalDate = getOperationalDate();

    let readResult:
      | {
          snapshot: QueueSynchronizationSnapshot;
          recentCalls: QueueCallSignal[];
        }
      | undefined;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        readResult = await prisma.$transaction(
          async (tx) => {
            const [snapshotData, recentCallSignals] = await Promise.all([
              getQueueSynchronizationSnapshotInTransaction(tx, categories, {
                retainLastCalledForDisplay: true,
                skipEnsureOperationalDay: true,
              }),
              getRecentCallSignalsForScope(tx, candidate.scope, operationalDate),
            ]);

            return {
              snapshot: snapshotData,
              recentCalls: recentCallSignals,
            };
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 15000, maxWait: 15000 }
        );
        break;
      } catch (error) {
        const isSerializationError =
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
        if (!isSerializationError || attempt === 2) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)));
      }
    }

    const { snapshot, recentCalls } = readResult!;
    const isAudioMasterEnabled = snapshot.isAudioMasterEnabled !== false;
    const isTvAudioEnabled = snapshot.isTvAudioEnabled !== false;
    const isTvAudioAllowed = isAudioMasterEnabled && isTvAudioEnabled;
    const latestCall = recentCalls[0] ?? null;

    return {
      ...snapshot,
      isAudioMasterEnabled,
      isTvAudioEnabled,
      latestCall: isTvAudioAllowed ? latestCall : null,
      recentCalls: isTvAudioAllowed ? recentCalls : [],
    };
  }

  // 5. Inisialisasi koneksi awal (status PAIRING -> CONNECTED):
  // bcrypt.compare hanya dijalankan satu kali saat pairing awal diverifikasi.
  if (!candidate.credential_hash || !(await bcrypt.compare(input.credential, candidate.credential_hash))) {
    throw new PublicDisplayAuthorizationError("invalid");
  }

  const now = new Date();
  const pairedAt = now;
  const sessionTokenHash = hashSessionToken(input.credential);

  return prisma.$transaction(
    async (tx) => {
      const session = await tx.sesi_public_display.findUnique({
        where: { id: input.displayId }
      });

      if (!session || isExpired(session) || !session.credential_hash) {
        throw new PublicDisplayAuthorizationError("expired");
      }

      if (session.status === status_display.DISCONNECTED) {
        throw new PublicDisplayAuthorizationError("disconnected");
      }

      await tx.sesi_public_display.update({
        where: { id: session.id },
        data:
          session.berakhir_pada === null
            ? {
              berakhir_pada: new Date(pairedAt.getTime() + DISPLAY_SESSION_DURATION_MS),
              dipasangkan_pada: pairedAt,
              status: status_display.CONNECTED
            }
            : { status: status_display.CONNECTED }
      });

      await tx.public_display.updateMany({
        where: { display_id: session.id },
        data: {
          session_paired_at: pairedAt,
          session_token_hash: sessionTokenHash,
          last_seen_at: pairedAt,
          updated_at: pairedAt,
          ...(typeof input.autoplayBlocked === "boolean"
            ? {
                audio_autoplay_blocked: input.autoplayBlocked,
                audio_status_reported_at: pairedAt
              }
            : {})
        }
      });

      setLastSeenThrottle(session.id, pairedAt.getTime());

      const categories = getCategoriesForScope(session.scope);
      const operationalDate = getOperationalDate();
      const [snapshot, recentCalls] = await Promise.all([
        getQueueSynchronizationSnapshotInTransaction(tx, categories, { retainLastCalledForDisplay: true }),
        getRecentCallSignalsForScope(tx, session.scope, operationalDate),
      ]);

      const isAudioMasterEnabled = snapshot.isAudioMasterEnabled !== false;
      const isTvAudioEnabled = snapshot.isTvAudioEnabled !== false;
      const isTvAudioAllowed = isAudioMasterEnabled && isTvAudioEnabled;
      const latestCall = recentCalls[0] ?? null;

      return {
        ...snapshot,
        isAudioMasterEnabled,
        isTvAudioEnabled,
        latestCall: isTvAudioAllowed ? latestCall : null,
        recentCalls: isTvAudioAllowed ? recentCalls : [],
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000, maxWait: 15000 }
  );
}

/**
 * Mengambil record canonical public_display berdasarkan display_id (§11).
 */
export async function getPublicDisplayEntity(displayId: string) {
  return prisma.public_display.findUnique({
    where: { display_id: displayId }
  });
}
