import { RiwayatPendaftaranContainer } from "@/components/pendaftaran/riwayat-pendaftaran-container";
import { MenuPage } from "@/components/menu-page";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Halaman Menu Riwayat Pendaftaran Meja Pendaftaran — Dokumen Spesifik §1.1, _Global/01.md §15.4
 *
 * Menggunakan antarmuka berbasis navigasi Tab (Tabbed Interface).
 * Seluruh fungsi riwayat pendaftaran diakses dalam satu halaman terpadu.
 * Terdiri atas tepat 3 (tiga) Tab canonical:
 *   1. Antrean Hari Ini
 *   2. Antrean Dilewati
 *   3. Arsip Pendaftaran
 */
export default function RiwayatPendaftaranPage() {
  return (
    <MenuPage title="Riwayat Pendaftaran">
      <RiwayatPendaftaranContainer />
    </MenuPage>
  );
}