"use client";

import { useCallback, useEffect } from "react";

import { MenuPage } from "@/components/menu-page";
import { type QueueDashboardSynchronizationSnapshot } from "@/types/queue";
import { PendaftaranStatCards } from "@/components/pendaftaran/pendaftaran-stat-cards";
import { KartuRincianAntrean } from "@/components/pendaftaran/kartu-rincian-antrean";
import { GrafikTrenAntrean } from "@/components/pendaftaran/grafik-tren-antrean";
import { useQueueAudioSync } from "@/hooks/use-queue-audio-sync";
import { useDeskAudio } from "@/hooks/use-desk-audio";
import { setMasterAudioLocalState } from "@/hooks/use-master-audio";
import { CollapsibleStatSection } from "./collapsible-stat-section";
import { DashboardSyncControl } from "./dashboard-sync-control";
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

  return (
    <MenuPage
      title="Dashboard"
      titleSuffix={
        <DashboardSyncControl
          buttonId="btn-manual-sync"
          connectionText={connectionText}
          isLoading={isLoading}
          isOnline={isOnline}
          isReconnecting={isReconnecting}
          onRefresh={refresh}
          suffixText={
            lastSyncTime ? (
              <span>
                • <span className="hidden sm:inline">Diperbarui: </span>
                {lastSyncTime} WIB
              </span>
            ) : undefined
          }
        />
      }
    >
      <div className="space-y-6">
        {error && !data ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
            State antrean belum dapat dimuat. Sistem akan mencoba kembali secara otomatis.
          </div>
        ) : null}

        {/* ─── 4 STAT CARD OPERASIONAL ANTREAN (§4) ─── */}
        <CollapsibleStatSection>
          <PendaftaranStatCards statCards={data?.statCards} isLoading={!data && isLoading} />
        </CollapsibleStatSection>

        {/* ─── KARTU RINCIAN ANTREAN KLUSTER 2 & 3 (§5) ─── */}
        <KartuRincianAntrean categories={data?.categories} isLoading={!data && isLoading} />

        {/* ─── GRAFIK TREN ANTREAN (§6) ─── */}
        <GrafikTrenAntrean trendData={data?.trendAntrean} isLoading={!data && isLoading} />
      </div>
    </MenuPage>
  );
}
