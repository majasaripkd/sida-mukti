import { MenuPage } from "@/components/menu-page";
import { BidanUserContainer } from "@/components/bidan/user/bidan-user-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function StrukturOrganisasiPage() {
  return (
    <MenuPage title="Struktur Organisasi">
      <BidanUserContainer
        initialKaderList={[]}
        activeTab="struktur-organisasi"
        hideTabBar
      />
    </MenuPage>
  );
}
