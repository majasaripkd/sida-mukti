"use client";

import React, { useState, useCallback } from "react";
import { MapPin } from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { useRegisterHeaderSync } from "@/components/header-sync-provider";
import { revealStyle } from "@/components/ui/stagger";
import {
  KelolaWilayahModal,
  type WilayahSyncState,
} from "./kelola-wilayah-modal";

interface WilayahContainerProps {
  title?: string;
}

export function WilayahContainer({
  title = "Wilayah RT/RW",
}: Readonly<WilayahContainerProps>) {
  const [refreshKey, setRefreshKey] = useState(0);
  const [syncState, setSyncState] = useState<WilayahSyncState>({
    isLoading: false,
    isOnline: true,
    lastSyncTime: "",
  });

  const handleManualSync = useCallback(() => {
    setRefreshKey((prev) => prev + 1);
  }, []);

  const handleSyncStateChange = useCallback((next: WilayahSyncState) => {
    setSyncState((prev) => {
      if (
        prev.isLoading === next.isLoading &&
        prev.isOnline === next.isOnline &&
        prev.lastSyncTime === next.lastSyncTime
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  const connectionText = syncState.isOnline
    ? "Tersinkron dengan data wilayah RT/RW terbaru."
    : "Terputus — Menyambungkan ulang...";

  useRegisterHeaderSync({
    buttonId: "btn-manual-sync-wilayah",
    connectionText,
    isLoading: syncState.isLoading,
    isOnline: syncState.isOnline,
    lastSyncTime: syncState.lastSyncTime,
    onRefresh: handleManualSync,
  });

  return (
    <MenuPage title={title}>
      <div className="flex flex-col space-y-4 sm:space-y-5">
        {/* ── Header Judul & Keterangan Ringkas ── */}
        <div
          style={revealStyle(0)}
          className="op-reveal flex items-center gap-3 rounded-2xl border border-gray-100/90 bg-white px-4 py-3 shadow-sm"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-green-100 bg-green-50 text-green-700">
            <MapPin className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-gray-900 leading-tight">
              Wilayah RT/RW
            </h2>
            <p className="mt-0.5 text-[11px] sm:text-xs text-gray-500 leading-snug">
              Tambah, nonaktifkan, atau kelola wilayah RT/RW desa secara dinamis dengan perlindungan data historis.
            </p>
          </div>
        </div>

        {/* ── Konten Kelola RT/RW dalam Mode Halaman Penuh ── */}
        <KelolaWilayahModal
          variant="page"
          isOpen={true}
          refreshKey={refreshKey}
          onSyncStateChange={handleSyncStateChange}
        />
      </div>
    </MenuPage>
  );
}
