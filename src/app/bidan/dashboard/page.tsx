import {
  getBidanDashboardSnapshot,
  getBidanDashboardRingkasanSekunder,
  type BidanDashboardRingkasanSekunder,
} from "@/server/bidan-dashboard";
import { BidanDashboardContainer } from "@/components/bidan/dashboard/bidan-dashboard-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function BidanDashboardPage() {
  const initialSnapshot = await getBidanDashboardSnapshot();

  let initialRingkasanSekunder: BidanDashboardRingkasanSekunder = {
    timestamp: new Date().toISOString(),
    jadwalTerdekat: [],
    aktivitasTerbaru: [],
  };

  try {
    initialRingkasanSekunder = await getBidanDashboardRingkasanSekunder();
  } catch (error) {
    console.warn("Failed to load initial secondary summary for bidan dashboard:", error);
  }

  return (
    <BidanDashboardContainer
      initialSnapshot={initialSnapshot}
      initialRingkasanSekunder={initialRingkasanSekunder}
    />
  );
}