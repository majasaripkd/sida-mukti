import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Standar jeda bertahap (ms) dari atas ke bawah untuk seluruh modul operasional:
 * - Stage 1: Header / judul halaman + bar navigasi tab
 * - Stage 2: Banner info / kartu statistik / ringkasan sasaran
 * - Stage 3: Panel kontrol (pencarian, filter, chips, tombol aksi)
 * - Stage 4: Area konten utama (grafik, struktur, form, grid kartu / empty state)
 */
export const OP_REVEAL_DELAY = {
  header: 0,
  tabs: 45,
  banner: 70,
  statsBase: 80,
  statsStep: 45,
  controls: 135,
  content: 185,
  subControls: 55,
  subContent: 110,
} as const;

export interface CardStaggerOptions {
  /** Jeda awal untuk batch pertama (ms) */
  baseDelayMs?: number;
  /** Selisih jeda antar kartu berurutan (ms) */
  stepMs?: number;
  /** Batas maksimum akumulasi jeda agar daftar panjang tidak terasa lambat (ms) */
  maxDelayMs?: number;
  /** Ukuran batch infinite scroll agar item lanjutan muncul instan dengan riak singkat */
  batchSize?: number;
}

/**
 * Menghasilkan CSS custom property `--op-delay` untuk kelas `.op-reveal` / `.op-reveal-fade`.
 */
export function revealStyle(delayMs = 0): React.CSSProperties {
  return {
    "--op-delay": `${Math.max(0, Math.round(delayMs))}ms`,
  } as React.CSSProperties;
}

/**
 * Menghitung jeda staggered per kartu yang aman untuk daftar panjang maupun infinite scroll.
 */
export function getCardStaggerDelay(
  index: number,
  {
    baseDelayMs = 0,
    stepMs = 35,
    maxDelayMs = 280,
    batchSize = 16,
  }: CardStaggerOptions = {}
): number {
  const safeIndex = Math.max(0, index);
  const safeBatchSize = Math.max(1, batchSize);
  const isInitialBatch = safeIndex < safeBatchSize;

  if (isInitialBatch) {
    return baseDelayMs + Math.min(safeIndex * stepMs, maxDelayMs);
  }

  const batchLocalIndex = safeIndex % safeBatchSize;
  return Math.min(batchLocalIndex * 24, 140);
}

/**
 * Menghasilkan style `--op-delay` siap pakai untuk item kartu/list dengan `.op-reveal`.
 */
export function cardStaggerStyle(
  index: number,
  options?: CardStaggerOptions
): React.CSSProperties {
  return revealStyle(getCardStaggerDelay(index, options));
}

/**
 * Menghasilkan style delay untuk `.skeleton-stagger` yang melebihi kelas utilitas statis.
 */
export function skeletonStaggerStyle(delayMs: number): React.CSSProperties {
  return {
    animationDelay: `${Math.max(0, Math.round(delayMs))}ms`,
  };
}

interface OperationalCardSkeletonProps {
  /** Jumlah kartu placeholder yang ditampilkan */
  count?: number;
  /** Kelas grid responsif yang persis sama dengan grid konten asli */
  gridClassName?: string;
  /** Kelas tambahan untuk tiap kartu placeholder */
  cardClassName?: string;
  /** Jumlah baris placeholder di bagian badan kartu */
  bodyRows?: number;
  /** Tampilkan footer placeholder pada kartu */
  showFooter?: boolean;
  /** Jeda awal sebelum kartu skeleton pertama muncul */
  baseDelayMs?: number;
}

/**
 * Skeleton grid kartu seragam bergaya shimmer bertahap yang selaras dengan loading tingkat rute.
 */
export function OperationalCardSkeleton({
  count = 8,
  gridClassName = "grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-4",
  cardClassName,
  bodyRows = 3,
  showFooter = true,
  baseDelayMs = 40,
}: Readonly<OperationalCardSkeletonProps>) {
  return (
    <div
      className={gridClassName}
      aria-busy="true"
      aria-label="Memuat daftar data"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          style={skeletonStaggerStyle(baseDelayMs + Math.min(idx * 35, 240))}
          className={cn(
            "skeleton-stagger rounded-2xl border border-gray-100 bg-white p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-3",
            cardClassName
          )}
        >
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="h-4 w-3/4 rounded-md bg-gray-200/80 shimmer-soft" />
              <div className="h-5 w-14 shrink-0 rounded-full bg-gray-100 shimmer-soft" />
            </div>
            <div className="space-y-1.5 pt-1">
              {Array.from({ length: bodyRows }).map((__, rowIdx) => (
                <div
                  key={rowIdx}
                  className={cn(
                    "h-3 rounded bg-gray-100 shimmer-soft",
                    rowIdx % 2 === 0 ? "w-5/6" : "w-2/3"
                  )}
                />
              ))}
            </div>
          </div>
          {showFooter ? (
            <div className="pt-2.5 border-t border-gray-100 flex items-center justify-end gap-2">
              <div className="h-7 w-16 rounded-lg bg-gray-100 shimmer-soft" />
              <div className="h-7 w-7 rounded-lg bg-gray-100 shimmer-soft" />
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

interface OperationalRouteSkeletonProps {
  /** Label aksesibilitas untuk pembaca layar */
  ariaLabel: string;
}

/**
 * Skeleton tingkat rute yang seragam untuk keempat modul operasional:
 * Stage 1 (header judul) -> Stage 2 (4 kartu statistik 2/4 kolom)
 * -> Stage 3 (panel filter & pencarian) -> Stage 4 (grid kartu 2/4 kolom).
 */
export function OperationalRouteSkeleton({
  ariaLabel,
}: Readonly<OperationalRouteSkeletonProps>) {
  return (
    <div aria-label={ariaLabel} aria-busy="true" className="space-y-6">
      {/* Stage 1: Header Judul + Aksi Kanan */}
      <div className="skeleton-stagger flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-44 rounded-lg shimmer-soft" />
          <div className="h-7 w-24 rounded-full shimmer-soft" />
        </div>
        <div className="h-9 w-9 rounded-lg shimmer-soft" />
      </div>

      {/* Stage 2: 4 Kartu Statistik (2 kolom mobile/tablet, 4 kolom desktop) */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            style={skeletonStaggerStyle(i * 40)}
            className="skeleton-stagger rounded-2xl border border-border/50 bg-card/80 p-4 sm:p-5 shadow-xs flex flex-col items-center justify-center gap-2.5"
          >
            <div className="h-4 w-24 rounded-md shimmer-soft" />
            <div className="h-8 w-16 rounded-md shimmer-soft" />
            <div className="h-3.5 w-28 rounded-md shimmer-soft" />
          </div>
        ))}
      </div>

      {/* Stage 3: Panel Kontrol (Pencarian & Filter) */}
      <div
        style={skeletonStaggerStyle(180)}
        className="skeleton-stagger flex flex-col gap-3 rounded-2xl border border-border/50 bg-card/80 p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="h-10 w-full max-w-md rounded-xl shimmer-soft" />
        <div className="flex items-center gap-2">
          <div className="h-10 w-28 rounded-xl shimmer-soft" />
          <div className="h-10 w-24 rounded-xl shimmer-soft" />
        </div>
      </div>

      {/* Stage 4: Area Konten Kartu Utama (2 kolom mobile, 4 kolom desktop) */}
      <OperationalCardSkeleton
        count={8}
        baseDelayMs={220}
        gridClassName="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      />
    </div>
  );
}
