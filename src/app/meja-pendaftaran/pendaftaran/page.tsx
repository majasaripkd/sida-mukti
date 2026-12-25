import type { Metadata } from "next";

import { MenuPage } from "@/components/menu-page";
import { listWargaPaginated } from "@/server/data";
import { getRegistrationQueues } from "@/server/queue";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";
import { PendaftaranContainer } from "@/components/pendaftaran/pendaftaran-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Pendaftaran — Meja Pendaftaran | SIPM",
  description: "Menu Pendaftaran Modul Meja Pendaftaran Posyandu Prima Sida Mukti",
};

/**
 * Halaman Menu Pendaftaran — Meja Pendaftaran
 *
 * Source:
 * - _Spesifik/Pendaftaran_Pendaftaran.md:
 *   - §2. Halaman Utama Menu Pendaftaran (§2.1, §2.2)
 *   - §3. Pencarian Warga (§3.1, §3.2, §3.3)
 *   - §6. Pemilihan Warga dan Konfirmasi Identitas (§6.1, §6.2)
 * - _Global/01.md: §15.3 Pendaftaran, §20.2, §24.1
 * - _Global/03.md: §6.1, §6.2, §13.1, §13.2, §14.1, §14.3, §16.2, §18.1
 */
export default async function PendaftaranPage() {
  const [initialWargaResult, initialQueues, initialAturanStatusUsia] =
    await Promise.all([
      listWargaPaginated({
        limit: 16,
        offset: 0,
        sort: "a-z",
        status_keaktifan_warga: "Aktif",
      }),
      getRegistrationQueues().catch(() => []),
      getAturanStatusUsiaAktif(),
    ]);

  const initialRegisteredNiks = initialQueues
    .map((q) => q.nik)
    .filter((nik): nik is string => Boolean(nik));

  return (
    <MenuPage title="Pendaftaran">
      <PendaftaranContainer
        initialWargaResult={initialWargaResult}
        initialRegisteredNiks={initialRegisteredNiks}
        initialAturanStatusUsia={initialAturanStatusUsia}
      />
    </MenuPage>
  );
}