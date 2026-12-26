import { MenuPage } from "@/components/menu-page";
import { getRiwayatPetugas } from "@/server/riwayat-petugas";
import { RiwayatPetugasTab } from "@/components/bidan/user/riwayat-petugas-tab";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type SearchParamsRecord = Record<string, string | string[] | undefined>;

interface RiwayatPetugasPageProps {
  searchParams: Promise<SearchParamsRecord>;
}

function pickSingleParam(
  value: string | string[] | undefined,
): string | undefined {
  if (Array.isArray(value)) {
    return typeof value[0] === "string" ? value[0] : undefined;
  }
  return typeof value === "string" ? value : undefined;
}

export default async function RiwayatPetugasPage({
  searchParams,
}: Readonly<RiwayatPetugasPageProps>) {
  const sp = await searchParams;

  const initialData = await getRiwayatPetugas({
    startDate: pickSingleParam(sp.startDate),
    endDate: pickSingleParam(sp.endDate),
    peran: pickSingleParam(sp.peran),
    q: pickSingleParam(sp.q),
    jenisAksi: pickSingleParam(sp.jenisAksi),
    kategori: pickSingleParam(sp.kategori),
    rw: pickSingleParam(sp.rw),
    form: pickSingleParam(sp.form),
    statusKader: pickSingleParam(sp.statusKader),
    includeBidan: pickSingleParam(sp.includeBidan),
    petugasKey: pickSingleParam(sp.petugas),
    sort: pickSingleParam(sp.sort),
    dir: pickSingleParam(sp.dir),
    limit: 20,
    offset: 0,
  });

  return (
    <MenuPage title="Riwayat Petugas">
      <RiwayatPetugasTab initialData={initialData} />
    </MenuPage>
  );
}
