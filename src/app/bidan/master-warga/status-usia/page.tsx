import { getStatusUsiaOverview } from "@/server/status-usia";
import { StatusUsiaContainer } from "@/components/bidan/master-warga/status-usia-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function StatusUsiaPage() {
  const initialOverview = await getStatusUsiaOverview();

  return (
    <StatusUsiaContainer
      title="Status Usia"
      initialOverview={initialOverview}
    />
  );
}
