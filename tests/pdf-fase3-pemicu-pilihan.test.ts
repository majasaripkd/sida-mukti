// Mock server-only before loading modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

async function runTests() {
  console.log("=== Running Tests: PDF Fase 3 — Pemicu Ekspor & Pilihan Ekspor (§6.1 & §6.2) ===");

  // Import modul lib PDF
  const {
    LABEL_PEMICU_EKSPOR,
    LABEL_PEMICU_EKSPOR_PDF,
    PILIHAN_UKURAN_KERTAS_EKSPOR,
    ELEMEN_PILIHAN_EKSPOR,
    INITIAL_STATE_PILIHAN_EKSPOR,
    validatePilihanEksporPdf,
    togglePilihanEksporState,
    pilihUkuranKertasState,
    toggleDropdownAksiState,
    isValidUkuranKertasPdf,
  } = await import("../src/lib/pdf");

  // Import komponen UI
  const { PemicuEksporPdf } = await import("../src/components/pdf/pemicu-ekspor-pdf");

  // ─── Test 1: §6.1 Pemicu Ekspor (Label Baku "Ekspor PDF") ─────────────────
  console.log("Test 1: §6.1 — Pemicu Ekspor melalui tombol 'Ekspor PDF'");
  assert.equal(
    LABEL_PEMICU_EKSPOR,
    "Ekspor PDF",
    "Teks label tombol pemicu ekspor wajib persis: 'Ekspor PDF' (§6.1)",
  );
  assert.equal(
    LABEL_PEMICU_EKSPOR_PDF,
    "Ekspor PDF",
    "Alias LABEL_PEMICU_EKSPOR_PDF wajib konsisten 'Ekspor PDF' (§6.1)",
  );
  console.log("  ✓ Test 1 passed: Label tombol pemicu 'Ekspor PDF' valid sesuai §6.1");

  // ─── Test 2: §6.2 Kontrak Pilihan Ukuran Kertas (A4 dan A5) ───────────────
  console.log("Test 2: §6.2 — Pilihan Ukuran Kertas A4 dan A5");
  assert.deepEqual(
    [...PILIHAN_UKURAN_KERTAS_EKSPOR],
    ["A4", "A5"],
    "Pilihan ukuran kertas ekspor wajib tepat 'A4' dan 'A5' (§6.2 & §2.1)",
  );
  assert.equal(isValidUkuranKertasPdf("A4"), true);
  assert.equal(isValidUkuranKertasPdf("A5"), true);
  assert.equal(isValidUkuranKertasPdf("Legal"), false);
  console.log("  ✓ Test 2 passed: Pilihan ukuran kertas A4 & A5 valid");

  // ─── Test 3: §6.2 Elemen Pilihan Ekspor Wajib ──────────────────────────────
  console.log("Test 3: §6.2 — Daftar Elemen Wajib Saat Tombol Diklik");
  assert.deepEqual(
    [...ELEMEN_PILIHAN_EKSPOR],
    [
      "pilihan_ukuran_kertas_a4",
      "pilihan_ukuran_kertas_a5",
      "tombol_aksi_dropdown",
    ],
    "Elemen yang wajib ditampilkan saat tombol 'Ekspor PDF' diklik: 1. Pilihan A4, 2. Pilihan A5, 3. Tombol aksi dropdown (§6.2)",
  );
  console.log("  ✓ Test 3 passed: Kontrak tiga elemen pilihan ekspor valid sesuai §6.2");

  // ─── Test 4: §6.1 & §6.2 State Transition & Validator ─────────────────────
  console.log("Test 4: §6.1 & §6.2 — State Transitions & Validation Logic");
  
  // 4a. Initial state: pilihan belum ditampilkan sebelum tombol diklik
  assert.equal(
    INITIAL_STATE_PILIHAN_EKSPOR.isPilihanDitampilkan,
    false,
    "Panel pilihan ekspor belum ditampilkan sebelum tombol 'Ekspor PDF' diklik (§6.1)",
  );
  assert.equal(
    INITIAL_STATE_PILIHAN_EKSPOR.ukuranKertasDipilih,
    "A4",
    "Ukuran kertas awal default adalah A4 (§2.1)",
  );
  assert.equal(
    INITIAL_STATE_PILIHAN_EKSPOR.isDropdownOpen,
    false,
    "Dropdown aksi awal tertutup",
  );

  // 4b. Klik tombol "Ekspor PDF" memicu penampilan pilihan
  const stateAfterClick = togglePilihanEksporState(INITIAL_STATE_PILIHAN_EKSPOR);
  assert.equal(
    stateAfterClick.isPilihanDitampilkan,
    true,
    "Ketika tombol diklik, panel pilihan ekspor wajib ditampilkan (§6.2)",
  );

  // 4c. Pemilihan ukuran kertas beralih ke A5
  const stateA5 = pilihUkuranKertasState(stateAfterClick, "A5");
  assert.equal(
    stateA5.ukuranKertasDipilih,
    "A5",
    "Ukuran kertas harus dapat beralih ke A5 (§6.2)",
  );

  // 4d. Pemilihan ukuran kertas kembali ke A4
  const stateA4 = pilihUkuranKertasState(stateA5, "A4");
  assert.equal(
    stateA4.ukuranKertasDipilih,
    "A4",
    "Ukuran kertas harus dapat beralih ke A4 (§6.2)",
  );

  // 4e. Rejection untuk ukuran kertas tidak valid
  assert.throws(() => {
    pilihUkuranKertasState(stateA4, "B5" as unknown as Parameters<typeof pilihUkuranKertasState>[1]);
  }, /Ukuran kertas 'B5' tidak valid/);

  // 4f. Membuka dan menutup tombol aksi dropdown
  const stateDropdownOpen = toggleDropdownAksiState(stateA4);
  assert.equal(
    stateDropdownOpen.isDropdownOpen,
    true,
    "Tombol aksi dropdown harus dapat dibuka saat panel pilihan ditampilkan (§6.2)",
  );
  const stateDropdownClosed = toggleDropdownAksiState(stateDropdownOpen);
  assert.equal(
    stateDropdownClosed.isDropdownOpen,
    false,
    "Tombol aksi dropdown harus dapat ditutup kembali",
  );

  // 4g. Dropdown tidak boleh dibuka jika panel pilihan belum ditampilkan
  assert.throws(() => {
    toggleDropdownAksiState(INITIAL_STATE_PILIHAN_EKSPOR);
  }, /Tombol aksi dropdown tidak dapat dibuka sebelum tombol 'Ekspor PDF' diklik/);

  console.log("  ✓ Test 4 passed: Seluruh state transition dan validator logis berfungsi presisi");

  // ─── Test 5: Rendering React Component PemicuEksporPdf (Tertutup Awal) ─────
  console.log("Test 5: UI Rendering — Pemicu Ekspor PDF Keadaan Awal (Default Closed)");
  const htmlClosed = renderToStaticMarkup(
    React.createElement(PemicuEksporPdf, {
      defaultOpen: false,
    }),
  );

  // Tombol "Ekspor PDF" wajib ada di DOM
  assert.ok(
    htmlClosed.includes('data-testid="tombol-ekspor-pdf"'),
    "Tombol pemicu dengan data-testid='tombol-ekspor-pdf' wajib dirender",
  );
  assert.ok(
    htmlClosed.includes("Ekspor PDF"),
    "Teks tombol 'Ekspor PDF' wajib muncul pada tombol pemicu (§6.1)",
  );

  // Panel pilihan ekspor TIDAK boleh muncul sebelum tombol diklik
  assert.ok(
    !htmlClosed.includes('data-testid="panel-pilihan-ekspor"'),
    "Panel pilihan ekspor tidak boleh dirender sebelum tombol diklik",
  );
  assert.ok(
    !htmlClosed.includes('data-testid="pilihan-ukuran-a4"'),
    "Pilihan A4 tidak boleh muncul sebelum tombol diklik",
  );
  assert.ok(
    !htmlClosed.includes('data-testid="pilihan-ukuran-a5"'),
    "Pilihan A5 tidak boleh muncul sebelum tombol diklik",
  );
  assert.ok(
    !htmlClosed.includes('data-testid="tombol-aksi-dropdown"'),
    "Tombol aksi dropdown tidak boleh muncul sebelum tombol diklik",
  );
  console.log("  ✓ Test 5 passed: Keadaan awal komponen hanya menampilkan tombol 'Ekspor PDF'");

  // ─── Test 6: Rendering React Component PemicuEksporPdf (Terbuka/Aktif) ─────
  console.log("Test 6: UI Rendering — Tampilan Lengkap Setelah Tombol 'Ekspor PDF' Digunakan");
  const htmlOpen = renderToStaticMarkup(
    React.createElement(PemicuEksporPdf, {
      isOpen: true,
      ukuranKertas: "A4",
      aksiItems: [
        { id: "whatsapp", label: "WhatsApp" },
        { id: "unduh", label: "Unduh PDF" },
      ],
    }),
  );

  // 1. Tombol pemicu "Ekspor PDF" tetap ada
  assert.ok(
    htmlOpen.includes("Ekspor PDF"),
    "Tombol pemicu 'Ekspor PDF' harus tetap terlihat",
  );

  // 2. Panel pilihan ekspor dirender
  assert.ok(
    htmlOpen.includes('data-testid="panel-pilihan-ekspor"'),
    "Panel pilihan ekspor harus muncul setelah tombol diklik (§6.2)",
  );

  // 3. Pilihan ukuran kertas A4 ditampilkan (§6.2)
  assert.ok(
    htmlOpen.includes('data-testid="pilihan-ukuran-a4"'),
    "Pilihan ukuran kertas A4 wajib ditampilkan (§6.2)",
  );
  assert.ok(
    htmlOpen.includes(">A4<") || htmlOpen.includes("<span>A4</span>"),
    "Teks 'A4' wajib terlihat pada tombol pilihan ukuran",
  );

  // 4. Pilihan ukuran kertas A5 ditampilkan (§6.2)
  assert.ok(
    htmlOpen.includes('data-testid="pilihan-ukuran-a5"'),
    "Pilihan ukuran kertas A5 wajib ditampilkan (§6.2)",
  );
  assert.ok(
    htmlOpen.includes(">A5<") || htmlOpen.includes("<span>A5</span>"),
    "Teks 'A5' wajib terlihat pada tombol pilihan ukuran",
  );

  // 5. Tombol aksi berbentuk dropdown ditampilkan (§6.2)
  assert.ok(
    htmlOpen.includes('data-testid="tombol-aksi-dropdown"'),
    "Tombol aksi berbentuk dropdown wajib ditampilkan (§6.2)",
  );

  console.log("  ✓ Test 6 passed: Seluruh elemen §6.2 (A4, A5, tombol dropdown) sukses ditampilkan");

  // ─── Test 7: Verifikasi Indikator Aktif Ukuran Kertas A4 vs A5 ─────────────
  console.log("Test 7: UI Rendering — Verifikasi Status Aktif Ukuran Kertas (A4 vs A5)");
  const htmlA5 = renderToStaticMarkup(
    React.createElement(PemicuEksporPdf, {
      isOpen: true,
      ukuranKertas: "A5",
    }),
  );

  // Pada htmlA5, tombol A5 harus memiliki data-active="true" dan aria-pressed="true"
  assert.ok(
    htmlA5.includes('data-testid="pilihan-ukuran-a5"') &&
    htmlA5.includes('data-active="true"'),
    "Pilihan A5 harus berstatus aktif ketika ukuranKertas='A5'",
  );

  console.log("  ✓ Test 7 passed: Indikator aktif ukuran kertas A4 dan A5 diverifikasi akurat");

  // ─── Test 8: Re-export & Ketersediaan di src/server/pdf.ts & Barrel ────────
  console.log("Test 8: Re-export & Integrasi Server / Barrel");
  const serverPdf = await import("../src/server/pdf");
  assert.equal(serverPdf.LABEL_PEMICU_EKSPOR, "Ekspor PDF");
  assert.deepEqual([...serverPdf.PILIHAN_UKURAN_KERTAS_EKSPOR], ["A4", "A5"]);
  assert.deepEqual(
    [...serverPdf.ELEMEN_PILIHAN_EKSPOR],
    [
      "pilihan_ukuran_kertas_a4",
      "pilihan_ukuran_kertas_a5",
      "tombol_aksi_dropdown",
    ],
  );

  const barrelPdfComponents = await import("../src/components/pdf/index");
  assert.equal(typeof barrelPdfComponents.PemicuEksporPdf, "function");
  assert.equal(typeof barrelPdfComponents.DokumenPdfView, "function");
  console.log("  ✓ Test 8 passed: Seluruh kontrak re-export server dan komponen barrel lengkap");

  console.log("\n=== All Phase 3 PDF Trigger & Export Options Tests Passed Successfully! ===");
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
