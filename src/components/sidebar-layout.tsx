'use client';

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useState, useEffect, useRef, useTransition } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { TopHeader } from "./top-header";
import { useKeyboardDetector } from "@/hooks/use-keyboard-detector";

export interface SidebarNavigationItem {
  href: string;
  label: string;
  icon?: React.ElementType;
  /** Jika true, item tidak dapat diklik dan tampil redup. */
  disabled?: boolean;
  /** Teks tooltip yang ditampilkan saat item disabled di-hover. */
  disabledTooltip?: string;
}

interface SidebarLayoutProps {
  children: ReactNode;
  items: readonly SidebarNavigationItem[];
  title: string;
}

export function SidebarLayout({
  children,
  items,
  title
}: Readonly<SidebarLayoutProps>) {
  const pathname = usePathname();
  const router = useRouter();
  const isKeyboardOpen = useKeyboardDetector();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  // React 19 transition hook untuk sinkronisasi navigasi Next.js secara instan dan bersamaan
  const [, startTransition] = useTransition();

  // Helper untuk reset posisi layar langsung otomatis di bagian paling atas secara instan
  const resetScrollToTop = () => {
    if (typeof window === 'undefined') return;

    try {
      if ('scrollRestoration' in window.history) {
        window.history.scrollRestoration = 'manual';
      }
    } catch {
      // Fallback jika akses window.history dibatasi
    }

    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;

    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  };

  // Reset scroll otomatis ke posisi paling atas saat rute berpindah atau refresh halaman
  useEffect(() => {
    resetScrollToTop();

    // Pastikan posisi tetap di paling atas setelah siklus render/commit DOM
    const rafId = requestAnimationFrame(() => {
      resetScrollToTop();
    });

    // Mengantisipasi render komponen dan layout shift asinkron
    const timerId = setTimeout(() => {
      resetScrollToTop();
    }, 0);

    const handleLoad = () => {
      resetScrollToTop();
    };

    window.addEventListener('load', handleLoad);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      window.removeEventListener('load', handleLoad);
    };
  }, [pathname]);


  // Sinkronisasi status preferensi buka/tutup (collapse/expand) sidebar ke browser storage
  useEffect(() => {
    try {
      const saved = localStorage.getItem('sidebar_collapsed');
      if (saved === 'true') {
        setIsCollapsed(true);
      }
    } catch {
      // Fallback jika akses localStorage dibatasi/dinonaktifkan pada browser
    }

    // Berikan jeda mikro agar React selesai melakukan commit render state `isCollapsed` ke DOM
    // sebelum kelas pelindung preload dicabut dan transisi CSS diaktifkan.
    const timer = setTimeout(() => {
      setIsMounted(true);
      const el = document.getElementById('desktop-sidebar');
      if (el) {
        el.classList.remove('sidebar-preload-collapsed');
      }
    }, 50);

    return () => clearTimeout(timer);
  }, []);

  const handleToggle = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('sidebar_collapsed', String(next));
      } catch {
        // Fallback aman
      }
      return next;
    });
  };

  // Helper to determine if a route is active
  const isActive = (href: string) => {
    // Bersihkan query parameter (misal: ?antrean=...) untuk membandingkan base pathname
    const hrefPath = href.split("?")[0] || href;
    if (hrefPath === '/') return pathname === hrefPath;
    return pathname === hrefPath || pathname?.startsWith(hrefPath + "/");
  };

  // Helper untuk menentukan apakah item menu aktif berdasarkan rute aktif saat ini
  const isItemActive = (href: string) => {
    return isActive(href);
  };

  // Tangani klik pada menu sidebar / bottom nav untuk transisi instan dan tersinkronisasi
  const handleNavClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string
  ) => {
    // 1. Jika rute yang diklik sudah sama dengan rute aktif saat ini, abaikan
    if (pathname === href) {
      e.preventDefault();
      return;
    }

    e.preventDefault();

    // Reset posisi scroll ke paling atas secara instan
    resetScrollToTop();

    // 2. Jalankan navigasi router di dalam React transition secara instan
    // Perubahan menu aktif dan render konten halaman baru akan berpindah bersamaan
    startTransition(() => {
      router.push(href, { scroll: false });
    });
  };

  return (
    <div className="flex min-h-screen flex-col bg-muted/40 text-foreground md:flex-row">
      {/* DESKTOP SIDEBAR */}
      <aside
        id="desktop-sidebar"
        suppressHydrationWarning
        className={`hidden md:flex flex-col border-r bg-background md:sticky md:top-0 md:h-screen md:shrink-0 z-20 ${isMounted ? "transition-all duration-300" : ""
          } ${isCollapsed ? "w-[4.5rem]" : "w-[15rem]"}`}
      >
        {/* Style & Script sinkron sebelum paint untuk mencegah FOUC (flash expand) saat refresh browser */}
        <style
          dangerouslySetInnerHTML={{
            __html: `
              #desktop-sidebar.sidebar-preload-collapsed {
                width: 4.5rem !important;
                transition: none !important;
              }
              #desktop-sidebar.sidebar-preload-collapsed .sidebar-text {
                max-width: 0 !important;
                opacity: 0 !important;
                margin-left: 0 !important;
                display: none !important;
              }
              #desktop-sidebar.sidebar-preload-collapsed .sidebar-toggle-btn {
                margin-left: auto !important;
                margin-right: auto !important;
              }
              #desktop-sidebar.sidebar-preload-collapsed .sidebar-link {
                width: 2.5rem !important;
                height: 2.5rem !important;
                padding-left: 0 !important;
                padding-right: 0 !important;
                margin-left: auto !important;
                margin-right: auto !important;
                justify-content: center !important;
              }
            `,
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                if (localStorage.getItem('sidebar_collapsed') === 'true') {
                  var el = document.getElementById('desktop-sidebar');
                  if (el) el.classList.add('sidebar-preload-collapsed');
                }
              } catch (e) {}
            `,
          }}
        />

        <div className="flex h-16 shrink-0 items-center border-b px-3 overflow-hidden">
          <div
            className={`flex items-center min-w-0 flex-1 overflow-hidden transition-all duration-300 ease-in-out ${isCollapsed ? "max-w-0 opacity-0" : "max-w-[10rem] opacity-100 pl-1"
              }`}
          >
            <span className="sidebar-text text-lg font-semibold truncate whitespace-nowrap">
              {title}
            </span>
          </div>
          <button
            onClick={handleToggle}
            className={`sidebar-toggle-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-muted transition-all duration-300 ${isCollapsed ? "mx-auto" : "ml-auto"
              }`}
            title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
            aria-label={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
            aria-expanded={!isCollapsed}
          >
            {isCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        </div>

        <nav aria-label={`Navigasi ${title}`} className="flex flex-1 flex-col gap-2 p-3">
          {items.map((item) => {
            const active = isItemActive(item.href);
            const Icon = item.icon;
            const isDisabled = item.disabled === true && !active;
            const tooltipText = isDisabled
              ? (item.disabledTooltip ?? "Menu belum dapat diakses")
              : item.label;

            return (
              <div key={item.href} className="group relative">
                <Link
                  className={`sidebar-link flex items-center rounded-md text-sm transition-colors duration-300 ease-in-out ${active
                    ? "bg-primary text-primary-foreground font-medium shadow-xs"
                    : isDisabled
                      ? "text-muted-foreground/40 cursor-not-allowed select-none"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    } ${isCollapsed
                      ? "h-10 w-10 justify-center mx-auto px-0"
                      : "h-10 w-full px-3"
                    }`}
                  href={item.href}
                  prefetch={!isDisabled}
                  scroll={false}
                  onMouseEnter={() => { if (!isDisabled) router.prefetch(item.href); }}
                  onTouchStart={() => { if (!isDisabled) router.prefetch(item.href); }}
                  onClick={(e) => {
                    if (isDisabled) {
                      e.preventDefault();
                      return;
                    }
                    // Eksekusi resetScrollToTop saat navigasi: onClick={resetScrollToTop}
                    handleNavClick(e, item.href);
                  }}
                  aria-label={item.label}
                  aria-current={active ? "page" : undefined}
                  aria-disabled={isDisabled ? "true" : undefined}
                  tabIndex={isDisabled ? -1 : undefined}
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                    {Icon && (
                      <Icon
                        size={20}
                        className={`transition-colors duration-300 ease-in-out ${active ? "fill-primary-foreground text-primary" : ""}`}
                      />
                    )}
                  </span>
                  <span
                    className={`sidebar-text whitespace-nowrap overflow-hidden transition-all duration-300 ease-in-out ${isCollapsed
                      ? "max-w-0 opacity-0 ml-0"
                      : "max-w-[10rem] opacity-100 ml-3"
                      }`}
                  >
                    {item.label}
                  </span>
                </Link>

                {/* Tooltip: saat collapsed tampilkan label, saat disabled tampilkan pesan disabled */}
                {(isCollapsed || isDisabled) && (
                  <div
                    role="tooltip"
                    className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded bg-foreground px-2 py-1 text-xs font-medium text-background shadow-md opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    {tooltipText}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </aside>

      {/* MAIN CONTENT AREA */}
      <div className="flex flex-1 flex-col min-w-0">
        <TopHeader title={title} />

        <div className="relative flex-1 flex flex-col min-w-0">
          {/* §19.2 Modul Operasional — Slide + Fade on each navigation */}
          {/* key={pathname} ensures re-mount and re-animation on route change */}
          <main
            ref={mainRef}
            key={pathname}
            className="flex-1 p-4 md:p-8 pb-24 md:pb-8 op-slide-fade overflow-x-clip"
          >
            {children}
          </main>
        </div>
      </div>

      {/* MOBILE / TABLET BOTTOM NAVIGATION */}
      {/* Hide on desktop (md:hidden). Hide if keyboard is open to prevent covering forms. */}
      {!isKeyboardOpen && (
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t bg-background pb-safe pt-2 px-2 shadow-[0_-4px_24px_-4px_rgba(0,0,0,0.08)]">
          <nav className="flex items-center justify-around w-full" aria-label="Bottom Navigation">
            {items.map((item) => {
              const active = isItemActive(item.href);
              const Icon = item.icon;
              const isDisabled = item.disabled === true && !active;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={!isDisabled}
                  scroll={false}
                  onMouseEnter={() => { if (!isDisabled) router.prefetch(item.href); }}
                  onTouchStart={() => { if (!isDisabled) router.prefetch(item.href); }}
                  onClick={(e) => {
                    if (isDisabled) {
                      e.preventDefault();
                      return;
                    }
                    // Eksekusi resetScrollToTop saat navigasi: onClick={resetScrollToTop}
                    handleNavClick(e, item.href);
                  }}
                  aria-current={active ? "page" : undefined}
                  aria-disabled={isDisabled ? "true" : undefined}
                  tabIndex={isDisabled ? -1 : undefined}
                  className={`flex-1 basis-0 min-w-0 flex flex-col items-center justify-center gap-1 py-1 px-1 text-center ${isDisabled ? "pointer-events-none" : ""}`}
                >
                  {/* Pill Highlight Indicator */}
                  <div className={`flex items-center justify-center rounded-full px-4 py-1 transition-colors duration-300 ease-in-out ${active
                    ? "bg-primary text-primary-foreground"
                    : isDisabled
                      ? "text-muted-foreground/40"
                      : "text-muted-foreground"
                    }`}>
                    {Icon && (
                      <Icon
                        size={20}
                        className={`transition-colors duration-300 ease-in-out ${active ? "fill-primary-foreground stroke-primary-foreground" : ""}`}
                      />
                    )}
                  </div>
                  <span className={`text-[10px] font-medium tracking-tight truncate max-w-full text-center leading-tight transition-colors duration-300 ease-in-out ${active
                    ? "text-primary font-bold"
                    : isDisabled
                      ? "text-muted-foreground/40"
                      : "text-muted-foreground"
                    }`}>
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>
      )}
    </div>
  );
}
