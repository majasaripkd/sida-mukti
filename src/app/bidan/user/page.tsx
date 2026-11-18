import { MenuPage } from "@/components/menu-page";
import { listKader } from "@/server/data";
import { BidanUserContainer } from "@/components/bidan/user/bidan-user-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Halaman Menu User Bidan — Dokumen Spesifik §1.1, revisi.md Bagian C
 *
 * Menggunakan antarmuka berbasis navigasi Tab (Tabbed Interface).
 * Seluruh fungsi diakses dalam satu halaman terpadu (single page).
 * Halaman terpadu terdiri atas 6 (enam) Tab:
 *   1. Data Kader
 *   2. Struktur Organisasi
 *   3. Rolling Tugas
 *   4. Account
 *   5. Profile
 *   6. Log Aktivitas
 *
 * Optimasi: Render awal hanya memuat data untuk Tab 1 (Data Kader).
 * Data untuk Tab 2–6 dimuat secara bertahap (deferred / dynamic fetching)
 * saat tab masing-masing dipilih oleh pengguna.
 */
export default async function UserPage() {
  const initialKaderList = await listKader();

  return (
    <MenuPage title="User">
      <BidanUserContainer initialKaderList={initialKaderList} />
    </MenuPage>
  );
}



