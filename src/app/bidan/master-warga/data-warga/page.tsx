import { getJumlahSasaranIndividu, listWargaPaginated } from "@/server/data";
import { MasterWargaContainer } from "@/components/bidan/master-warga/master-warga-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function DataWargaPage() {
  const [initialSasaran, initialWargaResult] = await Promise.all([
    getJumlahSasaranIndividu({ status_keaktifan_warga: "Aktif" }),
    listWargaPaginated({
      status_keaktifan_warga: "Aktif",
      limit: 16,
      offset: 0,
      sort: "a-z",
    }),
  ]);

  return (
    <MasterWargaContainer
      title="Data Warga"
      initialSasaran={initialSasaran}
      initialWargaResult={initialWargaResult}
    />
  );
}
