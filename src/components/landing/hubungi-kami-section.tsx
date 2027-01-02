"use client";

import React from "react";
import {
  Phone,
  Mail,
  MapPin,
  ExternalLink,
  MessageCircle,
  Navigation,
  UserRound,
  ShieldCheck,
} from "lucide-react";
import type { BidanKontakData } from "@/server/landing";
import { isSafeAvatarSrc } from "@/lib/security";

interface HubungiKamiSectionProps {
  bidanKontak: BidanKontakData;
}

const GOOGLE_MAPS_URL = "https://maps.app.goo.gl/CPbfF8HRnEW2QU188";
const ALAMAT_LENGKAP =
  "Jl. Majasari, Dusun 1, Majasari, Kec. Bukateja, Kabupaten Purbalingga, Jawa Tengah 53382";

function formatRtRw(rtRw?: string): string {
  if (!rtRw || rtRw.trim() === "" || rtRw === "-") return "-";
  const cleaned = rtRw
    .replace(/RT\.?\s*/gi, "")
    .replace(/RW\.?\s*/gi, "")
    .trim();
  if (cleaned.includes("/")) {
    const parts = cleaned.split("/");
    const rt = parts[0]?.trim() || "-";
    const rw = parts[1]?.trim() || "-";
    return `${rt}/${rw}`;
  }
  return cleaned;
}

/**
 * §6. HUBUNGI KAMI
 *
 * §6.1. Kontak:
 *        §6.1.1 Sumber: no_hp & email Bidan canonical
 *        §6.1.2 Interaksi CTA Desktop, Tablet, Mobile
 *        §6.1.3 CTA WhatsApp format internasional (https://wa.me/62...)
 *        §6.1.4 CTA Email skema mailto:
 *        §6.1.5 Constraint Database dan Data Aktual (tanpa mock)
 *
 * §6.2. Lokasi:
 *        §6.2.1 Sifat Section: statis (standalone), peta statis & teks alamat lengkap
 *        §6.2.2 Alamat: Jl. Majasari, Dusun 1, Majasari, Kec. Bukateja, Kabupaten Purbalingga, Jawa Tengah 53382
 *        §6.2.3 Pemeliharaan tetap
 *        §6.2.4 Link Eksternal Peta: https://maps.app.goo.gl/CPbfF8HRnEW2QU188
 *        §6.2.5 Aksesibilitas & Responsive Image: alt berisi alamat lengkap, responsive aspect ratio
 *        §6.2.6 CTA Lokasi: "Buka Petunjuk Arah"
 */
