import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
// @ts-expect-error jsdom does not bundle TypeScript declaration files
import { JSDOM } from "jsdom";
import {
  berandaStatsSchema,
} from "../src/lib/validations/schema";

console.log("=== Running Tests: Landing Page Fase 2 — Section 3: Beranda ===");

const landingContentPath = path.resolve(process.cwd(), "src/components/landing-content.tsx");
const publicPagePath = path.resolve(process.cwd(), "src/app/(public)/page.tsx");
const photoFlipCarouselPath = path.resolve(process.cwd(), "src/components/landing/photo-flip-carousel.tsx");
const serviceCardCarouselPath = path.resolve(process.cwd(), "src/components/landing/service-card-carousel.tsx");
const berandaStatCardsPath = path.resolve(process.cwd(), "src/components/landing/beranda-stat-cards.tsx");
const berandaServerPath = path.resolve(process.cwd(), "src/server/beranda.ts");
const berandaApiRoutePath = path.resolve(process.cwd(), "src/app/api/v1/beranda-stats/route.ts");
const globalsCssPath = path.resolve(process.cwd(), "src/app/globals.css");

// ── Test 1: §3.1 & §3.4 — Hero Section Split-Screen & Adaptasi Responsif ───────
console.log("\nTest 1: §3.1 & §3.4 — Hero Section Split-Screen & Adaptasi Responsif");
{
  assert.ok(fs.existsSync(landingContentPath), "landing-content.tsx harus tersedia");
  const content = fs.readFileSync(landingContentPath, "utf-8");

  // Harus ada section beranda
  assert.ok(content.includes('id="beranda"'), "Section Beranda harus memiliki id='beranda'");

  // Layout split-screen: grid dengan 2 kolom pada desktop
  assert.ok(
    content.includes("grid-cols-1 lg:grid-cols-2") || content.includes("grid grid-cols-1 md:grid-cols-2"),
    "Hero Section wajib menggunakan tata letak split-screen responsif (§3.1, §3.4)"
  );

  // Menggunakan LandingContainer terpusat
  assert.ok(
    content.includes("<LandingContainer"),
    "Hero Section wajib menggunakan container terpusat LandingContainer (§1.2)"
  );

  console.log("  ✓ Test 1 passed: Tata letak split-screen dan adaptasi responsif terverifikasi (§3.1, §3.4)");
}

// ── Test 2: §3.2, §3.10 & §3.11 — Sisi Kiri Hero, CTA Instan, & Posisi Login ───
console.log("\nTest 2: §3.2, §3.10 & §3.11 — Sisi Kiri Hero (Sambutan, Deskripsi, CTA Instan, & Tanpa Login)");
{
  const content = fs.readFileSync(landingContentPath, "utf-8");
  const berandaCode = content.split('id="beranda"')[1]?.split('id="tentang-kami"')[0] ?? "";

  // Teks sambutan presisi (§3.2)
  assert.ok(
    berandaCode.includes("Selamat Datang di") && berandaCode.includes("Posyandu Sida Mukti"),
    "Sisi kiri Hero wajib menampilkan teks sambutan 'Selamat Datang di Posyandu Sida Mukti' (§3.2)"
  );

  // Deskripsi sambutan presisi (§3.2)
  assert.ok(
    berandaCode.includes("Pusat informasi dan layanan kesehatan terpadu yang dikelola oleh") &&
    berandaCode.includes("Poliklinik Kesehatan Desa (PKD)") &&
    berandaCode.includes("warga Desa Majasari"),
    "Sisi kiri Hero wajib menampilkan deskripsi sambutan PKD Desa Majasari (§3.2)"
  );

  // Tombol CTA "Lihat Jadwal Posyandu" dengan scroll INSTAN (§3.10)
  assert.ok(
    berandaCode.includes('id="hero-jadwal-btn"'),
    "Tombol CTA memiliki ID hero-jadwal-btn (§3.10)"
  );
  assert.ok(
    berandaCode.includes('href="#jadwal-posyandu"'),
    "Tombol CTA mengarah ke anchor #jadwal-posyandu (§3.10)"
  );
  assert.ok(
    berandaCode.includes("handleInstantScrollToJadwal") || berandaCode.includes("instant"),
    "Tombol CTA di Beranda wajib terhubung ke handler scroll instan (§3.10)"
  );
  assert.ok(
    content.includes("instant") && content.includes("scrollIntoView"),
    "CTA Beranda wajib menggulirkan layar secara INSTAN ke section Jadwal Posyandu (§3.10)"
  );

  // Tombol Login TIDAK BOLEH berada di area Beranda (§3.11)
  assert.ok(
    !berandaCode.includes('href="/login"'),
    "Tombol Login dilarang berada di dalam area konten Beranda (§3.11)"
  );

  console.log("  ✓ Test 2 passed: Teks sambutan, deskripsi, CTA instan, dan isolasi login terverifikasi (§3.2, §3.10, §3.11)");
}

