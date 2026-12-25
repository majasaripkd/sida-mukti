"use client";

import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";

import { MenuPage } from "@/components/menu-page";
import { useRegisterHeaderSync } from "@/components/header-sync-provider";
import { KlusterDuaStatCards } from "./kluster-dua-stat-cards";
import {
  KlusterActiveAndStatusCard,
  KlusterFollowUpCard,
  KlusterTrendChartCard,
} from "./kluster-dashboard-cards";
import { KlusterDuaInsightsCard } from "./kluster-dua-insights";
import { useClusterDeskSync } from "./cluster-desk-provider";

function clearNotificationQueryParam() {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("notifikasi")) return;

    url.searchParams.delete("notifikasi");
    const nextSearch = url.searchParams.toString();
    const nextUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ""}${url.hash}`;
    window.history.replaceState(window.history.state, "", nextUrl);
  } catch {
    // Abaikan jika browser membatasi manipulasi history API
  }
}

export function KlusterDuaDashboardSync({
  pesanNotifikasi,
}: Readonly<{
  pesanNotifikasi?: string;
}> = {}) {
  const [activeNotification, setActiveNotification] = useState<string | undefined>(pesanNotifikasi);

  useEffect(() => {
    if (pesanNotifikasi) {
      setActiveNotification(pesanNotifikasi);
    }
  }, [pesanNotifikasi]);

  useEffect(() => {
    clearNotificationQueryParam();
  }, [pesanNotifikasi]);

  const handleDismissNotification = useCallback(() => {
    setActiveNotification(undefined);
    clearNotificationQueryParam();
  }, []);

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

  const connectionText = !isOnline
    ? "Terputus — akan menyinkronkan ulang ketika jaringan kembali."
    : isReconnecting
      ? "Menyambungkan ulang dan merekonsiliasi state backend…"
      : "Tersinkron dengan state backend terbaru secara real-time.";

  useRegisterHeaderSync({
    buttonId: "btn-manual-sync-k2",
    connectionText,
    isLoading,
    isOnline,
    isReconnecting,
    lastSyncTime,
    onRefresh: refresh,
  });

  const isInitialLoading = !data && isLoading;

  return (
    <MenuPage title="Dashboard">
      <div className="space-y-6">
        {activeNotification ? (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive"
          >
            <p className="flex-1 leading-relaxed">{activeNotification}</p>
            <button
              type="button"
              onClick={handleDismissNotification}
              aria-label="Tutup notifikasi"
              title="Tutup"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-destructive/80 transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {error && !data ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
            State antrean belum dapat dimuat. Sistem akan mencoba kembali secara otomatis.
          </div>
        ) : null}

        {/* ─── BARIS 1: 4 STAT CARD DASHBOARD MEJA KLUSTER 2 ─── */}
        <KlusterDuaStatCards statCards={data?.kluster2StatCards} isLoading={isInitialLoading} />

        {/* ─── BARIS 2: SESI AKTIF / STATUS ANTREAN & DAFTAR TINDAK LANJUT ─── */}
        <section
          aria-label="Status operasional dan tindak lanjut Kluster 2"
          className="grid grid-cols-1 gap-5 lg:grid-cols-2"
        >
          <KlusterActiveAndStatusCard
            category="KLUSTER_2"
            operational={data?.kluster2Operational}
            isLoading={isInitialLoading}
          />
          <KlusterFollowUpCard
            category="KLUSTER_2"
            operational={data?.kluster2Operational}
            isLoading={isInitialLoading}
          />
        </section>

        {/* ─── BARIS 3: TREN KUNJUNGAN & RINGKASAN KLINIS K2 ─── */}
        <section
          aria-label="Tren kunjungan dan ringkasan klinis Kluster 2"
          className="grid grid-cols-1 gap-5 lg:grid-cols-2"
        >
          <KlusterTrendChartCard
            category="KLUSTER_2"
            trendData={data?.trendAntrean}
            isLoading={isInitialLoading}
          />
          <KlusterDuaInsightsCard
            insights={data?.kluster2Insights}
            isLoading={isInitialLoading}
          />
        </section>
      </div>
    </MenuPage>
  );
}
