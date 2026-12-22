import { RiwayatPendaftaranContainer } from "@/components/pendaftaran/riwayat-pendaftaran-container";
import { MenuPage } from "@/components/menu-page";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function AntreanHariIniPage() {
  return (
    <MenuPage title="Antrean Hari Ini">
      <RiwayatPendaftaranContainer activeTab="antrean-hari-ini" hideTabBar />
    </MenuPage>
  );
}
