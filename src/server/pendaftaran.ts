import "server-only";

import prisma from "@/lib/prisma";
import { recallOperationalQueue } from "@/server/queue";

export interface PanggilUlangInput {
  riwayatPendaftaranId: number;
}

/**
 * Compatibility boundary for callers that still identify a queue by
 * riwayat_pendaftaran.id. The state transition is delegated to the operational
 * queue service so the registration record and public queue state cannot drift.
 */
export async function panggilUlangAntrean(
  input: PanggilUlangInput,
): Promise<{ id: number; status_antrean: string }> {
  const queue = await prisma.antrean.findUnique({
    where: { riwayat_pendaftaran_id: input.riwayatPendaftaranId },
    select: { id: true, riwayat_pendaftaran_id: true },
  });
  if (!queue || queue.riwayat_pendaftaran_id === null) {
    throw new Error("Antrean pendaftaran tidak ditemukan.");
  }

  await recallOperationalQueue(queue.id);
  return { id: queue.riwayat_pendaftaran_id, status_antrean: "MENUNGGU" };
}