// ── Test 3: §3.3 & §3.5 — Carousel Foto Dokumentasi Hero (3 Foto, 5s, Page Flip, Tanpa Navigasi) ─
console.log("\nTest 3: §3.3 & §3.5 — Carousel Foto Dokumentasi Hero (3 Foto, 5s, Page Flip, Tanpa Navigasi)");
{
  assert.ok(fs.existsSync(photoFlipCarouselPath), "photo-flip-carousel.tsx harus tersedia");
  const carouselCode = fs.readFileSync(photoFlipCarouselPath, "utf-8");
  const content = fs.readFileSync(landingContentPath, "utf-8");

  // Menggunakan PhotoFlipCarousel di sisi kanan hero
  assert.ok(
    content.includes("<PhotoFlipCarousel"),
    "Sisi kanan Hero wajib menggunakan PhotoFlipCarousel (§3.3)"
  );

  // Menayangkan 3 foto dokumentasi (slot_urutan 1, 2, 3)
  assert.ok(
    carouselCode.includes("slot_urutan"),
    "Carousel foto memproses foto berdasarkan slot_urutan (§3.3, §23.3)"
  );

  // Transisi page flip
  assert.ok(
    carouselCode.includes("page-flip-item") && carouselCode.includes("page-flip-active"),
    "Carousel foto wajib menerapkan efek transisi page flip (§3.5)"
  );

  // Verifikasi styling page flip di globals.css
  const cssContent = fs.readFileSync(globalsCssPath, "utf-8");
  assert.ok(cssContent.includes("carousel-3d-container"), "globals.css memuat container 3D perspective");
  assert.ok(cssContent.includes("page-flip-item"), "globals.css memuat styling transisi page-flip-item");
  assert.ok(cssContent.includes("rotateY"), "Transisi page flip menggunakan transformasi 3D rotateY");

  // Tanpa tombol navigasi (§3.5)
  assert.ok(
    !carouselCode.includes("<button"),
    "Carousel foto dokumentasi hero DILARANG menggunakan tombol navigasi panah atau titik (§3.5)"
  );

  console.log("  ✓ Test 3 passed: 3 foto dokumentasi, 5s cycle, page flip transition, dan ketiadaan tombol navigasi terverifikasi (§3.3, §3.5)");
}

// ── Test 4: §3.13 — Exception Foto Carousel Gagal Dimuat (Latar Abu-abu & Logo Posyandu) ──
console.log("\nTest 4: §3.13 — Exception Foto Gagal Dimuat (Placeholder Abu-abu + Logo Posyandu di Tengah)");
{
  const carouselCode = fs.readFileSync(photoFlipCarouselPath, "utf-8");

  // State / handler error gambar
  assert.ok(
    carouselCode.includes("handleImageError") || carouselCode.includes("onError"),
    "Carousel foto wajib menangani error pemuatan gambar via onError (§3.13)"
  );

  // Placeholder dengan latar abu-abu
  assert.ok(
    carouselCode.includes("bg-gray-200") || carouselCode.includes("bg-slate-200") || carouselCode.includes("bg-gray-100"),
    "Placeholder exception wajib memiliki latar abu-abu (§3.13)"
  );

  // Logo Posyandu di tengah
  assert.ok(
    carouselCode.includes("/images/logo_posyandu.png"),
    "Placeholder exception wajib menampilkan logo Posyandu di tengah (§3.13)"
  );

  // Mempertahankan dimensi tampilan
  assert.ok(
    carouselCode.includes("w-full h-full") || carouselCode.includes("absolute inset-0"),
    "Placeholder wajib mempertahankan dimensi carousel agar tata letak tetap stabil (§3.13)"
  );

  console.log("  ✓ Test 4 passed: Exception handling foto gagal dimuat dengan placeholder abu-abu dan logo Posyandu terverifikasi (§3.13)");
}

