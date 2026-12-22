import { MenuPage } from "@/components/menu-page";
import { PublicDisplayPanel } from "@/components/pendaftaran/public-display-dialog";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function OperasionalLayarPublikPage() {
  return (
    <MenuPage title="Layar Publik">
      <p
        className="op-reveal -mt-4 text-sm text-muted-foreground"
        style={revealStyle(OP_REVEAL_DELAY.header)}
      >
        Kelola sesi pairing layar TV atau proyektor ruang tunggu secara nirkabel.
      </p>
      <div className="op-reveal" style={revealStyle(OP_REVEAL_DELAY.content)}>
        <PublicDisplayPanel variant="page" />
      </div>
    </MenuPage>
  );
}
