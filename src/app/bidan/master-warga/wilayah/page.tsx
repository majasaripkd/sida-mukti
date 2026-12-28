import { WilayahContainer } from "@/components/bidan/master-warga/wilayah-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function WilayahPage() {
  return <WilayahContainer title="Wilayah RT/RW" />;
}