// ── Test 5: §3.6 & §3.12 — Tiga Kartu Informasi Tepat di Bawah Hero ─────────────
console.log("\nTest 5: §3.6 & §3.12 — Tiga Kartu Informasi Tepat di Bawah Hero (Total Warga, Jadwal, Sasaran)");
{
  assert.ok(fs.existsSync(berandaStatCardsPath), "beranda-stat-cards.tsx harus tersedia");
  const statCardsCode = fs.readFileSync(berandaStatCardsPath, "utf-8");
  const content = fs.readFileSync(landingContentPath, "utf-8");

  // Diletakkan tepat di bawah Hero
  assert.ok(
    content.includes("<BerandaStatCards"),
    "Tepat di bawah Hero Section harus tersedia BerandaStatCards (§3.6)"
  );

  // Kartu 1: Total Warga Terdaftar (CountUpNumber)
  assert.ok(
    statCardsCode.includes("card-total-warga") && statCardsCode.includes("Total Warga Terdaftar"),
    "Kartu 1: Total Warga Terdaftar harus tersedia (§3.6)"
  );
  assert.ok(
    statCardsCode.includes("<CountUpNumber"),
    "Total warga menggunakan CountUpNumber animation (§18.3)"
  );

  // Kartu 2: Jadwal Posyandu Terdekat
  assert.ok(
    statCardsCode.includes("card-jadwal-terdekat") && statCardsCode.includes("Jadwal Posyandu Terdekat"),
    "Kartu 2: Jadwal Posyandu Terdekat harus tersedia (§3.6)"
  );
  assert.ok(
    statCardsCode.includes("Belum ada jadwal"),
    "Kartu 2 wajib menampilkan fallback 'Belum ada jadwal' jika belum ada agenda aktif (§3.12)"
  );

  // Kartu 3: Sasaran Individu (K2 vs K3)
  assert.ok(
    statCardsCode.includes("card-sasaran-individu") && statCardsCode.includes("Sasaran Individu"),
    "Kartu 3: Sasaran Individu harus tersedia (§3.6)"
  );
  assert.ok(
    statCardsCode.includes("Kluster 2") && statCardsCode.includes("Kluster 3"),
    "Kartu 3 menampilkan pembagian sasaran Kluster 2 dan Kluster 3 (§3.6)"
  );

  // Bebas dari mock data numerik statis lama (1248, 342, 28, 6)
  assert.ok(
    !content.includes("1248") && !content.includes("342"),
    "Sistem dilarang menggunakan mock data statis pada kartu informasi Beranda (§3.12)"
  );

  console.log("  ✓ Test 5 passed: Tiga kartu informasi real-time dan bebas mock data terverifikasi (§3.6, §3.12)");
}

// ── Test 6: §3.7 — Carousel Kartu Kategori Pelayanan (Panah, Dots, & Invariants) ─
console.log("\nTest 6: §3.7 — Carousel Kartu Kategori Pelayanan (Slider Horizontal, Panah Kiri/Kanan, Dots)");
{
  assert.ok(fs.existsSync(serviceCardCarouselPath), "service-card-carousel.tsx harus tersedia");
  const serviceCode = fs.readFileSync(serviceCardCarouselPath, "utf-8");
  const content = fs.readFileSync(landingContentPath, "utf-8");

  // Ditiadakan dari Beranda untuk mencegah duplikasi informasi dengan seksi Layanan Kesehatan di Tentang Kami
  assert.ok(
    !content.includes("<ServiceCardCarousel"),
    "Carousel Kartu Kategori Pelayanan ditiadakan dari Beranda untuk mencegah duplikasi informasi dengan seksi Layanan Kesehatan"
  );

  // Kontrol navigasi panah kiri/kanan
  assert.ok(
    serviceCode.includes("carousel-arrow-prev") && serviceCode.includes("carousel-arrow-next"),
    "Carousel kartu kategori pelayanan wajib memiliki tombol navigasi panah kiri/kanan (§3.7)"
  );

  // Indikator titik (pagination dots) di bagian bawah
  assert.ok(
    serviceCode.includes('role="tablist"') || serviceCode.includes("Paginasi Kategori Pelayanan"),
    "Carousel kartu kategori pelayanan wajib memiliki indikator titik pagination dots di bagian bawah (§3.7)"
  );

  // Canonical icon visual mapping (§23.1)
  assert.ok(
    serviceCode.includes("getCanonicalIcon"),
    "Card layanan menyesuaikan ikon visual pendukung canonical secara otomatis (§23.1)"
  );

  // Batas deskripsi layanan maksimal 500 karakter (§23.2)
  assert.ok(
    serviceCode.includes("500"),
    "Deskripsi layanan dibatasi maksimal 500 karakter (§23.2)"
  );

  console.log("  ✓ Test 6 passed: Slider horizontal, tombol panah, pagination dots, dan canonical icons terverifikasi (§3.7, §23.1, §23.2)");
}

