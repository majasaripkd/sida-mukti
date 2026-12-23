"use client";

import { useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";

interface DashboardSyncControlProps {
  buttonId: string;
  className?: string;
  connectionText: string;
  isLoading: boolean;
  isOnline: boolean;
  isReconnecting?: boolean;
  onRefresh: () => void;
  refreshLabel?: string;
  suffixClassName?: string;
  suffixText?: ReactNode;
  /** Varian tampilan: `navbar` ringkas untuk baris 2 TopHeader dengan tooltip mengarah ke bawah. */
  variant?: "default" | "navbar";
}

/**
 * DashboardSyncControl — Komponen indikator status koneksi, tombol sinkronisasi outline,
 * dan waktu pembaruan terakhir WIB (digunakan secara terpusat di TopHeader).
 */
export function DashboardSyncControl({
  buttonId,
  className,
  connectionText,
  isLoading,
  isOnline,
  isReconnecting = false,
  onRefresh,
  refreshLabel = "Sinkronkan Sekarang",
  suffixClassName,
  suffixText,
  variant = "default",
}: Readonly<DashboardSyncControlProps>) {
  const isBusy = isLoading || isReconnecting;
  const isNavbar = variant === "navbar";
  const [showTooltip, setShowTooltip] = useState(false);

  const containerClassName =
    className ??
    (isNavbar
      ? "flex items-center gap-1.5 sm:gap-2 shrink-0"
      : "flex items-center gap-2.5");

  const dotSizeClass = isNavbar ? "h-2 w-2" : "h-2.5 w-2.5";

  const buttonClassName = isNavbar
    ? "inline-flex h-6 w-6 items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-all hover:bg-muted hover:text-foreground hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-primary active:scale-95 disabled:opacity-50 cursor-pointer shadow-2xs shrink-0"
    : "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-all hover:bg-muted hover:text-foreground hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-primary active:scale-95 disabled:opacity-50 cursor-pointer shadow-2xs shrink-0";

  const iconSizeClass = isNavbar ? "h-3 w-3 sm:h-3.5 sm:w-3.5" : "h-4 w-4";

  const resolvedSuffixClassName =
    suffixClassName ||
    (isNavbar
      ? "text-[10px] sm:text-xs text-muted-foreground font-normal select-none whitespace-nowrap shrink-0 leading-none"
      : "text-xs text-muted-foreground font-normal select-none whitespace-nowrap shrink-0");

  return (
    <div className={containerClassName}>
      {/* Titik indikator status sinkronisasi */}
      <span
        className={`relative flex ${dotSizeClass} items-center justify-center shrink-0`}
        title={connectionText}
        aria-label={connectionText}
      >
        {isBusy && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
        )}
        <span
          className={`relative inline-flex ${dotSizeClass} rounded-full ${!isOnline
            ? "bg-red-500"
            : isBusy
              ? "bg-amber-500"
              : "bg-emerald-500"
            }`}
        />
      </span>

      {/* Aksesibilitas screen-reader untuk pembaruan status real-time */}
      <span className="sr-only" aria-live="polite">
        {connectionText}
      </span>

      {/* Tombol sinkronisasi manual bergaya outline */}
      <div className="relative inline-flex shrink-0">
        <button
          id={buttonId}
          type="button"
          onClick={() => {
            setShowTooltip(false);
            onRefresh();
          }}
          onMouseEnter={isNavbar ? () => setShowTooltip(true) : undefined}
          onMouseLeave={isNavbar ? () => setShowTooltip(false) : undefined}
          onFocus={isNavbar ? () => setShowTooltip(true) : undefined}
          onBlur={isNavbar ? () => setShowTooltip(false) : undefined}
          disabled={isBusy}
          title={isNavbar ? undefined : refreshLabel}
          aria-label={refreshLabel}
          className={buttonClassName}
        >
          <RefreshCw
            className={`${iconSizeClass} ${isBusy ? "animate-spin text-primary" : ""}`}
          />
        </button>

        {/* Tooltip navbar diarahkan ke bawah (top-full) agar tidak terpotong batas atas layar */}
        {isNavbar && showTooltip && (
          <div
            role="tooltip"
            className="pointer-events-none absolute top-full right-0 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 mt-1.5 z-50 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-[11px] font-medium text-background shadow-md animate-in fade-in zoom-in-95 duration-150"
          >
            {refreshLabel}
            <span className="absolute bottom-full right-2.5 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 border-4 border-transparent border-b-foreground" />
          </div>
        )}
      </div>

      {/* Teks tambahan opsional di sebelah kanan tombol outline (misal: waktu pembaruan) */}
      {suffixText ? (
        <span className={resolvedSuffixClassName}>
          {suffixText}
        </span>
      ) : null}
    </div>
  );
}
