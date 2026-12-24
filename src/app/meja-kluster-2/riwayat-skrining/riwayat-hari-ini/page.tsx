import { RiwayatSkriningKluster2Container } from "@/components/kluster-2/riwayat-skrining-container";
import { MenuPage } from "@/components/menu-page";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function RiwayatHariIniKluster2Page() {
  const initialAturanStatusUsia = await getAturanStatusUsiaAktif();
  return (
    <MenuPage title="Riwayat Hari Ini">
      <RiwayatSkriningKluster2Container
        activeTab="riwayat-hari-ini"
        hideTabBar
        initialAturanStatusUsia={initialAturanStatusUsia}
      />
    </MenuPage>
  );
}
