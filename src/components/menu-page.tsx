import type { ReactNode } from "react";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";

interface MenuPageProps {
  children?: ReactNode;
  title: ReactNode;
  titleSuffix?: ReactNode;
}

/**
 * MenuPage — Stage 1 kemunculan bertahap modul operasional
 *
 * Pembungkus terluar membiarkan bagian di dalamnya (judul/tabs -> statistik -> kontrol -> konten)
 * muncul bertahap dari atas ke bawah tanpa animasi blok ganda.
 */
export function MenuPage({ children, title, titleSuffix }: Readonly<MenuPageProps>) {
  return (
    <section aria-labelledby="page-title" className="space-y-6">
      {titleSuffix ? (
        <div
          className="op-reveal flex items-center justify-between gap-2 sm:gap-4"
          style={revealStyle(OP_REVEAL_DELAY.header)}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 id="page-title" className="text-2xl font-semibold tracking-tight shrink-0 whitespace-nowrap">
              {title}
            </h1>
            {titleSuffix}
          </div>
          <div id="dashboard-header-toggle-portal" className="flex items-center shrink-0" />
        </div>
      ) : (
        <h1
          id="page-title"
          className="op-reveal text-2xl font-semibold tracking-tight shrink-0 whitespace-nowrap"
          style={revealStyle(OP_REVEAL_DELAY.header)}
        >
          {title}
        </h1>
      )}
      {children}
    </section>
  );
}

