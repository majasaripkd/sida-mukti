import { Stethoscope } from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { BidanLayananContainer } from "@/components/bidan/layanan/bidan-layanan-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function LayananKesehatanPage() {
  return (
    <MenuPage title="Layanan Kesehatan">
      <div className="flex flex-col space-y-5">
        <MenuHeaderCard
          icon={Stethoscope}
          title="Layanan Kesehatan"
          description="Kelola kartu layanan kesehatan yang tampil di halaman beranda publik."
        />
        <BidanLayananContainer activeTab="layanan-kesehatan" hideTabBar />
      </div>
    </MenuPage>
  );
}
