"use client";

import React, { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { resolveServiceOutlineIcon } from "@/components/landing/service-cards";
import { cardStaggerStyle } from "@/components/ui/stagger";
import type { layanan_kesehatan } from "@prisma/client";

interface LayananKesehatanCardProps {
  item: layanan_kesehatan;
  focusIndex: number;
  animationIndex?: number;
  hasUnsavedDraft?: boolean;
  onEdit: (item: layanan_kesehatan) => void;
  onDelete: (item: layanan_kesehatan) => void;
}

const DEFAULT_FOCUS_TAGS: Record<string, string> = {
  KESEHATAN_IBU_DAN_ANAK: "Ibu & Anak",
  LAYANAN_IMUNISASI_DASAR: "Imunisasi",
  SKRINING_KESEHATAN_USIA_PRODUKTIF: "Usia Produktif",
  KESEHATAN_LANSIA: "Lansia",
};

/**
 * LayananKesehatanCard — Card View Layanan Kesehatan Admin (Dinamis)
 * - Badge fokus singkat tampil satu baris rapi (whitespace-nowrap).
 * - Tombol aksi Edit & Hapus berada di sudut kanan bawah card dengan outline icon + tooltip.
 */
export function LayananKesehatanCard({
  item,
  focusIndex,
  animationIndex = 0,
  hasUnsavedDraft = false,
  onEdit,
  onDelete,
}: LayananKesehatanCardProps) {
  const [activeTooltip, setActiveTooltip] = useState<"edit" | "delete" | null>(null);

  const customLabel = item.label_fokus?.trim();
  const focusTag =
    customLabel ||
    (item.kategori_layanan ? DEFAULT_FOCUS_TAGS[item.kategori_layanan] : null) ||
    `Fokus ${focusIndex}`;

  return (
    <div
      style={cardStaggerStyle(animationIndex, { baseDelayMs: 65, stepMs: 45, maxDelayMs: 220 })}
      className={cn(
        "op-reveal group relative flex flex-col justify-between h-full rounded-2xl bg-card p-5 sm:p-6",
        "border border-border/80 shadow-xs",
        "transition-[box-shadow,transform,border-color,background-color] duration-300 ease-in-out",
        "hover:border-primary/40 hover:shadow-[0_10px_25px_rgba(22,163,74,0.12)] hover:-translate-y-0.5",
        hasUnsavedDraft && "ring-2 ring-amber-400/70 border-amber-300 bg-amber-50/20",
      )}
    >
      {/* Bagian Konten Card */}
      <div className="flex-1 min-w-0">
        {/* Header Card: Ikon Visual + Badge Fokus 1 Baris */}
        <div className="flex items-start justify-between gap-2.5 mb-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 border border-primary/20 text-primary transition-all duration-300 group-hover:scale-105">
            {resolveServiceOutlineIcon(
              item.ikon_key,
              item.kategori_layanan,
              "h-6 w-6 text-emerald-600 group-hover:text-emerald-700 transition-colors duration-300",
            )}
          </div>

          <div className="flex flex-col items-end gap-1 min-w-0 max-w-[calc(100%-3.5rem)]">
            <span
              title={focusTag}
              className="inline-block max-w-full truncate whitespace-nowrap rounded-full bg-secondary/80 px-2.5 py-0.5 text-[11px] font-semibold text-secondary-foreground"
            >
              {focusTag}
            </span>
            {hasUnsavedDraft && (
              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500 animate-pulse" />
                Draft Belum Disimpan
              </span>
            )}
          </div>
        </div>

        {/* Judul Layanan (maks 50 karakter) */}
        <h3 className="text-base font-bold text-foreground mb-2 line-clamp-2 tracking-tight group-hover:text-primary transition-colors duration-200">
          {item.judul_layanan}
        </h3>

        {/* Isi Penjelasan / Deskripsi (maks 500 karakter) */}
        <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed break-words whitespace-normal">
          {item.deskripsi_layanan}
        </p>
      </div>

      {/* Footer Card: Tombol Aksi Edit & Hapus di Pojok Kanan Bawah */}
      <div className="mt-5 pt-3 border-t border-border/50 flex items-center justify-end gap-1.5">
        {/* Tombol Aksi Edit */}
        <div className="relative">
          <button
            type="button"
            id={`btn-edit-layanan-${item.id}`}
            aria-label={`Edit ${item.judul_layanan}`}
            onClick={() => onEdit(item)}
            onMouseEnter={() => setActiveTooltip("edit")}
            onMouseLeave={() => setActiveTooltip(null)}
            onFocus={() => setActiveTooltip("edit")}
            onBlur={() => setActiveTooltip(null)}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background",
              "text-muted-foreground transition-all duration-300 ease-in-out",
              "hover:border-primary hover:bg-primary hover:text-white hover:shadow-sm",
              "active:scale-95 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1",
            )}
          >
            <Pencil className="h-4 w-4" />
          </button>

          {activeTooltip === "edit" && (
            <div
              role="tooltip"
              className={cn(
                "absolute bottom-full right-0 z-50 mb-1.5",
                "whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-xs font-medium text-white shadow-md",
                "pointer-events-none animate-in fade-in zoom-in-95 duration-150",
              )}
            >
              Edit Layanan
              <span className="absolute right-3 top-full border-4 border-transparent border-t-gray-900" />
            </div>
          )}
        </div>

        {/* Tombol Aksi Hapus */}
        <div className="relative">
          <button
            type="button"
            id={`btn-delete-layanan-${item.id}`}
            aria-label={`Hapus ${item.judul_layanan}`}
            onClick={() => onDelete(item)}
            onMouseEnter={() => setActiveTooltip("delete")}
            onMouseLeave={() => setActiveTooltip(null)}
            onFocus={() => setActiveTooltip("delete")}
            onBlur={() => setActiveTooltip(null)}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background",
              "text-muted-foreground transition-all duration-300 ease-in-out",
              "hover:border-red-500 hover:bg-red-500 hover:text-white hover:shadow-sm",
              "active:scale-95 focus:outline-none focus:ring-2 focus:ring-red-400 focus:ring-offset-1",
            )}
          >
            <Trash2 className="h-4 w-4" />
          </button>

          {activeTooltip === "delete" && (
            <div
              role="tooltip"
              className={cn(
                "absolute bottom-full right-0 z-50 mb-1.5",
                "whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-xs font-medium text-white shadow-md",
                "pointer-events-none animate-in fade-in zoom-in-95 duration-150",
              )}
            >
              Hapus Layanan
              <span className="absolute right-3 top-full border-4 border-transparent border-t-gray-900" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
