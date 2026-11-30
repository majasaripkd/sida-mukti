"use client";

import { createContext, useCallback, useContext, type ReactNode } from "react";
import { type QueueDashboardSynchronizationSnapshot, type QueueCategory } from "@/types/queue";
import { useVersionedPolling, type VersionedPollingState } from "./use-versioned-polling";
import { fetchClient } from "@/lib/fetch-client";

/**
 * ClusterDeskContext — Context sinkronisasi antrean untuk Meja Kluster 2 & Kluster 3.
 *
 * Dipasang pada layout kluster agar state polling antrean (termasuk `activeQueueId`)
 * tetap hidup dan konsisten di seluruh menu (Dashboard, Form Skrining, Riwayat Skrining)
 * tanpa dibatalkan saat berpindah halaman.
 *
 * Ketika kader menekan tombol "Panggil Warga", polling akan mengambil snapshot terbaru
 * dalam rentang 2 detik, dan `activeQueueId` pada kategori yang bersangkutan langsung
 * ter-update — menyebabkan menu "Form Skrining" di navigasi berubah dari disabled menjadi
 * aktif secara otomatis tanpa perlu reload halaman.
 */

async function fetchDashboardSnapshot(signal: AbortSignal): Promise<QueueDashboardSynchronizationSnapshot> {
  const response = await fetchClient("/api/queue/snapshot", {
    cache: "no-store",
    credentials: "same-origin",
    retries: 0,
    timeoutMs: 10_000,
    errorContext: "ClusterDeskProvider.snapshot",
    signal,
  });

  if (!response.ok) {
    throw new Error(`Queue synchronization failed with status ${response.status}.`);
  }

  return (await response.json()) as QueueDashboardSynchronizationSnapshot;
}

const ClusterDeskContext = createContext<VersionedPollingState<QueueDashboardSynchronizationSnapshot> | null>(null);

export function useClusterDeskSync(): VersionedPollingState<QueueDashboardSynchronizationSnapshot> | null {
  return useContext(ClusterDeskContext);
}

/**
 * Mengambil `activeQueueId` untuk kategori kluster tertentu dari data snapshot.
 * Mengembalikan null jika tidak ada antrean aktif (DIPANGGIL / SEDANG_DIPERIKSA).
 */
export function useActiveQueueId(category: QueueCategory): string | null {
  const sync = useClusterDeskSync();
  if (!sync?.data) return null;
  const cat = sync.data.categories.find((c) => c.category === category);
  return cat?.activeQueueId ?? null;
}

export function ClusterDeskProvider({
  children,
  cacheKey,
}: Readonly<{ children: ReactNode; cacheKey: string }>) {
  const fetchSnapshot = useCallback(fetchDashboardSnapshot, []);
  const polling = useVersionedPolling({
    enabled: true,
    fetchSnapshot,
    cacheKey,
  });

  return (
    <ClusterDeskContext.Provider value={polling}>
      {children}
    </ClusterDeskContext.Provider>
  );
}

