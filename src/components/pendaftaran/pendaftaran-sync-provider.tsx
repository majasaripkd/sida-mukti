"use client";

import { createContext, useContext, useEffect, useCallback, type ReactNode } from "react";
import { type QueueDashboardSynchronizationSnapshot } from "@/types/queue";
import { useVersionedPolling, type VersionedPollingState } from "@/components/queue/use-versioned-polling";
import { useQueueAudioSync } from "@/hooks/use-queue-audio-sync";
import { useDeskAudio } from "@/hooks/use-desk-audio";
import { setMasterAudioLocalState } from "@/hooks/use-master-audio";
import { getAudioManager } from "@/lib/audio-manager";
import { fetchClient } from "@/lib/fetch-client";

async function fetchDashboardSnapshot(signal: AbortSignal): Promise<QueueDashboardSynchronizationSnapshot> {
  const response = await fetchClient("/api/queue/snapshot", {
    cache: "no-store",
    credentials: "same-origin",
    retries: 0,
    timeoutMs: 10_000,
    errorContext: "PendaftaranSyncProvider.snapshot",
    signal,
  });

  if (!response.ok) {
    throw new Error(`Queue synchronization failed with status ${response.status}.`);
  }

  return (await response.json()) as QueueDashboardSynchronizationSnapshot;
}

const PendaftaranSyncContext = createContext<VersionedPollingState<QueueDashboardSynchronizationSnapshot> | null>(null);

export function usePendaftaranSync(): VersionedPollingState<QueueDashboardSynchronizationSnapshot> | null {
  return useContext(PendaftaranSyncContext);
}

/**
 * PendaftaranSyncProvider — Provider sinkronisasi antrean & audio terpusat untuk modul Meja Pendaftaran.
 *
 * Dipasang pada MejaPendaftaranLayout agar proses polling dan pendengaran sinyal audio panggilan
 * antrean tetap hidup dan konsisten di seluruh menu (Dashboard, Pendaftaran, Riwayat Pendaftaran),
 * tanpa mengalami pembatalan, pemutusan koneksi, atau resetting baseline audio saat berpindah menu.
 */
export function PendaftaranSyncProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [isDeskAudioEnabled] = useDeskAudio();

  const fetchSnapshot = useCallback(fetchDashboardSnapshot, []);
  const polling = useVersionedPolling({
    enabled: true,
    fetchSnapshot,
    cacheKey: "queue:dashboard-snapshot",
  });

  const { data } = polling;

  useEffect(() => {
    if (typeof data?.isAudioMasterEnabled === "boolean") {
      setMasterAudioLocalState(data.isAudioMasterEnabled, { isRemoteSync: true });
    }
  }, [data?.isAudioMasterEnabled]);

  const isAudioMasterAllowed = data?.isAudioMasterEnabled !== false;
  const isAudioReady = Boolean(data) && isDeskAudioEnabled && isAudioMasterAllowed;

  // Efek aktivasi AudioManager saat status Audio Meja aktif
  useEffect(() => {
    const manager = getAudioManager();
    manager.init();
    if (isDeskAudioEnabled && isAudioMasterAllowed) {
      manager.setAudioEnabled(true);
    } else {
      manager.setAudioEnabled(false);
    }
  }, [isDeskAudioEnabled, isAudioMasterAllowed]);

  // Membuka pembatasan autoplay browser pada interaksi pengguna di meja pendaftaran
  useEffect(() => {
    const unlockAudio = () => {
      const manager = getAudioManager();
      manager.init();
      void manager.unlockAudio(true);
    };

    window.addEventListener("click", unlockAudio);
    window.addEventListener("keydown", unlockAudio);
    window.addEventListener("touchstart", unlockAudio);

    return () => {
      window.removeEventListener("click", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
      window.removeEventListener("touchstart", unlockAudio);
    };
  }, []);

  useQueueAudioSync(
    isAudioReady ? (data?.latestCall ?? null) : null,
    isAudioReady ? (data?.recentCalls ?? null) : null,
    { isReady: isAudioReady },
  );

  return (
    <PendaftaranSyncContext.Provider value={polling}>
      {children}
    </PendaftaranSyncContext.Provider>
  );
}

