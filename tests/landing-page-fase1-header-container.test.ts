import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

console.log("=== Running Tests: Landing Page Fase 1 — Scope, Struktur Umum, Container & Header ===");

const landingHeaderPath = path.resolve(process.cwd(), "src/components/landing/landing-header.tsx");
const landingContainerPath = path.resolve(process.cwd(), "src/components/landing/landing-container.tsx");
const landingContentPath = path.resolve(process.cwd(), "src/components/landing-content.tsx");
const publicPagePath = path.resolve(process.cwd(), "src/app/(public)/page.tsx");

// ── Test 1: §1.1 — Struktur 6 Section Canonical pada Landing Page ────────────────
console.log("\nTest 1: §1.1 — Keberadaan 6 Section Canonical pada Single Page Landing Page");
{
  assert.ok(fs.existsSync(landingContentPath), "landing-content.tsx harus tersedia");
  const content = fs.readFileSync(landingContentPath, "utf-8");

  // Verifikasi 6 section canonical
  assert.ok(content.includes("<LandingHeader"), "Section 1: Header harus ada via LandingHeader");
  assert.ok(content.includes('id="beranda"'), "Section 2: Beranda harus memiliki id='beranda'");
  assert.ok(content.includes('id="tentang-kami"'), "Section 3: Tentang Kami harus memiliki id='tentang-kami'");
  assert.ok(content.includes('id="jadwal-posyandu"'), "Section 4: Jadwal Posyandu harus memiliki id='jadwal-posyandu'");
  assert.ok(content.includes('id="hubungi-kami"'), "Section 5: Hubungi Kami harus memiliki id='hubungi-kami'");
  assert.ok(content.includes('id="footer"') || content.includes("<footer"), "Section 6: Footer harus ada");

  // Verifikasi sub-anchors yang dibutuhkan oleh dropdown Header
  assert.ok(content.includes('id="layanan-kesehatan"'), "Sub-anchor #layanan-kesehatan harus tersedia di Tentang Kami");
  assert.ok(content.includes('id="struktur-organisasi"'), "Sub-anchor #struktur-organisasi harus tersedia di Tentang Kami");
  assert.ok(content.includes('id="kontak"'), "Sub-anchor #kontak harus tersedia di Hubungi Kami");
  assert.ok(content.includes('id="lokasi"'), "Sub-anchor #lokasi harus tersedia di Hubungi Kami");

  console.log("  ✓ Test 1 passed: Seluruh 6 section canonical dan sub-anchor terverifikasi (§1.1)");
}

// ── Test 2: §1.2 — Ketentuan Centered Container ─────────────────────────────────
console.log("\nTest 2: §1.2 — Ketentuan Centered Container (max-w-7xl, mx-auto, px-6 sm:px-8)");
{
  assert.ok(fs.existsSync(landingContainerPath), "landing-container.tsx harus tersedia");
  const containerCode = fs.readFileSync(landingContainerPath, "utf-8");

  assert.ok(containerCode.includes("max-w-7xl"), "Container wajib menerapkan lebar maksimum 1280px (max-w-7xl)");
  assert.ok(containerCode.includes("mx-auto"), "Container wajib menerapkan margin otomatis terpusat (mx-auto)");
  assert.ok(
    containerCode.includes("px-6") && containerCode.includes("sm:px-8"),
    "Container wajib menerapkan responsive horizontal padding 1.5rem–2rem (px-6 sm:px-8)"
  );

  // Verifikasi penggunaan LandingContainer pada seluruh section di landing-content
  const content = fs.readFileSync(landingContentPath, "utf-8");
  const containerMatches = content.match(/<LandingContainer/g);
  assert.ok(containerMatches && containerMatches.length >= 6, "Setiap section utama wajib menggunakan LandingContainer terpusat");

  console.log("  ✓ Test 2 passed: Spesifikasi centered container memenuhi standar max-w-7xl & mx-auto (§1.2)");
}

// ── Test 3: §1.3 — Ketergantungan Modul ──────────────────────────────────────────
console.log("\nTest 3: §1.3 — Ketergantungan Modul (Layanan Kesehatan, Dokumentasi, Prisma)");
{
  const publicPageCode = fs.readFileSync(publicPagePath, "utf-8");
  assert.ok(publicPageCode.includes("getLayananKesehatanList"), "Landing Page terhubung ke helper server Layanan Kesehatan");
  assert.ok(publicPageCode.includes("getDokumentasiBerandaList"), "Landing Page terhubung ke helper server Dokumentasi Beranda");
  assert.ok(publicPageCode.includes("<LandingContent"), "Landing Page meneruskan data hasil query ke LandingContent");

  console.log("  ✓ Test 3 passed: Ketergantungan modul tersambung tanpa error layer (§1.3)");
}

