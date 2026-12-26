"use client";

import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { layanan_kesehatan } from "@prisma/client";
import { $Enums } from "@prisma/client";

interface ServiceCardCarouselProps {
  items: layanan_kesehatan[];
  currentIndex: number;
  onSelectIndex: (index: number) => void;
  onPause?: () => void;
  onResume?: () => void;
}

/**
 * §23.1 Ikon Visual Berdasarkan Judul Layanan (kategori_layanan)
 * Pemilihan ikon deterministik sesuai canonical category
 */
function getCanonicalIcon(kategori: $Enums.kategori_layanan | null) {
  switch (kategori) {
    case "KESEHATAN_IBU_DAN_ANAK":
      return (
        <svg
          className="h-8 w-8"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z"
          />
        </svg>
      );
    case "LAYANAN_IMUNISASI_DASAR":
      return (
        <svg
          className="h-8 w-8"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"
          />
        </svg>
      );
    case "SKRINING_KESEHATAN_USIA_PRODUKTIF":
      return (
        <svg
          className="h-8 w-8"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"
          />
        </svg>
      );
    case "KESEHATAN_LANSIA":
      return (
        <svg
          className="h-8 w-8"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      );
    default:
      return (
        <svg
          className="h-8 w-8"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      );
  }
}

/**
 * §23.2 Batas Deskripsi Layanan (maks 500 karakter)
 */
function truncateDescription(desc: string, max: number = 500): string {
  if (!desc) return "";
  if (desc.length <= max) return desc;
  return desc.substring(0, max) + "...";
}

/**
 * Canonical fallback cards if database has fewer than 4 services
 */
const CANONICAL_SERVICES_FALLBACK: Array<{
  id: number;
  kategori_layanan: $Enums.kategori_layanan;
  judul_layanan: string;
  deskripsi_layanan: string;
  updated_at: Date | null;
}> = [
  {
    id: 1,
    kategori_layanan: "KESEHATAN_IBU_DAN_ANAK",
    judul_layanan: "Kesehatan Ibu & Anak",
    deskripsi_layanan:
      "Pemantauan tumbuh kembang balita melalui penimbangan berat badan, pengukuran tinggi badan, bimbingan gizi mencegah stunting, serta pemeriksaan berkala untuk ibu hamil dan menyusui.",
    updated_at: null,
  },
  {
    id: 2,
    kategori_layanan: "LAYANAN_IMUNISASI_DASAR",
    judul_layanan: "Layanan Imunisasi Dasar",
    deskripsi_layanan:
      "Pemberian vaksinasi wajib bagi bayi dan balita untuk memberikan kekebalan tubuh terhadap berbagai penyakit menular berbahaya, memastikan anak-anak tumbuh sehat dan kuat.",
    updated_at: null,
  },
  {
    id: 3,
    kategori_layanan: "SKRINING_KESEHATAN_USIA_PRODUKTIF",
    judul_layanan: "Skrining Kesehatan Usia Produktif",
    deskripsi_layanan:
      "Pemeriksaan kesehatan berkala untuk warga usia 15 hingga 59 tahun meliputi tekanan darah, gula darah, dan lingkar perut guna deteksi dini risiko penyakit tidak menular.",
    updated_at: null,
  },
  {
    id: 4,
    kategori_layanan: "KESEHATAN_LANSIA",
    judul_layanan: "Kesehatan Lansia",
    deskripsi_layanan:
      "Pelayanan khusus bagi warga usia lanjut berupa pemeriksaan kesehatan fisik, pemantauan penyakit generatif, dan kegiatan kebugaran agar lansia tetap sehat, aktif, dan produktif.",
    updated_at: null,
  },
];

/**
 * §3.7, §3.8, §3.9 — Carousel Kartu Kategori Pelayanan
 * - Slider horizontal kartu kategori pelayanan
 * - Tombol panah kiri/kanan
 * - Indikator titik (pagination dots) di bagian bawah
 * - Sinkronisasi 5 detik dengan Hero photo carousel
 * - Pause mechanism: pause-on-hover & pause-on-touch
 */
