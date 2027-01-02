"use client";

import React, { useState, useEffect } from "react";
import type { dokumentasi_beranda } from "@prisma/client";
import { isSafeAvatarSrc } from "@/lib/security";

interface DocumentationCarouselProps {
  items: dokumentasi_beranda[];
}

export function DocumentationCarousel({ items }: DocumentationCarouselProps) {
  const [currentIndex, setCurrentIndex] = useState(0);

  // §23.3 Slot Urutan Dokumentasi Beranda
  // Ensure items are strictly ordered by slot_urutan (1, 2, 3)
  const sortedItems = [...items].sort((a, b) => a.slot_urutan - b.slot_urutan);

  useEffect(() => {
    if (sortedItems.length <= 1) return;
    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % sortedItems.length);
    }, 5000); // Auto-scroll every 5s
    return () => clearInterval(interval);
  }, [sortedItems.length]);

  if (sortedItems.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-2xl bg-gray-100 text-gray-500 soft-shadow">
        Belum ada dokumentasi tersedia.
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-2xl soft-shadow group">
      <div 
        className="flex transition-transform duration-700 ease-in-out h-64 md:h-96"
        style={{ transform: `translateX(-${currentIndex * 100}%)` }}
      >
        {sortedItems.map((item) => (
          <div key={item.id} className="min-w-full h-full relative">
            {/* Using img for simplicity, fallback to generic if photo_path is unavailable */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img 
              src={isSafeAvatarSrc(item.foto_path) ? item.foto_path.trim() : "/images/logo_posyandu.png"} 
              alt={`Dokumentasi Slot ${item.slot_urutan}`} 
              className="w-full h-full object-cover"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = "/images/logo_posyandu.png";
              }}
            />
            {/* Overlay */}
            <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent p-4">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-md">
                Slot {item.slot_urutan}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Navigation Indicators */}
      <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-2">
        {sortedItems.map((_, idx) => (
          <button
            key={idx}
            onClick={() => setCurrentIndex(idx)}
            className={`h-2 rounded-full transition-all duration-300 ${
              idx === currentIndex ? "w-6 bg-primary" : "w-2 bg-white/50 hover:bg-white"
            }`}
            aria-label={`Go to slide ${idx + 1}`}
          />
        ))}
      </div>
    </div>
  );
}