export function HubungiKamiSection({ bidanKontak }: HubungiKamiSectionProps) {
  return (
    <section
      id="hubungi-kami"
      className="py-10 md:py-14 bg-white border-t border-gray-100/70 scroll-mt-20 relative overflow-hidden"
    >
      {/* Decorative background glow */}
      <div
        className="pointer-events-none absolute -bottom-20 -left-20 h-80 w-80 rounded-full bg-green-200/20 blur-3xl"
        aria-hidden="true"
      />

      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Section Header */}
        <div className="text-center mb-6 sm:mb-8">
          <span className="inline-block rounded-full bg-green-100 px-3.5 sm:px-4 py-1 text-[10px] sm:text-xs font-semibold uppercase tracking-widest text-primary mb-2.5 shadow-xs">
            Informasi & Bantuan
          </span>
          <h2 className="scroll-reveal text-3xl font-extrabold text-gray-900 md:text-4xl tracking-tight">
            Hubungi Kami
          </h2>
        </div>

        {/* Two Column Layout: Kontak & Lokasi */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-stretch">
          {/* ────────────────────────────────────────────────────────────
              §6.1. KONTAK
              ──────────────────────────────────────────────────────────── */}
          <div
            id="kontak"
            className="scroll-reveal p-5 sm:p-7 rounded-3xl bg-white soft-shadow border border-gray-100/90 hover:border-emerald-200 transition-all duration-300 ease-in-out flex flex-col justify-start"
          >
            <div className="flex items-center gap-3.5 mb-3.5 sm:mb-4">
              <div className="flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-2xl bg-green-50 text-primary shrink-0 shadow-xs">
                <Phone className="h-5 w-5 sm:h-6 sm:w-6" />
              </div>
              <div>
                <h3 className="text-lg sm:text-xl font-bold text-gray-900">
                  Saluran Kontak Resmi
                </h3>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-gray-600 mb-3.5 sm:mb-4 leading-relaxed">
              Petugas Posyandu Sida Mukti dan Bidan Desa Majasari siap
              memberikan informasi dan melayani pertanyaan warga melalui
              saluran WhatsApp resmi dan surat elektronik.
            </p>

            {/* Susunan Tiga Card Kontak: Profil Bidan + WhatsApp + Email */}
            <div className="space-y-2.5 sm:space-y-3">
              {/* §6.1.6 Profil Bidan Desa (Foto, Nama Lengkap & Gelar, Alamat Domisili, RT/RW) */}
              <div
                id="profil-bidan"
                className="p-3.5 sm:p-5 rounded-2xl bg-gradient-to-br from-emerald-50/70 via-green-50/40 to-white border border-emerald-200/70 shadow-xs"
              >
                <div className="flex items-stretch gap-3.5 sm:gap-4.5">
                  {/* Foto Profil Bidan */}
                  <div className="relative shrink-0 flex">
                    <div className="w-24 sm:w-32 md:w-36 self-stretch min-h-[120px] sm:min-h-[144px] rounded-2xl overflow-hidden border-2 border-white shadow-xs bg-gradient-to-br from-emerald-100 to-green-100 flex items-center justify-center">
                      {isSafeAvatarSrc(bidanKontak.fotoProfil) ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={bidanKontak.fotoProfil.trim()}
                          alt={bidanKontak.namaBidan}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center text-gray-900">
                          <UserRound className="h-10 w-10 sm:h-14 sm:w-14 text-gray-900 stroke-[1.5]" />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Informasi Data Diri Bidan */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                    <div>
                      <div className="flex items-center gap-1.5 mb-1 sm:mb-1.5">
                        <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full bg-emerald-100 text-emerald-800 text-[10px] sm:text-xs font-bold uppercase tracking-wider">
                          <ShieldCheck className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-emerald-700" />
                          Bidan Desa
                        </span>
                      </div>

                      {/* Nama Lengkap beserta Gelar */}
                      <h4
                        id="profil-bidan-nama"
                        className="text-sm sm:text-lg font-bold text-gray-900 tracking-tight leading-snug break-words"
                        title={bidanKontak.namaBidan}
                      >
                        {bidanKontak.namaBidan}
                      </h4>

                      {/* Alamat Domisili */}
                      <div className="mt-1 sm:mt-1.5 flex items-start gap-1.5 sm:gap-2 text-gray-600">
                        <MapPin className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span
                          id="profil-bidan-alamat"
                          className="leading-relaxed text-[11px] sm:text-sm text-gray-600 break-words"
                        >
                          {bidanKontak.alamat || "-"}
                        </span>
                      </div>
                    </div>

                    {/* RT/RW */}
                    <div className="flex items-center gap-2 pt-1.5">
                      <span className="inline-flex items-center px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-md bg-white border border-gray-200/80 text-gray-700 text-[10.5px] sm:text-xs font-medium shadow-2xs">
                        <span className="text-gray-500 mr-1 sm:mr-1.5">RT/RW:</span>
                        <span
                          id="profil-bidan-rtrw"
                          className="font-semibold text-gray-900 text-[11px] sm:text-sm"
                        >
                          {formatRtRw(bidanKontak.rtRw)}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* §6.1.3 CTA WhatsApp */}
              <a
                href={bidanKontak.whatsAppUrl}
                id="cta-kontak-whatsapp"
                target="_blank"
                rel="noopener noreferrer"
                className={[
                  "flex items-center justify-between p-3 sm:p-3.5 rounded-2xl",
                  "bg-gradient-to-r from-emerald-50 to-green-50/70 hover:from-emerald-100/80 hover:to-green-100/80",
                  "border border-emerald-200/80 text-gray-900 shadow-xs",
                  "transition-all duration-300 ease-in-out group hover:-translate-y-0.5 hover:shadow-md",
                ].join(" ")}
              >
                <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
                  <div className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs group-hover:scale-105 transition-transform duration-300 shrink-0">
                    <MessageCircle className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-semibold text-emerald-800 flex items-center gap-1.5 leading-tight">
                      <span>WhatsApp</span>
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    </div>
                    <div className="text-xs sm:text-base font-bold text-gray-900 tracking-tight leading-snug truncate">
                      {bidanKontak.noHpDisplay}
                    </div>
                  </div>
                </div>
                <div
                  className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full bg-white/90 border border-emerald-200/80 text-emerald-700 shadow-2xs group-hover:bg-white group-hover:scale-105 transition-all shrink-0"
                  aria-hidden="true"
                >
                  <ExternalLink className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </div>
              </a>

              {/* §6.1.4 CTA Email */}
              <a
                href={`mailto:${bidanKontak.email}`}
                id="cta-kontak-email"
                className={[
                  "flex items-center justify-between p-3 sm:p-3.5 rounded-2xl",
                  "bg-gray-50 hover:bg-gray-100/80 border border-gray-200/80 text-gray-900 shadow-xs",
                  "transition-all duration-300 ease-in-out group hover:-translate-y-0.5 hover:shadow-md",
                ].join(" ")}
              >
                <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
                  <div className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-xl bg-gray-700 text-white shadow-xs group-hover:scale-105 transition-transform duration-300 shrink-0">
                    <Mail className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-semibold text-gray-600 leading-tight">
                      Email
                    </div>
                    <div className="text-xs sm:text-base font-bold text-gray-900 tracking-tight leading-snug truncate">
                      {bidanKontak.email}
                    </div>
                  </div>
                </div>
                <div
                  className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full bg-white border border-gray-200/80 text-gray-700 shadow-2xs group-hover:bg-gray-100/80 group-hover:scale-105 transition-all shrink-0"
                  aria-hidden="true"
                >
                  <ExternalLink className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </div>
              </a>
            </div>
          </div>

          {/* ────────────────────────────────────────────────────────────
              §6.2. LOKASI
              ──────────────────────────────────────────────────────────── */}
          <div
            id="lokasi"
            className="scroll-reveal p-5 sm:p-7 rounded-3xl bg-white soft-shadow border border-gray-100/90 hover:border-emerald-200 transition-all duration-300 ease-in-out flex flex-col justify-between"
            style={{ transitionDelay: "120ms" }}
          >
            <div>
              <div className="flex items-center gap-3.5 mb-3.5 sm:mb-4">
                <div className="flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-2xl bg-green-50 text-primary shrink-0 shadow-xs">
                  <MapPin className="h-5 w-5 sm:h-6 sm:w-6" />
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-gray-900">
                  Lokasi Poliklinik Kesehatan Desa (PKD) Majasari
                </h3>
              </div>

              {/* §6.2.4 & §6.2.5 Peta Lokasi PKD Majasari dengan Embed Iframe Google Maps */}
              <div className="relative overflow-hidden rounded-2xl border border-gray-200 shadow-sm mb-3.5 sm:mb-4 aspect-[16/9] sm:aspect-[16/10] w-full bg-gray-100">
                <iframe
                  src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3956.2318262591934!2d109.43124412707583!3d-7.439582036408455!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x2e6551001e0eec03%3A0x45bf2415ed7687b9!2sPoliklinik%20Kesehatan%20Desa%20(PKD)%20Majasari!5e0!3m2!1sid!2sid!4v1788940103607!5m2!1sid!2sid!4v1788940103607"
                  width="600"
                  height="450"
                  style={{ border: 0 }}
                  allowFullScreen
                  loading="lazy"
                  referrerPolicy="strict-origin-when-cross-origin"
                  title="Peta Lokasi Poliklinik Kesehatan Desa (PKD) Majasari"
                  className="w-full h-full rounded-2xl"
                />
                {/* Tautan eksternal Google Maps PKD Majasari (§6.2.4) */}
                <a
                  href={GOOGLE_MAPS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Buka lokasi Posyandu di Google Maps"
                  id="link-peta-statis"
                  className="absolute top-3 right-3 inline-flex items-center gap-1.5 text-[10.5px] sm:text-xs font-semibold bg-white/95 hover:bg-white text-gray-800 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full shadow-md border border-gray-200/80 transition-all duration-200 hover:shadow-lg hover:text-primary z-10"
                >
                  <span>Buka di Peta</span>
                  <ExternalLink className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-primary" />
                </a>
              </div>

              {/* §6.2.2 Teks Alamat Lengkap */}
              <div className="p-3.5 sm:p-4 rounded-2xl bg-gray-50 border border-gray-200/70 mb-3.5 sm:mb-4">
                <div className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1">
                  Alamat Lengkap
                </div>
                <p className="text-xs sm:text-sm font-semibold text-gray-900 leading-relaxed">
                  {ALAMAT_LENGKAP}
                </p>
              </div>
            </div>

            {/* §6.2.6 CTA Lokasi: "Buka Petunjuk Arah" */}
            <div className="pt-1">
              <a
                href={GOOGLE_MAPS_URL}
                id="cta-buka-petunjuk-arah"
                target="_blank"
                rel="noopener noreferrer"
                className={[
                  "inline-flex w-full items-center justify-center gap-2 rounded-2xl",
                  "bg-primary px-6 py-3 sm:py-3.5 text-xs sm:text-sm font-bold text-white shadow-md",
                  "transition-all duration-300 ease-in-out",
                  "hover:bg-primary/90 hover:shadow-[0_0_20px_rgba(34,197,94,0.35)] hover:-translate-y-0.5",
                  "active:scale-98 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                ].join(" ")}
              >
                <Navigation className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                <span>Buka Petunjuk Arah</span>
                <ExternalLink className="h-3 w-3 sm:h-3.5 sm:w-3.5 opacity-80" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
