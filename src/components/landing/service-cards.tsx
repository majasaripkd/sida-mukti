"use client";

import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { $Enums, type layanan_kesehatan } from "@prisma/client";
import type { LayananIconKey } from "@/lib/validations/layanan";

interface ServiceCardsProps {
  items: layanan_kesehatan[];
}

const DEFAULT_ICON_CLASS =
  "h-7 w-7 text-emerald-600 group-hover:text-white transition-colors duration-300";

export function getDefaultIconKeyForKategori(
  kategori?: $Enums.kategori_layanan | null,
): LayananIconKey {
  switch (kategori) {
    case "KESEHATAN_IBU_DAN_ANAK":
      return "ibu_anak";
    case "LAYANAN_IMUNISASI_DASAR":
      return "imunisasi";
    case "SKRINING_KESEHATAN_USIA_PRODUKTIF":
      return "usia_produktif";
    case "KESEHATAN_LANSIA":
      return "lansia";
    default:
      return "dokumen";
  }
}

export function getServiceIconByKey(
  ikonKey?: string | null,
  className?: string,
) {
  const iconClass = className ?? DEFAULT_ICON_CLASS;

  switch (ikonKey) {
    case "ibu_anak":
      return (
        <svg
          className={iconClass}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
          />
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M18.75 10.5a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zM15 19.5c0-1.657 1.343-3 3-3s3 1.343 3 3"
          />
        </svg>
      );
    case "imunisasi":
      return (
        <svg
          className={iconClass}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"
          />
        </svg>
      );
    case "usia_produktif":
      return (
        <svg
          className={iconClass}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z"
          />
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M8.25 12h2.25l1.5-3 2.25 6 1.5-3h2.25"
          />
        </svg>
      );
    case "lansia":
      return (
        <svg
          className={iconClass}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z"
          />
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 2.25v1.5m0 16.5v1.5M2.25 12h1.5m16.5 0h1.5"
          />
        </svg>
      );
    case "stetoskop":
      return (
        <svg
          className={iconClass}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M5.25 4.5v5.25a4.5 4.5 0 009 0V4.5M4.5 4.5h2.25m6.75 0H15m-5.25 9.75v1.5a4.5 4.5 0 009 0v-2.25m0 0a1.875 1.875 0 100-3.75 1.875 1.875 0 000 3.75z"
          />
        </svg>
      );
    case "gizi":
      return (
        <svg
          className={iconClass}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 21c4.5-3.2 7.5-7.4 7.5-11.25A5.25 5.25 0 0014.25 4.5c-1.15 0-2.16.4-2.25 1.25-.09-.85-1.1-1.25-2.25-1.25A5.25 5.25 0 004.5 9.75C4.5 13.6 7.5 17.8 12 21z"
          />
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 5.75C12.25 4 13.5 2.75 15.25 2.5"
          />
        </svg>
      );
    case "kesehatan_jiwa":
      return (
        <svg
          className={iconClass}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15.182 15.182a4.5 4.5 0 01-6.364 0M9 9.75h.008v.008H9V9.75zm6 0h.008v.008H15V9.75z"
          />
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      );
    case "dokumen":
    default:
      return (
        <svg
          className={iconClass}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
          />
        </svg>
      );
  }
}

/**
 * Outline icon kanonikal yang adaptif berdasarkan kategori_layanan (kompatibilitas mundur).
 */
export const getServiceOutlineIcon = (
  kategori: $Enums.kategori_layanan | null | undefined,
  className?: string,
) => {
  return getServiceIconByKey(getDefaultIconKeyForKategori(kategori), className);
};

/**
 * Memilih ikon outline dari allowlist `ikon_key` terlebih dahulu,
 * lalu fallback ke mapping `kategori_layanan`, kemudian ikon default.
 */
export const resolveServiceOutlineIcon = (
  ikonKey: string | null | undefined,
  kategori: $Enums.kategori_layanan | null | undefined,
  className?: string,
) => {
  if (ikonKey && ikonKey.trim() !== "") {
    return getServiceIconByKey(ikonKey.trim(), className);
  }
  return getServiceOutlineIcon(kategori, className);
};

const FOCUS_TAGS: Record<$Enums.kategori_layanan, string> = {
  KESEHATAN_IBU_DAN_ANAK: "Balita & Ibu Hamil/Menyusui",
  LAYANAN_IMUNISASI_DASAR: "Vaksinasi Wajib Bayi & Balita",
  SKRINING_KESEHATAN_USIA_PRODUKTIF: "Usia 15–59 Tahun",
  KESEHATAN_LANSIA: "Lanjut Usia 60+ Tahun",
};

