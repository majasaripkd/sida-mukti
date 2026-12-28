import { MenuPage } from "@/components/menu-page";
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
      <BidanUserContainer
        initialKaderList={initialKaderList}
        initialFormasi={initialFormasi}
        initialBidanProfile={initialBidanProfile}
        initialArsip={initialArsip}
        activeTab="rolling-tugas"
        hideTabBar
      />
    </MenuPage>
  );
}
