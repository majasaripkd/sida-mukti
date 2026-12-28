import { UsersRound } from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { listKader } from "@/server/data";
import { BidanUserContainer } from "@/components/bidan/user/bidan-user-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function DataKaderPage() {
  const initialKaderList = await listKader();

  return (
    <MenuPage title="Data Kader">
      <div className="flex flex-col space-y-5">
        <MenuHeaderCard
          icon={UsersRound}
          title="Data Kader"
          description="Kelola daftar, status keaktifan, dan urutan tampil kader posyandu."
        />
        <BidanUserContainer
          initialKaderList={initialKaderList}
          activeTab="data-kader"
          hideTabBar
        />
      </div>
    </MenuPage>
  );
}
