import { MenuPage } from "@/components/menu-page";
import { BluetoothPrinterPanel } from "@/components/pendaftaran/bluetooth-printer-dialog";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function OperasionalPrinterPage() {
  return (
    <MenuPage title="Printer Portabel">
      <div className="op-reveal" style={revealStyle(OP_REVEAL_DELAY.header)}>
        <BluetoothPrinterPanel variant="page" />
      </div>
    </MenuPage>
  );
}
