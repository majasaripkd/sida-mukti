"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Baby,
  Sparkles,
  GraduationCap,
  Smile,
  Users,
  Briefcase,
  HeartHandshake,
  HeartPulse,
  Heart,
  Milk,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { CountUpNumber } from "@/components/ui/count-up-number";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";
import {
  buildStatusUsiaLabels,
  type AturanStatusUsiaItem,
  type KodeStatusUsia,
} from "@/lib/status-usia-config";
import type { JumlahSasaranIndividu } from "@/server/data";

export interface SasaranConfigItem {
  key: keyof JumlahSasaranIndividu;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBg: string;
  iconColor: string;
}

export const SASARAN_INDIVIDU_ITEMS: SasaranConfigItem[] = [
  {
    key: "Bayi",
    label: "Bayi",
    sublabel: "0–11 bulan",
    icon: Baby,
    iconBg: "bg-blue-50 text-blue-600 border-blue-100",
    iconColor: "text-blue-600",
  },
  {
    key: "Balita",
    label: "Balita",
    sublabel: "12–59 bulan",
    icon: Sparkles,
    iconBg: "bg-amber-50 text-amber-600 border-amber-100",
    iconColor: "text-amber-600",
  },
  {
    key: "Apras",
    label: "Apras",
    sublabel: "60–71 bulan",
    icon: GraduationCap,
    iconBg: "bg-indigo-50 text-indigo-600 border-indigo-100",
    iconColor: "text-indigo-600",
  },
  {
    key: "Anak",
    label: "Anak",
    sublabel: "6–9 tahun",
    icon: Smile,
    iconBg: "bg-emerald-50 text-emerald-600 border-emerald-100",
    iconColor: "text-emerald-600",
  },
  {
    key: "Remaja",
    label: "Remaja",
    sublabel: "10–17 tahun",
    icon: Users,
    iconBg: "bg-violet-50 text-violet-600 border-violet-100",
    iconColor: "text-violet-600",
  },
  {
    key: "Dewasa",
    label: "Dewasa",
    sublabel: "18–59 tahun",
    icon: Briefcase,
    iconBg: "bg-sky-50 text-sky-600 border-sky-100",
    iconColor: "text-sky-600",
  },
  {
    key: "Lansia",
    label: "Lansia",
    sublabel: "≥ 60 tahun",
    icon: HeartHandshake,
    iconBg: "bg-orange-50 text-orange-600 border-orange-100",
    iconColor: "text-orange-600",
  },
  {
    key: "Ibu Hamil",
    label: "Ibu Hamil",
    sublabel: "Status Medis",
    icon: HeartPulse,
    iconBg: "bg-rose-50 text-rose-600 border-rose-100",
    iconColor: "text-rose-600",
  },
  {
    key: "Ibu Nifas",
    label: "Ibu Nifas",
    sublabel: "Status Medis",
    icon: Heart,
    iconBg: "bg-pink-50 text-pink-600 border-pink-100",
    iconColor: "text-pink-600",
  },
  {
    key: "Ibu Menyusui",
    label: "Ibu Menyusui",
    sublabel: "Status Medis",
    icon: Milk,
    iconBg: "bg-teal-50 text-teal-600 border-teal-100",
    iconColor: "text-teal-600",
  },
];

interface SasaranSliderProps {
  counts: JumlahSasaranIndividu;
  total: number;
  selectedSasaran?: string;
  onSelectSasaran?: (sasaran: string | undefined) => void;
  aturanStatusUsia?: readonly AturanStatusUsiaItem[] | null;
  className?: string;
}

const USIA_KEYS: ReadonlySet<string> = new Set<KodeStatusUsia>([
  "Bayi",
  "Balita",
  "Apras",
  "Anak",
  "Remaja",
  "Dewasa",
  "Lansia",
]);

