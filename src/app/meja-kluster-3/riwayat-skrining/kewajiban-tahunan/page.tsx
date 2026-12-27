import { KewajibanTahunanKluster3Container } from "@/components/kluster-3/kewajiban-tahunan-container";
import { MenuPage } from "@/components/menu-page";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function KewajibanTahunanKluster3Page() {
  return (
    <MenuPage title="Kewajiban Tahunan">
      <KewajibanTahunanKluster3Container />
    </MenuPage>
  );
}
