import { RiwayatPendaftaranContainer } from "@/components/pendaftaran/riwayat-pendaftaran-container";
import { MenuPage } from "@/components/menu-page";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function ArsipPendaftaranPage() {
  return (
    <MenuPage title="Arsip Pendaftaran">
      <RiwayatPendaftaranContainer activeTab="arsip-pendaftaran" hideTabBar />
    </MenuPage>
  );
}
