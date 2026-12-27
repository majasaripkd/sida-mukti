import { MenuPage } from "@/components/menu-page";
import { AudioConfigPanel } from "@/components/queue/audio-config-dialog";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function OperasionalAudioPage() {
  return (
    <MenuPage title="Audio">
      <div className="op-reveal" style={revealStyle(OP_REVEAL_DELAY.header)}>
        <AudioConfigPanel variant="page" />
      </div>
    </MenuPage>
  );
}
