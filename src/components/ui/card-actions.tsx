"use client";

import React, { useState } from "react";
import { Eye, Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type CardActionType = "lihat" | "edit" | "hapus" | string;

export interface CardActionConfig {
  type: CardActionType;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  /** Jika false, tombol ini tidak dirender. Default true. */
  show?: boolean;
  /** Menandai apakah tombol dinonaktifkan (disabled). */
  disabled?: boolean;
  /** Teks tooltip khusus (misalnya saat tombol disabled). Default memakai label. */
  tooltip?: string;
  className?: string;
}

interface CardActionsProps {
  actions: CardActionConfig[];
  className?: string;
  idPrefix?: string;
  /** Arah alignment tooltip: 'auto' (default) atau 'left' untuk grup tombol sisi kiri kartu. */
  tooltipAlign?: "auto" | "left";
}

/**
 * Komponen tombol aksi Card — §16
 *
 * - Ditempatkan di pojok kanan bawah Card (§16.1).
 * - Menggunakan outline icon + tooltip (§16.1).
 * - Jumlah dan jenis tombol dinamis sesuai konfigurasi menu (§16.2).
 */
export function CardActions({
  actions,
  className,
  idPrefix,
  tooltipAlign = "auto",
}: CardActionsProps) {
  const [activeTooltip, setActiveTooltip] = useState<string | null>(null);

  // Default icon per aksi standar jika tidak disuplai
  const defaultIcons: Record<string, React.ReactNode> = {
    lihat: <Eye className="h-4 w-4" />,
    edit: <Pencil className="h-4 w-4" />,
    hapus: <Trash2 className="h-4 w-4" />,
  };

  const visibleActions = actions.filter((a) => a.show !== false);

  return (
    <div
      className={cn(
        "flex items-center gap-1.5",
        className
      )}
    >
      {visibleActions.map((action, idx) => {
        const icon = action.icon ?? defaultIcons[action.type] ?? null;
        const tooltipId = idPrefix
          ? `card-action-${idPrefix}-${action.type}-${idx}`
          : `card-action-${action.type}-${idx}`;

        const isLast = idx === visibleActions.length - 1;
        const tooltipText = action.tooltip ?? action.label;
        const isLongText = tooltipText.length >= 18;
        const alignLeft = tooltipAlign === "left" && (idx === 0 || isLongText);
        const alignRight = !alignLeft && (isLast || isLongText);

        return (
          <div
            key={idx}
            className="relative inline-flex"
            onMouseEnter={() => setActiveTooltip(tooltipId)}
            onMouseLeave={() => setActiveTooltip(null)}
          >
            <button
              type="button"
              id={tooltipId}
              aria-label={tooltipText}
              aria-disabled={action.disabled}
              disabled={action.disabled}
              onClick={(e) => {
                if (action.disabled) {
                  e.preventDefault();
                  return;
                }
                action.onClick();
              }}
              onFocus={() => setActiveTooltip(tooltipId)}
              onBlur={() => setActiveTooltip(null)}
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded-full border border-transparent",
                "text-gray-500 transition-all duration-300 ease-in-out",
                action.disabled
                  ? "cursor-not-allowed opacity-40 bg-gray-50 text-gray-400 border-gray-200 hover:bg-gray-50 hover:border-gray-200 hover:text-gray-400 active:scale-100 shadow-none pointer-events-auto"
                  : "hover:border-gray-200 hover:bg-gray-100 hover:text-gray-800 active:scale-95",
                "focus:outline-none focus:ring-2 focus:ring-offset-1",
                action.type === "hapus"
                  ? "hover:border-red-200 hover:bg-red-50 hover:text-red-600 focus:ring-red-400"
                  : "focus:ring-green-500",
                action.className,
                action.disabled && "cursor-not-allowed opacity-40 bg-gray-50 text-gray-400 border-gray-200 hover:bg-gray-50 hover:border-gray-200 hover:text-gray-400 active:scale-100 shadow-none"
              )}
            >
              {icon}
            </button>

            {/* Tooltip */}
            {activeTooltip === tooltipId && (
              <div
                role="tooltip"
                className={cn(
                  "absolute bottom-full z-50 mb-1.5 pointer-events-none",
                  alignLeft
                    ? "left-0"
                    : alignRight
                      ? "right-0"
                      : "left-1/2 -translate-x-1/2"
                )}
              >
                <div
                  className={cn(
                    "relative w-max max-w-[200px] whitespace-normal text-center leading-tight break-words",
                    "rounded-md bg-gray-800 px-2.5 py-1 text-xs font-medium text-white shadow-lg",
                    "animate-in fade-in zoom-in-95 duration-150"
                  )}
                >
                  {tooltipText}
                  {/* Arrow */}
                  <span
                    className={cn(
                      "absolute top-full border-4 border-transparent border-t-gray-800",
                      alignLeft
                        ? "left-3"
                        : alignRight
                          ? "right-3"
                          : "left-1/2 -translate-x-1/2"
                    )}
                  />
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
