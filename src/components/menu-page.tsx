import type { ReactNode } from "react";

interface MenuPageProps {
  children?: ReactNode;
  title: ReactNode;
  titleSuffix?: ReactNode;
}

/**
 * MenuPage — §19.2 Modul Operasional Ringkas
 *
 * Menerapkan Slide + Fade (op-slide-fade) saat halaman/menu dirender,
 * dan Micro-interactions (op-micro) pada elemen interaktif di dalamnya.
 */
export function MenuPage({ children, title, titleSuffix }: Readonly<MenuPageProps>) {
  return (
    // §19.2: op-slide-fade = Slide + Fade entrance ringkas (0.35s ease-in-out)
    <section aria-labelledby="page-title" className="space-y-6 op-slide-fade">
      {titleSuffix ? (
        <div className="flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 id="page-title" className="text-2xl font-semibold tracking-tight shrink-0 whitespace-nowrap">
              {title}
            </h1>
            {titleSuffix}
          </div>
          <div id="dashboard-header-toggle-portal" className="flex items-center shrink-0" />
        </div>
      ) : (
        <h1 id="page-title" className="text-2xl font-semibold tracking-tight shrink-0 whitespace-nowrap">
          {title}
        </h1>
      )}
      {children}
    </section>
  );
}

