"use client";

import { useCallback, useState } from "react";

import { MenuPage } from "@/components/menu-page";
import { CollapsibleStatSection } from "./collapsible-stat-section";
import { DashboardSyncControl } from "./dashboard-sync-control";
import { KlusterTigaStatCards } from "./kluster-tiga-stat-cards";
import { QueueDeskPanel } from "./queue-desk-panel";
import { useClusterDeskSync } from "./cluster-desk-provider";

export function KlusterTigaDashboardSync({
  pesanNotifikasi,
}: Readonly<{
  pesanNotifikasi?: string;
}> = {}) {
  const [manualSyncTrigger, setManualSyncTrigger] = useState(0);

  // Gunakan data dari ClusterDeskProvider yang sudah dipasang di layout,
  // sehingga polling tetap hidup saat berpindah menu tanpa duplikasi request.
  const sync = useClusterDeskSync();
  const { data, error, isLoading, isOnline, isReconnecting, refresh, lastSyncTime } = sync ?? {
    data: null,
    error: null,
    isLoading: true,
    isOnline: true,
    isReconnecting: false,
    refresh: () => undefined,
    lastSyncTime: undefined,
  };

  const handleManualRefresh = useCallback(() => {
    refresh();
    setManualSyncTrigger((prev) => prev + 1);
  }, [refresh]);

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
          buttonId="btn-manual-sync-k3"
          connectionText={connectionText}
          isLoading={isLoading}
          isOnline={isOnline}
          isReconnecting={isReconnecting}
          onRefresh={handleManualRefresh}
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
        {pesanNotifikasi ? (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
            {pesanNotifikasi}
          </p>
        ) : null}

        {error && !data ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
            State antrean belum dapat dimuat. Sistem akan mencoba kembali secara otomatis.
          </div>
        ) : null}

        {/* ─── 4 STAT CARD DASHBOARD MEJA KLUSTER 3 (§3) ─── */}
        <CollapsibleStatSection>
          <KlusterTigaStatCards statCards={data?.kluster3StatCards} />
        </CollapsibleStatSection>

        {/* ─── CARD VIEW ANTREAN HARI INI DI BAWAH STAT CARD (§4) ─── */}
        <QueueDeskPanel category="KLUSTER_3" syncVersion={data?.version} manualSyncTrigger={manualSyncTrigger} />
      </div>
    </MenuPage>
  );
}
