import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

console.log("=== Running Tests: Modul Publik Form Login — UI/UX, Design System, & Visual Transition Specs ===");

const loginPageCode = fs.readFileSync(
  path.resolve(process.cwd(), "src/app/(public)/login/login-client.tsx"),
  "utf-8",
);

// ── Test 1: §1.2, §2.2, §2.3, §2.3.1 — Parameter Soft Glassmorphism & Center Alignment ───
console.log("\nTest 1: §2.2, §2.3, §2.3.1 — Parameter Soft Glassmorphism & Posisi Kartu");
{
  // 1.1 Center-aligned di tengah halaman (§2.2)
  assert.ok(
    loginPageCode.includes("min-h-screen") &&
    loginPageCode.includes("items-center") &&
    loginPageCode.includes("justify-center"),
    "Kartu login wajib ditempatkan secara presisi di tengah halaman (center-aligned) (§2.2)",
  );

  // 1.2 Parameter Glassmorphism: Warna dasar #FFFFFF, Opasitas 10%–40% (§2.3.1, §2.6 03.md)
  // bg-white/35 berada di rentang 10%–40%
  assert.ok(
    loginPageCode.includes("bg-white/35"),
    "Kartu login wajib menggunakan warna dasar putih dengan opasitas dalam rentang 10%–40% (§2.3.1)",
  );

  // 1.3 Parameter Glassmorphism: Blur 16px–24px (§2.3.1, §2.6 03.md)
  assert.ok(
    loginPageCode.includes("backdrop-blur-[20px]") || loginPageCode.includes("backdrop-blur-xl"),
    "Kartu login wajib menggunakan efek blur tingkat tinggi dalam rentang 16px–24px (§2.3.1)",
  );

  // 1.4 Parameter Glassmorphism: Border 1px putih opasitas 30%–50% (§2.3.1, §2.6 03.md)
  assert.ok(
    loginPageCode.includes("border-white/40") || loginPageCode.includes("border-white/30") || loginPageCode.includes("border-white/50"),
    "Border kartu login wajib berwarna putih ketebalan 1px dengan opasitas 30%–50% (§2.3.1)",
  );

  // 1.5 Sudut membulat konsisten & soft shadow (§2.3, §2.6 03.md)
  assert.ok(
    loginPageCode.includes("rounded-3xl") && loginPageCode.includes("shadow-2xl"),
    "Kartu login wajib menggunakan sudut membulat konsisten (rounded-3xl) dan soft shadow (§2.3)",
  );

  console.log("  ✓ Test 1 passed: Parameter Soft Glassmorphism dan penempatan center kartu terverifikasi presisi (§2.2, §2.3, §2.3.1)");
}

// ── Test 2: §2.4, §14.1, §14.2 — Responsive Split Authentication Layout ─────────
console.log("\nTest 2: §2.4, §14.1, §14.2 — Split Authentication Layout & Responsiveness");
{
  // 2.1 Struktur Grid 12 kolom untuk desktop (§2.4, §14.1)
  assert.ok(
    loginPageCode.includes("md:grid-cols-12"),
    "Layout desktop wajib membagi area kartu menggunakan grid (§2.4, §14.1)",
  );

  // 2.2 Desktop: Panel Branding di kiri (md:col-span-5), Panel Authentication di kanan (md:col-span-7)
  assert.ok(
    loginPageCode.includes("md:col-span-5") && loginPageCode.includes("md:col-span-7"),
    "Desktop layout wajib menempatkan Panel Branding di kiri (col-span-5) dan Panel Authentication di kanan (col-span-7) (§2.4, §14.1)",
  );

  // 2.3 Mobile: single-column layout (flex-col, branding di atas) (§2.4, §14.2)
  assert.ok(
    loginPageCode.includes("flex-col md:grid"),
    "Pada mobile, layout berubah menjadi single-column layout dengan Panel Branding di bagian atas (§2.4, §14.2)",
  );

  console.log("  ✓ Test 2 passed: Split layout desktop dan adaptasi mobile single-column terverifikasi (§2.4, §14.1, §14.2)");
}