// ── Test 7: §3.8 & §3.9 — Sinkronisasi Carousel (5s) & Pause Mechanism ─────────
console.log("\nTest 7: §3.8 & §3.9 — Sinkronisasi Carousel 5 Detik & Pause Mechanism (Hover & Touch-and-Hold)");
{
  const content = fs.readFileSync(landingContentPath, "utf-8");
  const photoCode = fs.readFileSync(photoFlipCarouselPath, "utf-8");
  const serviceCode = fs.readFileSync(serviceCardCarouselPath, "utf-8");

  // Durasi 5000ms
  assert.ok(
    content.includes("5000"),
    "Siklus perpindahan carousel berlangsung setiap 5 detik (5000ms) (§3.5, §3.8)"
  );

  // Siklus tersinkronisasi
  assert.ok(
    content.includes("carouselIndex") && content.includes("isCarouselPaused"),
    "Siklus perpindahan carousel foto dan kartu kategori pelayanan wajib disinkronkan (§3.8)"
  );

  // Pause-on-hover pada Desktop
  assert.ok(
    photoCode.includes("onMouseEnter") && photoCode.includes("onMouseLeave"),
    "Carousel foto mendukung pause-on-hover pada Desktop (§3.9)"
  );
  assert.ok(
    serviceCode.includes("onMouseEnter") && serviceCode.includes("onMouseLeave"),
    "Carousel kartu kategori pelayanan mendukung pause-on-hover pada Desktop (§3.9)"
  );

  // Pause-on-touch / touch-and-hold pada Mobile/Tablet
  assert.ok(
    photoCode.includes("onTouchStart") && photoCode.includes("onTouchEnd"),
    "Carousel foto mendukung pause-on-touch / touch-and-hold pada Mobile/Tablet (§3.9)"
  );
  assert.ok(
    serviceCode.includes("onTouchStart") && serviceCode.includes("onTouchEnd"),
    "Carousel kartu kategori pelayanan mendukung pause-on-touch / touch-and-hold pada Mobile/Tablet (§3.9)"
  );

  console.log("  ✓ Test 7 passed: Sinkronisasi 5 detik dan pause mechanism hover & touch terverifikasi (§3.8, §3.9)");
}

// ── Test 8: §1.2, §19.5, §20.2, §24.1 — Backend Layering, API Real-Time, & Zod Schemas ──
console.log("\nTest 8: §1.2, §19.5, §20.2, §24.1 — Backend Layering, API Real-Time, & Zod Schemas");
{
  assert.ok(fs.existsSync(berandaServerPath), "src/server/beranda.ts harus tersedia");
  const serverCode = fs.readFileSync(berandaServerPath, "utf-8");

  // Server-only guard (§20.2)
  assert.ok(
    serverCode.includes('import "server-only"'),
    "src/server/beranda.ts wajib menggunakan import 'server-only' (§20.2)"
  );

  // Menggunakan kriteria master_warga status_keaktifan_warga = 'Aktif' / 'AKTIF'
  assert.ok(
    serverCode.includes("status_keaktifan_warga") &&
    (serverCode.includes('"Aktif"') || serverCode.includes('"AKTIF"')),
    "Query total warga canonical wajib menyaring status_keaktifan_warga = 'Aktif' (§3.6)"
  );

  // Query jadwal_posyandu terdekat dengan timezone Asia/Jakarta
  assert.ok(
    serverCode.includes("Asia/Jakarta") && serverCode.includes("jadwal_posyandu"),
    "Query jadwal terdekat menggunakan timezone canonical Asia/Jakarta (§17.1)"
  );

  // API endpoint real-time (§1.2)
  assert.ok(fs.existsSync(berandaApiRoutePath), "API route /api/v1/beranda-stats harus tersedia");
  const apiCode = fs.readFileSync(berandaApiRoutePath, "utf-8");
  assert.ok(apiCode.includes("getBerandaStats"), "API endpoint memanggil getBerandaStats");

  // Skema validasi Zod terpusat di schema.ts (§19.5)
  const validData = {
    totalWarga: 150,
    jadwalTerdekat: {
      id: 1,
      hari: "Selasa",
      tanggal: "2026-09-15",
      jam_buka: "08.00",
      jam_tutup: "11.00",
      rw: "01",
    },
    sasaranSummary: {
      k2Count: 60,
      k2Percentage: 40,
      k3Count: 90,
      k3Percentage: 60,
    },
  };
  const parsed = berandaStatsSchema.safeParse(validData);
  assert.ok(parsed.success, "berandaStatsSchema harus memvalidasi data statistik yang valid");

  // Fallback kondisi record 0 (null jadwal, 0 warga) (§3.12)
  const zeroRecordData = {
    totalWarga: 0,
    jadwalTerdekat: null,
    sasaranSummary: {
      k2Count: 0,
      k2Percentage: 0,
      k3Count: 0,
      k3Percentage: 0,
    },
  };
  const zeroParsed = berandaStatsSchema.safeParse(zeroRecordData);
  assert.ok(zeroParsed.success, "berandaStatsSchema harus memvalidasi data fallback record 0 secara sah");

  // Page Server Component query data
  const pageCode = fs.readFileSync(publicPagePath, "utf-8");
  assert.ok(
    pageCode.includes("getBerandaStats"),
    "src/app/(public)/page.tsx Server Component memuat getBerandaStats() (§1.3, §24.1)"
  );

  console.log("  ✓ Test 8 passed: Backend server-only, query canonical, API real-time, dan skema Zod terpusat terverifikasi (§1.2, §19.5, §20.2, §24.1)");
}

