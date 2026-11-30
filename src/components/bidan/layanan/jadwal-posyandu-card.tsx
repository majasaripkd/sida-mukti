"use client";

import React from "react";
import { Calendar, Clock, MapPin } from "lucide-react";
import { CardActions, type CardActionConfig } from "@/components/ui/card-actions";
import { cardStaggerStyle } from "@/components/ui/stagger";
import type { JadwalPosyanduItem } from "@/lib/validations/schema";
import { cn } from "@/lib/utils";

interface JadwalPosyanduCardProps {
  jadwal: JadwalPosyanduItem;
  onEdit: (jadwal: JadwalPosyanduItem) => void;
  onDelete: (jadwal: JadwalPosyanduItem) => void;
  animationIndex?: number;
  animationBaseDelay?: number;
  animationBatchSize?: number;
  className?: string;
}

/**
 * JadwalPosyanduCard — §3.2 Tampilan Card Jadwal Aktif
 *
 * - Menampilkan rincian hari, tanggal, jam operasional, dan RW sasaran (§3.2, §5.2).
 * - Tombol aksi Edit dan Hapus di pojok kanan bawah Card (_Global/03.md §16.1, §16.2).
 * - Easing ease-in-out pada interaksi hover/focus (_Global/03.md §18.4).
 * - Mendukung responsivitas CardGrid 4 kolom desktop / 2 kolom mobile (_Global/03.md §13.2).
 */
export function JadwalPosyanduCard({
  jadwal,
  onEdit,
  onDelete,
  animationIndex = 0,
  animationBaseDelay = 0,
  animationBatchSize = 16,
  className,
}: JadwalPosyanduCardProps) {
  const actions: CardActionConfig[] = [
    {
      type: "edit",
      label: "Edit Jadwal",
      onClick: () => onEdit(jadwal),
    },
    {
      type: "hapus",
      label: "Hapus Jadwal",
      onClick: () => onDelete(jadwal),
    },
  ];

  return (
    <article
      id={`jadwal-card-${jadwal.id}`}
      style={cardStaggerStyle(animationIndex, {
        baseDelayMs: animationBaseDelay,
        batchSize: animationBatchSize,
      })}
      className={cn(
        "op-reveal group relative flex flex-col justify-between rounded-2xl border bg-card p-2.5 sm:p-5 shadow-xs",
        "transition-[box-shadow,transform,border-color,background-color] duration-300 ease-in-out hover:-translate-y-1 hover:shadow-md",
        jadwal.isToday
          ? "border-primary/50 ring-2 ring-primary/20 bg-gradient-to-br from-card via-card to-primary/5"
          : "border-border hover:border-primary/40",
        className
      )}
    >
      <div>
        {/* Header Card: Wilayah RW & Badge Hari Ini */}
        <div className="flex items-center justify-between gap-1.5 sm:gap-2 mb-2 sm:mb-3">
          <span className="inline-flex items-center gap-1 sm:gap-1.5 px-1.5 py-0.5 sm:px-2.5 sm:py-1 rounded-md sm:rounded-lg text-[10px] sm:text-xs font-bold bg-primary/10 text-primary border border-primary/20 whitespace-nowrap">
            <MapPin className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-primary shrink-0" />
            Wilayah RW {jadwal.rw}
          </span>

          {jadwal.isToday && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 sm:px-2.5 sm:py-0.5 rounded-full text-[10px] sm:text-xs font-bold bg-primary text-primary-foreground shadow-xs animate-pulse whitespace-nowrap">
              Hari Ini
            </span>
          )}
        </div>

        {/* Hari & Tanggal Kegiatan */}
        <div className="mb-2 sm:mb-3">
          <div className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-primary">
            {jadwal.hari}
          </div>
          <h3 className="text-xs sm:text-base font-bold text-foreground leading-snug whitespace-nowrap">
            {jadwal.tanggalFormatted}
          </h3>
        </div>

        {/* Informasi Jam Operasional */}
        <div className="space-y-1.5 sm:space-y-2 pt-2 sm:pt-2.5 border-t border-border/60 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-md bg-muted text-primary shrink-0">
              <Calendar className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </div>
            <span className="text-[9.5px] sm:text-xs font-medium text-foreground whitespace-nowrap tracking-tight">
              {jadwal.hari}, {jadwal.tanggalFormatted}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-md bg-muted text-primary shrink-0">
              <Clock className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </div>
            <span className="text-[10px] sm:text-xs font-medium text-foreground whitespace-nowrap">
              {jadwal.jamOperasional}
            </span>
          </div>
        </div>
      </div>

      {/* Footer Card: Tombol Aksi di Pojok Kanan Bawah (§16.1) */}
      <div className="mt-3 sm:mt-4 pt-2 sm:pt-3 border-t border-border/40 flex items-center justify-end">
        {/* Tombol Aksi Edit & Hapus (§16.1, §16.2) */}
        <CardActions actions={actions} />
      </div>
    </article>
  );
}
