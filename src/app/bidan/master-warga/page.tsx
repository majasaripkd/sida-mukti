import { getJumlahSasaranIndividu, listWargaPaginated } from "@/server/data";
import { MasterWargaContainer } from "@/components/bidan/master-warga/master-warga-container";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Halaman Menu Master Warga Bidan — §1.1
 *
 * Menampilkan:
 * 1. 10 Card View Sasaran Individu (Slider System) (§1.2, §2)
 * 2. Area Pengelolaan Data Warga (§4)
 * 3. Filter Status Keaktifan Warga (default Aktif) (§5)
 * 4. Data Warga — Card View dengan Infinite Scroll (§6)
 * 5. Sinkronisasi Real-Time (§23.3, _Global/01.md §1.2)
 */
export default async function MasterWargaPage() {
  // Cakupan tampilan awal menggunakan status_keaktifan_warga = 'Aktif' secara default (§5.2)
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
      initialSasaran={initialSasaran}
      initialWargaResult={initialWargaResult}
    />
  );
}
