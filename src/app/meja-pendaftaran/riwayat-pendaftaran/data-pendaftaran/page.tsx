import { RiwayatPendaftaranContainer } from "@/components/pendaftaran/riwayat-pendaftaran-container";
import { MenuPage } from "@/components/menu-page";
import type { PendaftaranPeriodeFilter } from "@/server/queue";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const VALID_PERIODE = new Set<PendaftaranPeriodeFilter>([
  "HARI_INI",
  "MTD",
  "YTD",
  "SEMUA",
]);

function parsePeriode(
  raw: string | string[] | undefined,
): PendaftaranPeriodeFilter {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim().toUpperCase() as
    | PendaftaranPeriodeFilter
    | undefined;
  return value && VALID_PERIODE.has(value) ? value : "HARI_INI";
}

export default async function DataPendaftaranPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<{ periode?: string | string[] }>;
}>) {
  const [resolvedParams, initialAturanStatusUsia] = await Promise.all([
    searchParams,
    getAturanStatusUsiaAktif(),
  ]);
  const initialPeriode = parsePeriode(resolvedParams?.periode);

  return (
    <MenuPage title="Data Pendaftaran">
      <RiwayatPendaftaranContainer
        activeTab="data-pendaftaran"
        initialPeriode={initialPeriode}
        hideTabBar
        initialAturanStatusUsia={initialAturanStatusUsia}
      />
    </MenuPage>
  );
}
