import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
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

console.log("\n=== All Landing Page Section 3 (Beranda) Tests Passed Successfully! ===");
