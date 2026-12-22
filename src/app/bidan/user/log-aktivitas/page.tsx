import { MenuPage } from "@/components/menu-page";
import { BidanUserContainer } from "@/components/bidan/user/bidan-user-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function LogAktivitasPage() {
  return (
    <MenuPage title="Log Aktivitas">
      <BidanUserContainer
        initialKaderList={[]}
        activeTab="log-aktivitas"
        hideTabBar
      />
    </MenuPage>
  );
}
