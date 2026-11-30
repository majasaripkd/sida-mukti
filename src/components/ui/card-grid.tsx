"use client";

import React, { useEffect, useRef, useCallback, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { cardStaggerStyle } from "./stagger";

interface CardGridProps {
  /**
   * Fungsi yang dipanggil ketika sentinel (elemen sentinel di bawah daftar)
   * memasuki viewport — memicu pemuatan halaman data berikutnya.
   * Infinite scroll menggantikan pagination (§13.1).
   */
  onLoadMore: () => void;

  /** Apakah sedang dalam proses memuat halaman berikutnya */
  isLoading?: boolean;

  /** Apakah sudah tidak ada data lagi yang bisa dimuat */
  hasMore?: boolean;

  /** Jeda awal sebelum kartu pertama muncul (ms) */
  baseDelayMs?: number;

  /** Ukuran batch per halaman untuk pembatasan jeda infinite scroll */
  batchSize?: number;

  children: React.ReactNode;
  className?: string;
}

/**
 * CardGrid — §13.1 Infinite Scroll & §13.2 Responsive Grid & §18.7 Animated List
 *
 * Desktop  : 4 kolom (§13.2)
 * Tablet/Mobile : 2 kolom (§13.2)
 * Lebar fluid, tinggi baris seragam per baris (§13.2).
 *
 * §18.7 Animated List:
 * Children (DataCard) menerima animationIndex sebagai prop untuk stagger.
 * CardGrid mengkloning setiap child dan menyuntikkan animationIndex.
 *
 * Infinite scroll via IntersectionObserver; tidak mengubah
 * identitas data, filter, atau query backend (§13.1 Invariant).
 *
 * Reconciliation: duplikasi item dihindari oleh consumer melalui
 * key yang menggunakan identitas data (§13.1 Reconciliation).
 */
export function CardGrid({
  onLoadMore,
  isLoading = false,
  hasMore = true,
  baseDelayMs,
  batchSize,
  children,
  className,
}: CardGridProps) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [prevIsLoading, setPrevIsLoading] = useState(false);

  const handleIntersect = useCallback(
    (entries: IntersectionObserverEntry[]) => {
      const entry = entries[0];
      if (entry?.isIntersecting && hasMore && !isLoading) {
        onLoadMore();
      }
    },
    [hasMore, isLoading, onLoadMore]
  );

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(handleIntersect, {
      rootMargin: "200px",
      threshold: 0,
    });
    observer.observe(sentinel);

    return () => {
      observer.disconnect();
    };
  }, [handleIntersect]);

  useEffect(() => {
    setPrevIsLoading(isLoading);
  }, [isLoading]);

  // §18.7 Animated List: inject animationIndex ke komponen React maupun elemen DOM biasa
  const childrenWithIndex = React.Children.map(children, (child, index) => {
    if (!React.isValidElement(child)) {
      return child;
    }

    const isReactComponent = typeof child.type !== "string";
    if (isReactComponent) {
      return React.cloneElement(
        child as React.ReactElement<{
          animationIndex?: number;
          animationBaseDelay?: number;
          animationBatchSize?: number;
        }>,
        {
          animationIndex: index,
          ...(baseDelayMs !== undefined ? { animationBaseDelay: baseDelayMs } : {}),
          ...(batchSize !== undefined ? { animationBatchSize: batchSize } : {}),
        }
      );
    }

    const elProps = child.props as {
      className?: string;
      style?: React.CSSProperties;
    };

    return React.cloneElement(
      child as React.ReactElement<{
        className?: string;
        style?: React.CSSProperties;
      }>,
      {
        className: cn(elProps.className, "op-reveal"),
        style: {
          ...elProps.style,
          ...cardStaggerStyle(index, {
            baseDelayMs: baseDelayMs ?? 0,
            batchSize: batchSize ?? 16,
          }),
        },
      }
    );
  });

  return (
    <div className={cn("flex flex-col gap-6", className)}>
      {/* ─── Grid: 4 kolom desktop, 2 kolom tablet/mobile (§13.2) ─── */}
      <div
        className={cn(
          "grid gap-4",
          // Desktop: 4 kolom
          "sm:grid-cols-2 lg:grid-cols-4",
          // Mobile: 2 kolom (kartu tidak terpotong, memenuhi layar)
          "grid-cols-2"
        )}
      >
        {childrenWithIndex}
      </div>

      {/* ─── Infinite Scroll Sentinel ─────────────────────────────── */}
      <div ref={sentinelRef} className="h-4 w-full" aria-hidden="true" />

      {/* ─── Loading Indicator ────────────────────────────────────── */}
      {isLoading && (
        <div className="flex w-full items-center justify-center py-6">
          <Loader2 className="h-6 w-6 animate-spin text-green-600" />
          <span className="ml-2 text-sm text-gray-500">Memuat data...</span>
        </div>
      )}

      {/* ─── End of List Indicator ───────────────────────────────── */}
      {!hasMore && !isLoading && prevIsLoading && (
        <p className="text-center text-xs text-gray-400 py-4">
          Semua data telah ditampilkan
        </p>
      )}
    </div>
  );
}
