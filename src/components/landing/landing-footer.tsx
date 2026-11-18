"use client";

import React from "react";
import Image from "next/image";
import { LandingContainer } from "./landing-container";

/**
 * §7. FOOTER
 *
 * §7.1. Hak Cipta: "© [tahun berjalan] Posyandu Sida Mukti - Desa Majasari. Hak Cipta Dilindungi."
 *       Nilai tahun dihasilkan secara dinamis menggunakan tahun berjalan.
 * §7.2. Sticky Footer: Tetap berada pada dasar halaman dengan glassmorphism & soft shadow (_Global/03.md §2.6).
 * §7.3. Ruang Aman: Tambahan padding-bottom pada Tablet & Mobile (pb-24 atau setara)
 *       agar Sticky Action Bar tidak menutupi teks hak cipta saat scroll paling bawah.
 */
export function LandingFooter() {
  const currentYear = new Date().getFullYear();

  return (
    <footer
      id="footer"
      className={[
        // §7.2 Sticky Footer Layout & Glassmorphism (_Global/03.md §2.6)
        "w-full border-t border-white/50 bg-white/70 backdrop-blur-xl shadow-xs",
        // §7.3 Ruang Aman untuk Sticky Action Bar pada Mobile & Tablet:
        // pb-[calc(7rem+env(safe-area-inset-bottom,0px))] memastikan jarak aman dan proporsional (~40px)
        // di atas Sticky Action Bar (tinggi ~70px) pada perangkat HP, kembali ke pb-8 pada desktop.
        "pt-6 sm:pt-8 pb-[calc(7rem+env(safe-area-inset-bottom,0px))] md:pb-8",
      ].join(" ")}
    >
      <LandingContainer className="flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-6 text-center sm:text-left">
        {/* Identitas Posyandu */}
        <div className="flex items-center gap-3">
          {/* Logo Posyandu: Ditampilkan di desktop/tablet (sm:), disembunyikan di mobile agar posisi teks presisi di tengah */}
          <div className="hidden sm:block relative h-10 w-10 shrink-0">
            <Image
              src="/images/logo_posyandu.png"
              alt="Logo Posyandu Sida Mukti"
              width={40}
              height={40}
              className="h-full w-full object-contain"
            />
          </div>
          <div className="flex flex-col items-center sm:items-start text-center sm:text-left">
            <span className="text-xs sm:text-sm font-bold text-gray-900 tracking-tight">
              Posyandu Sida Mukti
            </span>
            <span className="text-[11px] sm:text-xs text-emerald-700 font-medium">
              Poliklinik Kesehatan Desa (PKD) Majasari, Purbalingga
            </span>
          </div>
        </div>

        {/* §7.1 Teks Hak Cipta Dinamis */}
        <p className="text-[11px] sm:text-xs text-gray-500 font-normal sm:font-medium text-center sm:text-right leading-relaxed">
          &copy; {currentYear} Posyandu Sida Mukti - Desa Majasari. Hak Cipta Dilindungi.
        </p>
      </LandingContainer>
    </footer>
  );
}
