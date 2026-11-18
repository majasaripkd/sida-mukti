"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

import { SidebarLayout } from "@/components/sidebar-layout";
import { ClusterDeskProvider, useActiveQueueId } from "@/components/queue/cluster-desk-provider";

import { LayoutDashboard, ClipboardList, FileSearch } from "lucide-react";

/**
 * Inner layout yang membaca `activeQueueId` dari ClusterDeskProvider untuk
 * menentukan apakah menu "Form Skrining" aktif (enabled) atau tidak (disabled).
 * Dipisah dari provider karena hook hanya bisa dipanggil di dalam provider-nya.
 */
function MejaKluster3LayoutInner({ children }: Readonly<{ children: ReactNode }>) {
  const activeQueueId = useActiveQueueId("KLUSTER_3");
  const pathname = usePathname();
  const isFormScreeningPage = Boolean(pathname?.startsWith("/meja-kluster-3/form-skrining"));

  const kluster3Navigation = [
    { href: "/meja-kluster-3/dashboard", label: "Dashboard", icon: LayoutDashboard },
    {
      href: activeQueueId
        ? `/meja-kluster-3/form-skrining?antrean=${activeQueueId}`
        : "/meja-kluster-3/form-skrining",
      label: "Form Skrining",
      icon: ClipboardList,
      disabled: !activeQueueId && !isFormScreeningPage,
      disabledTooltip: "Panggil warga terlebih dahulu di Dashboard",
    },
    { href: "/meja-kluster-3/riwayat-skrining", label: "Riwayat Skrining", icon: FileSearch },
  ] as const;

  return (
    <SidebarLayout items={kluster3Navigation} title="Meja Kluster 3">
      {children}
    </SidebarLayout>
  );
}

export default function MejaKluster3Layout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <ClusterDeskProvider cacheKey="queue:dashboard-snapshot:k3">
      <MejaKluster3LayoutInner>{children}</MejaKluster3LayoutInner>
    </ClusterDeskProvider>
  );
}
