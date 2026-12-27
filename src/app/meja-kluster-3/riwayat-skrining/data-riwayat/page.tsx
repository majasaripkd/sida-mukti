import { RiwayatSkriningKluster3Container } from "@/components/kluster-3/riwayat-skrining-container";
import { MenuPage } from "@/components/menu-page";
import type { RiwayatPeriodeFilter } from "@/server/skrining";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const VALID_PERIODE = new Set<RiwayatPeriodeFilter>(["HARI_INI", "MTD", "YTD", "SEMUA"]);

function parsePeriode(raw: string | string[] | undefined): RiwayatPeriodeFilter {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.toUpperCase() as
    | RiwayatPeriodeFilter
    | undefined;
  return value && VALID_PERIODE.has(value) ? value : "HARI_INI";
}

export default async function DataRiwayatKluster3Page({
  searchParams,
}: Readonly<{
  searchParams: Promise<{ periode?: string | string[] }>;
}>) {
  const resolvedParams = await searchParams;
  const initialPeriode = parsePeriode(resolvedParams?.periode);

  return (
    <MenuPage title="Data Riwayat K3">
      <RiwayatSkriningKluster3Container
        initialPeriode={initialPeriode}
        hideTabBar
      />
    </MenuPage>
  );
}
