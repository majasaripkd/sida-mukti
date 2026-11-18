"use client";

import React, { useState } from "react";
import Image from "next/image";
import type { dokumentasi_beranda } from "@prisma/client";

interface PhotoFlipCarouselProps {
  items: dokumentasi_beranda[];
  currentIndex: number;
  onPause?: () => void;
  onResume?: () => void;
}

/**
 * §3.3, §3.5, §3.9, §3.13 — Carousel Foto Dokumentasi Hero Beranda
 * - 3 foto dokumentasi murni (slot_urutan 1, 2, 3)
 * - Efek transisi 3D page flip yang halus
 * - Tanpa tombol navigasi (tidak ada tombol panah atau titik)
 * - Exception handling: Placeholder berlatar abu-abu dengan logo Posyandu di tengah jika foto gagal dimuat
 * - Pause mechanism: pause-on-hover (Desktop) & pause-on-touch / touch-and-hold (Mobile/Tablet)
 */
export function PhotoFlipCarousel({
  items,
  currentIndex,
  onPause,
  onResume,
}: PhotoFlipCarouselProps) {
  // Track image load errors per slot id (§3.13)
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});

  // Ensure strictly ordered by slot_urutan 1, 2, 3, 4, 5 (§23.3)
  const sortedItems = [...items].sort((a, b) => a.slot_urutan - b.slot_urutan);

  // Kapasitas penuh 5 slot foto dokumentasi (slot 1 sampai 5) secara konsisten tanpa URL berkas fiktif
  const displayItems = [1, 2, 3, 4, 5].map((slot) => {
    const existing = sortedItems.find((item) => item.slot_urutan === slot);
    const hasValidPhoto =
      Boolean(existing?.foto_path) &&
      existing!.foto_path.trim() !== "" &&
      !existing!.foto_path.startsWith("/dokumentasi/placeholder");

    if (hasValidPhoto && existing) {
      return existing;
    }

    return {
      id: existing ? existing.id : -slot,
      slot_urutan: slot,
      foto_path: "",
      updated_at: existing ? existing.updated_at : null,
    };
  });

  const handleImageError = (slotId: number) => {
    setFailedImages((prev) => ({ ...prev, [slotId]: true }));
  };

  return (
    <div
      className="carousel-3d-container relative w-full h-72 sm:h-80 md:h-96 lg:h-[440px] rounded-2xl photo-landing overflow-hidden select-none bg-slate-100"
      onMouseEnter={onPause}
      onMouseLeave={onResume}
      onTouchStart={onPause}
      onTouchEnd={onResume}
      onTouchCancel={onResume}
      aria-label="Carousel Foto Dokumentasi Posyandu"
    >
      {displayItems.map((item, idx) => {
        const isFailed = failedImages[item.id];
        const normalizedIndex = displayItems.length > 0 ? currentIndex % displayItems.length : 0;
        const isActive = idx === normalizedIndex;
        const isPrev =
          idx === (normalizedIndex - 1 + displayItems.length) % displayItems.length;

        let stateClass = "page-flip-next";
        if (isActive) {
          stateClass = "page-flip-active";
        } else if (isPrev) {
          stateClass = "page-flip-prev";
        }

        return (
          <div
            key={item.id}
            className={`page-flip-item absolute inset-0 w-full h-full ${stateClass}`}
            aria-hidden={!isActive}
          >
            {isFailed || !item.foto_path ? (
              // §3.13 Exception: Latar abu-abu dengan logo Posyandu di tengah, pertahankan dimensi
              <div
                className="w-full h-full flex flex-col items-center justify-center bg-gray-200 text-gray-500 p-6"
                data-testid="photo-carousel-placeholder"
              >
                <div className="relative h-20 w-20 md:h-28 md:w-28 opacity-80 mb-3">
                  <Image
                    src="/images/logo_posyandu.png"
                    alt="Logo Posyandu"
                    fill
                    className="object-contain"
                    sizes="112px"
                    priority={idx === 0}
                  />
                </div>
                <span className="text-xs md:text-sm font-semibold text-gray-600 tracking-wide uppercase">
                  Dokumentasi Posyandu Sida Mukti
                </span>
                <span className="text-[11px] text-gray-400 mt-1">
                  Slot Foto #{item.slot_urutan}
                </span>
              </div>
            ) : (
              <div className="relative w-full h-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.foto_path}
                  alt={`Dokumentasi Beranda Slot ${item.slot_urutan}`}
                  className="w-full h-full object-cover"
                  onError={() => handleImageError(item.id)}
                />
                {/* Subtle gradient vignette for depth */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-black/10 pointer-events-none" />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
