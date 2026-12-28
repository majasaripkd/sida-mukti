import { Images } from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { BidanLayananContainer } from "@/components/bidan/layanan/bidan-layanan-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function DokumentasiPage() {
  return (
    <MenuPage title="Dokumentasi">
      <div className="flex flex-col space-y-5">
        <MenuHeaderCard
          icon={Images}
          title="Dokumentasi"
          description="Kelola galeri foto dan dokumentasi kegiatan yang tampil di halaman beranda publik."
        />
        <BidanLayananContainer activeTab="dokumentasi" hideTabBar />
      </div>
    </MenuPage>
  );
}
