'use client';

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useState, useEffect, useRef, useTransition } from "react";
import { createPortal } from "react-dom";
import {
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  X,
  Check,
} from "lucide-react";

import { TopHeader } from "./top-header";
import { HeaderSyncProvider } from "./header-sync-provider";
import { useKeyboardDetector } from "@/hooks/use-keyboard-detector";

export interface SidebarNavigationIndicator {
  /** Titik warna status koneksi (opsional). */
  dot?: {
    className: string;
    /** Variasi warna opsional saat item berada di latar aktif solid (bg-primary). */
    activeClassName?: string;
    label: string;
  };
  /** Badge angka status koneksi, misalnya jumlah layar publik aktif (opsional). */
  badge?: {
    count: number;
    label: string;
  };
}

export interface SidebarNavigationSubItem {
  href: string;
  label: string;
  /** Deskripsi singkat 1 baris untuk tampilan Bottom Sheet mobile/tablet. */
  description?: string;
  icon?: React.ElementType;
  /** Tandai submenu sebagai pilihan utama/default (mis. Warga Belum Skrining). */
  isDefault?: boolean;
  /** Indikator status koneksi opsional (titik warna atau badge angka). */
  indicator?: SidebarNavigationIndicator;
}

export interface SidebarNavigationItem {
  href: string;
  label: string;
  /** Label ringkas khusus Bottom Navigation mobile (< sm) agar 6 menu tidak overflow. */
  shortLabel?: string;
  icon?: React.ElementType;
  /** Jika true, item tidak dapat diklik dan tampil redup. */
  disabled?: boolean;
  /** Teks tooltip yang ditampilkan saat item disabled di-hover. */
  disabledTooltip?: string;
  /** Daftar submenu untuk menu bercabang. */
  children?: readonly SidebarNavigationSubItem[];
  /** Base path grup menu untuk mencocokkan status aktif (mis. "/bidan/master-warga"). */
  matchPath?: string;
  /**
   * Jika true, mengklik menu induk di sidebar expanded selalu membuka submenu
   * sekaligus langsung mengarahkan ke rute default (`href`).
   */
  alwaysNavigateToDefault?: boolean;
  /** Indikator status koneksi ringkas opsional (titik warna atau badge angka). */
  indicator?: SidebarNavigationIndicator;
}

function renderNavIndicator(
  indicator: SidebarNavigationIndicator | undefined,
  mode: 'inline-parent' | 'inline-sub' | 'collapsed-corner' | 'bottom-corner' | 'sheet',
  isSolidActive: boolean
) {
  if (!indicator) return null;

  const isCorner = mode === 'collapsed-corner' || mode === 'bottom-corner';
  const badge = indicator.badge && indicator.badge.count > 0 ? indicator.badge : null;
  const dot = indicator.dot ?? null;

  if (badge) {
    const displayCount = badge.count > 99 ? '99+' : String(badge.count);
    const colorClass = isSolidActive
      ? 'bg-primary-foreground text-primary'
      : 'bg-primary text-primary-foreground';

    if (isCorner) {
      const posClass = mode === 'bottom-corner' ? '-top-0.5 right-0.5' : '-top-1.5 -right-1.5';
      return (
        <>
          <span
            title={badge.label}
            aria-hidden="true"
            className={`pointer-events-none absolute ${posClass} flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-0.5 text-[8px] font-extrabold leading-none shadow-xs ring-2 ring-background ${colorClass}`}
          >
            {displayCount}
          </span>
          <span className="sr-only">{badge.label}</span>
        </>
      );
    }

    const spacingClass =
      mode === 'inline-parent'
        ? 'sidebar-inline-indicator ml-1.5'
        : mode === 'sheet'
          ? 'ml-1'
          : 'ml-auto';

    return (
      <>
        <span
          title={badge.label}
          aria-hidden="true"
          className={`${spacingClass} inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none shadow-xs ring-1 ring-background ${colorClass}`}
        >
          {displayCount}
        </span>
        <span className="sr-only">{badge.label}</span>
      </>
    );
  }

  if (dot) {
    const dotClass = isSolidActive && dot.activeClassName ? dot.activeClassName : dot.className;

    if (isCorner) {
      const posClass = mode === 'bottom-corner' ? 'top-0 right-1.5' : '-top-1 -right-1';
      return (
        <>
          <span
            title={dot.label}
            aria-hidden="true"
            className={`pointer-events-none absolute ${posClass} flex h-2 w-2 rounded-full ring-2 ring-background ${dotClass}`}
          />
          <span className="sr-only">{dot.label}</span>
        </>
      );
    }

    const spacingClass =
      mode === 'inline-parent'
        ? 'sidebar-inline-indicator ml-1.5'
        : mode === 'sheet'
          ? 'ml-1'
          : 'ml-auto';

    return (
      <>
        <span
          title={dot.label}
          aria-hidden="true"
          className={`${spacingClass} flex h-2 w-2 shrink-0 rounded-full ring-1 ring-background ${dotClass}`}
        />
        <span className="sr-only">{dot.label}</span>
      </>
    );
  }

  return null;
}

