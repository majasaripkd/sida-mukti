import { getTahunTersediaLaporan } from "@/server/laporan";
import { LaporanContainer } from "@/components/bidan/master-warga/laporan-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function LaporanPage() {
  const initialYearsResult = await getTahunTersediaLaporan({ kategori: "K2" });

  return (
    <LaporanContainer
      title="Laporan"
      initialYears={initialYearsResult.years}
      initialCurrentYear={initialYearsResult.currentYear}
    />
  );
}
