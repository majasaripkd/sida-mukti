'use client';

import { useId, useState, useRef, type KeyboardEvent } from "react";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";

export interface TabNavigationItem {
  id: string;
  label: string;
  badge?: number | string;
}

export interface TabNavigationProps {
  label: string;
  tabs: readonly TabNavigationItem[];
  activeTab?: string;
  onTabChange?: (tabId: string) => void;
  defaultValue?: string;
  className?: string;
}

/**
 * Navigasi Tingkat Kedua (_Global/03.md §5.4, §4.1)
 *
 * - Ditempatkan di area atas content body, tepat di bawah Top Header (§5.4).
 * - Mendukung horizontal scroll apabila jumlah tab melebihi lebar layar (§5.4).
 * - Active state menggunakan background highlight hijau daun segar (primary) per §4.1 & §5.3.
 * - Menerapkan keyboard navigation (ArrowLeft, ArrowRight, Home, End) untuk kepatuhan WCAG 2.1 AA (§2.1).
 */
export function TabNavigation({
  label,
  tabs,
  activeTab,
  onTabChange,
  defaultValue,
  className = "",
}: Readonly<TabNavigationProps>) {
  const [internalActiveTab, setInternalActiveTab] = useState(
    defaultValue ?? tabs[0]?.id ?? ""
  );
  const tabListId = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const isControlled = activeTab !== undefined;
  const currentActiveTab = isControlled ? activeTab : internalActiveTab;

  const handleSelect = (tabId: string) => {
    if (!isControlled) {
      setInternalActiveTab(tabId);
    }
    onTabChange?.(tabId);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (tabs.length === 0) return;

    let nextIndex = index;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      nextIndex = (index + 1) % tabs.length;
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else if (e.key === "Home") {
      e.preventDefault();
      nextIndex = 0;
    } else if (e.key === "End") {
      e.preventDefault();
      nextIndex = tabs.length - 1;
    } else {
      return;
    }

    const nextTab = tabs[nextIndex];
    if (nextTab) {
      handleSelect(nextTab.id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div
      aria-label={label}
      className={`op-reveal flex w-full gap-2 overflow-x-auto border-b border-border/60 pb-2 scrollbar-hide ${className}`}
      id={tabListId}
      role="tablist"
      style={revealStyle(OP_REVEAL_DELAY.tabs)}
    >
      {tabs.map((tab, idx) => {
        const isActive = tab.id === currentActiveTab;

        return (
          <button
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            aria-selected={isActive}
            aria-controls={`panel-${tab.id}`}
            className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-colors duration-300 ease-in-out select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${
              isActive
                ? "bg-primary text-primary-foreground font-medium shadow-xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
            id={`${tabListId}-tab-${tab.id}`}
            key={tab.id}
            onClick={() => handleSelect(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            role="tab"
            tabIndex={isActive ? 0 : -1}
            type="button"
          >
            <span className="flex items-center gap-1.5">
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-xs font-semibold transition-colors duration-300 ease-in-out ${
                    isActive
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

