import { RiwayatSkriningKluster3Container } from "@/components/kluster-3/riwayat-skrining-container";
import { MenuPage } from "@/components/menu-page";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Halaman Menu Riwayat Skrining Meja Kluster 3
 *
 * Dokumen Spesifik §1.1, _Global/01.md §16.4:
 * Menggunakan antarmuka berbasis navigasi Tab (Tabbed Interface) terpadu:
 *   1. Riwayat Hari Ini
 *   2. Arsip K3
 */
export default function RiwayatSkriningKluster3Page() {
  return (
    <MenuPage title="Riwayat Skrining">
      <RiwayatSkriningKluster3Container />
    </MenuPage>
  );
}
