import { CalendarDays } from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { BidanLayananContainer } from "@/components/bidan/layanan/bidan-layanan-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function JadwalPosyanduPage() {
  return (
    <MenuPage title="Jadwal Posyandu">
      <div className="flex flex-col space-y-5">
        <MenuHeaderCard
          icon={CalendarDays}
          title="Jadwal Posyandu"
          description="Atur jadwal kegiatan posyandu tiap RW yang tampil di halaman beranda publik."
        />
        <BidanLayananContainer activeTab="jadwal-posyandu" hideTabBar />
      </div>
    </MenuPage>
  );
}