// ── Test 3: §3.1–§3.4 — Panel Branding: Identitas, Pesan Sambutan, & Visual Background ──
console.log("\nTest 3: §3.1–§3.4 — Panel Branding (Identitas, Pesan Sambutan, & Background Hijau)");
{
  // 3.1 Identitas visual: Logo Posyandu & Logo Pemkab (§3.2)
  assert.ok(
    loginPageCode.includes("/images/logo_posyandu.png"),
    "Panel Branding wajib memuat Logo Posyandu Sida Mukti (/images/logo_posyandu.png) (§3.2)",
  );
  assert.ok(
    loginPageCode.includes("/images/logo_pemkab.png"),
    "Panel Branding wajib memuat Logo Pemkab Purbalingga (/images/logo_pemkab.png) (§3.2)",
  );

  // 3.2 Nama aplikasi SIPM & identitas desa Majasari (§3.2, §1.1)
  assert.ok(
    loginPageCode.includes("SIPM") &&
    loginPageCode.includes("Posyandu Sida Mukti") &&
    loginPageCode.includes("Desa Majasari"),
    "Panel Branding wajib memuat nama aplikasi SIPM, Posyandu Sida Mukti, dan Desa Majasari (§3.2)",
  );

  // 3.3 Penataan Ulang Identitas Terpusat & Elemen yang Dihilangkan
  assert.ok(
    loginPageCode.includes("items-center justify-center") && loginPageCode.includes("text-center"),
    "Panel Branding wajib memusatkan posisi blok identitas (center dan middle align)",
  );
  assert.ok(
    !loginPageCode.includes("Selamat Datang - Masuk untuk mengelola data posyandu"),
    "Kotak teks selamat datang wajib dihilangkan dari Panel Branding",
  );
  assert.ok(
    !loginPageCode.includes("Autentikasi Terproteksi Sesi JWT"),
    "Teks Autentikasi Terproteksi Sesi JWT wajib dihilangkan",
  );
  assert.ok(
    !loginPageCode.includes("Modul Pelayanan:"),
    "Teks footer Modul Pelayanan wajib dihilangkan dari Panel Branding",
  );
  assert.ok(
    !loginPageCode.includes("Akses Resmi"),
    "Teks status Akses Resmi wajib dihilangkan dari Panel Authentication",
  );
  assert.ok(
    !loginPageCode.includes("Masuk dengan email dan password untuk mengakses"),
    "Teks subtitle wajib dihilangkan dari formulir login",
  );
  assert.ok(
    !loginPageCode.includes("shared credentials modul meja"),
    "Teks catatan shared credentials wajib dihilangkan dari footer formulir",
  );

  // 3.4 Latar belakang gradasi berbasis hijau daun segar & layered abstract waves (§3.4)
  assert.ok(
    loginPageCode.includes("from-emerald-600") && (loginPageCode.includes("to-emerald-800") || loginPageCode.includes("via-green-600")),
    "Panel Branding wajib menggunakan latar belakang gradasi berbasis hijau daun segar (§3.4)",
  );
  assert.ok(
    loginPageCode.includes("preserveAspectRatio=\"none\""),
    "Panel Branding wajib menyertakan layered abstract waves (§3.4)",
  );

  console.log("  ✓ Test 3 passed: Blok identitas terpusat, elemen yang tidak diperlukan dihilangkan, dan background hijau daun segar terverifikasi");
}

