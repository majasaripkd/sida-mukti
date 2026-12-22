import { RiwayatSkriningKluster3Container } from "@/components/kluster-3/riwayat-skrining-container";
import { MenuPage } from "@/components/menu-page";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function ArsipK3Page() {
  return (
    <MenuPage title="Arsip K3">
      <RiwayatSkriningKluster3Container activeTab="arsip-k3" hideTabBar />
    </MenuPage>
  );
}
