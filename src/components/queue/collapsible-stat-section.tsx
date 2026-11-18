"use client";

import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";

interface CollapsibleStatSectionProps {
  children?: ReactNode;
  className?: string;
  defaultOpen?: boolean;
  storageKey?: string;
}

/**
 * Resolves the effective storage key for persisting collapsible stat cards state.
 * If storageKey is not explicitly provided, it derives a clean unique key
 * from the active module route (e.g. Kluster 2, Kluster 3, Pendaftaran, Bidan).
 */
export function resolveStorageKey(
  storageKey?: string,
  pathname?: string | null
): string | null {
  if (storageKey) return storageKey;
  const path = (
    pathname ||
    (typeof window !== "undefined" ? window.location.pathname : "") ||
    ""
  )
    .trim()
    .toLowerCase();

  if (!path) return null;
  if (path.includes("meja-kluster-2")) return "stat_cards_open_kluster_2";
  if (path.includes("meja-kluster-3")) return "stat_cards_open_kluster_3";
  if (path.includes("meja-pendaftaran")) return "stat_cards_open_pendaftaran";
  if (path.includes("bidan")) return "stat_cards_open_bidan";

  const cleanPath = path.replace(/^\/+|\/+$/g, "").replace(/\//g, "_");
  return cleanPath ? `stat_cards_open_${cleanPath}` : "stat_cards_open_default";
}

/**
 * Safely reads the saved open/collapsed state from browser localStorage.
 * Used inside useEffect to avoid SSR hydration mismatches.
 */
export function getSavedStatSectionState(
  storageKey: string | null,
  fallback = true
): boolean {
  if (typeof window === "undefined" || !storageKey) return fallback;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved !== null) {
      return saved === "true";
    }
  } catch {
    // Fallback jika akses localStorage dibatasi/dinonaktifkan
  }
  return fallback;
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function CollapsibleStatSection({
  children,
  className,
  defaultOpen = true,
  storageKey,
}: Readonly<CollapsibleStatSectionProps>) {
  const pathname = usePathname();
  const effectiveKey = resolveStorageKey(storageKey, pathname);

  // Initial state uses defaultOpen for SSR matching.
  const [isOpen, setIsOpen] = useState<boolean>(defaultOpen);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  // Transitions are intentionally disabled on mount so page refreshes never animate or flicker
  const [isTransitionEnabled, setIsTransitionEnabled] = useState<boolean>(false);

  // Synchronize state and portal target immediately before paint to prevent flicker
  useIsomorphicLayoutEffect(() => {
    // 1. Detect header portal target in MenuPage immediately before paint
    const el = document.getElementById("dashboard-header-toggle-portal");
    if (el) {
      setPortalTarget(el);
    }

    // 2. Synchronize with stored preference before browser paints
    if (effectiveKey) {
      const saved = getSavedStatSectionState(effectiveKey, defaultOpen);
      if (saved !== isOpen) {
        setIsOpen(saved);
      }
    }

    // 3. Enable transitions after initial paint so reload/refresh never animates or flickers
    const frameId = requestAnimationFrame(() => {
      setIsTransitionEnabled(true);
    });

    return () => cancelAnimationFrame(frameId);
  }, [effectiveKey, defaultOpen]);

  const handleToggle = () => {
    // Ensure transitions are active during manual interaction
    setIsTransitionEnabled(true);
    setIsOpen((prev) => {
      const next = !prev;
      if (effectiveKey) {
        try {
          localStorage.setItem(effectiveKey, String(next));
        } catch {
          // Fallback jika akses localStorage dibatasi/dinonaktifkan
        }
      }
      return next;
    });
  };

  const toggleButton = (
    <button
      id="btn-toggle-stat-cards"
      type="button"
      suppressHydrationWarning
      aria-expanded={isOpen}
      aria-controls="operational-stat-cards-section"
      aria-label={isOpen ? "Sembunyikan Ringkasan" : "Tampilkan Ringkasan"}
      title={isOpen ? "Sembunyikan Ringkasan" : "Tampilkan Ringkasan"}
      onClick={handleToggle}
      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/60 bg-background text-muted-foreground shadow-xs transition-colors hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring cursor-pointer shrink-0"
    >
      {isOpen ? (
        <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
      )}
    </button>
  );

  const inlineScript = effectiveKey
    ? `try{var k=${JSON.stringify(effectiveKey)};if(k&&localStorage.getItem(k)==="false"){var el=document.getElementById("operational-stat-cards-section");if(el){el.classList.remove("grid-rows-[1fr]","opacity-100");el.classList.add("grid-rows-[0fr]","opacity-0","pointer-events-none");el.setAttribute("aria-hidden","true");}}}catch(e){}`
    : undefined;

  return (
    <div className={cn("w-full", className)}>
      {/* ─── Tombol Toggle: di-portal ke header kanan atas sejajar judul, atau fallback di atas kartu ─── */}
      {portalTarget ? (
        createPortal(toggleButton, portalTarget)
      ) : (
        <div className="flex justify-end mb-3">
          {toggleButton}
        </div>
      )}

      {/* ─── Kontainer 4 Kartu Statistik dengan Animasi Collapse / Expand (§3) ─── */}
      <div
        id="operational-stat-cards-section"
        suppressHydrationWarning
        aria-hidden={!isOpen}
        className={cn(
          "grid overflow-hidden",
          isTransitionEnabled && "transition-all duration-300 ease-in-out",
          isOpen
            ? "grid-rows-[1fr] opacity-100"
            : "grid-rows-[0fr] opacity-0 pointer-events-none"
        )}
      >
        <div className="min-h-0 overflow-hidden">
          {children}
        </div>
      </div>
      {inlineScript ? (
        <script dangerouslySetInnerHTML={{ __html: inlineScript }} />
      ) : null}
    </div>
  );
}
