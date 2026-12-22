import { MenuPage } from "@/components/menu-page";
import { listKader } from "@/server/data";
import { BidanUserContainer } from "@/components/bidan/user/bidan-user-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function DataKaderPage() {
  const initialKaderList = await listKader();

  return (
    <MenuPage title="Data Kader">
      <BidanUserContainer
        initialKaderList={initialKaderList}
        activeTab="data-kader"
        hideTabBar
      />
    </MenuPage>
  );
}
