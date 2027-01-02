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
  console.log("=== Running Tests: PDF Fase 5 — Mekanisme Fallback Web Share API (§8 & §9) ===");

  // Import modul lib PDF
  const {
    PESAN_FALLBACK_MANUAL_SHARE,
    PESAN_PEMBATALAN_PENGGUNA,
    PESAN_ERROR_PEMBENTUKAN_PDF,
    PESAN_ERROR_UNDUH_LOKAL_GAGAL,
    isShareAbortError,
    distribusikanDokumenPdfWhatsAppWithFallback,
  } = await import("../src/lib/pdf");

  // Import komponen UI
  const { PemicuEksporPdf } = await import("../src/components/pdf/pemicu-ekspor-pdf");

  // Mocking helper untuk navigator
  const origNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  function setMockNavigator(val: unknown) {
    Object.defineProperty(globalThis, "navigator", {
      value: val,
      configurable: true,
      writable: true,
    });
  }
  function restoreNavigator() {
    if (origNavigatorDescriptor) {
      Object.defineProperty(globalThis, "navigator", origNavigatorDescriptor);
    }
  }

  // ─── Test 1: §8.1 & §9.3 Standar Pesan Baku Fallback & Deteksi Error ───────
  console.log("Test 1: §8.1 & §9.3 — Definisi Standar Pesan Baku & Deteksi AbortError");
  assert.equal(
    PESAN_FALLBACK_MANUAL_SHARE,
    "Perangkat atau browser tidak mendukung fitur berbagi langsung. File PDF telah diunduh ke perangkat Anda. Silakan bagikan file tersebut secara manual melalui aplikasi yang tersedia, termasuk WhatsApp apabila tersedia.",
    "Pesan instruksi manual fallback wajib sesuai rumusan standar §8.1 & §9.3",
  );
  assert.equal(
    PESAN_PEMBATALAN_PENGGUNA,
    "Proses pembagian dibatalkan oleh pengguna.",
    "Pesan pembatalan pengguna wajib sesuai rumusan standar §9.2",
  );
  assert.equal(
    PESAN_ERROR_PEMBENTUKAN_PDF,
    "Pembentukan file PDF gagal sebelum proses distribusi dimulai. Halaman tetap dapat digunakan, silakan coba beberapa saat lagi.",
    "Pesan kegagalan pembentukan PDF wajib menegaskan halaman tetap dapat digunakan §9.1",
  );
  assert.equal(
    PESAN_ERROR_UNDUH_LOKAL_GAGAL,
    "Gagal mengunduh file PDF ke perangkat Anda. File belum berhasil disimpan.",
    "Pesan kegagalan unduh lokal wajib menegaskan file belum berhasil disimpan §9.3",
  );

  // Verifikasi deteksi AbortError
  const abortDomException = { name: "AbortError", message: "The user aborted a request." };
  const genericError = new Error("Network request failed");
  const cancelMsgError = new Error("Share canceled");

  assert.equal(isShareAbortError(abortDomException), true, "AbortError terdeteksi sebagai pembatalan pengguna");
  assert.equal(isShareAbortError(cancelMsgError), true, "Message 'Share canceled' terdeteksi sebagai pembatalan");
  assert.equal(isShareAbortError(genericError), false, "Generic error bukan pembatalan pengguna");
  assert.equal(isShareAbortError(null), false, "Null bukan pembatalan pengguna");
  console.log("  ✓ Test 1 passed: Standar pesan baku & deteksi AbortError terverifikasi");

  // ─── Test 2: §8.1 Fallback Saat Browser Tidak Mendukung Web Share API ─────
  console.log("Test 2: §8.1 — Fallback Otomatis Unduh Lokal & Instruksi Manual saat Web Share API Tidak Didukung");

  let downloadInvoked = false;
  let downloadedFilename = "";

  setMockNavigator({
    share: undefined, // Web Share API tidak didukung
  });

  try {
    const hasil = await distribusikanDokumenPdfWhatsAppWithFallback({
      filename: "Posyandu_Sida_Mukti_RW_01.pdf",
      data: "%PDF-1.4 Content",
      customDownloader: (params) => {
        downloadInvoked = true;
        downloadedFilename = params.filename;
        return { success: true, filename: params.filename, blobSize: 100 };
      },
    });

    assert.equal(hasil.status, "fallback_unduh_berhasil", "Status hasil wajib fallback_unduh_berhasil");
    assert.equal(hasil.sukses, true, "Operasi fallback dianggap sukses");
    assert.equal(hasil.isFallbackExecuted, true, "Flag isFallbackExecuted bernilai true (§8.1)");
    assert.equal(hasil.isFileSavedLocally, true, "File tercatat berhasil disimpan secara lokal");
    assert.equal(downloadInvoked, true, "Sistem wajib otomatis mengunduh file PDF secara lokal (§8.1 butir 1)");
    assert.equal(downloadedFilename, "Posyandu_Sida_Mukti_RW_01.pdf", "Filename unduhan mematuhi format canonical §10");
    assert.equal(hasil.isUserCancellation, false, "Bukan pembatalan pengguna");
    assert.equal(
      hasil.instruksiManual,
      PESAN_FALLBACK_MANUAL_SHARE,
      "Sistem wajib memunculkan instruksi pembagian manual (§8.1 butir 2)",
    );
    // Verifikasi larangan menyimpulkan WhatsApp tidak terpasang
    assert.ok(
      !hasil.pesan.toLowerCase().includes("whatsapp tidak terpasang"),
      "Sistem tidak boleh menyimpulkan bahwa WhatsApp tidak terpasang (§9.3)",
    );

    console.log("  ✓ Test 2 passed: Fallback otomatis download & instruksi manual berjalan sesuai §8.1");
  } finally {
    restoreNavigator();
  }

  // ─── Test 3: §9.1 Kegagalan Pembentukan PDF Sebelum Proses Dimulai ────────
  console.log("Test 3: §9.1 — Penanganan Pembentukan File PDF Gagal Sebelum Proses Dimulai");

  let shareAttempted = false;
  let downloadAttempted = false;

  setMockNavigator({
    share: async () => {
      shareAttempted = true;
    },
    canShare: () => true,
  });

  try {
    const hasil = await distribusikanDokumenPdfWhatsAppWithFallback({
      filename: "Posyandu_Sida_Mukti_RW_02.pdf",
      generatePdf: async () => {
        throw new Error("Simulasi gagal query database jadwal atau render PDF");
      },
      customDownloader: () => {
        downloadAttempted = true;
        return { success: true, filename: "test.pdf", blobSize: 0 };
      },
    });

    assert.equal(hasil.status, "error_pembentukan_pdf", "Status adalah error_pembentukan_pdf (§9.1)");
    assert.equal(hasil.sukses, false, "Operasi bernilai tidak sukses");
    assert.equal(shareAttempted, false, "Web Share API TIDAK boleh dipanggil jika pembentukan gagal (§9.1)");
    assert.equal(downloadAttempted, false, "Download TIDAK boleh dipanggil jika pembentukan gagal (§9.1)");
    assert.equal(hasil.isFallbackExecuted, false);
    assert.equal(hasil.isFileSavedLocally, false);
    assert.equal(
      hasil.pesan,
      PESAN_ERROR_PEMBENTUKAN_PDF,
      "Pesan feedback error pembentukan PDF ditampilkan (§9.1)",
    );
    console.log("  ✓ Test 3 passed: Kegagalan pembentukan PDF dihentikan dengan aman & feedback ditampilkan (§9.1)");
  } finally {
    restoreNavigator();
  }

  // ─── Test 4: §9.2 Deteksi Pembatalan Pengguna (User Cancellation) ─────────
  console.log("Test 4: §9.2 — Deteksi Pembatalan oleh Pengguna (AbortError) Tanpa Fallback Otomatis");

  let fallbackRanOnCancel = false;

  setMockNavigator({
    share: async () => {
      const abortError = new Error("The user aborted a request.");
      abortError.name = "AbortError";
      throw abortError;
    },
    canShare: () => true,
  });

  try {
    const hasil = await distribusikanDokumenPdfWhatsAppWithFallback({
      filename: "Posyandu_Sida_Mukti_RW_03.pdf",
      data: "%PDF-1.4 Content",
      customDownloader: () => {
        fallbackRanOnCancel = true;
        return { success: true, filename: "Posyandu_Sida_Mukti_RW_03.pdf", blobSize: 100 };
      },
    });

    assert.equal(hasil.status, "pembatalan_pengguna", "Status hasil adalah pembatalan_pengguna (§9.2)");
    assert.equal(hasil.isUserCancellation, true, "Wajib diperlakukan sebagai pembatalan pengguna (§9.2)");
    assert.equal(
      hasil.isFallbackExecuted,
      false,
      "Mekanisme fallback pada §9.3 TIDAK dijalankan secara otomatis saat pembatalan pengguna (§9.2)",
    );
    assert.equal(fallbackRanOnCancel, false, "Downloader TIDAK dijalankan secara otomatis");
    assert.equal(hasil.fileDipertahankan, true, "Sistem mempertahankan file hasil ekspor (§9.2)");
    assert.equal(
      hasil.pesan,
      PESAN_PEMBATALAN_PENGGUNA,
      "Menampilkan feedback bahwa proses pembagian dibatalkan oleh pengguna (§9.2)",
    );
    // Verifikasi larangan menyimpulkan WhatsApp tidak terpasang
    assert.ok(
      !hasil.pesan.toLowerCase().includes("whatsapp tidak terpasang"),
      "Bukan sebagai indikasi bahwa WhatsApp tidak terpasang atau tidak dapat dibuka (§9.2)",
    );

    console.log("  ✓ Test 4 passed: Pembatalan pengguna ditangani presisi tanpa memicu fallback otomatis (§9.2)");
  } finally {
    restoreNavigator();
  }

  // ─── Test 5: §9.3 Fallback Saat Eksekusi Share Gagal (Non-Abort Error) ─────
  console.log("Test 5: §9.3 — Fallback Unduh Lokal & Instruksi Manual saat navigator.share Gagal");

  let fallbackDownloaderCalled = false;
  let fallbackDownloadedName = "";

  setMockNavigator({
    share: async () => {
      throw new Error("Internal OS share sheet error / target app failed to open");
    },
    canShare: () => true,
  });

  try {
    const hasil = await distribusikanDokumenPdfWhatsAppWithFallback({
      filename: "Posyandu_Sida_Mukti_RW_04.pdf",
      data: "%PDF-1.4 Content",
      customDownloader: (p) => {
        fallbackDownloaderCalled = true;
        fallbackDownloadedName = p.filename;
        return { success: true, filename: p.filename, blobSize: 200 };
      },
    });

    assert.equal(hasil.status, "fallback_unduh_berhasil");
    assert.equal(hasil.isFallbackExecuted, true, "Fallback otomatis dijalankan saat native share gagal (§9.3)");
    assert.equal(fallbackDownloaderCalled, true, "File PDF diunduh secara lokal (§9.3)");
    assert.equal(fallbackDownloadedName, "Posyandu_Sida_Mukti_RW_04.pdf", "Pola nama file canonical dipertahankan");
    assert.equal(hasil.isFileSavedLocally, true);
    assert.equal(hasil.instruksiManual, PESAN_FALLBACK_MANUAL_SHARE, "Instruksi manual ditampilkan (§9.3)");
    assert.ok(
      !hasil.pesan.toLowerCase().includes("whatsapp tidak terpasang"),
      "Sistem tidak boleh menyimpulkan bahwa WhatsApp tidak terpasang hanya berdasarkan kegagalan navigator.share (§9.3)",
    );

    console.log("  ✓ Test 5 passed: Kegagalan share memicu fallback download lokal & instruksi manual (§9.3)");
  } finally {
    restoreNavigator();
  }

  // ─── Test 6: §9.3 Penanganan Saat Unduh Lokal Gagal ───────────────────────
  console.log("Test 6: §9.3 — Penanganan Error saat Unduh Lokal Gagal");

  setMockNavigator({
    share: undefined, // memicu fallback
  });

  try {
    const hasil = await distribusikanDokumenPdfWhatsAppWithFallback({
      filename: "Posyandu_Sida_Mukti_RW_05.pdf",
      data: "%PDF-1.4 Content",
      customDownloader: () => {
        throw new Error("Izin penyimpanan browser ditolak oleh sistem operasi");
      },
    });

    assert.equal(hasil.status, "fallback_unduh_gagal", "Status hasil adalah fallback_unduh_gagal (§9.3)");
    assert.equal(hasil.sukses, false);
    assert.equal(
      hasil.isFileSavedLocally,
      false,
      "TIDAK boleh menyatakan bahwa file telah berhasil disimpan pada perangkat (§9.3)",
    );
    assert.equal(
      hasil.pesan,
      PESAN_ERROR_UNDUH_LOKAL_GAGAL,
      "Menampilkan feedback error kepada Bidan bahwa unduh gagal (§9.3)",
    );

    console.log("  ✓ Test 6 passed: Kegagalan unduh lokal menampilkan feedback error dan tidak mengklaim tersimpan (§9.3)");
  } finally {
    restoreNavigator();
  }

  // ─── Test 7: §10 Penegakan Canonical Filename pada Seluruh Alur Fallback ──
  console.log("Test 7: §10 — Penegakan Canonical Filename Posyandu_Sida_Mukti_RW_{rw}.pdf");
  await assert.rejects(
    async () => {
      await distribusikanDokumenPdfWhatsAppWithFallback({
        filename: "Dokumen_Sembarang.pdf",
      });
    },
    /Pelanggaran canonical filename pada alur 'distribution'/,
    "Wajib menolak nama file yang tidak canonical pada alur distribusi/fallback",
  );
  console.log("  ✓ Test 7 passed: Canonical filename ditegakkan secara ketat pada alur fallback");

  // ─── Test 8: UI Rendering — PemicuEksporPdf Feedback Pembatalan Pengguna ──
  console.log("Test 8: UI Rendering — PemicuEksporPdf Menampilkan Feedback Pembatalan Pengguna (§9.2)");
  const htmlCancel = renderToStaticMarkup(
    React.createElement(PemicuEksporPdf, {
      isOpen: true,
      feedback: {
        status: "pembatalan_pengguna",
        sukses: false,
        pesan: PESAN_PEMBATALAN_PENGGUNA,
        isUserCancellation: true,
        isFallbackExecuted: false,
        isFileSavedLocally: false,
        fileDipertahankan: true,
        filename: "Posyandu_Sida_Mukti_RW_01.pdf",
      },
    }),
  );

  assert.ok(
    htmlCancel.includes('data-testid="feedback-distribusi-pdf"'),
    "Container feedback dirender",
  );
  assert.ok(
    htmlCancel.includes('data-testid="feedback-pembatalan-pengguna"'),
    "Element feedback pembatalan pengguna dirender",
  );
  assert.ok(
    htmlCancel.includes(PESAN_PEMBATALAN_PENGGUNA),
    "Teks pesan pembatalan pengguna muncul di UI",
  );
  assert.ok(
    htmlCancel.includes('data-testid="tombol-tutup-feedback"'),
    "Tombol tutup feedback tersedia",
  );
  console.log("  ✓ Test 8 passed: UI feedback pembatalan pengguna berhasil dirender");

  // ─── Test 9: UI Rendering — PemicuEksporPdf Instruksi Fallback Manual ─────
  console.log("Test 9: UI Rendering — PemicuEksporPdf Menampilkan Instruksi Manual Share (§8.1 & §9.3)");
  const htmlFallback = renderToStaticMarkup(
    React.createElement(PemicuEksporPdf, {
      isOpen: true,
      feedback: {
        status: "fallback_unduh_berhasil",
        sukses: true,
        pesan: PESAN_FALLBACK_MANUAL_SHARE,
        instruksiManual: PESAN_FALLBACK_MANUAL_SHARE,
        isUserCancellation: false,
        isFallbackExecuted: true,
        isFileSavedLocally: true,
        fileDipertahankan: true,
        filename: "Posyandu_Sida_Mukti_RW_01.pdf",
      },
    }),
  );

  assert.ok(
    htmlFallback.includes('data-testid="feedback-instruksi-manual"'),
    "Element feedback instruksi manual dirender",
  );
  assert.ok(
    htmlFallback.includes("File PDF Berhasil Diunduh"),
    "Judul banner file berhasil diunduh dirender",
  );
  assert.ok(
    htmlFallback.includes(PESAN_FALLBACK_MANUAL_SHARE),
    "Instruksi pembagian manual lengkap ditampilkan kepada Bidan",
  );
  console.log("  ✓ Test 9 passed: UI instruksi manual share berhasil dirender");

  // ─── Test 10: UI Rendering — PemicuEksporPdf Feedback Error Pembentukan ──
  console.log("Test 10: UI Rendering — PemicuEksporPdf Feedback Error Pembentukan PDF (§9.1)");
  const htmlErrorGen = renderToStaticMarkup(
    React.createElement(PemicuEksporPdf, {
      isOpen: true,
      feedback: {
        status: "error_pembentukan_pdf",
        sukses: false,
        pesan: PESAN_ERROR_PEMBENTUKAN_PDF,
        isUserCancellation: false,
        isFallbackExecuted: false,
        isFileSavedLocally: false,
        fileDipertahankan: false,
        filename: "Posyandu_Sida_Mukti_RW_01.pdf",
      },
    }),
  );

  assert.ok(
    htmlErrorGen.includes('data-testid="feedback-error-pembentukan"'),
    "Element feedback error pembentukan PDF dirender",
  );
  assert.ok(
    htmlErrorGen.includes(PESAN_ERROR_PEMBENTUKAN_PDF),
    "Pesan error pembentukan PDF ditampilkan",
  );
  // Pastikan tombol ekspor PDF tetap ada sehingga halaman tetap dapat digunakan (§9.1)
  assert.ok(
    htmlErrorGen.includes('data-testid="tombol-ekspor-pdf"'),
    "Tombol 'Ekspor PDF' tetap ada sehingga halaman tetap dapat digunakan (§9.1)",
  );
  console.log("  ✓ Test 10 passed: UI feedback error pembentukan PDF mempertahankan halaman tetap interaktif");

  // ─── Test 11: UI Rendering — PemicuEksporPdf Feedback Error Unduh Lokal ───
  console.log("Test 11: UI Rendering — PemicuEksporPdf Feedback Error Unduh Lokal Gagal (§9.3)");
  const htmlErrorUnduh = renderToStaticMarkup(
    React.createElement(PemicuEksporPdf, {
      isOpen: true,
      feedback: {
        status: "fallback_unduh_gagal",
        sukses: false,
        pesan: PESAN_ERROR_UNDUH_LOKAL_GAGAL,
        isUserCancellation: false,
        isFallbackExecuted: true,
        isFileSavedLocally: false,
        fileDipertahankan: true,
        filename: "Posyandu_Sida_Mukti_RW_01.pdf",
      },
    }),
  );

  assert.ok(
    htmlErrorUnduh.includes('data-testid="feedback-error-unduh-lokal"'),
    "Element feedback error unduh lokal dirender",
  );
  assert.ok(
    htmlErrorUnduh.includes(PESAN_ERROR_UNDUH_LOKAL_GAGAL),
    "Pesan error unduh lokal gagal ditampilkan",
  );
  console.log("  ✓ Test 11 passed: UI feedback error unduh lokal gagal berhasil diverifikasi");

  // ─── Test 12: Re-export & Server Module Export Check ─────────────────────
  console.log("Test 12: Re-export & Integrasi Server Module");
  const serverPdf = await import("../src/server/pdf");
  assert.equal(typeof serverPdf.distribusikanDokumenPdfWhatsAppWithFallback, "function");
  assert.equal(typeof serverPdf.isShareAbortError, "function");
  assert.equal(typeof serverPdf.PESAN_FALLBACK_MANUAL_SHARE, "string");
  assert.equal(typeof serverPdf.PESAN_PEMBATALAN_PENGGUNA, "string");
  assert.equal(typeof serverPdf.PESAN_ERROR_PEMBENTUKAN_PDF, "string");
  assert.equal(typeof serverPdf.PESAN_ERROR_UNDUH_LOKAL_GAGAL, "string");
  console.log("  ✓ Test 12 passed: Seluruh kontrak & fungsi fase 5 ter-export pada server module");

  console.log("\n=== All Phase 5 Web Share API Fallback & Failure Handling Tests Passed Successfully! ===");
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
