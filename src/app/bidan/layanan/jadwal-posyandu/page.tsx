import { MenuPage } from "@/components/menu-page";
import { BidanLayananContainer } from "@/components/bidan/layanan/bidan-layanan-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function JadwalPosyanduPage() {
  return (
    <MenuPage title="Jadwal Posyandu">
      <BidanLayananContainer activeTab="jadwal-posyandu" hideTabBar />
    </MenuPage>
  );
}
