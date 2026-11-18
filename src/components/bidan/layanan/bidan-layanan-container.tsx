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

/**
 * BidanLayananContainer — Container Antarmuka Terpadu (Single Page) Menu Layanan
 *
 * - Menggunakan antarmuka berbasis navigasi Tab (Tabbed Interface) (§1.1).
 * - Seluruh fungsi diakses dalam satu halaman terpadu (single page) (§1.1).
 * - Navigasi Tingkat Kedua diletakkan di bagian atas body di bawah Top Header (_Global/03.md §5.4).
 * - Active tab highlight hijau daun segar (_Global/03.md §4.1).
 * - Render tab pertama ("layanan-kesehatan") secara default (_Global/03.md §5.6).
 * - Menggunakan Micro-interactions dan Slide + Fade (op-slide-fade) (_Global/03.md §19.2).
 */
export function BidanLayananContainer() {
  // Tab pertama ("layanan-kesehatan") aktif secara default per _Global/03.md §5.6
  const [activeTab, setActiveTab] = useState<LayananTabId>("layanan-kesehatan");

  return (
    <div className="space-y-6">
      {/* Navigasi Tingkat Kedua (§5.4) */}
      <TabNavigation
        activeTab={activeTab}
        label="Navigasi Menu Layanan"
        onTabChange={(id) => setActiveTab(id as LayananTabId)}
        tabs={LAYANAN_TABS}
      />

      {/* Konten Halaman Terpadu Berbasis TabPanel */}
      <div className="min-h-[400px]">
        <div key={activeTab} className="op-slide-fade">
          {/* TAB 1: LAYANAN KESEHATAN */}
          {activeTab === "layanan-kesehatan" && <LayananKesehatanTab />}

          {/* TAB 2: JADWAL POSYANDU */}
          {activeTab === "jadwal-posyandu" && <JadwalPosyanduTab />}

          {/* TAB 3: DOKUMENTASI (§4) */}
          {activeTab === "dokumentasi" && <DokumentasiTab />}
        </div>
      </div>
    </div>
  );
}
