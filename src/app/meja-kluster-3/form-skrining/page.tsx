import { QueueScreeningGate } from "@/components/forms/queue-screening-gate";
import { MenuPage } from "@/components/menu-page";
import { validasiReferensiAntreanUntukForm } from "@/server/actions";

export default async function FormSkriningKluster3Page({
  searchParams,
}: Readonly<{ searchParams: Promise<{ antrean?: string | string[] }> }>) {
  const { antrean } = await searchParams;
  const context = await validasiReferensiAntreanUntukForm(
    "KLUSTER_3",
    typeof antrean === "string" ? antrean : undefined,
  );

  return (
    <MenuPage title="Form Skrining">
      <QueueScreeningGate category="KLUSTER_3" context={context} />
    </MenuPage>
  );
}