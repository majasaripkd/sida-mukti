import { getBidanDashboardSnapshot } from "@/server/bidan-dashboard";
import { BidanDashboardContainer } from "@/components/bidan/dashboard/bidan-dashboard-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function BidanDashboardPage() {
  const initialSnapshot = await getBidanDashboardSnapshot();

  return <BidanDashboardContainer initialSnapshot={initialSnapshot} />;
}