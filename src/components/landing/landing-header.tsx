"use client";

import React, { useState, useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ChevronDown,
  Menu,
  X,
  LogIn,
  Activity,
  Users,
  Calendar,
  Phone,
  MapPin,
  Home,
  Info,
} from "lucide-react";
import { LandingContainer } from "./landing-container";

/**
 * LandingHeader — Modul Publik Header Spesifikasi 2.1 & 2.2
 *
 * Persyaratan:
 * 1. Area Brand (§2.1): Logo Posyandu, Logo Pemkab, nama aplikasi SIPM.
 * 2. Menu Navigasi Utama (§2.1 & §2.2):
 *    - Tersusun secara horizontal di area tengah Header (desktop).
 *    - Beranda (#beranda).
 *    - Tentang Kami (Dropdown: Layanan Kesehatan #layanan-kesehatan, Struktur Organisasi #struktur-organisasi).
 *    - Jadwal Posyandu (#jadwal-posyandu).
 *    - Hubungi Kami (Dropdown: Kontak #kontak, Lokasi #lokasi).
 * 3. Tombol Login (§2.1 & §3.11):
 *    - Ditempatkan secara eksklusif pada area kanan Header.
 *    - Tidak ditempatkan pada area konten Beranda.
 * 4. Navigasi Anchor (§2.1):
 *    - Seluruh menu dan submenu berfungsi sebagai navigasi anchor ke section terkait.
 * 5. Active Navigation Item (_Global/03.md §4.1):
 *    - Active Navigation Item wajib menggunakan background highlight hijau daun segar.
 *    - Konsisten saat menu beralih menjadi sidebar pada tablet dan mobile.
 * 6. Glassmorphism, Shadow, & Glow (_Global/03.md §2.6):
 *    - Panel glassmorphism putih, blur 16px-24px, 1px subtle white border, soft shadow.
 * 7. Animasi & Easing (_Global/03.md §18.4, §18.6):
 *    - ease-in-out, durasi transisi 300ms.
 */

export type ActiveSection =
  | "beranda"
  | "tentang-kami"
  | "layanan-kesehatan"
  | "struktur-organisasi"
  | "jadwal-posyandu"
  | "hubungi-kami"
  | "kontak"
  | "lokasi";

