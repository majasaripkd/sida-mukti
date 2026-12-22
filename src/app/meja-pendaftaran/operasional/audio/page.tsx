import { MenuPage } from "@/components/menu-page";
import { AudioConfigPanel } from "@/components/queue/audio-config-dialog";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function OperasionalAudioPage() {
  return (
    <MenuPage title="Audio">
      <p
        className="op-reveal -mt-4 text-sm text-muted-foreground"
        style={revealStyle(OP_REVEAL_DELAY.header)}
      >
        Atur suara panggilan antrean, audio layar publik, dan perangkat speaker.
      </p>
      <div className="op-reveal" style={revealStyle(OP_REVEAL_DELAY.content)}>
        <AudioConfigPanel variant="page" />
      </div>
    </MenuPage>
  );
}
