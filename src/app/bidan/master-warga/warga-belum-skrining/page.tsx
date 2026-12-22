import { getBidanDashboardSnapshot } from "@/server/bidan-dashboard";
import { WargaBelumSkriningContainer } from "@/components/bidan/master-warga/warga-belum-skrining-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function WargaBelumSkriningPage() {
  const initialSnapshot = await getBidanDashboardSnapshot();

  return <WargaBelumSkriningContainer initialSnapshot={initialSnapshot} />;
}
