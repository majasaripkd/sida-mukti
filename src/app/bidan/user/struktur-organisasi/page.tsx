import { Network } from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { BidanUserContainer } from "@/components/bidan/user/bidan-user-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function StrukturOrganisasiPage() {
  return (
    <MenuPage title="Struktur Organisasi">
      <div className="flex flex-col space-y-5">
        <MenuHeaderCard
          icon={Network}
          title="Struktur Organisasi"
          description="Susun bagan dan jabatan struktur organisasi PKD dan FKD desa."
        />
        <BidanUserContainer
          initialKaderList={[]}
          activeTab="struktur-organisasi"
          hideTabBar
        />
      </div>
    </MenuPage>
  );
}
