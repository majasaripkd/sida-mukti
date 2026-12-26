"use client";

import { useEffect, useState, type ReactNode } from "react";

import {
  SidebarLayout,
  type SidebarNavigationIndicator,
  type SidebarNavigationItem,
} from "@/components/sidebar-layout";
import {
  PendaftaranSyncProvider,
  useBluetoothPrinter,
  usePublicDisplayCount,
} from "@/components/pendaftaran/pendaftaran-sync-provider";
import { PetugasAktifProvider } from "@/components/petugas-aktif-provider";
import { useAudioEnabled } from "@/hooks/use-audio-enabled";

import {
  LayoutDashboard,
  Users,
  History,
  ListOrdered,
  SkipForward,
  Archive,
  SlidersHorizontal,
  Printer,
  Ticket,
  Volume2,
} from "lucide-react";

/**
 * Inner layout yang membaca status koneksi printer Bluetooth, jumlah layar publik aktif,
 * dan status audio dari PendaftaranSyncProvider / useAudioEnabled untuk ditampilkan sebagai
 * indikator ringkas pada menu Operasional beserta ketiga submenunya.
 */
function MejaPendaftaranLayoutInner({ children }: Readonly<{ children: ReactNode }>) {
  const [mounted, setMounted] = useState(false);
  const printer = useBluetoothPrinter();
  const publicDisplay = usePublicDisplayCount();
  const [audioEnabled] = useAudioEnabled();

  useEffect(() => {
    setMounted(true);
  }, []);

  const printerStatus = printer?.status ?? "disconnected";
  const printerDeviceName = printer?.deviceName ?? null;
  const activeDisplayCount = publicDisplay?.activeDisplayCount ?? 0;

  let printerIndicator: SidebarNavigationIndicator;
  if (printerStatus === "connected") {
    printerIndicator = {
      dot: {
        className: "bg-emerald-500 animate-pulse",
        activeClassName: "bg-emerald-500 ring-2 ring-background animate-pulse",
        label: printerDeviceName
          ? `Printer terhubung (${printerDeviceName})`
          : "Printer terhubung",
      },
    };
  } else if (printerStatus === "connecting") {
    printerIndicator = {
      dot: {
        className: "bg-amber-500 animate-pulse",
        activeClassName: "bg-amber-300 animate-pulse",
        label: "Menghubungkan printer Bluetooth",
      },
    };
  } else if (printerStatus === "unsupported") {
    printerIndicator = {
      dot: {
        className: "bg-red-500",
        activeClassName: "bg-red-300",
        label: "Printer Bluetooth belum didukung atau memerlukan HTTPS",
      },
    };
  } else {
    printerIndicator = {
      dot: {
        className: "bg-slate-400",
        activeClassName: "bg-primary-foreground/70",
        label: "Printer tidak terhubung",
      },
    };
  }

  const displayIndicator: SidebarNavigationIndicator | undefined =
    activeDisplayCount > 0
      ? {
          badge: {
            count: activeDisplayCount,
            label: `${activeDisplayCount} layar publik aktif`,
          },
        }
      : undefined;

  const audioIndicator: SidebarNavigationIndicator | undefined = mounted
    ? {
        dot: audioEnabled
          ? {
              className: "bg-primary",
              activeClassName: "bg-primary-foreground",
              label: "Audio panggilan antrean aktif",
            }
          : {
              className: "bg-slate-400",
              activeClassName: "bg-primary-foreground/70",
              label: "Audio panggilan antrean nonaktif",
            },
      }
    : undefined;

  // Prioritas indikator tunggal pada menu induk Operasional:
  // connecting -> connected -> badge jumlah TV aktif (> 0) -> tanpa indikator mencolok.
  let operasionalIndicator: SidebarNavigationIndicator | undefined;
  if (printerStatus === "connecting") {
    operasionalIndicator = printerIndicator;
  } else if (printerStatus === "connected") {
    operasionalIndicator = printerIndicator;
  } else if (activeDisplayCount > 0) {
    operasionalIndicator = displayIndicator;
  }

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
    {
      href: "/meja-pendaftaran/operasional/printer",
      matchPath: "/meja-pendaftaran/operasional",
      label: "Operasional",
      icon: SlidersHorizontal,
      indicator: operasionalIndicator,
      children: [
        {
          href: "/meja-pendaftaran/operasional/printer",
          label: "Printer Portabel",
          description: "Koneksi printer thermal Bluetooth untuk cetak struk",
          icon: Printer,
          isDefault: true,
          indicator: printerIndicator,
        },
        {
          href: "/meja-pendaftaran/operasional/layar-publik",
          label: "Layar Publik",
          description: "Hubungkan layar TV atau proyektor ruang tunggu",
          icon: Ticket,
          indicator: displayIndicator,
        },
        {
          href: "/meja-pendaftaran/operasional/audio",
          label: "Audio",
          description: "Atur suara panggilan antrean dan output speaker",
          icon: Volume2,
          indicator: audioIndicator,
        },
      ],
    },
  ];

  return (
    <SidebarLayout
      items={pendaftaranNavigation}
      title="Meja Pendaftaran"
      roleLabel="Kader"
      roleLabelLayout="stacked"
    >
      {children}
    </SidebarLayout>
  );
}

export default function MejaPendaftaranLayout({
  children
}: Readonly<{ children: ReactNode }>) {
  return (
    <PetugasAktifProvider module="Meja Pendaftaran">
      <PendaftaranSyncProvider>
        <MejaPendaftaranLayoutInner>{children}</MejaPendaftaranLayoutInner>
      </PendaftaranSyncProvider>
    </PetugasAktifProvider>
  );
}

