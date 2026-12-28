"use client";

import React, { useState, useCallback } from "react";
import { MapPin } from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { useRegisterHeaderSync } from "@/components/header-sync-provider";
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
        <MenuHeaderCard
          icon={MapPin}
          title="Wilayah RT/RW"
          description="Tambah, nonaktifkan, atau kelola wilayah RT/RW desa secara dinamis dengan perlindungan data historis."
        />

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
