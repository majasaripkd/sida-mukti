import { MenuPage } from "@/components/menu-page";
import { PublicDisplayPanel } from "@/components/pendaftaran/public-display-dialog";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function OperasionalLayarPublikPage() {
  return (
    <MenuPage title="Layar Publik">
      <div className="op-reveal" style={revealStyle(OP_REVEAL_DELAY.header)}>
        <PublicDisplayPanel variant="page" />
      </div>
    </MenuPage>
  );
}
