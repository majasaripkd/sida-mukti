import { MenuPage } from "@/components/menu-page";
import { BidanLayananContainer } from "@/components/bidan/layanan/bidan-layanan-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Halaman Menu Layanan Bidan — Dokumen Spesifik §1.1, _Global/01.md §14.4
 *
 * Menggunakan antarmuka berbasis navigasi Tab (Tabbed Interface).
 * Seluruh fungsi diakses dalam satu halaman terpadu (single page).
 * Halaman terpadu terdiri atas 3 (tiga) Tab:
 *   1. Layanan Kesehatan
 *   2. Jadwal Posyandu
 *   3. Dokumentasi
 */
export default function LayananPage() {
  return (
    <MenuPage title="Layanan">
      <BidanLayananContainer />
    </MenuPage>
  );
}

