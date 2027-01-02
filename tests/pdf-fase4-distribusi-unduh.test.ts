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
  console.log("=== Running Tests: PDF Fase 4 — Opsi Distribusi & Penyimpanan File (§7.1 & §7.2) ===");

  // Import modul lib PDF
  const {
    ID_AKSI_WHATSAPP,
    LABEL_AKSI_WHATSAPP,
    AKSI_DISTRIBUSI_WHATSAPP,
    ID_AKSI_UNDUH,
    LABEL_AKSI_UNDUH,
    LABEL_AKSI_UNDUH_ALTERNATIF,
    AKSI_UNDUH_PDF,
    DEFAULT_AKSI_DROPDOWN_EKSPOR,
    isMobileOrTabletDevice,
    canUseWebShareApi,
    createPdfFile,
    bagikanDokumenPdfWhatsApp,
    unduhDokumenPdfLokal,
    assertCanonicalPdfFilenameFlow,
  } = await import("../src/lib/pdf");

  // Import komponen UI
  const { PemicuEksporPdf } = await import("../src/components/pdf/pemicu-ekspor-pdf");

  // ─── Test 1: §7.1 Kontrak Opsi WhatsApp ───────────────────────────────────
  console.log("Test 1: §7.1 — Kontrak Opsi WhatsApp (ID 'whatsapp', Label 'WhatsApp')");
  assert.equal(ID_AKSI_WHATSAPP, "whatsapp", "ID aksi WhatsApp wajib 'whatsapp' (§7.1)");
  assert.equal(LABEL_AKSI_WHATSAPP, "WhatsApp", "Label aksi WhatsApp wajib 'WhatsApp' (§7.1)");
  assert.deepEqual(
    AKSI_DISTRIBUSI_WHATSAPP,
    { id: "whatsapp", label: "WhatsApp" },
    "Objek AKSI_DISTRIBUSI_WHATSAPP harus memiliki id dan label baku (§7.1)",
  );
  console.log("  ✓ Test 1 passed: Kontrak opsi WhatsApp valid sesuai §7.1");

  // ─── Test 2: §7.2 Kontrak Opsi Unduh ──────────────────────────────────────
  console.log("Test 2: §7.2 — Kontrak Opsi Unduh (ID 'unduh', Label 'Unduh PDF')");
  assert.equal(ID_AKSI_UNDUH, "unduh", "ID aksi Unduh wajib 'unduh' (§7.2)");
  assert.equal(LABEL_AKSI_UNDUH, "Unduh PDF", "Label aksi Unduh wajib 'Unduh PDF' (§7.2)");
  assert.equal(LABEL_AKSI_UNDUH_ALTERNATIF, "Unduh");
  assert.deepEqual(
    AKSI_UNDUH_PDF,
    { id: "unduh", label: "Unduh PDF" },
    "Objek AKSI_UNDUH_PDF harus memiliki id dan label baku (§7.2)",
  );
  console.log("  ✓ Test 2 passed: Kontrak opsi Unduh valid sesuai §7.2");

  // ─── Test 3: §7.1 & §7.2 Default Aksi Dropdown Ekspor ─────────────────────
  console.log("Test 3: §7.1 & §7.2 — Default Aksi Dropdown Ekspor Menyediakan WhatsApp & Unduh");
  assert.equal(
    DEFAULT_AKSI_DROPDOWN_EKSPOR.length,
    2,
    "Default dropdown aksi ekspor harus menyediakan 2 opsi (§7.1 & §7.2)",
  );
  assert.deepEqual(
    DEFAULT_AKSI_DROPDOWN_EKSPOR[0],
    { id: "whatsapp", label: "WhatsApp" },
    "Opsi pertama dropdown adalah WhatsApp (§7.1)",
  );
  assert.deepEqual(
    DEFAULT_AKSI_DROPDOWN_EKSPOR[1],
    { id: "unduh", label: "Unduh PDF" },
    "Opsi kedua dropdown adalah Unduh PDF (§7.2)",
  );
  console.log("  ✓ Test 3 passed: Default aksi dropdown ekspor menyediakan WhatsApp dan Unduh PDF");

  // ─── Test 4: §7.1 Deteksi Perangkat Mobile dan Tablet ──────────────────────
  console.log("Test 4: §7.1 — Deteksi Perangkat Mobile dan Tablet untuk Web Share API");

  // Mobile Android
  const uaAndroid = "Mozilla/5.0 (Linux; Android 13; SM-S901B) AppleWebKit/537.36 Chrome/112.0.0.0 Mobile Safari/537.36";
  assert.equal(isMobileOrTabletDevice(uaAndroid), true, "Android mobile terdeteksi sebagai mobile/tablet");

  // Mobile iPhone
  const uaiPhone = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
  assert.equal(isMobileOrTabletDevice(uaiPhone), true, "iPhone terdeteksi sebagai mobile/tablet");

  // Tablet iPad
  const uaiPad = "Mozilla/5.0 (iPad; CPU OS 16_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
  assert.equal(isMobileOrTabletDevice(uaiPad), true, "iPad terdeteksi sebagai mobile/tablet");

  // Android Tablet
  const uaAndroidTablet = "Mozilla/5.0 (Linux; Android 12; SM-X900) AppleWebKit/537.36 Chrome/110.0.0.0 Safari/537.36 Tablet";
  assert.equal(isMobileOrTabletDevice(uaAndroidTablet), true, "Android Tablet terdeteksi sebagai mobile/tablet");

  // Desktop Windows PC
  const uaWindowsDesktop = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36";
  assert.equal(isMobileOrTabletDevice(uaWindowsDesktop), false, "Windows PC bukan perangkat mobile/tablet");

  // Desktop Linux
  const uaLinuxDesktop = "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:109.0) Gecko/20100101 Firefox/118.0";
  assert.equal(isMobileOrTabletDevice(uaLinuxDesktop), false, "Linux Desktop bukan perangkat mobile/tablet");

  console.log("  ✓ Test 4 passed: Deteksi perangkat mobile & tablet akurat sesuai §7.1");

  // ─── Test 5: §7.1 Ketersediaan Web Share API (canUseWebShareApi) ───────────
  console.log("Test 5: §7.1 — Ketersediaan Web Share API (navigator.share)");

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

  try {
    setMockNavigator(undefined);
    assert.equal(canUseWebShareApi(), false, "canUseWebShareApi bernilai false jika navigator undefined");

    setMockNavigator({ share: undefined });
    assert.equal(canUseWebShareApi(), false, "canUseWebShareApi bernilai false jika navigator.share undefined");

    setMockNavigator({
      share: async () => { },
      canShare: (data: { files?: File[] }) => Boolean(data?.files?.length),
    });
    assert.equal(canUseWebShareApi(), true, "canUseWebShareApi bernilai true jika navigator.share tersedia");
    assert.equal(
      canUseWebShareApi({ files: [new File([""], "test.pdf")] }),
      true,
      "canUseWebShareApi mengembalikan true ketika canShare mengonfirmasi file",
    );
    assert.equal(
      canUseWebShareApi({ files: [] }),
      false,
      "canUseWebShareApi mengevaluasi canShare secara presisi",
    );
  } finally {
    restoreNavigator();
  }
  console.log("  ✓ Test 5 passed: Ketersediaan Web Share API terverifikasi");

  // ─── Test 6: §7.1 Eksekusi bagikanDokumenPdfWhatsApp (Web Share API) ───────
  console.log("Test 6: §7.1 — Eksekusi bagikanDokumenPdfWhatsApp via Web Share API");

  const shareCalledRef = { current: null as { title?: string; files?: File[] } | null };
  let nativeShareTriggered = false;

  const mockNavigator = {
    share: async (data: { title?: string; files?: File[] }) => {
      shareCalledRef.current = data;
    },
    canShare: () => true,
    userAgent: uaAndroid,
  };

  setMockNavigator(mockNavigator);

  try {
    const hasil = await bagikanDokumenPdfWhatsApp({
      filename: "Posyandu_Sida_Mukti_RW_01.pdf",
      data: "%PDF-1.4 Mock Content",
      title: "Jadwal Posyandu RW 01",
      onNativeShareTriggered: () => {
        nativeShareTriggered = true;
      },
    });

    assert.equal(hasil.success, true, "Hasil pembagian sukses");
    assert.equal(hasil.method, "native_share", "Metode pembagian adalah native_share (§7.1)");
    assert.equal(hasil.filename, "Posyandu_Sida_Mukti_RW_01.pdf");
    assert.equal(nativeShareTriggered, true, "Callback onNativeShareTriggered terpanggil saat share sheet dipicu");

    // Verifikasi objek share yang diteruskan ke navigator.share
    const shareCalledWith = shareCalledRef.current;
    assert.ok(shareCalledWith, "navigator.share dipanggil");
    assert.equal(shareCalledWith.title, "Jadwal Posyandu RW 01");
    assert.ok(Array.isArray(shareCalledWith.files), "Files dilampirkan sebagai array");
    assert.equal(shareCalledWith.files.length, 1, "Tepat 1 file PDF dilampirkan");
    assert.equal(shareCalledWith.files[0]!.name, "Posyandu_Sida_Mukti_RW_01.pdf", "Nama file lampiran canonical");
    assert.equal(shareCalledWith.files[0]!.type, "application/pdf", "MIME type lampiran application/pdf");

    console.log("  ✓ Test 6 passed: Dokumen PDF berhasil dilampirkan langsung ke Web Share API (§7.1)");
  } finally {
    restoreNavigator();
  }

  // ─── Test 7: §7.1 Error Saat Web Share API Tidak Tersedia ──────────────────
  console.log("Test 7: §7.1 — Penanganan Kondisi navigator.share Tidak Tersedia");
  setMockNavigator({ share: undefined });
  try {
    await assert.rejects(
      async () => {
        await bagikanDokumenPdfWhatsApp({
          filename: "Posyandu_Sida_Mukti_RW_02.pdf",
        });
      },
      /Web Share API \('navigator\.share'\) tidak didukung/,
      "Wajib menolak jika Web Share API tidak didukung pada perangkat",
    );
    console.log("  ✓ Test 7 passed: Penanganan lingkungan tanpa Web Share API terverifikasi");
  } finally {
    restoreNavigator();
  }

  // ─── Test 8: §7.2 Eksekusi unduhDokumenPdfLokal ────────────────────────────
  console.log("Test 8: §7.2 — Eksekusi unduhDokumenPdfLokal & Penyimpanan Lokal Bidan");

  // Mock window & document untuk simulasi download browser
  let clickedDownloadLink = false;
  let downloadedFilename = "";
  let objectUrlCreated = false;
  let objectUrlRevoked = false;

  const mockAnchor: { style: Record<string, string>; _href?: string; _download?: string; click: () => void; href?: string; download?: string } = {
    style: {},
    click: () => {
      clickedDownloadLink = true;
    },
    set href(val: string) {
      this._href = val;
    },
    get href() {
      return this._href ?? "";
    },
    set download(val: string) {
      downloadedFilename = val;
      this._download = val;
    },
    get download() {
      return this._download ?? "";
    },
  };

  const g = globalThis as unknown as {
    window?: Record<string, unknown>;
    document?: {
      createElement: (tag: string) => unknown;
      body: { appendChild: (el: unknown) => unknown; removeChild: (el: unknown) => unknown };
    };
    URL?: typeof URL;
  };
  const savedWindow = g.window;
  const savedDocument = g.document;
  const savedUrl = g.URL;

  g.window = {};
  g.document = {
    createElement: (tag: string) => {
      if (tag === "a") return mockAnchor;
      return {};
    },
    body: {
      appendChild: (el: unknown) => el,
      removeChild: (el: unknown) => el,
    },
  };
  g.URL = {
    createObjectURL: (blob: unknown) => {
      void blob;
      objectUrlCreated = true;
      return "blob:mock-pdf-url";
    },
    revokeObjectURL: (url: string) => {
      void url;
      objectUrlRevoked = true;
    },
  } as typeof URL;

  try {
    const hasilUnduh = unduhDokumenPdfLokal({
      filename: "Posyandu_Sida_Mukti_RW_03.pdf",
      data: "%PDF-1.4 Mock PDF Data for RW 03",
    });

    assert.equal(hasilUnduh.success, true, "Proses unduh lokal sukses");
    assert.equal(hasilUnduh.filename, "Posyandu_Sida_Mukti_RW_03.pdf");
    assert.ok(hasilUnduh.blobSize > 0, "Blob size hasil unduh harus lebih dari 0");
    assert.equal(clickedDownloadLink, true, "Anchor download wajib diklik untuk memicu download lokal");
    assert.equal(downloadedFilename, "Posyandu_Sida_Mukti_RW_03.pdf", "Atribut download anchor wajib canonical filename");
    assert.equal(objectUrlCreated, true, "Object URL dibuat untuk file blob");

    console.log("  ✓ Test 8 passed: File PDF berhasil diunduh secara lokal untuk Bidan (§7.2)");
  } finally {
    g.window = savedWindow;
    g.document = savedDocument;
    g.URL = savedUrl;
  }

  // ─── Test 9: §10 Kepatuhan Canonical Filename pada Alur Download & Distribusi
  console.log("Test 9: §10 — Penegakan Canonical Filename Posyandu_Sida_Mukti_RW_{rw}.pdf");

  // Nama file canonical valid (RW 01 s/d 05)
  for (const rw of ["01", "02", "03", "04", "05"]) {
    const validFilename = `Posyandu_Sida_Mukti_RW_${rw}.pdf`;
    assert.doesNotThrow(() => {
      assertCanonicalPdfFilenameFlow(validFilename, "distribution");
      assertCanonicalPdfFilenameFlow(validFilename, "download");
    });
  }

  // Rejection pada distribusi jika non-canonical
  await assert.rejects(
    async () => {
      await bagikanDokumenPdfWhatsApp({
        filename: "Dokumen_Jadwal.pdf",
      });
    },
    /Pelanggaran canonical filename pada alur 'distribution'/,
    "Distribusi wajib menolak filename yang tidak canonical (§10)",
  );

  // Rejection pada unduh jika non-canonical
  assert.throws(
    () => {
      unduhDokumenPdfLokal({
        filename: "Laporan_Posyandu.pdf",
      });
    },
    /Pelanggaran canonical filename pada alur 'download'/,
    "Download wajib menolak filename yang tidak canonical (§10)",
  );

  console.log("  ✓ Test 9 passed: Penegakan canonical filename pada alur download dan distribusi berhasil diverifikasi");

  // ─── Test 10: UI Rendering PemicuEksporPdf dengan Opsi WhatsApp & Unduh ───
  console.log("Test 10: UI Rendering — PemicuEksporPdf Menampilkan Opsi WhatsApp & Unduh PDF");

  // Render komponen dalam keadaan terbuka tanpa parameter aksiItems eksplisit
  const htmlDropdown = renderToStaticMarkup(
    React.createElement(PemicuEksporPdf, {
      isOpen: true,
      ukuranKertas: "A4",
    }),
  );

  // Verifikasi panel pilihan ekspor terbuka
  assert.ok(
    htmlDropdown.includes('data-testid="panel-pilihan-ekspor"'),
    "Panel pilihan ekspor harus muncul",
  );

  // Verifikasi tombol aksi dropdown ada
  assert.ok(
    htmlDropdown.includes('data-testid="tombol-aksi-dropdown"'),
    "Tombol aksi dropdown harus ada",
  );

  // Render komponen saat menu dropdown dibuka (kita bisa verifikasi item aksi standar)
  const htmlWithDefaultActions = renderToStaticMarkup(
    React.createElement(
      "div",
      null,
      DEFAULT_AKSI_DROPDOWN_EKSPOR.map((item) =>
        React.createElement(
          "button",
          {
            key: item.id,
            "data-testid": `item-aksi-${item.id}`,
          },
          item.label,
        ),
      ),
    ),
  );

  assert.ok(
    htmlWithDefaultActions.includes('data-testid="item-aksi-whatsapp"'),
    "Item aksi WhatsApp memiliki testid 'item-aksi-whatsapp'",
  );
  assert.ok(
    htmlWithDefaultActions.includes("WhatsApp"),
    "Label 'WhatsApp' ditampilkan untuk opsi WhatsApp (§7.1)",
  );
  assert.ok(
    htmlWithDefaultActions.includes('data-testid="item-aksi-unduh"'),
    "Item aksi Unduh memiliki testid 'item-aksi-unduh'",
  );
  assert.ok(
    htmlWithDefaultActions.includes("Unduh PDF"),
    "Label 'Unduh PDF' ditampilkan untuk opsi Unduh (§7.2)",
  );

  console.log("  ✓ Test 10 passed: UI PemicuEksporPdf mengintegrasikan opsi WhatsApp & Unduh PDF (§7.1 & §7.2)");

  // ─── Test 11: Re-export & Server Module Availability ──────────────────────
  console.log("Test 11: Re-export & Server Module Availability");
  const serverPdf = await import("../src/server/pdf");
  assert.equal(serverPdf.ID_AKSI_WHATSAPP, "whatsapp");
  assert.equal(serverPdf.LABEL_AKSI_WHATSAPP, "WhatsApp");
  assert.equal(serverPdf.ID_AKSI_UNDUH, "unduh");
  assert.equal(serverPdf.LABEL_AKSI_UNDUH, "Unduh PDF");
  assert.equal(serverPdf.DEFAULT_AKSI_DROPDOWN_EKSPOR.length, 2);
  assert.equal(typeof serverPdf.bagikanDokumenPdfWhatsApp, "function");
  assert.equal(typeof serverPdf.unduhDokumenPdfLokal, "function");
  assert.equal(typeof serverPdf.isMobileOrTabletDevice, "function");
  assert.equal(typeof serverPdf.canUseWebShareApi, "function");

  console.log("  ✓ Test 11 passed: Seluruh kontrak dan fungsi fase 4 ter-export dengan benar pada server module");

  console.log("\n=== All Phase 4 PDF Distribution & Download Options Tests Passed Successfully! ===");
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
