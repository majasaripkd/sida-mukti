import { MenuPage } from "@/components/menu-page";
import { BluetoothPrinterPanel } from "@/components/pendaftaran/bluetooth-printer-dialog";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function OperasionalPrinterPage() {
  return (
    <MenuPage title="Printer Portabel">
      <p
        className="op-reveal -mt-4 text-sm text-muted-foreground"
        style={revealStyle(OP_REVEAL_DELAY.header)}
      >
        Hubungkan printer thermal Bluetooth untuk mencetak struk antrean warga.
      </p>
      <div className="op-reveal" style={revealStyle(OP_REVEAL_DELAY.content)}>
        <BluetoothPrinterPanel variant="page" />
      </div>
    </MenuPage>
  );
}
