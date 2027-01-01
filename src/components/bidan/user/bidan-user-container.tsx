"use client";

import React, { useState } from "react";
import { TabNavigation, type TabNavigationItem } from "@/components/tab-navigation";
import { DataKaderTab } from "./data-kader-tab";
import { StrukturOrganisasiTab } from "./struktur-organisasi-tab";
import { RollingTugasTab } from "./rolling-tugas-tab";
import { AccountTab } from "./account-tab";
import { ProfileTab } from "./profile-tab";
import { LogAktivitasTab } from "./log-aktivitas-tab";
import type { KaderWithDerived } from "@/server/kader";
import type { KelompokOrganisasiGroup } from "@/server/struktur-organisasi";

import type {
  ArsipFormasiGroupedResult,
  PenugasanKaderItem,
} from "@/server/penugasan";
import type { AkunModulItem } from "@/lib/validations/account";
import type { BidanWithDerived } from "@/server/bidan-profile";
import type { PaginatedLogResult } from "@/server/log-aktivitas";

/**
 * 6 Tab Modul Bidan – Menu User (revisi.md Bagian C):
 * 1. Data Kader
 * 2. Struktur Organisasi
 * 3. Rolling Tugas
 * 4. Account
 * 5. Profile
 * 6. Log Aktivitas
 */
export const USER_TABS: readonly TabNavigationItem[] = [
  { id: "data-kader", label: "Data Kader" },
  { id: "struktur-organisasi", label: "Struktur Organisasi" },
  { id: "rolling-tugas", label: "Rolling Tugas" },
  { id: "account", label: "Account" },
  { id: "profile", label: "Profile" },
  { id: "log-aktivitas", label: "Log Aktivitas" },
] as const;

export type UserTabId = (typeof USER_TABS)[number]["id"];

interface BidanUserContainerProps {
  initialKaderList: KaderWithDerived[];
  initialPkdGroups?: KelompokOrganisasiGroup[];
  initialFkdGroups?: KelompokOrganisasiGroup[];
  initialFormasi?: PenugasanKaderItem[];
  initialArsip?: ArsipFormasiGroupedResult | null;
  initialAkunList?: AkunModulItem[];
  initialBidanProfile?: BidanWithDerived | null;
  initialLogResult?: PaginatedLogResult;
  /** Tab awal saat mode tidak terkontrol (default: "data-kader"). */
  initialTab?: UserTabId;
  /** Tab aktif saat mode terkontrol oleh rute submenu. */
  activeTab?: UserTabId;
  /** Sembunyikan bar tab horizontal saat dirender sebagai halaman submenu. */
  hideTabBar?: boolean;
}

const EMPTY_STRUKTUR_GROUPS: KelompokOrganisasiGroup[] = [];
const EMPTY_FORMASI: PenugasanKaderItem[] = [];
const EMPTY_AKUN_LIST: AkunModulItem[] = [];

/**
 * BidanUserContainer — Container Antarmuka Menu User
 * Mendukung mode terpadu berbasis Tab maupun mode halaman submenu langsung.
 */
export function BidanUserContainer({
  initialKaderList,
  initialPkdGroups = EMPTY_STRUKTUR_GROUPS,
  initialFkdGroups = EMPTY_STRUKTUR_GROUPS,
  initialFormasi = EMPTY_FORMASI,
  initialArsip,
  initialAkunList = EMPTY_AKUN_LIST,
  initialBidanProfile = null,
  initialLogResult,
  initialTab = "data-kader",
  activeTab: controlledActiveTab,
  hideTabBar = false,
}: BidanUserContainerProps) {
  // Tab pertama ("data-kader") aktif secara default
  const [internalActiveTab, setInternalActiveTab] = useState<UserTabId>(initialTab);
  const activeTab = controlledActiveTab ?? internalActiveTab;

  return (
    <div className="space-y-6">
      {/* Navigasi Tingkat Kedua — disembunyikan bila dirender sebagai submenu */}
      {!hideTabBar && (
        <TabNavigation
          activeTab={activeTab}
          label="Navigasi Menu User"
          onTabChange={(id) => setInternalActiveTab(id as UserTabId)}
          tabs={USER_TABS}
        />
      )}

      {/* Konten Halaman Terpadu Berbasis TabPanel */}
      <div className="min-h-[400px]">
        <div key={activeTab}>
          {/* TAB 1: DATA KADER */}
          {activeTab === "data-kader" && (
            <DataKaderTab
              initialKaderList={initialKaderList}
              showMenuHeader={hideTabBar}
            />
          )}

          {/* TAB 2: STRUKTUR ORGANISASI (revisi.md Bagian C) */}
          {activeTab === "struktur-organisasi" && (
            <StrukturOrganisasiTab
              initialPkdGroups={initialPkdGroups}
              initialFkdGroups={initialFkdGroups}
              bidanProfile={initialBidanProfile}
              showMenuHeader={hideTabBar}
            />
          )}

          {/* TAB 3: ROLLING TUGAS */}
          {activeTab === "rolling-tugas" && (
            <RollingTugasTab
              initialFormasi={initialFormasi}
              initialArsip={initialArsip}
              activeKaderList={initialKaderList}
              namaBidan={initialBidanProfile?.nama_bidan}
            />
          )}

          {/* TAB 4: ACCOUNT */}
          {activeTab === "account" && (
            <AccountTab initialAkunList={initialAkunList} />
          )}

          {/* TAB 5: PROFILE */}
          {activeTab === "profile" && (
            <ProfileTab initialProfile={initialBidanProfile} />
          )}

          {/* TAB 6: LOG AKTIVITAS */}
          {activeTab === "log-aktivitas" && (
            <LogAktivitasTab initialLogResult={initialLogResult} />
          )}
        </div>
      </div>
    </div>
  );
}
