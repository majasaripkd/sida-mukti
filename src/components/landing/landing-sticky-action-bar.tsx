"use client";

import React from "react";
import { Calendar, MapPin, MessageCircle } from "lucide-react";
import type { BidanKontakData } from "@/server/landing";

interface LandingStickyActionBarProps {
  hasActiveJadwal: boolean;
  bidanKontak: BidanKontakData;
}

const GOOGLE_MAPS_URL = "https://maps.app.goo.gl/CPbfF8HRnEW2QU188";

/**
 * §8. LANDING PAGE STICKY ACTION BAR
 *
 * §8.1. Scope Perangkat: Khusus pada perangkat HP (mobile), menempel di dasar viewport.
 * §8.2. Distingsi Komponen: Berbeda dari Bottom Navigation Bar (yang untuk modul internal).
 * §8.3. CTA Action Bar:
 *        §8.3.1 CTA Jadwal: "Jadwal", instan scroll ke #jadwal-posyandu. Kondisi: disabled jika tidak ada jadwal aktif.
 *        §8.3.2 CTA Lokasi: "Lokasi", membuka tautan eksternal Google Maps.
 *        §8.3.3 CTA WhatsApp: "WhatsApp", membuka wa.me nomor Bidan format internasional.
 */
export function LandingStickyActionBar({
  hasActiveJadwal,
  bidanKontak,
}: LandingStickyActionBarProps) {
  // §8.3.1 Aksi CTA Jadwal: scroll instan ke section Jadwal Posyandu
  const handleScrollToJadwal = (e: React.MouseEvent) => {
    if (!hasActiveJadwal) return;
    e.preventDefault();
    const targetElement = document.getElementById("jadwal-posyandu");
    if (targetElement) {
      targetElement.scrollIntoView({ behavior: "instant" as ScrollBehavior });
    } else {
      window.location.hash = "#jadwal-posyandu";
    }
  };

  return (
    <aside
      id="landing-sticky-action-bar"
      aria-label="Landing Page Action Bar"
      className={[
        // §8.1 Scope: Khusus perangkat HP (md:hidden), menempel di dasar viewport
        "fixed bottom-0 left-0 right-0 z-40 block md:hidden",
        // Glassmorphism & Soft Shadow (_Global/03.md §2.6)
        "bg-white/90 backdrop-blur-xl border-t border-gray-200/80 shadow-[0_-4px_24px_rgba(0,0,0,0.08)]",
        "px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]",
      ].join(" ")}
    >
      <div className="grid grid-cols-3 gap-2 max-w-md mx-auto">
        {/* ── 1. §8.3.1 CTA Jadwal ─────────────────────────────────── */}
        {hasActiveJadwal ? (
          <button
            type="button"
            id="sticky-cta-jadwal"
            onClick={handleScrollToJadwal}
            className={[
              "flex flex-col items-center justify-center gap-1 py-1.5 px-2 rounded-xl",
              "text-gray-700 hover:text-primary hover:bg-green-50/60 active:scale-95",
              "transition-all duration-200 ease-in-out",
            ].join(" ")}
          >
            <Calendar className="h-5 w-5 text-primary shrink-0" />
            <span className="text-xs font-bold leading-none">Jadwal</span>
          </button>
        ) : (
          /* Kondisi Disabled (§8.3.1) */
          <button
            type="button"
            id="sticky-cta-jadwal-disabled"
            disabled
            aria-disabled="true"
            title="Belum ada jadwal aktif saat ini"
            className={[
              "flex flex-col items-center justify-center gap-1 py-1.5 px-2 rounded-xl",
              "text-gray-400 bg-gray-50/50 cursor-not-allowed opacity-60",
              "transition-all duration-200 ease-in-out",
            ].join(" ")}
          >
            <Calendar className="h-5 w-5 text-gray-400 shrink-0" />
            <span className="text-xs font-semibold leading-none">Jadwal</span>
          </button>
        )}

        {/* ── 2. §8.3.2 CTA Lokasi ─────────────────────────────────── */}
        <a
          href={GOOGLE_MAPS_URL}
          id="sticky-cta-lokasi"
          target="_blank"
          rel="noopener noreferrer"
          className={[
            "flex flex-col items-center justify-center gap-1 py-1.5 px-2 rounded-xl",
            "text-gray-700 hover:text-primary hover:bg-green-50/60 active:scale-95",
            "transition-all duration-200 ease-in-out",
          ].join(" ")}
        >
          <MapPin className="h-5 w-5 text-primary shrink-0" />
          <span className="text-xs font-bold leading-none">Lokasi</span>
        </a>

        {/* ── 3. §8.3.3 CTA WhatsApp ───────────────────────────────── */}
        <a
          href={bidanKontak.whatsAppUrl}
          id="sticky-cta-whatsapp"
          target="_blank"
          rel="noopener noreferrer"
          className={[
            "flex flex-col items-center justify-center gap-1 py-1.5 px-2 rounded-xl",
            "text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 shadow-xs",
            "transition-all duration-200 ease-in-out",
          ].join(" ")}
        >
          <MessageCircle className="h-5 w-5 text-white shrink-0" />
          <span className="text-xs font-bold leading-none">WhatsApp</span>
        </a>
      </div>
    </aside>
  );
}
