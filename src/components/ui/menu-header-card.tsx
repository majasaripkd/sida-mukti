import * as React from "react";
import { cn } from "@/lib/utils";
import { revealStyle } from "@/components/ui/stagger";

export interface MenuHeaderCardProps {
  /** Komponen ikon Lucide untuk ditampilkan di kotak ikon hijau. */
  icon: React.ElementType;
  /** Judul ringkas halaman submenu. */
  title: string;
  /** Badge kategori opsional di sebelah judul. */
  titleBadge?: React.ReactNode;
  /** Deskripsi singkat 1–2 baris menjelaskan tujuan halaman. */
  description: string;
  /** Kelas CSS tambahan opsional untuk kontainer kartu. */
  className?: string;
  /** Area tombol/aksi opsional di sisi kanan header (desktop/tablet) atau bawah (mobile). */
  actions?: React.ReactNode;
  /** Kelas CSS tambahan opsional untuk kontainer area aksi. */
  actionsClassName?: string;
  /** Jeda animasi op-reveal (ms). Default: 0. */
  delayMs?: number;
}

/**
 * MenuHeaderCard — Kartu header horizontal ringkas yang seragam untuk seluruh halaman submenu.
 * Sengaja tidak memakai 'use client' agar kompatibel di Server Component maupun Client Component.
 */
export function MenuHeaderCard({
  icon: Icon,
  title,
  titleBadge,
  description,
  className,
  actions,
  actionsClassName,
  delayMs = 0,
}: Readonly<MenuHeaderCardProps>) {
  const hasActions = Boolean(actions);
  const titleElement = titleBadge ? (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-sm sm:text-base font-bold text-gray-900 leading-tight whitespace-normal break-words">
        {title}
      </h2>
      <span className="inline-flex shrink-0">{titleBadge}</span>
    </div>
  ) : (
    <h2 className="text-sm sm:text-base font-bold text-gray-900 leading-tight">
      {title}
    </h2>
  );

  if (!hasActions) {
    return (
      <div
        style={revealStyle(delayMs)}
        className={cn(
          "op-reveal flex items-center gap-3 rounded-2xl border border-gray-100/90 bg-white px-4 py-3 shadow-sm",
          className,
        )}
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-green-100 bg-green-50 text-green-700">
          <Icon className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          {titleElement}
          <p className="mt-0.5 text-[11px] sm:text-xs text-gray-500 leading-snug">
            {description}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      style={revealStyle(delayMs)}
      className={cn(
        "op-reveal flex flex-col gap-3 rounded-2xl border border-gray-100/90 bg-white px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-green-100 bg-green-50 text-green-700">
          <Icon className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          {titleElement}
          <p className="mt-0.5 text-[11px] sm:text-xs text-gray-500 leading-snug">
            {description}
          </p>
        </div>
      </div>
      <div
        className={cn(
          "flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0 sm:justify-end",
          actionsClassName,
        )}
      >
        {actions}
      </div>
    </div>
  );
}