export function ServiceCardCarousel({
  items,
  currentIndex,
  onSelectIndex,
  onPause,
  onResume,
}: ServiceCardCarouselProps) {
  const displayItems =
    items && items.length > 0 ? items : CANONICAL_SERVICES_FALLBACK;
  const totalSlides = displayItems.length;

  const [isDesktop, setIsDesktop] = React.useState(true);

  React.useEffect(() => {
    const checkDesktop = () => setIsDesktop(window.innerWidth >= 768);
    checkDesktop();
    window.addEventListener("resize", checkDesktop);
    return () => window.removeEventListener("resize", checkDesktop);
  }, []);

  const maxIndex = isDesktop ? Math.max(0, totalSlides - 2) : totalSlides - 1;
  const effectiveIndex = Math.min(currentIndex, maxIndex);

  const handlePrev = () => {
    onSelectIndex((currentIndex - 1 + totalSlides) % totalSlides);
  };

  const handleNext = () => {
    onSelectIndex((currentIndex + 1) % totalSlides);
  };

  return (
    <div
      className="relative w-full py-6 select-none"
      onMouseEnter={onPause}
      onMouseLeave={onResume}
      onTouchStart={onPause}
      onTouchEnd={onResume}
      onTouchCancel={onResume}
      data-testid="service-card-carousel"
    >
      <div className="flex items-center justify-between mb-4">
        <div>
          <span className="inline-block rounded-full bg-green-100 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-primary">
            Fokus Layanan Kami
          </span>
          <h2 className="text-xl md:text-2xl font-extrabold text-gray-900 mt-1">
            Kategori Pelayanan Posyandu
          </h2>
        </div>

        {/* §3.7 Tombol navigasi panah kiri/kanan */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrev}
            className="h-10 w-10 rounded-full border border-gray-200 bg-white shadow-sm flex items-center justify-center text-gray-700 transition-all duration-300 ease-in-out hover:bg-primary hover:text-white hover:border-primary active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label="Kategori pelayanan sebelumnya"
            id="carousel-arrow-prev"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={handleNext}
            className="h-10 w-10 rounded-full border border-gray-200 bg-white shadow-sm flex items-center justify-center text-gray-700 transition-all duration-300 ease-in-out hover:bg-primary hover:text-white hover:border-primary active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label="Kategori pelayanan berikutnya"
            id="carousel-arrow-next"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Horizontal Carousel Track */}
      <div className="overflow-hidden rounded-2xl p-1">
        <div className="flex gap-6">
          {displayItems.map((service, idx) => (
            <div
              key={service.id}
              className="w-full md:w-[calc(50%_-_12px)] shrink-0 transition-transform duration-700 ease-in-out"
              style={{
                transform: `translateX(calc(-${effectiveIndex} * (100% + 24px)))`,
              }}
            >
              {/* §4.1.3 Keseragaman tinggi card, §18.7 Magic Bento hover */}
              <div
                className={`h-full min-h-[260px] p-6 rounded-2xl bg-white soft-shadow border border-gray-100/90 flex flex-col justify-between micro-hover magic-bento-hover transition-all duration-300 ease-in-out ${
                  idx === currentIndex ? "ring-2 ring-primary/40" : ""
                }`}
              >
                <div>
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-green-50 text-primary transition-all duration-300 ease-in-out group-hover:bg-primary group-hover:text-white">
                    {getCanonicalIcon(service.kategori_layanan)}
                  </div>
                  <h3 className="font-bold text-gray-900 text-lg mb-2">
                    {service.judul_layanan}
                  </h3>
                  {/* §23.2 Batas deskripsi layanan maksimal 500 karakter */}
                  <p className="text-sm text-gray-600 leading-relaxed">
                    {truncateDescription(service.deskripsi_layanan, 500)}
                  </p>
                </div>

                <div className="pt-4 border-t border-gray-50 flex items-center justify-between text-xs font-semibold text-primary">
                  <span>Pelayanan Terpadu</span>
                  <span className="text-gray-400 font-normal">
                    0{idx + 1} / 0{totalSlides}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* §3.7 Indikator Titik (Pagination Dots) di Bagian Bawah */}
      <div
        className="flex items-center justify-center gap-2 mt-5"
        role="tablist"
        aria-label="Paginasi Kategori Pelayanan"
      >
        {displayItems.map((_, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => onSelectIndex(idx)}
            className={`h-2.5 rounded-full transition-all duration-300 ease-in-out ${
              idx === currentIndex
                ? "w-8 bg-primary shadow-sm"
                : "w-2.5 bg-gray-300 hover:bg-gray-400"
            }`}
            aria-label={`Lihat kategori pelayanan slide ${idx + 1}`}
            aria-selected={idx === currentIndex}
            role="tab"
          />
        ))}
      </div>
    </div>
  );
}