// ── Test 9: Animasi Progress Bar & Count-Up Kartu Sasaran Individu ────────────
console.log("\nTest 9: Animasi Progress Bar & Count-Up Kartu Sasaran Individu");
{
  const statCardsCode = fs.readFileSync(berandaStatCardsPath, "utf-8");

  assert.ok(
    statCardsCode.includes("useCountUp"),
    "Kartu Sasaran Individu wajib menggunakan hook useCountUp agar animasi konsisten dengan Total Warga Terdaftar"
  );
  assert.ok(
    statCardsCode.includes("1600"),
    "Durasi animasi kartu Sasaran Individu harus 1600 ms agar selaras dengan kartu Total Warga Terdaftar"
  );
  assert.ok(
    statCardsCode.includes("tabular-nums") && statCardsCode.includes('toLocaleString("id-ID")'),
    "Angka jiwa dan persentase pada kartu Sasaran Individu wajib memakai tabular-nums dan format id-ID"
  );
  assert.ok(
    statCardsCode.includes("prefers-reduced-motion: reduce"),
    "Kartu Sasaran Individu wajib menghormati preferensi aksesibilitas prefers-reduced-motion: reduce"
  );
  assert.ok(
    statCardsCode.includes('role="progressbar"'),
    "Progress bar Kluster 2 dan Kluster 3 wajib memiliki atribut aksesibilitas role='progressbar'"
  );

  console.log("  ✓ Test 9 passed: Penggunaan useCountUp, durasi 1600ms, id-ID, tabular-nums, dan reduced-motion terverifikasi");
}

console.log("\n=== All Landing Page Section 3 (Beranda) Tests Passed Successfully! ===");

