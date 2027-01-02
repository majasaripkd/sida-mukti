"use client";

import React, { useState } from "react";
import Image from "next/image";
import type { dokumentasi_beranda } from "@prisma/client";
import { isSafeAvatarSrc } from "@/lib/security";

interface PhotoFlipCarouselProps {
  items: dokumentasi_beranda[];
  currentIndex: number;
  onPause?: () => void;
  onResume?: () => void;
}

/**
 * §3.3, §3.5, §3.9, §3.13 — Carousel Foto Dokumentasi Hero Beranda (Dinamis)
 * - Menampilkan hanya foto dokumentasi aktual dari database (tanpa hardcode 5 slot).
 * - Saat 0 foto (Opsi A): tampilkan kartu fallback branding Posyandu Sida Mukti.
 * - Saat 1 foto: tampilkan stabil tanpa animasi pergantian kosong.
 * - Saat >= 2 foto: efek transisi 3D page flip tanpa tombol navigasi.
 * - Exception handling: Placeholder berlatar abu-abu dengan logo Posyandu bila gambar gagal dimuat.
 */
export function PhotoFlipCarousel({
  items,
  currentIndex,
  onPause,
  onResume,
}: PhotoFlipCarouselProps) {
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});

  const sortedItems = [...items].sort((a, b) => a.slot_urutan - b.slot_urutan);

  const handleImageError = (itemId: number) => {
    setFailedImages((prev) => ({ ...prev, [itemId]: true }));
  };

  // Opsi A: bila 0 foto dokumentasi, pertahankan Hero 2 kolom dengan kartu fallback branding netral
  if (sortedItems.length === 0) {
    return (
      <div
        className="carousel-3d-container relative w-full h-72 sm:h-80 md:h-96 lg:h-[440px] rounded-2xl photo-landing overflow-hidden select-none bg-gray-100 border border-gray-200/80"
        aria-label="Branding Posyandu Sida Mukti"
        data-testid="photo-carousel-empty-fallback"
      >
        <div className="w-full h-full flex flex-col items-center justify-center bg-gray-200/70 text-gray-600 p-6 text-center">
          <div className="relative h-24 w-24 md:h-32 md:w-32 mb-4">
            <Image
              src="/images/logo_posyandu.png"
              alt="Logo Posyandu Sida Mukti"
              fill
              className="object-contain"
              sizes="128px"
              priority
            />
          </div>
          <span className="text-sm md:text-base font-bold text-gray-700 tracking-wide uppercase">
            Posyandu Sida Mukti
          </span>
          <span className="text-xs md:text-sm text-gray-500 mt-1">
            Poliklinik Kesehatan Desa Majasari
          </span>
        </div>
      </div>
    );
  }

  const totalItems = sortedItems.length;
  const normalizedIndex = ((currentIndex % totalItems) + totalItems) % totalItems;

  return (
    <div
      className="carousel-3d-container relative w-full h-72 sm:h-80 md:h-96 lg:h-[440px] rounded-2xl photo-landing overflow-hidden select-none bg-slate-100"
      onMouseEnter={totalItems > 1 ? onPause : undefined}
      onMouseLeave={totalItems > 1 ? onResume : undefined}
      onTouchStart={totalItems > 1 ? onPause : undefined}
      onTouchEnd={totalItems > 1 ? onResume : undefined}
      onTouchCancel={totalItems > 1 ? onResume : undefined}
      aria-label="Carousel Foto Dokumentasi Posyandu"
    >
      {sortedItems.map((item, idx) => {
        const hasValidPath =
          Boolean(item.foto_path) &&
          item.foto_path.trim() !== "" &&
          !item.foto_path.startsWith("/dokumentasi/placeholder");
        const isFailed = Boolean(failedImages[item.id]);

        let stateClass = "page-flip-active";
        let isActive = true;

        if (totalItems > 1) {
          isActive = idx === normalizedIndex;
          const isPrev = idx === (normalizedIndex - 1 + totalItems) % totalItems;
          stateClass = isActive
            ? "page-flip-active"
            : isPrev
              ? "page-flip-prev"
              : "page-flip-next";
        }

        return (
          <div
            key={item.id}
            className={`page-flip-item absolute inset-0 w-full h-full ${stateClass}`}
            aria-hidden={!isActive}
          >
            {isFailed || !hasValidPath ? (
              <div
                className="w-full h-full flex flex-col items-center justify-center bg-gray-200 text-gray-500 p-6 text-center"
                data-testid="photo-carousel-placeholder"
              >
                <div className="relative h-20 w-20 md:h-28 md:w-28 opacity-80 mb-3">
                  <Image
                    src="/images/logo_posyandu.png"
                    alt="Logo Posyandu Sida Mukti"
                    fill
                    className="object-contain"
                    sizes="112px"
                    priority={idx === 0}
                  />
                </div>
                <span className="text-xs md:text-sm font-semibold text-gray-600 tracking-wide uppercase">
                  Dokumentasi Posyandu Sida Mukti
                </span>
              </div>
            ) : isSafeAvatarSrc(item.foto_path) ? (
              <div className="relative w-full h-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.foto_path.trim()}
                  alt={`Dokumentasi Posyandu Sida Mukti ${idx + 1}`}
                  className="w-full h-full object-cover"
                  onError={() => handleImageError(item.id)}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-black/10 pointer-events-none" />
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center w-full h-full p-6 text-center bg-gray-100 text-gray-500">
                <div className="relative h-20 w-20 md:h-28 md:w-28 opacity-80 mb-3">
                  <Image
                    src="/images/logo_posyandu.png"
                    alt="Logo Posyandu Sida Mukti"
                    fill
                    className="object-contain"
                    sizes="112px"
                    priority={idx === 0}
                  />
                </div>
                <span className="text-xs md:text-sm font-semibold text-gray-600 tracking-wide uppercase">
                  Dokumentasi Posyandu Sida Mukti
                </span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
