import { RiwayatSkriningKluster2Container } from "@/components/kluster-2/riwayat-skrining-container";
import { MenuPage } from "@/components/menu-page";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function ArsipK2Page() {
  return (
    <MenuPage title="Arsip K2">
      <RiwayatSkriningKluster2Container activeTab="arsip-k2" hideTabBar />
    </MenuPage>
  );
}
