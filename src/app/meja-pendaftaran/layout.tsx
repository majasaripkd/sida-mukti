"use client";

import type { ReactNode } from "react";

import { SidebarLayout } from "@/components/sidebar-layout";
import { PendaftaranSyncProvider } from "@/components/pendaftaran/pendaftaran-sync-provider";

import { LayoutDashboard, Users, History } from "lucide-react";

const pendaftaranNavigation = [
  { href: "/meja-pendaftaran/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/meja-pendaftaran/pendaftaran", label: "Pendaftaran", icon: Users },
  { href: "/meja-pendaftaran/riwayat-pendaftaran", label: "Riwayat Pendaftaran", icon: History }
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

