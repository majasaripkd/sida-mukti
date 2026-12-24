import { listStatusMedisWargaPaginated } from "@/server/warga";
import { StatusMedisContainer } from "@/components/bidan/master-warga/status-medis-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function StatusMedisPage() {
  const initialWargaResult = await listStatusMedisWargaPaginated({
    status_keaktifan_warga: "Semua",
    limit: 16,
    offset: 0,
    sort: "a-z",
  });

  return (
    <StatusMedisContainer
      title="Status Medis"
      initialWargaResult={initialWargaResult}
    />
  );
}
