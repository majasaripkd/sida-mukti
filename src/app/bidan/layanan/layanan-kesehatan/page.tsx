import { MenuPage } from "@/components/menu-page";
import { BidanLayananContainer } from "@/components/bidan/layanan/bidan-layanan-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function LayananKesehatanPage() {
  return (
    <MenuPage title="Layanan Kesehatan">
      <BidanLayananContainer activeTab="layanan-kesehatan" hideTabBar />
    </MenuPage>
  );
}
