import { RiwayatSkriningKluster3Container } from "@/components/kluster-3/riwayat-skrining-container";
import { MenuPage } from "@/components/menu-page";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function RiwayatHariIniKluster3Page() {
  return (
    <MenuPage title="Riwayat Hari Ini">
      <RiwayatSkriningKluster3Container activeTab="riwayat-hari-ini" hideTabBar />
    </MenuPage>
  );
}
