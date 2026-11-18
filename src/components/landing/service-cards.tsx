"use client";

import React from "react";
import { $Enums, type layanan_kesehatan } from "@prisma/client";

interface ServiceCardsProps {
  items: layanan_kesehatan[];
}

/**
 * §4.1.1, §4.1.4, _Global/03 §2.4, §23.1
 * Outline icon kanonikal yang adaptif berdasarkan kategori_layanan.
 * Menggunakan stroke outline 1.5, tanpa background solid di dalam icon,
 * dengan latar pembungkus adaptif (fresh green tint).
 */
export const getServiceOutlineIcon = (
  kategori: $Enums.kategori_layanan,
  className?: string
) => {
  const iconClass =
    className ??
    "h-7 w-7 text-emerald-600 group-hover:text-white transition-colors duration-300";

  switch (kategori) {
    case "KESEHATAN_IBU_DAN_ANAK":
      // Icon Ibu & Anak / Bayi (Outline)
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
    case "LAYANAN_IMUNISASI_DASAR":
      // Icon Vaksinasi / Imunisasi (Outline)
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
    case "SKRINING_KESEHATAN_USIA_PRODUKTIF":
      // Icon Skrining / Aktivitas Kesehatan Usia Produktif (Outline)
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
    case "KESEHATAN_LANSIA":
      // Icon Kesehatan Lansia / Kebugaran & Usia Lanjut (Outline)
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
};

/**
 * §4.1.2 Metadata Fokus Utama Layanan untuk label pendukung
 */
const FOCUS_TAGS: Record<$Enums.kategori_layanan, string> = {
  KESEHATAN_IBU_DAN_ANAK: "Balita & Ibu Hamil/Menyusui",
  LAYANAN_IMUNISASI_DASAR: "Vaksinasi Wajib Bayi & Balita",
  SKRINING_KESEHATAN_USIA_PRODUKTIF: "Usia 15–59 Tahun",
  KESEHATAN_LANSIA: "Lanjut Usia 60+ Tahun",
};

export function ServiceCards({ items }: ServiceCardsProps) {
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

      {/* §4.1.1 4 Layout Card View & §4.1.3 Keseragaman Tinggi Card:
          grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 dengan items-stretch
          menjamin seluruh kartu dalam satu baris memiliki tinggi yang persis sama,
          mengikuti card dengan teks paling panjang. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 lg:gap-6 items-stretch">
        {items.length > 0 ? (
          items.map((service, idx) => (
            <div
              key={service.id}
              className={[
                "scroll-reveal group flex flex-col items-center text-center justify-between h-full",
                "p-5 sm:p-6 rounded-2xl bg-white border border-gray-100/90",
                "soft-shadow micro-hover transition-all duration-300",
                "hover:border-emerald-200/80 hover:shadow-[0_12px_28px_rgba(22,163,74,0.08)]",
              ].join(" ")}
              style={{ transitionDelay: `${idx * 80}ms` }}
            >
              {/* Bagian Konten Card: Ikon Visual + Tag Kategori + Judul + Deskripsi (Center-aligned) */}
              <div className="flex flex-col items-center text-center flex-1 w-full">
                {/* §4.1.1 & §4.1.4 Ikon Visual Pendukung dengan Latar Adaptif Terpusat */}
                <div className="mb-3.5 sm:mb-4 mx-auto flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-emerald-50/90 border border-emerald-100/90 shadow-sm transition-all duration-300 group-hover:bg-primary group-hover:border-primary group-hover:scale-105 shrink-0">
                  {getServiceOutlineIcon(service.kategori_layanan)}
                </div>

                {/* Tag Kategori / Fokus Singkat */}
                <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-emerald-700/90 mb-1.5 sm:mb-2 block w-full text-center">
                  {FOCUS_TAGS[service.kategori_layanan] ?? "Fokus Layanan"}
                </span>

                {/* §4.1.1 Judul Layanan (Batas 50 karakter) */}
                <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-2 sm:mb-2.5 tracking-tight group-hover:text-primary transition-colors duration-200 w-full text-center">
                  {service.judul_layanan}
                </h3>

                {/* §4.1.4 Dukungan Deskripsi Layanan hingga 500 karakter tanpa merusak layout */}
                <p className="text-xs sm:text-sm text-gray-600 leading-relaxed break-words whitespace-normal w-full text-center flex-1">
                  {service.deskripsi_layanan}
                </p>
              </div>

            </div>
          ))
        ) : (
          <div className="col-span-full text-center text-gray-500 py-12 bg-white/60 rounded-2xl border border-dashed border-gray-200">
            <p className="text-xs sm:text-sm">Data layanan kesehatan belum tersedia.</p>
          </div>
        )}
      </div>
    </div>
  );
}
