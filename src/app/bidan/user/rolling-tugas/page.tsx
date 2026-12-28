import { RefreshCw } from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import {
  getArsipFormasiGrouped,
  getBidanProfile,
  getFormasiAktif,
  listKader,
} from "@/server/data";
import { BidanUserContainer } from "@/components/bidan/user/bidan-user-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function RollingTugasPage() {
  const [initialKaderList, initialFormasi, initialBidanProfile, initialArsip] =
    await Promise.all([
      listKader(),
      getFormasiAktif(),
      getBidanProfile(),
      getArsipFormasiGrouped({ limit: 8, offset: 0 }).catch((error) => {
        console.error("[RollingTugasPage] Gagal memuat arsip formasi:", error);
        return null;
      }),
    ]);

  return (
    <MenuPage title="Rolling Tugas">
      <div className="flex flex-col space-y-5">
        <MenuHeaderCard
          icon={RefreshCw}
          title="Rolling Tugas"
          description="Atur pembagian tugas meja pelayanan kader dan pantau arsip formasi."
        />
        <BidanUserContainer
          initialKaderList={initialKaderList}
          initialFormasi={initialFormasi}
          initialBidanProfile={initialBidanProfile}
          initialArsip={initialArsip}
          activeTab="rolling-tugas"
          hideTabBar
        />
      </div>
    </MenuPage>
  );
}