/**
 * SasaranSlider — §1.2, §2.1, §2.2, §2.3
 *
 * Menampilkan tepat 10 Card View Sasaran Individu:
 * - Slider responsif: 4 kolom pada Desktop, 2 kolom pada Tablet/Mobile (§2.1).
 * - Persegi panjang fluid dengan sudut membulat rounded-2xl (§2.1).
 * - Tinggi seragam per baris (§2.1).
 * - Ikon outline representatif berlatar adaptif (§2.2).
 * - Penanganan nama sasaran dengan word-wrap natural (§2.3).
 * - Zero-state menampilkan angka 0 dengan CountUpNumber (§2.2, _Global/03.md §18.3).
 * - Sub-label rentang usia mengikuti konfigurasi Status Usia aktif secara dinamis.
 */
export function SasaranSlider({
  counts,
  total,
  selectedSasaran,
  onSelectSasaran,
  aturanStatusUsia,
  className,
}: SasaranSliderProps) {
  const [currentPage, setCurrentPage] = useState<number>(0);
  const [isDesktop, setIsDesktop] = useState<boolean>(true);
  const sliderRef = useRef<HTMLDivElement>(null);
  const labels = buildStatusUsiaLabels(aturanStatusUsia);

  const itemsWithDynamicSublabel: SasaranConfigItem[] = SASARAN_INDIVIDU_ITEMS.map(
    (item) =>
      USIA_KEYS.has(item.key)
        ? {
            ...item,
            sublabel: labels.sasaranRangeLong[item.key as KodeStatusUsia],
          }
        : item,
  );

  // Monitor screen width to determine visible items per slide (4 on desktop, 2 on tablet/mobile)
  useEffect(() => {
    const checkWidth = () => {
      setIsDesktop(window.innerWidth >= 768);
    };
    checkWidth();
    window.addEventListener("resize", checkWidth);
    return () => window.removeEventListener("resize", checkWidth);
  }, []);

  const itemsPerPage = isDesktop ? 4 : 2;
  const totalPages = Math.ceil(itemsWithDynamicSublabel.length / itemsPerPage);

  // Keep currentPage within bounds if resize alters totalPages
  useEffect(() => {
    if (currentPage >= totalPages) {
      setCurrentPage(Math.max(0, totalPages - 1));
    }
  }, [totalPages, currentPage]);

  const handlePrev = () => {
    setCurrentPage((prev) => Math.max(0, prev - 1));
  };

  const handleNext = () => {
    setCurrentPage((prev) => Math.min(totalPages - 1, prev + 1));
  };

  const startIndex = currentPage * itemsPerPage;
  const visibleItems = itemsWithDynamicSublabel.slice(
    startIndex,
    startIndex + itemsPerPage,
  );

  return (
    <div className={cn("flex flex-col space-y-3", className)}>
      {/* ── Header Slider: Title + Navigation Controls ── */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.tabs)}
        className="op-reveal flex items-center justify-between"
      >
        <div className="flex items-center space-x-2">
          <h2 className="text-base font-semibold text-gray-900 tracking-tight">
            Sasaran Individu
          </h2>
          <span className="inline-flex items-center rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-medium text-green-700 border border-green-200">
            Total {total.toLocaleString("id-ID")} Warga
          </span>
        </div>

        {/* Navigation buttons & dots */}
        <div className="flex items-center space-x-2">
          {/* Page Indicators */}
          <div className="hidden sm:flex items-center space-x-1 mr-2" aria-hidden="true">
            {Array.from({ length: totalPages }).map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setCurrentPage(idx)}
                className={cn(
                  "h-1.5 rounded-full transition-all duration-300 ease-in-out",
                  idx === currentPage
                    ? "w-5 bg-green-600"
                    : "w-1.5 bg-gray-200 hover:bg-gray-300",
                )}
                aria-label={`Ke slide ${idx + 1}`}
              />
            ))}
          </div>

          <button
            type="button"
            id="sasaran-slider-prev-btn"
            onClick={handlePrev}
            disabled={currentPage === 0}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white",
              "text-gray-600 transition-all duration-300 ease-in-out shadow-sm",
              "hover:border-green-300 hover:bg-green-50/50 hover:text-green-700",
              "active:scale-95 focus:outline-none focus:ring-2 focus:ring-green-500",
              "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white disabled:hover:text-gray-600 disabled:hover:border-gray-200",
            )}
            aria-label="Slide sebelumnya"
          >
            <ChevronLeft className="h-4 w-4 stroke-[2]" />
          </button>

          <button
            type="button"
            id="sasaran-slider-next-btn"
            onClick={handleNext}
            disabled={currentPage >= totalPages - 1}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white",
              "text-gray-600 transition-all duration-300 ease-in-out shadow-sm",
              "hover:border-green-300 hover:bg-green-50/50 hover:text-green-700",
              "active:scale-95 focus:outline-none focus:ring-2 focus:ring-green-500",
              "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white disabled:hover:text-gray-600 disabled:hover:border-gray-200",
            )}
            aria-label="Slide berikutnya"
          >
            <ChevronRight className="h-4 w-4 stroke-[2]" />
          </button>
        </div>
      </div>

      {/* ── Slider Content: 4 Kolom Desktop, 2 Kolom Tablet/Mobile (§2.1) ── */}
      <div
        ref={sliderRef}
        className={cn(
          "grid gap-3 transition-all duration-300 ease-in-out",
          // Layout desktop: 4 kolom (§2.1)
          // Layout tablet/mobile: 2 kolom (§2.1)
          "grid-cols-2 md:grid-cols-4",
        )}
      >
        {visibleItems.map((item, idx) => {
          const count = counts[item.key] ?? 0;
          const isSelected = selectedSasaran === item.key;
          const IconComponent = item.icon;

          return (
            <div
              key={`${currentPage}-${item.key}`}
              role="button"
              tabIndex={0}
              id={`sasaran-card-${item.key.toLowerCase().replace(/\s+/g, "-")}`}
              style={revealStyle(OP_REVEAL_DELAY.statsBase + idx * OP_REVEAL_DELAY.statsStep)}
              onClick={() => {
                if (onSelectSasaran) {
                  onSelectSasaran(isSelected ? undefined : item.key);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  if (onSelectSasaran) {
                    onSelectSasaran(isSelected ? undefined : item.key);
                  }
                }
              }}
              className={cn(
                // Persegi panjang dengan sudut membulat rounded-2xl (§2.1)
                // Dimensi fluid dan tinggi seragam per baris (§2.1)
                // Perataan tengah penuh vertikal dan horizontal
                "op-reveal group relative flex flex-col items-center justify-center text-center p-4 rounded-2xl cursor-pointer select-none gap-2",
                "min-h-[110px] h-full border transition-[transform,box-shadow,border-color,background-color] duration-300 ease-in-out",
                // Base background and border
                isSelected
                  ? "bg-green-50/60 border-green-600 shadow-[0_0_0_2px_rgba(22,163,74,0.25)]"
                  : "bg-white border-gray-100/90 shadow-sm hover:border-green-200 hover:shadow-md hover:-translate-y-0.5",
              )}
            >
              {/* Pasangan Ikon & Angka Dinamis (Horizontal Center) */}
              <div className="flex items-center justify-center gap-2.5">
                {/* Ikon representatif dengan latar adaptif (§2.2, _Global/03.md §2.4) */}
                <div
                  className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all duration-300 ease-in-out",
                    item.iconBg,
                  )}
                >
                  <IconComponent className={cn("h-5 w-5 stroke-[1.75]", item.iconColor)} />
                </div>

                {/* Angka dinamis jumlah sasaran — zero-state menampilkan 0 (§2.2) */}
                <span className="text-2xl font-bold text-gray-900 tracking-tight leading-none">
                  <CountUpNumber target={count} duration={1000} />
                </span>
              </div>

              {/* Label Kategori & Sub-Label (Keterangan Usia / Status Medis) Terpadu Rata Tengah (§2.3) */}
              <div className="flex flex-wrap items-center justify-center gap-x-1.5 text-center">
                <span className="text-sm font-bold text-gray-900 leading-snug">
                  {item.label}
                </span>
                <span className="text-xs text-gray-400 font-normal leading-tight">
                  ({item.sublabel})
                </span>
              </div>

              {/* Active selection dot indicator */}
              {isSelected && (
                <div className="absolute top-2 right-2 h-2 w-2 rounded-full bg-green-600 animate-pulse" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
