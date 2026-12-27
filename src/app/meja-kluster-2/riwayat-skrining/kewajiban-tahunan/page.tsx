import { KewajibanTahunanKluster2Container } from "@/components/kluster-2/kewajiban-tahunan-container";
import { MenuPage } from "@/components/menu-page";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function KewajibanTahunanKluster2Page() {
  const initialAturanStatusUsia = await getAturanStatusUsiaAktif();

  return (
    <MenuPage title="Kewajiban Tahunan">
      <KewajibanTahunanKluster2Container
        initialAturanStatusUsia={initialAturanStatusUsia}
      />
    </MenuPage>
  );
}
