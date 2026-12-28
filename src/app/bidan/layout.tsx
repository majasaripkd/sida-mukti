"use client";

import type { ReactNode } from "react";

import { SidebarLayout, type SidebarNavigationItem } from "@/components/sidebar-layout";
import { PushNotificationBanner } from "@/components/bidan/push-notification-banner";
import { BidanNotificationsProvider } from "@/components/bidan/bidan-notifications-provider";
import { BidanAccountMenu } from "@/components/bidan/bidan-account-menu";

import {
  LayoutDashboard,
  Users,
  UserX,
  Database,
  SlidersHorizontal,
  HeartPulse,
  MapPin,
  Target,
  BarChart3,
  ClipboardList,
  FileSpreadsheet,
  Activity,
  Stethoscope,
  CalendarDays,
  Images,
  UserCog,
  UsersRound,
  Network,
  RefreshCw,
  ClipboardCheck,
} from "lucide-react";

const bidanNavigation: readonly SidebarNavigationItem[] = [
  { href: "/bidan/dashboard", label: "Dashboard", icon: LayoutDashboard },
  {
    href: "/bidan/master-warga/data-warga",
    label: "Master Warga",
    icon: Users,
    children: [
      {
        href: "/bidan/master-warga/data-warga",
        label: "Data Warga",
        description: "Input manual, impor Excel, dan kelola biodata seluruh warga",
        icon: Database,
        isDefault: true,
      },
      {
        href: "/bidan/master-warga/status-medis",
        label: "Status Ibu",
        description: "Kelola status khusus warga perempuan: Ibu Hamil, Nifas, dan Menyusui",
        icon: HeartPulse,
      },
      {
        href: "/bidan/master-warga/wilayah",
        label: "Wilayah RT/RW",
        description: "Tambah, nonaktifkan, dan kelola wilayah RT/RW secara dinamis",
        icon: MapPin,
      },
      {
        href: "/bidan/master-warga/status-usia",
        label: "Aturan Status Usia",
        description: "Atur batas rentang usia 7 sasaran secara dinamis dan riwayat perubahan",
        icon: SlidersHorizontal,
      },
    ],
  },
  {
    href: "/bidan/master-warga/warga-belum-skrining",
    label: "Pelaporan",
    icon: BarChart3,
    children: [
      {
        href: "/bidan/master-warga/warga-belum-skrining",
        label: "Warga Belum Skrining",
        description: "Daftar warga tanpa riwayat skrining 1 tahun terakhir",
        icon: UserX,
        isDefault: true,
      },
      {
        href: "/bidan/master-warga/sasaran",
        label: "Rekap Sasaran",
        description: "Rekap jumlah per sasaran, daftar baca-saja, dan unduh Excel/PDF",
        icon: Target,
      },
      {
        href: "/bidan/master-warga/hasil-skrining",
        label: "Hasil Skrining",
        description: "Pratinjau tabel hasil skrining per form, edit, dan ekspor Excel",
        icon: ClipboardList,
      },
      {
        href: "/bidan/master-warga/laporan",
        label: "Laporan",
        description: "Pratinjau rekapitulasi, register, dan unduh laporan Excel",
        icon: FileSpreadsheet,
      },
    ],
  },
  {
    href: "/bidan/layanan/layanan-kesehatan",
    label: "Layanan",
    icon: Activity,
    children: [
      {
        href: "/bidan/layanan/layanan-kesehatan",
        label: "Layanan Kesehatan",
        description: "Kelola informasi layanan kesehatan posyandu",
        icon: Stethoscope,
        isDefault: true,
      },
      {
        href: "/bidan/layanan/jadwal-posyandu",
        label: "Jadwal Posyandu",
        description: "Atur jadwal kegiatan posyandu tiap RW",
        icon: CalendarDays,
      },
      {
        href: "/bidan/layanan/dokumentasi",
        label: "Dokumentasi",
        description: "Kelola foto dan dokumentasi kegiatan",
        icon: Images,
      },
    ],
  },
  {
    href: "/bidan/user/data-kader",
    label: "Kader",
    icon: UserCog,
    children: [
      {
        href: "/bidan/user/data-kader",
        label: "Data Kader",
        description: "Kelola daftar dan urutan kader posyandu",
        icon: UsersRound,
        isDefault: true,
      },
      {
        href: "/bidan/user/struktur-organisasi",
        label: "Struktur Organisasi",
        description: "Susun struktur organisasi PKD dan FKD",
        icon: Network,
      },
      {
        href: "/bidan/user/rolling-tugas",
        label: "Rolling Tugas",
        description: "Atur pembagian tugas meja pelayanan kader",
        icon: RefreshCw,
      },
      {
        href: "/bidan/user/riwayat-petugas",
        label: "Riwayat Petugas",
        description: "Rekap kader bertugas pendaftaran, pencatatan, dan koreksi skrining",
        icon: ClipboardCheck,
      },
    ],
  },
];

export default function BidanLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <BidanNotificationsProvider>
      <SidebarLayout
        items={bidanNavigation}
        title="Bidan"
        displayTitle="Admin"
        roleLabel="(Bidan)"
        roleLabelLayout="inline"
        sidebarFooter={({ isCollapsed }) => (
          <BidanAccountMenu variant="sidebar-desktop" isCollapsed={isCollapsed} />
        )}
        headerAccountSlot={<BidanAccountMenu variant="header-mobile" />}
      >
        {children}
      </SidebarLayout>
      <PushNotificationBanner />
    </BidanNotificationsProvider>
  );
}
