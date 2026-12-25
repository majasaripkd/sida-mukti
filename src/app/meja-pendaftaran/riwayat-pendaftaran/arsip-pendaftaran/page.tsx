import { RiwayatPendaftaranContainer } from "@/components/pendaftaran/riwayat-pendaftaran-container";
import { MenuPage } from "@/components/menu-page";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function ArsipPendaftaranPage() {
  const initialAturanStatusUsia = await getAturanStatusUsiaAktif();

  return (
    <MenuPage title="Arsip Pendaftaran">
      <RiwayatPendaftaranContainer
        activeTab="arsip-pendaftaran"
        hideTabBar
        initialAturanStatusUsia={initialAturanStatusUsia}
      />
    </MenuPage>
  );
}
