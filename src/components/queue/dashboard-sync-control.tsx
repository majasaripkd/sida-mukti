"use client";

import type { ReactNode } from "react";
import { RefreshCw } from "lucide-react";

interface DashboardSyncControlProps {
  buttonId: string;
  className?: string;
  connectionText: string;
  isLoading: boolean;
  isOnline: boolean;
  isReconnecting?: boolean;
  onRefresh: () => void;
  suffixClassName?: string;
  suffixText?: ReactNode;
}

/**
 * DashboardSyncControl — Komponen indikator status & tombol sinkronisasi ringkas
 * di samping judul halaman "Dashboard" (Meja Pendaftaran, Kluster 2, Kluster 3, & Bidan)
 * serta menu operasional seperti Master Warga.
 */
export function DashboardSyncControl({
  buttonId,
  className = "flex items-center gap-2.5",
  connectionText,
  isLoading,
  isOnline,
  isReconnecting = false,
  onRefresh,
  suffixClassName,
  suffixText,
}: Readonly<DashboardSyncControlProps>) {
  const isBusy = isLoading || isReconnecting;

  return (
    <div className={className}>
      {/* Titik indikator status sinkronisasi */}
      <span
        className="relative flex h-2.5 w-2.5 items-center justify-center shrink-0"
        title={connectionText}
        aria-label={connectionText}
      >
        {isBusy && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
        )}
        <span
          className={`relative inline-flex h-2.5 w-2.5 rounded-full ${!isOnline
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
      <button
        id={buttonId}
        type="button"
        onClick={onRefresh}
        disabled={isBusy}
        title="Sinkronkan Sekarang"
        aria-label="Sinkronkan Sekarang"
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-all hover:bg-muted hover:text-foreground hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-primary active:scale-95 disabled:opacity-50 cursor-pointer shadow-2xs shrink-0"
      >
        <RefreshCw
          className={`h-4 w-4 ${isBusy ? "animate-spin text-primary" : ""}`}
        />
      </button>

      {/* Teks tambahan opsional di sebelah kanan tombol outline (misal: waktu pembaruan) */}
      {suffixText ? (
        <span
          className={
            suffixClassName ||
            "text-xs text-muted-foreground font-normal select-none whitespace-nowrap shrink-0"
          }
        >
          {suffixText}
        </span>
      ) : null}
    </div>
  );
}