function getServiceFocusLabel(service: layanan_kesehatan): string {
  const custom = service.label_fokus?.trim();
  if (custom) return custom;
  if (service.kategori_layanan) {
    return FOCUS_TAGS[service.kategori_layanan] ?? "Fokus Layanan";
  }
  return "Fokus Layanan";
}

function getVisibleCountForWidth(width: number): number {
  if (width >= 1024) return 4;
  if (width >= 640) return 2;
  return 1;
}

function ServiceCardItem({
  service,
  delayMs,
  enableScrollReveal,
}: {
  service: layanan_kesehatan;
  delayMs?: number;
  enableScrollReveal: boolean;
}) {
  return (
    <div
      className={[
        enableScrollReveal ? "scroll-reveal" : "",
        "group flex flex-col items-center text-center justify-between h-full",
        "p-5 sm:p-6 rounded-2xl bg-white border border-gray-100/90",
        "soft-shadow micro-hover transition-all duration-300",
        "hover:border-emerald-200/80 hover:shadow-[0_12px_28px_rgba(22,163,74,0.08)]",
      ]
        .filter(Boolean)
        .join(" ")}
      style={
        enableScrollReveal && delayMs !== undefined
          ? { transitionDelay: `${delayMs}ms` }
          : undefined
      }
    >
      <div className="flex flex-col items-center text-center flex-1 w-full">
        {/* Ikon Visual Pendukung dengan Latar Adaptif Terpusat */}
        <div className="mb-3.5 sm:mb-4 mx-auto flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-emerald-50/90 border border-emerald-100/90 shadow-sm transition-all duration-300 group-hover:bg-primary group-hover:border-primary group-hover:scale-105 shrink-0">
          {resolveServiceOutlineIcon(service.ikon_key, service.kategori_layanan)}
        </div>

        {/* Tag Kategori / Fokus Singkat */}
        <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-emerald-700/90 mb-1.5 sm:mb-2 block w-full text-center">
          {getServiceFocusLabel(service)}
        </span>

        {/* Judul Layanan (Batas 50 karakter) */}
        <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-2 sm:mb-2.5 tracking-tight group-hover:text-primary transition-colors duration-200 w-full text-center">
          {service.judul_layanan}
        </h3>

        {/* Deskripsi Layanan hingga 500 karakter */}
        <p className="text-xs sm:text-sm text-gray-600 leading-relaxed break-words whitespace-normal w-full text-center flex-1">
          {service.deskripsi_layanan}
        </p>
      </div>
    </div>
  );
}

