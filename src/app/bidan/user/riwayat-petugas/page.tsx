import { MenuPage } from "@/components/menu-page";
import { getRiwayatPetugas } from "@/server/riwayat-petugas";
import { RiwayatPetugasTab } from "@/components/bidan/user/riwayat-petugas-tab";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function RiwayatPetugasPage() {
  const initialData = await getRiwayatPetugas({ limit: 20, offset: 0 });

  return (
    <MenuPage title="Riwayat Petugas">
      <RiwayatPetugasTab initialData={initialData} />
    </MenuPage>
  );
}