interface SidebarLayoutProps {
  children: ReactNode;
  items: readonly SidebarNavigationItem[];
  title: string;
  /** Teks judul khusus tampilan pada header sidebar desktop (tidak mengubah identitas internal `title`). */
  displayTitle?: string;
  /** Label peran khusus tampilan pada header sidebar desktop (mis. "Kader" atau "(Bidan)"). */
  roleLabel?: string;
  /** Tata letak label peran terhadap judul pada header sidebar desktop. */
  roleLabelLayout?: "stacked" | "inline";
  /** Slot opsional di footer pojok kiri bawah sidebar desktop (di luar area scroll navigasi). */
  sidebarFooter?: (context: { isCollapsed: boolean }) => ReactNode;
  /** Slot opsional di pojok kanan atas TopHeader untuk tampilan tablet/mobile (< lg). */
  headerAccountSlot?: ReactNode;
}

function getGroupKey(item: SidebarNavigationItem): string {
  return item.matchPath ?? item.href;
}

function matchRoutePath(pathname: string | null, href: string): boolean {
  const hrefPath = href.split("?")[0] || href;
  if (hrefPath === '/') return pathname === hrefPath;
  return pathname === hrefPath || Boolean(pathname?.startsWith(hrefPath + "/"));
}

export function SidebarLayout({
  children,
  items,
  title,
  displayTitle,
  roleLabel,
  roleLabelLayout = "stacked",
  sidebarFooter,
  headerAccountSlot,
}: Readonly<SidebarLayoutProps>) {
  const headerTitle = displayTitle ?? title;
  const pathname = usePathname();
  const router = useRouter();
  const isKeyboardOpen = useKeyboardDetector();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [activeSheetKey, setActiveSheetKey] = useState<string | null>(null);
  const [expandedTooltip, setExpandedTooltip] = useState<{
    text: string;
    top: number;
    left: number;
  } | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const item of items) {
      if (!item.children || item.children.length === 0) continue;
      const isGroupMatch =
        item.children.some((child) => matchRoutePath(pathname, child.href)) ||
        matchRoutePath(pathname, item.matchPath ?? item.href);
      if (isGroupMatch) {
        initial[getGroupKey(item)] = true;
      }
    }
    return initial;
  });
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

  // Helper to determine if a route is active
  const isActive = (href: string) => {
    // Bersihkan query parameter (misal: ?antrean=...) untuk membandingkan base pathname
    return matchRoutePath(pathname, href);
  };

  // Helper untuk menentukan apakah item menu induk aktif berdasarkan rute aktif saat ini
  const isItemActive = (item: SidebarNavigationItem) => {
    if (item.children && item.children.length > 0) {
      if (item.children.some((child) => isActive(child.href))) {
        return true;
      }
      if (item.matchPath) {
        return isActive(item.matchPath);
      }
    }
    return isActive(item.href);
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

  // Buka otomatis grup submenu yang memuat halaman aktif & tutup Bottom Sheet saat rute berubah
  useEffect(() => {
    setActiveSheetKey(null);
    setExpandedTooltip(null);

    setOpenGroups((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const item of items) {
        if (!item.children || item.children.length === 0) continue;
        const key = getGroupKey(item);
        const groupActive =
          item.children.some((child) => matchRoutePath(pathname, child.href)) ||
          matchRoutePath(pathname, item.matchPath ?? item.href);
        if (groupActive && !next[key]) {
          next[key] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [pathname, items]);

  // Tutup Bottom Sheet otomatis ketika keyboard virtual terbuka
  useEffect(() => {
    if (isKeyboardOpen && activeSheetKey !== null) {
      setActiveSheetKey(null);
    }
  }, [isKeyboardOpen, activeSheetKey]);

  // Kunci scroll latar & dukungan tombol Escape saat Bottom Sheet terbuka
  useEffect(() => {
    if (activeSheetKey === null) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveSheetKey(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeSheetKey]);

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
    setExpandedTooltip(null);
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

  // Tangani klik pada menu sidebar / bottom nav / flyout / bottom sheet untuk transisi instan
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

  const handleParentExpandedClick = (
    e: React.MouseEvent<HTMLAnchorElement | HTMLButtonElement>,
    item: SidebarNavigationItem
  ) => {
    const key = getGroupKey(item);
    const active = isItemActive(item);

    // Khusus menu seperti Master Warga: selalu buka daftar submenu sekaligus arahkan ke default
    if (item.alwaysNavigateToDefault) {
      setOpenGroups((prev) => ({ ...prev, [key]: true }));
      if (pathname === item.href) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      resetScrollToTop();
      startTransition(() => {
        router.push(item.href, { scroll: false });
      });
      return;
    }

    // Menu bercabang lainnya:
    // - Jika di luar grup, buka submenu sekaligus arahkan ke rute default
    // - Jika sudah di dalam grup, buka/tutup daftar submenu (accordion toggle)
    if (!active) {
      setOpenGroups((prev) => ({ ...prev, [key]: true }));
      e.preventDefault();
      resetScrollToTop();
      startTransition(() => {
        router.push(item.href, { scroll: false });
      });
      return;
    }

    e.preventDefault();
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const prefetchGroup = (item: SidebarNavigationItem) => {
    router.prefetch(item.href);
    if (item.children) {
      for (const child of item.children) {
        router.prefetch(child.href);
      }
    }
  };

  const showDisabledTooltipAt = (el: HTMLElement, text: string) => {
    const rect = el.getBoundingClientRect();
    setExpandedTooltip({
      text,
      top: rect.top + rect.height / 2,
      left: rect.right + 12,
    });
  };

  const activeSheetItem =
    activeSheetKey !== null
      ? items.find(
          (item) =>
            item.children &&
            item.children.length > 0 &&
            getGroupKey(item) === activeSheetKey
        ) ?? null
      : null;

  return (
    <div className="flex min-h-screen flex-col bg-muted/40 text-foreground lg:flex-row">
      {/* DESKTOP SIDEBAR */}
      <aside
        id="desktop-sidebar"
        suppressHydrationWarning
        className={`hidden lg:flex flex-col border-r bg-background lg:sticky lg:top-0 lg:h-screen lg:shrink-0 z-20 ${isMounted ? "transition-[width] duration-300 ease-in-out" : ""
          } ${isCollapsed ? "w-[var(--sidebar-collapsed-width,4.5rem)]" : "w-[var(--sidebar-expanded-width,16.5rem)]"}`}
      >
        {/* Style & Script sinkron sebelum paint untuk mencegah FOUC (flash expand) saat refresh browser */}
        <style
          dangerouslySetInnerHTML={{
            __html: `
              #desktop-sidebar {
                --sidebar-expanded-width: 16.5rem;
                --sidebar-collapsed-width: 4.5rem;
              }
              #desktop-sidebar.sidebar-preload-collapsed {
                width: var(--sidebar-collapsed-width, 4.5rem) !important;
                transition: none !important;
              }
              #desktop-sidebar.sidebar-preload-collapsed .sidebar-text,
              #desktop-sidebar.sidebar-preload-collapsed .sidebar-chevron,
              #desktop-sidebar.sidebar-preload-collapsed .sidebar-submenu,
              #desktop-sidebar.sidebar-preload-collapsed .sidebar-inline-indicator {
                max-width: 0 !important;
                opacity: 0 !important;
                margin-left: 0 !important;
                display: none !important;
              }
              #desktop-sidebar.sidebar-preload-collapsed .sidebar-footer-text {
                grid-template-columns: 0fr !important;
                grid-template-rows: 0fr !important;
                opacity: 0 !important;
                margin-left: 0 !important;
                overflow: hidden !important;
                pointer-events: none !important;
                transition: none !important;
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
              #desktop-sidebar.sidebar-preload-collapsed .sidebar-footer-btn {
                width: 2.5rem !important;
                max-width: 2.5rem !important;
                height: 2.5rem !important;
                padding: 1px !important;
                margin-left: auto !important;
                margin-right: auto !important;
                border-color: transparent !important;
                background-color: transparent !important;
                transition: none !important;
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
            aria-hidden={isCollapsed || undefined}
            className={`sidebar-text flex items-center min-w-0 flex-1 overflow-hidden transition-all duration-300 ease-in-out ${isCollapsed ? "max-w-0 opacity-0" : "max-w-[13rem] opacity-100 pl-1 pr-1"
              }`}
          >
            {roleLabel ? (
              roleLabelLayout === "inline" ? (
                <div className="flex min-w-0 items-baseline gap-1.5 overflow-hidden whitespace-nowrap">
                  <span className="shrink-0 text-lg font-semibold leading-tight text-foreground">
                    {headerTitle}
                  </span>
                  <span className="truncate text-xs font-semibold leading-tight text-secondary-foreground">
                    {roleLabel}
                  </span>
                </div>
              ) : (
                <div className="flex min-w-0 flex-col justify-center">
                  <span className="truncate whitespace-nowrap text-lg font-semibold leading-tight text-foreground">
                    {headerTitle}
                  </span>
                  <span className="mt-0.5 truncate whitespace-nowrap text-xs font-semibold leading-tight text-secondary-foreground">
                    {roleLabel}
                  </span>
                </div>
              )
            ) : (
              <span className="truncate whitespace-nowrap text-lg font-semibold text-foreground">
                {headerTitle}
              </span>
            )}
          </div>
          <button
            type="button"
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

        <nav
          aria-label={`Navigasi ${title}`}
          className={`flex flex-1 flex-col gap-1.5 px-2.5 py-3 ${isCollapsed ? "overflow-visible" : "overflow-y-auto overflow-x-hidden sidebar-scrollbar-thin"}`}
        >
          {items.map((item) => {
            const hasChildren = Boolean(item.children && item.children.length > 0);
            const groupKey = getGroupKey(item);
            const active = isItemActive(item);
            const Icon = item.icon;
            const isDisabled = item.disabled === true && !active;
            const isGroupOpen = Boolean(openGroups[groupKey]);
            const tooltipText = isDisabled
              ? (item.disabledTooltip ?? "Menu belum dapat diakses")
              : item.label;
            const submenuId = `sidebar-submenu-${groupKey.replace(/[^a-zA-Z0-9_-]/g, "-")}`;

            if (hasChildren && item.children) {
              return (
                <div
                  key={groupKey}
                  className="group relative"
                  onKeyDown={(e) => {
                    if (isCollapsed && e.key === 'Escape') {
                      (document.activeElement as HTMLElement | null)?.blur?.();
                    }
                  }}
                >
                  <Link
                    className={`sidebar-link flex items-center rounded-md text-sm transition-colors duration-200 ease-in-out ${active
                      ? isCollapsed
                        ? "bg-primary text-primary-foreground font-medium shadow-xs"
                        : "bg-primary/10 text-primary font-medium"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                      } ${isCollapsed
                        ? "h-10 w-10 justify-center mx-auto px-0"
                        : "h-10 w-full px-3"
                      }`}
                    href={item.href}
                    prefetch={true}
                    scroll={false}
                    onMouseEnter={() => prefetchGroup(item)}
                    onTouchStart={() => prefetchGroup(item)}
                    onClick={(e) => {
                      if (isCollapsed) {
                        // Eksekusi resetScrollToTop saat navigasi: onClick={resetScrollToTop}
                        handleNavClick(e, item.href);
                        return;
                      }
                      handleParentExpandedClick(e, item);
                    }}
                    aria-label={item.label}
                    aria-expanded={!isCollapsed ? isGroupOpen : undefined}
                    aria-controls={!isCollapsed ? submenuId : undefined}
                    aria-haspopup={isCollapsed ? "menu" : undefined}
                    aria-current={active && !item.children.some((c) => isActive(c.href)) ? "page" : undefined}
                  >
                    <span className="relative flex h-5 w-5 shrink-0 items-center justify-center">
                      {Icon && (
                        <Icon
                          size={20}
                          className={`transition-colors duration-200 ease-in-out ${active
                            ? isCollapsed
                              ? "fill-primary-foreground text-primary"
                              : "text-primary"
                            : ""
                            }`}
                        />
                      )}
                      {isCollapsed && renderNavIndicator(item.indicator, 'collapsed-corner', active)}
                    </span>
                    <span
                      className={`sidebar-text flex-1 min-w-0 text-left whitespace-nowrap overflow-hidden truncate transition-all duration-300 ease-in-out ${isCollapsed
                        ? "max-w-0 opacity-0 ml-0"
                        : "max-w-[11rem] opacity-100 ml-3"
                        }`}
                    >
                      {item.label}
                    </span>
                    {!isCollapsed && renderNavIndicator(item.indicator, 'inline-parent', false)}
                    {!isCollapsed && (
                      <ChevronDown
                        size={16}
                        aria-hidden="true"
                        className={`sidebar-chevron ml-2 shrink-0 transition-transform duration-200 ease-in-out ${isGroupOpen ? "rotate-180" : ""
                          } ${active ? "text-primary" : "text-muted-foreground/80"}`}
                      />
                    )}
                  </Link>

                  {/* Expanded Accordion Submenu */}
                  {!isCollapsed && (
                    <div
                      id={submenuId}
                      aria-hidden={!isGroupOpen}
                      className={`sidebar-submenu grid transition-[grid-template-rows,opacity] duration-200 ease-in-out ${isGroupOpen
                        ? "grid-rows-[1fr] opacity-100 mt-1"
                        : "grid-rows-[0fr] opacity-0 pointer-events-none"
                        }`}
                    >
                      <div className="overflow-hidden">
                        <div className="ml-[1.125rem] border-l border-border/80 pl-2 py-0.5 flex flex-col gap-1">
                          {item.children.map((sub) => {
                            const subActive = isActive(sub.href);
                            const SubIcon = sub.icon;

                            return (
                              <Link
                                key={sub.href}
                                href={sub.href}
                                title={sub.label}
                                prefetch={true}
                                scroll={false}
                                tabIndex={isGroupOpen ? undefined : -1}
                                onMouseEnter={() => router.prefetch(sub.href)}
                                onTouchStart={() => router.prefetch(sub.href)}
                                onClick={(e) => {
                                  // Eksekusi resetScrollToTop saat navigasi: onClick={resetScrollToTop}
                                  handleNavClick(e, sub.href);
                                }}
                                aria-current={subActive ? "page" : undefined}
                                className={`flex items-center gap-2 rounded-md px-2 py-2 text-[13px] transition-colors duration-200 ease-in-out ${subActive
                                  ? "bg-primary text-primary-foreground font-medium shadow-xs"
                                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
                                  }`}
                              >
                                {SubIcon && (
                                  <SubIcon
                                    size={15}
                                    aria-hidden="true"
                                    className="shrink-0"
                                  />
                                )}
                                <span className={sub.indicator ? "flex-1 min-w-0 truncate whitespace-nowrap" : "truncate whitespace-nowrap"}>
                                  {sub.label}
                                </span>
                                {renderNavIndicator(sub.indicator, 'inline-sub', subActive)}
                              </Link>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Collapsed Floating Flyout Submenu */}
                  {isCollapsed && (
                    <div
                      role="menu"
                      aria-label={`Submenu ${item.label}`}
                      className="pointer-events-none absolute left-full top-0 z-50 pl-2 opacity-0 transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
                    >
                      <div className="min-w-[13.5rem] rounded-xl border border-border bg-popover p-1.5 shadow-lg">
                        <div className="border-b border-border/60 px-2.5 py-1.5 mb-1">
                          <p className="text-xs font-semibold text-foreground whitespace-nowrap">
                            {item.label}
                          </p>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          {item.children.map((sub) => {
                            const subActive = isActive(sub.href);
                            const SubIcon = sub.icon;

                            return (
                              <Link
                                key={sub.href}
                                href={sub.href}
                                role="menuitem"
                                prefetch={true}
                                scroll={false}
                                onMouseEnter={() => router.prefetch(sub.href)}
                                onTouchStart={() => router.prefetch(sub.href)}
                                onClick={(e) => {
                                  (e.currentTarget as HTMLElement).blur();
                                  // Eksekusi resetScrollToTop saat navigasi: onClick={resetScrollToTop}
                                  handleNavClick(e, sub.href);
                                }}
                                aria-current={subActive ? "page" : undefined}
                                className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition-colors duration-150 whitespace-nowrap ${subActive
                                  ? "bg-primary text-primary-foreground font-medium shadow-xs"
                                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
                                  }`}
                              >
                                {SubIcon && (
                                  <SubIcon
                                    size={15}
                                    aria-hidden="true"
                                    className="shrink-0"
                                  />
                                )}
                                <span className={sub.indicator ? "flex-1 min-w-0 truncate" : "truncate"}>{sub.label}</span>
                                {renderNavIndicator(sub.indicator, 'inline-sub', subActive)}
                              </Link>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div
                key={item.href}
                className="group relative"
                onMouseEnter={(e) => {
                  if (!isCollapsed && isDisabled) {
                    showDisabledTooltipAt(e.currentTarget, tooltipText);
                  }
                }}
                onMouseLeave={() => {
                  if (!isCollapsed && isDisabled) {
                    setExpandedTooltip(null);
                  }
                }}
                onFocus={(e) => {
                  if (!isCollapsed && isDisabled) {
                    showDisabledTooltipAt(e.currentTarget, tooltipText);
                  }
                }}
                onBlur={() => {
                  if (!isCollapsed && isDisabled) {
                    setExpandedTooltip(null);
                  }
                }}
              >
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
                      : "max-w-[11.5rem] opacity-100 ml-3"
                      }`}
                  >
                    {item.label}
                  </span>
                </Link>

                {/* Tooltip saat collapsed (tanpa clipping) */}
                {isCollapsed && (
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

        {/* Footer opsional sidebar desktop (di luar area scroll navigasi) */}
        {sidebarFooter && (
          <div className="sidebar-footer shrink-0 border-t border-border/80 px-2.5 py-2.5">
            {sidebarFooter({ isCollapsed })}
          </div>
        )}

        {/* Tooltip fixed untuk item disabled saat sidebar expanded agar tidak terpotong overflow-y-auto */}
        {!isCollapsed && expandedTooltip && (
          <div
            role="tooltip"
            style={{ top: expandedTooltip.top, left: expandedTooltip.left }}
            className="pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded bg-foreground px-2 py-1 text-xs font-medium text-background shadow-md"
          >
            {expandedTooltip.text}
          </div>
        )}
      </aside>

      {/* MAIN CONTENT AREA */}
      <HeaderSyncProvider>
        <div className="flex flex-1 flex-col min-w-0">
          <TopHeader title={title} accountSlot={headerAccountSlot} />

          <div className="relative flex-1 flex flex-col min-w-0">
            {/* key={pathname} ensures re-mount and clean top-to-bottom reveal on route change */}
            <main
              ref={mainRef}
              key={pathname}
              className="flex-1 p-4 md:p-6 lg:p-8 pb-24 lg:pb-8 overflow-x-clip"
            >
              {children}
            </main>
          </div>
        </div>
      </HeaderSyncProvider>

      {/* MOBILE / TABLET BOTTOM NAVIGATION (EXPANDING PILL) */}
      {/* Hide on desktop (lg:hidden). Hide if keyboard is open to prevent covering forms. */}
      {!isKeyboardOpen && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-border/80 bg-background/95 backdrop-blur-md pb-safe pt-2 px-1.5 min-[360px]:px-2 sm:px-4 shadow-[0_-4px_24px_-4px_rgba(0,0,0,0.08)]">
          <nav
            className="mx-auto flex w-full max-w-lg md:max-w-xl items-center justify-between gap-0.5 min-[360px]:gap-1 sm:gap-2"
            aria-label="Bottom Navigation"
          >
            {items.map((item) => {
              const hasChildren = Boolean(item.children && item.children.length > 0);
              const groupKey = getGroupKey(item);
              const active = isItemActive(item);
              const Icon = item.icon;
              const isDisabled = item.disabled === true && !active;
              const isSheetOpen = hasChildren && activeSheetKey === groupKey;

              const itemStateClass = active
                ? "shrink-0 h-9 min-[360px]:h-10 rounded-full bg-primary px-2.5 min-[360px]:px-3 sm:px-4 text-primary-foreground shadow-sm"
                : isSheetOpen
                  ? "shrink-0 h-9 w-9 min-[360px]:h-10 min-[360px]:w-10 rounded-full bg-primary/15 text-primary"
                  : isDisabled
                    ? "shrink-0 h-9 w-9 min-[360px]:h-10 min-[360px]:w-10 rounded-full text-muted-foreground/40"
                    : "shrink-0 h-9 w-9 min-[360px]:h-10 min-[360px]:w-10 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground";

              const content = (
                <>
                  <span className="relative flex h-5 w-5 shrink-0 items-center justify-center">
                    {Icon && (
                      <Icon
                        size={19}
                        aria-hidden="true"
                        className={`transition-colors duration-300 ease-in-out ${active ? "text-primary-foreground" : ""}`}
                      />
                    )}
                    {renderNavIndicator(item.indicator, 'bottom-corner', active)}
                  </span>
                  <span
                    aria-hidden={!active || undefined}
                    className={`grid transition-[grid-template-columns,opacity,margin] duration-300 ease-in-out ${
                      active
                        ? "grid-cols-[1fr] opacity-100 ml-1 min-[360px]:ml-1.5"
                        : "grid-cols-[0fr] opacity-0 ml-0"
                    }`}
                  >
                    <span className="overflow-hidden whitespace-nowrap text-[11px] min-[360px]:text-xs font-semibold leading-none tracking-tight">
                      {item.shortLabel ? (
                        <>
                          <span className="sm:hidden">{item.shortLabel}</span>
                          <span className="hidden sm:inline">{item.label}</span>
                        </>
                      ) : (
                        item.label
                      )}
                    </span>
                  </span>
                </>
              );

              if (hasChildren) {
                return (
                  <button
                    key={groupKey}
                    type="button"
                    aria-label={item.label}
                    title={item.label}
                    aria-haspopup="dialog"
                    aria-expanded={isSheetOpen}
                    aria-current={active ? "page" : undefined}
                    onMouseEnter={() => prefetchGroup(item)}
                    onTouchStart={() => prefetchGroup(item)}
                    onClick={() => {
                      prefetchGroup(item);
                      setActiveSheetKey((prev) => (prev === groupKey ? null : groupKey));
                    }}
                    className={`inline-flex items-center justify-center transition-all duration-300 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-95 cursor-pointer ${itemStateClass}`}
                  >
                    {content}
                  </button>
                );
              }

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={!isDisabled}
                  scroll={false}
                  aria-label={item.label}
                  title={item.label}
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
                  className={`inline-flex items-center justify-center transition-all duration-300 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${isDisabled ? "pointer-events-none" : "active:scale-95"} ${itemStateClass}`}
                >
                  {content}
                </Link>
              );
            })}
          </nav>
        </div>
      )}

      {/* MOBILE / TABLET BOTTOM SHEET SUBMENU (< lg) */}
      {isMounted && !isKeyboardOpen && activeSheetItem && activeSheetItem.children && createPortal(
        <div
          className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bottom-sheet-submenu-title"
        >
          {/* Overlay gelap transparan */}
          <div
            className="absolute inset-0 bg-slate-900/45 backdrop-blur-[2px] animate-in fade-in duration-200"
            onClick={() => setActiveSheetKey(null)}
            aria-hidden="true"
          />

          {/* Panel Bottom Sheet */}
          <div
            className="relative z-10 flex max-h-[75vh] w-full flex-col rounded-t-2xl border-t border-border bg-background shadow-2xl pb-safe animate-in slide-in-from-bottom duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Indikator handle halus */}
            <div className="flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
              <div className="h-1 w-10 rounded-full bg-muted-foreground/25" />
            </div>

            {/* Header Bottom Sheet */}
            <div className="flex items-start justify-between gap-3 border-b border-border/70 px-5 pt-2 pb-3.5 shrink-0">
              <div className="min-w-0">
                <h2
                  id="bottom-sheet-submenu-title"
                  className="text-base font-semibold text-foreground truncate"
                >
                  {activeSheetItem.label}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Pilih submenu
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheetKey(null)}
                aria-label="Tutup submenu"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border/80 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-95"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {/* Daftar Submenu */}
            <div className="overflow-y-auto px-4 py-3 space-y-1.5">
              {activeSheetItem.children.map((sub) => {
                const subActive = isActive(sub.href);
                const SubIcon = sub.icon;

                return (
                  <Link
                    key={sub.href}
                    href={sub.href}
                    prefetch={true}
                    scroll={false}
                    onMouseEnter={() => router.prefetch(sub.href)}
                    onTouchStart={() => router.prefetch(sub.href)}
                    onClick={(e) => {
                      setActiveSheetKey(null);
                      // Eksekusi resetScrollToTop saat navigasi: onClick={resetScrollToTop}
                      handleNavClick(e, sub.href);
                    }}
                    aria-current={subActive ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors duration-200 ${subActive
                      ? "border-primary/40 bg-primary/10 text-foreground"
                      : "border-border/70 bg-card text-foreground hover:bg-muted/70 active:bg-muted"
                      }`}
                  >
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${subActive
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "bg-muted text-muted-foreground"
                        }`}
                    >
                      {SubIcon && <SubIcon size={18} aria-hidden="true" />}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-sm font-semibold truncate ${subActive ? "text-primary" : "text-foreground"
                            }`}
                        >
                          {sub.label}
                        </span>
                        {sub.isDefault && (
                          <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary leading-none">
                            Utama
                          </span>
                        )}
                      </div>
                      {sub.description && (
                        <p className="text-xs text-muted-foreground truncate mt-0.5">
                          {sub.description}
                        </p>
                      )}
                    </div>

                    {renderNavIndicator(sub.indicator, 'sheet', false)}

                    {subActive && (
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
                        aria-label="Halaman aktif"
                      >
                        <Check size={14} aria-hidden="true" />
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
