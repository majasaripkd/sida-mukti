import { getJumlahSasaranIndividu, listWargaPaginated } from "@/server/data";
import { SasaranContainer } from "@/components/bidan/master-warga/sasaran-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function SasaranPage() {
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
    <SasaranContainer
      title="Sasaran"
      initialSasaran={initialSasaran}
      initialWargaResult={initialWargaResult}
    />
  );
}
