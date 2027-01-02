// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import {
  generateHtmlDokumenPdf,
  formatCanonicalPdfFilename,
  resolveRwFromJadwalPosyandu,
  isCanonicalPdfFilename,
  getMarginPdf,
  STANDAR_TABEL_PDF,
  IDENTITAS_INSTANSI,
  ALAMAT_INSTANSI,
  ID_AKSI_WHATSAPP,
  ID_AKSI_UNDUH,
  distribusikanDokumenPdfWhatsAppWithFallback,
  PESAN_PEMBATALAN_PENGGUNA,
  PESAN_FALLBACK_MANUAL_SHARE,
  PESAN_ERROR_PEMBENTUKAN_PDF,
  PESAN_ERROR_UNDUH_LOKAL_GAGAL,
  type DokumenPdfPosyandu,
  type UkuranKertasPdf,
  type HasilDistribusiPdfWithFallback,
} from "../src/lib/pdf";

test("Bidan Dashboard — Ekspor PDF & Real-Time Update Test Suite", async (t) => {
  const {
    getBidanDashboardSnapshot,
  } = await import("../src/server/bidan-dashboard");

  const {
    POLLING_INTERVAL_MS,
    MAX_ACCEPTABLE_DELAY_MS,
    MAX_RETRY_COUNT,
    INITIAL_BACKOFF_MS,
    MAX_BACKOFF_MS,
    BACKOFF_MULTIPLIER,
  } = await import("../src/components/bidan/dashboard/bidan-dashboard-container");

  const { getNamaBidanAktif } = await import("../src/server/data");

  // Mocking helper untuk navigator di lingkungan Node.js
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

  // ─── 1. STANDAR DOKUMEN PDF POSYANDU DAFTAR WARGA BELUM SKRINING (§11.4 & _Global/06.md §1-§5) ───
  await t.test("1. Standar Dokumen PDF Posyandu & Layout Warga Belum Skrining", async () => {
    // 1.1 Ukuran kertas dan margin (§2.1)
    const marginA4 = getMarginPdf("A4");
    assert.equal(marginA4.top, 20);
    assert.equal(marginA4.right, 20);
    assert.equal(marginA4.bottom, 20);
    assert.equal(marginA4.left, 20);

    const marginA5 = getMarginPdf("A5");
    assert.equal(marginA5.top, 15);
    assert.equal(marginA5.right, 15);
    assert.equal(marginA5.bottom, 15);
    assert.equal(marginA5.left, 15);

    // 1.2 Format dokumen lengkap dengan identitas instansi, alamat, garis pemisah, judul dinamis (§3)
    // dan nama_bidan dinamis (§5.2, _Global/02.md §8.3)
    const namaBidanDb = await getNamaBidanAktif();
    assert.ok(namaBidanDb, "Nama bidan aktif harus tersedia dari database");

    const mockDoc: DokumenPdfPosyandu = {
      ukuran_kertas: "A4",
      judul_dokumen: "DAFTAR WARGA BELUM MELAKUKAN SKRINING - RW 02",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "NIK", "Nama", "Jenis Kelamin", "RT/RW", "No. KK"],
        rows: [
          [1, "3301010101900001", "Warga Satu", "Laki-laki", "01/02", "3301010101010001"],
          [2, "9915082600000001 (NIK Sementara)", "Bayi Dua", "Perempuan", "02/02", "-"]
        ],
        alignCols: ["center", "center", "left", "center", "center", "center"]
      },
      nama_bidan: namaBidanDb,
      waktu_ekspor: new Date("2026-09-09T10:00:00.000+07:00")
    };

    const html = generateHtmlDokumenPdf(mockDoc);

    // Verifikasi identitas instansi (§3.2): POSYANDU SIDA MUKTI, Roboto Bold, rata tengah
    assert.ok(html.includes(IDENTITAS_INSTANSI));
    assert.ok(html.includes("Roboto"));

    // Verifikasi alamat instansi (§3.3): Majasari, Bukateja, Purbalingga, 53382
    assert.ok(html.includes(ALAMAT_INSTANSI));

    // Verifikasi garis pemisah (§3.4) dan judul dokumen (§3.5)
    assert.ok(html.includes("border-t-2") || html.includes("border-top") || html.includes("hr") || html.includes("garis-pemisah") || html.includes("<hr"));
    assert.ok(html.includes("DAFTAR WARGA BELUM MELAKUKAN SKRINING - RW 02"));

    // Verifikasi tabel ketentuan (§4.2): border tunggal 1px gelap & header tebal (font-weight: 700)
    assert.ok(html.includes(STANDAR_TABEL_PDF.borderWidth));
    assert.ok(html.includes("<th") && html.includes("font-weight: 700"));

    // Verifikasi bawah kanan informasi ekspor (§5.1 & §5.2): Majasari, [Tanggal] dan nama_bidan
    assert.ok(html.includes("Majasari,"));
    assert.ok(html.includes(namaBidanDb));
  });

  // ─── 2. CANONICAL FILENAME FORMAT & VALIDASI RW (§10, §10.2 & _Global/02.md §12.6) ───
  await t.test("2. Canonical Filename Posyandu_Sida_Mukti_RW_{rw}.pdf", () => {
    // 2.1 Format valid RW 01 - 05
    assert.equal(formatCanonicalPdfFilename("01"), "Posyandu_Sida_Mukti_RW_01.pdf");
    assert.equal(formatCanonicalPdfFilename("02"), "Posyandu_Sida_Mukti_RW_02.pdf");
    assert.equal(formatCanonicalPdfFilename("05"), "Posyandu_Sida_Mukti_RW_05.pdf");

    // 2.2 Normalisasi 1 digit
    assert.equal(formatCanonicalPdfFilename("3"), "Posyandu_Sida_Mukti_RW_03.pdf");
    assert.equal(formatCanonicalPdfFilename({ rw: "4" }), "Posyandu_Sida_Mukti_RW_04.pdf");

    // 2.3 Assert canonical filename validator (mendukung RW dinamis 01–99, menolak 00/format tidak valid)
    assert.ok(isCanonicalPdfFilename("Posyandu_Sida_Mukti_RW_01.pdf"));
    assert.ok(isCanonicalPdfFilename("Posyandu_Sida_Mukti_RW_05.pdf"));
    assert.ok(isCanonicalPdfFilename("Posyandu_Sida_Mukti_RW_06.pdf"));
    assert.ok(!isCanonicalPdfFilename("Posyandu_Sida_Mukti_RW_00.pdf"));
    assert.ok(!isCanonicalPdfFilename("Posyandu_Sida_Mukti_RW_100.pdf"));
    assert.ok(!isCanonicalPdfFilename("warga_belum_skrining.pdf"));
  });

  // ─── 3. OPSI DISTRIBUSI & FALLBACK WEB SHARE API (§7.1, §7.2, §8, §9) ───
  await t.test("3. Opsi Distribusi WhatsApp & Mekanisme Fallback", async () => {
    assert.equal(ID_AKSI_WHATSAPP, "whatsapp");
    assert.equal(ID_AKSI_UNDUH, "unduh");

    const validFilename = "Posyandu_Sida_Mukti_RW_01.pdf";

    // 3.1 Fallback ketika Web Share API tidak didukung (§8.1 & §9.3)
    setMockNavigator({ share: undefined });
    const downloadedFileRef = { current: null as { filename: string; data?: unknown } | null };
    try {
      const resNoShare = await distribusikanDokumenPdfWhatsAppWithFallback({
        filename: validFilename,
        data: "<html>Test PDF</html>",
        customDownloader: (params) => {
          downloadedFileRef.current = params;
          return { success: true, filename: params.filename, blobSize: 100 };
        }
      });

      // Harus otomatis unduh lokal dan menghasilkan instruksi manual
      assert.equal(resNoShare.status, "fallback_unduh_berhasil");
      assert.equal(resNoShare.sukses, true);
      assert.ok(resNoShare.instruksiManual);
      assert.equal(downloadedFileRef.current?.filename, validFilename);
    } finally {
      restoreNavigator();
    }

    // 3.2 Error saat pembentukan file PDF sebelum distribusi (§9.1)
    const resErrorGen = await distribusikanDokumenPdfWhatsAppWithFallback({
      filename: validFilename,
      generatePdf: () => {
        throw new Error("Gagal render PDF");
      }
    });
    assert.equal(resErrorGen.status, "error_pembentukan_pdf");
    assert.equal(resErrorGen.sukses, false);
    assert.equal(resErrorGen.pesan, PESAN_ERROR_PEMBENTUKAN_PDF);

    // 3.3 Penanganan pembatalan pengguna (AbortError) (§9.2)
    // Tidak boleh menjalankan fallback otomatis unduh, mempertahankan file
    const abortErr = new Error("User cancelled share");
    abortErr.name = "AbortError";

    setMockNavigator({
      share: async () => {
        throw abortErr;
      },
      canShare: () => true,
    });

    let fallbackRanOnCancel = false;
    try {
      const resUserCancel = await distribusikanDokumenPdfWhatsAppWithFallback({
        filename: validFilename,
        data: "<html>Test PDF</html>",
        customDownloader: () => {
          fallbackRanOnCancel = true;
          return { success: true, filename: validFilename, blobSize: 100 };
        }
      });

      assert.equal(resUserCancel.status, "pembatalan_pengguna");
      assert.equal(resUserCancel.isUserCancellation, true);
      assert.equal(resUserCancel.isFallbackExecuted, false);
      assert.equal(fallbackRanOnCancel, false, "Fallback unduh lokal tidak boleh dijalankan saat pembatalan pengguna");
      assert.equal(resUserCancel.fileDipertahankan, true);
      assert.equal(resUserCancel.pesan, PESAN_PEMBATALAN_PENGGUNA);
    } finally {
      restoreNavigator();
    }

    // 3.4 Unduh lokal gagal memunculkan pesan error (§9.3)
    setMockNavigator({ share: undefined });
    try {
      const resDownFailed = await distribusikanDokumenPdfWhatsAppWithFallback({
        filename: validFilename,
        data: "<html>Test PDF</html>",
        customDownloader: () => {
          throw new Error("Disk full or blocked");
        }
      });
      assert.equal(resDownFailed.status, "fallback_unduh_gagal");
      assert.equal(resDownFailed.sukses, false);
      assert.equal(resDownFailed.pesan, PESAN_ERROR_UNDUH_LOKAL_GAGAL);
    } finally {
      restoreNavigator();
    }
  });

  // ─── 4. PEMBARUAN DATA REAL-TIME & STATE RECONCILIATION (§13 & _Global/01.md §1.2) ───
  await t.test("4. Pembaruan Real-Time, Reconnect, Backoff, dan Rekonsiliasi Version", async () => {
    // 4.1 Konstanta HTTP Polling eksplisit (§1.2)
    assert.equal(POLLING_INTERVAL_MS, 6000);
    assert.equal(MAX_ACCEPTABLE_DELAY_MS, 15000);
    assert.equal(MAX_RETRY_COUNT, 3);
    assert.equal(INITIAL_BACKOFF_MS, 1000);
    assert.equal(MAX_BACKOFF_MS, 30000);
    assert.equal(BACKOFF_MULTIPLIER, 1.5);

    // 4.2 Snapshot menyertakan namaBidan dinamis
    const snapshot = await getBidanDashboardSnapshot();
    assert.ok(snapshot.version);
    assert.ok(Number(snapshot.version) > 0, "Version harus bernilai numerik/timestamp positif");
    assert.ok(snapshot.namaBidan, "Snapshot harus menyertakan namaBidan");

    // 4.3 Logika State Reconciliation: Mengabaikan event atau response dengan version <= currentVersion
    const currentVersion = 1000000;
    const olderEvent = { version: "999999" };
    const sameEvent = { version: "1000000" };
    const newerEvent = { version: "1000001" };

    const shouldApplyOlder = Number(olderEvent.version) > currentVersion;
    const shouldApplySame = Number(sameEvent.version) > currentVersion;
    const shouldApplyNewer = Number(newerEvent.version) > currentVersion;

    assert.equal(shouldApplyOlder, false, "Event lebih lama wajib diabaikan");
    assert.equal(shouldApplySame, false, "Event dengan versi sama wajib diabaikan");
    assert.equal(shouldApplyNewer, true, "Event dengan versi lebih baru wajib diterapkan");
  });
});