export function LandingHeader({
  showLayananLink = true,
}: {
  showLayananLink?: boolean;
} = {}) {
  const [activeSection, setActiveSection] = useState<ActiveSection>("beranda");
  const [openDropdown, setOpenDropdown] = useState<"tentang" | "hubungi" | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileTentangOpen, setMobileTentangOpen] = useState(true);
  const [mobileHubungiOpen, setMobileHubungiOpen] = useState(true);

  const dropdownRef = useRef<HTMLDivElement>(null);

  // Active section tracking via scroll spy
  useEffect(() => {
    let ticking = false;

    const handleScroll = () => {
      if (ticking) return;
      ticking = true;

      window.requestAnimationFrame(() => {
        ticking = false;

        const headerOffset = 140; // offset for sticky header
        const scrollPosition = window.scrollY + headerOffset;

        // 1. Jika masih berada di area paling atas atau sebelum Tentang Kami, aktifkan Beranda
        const tentangEl = document.getElementById("tentang-kami");
        const tentangTop = tentangEl
          ? tentangEl.getBoundingClientRect().top + window.scrollY
          : Infinity;

        if (scrollPosition < tentangTop) {
          setActiveSection("beranda");
          return;
        }

        // 2. Jika scroll sudah mencapai batas paling bawah halaman (footer/bottom)
        const isAtBottom =
          window.innerHeight + window.scrollY >=
          document.documentElement.scrollHeight - 50;

        if (isAtBottom) {
          setActiveSection((prev) =>
            prev === "kontak" || prev === "lokasi" ? prev : "hubungi-kami"
          );
          return;
        }

        // 3. Daftar target section dengan koordinat dokumen absolut yang akurat
        const targets: { id: ActiveSection; getElement: () => HTMLElement | null }[] = [
          { id: "tentang-kami", getElement: () => document.getElementById("tentang-kami") },
          { id: "layanan-kesehatan", getElement: () => document.getElementById("layanan-kesehatan") },
          { id: "struktur-organisasi", getElement: () => document.getElementById("tim-kesehatan-desa") || document.getElementById("struktur-organisasi") },
          { id: "jadwal-posyandu", getElement: () => document.getElementById("jadwal-posyandu") },
          { id: "hubungi-kami", getElement: () => document.getElementById("hubungi-kami") },
          { id: "kontak", getElement: () => document.getElementById("kontak") },
          { id: "lokasi", getElement: () => document.getElementById("lokasi") },
        ];

        let currentActive: ActiveSection = "beranda";
        let highestTop = -1;

        for (const target of targets) {
          const el = target.getElement();
          if (!el) continue;

          // Menggunakan getBoundingClientRect().top + window.scrollY agar tidak terdistorsi oleh offsetParent
          const rect = el.getBoundingClientRect();
          const top = rect.top + window.scrollY;

          if (scrollPosition >= top) {
            // Jika koordinatnya lebih jauh ke bawah, jadikan target aktif terbaru
            if (top > highestTop) {
              highestTop = top;
              currentActive = target.id;
            } else if (
              Math.abs(top - highestTop) < 10 &&
              typeof window !== "undefined" &&
              window.location.hash === `#${target.id}`
            ) {
              // Jika memiliki posisi vertikal yang sama (kolom berdampingan pada desktop), cocokkan dengan URL hash
              currentActive = target.id;
            }
          }
        }

        setActiveSection(currentActive);
      });
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Smooth scroll handler for anchor links
  const handleAnchorClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    targetId: string
  ) => {
    e.preventDefault();
    setOpenDropdown(null);
    setMobileMenuOpen(false);

    const targetElement = document.getElementById(targetId);
    if (targetElement) {
      const headerOffset = 80;
      const elementPosition = targetElement.getBoundingClientRect().top;
      const offsetPosition = elementPosition + window.pageYOffset - headerOffset;

      window.scrollTo({
        top: offsetPosition,
        behavior: "smooth",
      });
      // Update hash without jump
      window.history.pushState(null, "", `#${targetId}`);
    }
  };

  const isTentangActive =
    activeSection === "tentang-kami" ||
    activeSection === "layanan-kesehatan" ||
    activeSection === "struktur-organisasi";

  const isHubungiActive =
    activeSection === "hubungi-kami" ||
    activeSection === "kontak" ||
    activeSection === "lokasi";

  return (
    <>
      <header
        id="main-header"
        className="glass-header sticky top-0 z-50 w-full transition-all duration-300 ease-in-out"
      >
        <LandingContainer className="flex h-20 items-center justify-between">
          {/* ── 2.1 Area Brand (Kiri) ─────────────────────────────────── */}
          <div className="flex items-center gap-3">
            <a
              href="#beranda"
              onClick={(e) => handleAnchorClick(e, "beranda")}
              className="group flex items-center gap-3 micro-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl p-1"
              title="Sistem Informasi Posyandu Desa Majasari (SIPM)"
            >
              {/* Logo Posyandu */}
              <div
                className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-white/60 p-1 shadow-sm border border-white/50 transition-transform duration-300 ease-in-out group-hover:scale-105"
                title="Logo Posyandu"
              >
                <Image
                  src="/images/logo_posyandu.png"
                  alt="Logo Posyandu"
                  width={44}
                  height={44}
                  className="h-full w-full object-contain"
                  priority
                />
              </div>

              {/* Logo Pemkab */}
              <div
                className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-white/60 p-1 shadow-sm border border-white/50 transition-transform duration-300 ease-in-out group-hover:scale-105"
                title="Logo Pemkab"
              >
                <Image
                  src="/images/logo_pemkab.png"
                  alt="Logo Pemkab"
                  width={44}
                  height={44}
                  className="h-full w-full object-contain"
                  priority
                />
              </div>

              {/* Nama Aplikasi SIPM */}
              <div className="flex flex-col">
                <span className="text-2xl font-black tracking-tight text-gray-900 group-hover:text-primary transition-colors duration-300 ease-in-out font-sans">
                  SIPM
                </span>
                <span className="hidden sm:inline-block text-[11px] font-semibold text-gray-500 tracking-wide uppercase">
                  Posyandu Sida Mukti
                </span>
              </div>
            </a>
          </div>

          {/* ── 2.1 & 2.2 Menu Navigasi Utama (Area Tengah - Desktop) ──── */}
          <nav
            ref={dropdownRef}
            className="hidden lg:flex items-center gap-1.5 rounded-full bg-white/70 p-1.5 border border-white/60 soft-shadow backdrop-blur-md"
            aria-label="Menu Navigasi Utama"
          >
            {/* 1. Beranda */}
            <a
              href="#beranda"
              onClick={(e) => handleAnchorClick(e, "beranda")}
              className={[
                "flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-full transition-all duration-300 ease-in-out",
                activeSection === "beranda"
                  ? "bg-primary text-white shadow-sm font-semibold"
                  : "text-gray-700 hover:text-primary hover:bg-primary/10",
              ].join(" ")}
            >
              <Home className="h-4 w-4" />
              <span>Beranda</span>
            </a>

            {/* 2. Tentang Kami (Dropdown) */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenDropdown(openDropdown === "tentang" ? null : "tentang")
                }
                onMouseEnter={() => setOpenDropdown("tentang")}
                aria-expanded={openDropdown === "tentang"}
                className={[
                  "flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-full transition-all duration-300 ease-in-out",
                  isTentangActive
                    ? "bg-primary text-white shadow-sm font-semibold"
                    : "text-gray-700 hover:text-primary hover:bg-primary/10",
                ].join(" ")}
              >
                <Info className="h-4 w-4" />
                <span>Tentang Kami</span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-300 ease-in-out ${openDropdown === "tentang" ? "rotate-180" : ""
                    }`}
                />
              </button>

              {/* Dropdown Panel: Layanan Kesehatan & Struktur Organisasi */}
              {openDropdown === "tentang" && (
                <div
                  onMouseLeave={() => setOpenDropdown(null)}
                  className="animate-slide-down absolute left-0 top-full mt-2 w-60 rounded-2xl bg-white/95 p-2 shadow-xl border border-white/80 backdrop-blur-xl soft-shadow z-50"
                >
                  {showLayananLink && (
                    <a
                      href="#layanan-kesehatan"
                      onClick={(e) => handleAnchorClick(e, "layanan-kesehatan")}
                      className={[
                        "flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-all duration-300 ease-in-out",
                        activeSection === "layanan-kesehatan"
                          ? "bg-primary/15 text-emerald-900 font-semibold"
                          : "text-gray-700 hover:bg-primary/10 hover:text-primary",
                      ].join(" ")}
                    >
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-50 text-primary">
                        <Activity className="h-4 w-4" />
                      </div>
                      <div className="flex flex-col">
                        <span className="font-semibold text-gray-900">
                          Layanan Kesehatan
                        </span>
                        <span className="text-xs text-gray-500">
                          Fokus layanan posyandu
                        </span>
                      </div>
                    </a>
                  )}

                  <a
                    href="#struktur-organisasi"
                    onClick={(e) => handleAnchorClick(e, "struktur-organisasi")}
                    className={[
                      "flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-all duration-300 ease-in-out",
                      showLayananLink ? "mt-1" : "",
                      activeSection === "struktur-organisasi"
                        ? "bg-primary/15 text-emerald-900 font-semibold"
                        : "text-gray-700 hover:bg-primary/10 hover:text-primary",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-50 text-primary">
                      <Users className="h-4 w-4" />
                    </div>
                    <div className="flex flex-col">
                      <span className="font-semibold text-gray-900">
                        Tim Kesehatan Desa
                      </span>
                      <span className="text-xs text-gray-500">
                        PKD, FKD & Kader Posyandu
                      </span>
                    </div>
                  </a>
                </div>
              )}
            </div>

            {/* 3. Jadwal Posyandu */}
            <a
              href="#jadwal-posyandu"
              onClick={(e) => handleAnchorClick(e, "jadwal-posyandu")}
              className={[
                "flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-full transition-all duration-300 ease-in-out",
                activeSection === "jadwal-posyandu"
                  ? "bg-primary text-white shadow-sm font-semibold"
                  : "text-gray-700 hover:text-primary hover:bg-primary/10",
              ].join(" ")}
            >
              <Calendar className="h-4 w-4" />
              <span>Jadwal Posyandu</span>
            </a>

            {/* 4. Hubungi Kami (Dropdown) */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenDropdown(openDropdown === "hubungi" ? null : "hubungi")
                }
                onMouseEnter={() => setOpenDropdown("hubungi")}
                aria-expanded={openDropdown === "hubungi"}
                className={[
                  "flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-full transition-all duration-300 ease-in-out",
                  isHubungiActive
                    ? "bg-primary text-white shadow-sm font-semibold"
                    : "text-gray-700 hover:text-primary hover:bg-primary/10",
                ].join(" ")}
              >
                <Phone className="h-4 w-4" />
                <span>Hubungi Kami</span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-300 ease-in-out ${openDropdown === "hubungi" ? "rotate-180" : ""
                    }`}
                />
              </button>

              {/* Dropdown Panel: Kontak & Lokasi */}
              {openDropdown === "hubungi" && (
                <div
                  onMouseLeave={() => setOpenDropdown(null)}
                  className="animate-slide-down absolute left-0 top-full mt-2 w-56 rounded-2xl bg-white/95 p-2 shadow-xl border border-white/80 backdrop-blur-xl soft-shadow z-50"
                >
                  <a
                    href="#kontak"
                    onClick={(e) => handleAnchorClick(e, "kontak")}
                    className={[
                      "flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-all duration-300 ease-in-out",
                      activeSection === "kontak"
                        ? "bg-primary/15 text-emerald-900 font-semibold"
                        : "text-gray-700 hover:bg-primary/10 hover:text-primary",
                    ].join(" ")}
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-50 text-primary">
                      <Phone className="h-4 w-4" />
                    </div>
                    <div className="flex flex-col">
                      <span className="font-semibold text-gray-900">Kontak</span>
                      <span className="text-xs text-gray-500">
                        WhatsApp & Email
                      </span>
                    </div>
                  </a>

                  <a
                    href="#lokasi"
                    onClick={(e) => handleAnchorClick(e, "lokasi")}
                    className={[
                      "flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-all duration-300 ease-in-out mt-1",
                      activeSection === "lokasi"
                        ? "bg-primary/15 text-emerald-900 font-semibold"
                        : "text-gray-700 hover:bg-primary/10 hover:text-primary",
                    ].join(" ")}
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-50 text-primary">
                      <MapPin className="h-4 w-4" />
                    </div>
                    <div className="flex flex-col">
                      <span className="font-semibold text-gray-900">Lokasi</span>
                      <span className="text-xs text-gray-500">
                        Alamat posyandu
                      </span>
                    </div>
                  </a>
                </div>
              )}
            </div>
          </nav>

          {/* ── 2.1 Tombol Login (Kanan Eksklusif) & Mobile Toggle ─────── */}
          <div className="flex items-center gap-3">
            {/* Tombol Login Eksklusif di Header */}
            <Link
              href="/login"
              id="header-login-btn"
              className={[
                "inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5",
                "text-sm font-bold text-white shadow-md",
                "transition-all duration-300 ease-in-out",
                "hover:bg-primary/90 hover:shadow-[0_0_20px_rgba(34,197,94,0.45)] hover:-translate-y-0.5",
                "active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              ].join(" ")}
              title="Masuk ke Sistem Informasi Posyandu"
            >
              <LogIn className="h-4 w-4" />
              <span>Login</span>
            </Link>

            {/* Toggle Menu Mobile / Tablet */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="flex lg:hidden items-center justify-center h-11 w-11 rounded-xl bg-white/70 p-2 text-gray-700 shadow-sm border border-white/60 hover:text-primary hover:bg-white transition-all duration-300 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label="Buka menu navigasi"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? (
                <X className="h-6 w-6 text-gray-900" />
              ) : (
                <Menu className="h-6 w-6 text-gray-900" />
              )}
            </button>
          </div>
        </LandingContainer>
      </header>

      {/* ── Transformasi Sidebar / Drawer Mobile & Tablet (§4.1) ─────── */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 top-20 z-50 bg-black/30 backdrop-blur-sm lg:hidden animate-fade-in flex justify-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="animate-slide-down ml-auto h-full w-full max-w-sm bg-white/95 p-6 pb-12 shadow-2xl backdrop-blur-2xl border-l border-white/60 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col gap-4">
              <div className="text-xs font-bold uppercase tracking-wider text-gray-400 px-3">
                Navigasi Menu
              </div>

              {/* 1. Beranda */}
              <a
                href="#beranda"
                onClick={(e) => handleAnchorClick(e, "beranda")}
                className={[
                  "flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-semibold transition-all duration-300 ease-in-out",
                  activeSection === "beranda"
                    ? "bg-primary text-white shadow-sm"
                    : "text-gray-700 hover:bg-primary/10 hover:text-primary",
                ].join(" ")}
              >
                <Home className="h-5 w-5" />
                <span>Beranda</span>
              </a>

              {/* 2. Tentang Kami Group */}
              <div className="rounded-2xl bg-gray-50/70 p-2 border border-gray-100">
                <button
                  type="button"
                  onClick={() => setMobileTentangOpen(!mobileTentangOpen)}
                  className={[
                    "flex w-full items-center justify-between px-3 py-2 text-sm font-semibold rounded-xl transition-all duration-300 ease-in-out",
                    isTentangActive
                      ? "text-primary"
                      : "text-gray-800 hover:text-primary",
                  ].join(" ")}
                >
                  <span className="flex items-center gap-3">
                    <Info className="h-5 w-5" />
                    <span>Tentang Kami</span>
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 transition-transform duration-300 ${mobileTentangOpen ? "rotate-180" : ""
                      }`}
                  />
                </button>

                {mobileTentangOpen && (
                  <div className="mt-1 flex flex-col gap-1 pl-4">
                    {showLayananLink && (
                      <a
                        href="#layanan-kesehatan"
                        onClick={(e) => handleAnchorClick(e, "layanan-kesehatan")}
                        className={[
                          "flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-all duration-300 ease-in-out",
                          activeSection === "layanan-kesehatan"
                            ? "bg-primary text-white shadow-sm"
                            : "text-gray-600 hover:bg-primary/10 hover:text-primary",
                        ].join(" ")}
                      >
                        <Activity className="h-4 w-4" />
                        <span>Layanan Kesehatan</span>
                      </a>
                    )}

                    <a
                      href="#struktur-organisasi"
                      onClick={(e) => handleAnchorClick(e, "struktur-organisasi")}
                      className={[
                        "flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-all duration-300 ease-in-out",
                        activeSection === "struktur-organisasi"
                          ? "bg-primary text-white shadow-sm"
                          : "text-gray-600 hover:bg-primary/10 hover:text-primary",
                      ].join(" ")}
                    >
                      <Users className="h-4 w-4" />
                      <span>Tim Kesehatan Desa</span>
                    </a>
                  </div>
                )}
              </div>

              {/* 3. Jadwal Posyandu */}
              <a
                href="#jadwal-posyandu"
                onClick={(e) => handleAnchorClick(e, "jadwal-posyandu")}
                className={[
                  "flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-semibold transition-all duration-300 ease-in-out",
                  activeSection === "jadwal-posyandu"
                    ? "bg-primary text-white shadow-sm"
                    : "text-gray-700 hover:bg-primary/10 hover:text-primary",
                ].join(" ")}
              >
                <Calendar className="h-5 w-5" />
                <span>Jadwal Posyandu</span>
              </a>

              {/* 4. Hubungi Kami Group */}
              <div className="rounded-2xl bg-gray-50/70 p-2 border border-gray-100">
                <button
                  type="button"
                  onClick={() => setMobileHubungiOpen(!mobileHubungiOpen)}
                  className={[
                    "flex w-full items-center justify-between px-3 py-2 text-sm font-semibold rounded-xl transition-all duration-300 ease-in-out",
                    isHubungiActive
                      ? "text-primary"
                      : "text-gray-800 hover:text-primary",
                  ].join(" ")}
                >
                  <span className="flex items-center gap-3">
                    <Phone className="h-5 w-5" />
                    <span>Hubungi Kami</span>
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 transition-transform duration-300 ${mobileHubungiOpen ? "rotate-180" : ""
                      }`}
                  />
                </button>

                {mobileHubungiOpen && (
                  <div className="mt-1 flex flex-col gap-1 pl-4">
                    <a
                      href="#kontak"
                      onClick={(e) => handleAnchorClick(e, "kontak")}
                      className={[
                        "flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-all duration-300 ease-in-out",
                        activeSection === "kontak"
                          ? "bg-primary text-white shadow-sm"
                          : "text-gray-600 hover:bg-primary/10 hover:text-primary",
                      ].join(" ")}
                    >
                      <Phone className="h-4 w-4" />
                      <span>Kontak</span>
                    </a>

                    <a
                      href="#lokasi"
                      onClick={(e) => handleAnchorClick(e, "lokasi")}
                      className={[
                        "flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-all duration-300 ease-in-out",
                        activeSection === "lokasi"
                          ? "bg-primary text-white shadow-sm"
                          : "text-gray-600 hover:bg-primary/10 hover:text-primary",
                      ].join(" ")}
                    >
                      <MapPin className="h-4 w-4" />
                      <span>Lokasi</span>
                    </a>
                  </div>
                )}
              </div>

              {/* Login Button in Mobile Menu */}
              <div className="pt-4 border-t border-gray-100">
                <Link
                  href="/login"
                  id="mobile-nav-login-btn"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3.5 text-sm font-bold text-white shadow-md hover:bg-primary/90 transition-all duration-300 ease-in-out"
                >
                  <LogIn className="h-4 w-4" />
                  <span>Masuk ke Sistem (Login)</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
