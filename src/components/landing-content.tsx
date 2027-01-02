"use client";

import React from "react";
import { Calendar } from "lucide-react";
import { useScrollReveal, useScrollScrub } from "@/hooks/use-scroll-reveal";
import { PhotoFlipCarousel } from "@/components/landing/photo-flip-carousel";
import { BerandaStatCards } from "@/components/landing/beranda-stat-cards";
import { LandingHeader } from "@/components/landing/landing-header";
import { LandingContainer } from "@/components/landing/landing-container";
import { ServiceCards } from "@/components/landing/service-cards";
import { OrganogramChart } from "@/components/landing/organogram-chart";
import { JadwalSection } from "@/components/landing/jadwal-section";
import { HubungiKamiSection } from "@/components/landing/hubungi-kami-section";
import { LandingFooter } from "@/components/landing/landing-footer";
import { LandingStickyActionBar } from "@/components/landing/landing-sticky-action-bar";
import { fetchClient, isAbortError, safeAbortController } from "@/lib/fetch-client";
import type { layanan_kesehatan, dokumentasi_beranda } from "@prisma/client";
import type { BerandaStats } from "@/lib/validations/schema";
import type { KaderOrganogramItem } from "@/server/kader";
import type { ActiveJadwalItem, BidanKontakData } from "@/server/landing";
import type { KelompokOrganisasiGroup } from "@/server/struktur-organisasi";

interface LandingContentProps {
  layananKesehatan: layanan_kesehatan[];
  dokumentasiBeranda: dokumentasi_beranda[];
  initialStats: BerandaStats;
  kaderList: KaderOrganogramItem[];
  pkdGroups?: KelompokOrganisasiGroup[];
  fkdGroups?: KelompokOrganisasiGroup[];
  activeJadwalList: ActiveJadwalItem[];
  bidanKontak: BidanKontakData;
}

