import { RiwayatPendaftaranContainer } from "@/components/pendaftaran/riwayat-pendaftaran-container";
import { MenuPage } from "@/components/menu-page";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AntreanDilewatiPage() {
  const initialAturanStatusUsia = await getAturanStatusUsiaAktif();

  return (
    <MenuPage title="Antrean Dilewati">
      <RiwayatPendaftaranContainer
        activeTab="antrean-dilewati"
        hideTabBar
        initialAturanStatusUsia={initialAturanStatusUsia}
      />
    </MenuPage>
  );
}
