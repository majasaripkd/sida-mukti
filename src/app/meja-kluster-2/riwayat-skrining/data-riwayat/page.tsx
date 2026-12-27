import { RiwayatSkriningKluster2Container } from "@/components/kluster-2/riwayat-skrining-container";
import { MenuPage } from "@/components/menu-page";
import type { RiwayatPeriodeFilter } from "@/server/skrining";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const VALID_PERIODE = new Set<RiwayatPeriodeFilter>(["HARI_INI", "MTD", "YTD", "SEMUA"]);

function parsePeriode(raw: string | string[] | undefined): RiwayatPeriodeFilter {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.toUpperCase() as
    | RiwayatPeriodeFilter
    | undefined;
  return value && VALID_PERIODE.has(value) ? value : "HARI_INI";
}

export default async function DataRiwayatKluster2Page({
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
    <MenuPage title="Data Riwayat K2">
      <RiwayatSkriningKluster2Container
        initialPeriode={initialPeriode}
        hideTabBar
        initialAturanStatusUsia={initialAturanStatusUsia}
      />
    </MenuPage>
  );
}