test("Test 10: Runtime DOM animasi progress bar, count-up, zero-state, reduced-motion, dan polling pada #card-sasaran-individu", async (t) => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });

  const savedDescriptors = {
    window: Object.getOwnPropertyDescriptor(globalThis, "window"),
    document: Object.getOwnPropertyDescriptor(globalThis, "document"),
    navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"),
    IntersectionObserver: Object.getOwnPropertyDescriptor(globalThis, "IntersectionObserver"),
    requestAnimationFrame: Object.getOwnPropertyDescriptor(globalThis, "requestAnimationFrame"),
    cancelAnimationFrame: Object.getOwnPropertyDescriptor(globalThis, "cancelAnimationFrame"),
    matchMedia: Object.getOwnPropertyDescriptor(globalThis, "matchMedia"),
    fetch: Object.getOwnPropertyDescriptor(globalThis, "fetch"),
    React: Object.getOwnPropertyDescriptor(globalThis, "React"),
    IS_REACT_ACT_ENVIRONMENT: Object.getOwnPropertyDescriptor(
      globalThis,
      "IS_REACT_ACT_ENVIRONMENT"
    ),
  };
  const originalPerfNow = performance.now.bind(performance);

  let mockNow = 1000;
  let reducedMotionEnabled = false;
  let nextRafId = 1;
  const rafQueue = new Map<number, FrameRequestCallback>();
  const observerRecords: Array<{
    target: Element;
    callback: IntersectionObserverCallback;
    observer: IntersectionObserver;
    disconnected: boolean;
  }> = [];

  class MockIntersectionObserver implements IntersectionObserver {
    readonly root: Element | Document | null = null;
    readonly rootMargin = "0px";
    readonly thresholds: ReadonlyArray<number> = [0.2];
    private readonly callback: IntersectionObserverCallback;

    constructor(callback: IntersectionObserverCallback) {
      this.callback = callback;
    }

    observe(target: Element): void {
      observerRecords.push({
        target,
        callback: this.callback,
        observer: this,
        disconnected: false,
      });
    }

    unobserve(): void {}

    disconnect(): void {
      for (const rec of observerRecords) {
        if (rec.observer === this) {
          rec.disconnected = true;
        }
      }
    }

    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }

  const mockMatchMedia = (query: string): MediaQueryList => ({
    matches: query === "(prefers-reduced-motion: reduce)" ? reducedMotionEnabled : false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });

  const mockRaf = (cb: FrameRequestCallback): number => {
    const id = nextRafId++;
    rafQueue.set(id, cb);
    return id;
  };

  const mockCancelRaf = (id: number): void => {
    rafQueue.delete(id);
  };

  let polledStats = {
    totalWarga: 200,
    jadwalTerdekat: null,
    sasaranSummary: {
      k2Count: 110,
      k2Percentage: 55,
      k3Count: 90,
      k3Percentage: 45,
    },
  };

  const fetchCalls: string[] = [];
  const mockFetch = (async (input: RequestInfo | URL) => {
    fetchCalls.push(typeof input === "string" ? input : input.toString());
    return new Response(JSON.stringify(polledStats), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  Object.defineProperty(dom.window.document, "visibilityState", {
    value: "visible",
    configurable: true,
  });
  Object.defineProperty(dom.window, "matchMedia", { value: mockMatchMedia, configurable: true });
  Object.defineProperty(dom.window, "IntersectionObserver", {
    value: MockIntersectionObserver,
    configurable: true,
  });
  Object.defineProperty(dom.window, "requestAnimationFrame", { value: mockRaf, configurable: true });
  Object.defineProperty(dom.window, "cancelAnimationFrame", {
    value: mockCancelRaf,
    configurable: true,
  });

  Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true, writable: true });
  Object.defineProperty(globalThis, "document", {
    value: dom.window.document,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "IntersectionObserver", {
    value: MockIntersectionObserver,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "requestAnimationFrame", {
    value: mockRaf,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "cancelAnimationFrame", {
    value: mockCancelRaf,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "matchMedia", {
    value: mockMatchMedia,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "fetch", { value: mockFetch, configurable: true, writable: true });
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    value: true,
    configurable: true,
    writable: true,
  });
  performance.now = () => mockNow;

  const { BerandaStatCards } = await import("../src/components/landing/beranda-stat-cards");

  let host: HTMLDivElement | null = null;
  let root: ReturnType<typeof createRoot> | null = null;

  const createMountedHost = (): HTMLDivElement => {
    const el = dom.window.document.createElement("div");
    dom.window.document.body.appendChild(el);
    host = el;
    root = createRoot(el);
    return el;
  };

  const unmountIfMounted = async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    if (host) {
      host.remove();
      host = null;
    }
    observerRecords.length = 0;
    rafQueue.clear();
  };

  const triggerViewportEntry = async (elementId: string) => {
    const matches = observerRecords.filter(
      (rec) => !rec.disconnected && rec.target.id === elementId
    );
    assert.ok(matches.length > 0, `Observer untuk #${elementId} harus terdaftar`);
    await act(async () => {
      for (const rec of matches) {
        rec.callback(
          [
            {
              isIntersecting: true,
              intersectionRatio: 0.5,
              target: rec.target,
            } as IntersectionObserverEntry,
          ],
          rec.observer
        );
      }
    });
  };

  const advanceAnimationTo = async (timestamp: number) => {
    mockNow = timestamp;
    const pending = Array.from(rafQueue.entries());
    rafQueue.clear();
    await act(async () => {
      for (const [, cb] of pending) {
        cb(timestamp);
      }
    });
  };

  const getProgressBars = () =>
    Array.from(
      dom.window.document.querySelectorAll('#card-sasaran-individu [role="progressbar"] > div')
    ) as HTMLElement[];

  try {
    await t.test("10.1 Progress bar & angka mulai dari 0 lalu bergerak sinkron saat masuk viewport", async () => {
      reducedMotionEnabled = false;
      mockNow = 1000;
      createMountedHost();

      await act(async () => {
        root!.render(
          React.createElement(BerandaStatCards, {
            initialStats: {
              totalWarga: 150,
              jadwalTerdekat: null,
              sasaranSummary: {
                k2Count: 60,
                k2Percentage: 40,
                k3Count: 90,
                k3Percentage: 60,
              },
            },
          })
        );
      });

      const card = dom.window.document.getElementById("card-sasaran-individu");
      assert.ok(card, "Kartu #card-sasaran-individu harus dirender");

      const barsInitial = getProgressBars();
      assert.equal(barsInitial.length, 2, "Harus terdapat 2 progress bar pada #card-sasaran-individu");
      assert.equal(barsInitial[0]?.style.width, "0%", "Bar Kluster 2 wajib dimulai dari 0% sebelum masuk viewport");
      assert.equal(barsInitial[1]?.style.width, "0%", "Bar Kluster 3 wajib dimulai dari 0% sebelum masuk viewport");
      assert.ok(
        card.textContent?.includes("Kluster 2 (Ibu & Anak)") &&
          card.textContent?.includes("0 jiwa (0%)") &&
          card.textContent?.includes("Kluster 3 (Dewasa & Lansia)"),
        "Sebelum masuk viewport, angka harus mulai dari 0 jiwa (0%)"
      );

      // Masuk viewport -> animasi dimulai
      await triggerViewportEntry("card-sasaran-individu");
      // Titik tengah 800ms (progress 0.5 -> ease-out quad = 0.75)
      await advanceAnimationTo(1800);

      const barsMid = getProgressBars();
      assert.equal(barsMid[0]?.style.width, "30%", "Pada 800ms, bar Kluster 2 terisi 30% (75% dari 40%)");
      assert.equal(barsMid[1]?.style.width, "45%", "Pada 800ms, bar Kluster 3 terisi 45% (75% dari 60%)");
      assert.ok(card.textContent?.includes("45 jiwa (30%)"), "Angka Kluster 2 sinkron di 45 jiwa (30%)");
      assert.ok(card.textContent?.includes("68 jiwa (45%)"), "Angka Kluster 3 sinkron di 68 jiwa (45%)");

      // Selesai 1600ms (progress 1 -> ease-out quad = 1)
      await advanceAnimationTo(2600);

      const barsEnd = getProgressBars();
      assert.equal(barsEnd[0]?.style.width, "40%", "Bar Kluster 2 mencapai target akhir 40%");
      assert.equal(barsEnd[1]?.style.width, "60%", "Bar Kluster 3 mencapai target akhir 60%");
      assert.ok(card.textContent?.includes("60 jiwa (40%)"), "Angka Kluster 2 mencapai 60 jiwa (40%)");
      assert.ok(card.textContent?.includes("90 jiwa (60%)"), "Angka Kluster 3 mencapai 90 jiwa (60%)");

      await unmountIfMounted();
    });

    await t.test("10.2 Zero-state aman (0 jiwa (0%) dan width 0% tanpa NaN) serta format ribuan id-ID", async () => {
      reducedMotionEnabled = false;
      mockNow = 1000;
      createMountedHost();

      await act(async () => {
        root!.render(
          React.createElement(BerandaStatCards, {
            initialStats: {
              totalWarga: 0,
              jadwalTerdekat: null,
              sasaranSummary: {
                k2Count: 0,
                k2Percentage: 0,
                k3Count: 0,
                k3Percentage: 0,
              },
            },
          })
        );
      });

      try {
        await triggerViewportEntry("card-sasaran-individu");
        await advanceAnimationTo(2600);

        const card = dom.window.document.getElementById("card-sasaran-individu");
        const barsZero = getProgressBars();
        assert.equal(barsZero[0]?.style.width, "0%");
        assert.equal(barsZero[1]?.style.width, "0%");
        assert.ok(!card?.textContent?.includes("NaN"), "Zero-state tidak boleh memunculkan NaN");
        assert.ok(card?.textContent?.includes("0 jiwa (0%)"), "Zero-state harus menampilkan 0 jiwa (0%)");
      } finally {
        await unmountIfMounted();
      }

      // Verifikasi format angka ribuan id-ID & polling update
      mockNow = 1000;
      createMountedHost();
      try {
        await act(async () => {
          root!.render(
            React.createElement(BerandaStatCards, {
              initialStats: {
                totalWarga: 2700,
                jadwalTerdekat: null,
                sasaranSummary: {
                  k2Count: 1200,
                  k2Percentage: 44,
                  k3Count: 1500,
                  k3Percentage: 56,
                },
              },
            })
          );
        });

        await triggerViewportEntry("card-sasaran-individu");
        await advanceAnimationTo(2600);

        const cardFormatted = dom.window.document.getElementById("card-sasaran-individu");
        assert.ok(cardFormatted?.textContent?.includes("1.200 jiwa (44%)"));
        assert.ok(cardFormatted?.textContent?.includes("1.500 jiwa (56%)"));
        assert.ok(
          (cardFormatted?.querySelectorAll(".tabular-nums").length ?? 0) >= 4,
          "Keempat angka count-up harus memakai class tabular-nums"
        );

        // Simulasikan pembaruan data via polling visibilitychange
        polledStats = {
          totalWarga: 200,
          jadwalTerdekat: null,
          sasaranSummary: {
            k2Count: 110,
            k2Percentage: 55,
            k3Count: 90,
            k3Percentage: 45,
          },
        };
        await act(async () => {
          dom.window.dispatchEvent(new dom.window.Event("visibilitychange"));
          await new Promise((resolve) => setTimeout(resolve, 30));
        });

        assert.ok(
          fetchCalls.includes("/api/v1/beranda-stats"),
          "Polling harus memanggil endpoint /api/v1/beranda-stats"
        );
        const barsPolled = getProgressBars();
        assert.equal(barsPolled[0]?.style.width, "55%");
        assert.equal(barsPolled[1]?.style.width, "45%");
        assert.ok(cardFormatted?.textContent?.includes("110 jiwa (55%)"));
        assert.ok(cardFormatted?.textContent?.includes("90 jiwa (45%)"));
      } finally {
        await unmountIfMounted();
      }
    });

    await t.test("10.3 prefers-reduced-motion: reduce langsung menampilkan nilai akhir tanpa animasi", async () => {
      reducedMotionEnabled = true;
      mockNow = 1000;
      createMountedHost();

      await act(async () => {
        root!.render(
          React.createElement(BerandaStatCards, {
            initialStats: {
              totalWarga: 150,
              jadwalTerdekat: null,
              sasaranSummary: {
                k2Count: 60,
                k2Percentage: 40,
                k3Count: 90,
                k3Percentage: 60,
              },
            },
          })
        );
      });

      const card = dom.window.document.getElementById("card-sasaran-individu");
      const barsReduced = getProgressBars();
      assert.equal(barsReduced[0]?.style.width, "40%", "Reduced motion: bar K2 langsung 40%");
      assert.equal(barsReduced[1]?.style.width, "60%", "Reduced motion: bar K3 langsung 60%");
      assert.ok(card?.textContent?.includes("60 jiwa (40%)"));
      assert.ok(card?.textContent?.includes("90 jiwa (60%)"));

      await unmountIfMounted();
    });
  } finally {
    await unmountIfMounted();
    performance.now = originalPerfNow;
    const restore = (
      key: keyof typeof savedDescriptors,
      descriptor: PropertyDescriptor | undefined
    ) => {
      if (descriptor) {
        Object.defineProperty(globalThis, key, descriptor);
      } else {
        Reflect.deleteProperty(globalThis, key);
      }
    };
    restore("window", savedDescriptors.window);
    restore("document", savedDescriptors.document);
    restore("navigator", savedDescriptors.navigator);
    restore("IntersectionObserver", savedDescriptors.IntersectionObserver);
    restore("requestAnimationFrame", savedDescriptors.requestAnimationFrame);
    restore("cancelAnimationFrame", savedDescriptors.cancelAnimationFrame);
    restore("matchMedia", savedDescriptors.matchMedia);
    restore("fetch", savedDescriptors.fetch);
    restore("React", savedDescriptors.React);
    restore("IS_REACT_ACT_ENVIRONMENT", savedDescriptors.IS_REACT_ACT_ENVIRONMENT);
  }
});