// ── Test 4: §4.1–§4.3 — Transisi Visual Antar Panel (Cloud Shape + Liquid Curve) ──
console.log("\nTest 4: §4.1–§4.3 — Transisi Visual Antar Panel (Bentuk Organik Dinamis & Lapisan Gradasi)");
{
  // 4.1 Pemisah tidak menggunakan garis lurus konvensional (§4.1)
  // Harus ada bentuk organik dinamis yang memadukan Cloud Shape dan Liquid Curve
  assert.ok(
    loginPageCode.includes("cloud-liquid-grad-1") || loginPageCode.includes("Cloud Shape + Liquid Curve"),
    "Pemisah antara panel wajib menggunakan bentuk organik dinamis menyerupai Cloud Shape dan Liquid Curve (§4.1, §4.2)",
  );

  // 4.2 Lapisan gradasi warna hijau daun segar (§4.3)
  assert.ok(
    loginPageCode.includes("#059669") || loginPageCode.includes("#10b981") || loginPageCode.includes("stopColor"),
    "Pemisah panel wajib menggunakan lapisan gradasi hijau daun segar sesuai Design System (§4.3)",
  );

  // 4.3 Ketersediaan transisi untuk desktop dan mobile
  assert.ok(
    loginPageCode.includes("hidden h-full w-14 lg:w-16 md:block") || loginPageCode.includes("hidden md:block"),
    "Transisi organik vertikal wajib tersedia untuk layout desktop (§4.1, §14.1)",
  );
  assert.ok(
    loginPageCode.includes("md:hidden") && loginPageCode.includes("mobile-cloud-liquid-grad"),
    "Transisi organik horizontal wajib tersedia untuk layout mobile (§4.1, §14.2)",
  );

  console.log("  ✓ Test 4 passed: Transisi bentuk organik dinamis (Cloud + Liquid) dengan gradasi hijau daun segar terverifikasi (§4.1–§4.3)");
}

// ── Test 5: §5.1, §5.2 — Panel Authentication & Navigasi Kembali ───────────────
console.log("\nTest 5: §5.1, §5.2 — Panel Authentication & Kontrol Navigasi Kembali");
{
  // 5.1 Kontrol navigasi kembali ke beranda di bagian atas panel kanan (§5.2)
  assert.ok(
    loginPageCode.includes('id="login-back-to-home"'),
    "Kontrol navigasi kembali wajib memiliki id deskriptif login-back-to-home (§5.2)",
  );
  assert.ok(
    loginPageCode.includes("Kembali ke Beranda"),
    "Kontrol navigasi kembali wajib menampilkan teks 'Kembali ke Beranda' (§5.2)",
  );
  assert.ok(
    loginPageCode.includes('href="/"'),
    "Kontrol navigasi kembali wajib mengarahkan ke landing page '/' (§5.2)",
  );

  // 5.2 Ikon panah ke kiri dengan warna hijau daun segar (§5.2, §2.2 03.md)
  assert.ok(
    loginPageCode.includes("ArrowLeft") &&
    (loginPageCode.includes("text-emerald-600") || loginPageCode.includes("text-primary")),
    "Kontrol navigasi wajib dilengkapi ikon panah ke kiri (ArrowLeft) berwarna hijau daun segar (§5.2)",
  );

  console.log("  ✓ Test 5 passed: Panel Authentication dan navigasi kembali ke beranda terverifikasi (§5.1, §5.2)");
}