// ── Test 4: §2.1 — Komposisi Header (Brand, Menu Tengah, Login Eksklusif Kanan) ─
console.log("\nTest 4: §2.1 — Komposisi Header (Brand Area, Posisi Menu, Tombol Login Eksklusif)");
{
  assert.ok(fs.existsSync(landingHeaderPath), "landing-header.tsx harus tersedia");
  const headerCode = fs.readFileSync(landingHeaderPath, "utf-8");

  // 1. Area Brand
  assert.ok(headerCode.includes("/images/logo_posyandu.png"), "Header wajib memuat Logo Posyandu");
  assert.ok(headerCode.includes("/images/logo_pemkab.png"), "Header wajib memuat Logo Pemkab");
  assert.ok(headerCode.includes("SIPM"), "Header wajib memuat nama aplikasi SIPM");

  // 2. Menu Navigasi Utama di area tengah
  assert.ok(
    headerCode.includes("hidden lg:flex items-center") || headerCode.includes("hidden md:flex items-center"),
    "Menu navigasi utama tersusun horizontal di area tengah pada layar desktop"
  );

  // 3. Tombol Login eksklusif di kanan
  assert.ok(headerCode.includes('href="/login"'), "Header wajib memiliki link login ke /login");
  assert.ok(headerCode.includes("header-login-btn"), "Tombol login di header memiliki identitas unik");

  // 4. TIDAK ADA tombol login di dalam area konten Beranda (§2.1 & §3.11)
  const content = fs.readFileSync(landingContentPath, "utf-8");
  const berandaSection = content.split('id="beranda"')[1]?.split('id="tentang-kami"')[0] ?? "";
  assert.ok(!berandaSection.includes('id="hero-masuk-btn"'), "Tombol login TIDAK boleh berada di dalam area konten Beranda (§2.1 & §3.11)");
  assert.ok(berandaSection.includes('id="hero-jadwal-btn"'), "Beranda wajib menyediakan CTA Lihat Jadwal Posyandu (§3.10)");
  assert.ok(berandaSection.includes('href="#jadwal-posyandu"'), "CTA Beranda wajib mengarah ke #jadwal-posyandu (§3.10)");

  console.log("  ✓ Test 4 passed: Komposisi Header dan isolasi tombol login eksklusif kanan terverifikasi (§2.1 & §3.11)");
}

// ── Test 5: §2.2 — Menu Navigasi & Dropdown Submenu Anchor ───────────────────────
console.log("\nTest 5: §2.2 — Menu Navigasi (Beranda, Tentang Kami Dropdown, Jadwal, Hubungi Kami Dropdown)");
{
  const headerCode = fs.readFileSync(landingHeaderPath, "utf-8");

  // Menu 1: Beranda
  assert.ok(headerCode.includes('href="#beranda"'), "Menu 1: Beranda harus anchor ke #beranda");

  // Menu 2: Tentang Kami Dropdown
  assert.ok(headerCode.includes("Tentang Kami"), "Menu 2: Tentang Kami harus ada");
  assert.ok(headerCode.includes('href="#layanan-kesehatan"'), "Dropdown Tentang Kami harus memuat anchor #layanan-kesehatan");
  assert.ok(headerCode.includes('href="#struktur-organisasi"'), "Dropdown Tentang Kami harus memuat anchor #struktur-organisasi");

  // Menu 3: Jadwal Posyandu
  assert.ok(headerCode.includes('href="#jadwal-posyandu"'), "Menu 3: Jadwal Posyandu harus anchor ke #jadwal-posyandu");

  // Menu 4: Hubungi Kami Dropdown
  assert.ok(headerCode.includes("Hubungi Kami"), "Menu 4: Hubungi Kami harus ada");
  assert.ok(headerCode.includes('href="#kontak"'), "Dropdown Hubungi Kami harus memuat anchor #kontak");
  assert.ok(headerCode.includes('href="#lokasi"'), "Dropdown Hubungi Kami harus memuat anchor #lokasi");

  console.log("  ✓ Test 5 passed: Seluruh menu utama dan dropdown submenu anchor terverifikasi (§2.2)");
}

// ── Test 6: Global Ref §4.1 — Active Navigation Item (Highlight Hijau Daun Segar)
console.log("\nTest 6: Global Ref §4.1 — Active Navigation Item Highlight Hijau Daun Segar (Desktop & Mobile)");
{
  const headerCode = fs.readFileSync(landingHeaderPath, "utf-8");

  // Verifikasi state dan indikator highlight hijau daun segar (bg-primary / text-white / active)
  assert.ok(headerCode.includes("activeSection"), "Header harus memiliki state tracking active section");
  assert.ok(
    headerCode.includes("bg-primary text-white") || headerCode.includes("bg-primary"),
    "Active item wajib menerapkan background highlight hijau daun segar (§4.1)"
  );

  // Verifikasi transformasi menu mobile / tablet sidebar drawer
  assert.ok(headerCode.includes("mobileMenuOpen"), "Header harus memiliki state toggle menu mobile / tablet");
  assert.ok(
    headerCode.includes("lg:hidden") && (headerCode.includes("Menu") || headerCode.includes("X")),
    "Header harus menyediakan tombol toggle menu responsif untuk mobile dan tablet"
  );
  assert.ok(
    headerCode.includes("fixed inset-0") || headerCode.includes("max-w-sm"),
    "Header menyediakan mobile sidebar/drawer overlay navigation"
  );

  console.log("  ✓ Test 6 passed: Active navigation item highlight hijau daun segar & adaptasi mobile drawer terverifikasi (§4.1)");
}

// ── Test 7: Global Ref §2.6, §18.4, §18.6 — Glassmorphism & Animasi Easing ──────
console.log("\nTest 7: Global Ref §2.6, §18.4, §18.6 — Glassmorphism, Durasi Transisi 300ms, dan ease-in-out");
{
  const headerCode = fs.readFileSync(landingHeaderPath, "utf-8");

  assert.ok(headerCode.includes("glass-header"), "Header wajib menggunakan styling glassmorphism (.glass-header) (§2.6)");
  assert.ok(headerCode.includes("duration-300"), "Elemen interaktif wajib menerapkan durasi transisi 300ms (§18.5, §18.6)");
  assert.ok(headerCode.includes("ease-in-out"), "Elemen interaktif wajib menerapkan easing natural ease-in-out (§18.4)");
  assert.ok(headerCode.includes("sticky top-0"), "Header harus sticky di bagian atas halaman");

  console.log("  ✓ Test 7 passed: Glassmorphism, durasi transisi 300ms, dan easing ease-in-out terverifikasi (§2.6, §18.4, §18.6)");
}

console.log("\n=== All Landing Page Phase 1 Tests Passed Successfully! ===");
