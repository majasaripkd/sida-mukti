"use client";

import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";

import { MenuPage } from "@/components/menu-page";
import { useRegisterHeaderSync } from "@/components/header-sync-provider";
import type { QueueCategory } from "@/types/queue";
import { QueueDeskPanel } from "./queue-desk-panel";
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

export function KlusterAntreanSync({
  category,
  pesanNotifikasi,
}: Readonly<{
  category: QueueCategory;
  pesanNotifikasi?: string;
}>) {
  const [manualSyncTrigger, setManualSyncTrigger] = useState(0);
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

  // Menggunakan ClusterDeskProvider di layout agar polling & status menu Form Skrining tetap hidup.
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

  useRegisterHeaderSync({
    buttonId:
      category === "KLUSTER_2"
        ? "btn-manual-sync-k2-antrean"
        : "btn-manual-sync-k3-antrean",
    connectionText,
    isLoading,
    isOnline,
    isReconnecting,
    lastSyncTime,
    onRefresh: handleManualRefresh,
  });

  return (
    <MenuPage title="Antrean">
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
          <div
            className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive"
            role="alert"
          >
            State antrean belum dapat dimuat. Sistem akan mencoba kembali secara otomatis.
          </div>
        ) : null}

        <QueueDeskPanel
          category={category}
          syncVersion={data?.version}
          manualSyncTrigger={manualSyncTrigger}
        />
      </div>
    </MenuPage>
  );
}
