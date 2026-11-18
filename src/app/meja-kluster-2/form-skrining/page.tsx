import { QueueScreeningGate } from "@/components/forms/queue-screening-gate";
import { MenuPage } from "@/components/menu-page";
import { validasiReferensiAntreanUntukForm } from "@/server/actions";

export default async function FormSkriningKluster2Page({
  searchParams,
}: Readonly<{ searchParams: Promise<{ antrean?: string | string[] }> }>) {
  const { antrean } = await searchParams;
  const context = await validasiReferensiAntreanUntukForm(
    "KLUSTER_2",
    typeof antrean === "string" ? antrean : undefined,
  );

  return (
    <MenuPage title="Form Skrining">
      <QueueScreeningGate category="KLUSTER_2" context={context} />
    </MenuPage>
  );
}