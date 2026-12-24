import {
  DEFAULT_HASIL_SKRINING_FORM,
  DEFAULT_HASIL_SKRINING_LIMIT,
  getCurrentWibYearMonth,
  listHasilSkrining,
} from "@/server/hasil-skrining";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";
import { HasilSkriningContainer } from "@/components/bidan/master-warga/hasil-skrining-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function HasilSkriningPage() {
  const current = getCurrentWibYearMonth();
  const [initialData, initialAturanStatusUsia] = await Promise.all([
    listHasilSkrining({
      kategoriForm: DEFAULT_HASIL_SKRINING_FORM,
      tahun: current.year,
      bulan: current.month,
      sort: "terbaru",
      offset: 0,
      limit: DEFAULT_HASIL_SKRINING_LIMIT,
    }),
    getAturanStatusUsiaAktif(),
  ]);

  return (
    <HasilSkriningContainer
      title="Hasil Skrining"
      initialData={initialData}
      initialTahun={current.year}
      initialBulan={current.month}
      initialAturanStatusUsia={initialAturanStatusUsia}
    />
  );
}
