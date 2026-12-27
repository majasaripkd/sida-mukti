"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

import { SidebarLayout, type SidebarNavigationItem } from "@/components/sidebar-layout";
import { ClusterDeskProvider, useActiveQueueId } from "@/components/queue/cluster-desk-provider";
import { PetugasAktifProvider } from "@/components/petugas-aktif-provider";

import { LayoutDashboard, ListOrdered, ClipboardList, FileSearch, History, CalendarClock } from "lucide-react";

/**
 * Inner layout yang membaca `activeQueueId` dari ClusterDeskProvider untuk
 * menentukan apakah menu "Form Skrining" aktif (enabled) atau tidak (disabled).
 * Dipisah dari provider karena hook hanya bisa dipanggil di dalam provider-nya.
 */
function MejaKluster2LayoutInner({ children }: Readonly<{ children: ReactNode }>) {
  const activeQueueId = useActiveQueueId("KLUSTER_2");
  const pathname = usePathname();
  const isFormScreeningPage = Boolean(pathname?.startsWith("/meja-kluster-2/form-skrining"));

  const kluster2Navigation: readonly SidebarNavigationItem[] = [
    { href: "/meja-kluster-2/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/meja-kluster-2/antrean", label: "Antrean", icon: ListOrdered },
    {
      href: activeQueueId
        ? `/meja-kluster-2/form-skrining?antrean=${activeQueueId}`
        : "/meja-kluster-2/form-skrining",
      label: "Form Skrining",
      icon: ClipboardList,
      disabled: !activeQueueId && !isFormScreeningPage,
      disabledTooltip: "Panggil warga terlebih dahulu di menu Antrean",
    },
    {
      href: "/meja-kluster-2/riwayat-skrining/data-riwayat",
      matchPath: "/meja-kluster-2/riwayat-skrining",
      label: "Riwayat Skrining",
      icon: FileSearch,
      children: [
        {
          href: "/meja-kluster-2/riwayat-skrining/data-riwayat",
          label: "Data Riwayat K2",
          description: "Seluruh riwayat skrining Kluster 2",
          icon: History,
          isDefault: true,
        },
        {
          href: "/meja-kluster-2/riwayat-skrining/kewajiban-tahunan",
          label: "Kewajiban Tahunan",
          description: "Warga belum tuntas skrining tahunan",
          icon: CalendarClock,
        },
      ],
    },
  ];

  return (
    <SidebarLayout
      items={kluster2Navigation}
      title="Meja Kluster 2"
      roleLabel="Kader"
      roleLabelLayout="stacked"
    >
      {children}
    </SidebarLayout>
  );
}

export default function MejaKluster2Layout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <PetugasAktifProvider module="Meja Kluster 2">
      <ClusterDeskProvider cacheKey="queue:dashboard-snapshot:k2">
        <MejaKluster2LayoutInner>{children}</MejaKluster2LayoutInner>
      </ClusterDeskProvider>
    </PetugasAktifProvider>
  );
}
