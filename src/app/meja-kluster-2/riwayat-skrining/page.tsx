import { RiwayatSkriningKluster2Container } from "@/components/kluster-2/riwayat-skrining-container";
import { MenuPage } from "@/components/menu-page";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Halaman Menu Riwayat Skrining Meja Kluster 2
 *
 * Dokumen Spesifik §7.2, _Global/01.md §16.4:
 * Menggunakan antarmuka berbasis navigasi Tab (Tabbed Interface) terpadu:
 *   1. Riwayat Hari Ini
 *   2. Arsip K2
 */
export default function RiwayatSkriningKluster2Page() {
  return (
    <MenuPage title="Riwayat Skrining">
      <RiwayatSkriningKluster2Container />
    </MenuPage>
  );
}
