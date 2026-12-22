import { RiwayatSkriningKluster2Container } from "@/components/kluster-2/riwayat-skrining-container";
import { MenuPage } from "@/components/menu-page";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function RiwayatHariIniKluster2Page() {
  return (
    <MenuPage title="Riwayat Hari Ini">
      <RiwayatSkriningKluster2Container activeTab="riwayat-hari-ini" hideTabBar />
    </MenuPage>
  );
}
