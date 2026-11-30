"use client";

import React, { useState } from "react";
import { Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { getServiceOutlineIcon } from "@/components/landing/service-cards";
import { cardStaggerStyle } from "@/components/ui/stagger";
import type { layanan_kesehatan } from "@prisma/client";

interface LayananKesehatanCardProps {
  item: layanan_kesehatan;
  focusIndex: number; // 1-based index (1, 2, 3, 4)
  animationIndex?: number;
  hasUnsavedDraft?: boolean;
  onEdit: (item: layanan_kesehatan) => void;
}

const FOCUS_TAGS: Record<string, string> = {
  KESEHATAN_IBU_DAN_ANAK: "Fokus 1: Ibu & Anak",
  LAYANAN_IMUNISASI_DASAR: "Fokus 2: Imunisasi",
  SKRINING_KESEHATAN_USIA_PRODUKTIF: "Fokus 3: Usia Produktif",
  KESEHATAN_LANSIA: "Fokus 4: Lansia",
};

/**
 * LayananKesehatanCard — §2.2 Tampilan Card View
 *
 * - Setiap card mewakili satu fokus layanan kesehatan.
 * - Tombol aksi Edit ditempatkan di sudut kanan bawah card (§2.2, _Global/03.md §16.1).
 * - Menggunakan outline icon + tooltip (§16.1).
 * - Menggunakan easing ease-in-out pada seluruh interaksi (§18.4).
 * - Efek hover magic bento hijau daun segar (§18.7).
 * - Tinggi seragam per baris & fluid scale (§13.2, §24.3).
 */
export function LayananKesehatanCard({
  item,
  focusIndex,
  animationIndex = 0,
  hasUnsavedDraft = false,
  onEdit,
}: LayananKesehatanCardProps) {
  const [showTooltip, setShowTooltip] = useState(false);

  const focusTag =
    FOCUS_TAGS[item.kategori_layanan] || `Fokus ${focusIndex}`;

  return (
    <div
      style={cardStaggerStyle(animationIndex, { baseDelayMs: 95, stepMs: 45, maxDelayMs: 220 })}
      className={cn(
        "op-reveal group relative flex flex-col justify-between h-full rounded-2xl bg-card p-5 sm:p-6",
        "border border-border/80 shadow-xs",
        "transition-[box-shadow,transform,border-color,background-color] duration-300 ease-in-out",
        // §18.7 Magic Bento hover hijau daun segar & soft-shadow
        "hover:border-primary/40 hover:shadow-[0_10px_25px_rgba(22,163,74,0.12)] hover:-translate-y-0.5",
        hasUnsavedDraft && "ring-2 ring-amber-400/70 border-amber-300 bg-amber-50/20"
      )}
    >
      {/* Bagian Konten Card */}
      <div className="flex-1">
        {/* Header Card: Ikon Visual + Tag Fokus */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 border border-primary/20 text-primary transition-all duration-300 group-hover:scale-105">
            {getServiceOutlineIcon(
              item.kategori_layanan,
              "h-7 w-7 text-emerald-600 group-hover:text-emerald-700 transition-colors duration-300"
            )}
          </div>

          <div className="flex flex-col items-end gap-1">
            <span className="rounded-full bg-secondary/80 px-2.5 py-0.5 text-[11px] font-semibold text-secondary-foreground">
              {focusTag}
            </span>
            {hasUnsavedDraft && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
                Draft Belum Disimpan
              </span>
            )}
          </div>
        </div>

        {/* Judul Layanan (§2.1, §2.6 maks 50 karakter) */}
        <h3 className="text-base font-bold text-foreground mb-2 line-clamp-2 tracking-tight group-hover:text-primary transition-colors duration-200">
          {item.judul_layanan}
        </h3>

        {/* Isi Penjelasan / Deskripsi (§2.1, §2.6 maks 500 karakter) */}
        <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed break-words whitespace-normal">
          {item.deskripsi_layanan}
        </p>
      </div>

      {/* Footer Card: Tombol Aksi di Pojok Kanan Bawah (§2.2, _Global/03.md §16.1) */}
      <div className="mt-5 pt-3 border-t border-border/50 flex items-center justify-end">
        {/* Tombol Aksi Edit (§16.1, §16.2) */}
        <div className="relative">
          <button
            type="button"
            id={`btn-edit-layanan-${item.id}`}
            aria-label={`Edit ${item.judul_layanan}`}
            onClick={() => onEdit(item)}
            onMouseEnter={() => setShowTooltip(true)}
            onMouseLeave={() => setShowTooltip(false)}
            onFocus={() => setShowTooltip(true)}
            onBlur={() => setShowTooltip(false)}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background",
              "text-muted-foreground transition-all duration-300 ease-in-out",
              "hover:border-primary hover:bg-primary hover:text-white hover:shadow-sm",
              "active:scale-95 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1"
            )}
          >
            <Pencil className="h-4 w-4" />
          </button>

          {/* Tooltip (§16.1) */}
          {showTooltip && (
            <div
              role="tooltip"
              className={cn(
                "absolute bottom-full right-0 z-50 mb-1.5",
                "whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-xs font-medium text-white shadow-md",
                "pointer-events-none animate-in fade-in zoom-in-95 duration-150"
              )}
            >
              Edit Layanan
              <span className="absolute right-3 top-full border-4 border-transparent border-t-gray-900" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
