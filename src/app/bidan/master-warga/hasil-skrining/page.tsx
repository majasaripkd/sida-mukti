import {
  DEFAULT_HASIL_SKRINING_FORM,
  DEFAULT_HASIL_SKRINING_LIMIT,
  getCurrentWibYearMonth,
  listHasilSkrining,
} from "@/server/hasil-skrining";
import { HasilSkriningContainer } from "@/components/bidan/master-warga/hasil-skrining-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function HasilSkriningPage() {
  const current = getCurrentWibYearMonth();
  const initialData = await listHasilSkrining({
    kategoriForm: DEFAULT_HASIL_SKRINING_FORM,
    tahun: current.year,
    bulan: current.month,
    sort: "terbaru",
    offset: 0,
    limit: DEFAULT_HASIL_SKRINING_LIMIT,
  });

  return (
    <HasilSkriningContainer
      title="Hasil Skrining"
      initialData={initialData}
      initialTahun={current.year}
      initialBulan={current.month}
    />
  );
}
