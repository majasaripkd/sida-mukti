"use client";

import React from "react";
import { Calendar, Clock, MapPin, CalendarX } from "lucide-react";
import type { ActiveJadwalItem } from "@/server/landing";

interface JadwalSectionProps {
  jadwalList: ActiveJadwalItem[];
}

/**
 * §5. JADWAL POSYANDU
 *
 * §5.1. Sumber dan Bentuk Data: Card View responsif dari data aktif jadwal_posyandu.
 * §5.2. Informasi pada Setiap Card:
 *        1. Hari
 *        2. Tanggal
 *        3. Jam Buka – Jam Tutup
 *        4. RW Sasaran
 * §5.3. Aturan Pengurutan: kronologis berdasarkan tanggal, jam buka paling awal, created_at ASC.
 * §5.4. Empty State: Pesan ramah kanonikal saat jadwal kosong / kedaluwarsa.
 * §5.5. Badge Hari Ini: Indikator visual untuk jadwal pada hari yang sama saat diakses.
 */
export function JadwalSection({ jadwalList }: JadwalSectionProps) {
  const hasJadwal = jadwalList.length > 0;

  return (
    <section
      id="jadwal-posyandu"
      className="py-10 md:py-14 bg-gradient-to-b from-white via-emerald-50/25 to-white border-t border-gray-100/70 scroll-mt-20 relative overflow-hidden"
    >
      {/* Decorative background glow */}
      <div
        className="pointer-events-none absolute top-10 right-10 h-72 w-72 rounded-full bg-green-200/20 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute bottom-10 left-10 h-72 w-72 rounded-full bg-emerald-200/20 blur-3xl"
        aria-hidden="true"
      />

      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Section Header */}
        <div className="text-center mb-6 sm:mb-8">
          <span className="inline-block rounded-full bg-green-100 px-3.5 sm:px-4 py-1 text-[10px] sm:text-xs font-semibold uppercase tracking-widest text-primary mb-2.5 shadow-xs">
            Agenda Pelayanan
          </span>
          <h2 className="scroll-reveal text-3xl font-extrabold text-gray-900 md:text-4xl tracking-tight">
            Jadwal Posyandu
          </h2>
        </div>

        {/* Content: Cards or Empty State */}
        {hasJadwal ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 lg:gap-6">
            {jadwalList.map((item, idx) => (
              <article
                key={item.id}
                className={[
                  "scroll-reveal p-5 sm:p-6 rounded-2xl bg-white soft-shadow border",
                  item.isToday
                    ? "border-emerald-300 ring-2 ring-emerald-400/30 shadow-[0_4px_24px_rgba(34,197,94,0.18)]"
                    : "border-gray-100/90 hover:border-emerald-200",
                  "transition-all duration-300 ease-in-out hover:-translate-y-1 hover:shadow-lg flex flex-col justify-between",
                ].join(" ")}
                style={{ transitionDelay: `${idx * 80}ms` }}
              >
                <div>
                  {/* Card Header: RW Sasaran & Badge Hari Ini (§5.5) */}
                  <div className="flex flex-wrap items-center justify-center gap-2 mb-2.5 sm:mb-3">
                    <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-lg text-[10.5px] sm:text-xs font-bold bg-green-50 text-primary border border-green-200/60">
                      <MapPin className="h-3.5 w-3.5 text-primary" />
                      Wilayah RW {item.rw}
                    </span>

                    {item.isToday && (
                      <span className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full text-[10.5px] sm:text-xs font-bold bg-emerald-600 text-white shadow-sm animate-pulse">
                        Hari Ini
                      </span>
                    )}
                  </div>

                  {/* Card Main Info: Hari & Tanggal (§5.2) */}
                  <div className="mb-2.5 sm:mb-3 text-center">
                    <div className="text-[10px] sm:text-xs font-medium uppercase tracking-wider text-emerald-700 mb-0.5 sm:mb-1">
                      {item.hari}
                    </div>
                    <h3 className="text-lg sm:text-xl font-bold text-gray-900 leading-snug">
                      {item.tanggalFormatted}
                    </h3>
                  </div>

                  {/* Card Detail List (§5.2) */}
                  <div className="pt-2 sm:pt-2.5 border-t border-gray-100 flex justify-center">
                    <div className="space-y-2 sm:space-y-2.5 text-xs sm:text-sm text-gray-700 w-fit max-w-full text-left">
                      <div className="flex items-center gap-2.5 sm:gap-3">
                        <div className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg bg-green-50 text-primary shrink-0">
                          <Calendar className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        </div>
                        <div>
                          <div className="text-[10px] sm:text-xs text-gray-500">Hari & Tanggal</div>
                          <div className="font-semibold text-gray-900 text-xs sm:text-sm">
                            {item.hari}, {item.tanggalFormatted}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 sm:gap-3">
                        <div className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg bg-green-50 text-primary shrink-0">
                          <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        </div>
                        <div>
                          <div className="text-[10px] sm:text-xs text-gray-500">Jam Operasional</div>
                          <div className="font-semibold text-gray-900 text-xs sm:text-sm">
                            {item.jamOperasional}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 sm:gap-3">
                        <div className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg bg-green-50 text-primary shrink-0">
                          <MapPin className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        </div>
                        <div>
                          <div className="text-[10px] sm:text-xs text-gray-500">Sasaran Wilayah</div>
                          <div className="font-semibold text-gray-900 text-xs sm:text-sm">
                            Warga RW {item.rw} Desa Majasari
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          /* §5.4. Empty State */
          <div
            id="jadwal-empty-state"
            className="scroll-reveal max-w-lg mx-auto p-6 sm:p-8 rounded-3xl bg-white soft-shadow border border-emerald-100 text-center flex flex-col items-center"
          >
            <div className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 mb-3 shadow-xs">
              <CalendarX className="h-7 w-7 sm:h-8 sm:w-8" />
            </div>
            <h3 className="text-base sm:text-lg font-bold text-gray-900 mb-1.5 sm:mb-2">
              Jadwal Belum Tersedia
            </h3>
            {/* Teks Pesan Kanonikal §5.4 */}
            <p className="text-xs sm:text-base text-gray-600 leading-relaxed max-w-md">
              Belum ada jadwal posyandu mendatang. Silakan cek kembali secara
              berkala.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
