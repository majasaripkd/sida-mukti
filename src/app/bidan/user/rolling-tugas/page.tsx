import { MenuPage } from "@/components/menu-page";
import { listKader } from "@/server/data";
import { BidanUserContainer } from "@/components/bidan/user/bidan-user-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function RollingTugasPage() {
  const initialKaderList = await listKader();

  return (
    <MenuPage title="Rolling Tugas">
      <BidanUserContainer
        initialKaderList={initialKaderList}
        activeTab="rolling-tugas"
        hideTabBar
      />
    </MenuPage>
  );
}