export function ServiceCards({ items }: ServiceCardsProps) {
  const isCarousel = items.length > 4;
  const [visibleCount, setVisibleCount] = useState(4);
  const [slideIndex, setSlideIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const updateVisible = () => {
      setVisibleCount(getVisibleCountForWidth(window.innerWidth));
    };
    updateVisible();
    window.addEventListener("resize", updateVisible, { passive: true });

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(motionQuery.matches);
    const handleMotionChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };
    if (typeof motionQuery.addEventListener === "function") {
      motionQuery.addEventListener("change", handleMotionChange);
    }

    return () => {
      window.removeEventListener("resize", updateVisible);
      if (typeof motionQuery.removeEventListener === "function") {
        motionQuery.removeEventListener("change", handleMotionChange);
      }
    };
  }, []);

  const maxStartIndex = Math.max(0, items.length - visibleCount);
  const totalStops = maxStartIndex + 1;

  // Jaga indeks agar selalu berada dalam rentang valid saat jumlah data / ukuran layar berubah
  useEffect(() => {
    setSlideIndex((prev) => Math.min(prev, maxStartIndex));
  }, [maxStartIndex]);

  // Auto-slide setiap 5 detik ketika jumlah card > 4 (hormati pause & prefers-reduced-motion)
  useEffect(() => {
    if (!isCarousel || totalStops <= 1 || isPaused || prefersReducedMotion) {
      return;
    }

    const interval = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      setSlideIndex((prev) => (prev + 1) % totalStops);
    }, 5000);

    return () => window.clearInterval(interval);
  }, [isCarousel, totalStops, isPaused, prefersReducedMotion]);

  // Opsi A: bila 0 layanan, jangan tampilkan blok layanan sama sekali
  if (items.length === 0) {
    return null;
  }

  const handlePrev = () => {
    if (totalStops <= 1) return;
    setSlideIndex((prev) => (prev - 1 + totalStops) % totalStops);
  };

  const handleNext = () => {
    if (totalStops <= 1) return;
    setSlideIndex((prev) => (prev + 1) % totalStops);
  };

  return (
    <div className="w-full">
      {/* Header Section Layanan Kesehatan */}
      <div className="text-center mb-6 sm:mb-8">
        <span className="inline-block rounded-full bg-green-100 px-3.5 sm:px-4 py-1 text-[10px] sm:text-xs font-semibold uppercase tracking-widest text-primary mb-2">
          Tentang Kami
        </span>
        <h2 className="scroll-reveal text-3xl font-extrabold text-gray-900 md:text-4xl">
          Layanan Kesehatan
        </h2>
      </div>

      {/* Mode 1: Jumlah 4 card — Grid statis 4 kolom */}
      {items.length === 4 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 lg:gap-6 items-stretch">
          {items.map((service, idx) => (
            <ServiceCardItem
              key={service.id}
              service={service}
              delayMs={idx * 80}
              enableScrollReveal
            />
          ))}
        </div>
      )}

      {/* Mode 2: Jumlah 1–3 card — Statis, simetris di tengah */}
      {items.length >= 1 && items.length <= 3 && (
        <div className="flex flex-wrap justify-center items-stretch gap-4 sm:gap-5 lg:gap-6">
          {items.map((service, idx) => (
            <div
              key={service.id}
              className="w-full sm:w-[calc(50%-0.625rem)] lg:w-[calc(25%-1.125rem)] flex flex-col"
            >
              <ServiceCardItem
                service={service}
                delayMs={idx * 80}
                enableScrollReveal
              />
            </div>
          ))}
        </div>
      )}

      {/* Mode 3: Jumlah > 4 card — Carousel horizontal adaptif */}
      {isCarousel && (
        <div
          className="scroll-reveal w-full"
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          onTouchStart={() => setIsPaused(true)}
          onTouchEnd={() => setIsPaused(false)}
          onTouchCancel={() => setIsPaused(false)}
          onFocus={() => setIsPaused(true)}
          onBlur={() => setIsPaused(false)}
          aria-roledescription="carousel"
          aria-label="Carousel Layanan Kesehatan"
        >
          <div className="overflow-hidden py-2">
            <div
              className={[
                "flex items-stretch -mx-2 sm:-mx-2.5",
                prefersReducedMotion
                  ? ""
                  : "transition-transform duration-500 ease-in-out",
              ]
                .filter(Boolean)
                .join(" ")}
              style={{
                transform: `translateX(-${slideIndex * (100 / visibleCount)}%)`,
              }}
            >
              {items.map((service) => (
                <div
                  key={service.id}
                  className="shrink-0 px-2 sm:px-2.5 flex flex-col"
                  style={{ width: `${100 / visibleCount}%` }}
                >
                  <ServiceCardItem
                    service={service}
                    enableScrollReveal={false}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Kontrol Navigasi Kiri, Dots, dan Kanan */}
          {totalStops > 1 && (
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                id="layanan-carousel-prev"
                onClick={handlePrev}
                aria-label="Layanan sebelumnya"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-emerald-200 bg-white text-emerald-700 shadow-sm transition-all duration-300 ease-in-out hover:border-primary hover:bg-primary hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <div
                className="flex items-center gap-1.5"
                role="tablist"
                aria-label="Indikator slide layanan kesehatan"
              >
                {Array.from({ length: totalStops }).map((_, stopIdx) => {
                  const isActive = stopIdx === slideIndex;
                  return (
                    <button
                      key={stopIdx}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={`Tampilkan layanan mulai posisi ${stopIdx + 1}`}
                      onClick={() => setSlideIndex(stopIdx)}
                      className={[
                        "h-2 rounded-full transition-all duration-300 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        isActive
                          ? "w-6 bg-primary"
                          : "w-2 bg-emerald-200 hover:bg-emerald-400",
                      ].join(" ")}
                    />
                  );
                })}
              </div>

              <button
                type="button"
                id="layanan-carousel-next"
                onClick={handleNext}
                aria-label="Layanan berikutnya"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-emerald-200 bg-white text-emerald-700 shadow-sm transition-all duration-300 ease-in-out hover:border-primary hover:bg-primary hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
