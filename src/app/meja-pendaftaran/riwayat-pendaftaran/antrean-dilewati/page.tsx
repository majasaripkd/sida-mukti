import { RiwayatPendaftaranContainer } from "@/components/pendaftaran/riwayat-pendaftaran-container";
import { MenuPage } from "@/components/menu-page";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function AntreanDilewatiPage() {
  return (
    <MenuPage title="Antrean Dilewati">
      <RiwayatPendaftaranContainer activeTab="antrean-dilewati" hideTabBar />
    </MenuPage>
  );
}