// ── Test 6: §6.1–§6.4, §18.4 — Struktur & Perilaku Formulir Login ────────────────
console.log("\nTest 6: §6.1–§6.4 & §18.4 — Struktur Vertikal, Credential Input, Enter Key, & Easing");
{
  // 6.1 Alur vertikal: Judul -> Kolom Input -> Tombol Masuk (§6.1)
  const titleIndex = loginPageCode.indexOf("Masuk ke Sistem");
  const emailIndex = loginPageCode.indexOf('id="email_modul"');
  const passwordIndex = loginPageCode.indexOf('id="password"');
  const buttonIndex = loginPageCode.indexOf('id="login-submit-btn"');

  assert.ok(titleIndex > 0, "Formulir wajib memiliki judul 'Masuk ke Sistem' (§6.1)");
  assert.ok(emailIndex > titleIndex, "Kolom input email_modul harus berada setelah judul (§6.1)");
  assert.ok(passwordIndex > emailIndex, "Kolom input password harus berada setelah email_modul (§6.1)");
  assert.ok(buttonIndex > passwordIndex, "Tombol submit 'Masuk' harus berada setelah kolom input (§6.1)");

  // 6.2 Ikon mata untuk menampilkan/menyembunyikan password (§6.2)
  assert.ok(
    loginPageCode.includes("Eye") &&
    loginPageCode.includes("EyeOff") &&
    loginPageCode.includes('id="toggle-password-visibility-btn"'),
    "Field password wajib dilengkapi ikon mata (Eye/EyeOff) untuk toggle visibilitas (§6.2)",
  );

  // 6.3 Interaksi keyboard Enter key (§6.3)
  assert.ok(
    loginPageCode.includes('type="submit"') && loginPageCode.includes("onSubmit="),
    "Formulir wajib mendukung eksekusi via tombol Enter pada keyboard (§6.3)",
  );

  // 6.4 Input Field State: Focus hijau daun segar, Error merah Danger (§6.4)
  assert.ok(
    loginPageCode.includes("border-emerald-600") && loginPageCode.includes("border-red-500"),
    "Field input wajib memiliki state border hijau daun segar saat focus dan border merah saat error (§6.4)",
  );

  // 6.5 Easing ease-in-out dengan transisi 300ms (§18.4 03.md)
  assert.ok(
    loginPageCode.includes("ease-in-out") && loginPageCode.includes("duration-300"),
    "Seluruh elemen interaktif form wajib menggunakan easing natural ease-in-out dan transisi 300ms (§18.4 03.md)",
  );

  console.log("  ✓ Test 6 passed: Alur formulir, credential input, toggle mata, enter key, dan easing 300ms terverifikasi (§6.1–§6.4, §18.4)");
}

// ── Test 7: §7.1, §7.2, §18.5 — Primary Call-to-Action "Masuk" & Loading Spinner ─
console.log("\nTest 7: §7.1, §7.2 & §18.5 — Tombol Masuk Pill-Shaped, Gradasi Hijau, & Loading State");
{
  // 7.1 Label “Masuk” dan pill-shaped (§7.1)
  assert.ok(
    loginPageCode.includes("<span>Masuk</span>") || loginPageCode.includes(">Masuk</"),
    "Tombol aksi utama wajib berlabel 'Masuk' (§7.1)",
  );
  assert.ok(
    loginPageCode.includes("rounded-full"),
    "Bentuk tombol aksi utama wajib pill-shaped (rounded-full) (§7.1)",
  );

  // 7.2 Warna utama hijau daun segar dengan gradasi halus (§7.1)
  assert.ok(
    loginPageCode.includes("bg-gradient-to-r") &&
    loginPageCode.includes("from-emerald-600") &&
    (loginPageCode.includes("to-green-600") || loginPageCode.includes("to-emerald-600")),
    "Tombol Masuk wajib menggunakan efek gradien halus dalam palet hijau daun segar (§7.1)",
  );

  // 7.3 Loading spinner tanpa henti & disabled state (§7.2, §18.5 03.md)
  assert.ok(
    loginPageCode.includes("animate-spin") &&
    loginPageCode.includes("disabled={isLoading}"),
    "Tombol Masuk wajib menampilkan loading spinner tanpa henti dan berstatus disabled saat loading (§7.2, §18.5)",
  );

  // 7.4 Durasi animasi spinner (700ms rotasi, 500ms kemunculan elemen) (§18.5 03.md)
  assert.ok(
    loginPageCode.includes("500ms"),
    "Indikator loading wajib mengintegrasikan durasi kemunculan 500ms sesuai spesifikasi Section 18.5",
  );

  console.log("  ✓ Test 7 passed: Primary CTA Masuk, pill-shaped, gradasi hijau, loading spinner, dan pencegahan double submission terverifikasi (§7.1, §7.2, §18.5)");
}

console.log("\n================================================================================");
console.log("SELURUH TEST SUITE VISUAL & UI/UX MODUL PUBLIK FORM LOGIN BERHASIL LULUS 100%");
console.log("================================================================================");
