"use client";

import type { ReactNode } from "react";

import { SidebarLayout, type SidebarNavigationItem } from "@/components/sidebar-layout";
import { PendaftaranSyncProvider } from "@/components/pendaftaran/pendaftaran-sync-provider";

import {
  LayoutDashboard,
  Users,
  History,
  ListOrdered,
  SkipForward,
  Archive,
} from "lucide-react";

const pendaftaranNavigation: readonly SidebarNavigationItem[] = [
  { href: "/meja-pendaftaran/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/meja-pendaftaran/pendaftaran", label: "Pendaftaran", icon: Users },
  {
    href: "/meja-pendaftaran/riwayat-pendaftaran/antrean-hari-ini",
    matchPath: "/meja-pendaftaran/riwayat-pendaftaran",
    label: "Riwayat Pendaftaran",
    icon: History,
    children: [
      {
        href: "/meja-pendaftaran/riwayat-pendaftaran/antrean-hari-ini",
        label: "Antrean Hari Ini",
        description: "Daftar antrean pendaftaran hari operasional ini",
        icon: ListOrdered,
        isDefault: true,
      },
      {
        href: "/meja-pendaftaran/riwayat-pendaftaran/antrean-dilewati",
        label: "Antrean Dilewati",
        description: "Antrean yang dilewati dan dapat dipanggil ulang",
        icon: SkipForward,
      },
      {
        href: "/meja-pendaftaran/riwayat-pendaftaran/arsip-pendaftaran",
        label: "Arsip Pendaftaran",
        description: "Riwayat pendaftaran dari hari-hari sebelumnya",
        icon: Archive,
      },
    ],
  },
];

export default function MejaPendaftaranLayout({
  children
}: Readonly<{ children: ReactNode }>) {
  return (
    <PendaftaranSyncProvider>
      <SidebarLayout items={pendaftaranNavigation} title="Meja Pendaftaran">
        {children}
      </SidebarLayout>
    </PendaftaranSyncProvider>
  );
}

