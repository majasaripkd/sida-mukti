import { MenuPage } from "@/components/menu-page";
import { BidanUserContainer } from "@/components/bidan/user/bidan-user-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function AccountPage() {
  return (
    <MenuPage title="Account">
      <BidanUserContainer
        initialKaderList={[]}
        activeTab="account"
        hideTabBar
      />
    </MenuPage>
  );
}