export function LandingContent({
  layananKesehatan,
  dokumentasiBeranda,
  initialStats,
  kaderList,
  pkdGroups = [],
  fkdGroups = [],
  activeJadwalList,
  bidanKontak,
}: LandingContentProps) {
  // §19.1.3 Scroll Reveal + §19.1.7 Re-trigger
  useScrollReveal(".scroll-reveal", true);
  // §19.1.5 Scroll Scrubbing
  useScrollScrub(".scrub-reveal", 0.25);

  const [servicesList, setServicesList] = React.useState<layanan_kesehatan[]>(layananKesehatan);
  const [dokumentasiList, setDokumentasiList] = React.useState<dokumentasi_beranda[]>(dokumentasiBeranda);
  const [prefersReducedMotion, setPrefersReducedMotion] = React.useState(false);

  React.useEffect(() => {
    setServicesList(layananKesehatan);
  }, [layananKesehatan]);

  React.useEffect(() => {
    setDokumentasiList(dokumentasiBeranda);
  }, [dokumentasiBeranda]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(motionQuery.matches);
    const handleMotionChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };
    if (typeof motionQuery.addEventListener === "function") {
      motionQuery.addEventListener("change", handleMotionChange);
    }
    return () => {
      if (typeof motionQuery.removeEventListener === "function") {
        motionQuery.removeEventListener("change", handleMotionChange);
      }
    };
  }, []);

  // §3.8 Sinkronisasi Carousel Hero Dinamis (durasi siklus 5 detik, aman terhadap 0 atau 1 foto)
  // §3.9 Pause Mechanism (pause-on-hover pada Desktop & pause-on-touch pada Mobile/Tablet)
  const [carouselIndex, setCarouselIndex] = React.useState(0);
  const [isCarouselPaused, setIsCarouselPaused] = React.useState(false);
  const heroPhotoCount = dokumentasiList.length;

  React.useEffect(() => {
    setCarouselIndex((prev) => (heroPhotoCount > 0 ? prev % heroPhotoCount : 0));
  }, [heroPhotoCount]);

  React.useEffect(() => {
    if (isCarouselPaused || prefersReducedMotion || heroPhotoCount <= 1) return;
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      setCarouselIndex((prev) => (heroPhotoCount > 0 ? (prev + 1) % heroPhotoCount : 0));
    }, 5000);
    return () => clearInterval(interval);
  }, [isCarouselPaused, prefersReducedMotion, heroPhotoCount]);

  const handlePause = React.useCallback(() => setIsCarouselPaused(true), []);
  const handleResume = React.useCallback(() => setIsCarouselPaused(false), []);

  // Real-time synchronization Layanan Kesehatan (tambah, edit, hapus) lintas tab & polling aktif
  React.useEffect(() => {
    let pollInterval: NodeJS.Timeout | null = null;
    let isFetching = false;
    let fetchReqId = 0;
    let lastFetchTime = 0;
    let isMounted = true;
    let controller: AbortController | null = null;

    const fetchFreshLayanan = async (force = false) => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      const now = Date.now();
      if (!force && (now - lastFetchTime < 2000 || isFetching)) return;
      isFetching = true;
      const currentReqId = ++fetchReqId;
      lastFetchTime = now;
      safeAbortController(controller);
      const localController = new AbortController();
      controller = localController;

      try {
        const res = await fetchClient("/api/v1/landing/layanan", {
          cache: "no-store",
          retries: 0,
          timeoutMs: 8_000,
          signal: localController.signal,
          errorContext: "LandingContent.fetchFreshLayanan",
        });
        if (!res.ok) return;
        const json = await res.json();
        if (isMounted && !localController.signal.aborted && json?.success && Array.isArray(json.data)) {
          setServicesList(json.data);
        }
      } catch (err) {
        if (!isAbortError(err)) {
          console.warn("Gagal sinkronisasi layanan kesehatan:", err);
        }
      } finally {
        if (fetchReqId === currentReqId && !localController.signal.aborted) {
          isFetching = false;
        } else if (controller === localController) {
          isFetching = false;
        }
      }
    };

    const startPolling = () => {
      if (!pollInterval && typeof document !== "undefined" && document.visibilityState === "visible") {
        pollInterval = setInterval(() => {
          void fetchFreshLayanan(true);
        }, 30000);
      }
    };

    const stopPolling = () => {
      if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchFreshLayanan();
        startPolling();
      } else {
        stopPolling();
      }
    };

    const handleFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchFreshLayanan();
      }
    };

    const handleOnline = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchFreshLayanan();
      }
    };

    const handleLayananUpdate = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchFreshLayanan(true);
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (
        e.key === "sida_mukti_layanan_sync_ts" &&
        typeof document !== "undefined" &&
        document.visibilityState === "visible"
      ) {
        void fetchFreshLayanan(true);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleOnline);
    window.addEventListener("sida_mukti_layanan_updated", handleLayananUpdate);
    window.addEventListener("storage", handleStorage);

    if (typeof document !== "undefined" && document.visibilityState === "visible") {
      startPolling();
    }

    return () => {
      isMounted = false;
      stopPolling();
      safeAbortController(controller);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("sida_mukti_layanan_updated", handleLayananUpdate);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  // Real-time synchronization Jadwal Posyandu (_Global/01.md §1.2, _Spesifik/Bidan_Layanan.md §3.6, §5.2)
  const [jadwalList, setJadwalList] = React.useState<ActiveJadwalItem[]>(activeJadwalList);

  React.useEffect(() => {
    setJadwalList(activeJadwalList);
  }, [activeJadwalList]);

  React.useEffect(() => {
    let pollInterval: NodeJS.Timeout | null = null;
    let isMounted = true;
    let controller: AbortController | null = null;

    const fetchFreshJadwal = async () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      safeAbortController(controller);
      controller = new AbortController();

      try {
        const res = await fetchClient("/api/v1/landing/jadwal", {
          cache: "no-store",
          retries: 0,
          timeoutMs: 8_000,
          signal: controller.signal,
          errorContext: "LandingContent.fetchFreshJadwal",
        });
        if (!res.ok) return;
        const json = await res.json();
        if (isMounted && !controller.signal.aborted && json?.success && Array.isArray(json.data)) {
          setJadwalList(json.data);
        }
      } catch (err) {
        if (!isAbortError(err)) {
          console.warn("Gagal sinkronisasi jadwal posyandu:", err);
        }
      }
    };

    const startPolling = () => {
      if (!pollInterval && typeof document !== "undefined" && document.visibilityState === "visible") {
        pollInterval = setInterval(fetchFreshJadwal, 30000);
      }
    };

    const stopPolling = () => {
      if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void fetchFreshJadwal();
        startPolling();
      } else {
        stopPolling();
      }
    };

    const handleOnline = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchFreshJadwal();
      }
    };

    const handleJadwalUpdate = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchFreshJadwal();
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === "sida_mukti_jadwal_sync_ts" && typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchFreshJadwal();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);
    window.addEventListener("sida_mukti_jadwal_updated", handleJadwalUpdate);
    window.addEventListener("storage", handleStorage);

    // Initial start if currently visible
    if (typeof document !== "undefined" && document.visibilityState === "visible") {
      startPolling();
    }

    return () => {
      isMounted = false;
      stopPolling();
      safeAbortController(controller);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("sida_mukti_jadwal_updated", handleJadwalUpdate);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  // Real-time synchronization Dokumentasi Hero Beranda (tambah, edit, hapus)
  React.useEffect(() => {
    let pollInterval: NodeJS.Timeout | null = null;
    let isMounted = true;
    let controller: AbortController | null = null;

    const fetchFreshDokumentasi = async () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      safeAbortController(controller);
      controller = new AbortController();

      try {
        const res = await fetchClient("/api/v1/landing/dokumentasi", {
          cache: "no-store",
          retries: 0,
          timeoutMs: 8_000,
          signal: controller.signal,
          errorContext: "LandingContent.fetchFreshDokumentasi",
        });
        if (!res.ok) return;
        const json = await res.json();
        if (isMounted && !controller.signal.aborted && json?.success && Array.isArray(json.data)) {
          setDokumentasiList(json.data);
        }
      } catch (err) {
        if (!isAbortError(err)) {
          console.warn("Gagal sinkronisasi dokumentasi beranda:", err);
        }
      }
    };

    const startPolling = () => {
      if (!pollInterval && typeof document !== "undefined" && document.visibilityState === "visible") {
        pollInterval = setInterval(fetchFreshDokumentasi, 30000);
      }
    };

    const stopPolling = () => {
      if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void fetchFreshDokumentasi();
        startPolling();
      } else {
        stopPolling();
      }
    };

    const handleOnline = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchFreshDokumentasi();
      }
    };

    const handleDokumentasiUpdate = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchFreshDokumentasi();
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === "sida_mukti_dokumentasi_sync_ts" && typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchFreshDokumentasi();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);
    window.addEventListener("sida_mukti_dokumentasi_updated", handleDokumentasiUpdate);
    window.addEventListener("storage", handleStorage);

    // Initial start if currently visible
    if (typeof document !== "undefined" && document.visibilityState === "visible") {
      startPolling();
    }

    return () => {
      isMounted = false;
      stopPolling();
      safeAbortController(controller);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("sida_mukti_dokumentasi_updated", handleDokumentasiUpdate);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  // Real-time synchronization Kontak & Profil Bidan (_Global/01.md §1.2, _Spesifik/Publik_Landing_Page.md §6.1)
  const [bidanKontakData, setBidanKontakData] = React.useState<BidanKontakData>(bidanKontak);

  React.useEffect(() => {
    setBidanKontakData(bidanKontak);
  }, [bidanKontak]);

  React.useEffect(() => {
    let pollInterval: NodeJS.Timeout | null = null;
    let isMounted = true;
    let controller: AbortController | null = null;

    const fetchFreshBidanKontak = async () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      safeAbortController(controller);
      controller = new AbortController();

      try {
        const res = await fetchClient("/api/v1/landing/kontak", {
          cache: "no-store",
          retries: 0,
          timeoutMs: 8_000,
          signal: controller.signal,
          errorContext: "LandingContent.fetchFreshBidanKontak",
        });
        if (!res.ok) return;
        const json = await res.json();
        if (isMounted && !controller.signal.aborted && json?.success && json.data) {
          setBidanKontakData(json.data);
        }
      } catch (err) {
        if (!isAbortError(err)) {
          console.warn("Gagal sinkronisasi kontak bidan:", err);
        }
      }
    };

    const startPolling = () => {
      if (!pollInterval && typeof document !== "undefined" && document.visibilityState === "visible") {
        pollInterval = setInterval(fetchFreshBidanKontak, 30000);
      }
    };

    const stopPolling = () => {
      if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void fetchFreshBidanKontak();
        startPolling();
      } else {
        stopPolling();
      }
    };

    const handleOnline = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchFreshBidanKontak();
      }
    };

    const handleBidanUpdate = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchFreshBidanKontak();
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === "sida_mukti_bidan_sync_ts" && typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchFreshBidanKontak();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);
    window.addEventListener("sida_mukti_bidan_updated", handleBidanUpdate);
    window.addEventListener("storage", handleStorage);

    // Initial start if currently visible
    if (typeof document !== "undefined" && document.visibilityState === "visible") {
      startPolling();
    }

    return () => {
      isMounted = false;
      stopPolling();
      safeAbortController(controller);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("sida_mukti_bidan_updated", handleBidanUpdate);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  // Penghitung indeks foto dokumentasi hero secara dinamis (aman untuk 0 item)
  const photoIndex = heroPhotoCount > 0 ? carouselIndex % heroPhotoCount : 0;

  // §3.10 CTA Beranda: Menggulirkan layar secara INSTAN ke section Jadwal Posyandu
  const handleInstantScrollToJadwal = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const targetElement = document.getElementById("jadwal-posyandu");
    if (targetElement) {
      targetElement.scrollIntoView({ behavior: "instant" as ScrollBehavior });
    } else {
      window.location.hash = "#jadwal-posyandu";
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-green-50/60 via-white to-emerald-50/50 text-foreground">

      {/* ── SECTION 1: HEADER — §1.1, §1.2, §2.1, §2.2 ───────────── */}
      <LandingHeader showLayananLink={servicesList.length > 0} />

      <main className="w-full flex-1">

        {/* ── SECTION 2: BERANDA — §1.1, §1.2, §3 ─────────────────── */}
        <section id="beranda" className="relative overflow-hidden pt-8 md:pt-12 pb-0">
          {/* Background glow blobs */}
          <div
            className="pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full bg-green-300/25 blur-3xl micro-float"
            style={{ animationDelay: "0s" }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-16 -right-16 h-80 w-80 rounded-full bg-emerald-200/30 blur-3xl micro-float"
            style={{ animationDelay: "2s" }}
            aria-hidden="true"
          />

          {/* Centered Container §1.2 — Split-Screen Hero §3.1, §3.4 */}
          <LandingContainer className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-10 items-center">
            {/* Sisi Kiri Hero — §3.2 */}
            <div className="flex flex-col gap-4 sm:gap-5">
              <span className="animate-slide-up stagger-1 inline-block w-fit rounded-full bg-green-100 px-3.5 sm:px-4 py-1 text-[10.5px] sm:text-xs font-semibold uppercase tracking-widest text-primary">
                Sistem Informasi Posyandu
              </span>

              {/* Teks Sambutan §3.2 */}
              <h1 className="animate-slide-up stagger-2 text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-black tracking-tight leading-tight text-gray-900 [-webkit-text-stroke:_0.4px_currentColor] sm:[-webkit-text-stroke:_0px_transparent]">
                Selamat Datang di{" "}
                <span className="text-primary font-black [-webkit-text-stroke:_0.4px_currentColor] sm:[-webkit-text-stroke:_0px_transparent]">
                  Posyandu Sida Mukti
                </span>
              </h1>

              {/* Deskripsi Sambutan §3.2 */}
              <p className="animate-slide-up stagger-3 text-xs sm:text-base md:text-lg text-gray-600 leading-relaxed max-w-xl">
                Pusat informasi dan layanan kesehatan terpadu yang dikelola oleh
                Poliklinik Kesehatan Desa (PKD) yang cepat, responsif, dan mudah
                diakses oleh warga Desa Majasari.
              </p>

              {/* CTA Beranda — §3.10 & §2.1 (Tombol Login secara eksklusif di Header, BUKAN di Beranda) */}
              <div className="animate-slide-up stagger-4 flex flex-col sm:flex-row gap-3 pt-1">
                <a
                  href="#jadwal-posyandu"
                  id="hero-jadwal-btn"
                  onClick={handleInstantScrollToJadwal}
                  className={[
                    "inline-flex items-center justify-center gap-2 rounded-full",
                    "bg-primary px-6 sm:px-7 py-3 sm:py-3.5 text-xs sm:text-sm font-bold text-white shadow-md",
                    "transition-all duration-300 ease-in-out",
                    "hover:bg-primary/90 hover:shadow-[0_0_20px_rgba(34,197,94,0.45)] hover:-translate-y-1",
                    "active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  ].join(" ")}
                >
                  <Calendar className="h-4 w-4" />
                  <span>Lihat Jadwal Posyandu</span>
                </a>
              </div>
            </div>

            {/* Sisi Kanan Hero — Carousel Foto Dokumentasi §3.3 & §3.5 */}
            <div className="animate-slide-right stagger-3 relative photo-landing">
              <PhotoFlipCarousel
                items={dokumentasiList}
                currentIndex={photoIndex}
                onPause={handlePause}
                onResume={handleResume}
              />
            </div>
          </LandingContainer>

          {/* Kartu Informasi Tepat di Bawah Hero — §3.6 & §3.12 */}
          <div className="mt-8 sm:mt-10 border-t border-gray-100/80 bg-white/40 py-6 sm:py-8 backdrop-blur-sm">
            <LandingContainer>
              <BerandaStatCards initialStats={initialStats} />
            </LandingContainer>
          </div>

        </section>

        {/* ── SECTION 3: TENTANG KAMI — §1.1, §1.2, §4 ────────────── */}
        <section id="tentang-kami" className="py-10 md:py-14 bg-white/50 border-t border-gray-100/70 scroll-mt-20">
          <LandingContainer>
            {/* 4.1. Layanan Kesehatan Anchor (Opsi A: sembunyikan penuh bila 0 layanan) */}
            {servicesList.length > 0 && (
              <div id="layanan-kesehatan" className="scroll-mt-24 mb-10 md:mb-12">
                <ServiceCards items={servicesList} />
              </div>
            )}

            {/* 4.2. Tim Kesehatan Desa / Struktur Organisasi Anchor */}
            <div
              id="tim-kesehatan-desa"
              className={
                servicesList.length > 0
                  ? "scroll-mt-24 pt-8 md:pt-10 border-t border-gray-100/80"
                  : "scroll-mt-24"
              }
            >
              <div id="struktur-organisasi" />
              <OrganogramChart
                kaderList={kaderList}
                pkdGroups={pkdGroups}
                fkdGroups={fkdGroups}
              />
            </div>
          </LandingContainer>
        </section>

        {/* ── SECTION 4: JADWAL POSYANDU — §1.1, §1.2, §5 ─────────── */}
        <JadwalSection jadwalList={jadwalList} />

        {/* ── SECTION 5: HUBUNGI KAMI — §1.1, §1.2, §6 ────────────── */}
        <HubungiKamiSection bidanKontak={bidanKontakData} />
      </main>

      {/* ── SECTION 6: FOOTER — §1.1, §1.2, §7 ────────────────────── */}
      <LandingFooter />

      {/* ── SECTION 7: STICKY ACTION BAR (HP) — §1.1, §1.2, §8 ───── */}
      <LandingStickyActionBar
        hasActiveJadwal={jadwalList.length > 0}
        bidanKontak={bidanKontakData}
      />
    </div>
  );
}
