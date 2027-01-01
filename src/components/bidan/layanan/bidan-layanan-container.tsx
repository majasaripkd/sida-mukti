'use client';

import { useState } from "react";
import { TabNavigation, type TabNavigationItem } from "@/components/tab-navigation";
import { LayananKesehatanTab } from "./layanan-kesehatan-tab";
import { JadwalPosyanduTab } from "./jadwal-posyandu-tab";
import { DokumentasiTab } from "./dokumentasi-tab";

/**
 * 3 (tiga) Tab Canonical Modul Bidan – Menu Layanan:
 * 1. Layanan Kesehatan
 * 2. Jadwal Posyandu
 * 3. Dokumentasi
 *
 * Sesuai Dokumen Spesifik §1.1 dan _Global/01.md §14.4.
 */
export const LAYANAN_TABS: readonly TabNavigationItem[] = [
  { id: "layanan-kesehatan", label: "Layanan Kesehatan" },
  { id: "jadwal-posyandu", label: "Jadwal Posyandu" },
  { id: "dokumentasi", label: "Dokumentasi" },
] as const;

export type LayananTabId = (typeof LAYANAN_TABS)[number]["id"];

export interface BidanLayananContainerProps {
  /** Tab awal saat mode tidak terkontrol (default: "layanan-kesehatan"). */
  initialTab?: LayananTabId;
  /** Tab aktif saat mode terkontrol oleh rute submenu. */
  activeTab?: LayananTabId;
  /** Sembunyikan bar tab horizontal saat dirender sebagai halaman submenu. */
  hideTabBar?: boolean;
}

/**
 * BidanLayananContainer — Container Antarmuka Menu Layanan
 *
 * - Mendukung mode terpadu berbasis Tab maupun mode halaman submenu langsung
 *   melalui props opsional `initialTab`, `activeTab`, dan `hideTabBar`.
 * - Default tetap merender tab pertama ("layanan-kesehatan") dengan bar tab terlihat.
 */
export function BidanLayananContainer(
  props: Readonly<BidanLayananContainerProps>
) {
  const {
    initialTab = "layanan-kesehatan",
    activeTab: controlledActiveTab,
    hideTabBar = false,
  } = props;
  // Tab pertama ("layanan-kesehatan") aktif secara default per _Global/03.md §5.6
  const [internalActiveTab, setInternalActiveTab] = useState<LayananTabId>(initialTab);
  const activeTab = controlledActiveTab ?? internalActiveTab;

  return (
    <div className="space-y-6">
      {/* Navigasi Tingkat Kedua (§5.4) — disembunyikan bila dirender sebagai submenu */}
      {!hideTabBar && (
        <TabNavigation
          activeTab={activeTab}
          label="Navigasi Menu Layanan"
          onTabChange={(id) => setInternalActiveTab(id as LayananTabId)}
          tabs={LAYANAN_TABS}
        />
      )}

      {/* Konten Halaman Berbasis Tab / Submenu */}
      <div className="min-h-[400px]">
        <div key={activeTab}>
          {/* TAB 1: LAYANAN KESEHATAN */}
          {activeTab === "layanan-kesehatan" && (
            <LayananKesehatanTab showMenuHeader={hideTabBar} />
          )}

          {/* TAB 2: JADWAL POSYANDU */}
          {activeTab === "jadwal-posyandu" && (
            <JadwalPosyanduTab showMenuHeader={hideTabBar} />
          )}

          {/* TAB 3: DOKUMENTASI (§4) */}
          {activeTab === "dokumentasi" && (
            <DokumentasiTab showMenuHeader={hideTabBar} />
          )}
        </div>
      </div>
    </div>
  );
}
