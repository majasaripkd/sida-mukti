"use client";

import { useCallback, useEffect } from "react";

import { MenuPage } from "@/components/menu-page";
import { useRegisterHeaderSync } from "@/components/header-sync-provider";
import { type QueueDashboardSynchronizationSnapshot } from "@/types/queue";
import { PendaftaranStatCards } from "@/components/pendaftaran/pendaftaran-stat-cards";
import { KartuRincianAntrean } from "@/components/pendaftaran/kartu-rincian-antrean";
import { GrafikTrenAntrean } from "@/components/pendaftaran/grafik-tren-antrean";
import { PendaftaranOperationalCards } from "@/components/pendaftaran/pendaftaran-operational-cards";
import { useQueueAudioSync } from "@/hooks/use-queue-audio-sync";
import { useDeskAudio } from "@/hooks/use-desk-audio";
import { setMasterAudioLocalState } from "@/hooks/use-master-audio";
import { setTvAudioEnabled } from "@/hooks/use-tv-audio";
import { useVersionedPolling } from "./use-versioned-polling";
import { usePendaftaranSync } from "@/components/pendaftaran/pendaftaran-sync-provider";
import { fetchClient } from "@/lib/fetch-client";

async function fetchDashboardSnapshot(signal: AbortSignal): Promise<QueueDashboardSynchronizationSnapshot> {
  const response = await fetchClient("/api/queue/snapshot", {
    cache: "no-store",
    credentials: "same-origin",
    retries: 0,
    timeoutMs: 10_000,
    errorContext: "QueueDashboardSync.snapshot",
    signal
  });

  if (!response.ok) {
    throw new Error(`Queue synchronization failed with status ${response.status}.`);
  }

  return (await response.json()) as QueueDashboardSynchronizationSnapshot;
}

export function QueueDashboardSync() {
  const contextPolling = usePendaftaranSync();
  const [isDeskAudioEnabled] = useDeskAudio();

  const fetchSnapshot = useCallback(fetchDashboardSnapshot, []);
  const fallbackPolling = useVersionedPolling({
    enabled: !contextPolling,
    fetchSnapshot,
    cacheKey: "queue:dashboard-snapshot"
  });

  const { data, error, isLoading, isOnline, isReconnecting, refresh, lastSyncTime } =
    contextPolling ?? fallbackPolling;

  useEffect(() => {
    if (!contextPolling && typeof data?.isAudioMasterEnabled === "boolean") {
      setMasterAudioLocalState(data.isAudioMasterEnabled, { isRemoteSync: true });
    }
  }, [contextPolling, data?.isAudioMasterEnabled]);

  useEffect(() => {
    if (!contextPolling && typeof data?.isTvAudioEnabled === "boolean") {
      setTvAudioEnabled(data.isTvAudioEnabled, { isRemoteSync: true });
    }
  }, [contextPolling, data?.isTvAudioEnabled]);

  const isAudioMasterAllowed = data?.isAudioMasterEnabled !== false;
  const isFallbackAudioReady =
    !contextPolling && Boolean(data) && isDeskAudioEnabled && isAudioMasterAllowed;

  useQueueAudioSync(
    isFallbackAudioReady ? (data?.latestCall ?? null) : null,
    isFallbackAudioReady ? (data?.recentCalls ?? null) : null,
    { isReady: isFallbackAudioReady },
  );

  const connectionText = !isOnline
    ? "Terputus — akan menyinkronkan ulang ketika jaringan kembali."
    : isReconnecting
      ? "Menyambungkan ulang dan merekonsiliasi state backend…"
      : "Tersinkron dengan state backend terbaru secara real-time.";

  useRegisterHeaderSync({
    buttonId: "btn-manual-sync",
    connectionText,
    isLoading,
    isOnline,
    isReconnecting,
    lastSyncTime,
    onRefresh: refresh,
  });

  return (
    <MenuPage title="Dashboard">
      <div className="space-y-6">
        {error && !data ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
            State antrean belum dapat dimuat. Sistem akan mencoba kembali secara otomatis.
          </div>
        ) : null}

        {/* ─── 4 STAT CARD OPERASIONAL ANTREAN (§4) ─── */}
        <PendaftaranStatCards statCards={data?.statCards} isLoading={!data && isLoading} />

        {/* ─── KARTU RINCIAN ANTREAN KLUSTER 2 & 3 (§5) ─── */}
        <KartuRincianAntrean
          categories={data?.categories}
          kluster2Operational={data?.kluster2Operational}
          kluster3Operational={data?.kluster3Operational}
          isLoading={!data && isLoading}
        />

        {/* ─── GRAFIK TREN ANTREAN (§6) ─── */}
        <GrafikTrenAntrean trendData={data?.trendAntrean} isLoading={!data && isLoading} />

        {/* ─── KARTU OPERASIONAL TAMBAHAN MEJA PENDAFTARAN ─── */}
        <PendaftaranOperationalCards
          kluster2Operational={data?.kluster2Operational}
          kluster3Operational={data?.kluster3Operational}
          isAudioMasterEnabled={data?.isAudioMasterEnabled}
          isTvAudioEnabled={data?.isTvAudioEnabled}
          isLoading={!data && isLoading}
        />
      </div>
    </MenuPage>
  );
}
