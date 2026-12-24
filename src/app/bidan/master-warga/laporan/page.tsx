import { getTahunTersediaLaporan } from "@/server/laporan";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";
import { LaporanContainer } from "@/components/bidan/master-warga/laporan-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function LaporanPage() {
  const [initialYearsResult, initialAturanStatusUsia] = await Promise.all([
    getTahunTersediaLaporan({ kategori: "K2" }),
    getAturanStatusUsiaAktif(),
  ]);

  return (
    <LaporanContainer
      title="Laporan"
      initialYears={initialYearsResult.years}
      initialCurrentYear={initialYearsResult.currentYear}
      initialAturanStatusUsia={initialAturanStatusUsia}
    />
  );
}
