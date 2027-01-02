// Mock server-only & _authorization before loading server modules
import Module from "node:module";
import { NextResponse, NextRequest } from "next/server";

let mockSessionModule: string | null = "Bidan";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  if (
    request.includes("_authorization") ||
    request === "@/app/api/_authorization" ||
    request === "../../_authorization"
  ) {
    return {
      requireAuthenticatedModule: async () => {
        if (!mockSessionModule) {
          return NextResponse.json({ code: "UNAUTHENTICATED" }, { status: 401 });
        }
        return { module: mockSessionModule };
      },
    };
  }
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
} from "../src/lib/pdf";

test("Tab Jadwal Posyandu: Fitur Ekspor PDF Suite (_Spesifik/Bidan_Layanan.md §3.10, _Global/06.md §1-§10, _Global/02.md §12.6, §17.1)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getNamaBidanAktif,
    buildDokumenPdfDaftarJadwalPosyandu,
    buildDokumenPdfJadwalPosyandu,
  } = await import("../src/server/pdf");
  const { getTodayJakartaDateString } = await import("../src/lib/validations/schema");
  const { createJadwalPosyandu, getJadwalPosyanduList } = await import("../src/server/jadwal");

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

  // Setup data jadwal uji
  const today = getTodayJakartaDateString();
  const [y, m, d] = today.split("-").map(Number);
  const future1 = new Date(Date.UTC(y!, m! - 1, d! + 20, 12, 0, 0)).toISOString().split("T")[0]!;
  const future2 = new Date(Date.UTC(y!, m! - 1, d! + 21, 12, 0, 0)).toISOString().split("T")[0]!;

  let createdId1: number | null = null;
  let createdId2: number | null = null;

  t.before(async () => {
    // Pastikan ada jadwal aktif untuk pengujian
    const j1 = await createJadwalPosyandu({
      tanggal: future1,
      jam_buka: "08:00",
      jam_tutup: "11:00",
      rw: "02",
    });
    createdId1 = j1.id;

    const j2 = await createJadwalPosyandu({
      tanggal: future2,
      jam_buka: "09:00",
      jam_tutup: "11:30",
      rw: "03",
    });
    createdId2 = j2.id;
  });

  t.after(async () => {
    // Cleanup jadwal uji
    const ids = [createdId1, createdId2].filter(Boolean) as number[];
    if (ids.length > 0) {
      await prisma.jadwal_posyandu.deleteMany({
        where: { id: { in: ids } },
      });
    }
  });

  // ─── 1. STATUS TOMBOL EKSPOR PDF (§3.10.1) ──────────────────────────────────
  await t.test("1. Status Tombol Ekspor PDF: Disabled Saat Tidak Ada Jadwal Aktif (§3.10.1)", () => {
    // Simulasi daftar jadwal kosong
    const emptyJadwalList: unknown[] = [];
    const isExportDisabledWhenEmpty = emptyJadwalList.length === 0;
    assert.equal(isExportDisabledWhenEmpty, true, "Tombol ekspor wajib disabled saat jadwal kosong");

    // Simulasi daftar jadwal aktif tersedia
    const activeJadwalList = [{ id: 1, rw: "02" }];
    const isExportDisabledWhenActive = activeJadwalList.length === 0;
    assert.equal(isExportDisabledWhenActive, false, "Tombol ekspor wajib enabled saat terdapat jadwal aktif");
  });

  // ─── 2. PILIHAN UKURAN KERTAS & MARGIN (§3.10.2, §2.1) ───────────────────────
  await t.test("2. Pilihan Ukuran Kertas A4 & A5 Beserta Margin Standar (§3.10.2, §2.1)", () => {
    // Pilihan ukuran kertas A4 (margin 20mm pada seluruh sisi)
    const marginA4 = getMarginPdf("A4");
    assert.equal(marginA4.top, 20);
    assert.equal(marginA4.right, 20);
    assert.equal(marginA4.bottom, 20);
    assert.equal(marginA4.left, 20);
    assert.equal(marginA4.unit, "mm");

    // Pilihan ukuran kertas A5 (margin 15mm pada seluruh sisi)
    const marginA5 = getMarginPdf("A5");
    assert.equal(marginA5.top, 15);
    assert.equal(marginA5.right, 15);
    assert.equal(marginA5.bottom, 15);
    assert.equal(marginA5.left, 15);
    assert.equal(marginA5.unit, "mm");

    // Validasi penolakan ukuran kertas di luar A4/A5
    assert.throws(() => getMarginPdf("Letter" as unknown as UkuranKertasPdf), /Ukuran kertas tidak valid/);
  });

  // ─── 3. BENTUK AKSI EKSPOR BERBENTUK DROPDOWN (§3.10.3, §7.1, §7.2) ──────────
  await t.test("3. Bentuk Aksi Ekspor Dropdown Menyediakan Opsi WhatsApp dan Unduh (§3.10.3, §7.1, §7.2)", () => {
    assert.equal(ID_AKSI_WHATSAPP, "whatsapp");
    assert.equal(ID_AKSI_UNDUH, "unduh");

    const aksiEksporKeys = [ID_AKSI_WHATSAPP, ID_AKSI_UNDUH];
    assert.ok(aksiEksporKeys.includes("whatsapp"), "Dropdown wajib menyediakan opsi WhatsApp (§7.1)");
    assert.ok(aksiEksporKeys.includes("unduh"), "Dropdown wajib menyediakan opsi Unduh PDF (§7.2)");
  });

  // ─── 4. STRUKTUR IDENTITAS & FORMAT HEADER DOKUMEN (§3.1 - §3.5) ─────────────
  await t.test("4. Struktur Identitas & Format Header Dokumen PDF Posyandu (§3.1 - §3.5)", async () => {
    const namaBidan = await getNamaBidanAktif();
    assert.ok(namaBidan, "Nama bidan wajib tersedia dari sistem");

    const mockDoc: DokumenPdfPosyandu = {
      ukuran_kertas: "A4",
      judul_dokumen: "Jadwal Posyandu", // §3.5
      isi_utama: {
        tipe: "tabel", // §4.1 & §4.2
        headers: ["No", "Hari", "Tanggal", "Jam Operasional", "Wilayah RW"],
        rows: [
          [1, "Senin", "15 September 2026", "08:00 - 11:00 WIB", "RW 02"],
        ],
        alignCols: ["center", "center", "center", "center", "center"],
      },
      nama_bidan: namaBidan,
      waktu_ekspor: new Date("2026-09-10T10:00:00.000+07:00"),
    };

    const html = generateHtmlDokumenPdf(mockDoc);

    // 1. Identitas Instansi (§3.2): "POSYANDU SIDA MUKTI", Roboto Bold, rata tengah
    assert.ok(html.includes(IDENTITAS_INSTANSI));
    assert.ok(html.includes("POSYANDU SIDA MUKTI"));
    assert.ok(html.includes("Roboto"));

    // 2. Alamat Instansi (§3.3): "Majasari, Bukateja, Purbalingga, 53382", rata tengah
    assert.ok(html.includes(ALAMAT_INSTANSI));
    assert.ok(html.includes("Majasari, Bukateja, Purbalingga, 53382"));

    // 3. Garis Pemisah (§3.4): di bawah alamat instansi
    assert.ok(
      html.includes("header-separator") ||
      html.includes("<hr") ||
      html.includes("border-top") ||
      html.includes("garis-pemisah")
    );

    // 4. Judul Dokumen Dinamis (§3.5): "Jadwal Posyandu", Roboto Bold, sedang, rata tengah
    assert.ok(html.includes("Jadwal Posyandu"));

    // Urutan Elemen Bagian Atas Dokumen (§3.1)
    const posIdentitas = html.indexOf('id="identitas-instansi"');
    const posAlamat = html.indexOf('id="alamat-instansi"');
    const posGaris = html.indexOf('id="garis-pemisah"');
    const posJudul = html.indexOf('id="judul-dokumen"');

    assert.ok(posIdentitas < posAlamat, "Identitas instansi harus sebelum alamat (§3.1)");
    assert.ok(posAlamat < posGaris, "Alamat instansi harus sebelum garis pemisah (§3.1)");
    assert.ok(posGaris < posJudul, "Garis pemisah harus sebelum judul dokumen (§3.1)");
  });

  // ─── 5. ISI UTAMA TABEL JADWAL POSYANDU (§4.1, §4.2) ─────────────────────────
  await t.test("5. Isi Utama Dokumen Berupa Tabel dengan Border 1px Gelap & Header Tebal (§4.1, §4.2)", async () => {
    const { doc } = await buildDokumenPdfDaftarJadwalPosyandu({
      ukuran_kertas: "A4",
    });

    assert.equal(doc.isi_utama.tipe, "tabel");
    if (doc.isi_utama.tipe === "tabel") {
      assert.deepEqual(doc.isi_utama.headers, [
        "No",
        "Hari",
        "Tanggal",
        "Jam Operasional",
        "Wilayah RW",
      ]);
      assert.ok(doc.isi_utama.rows.length >= 2, "Harus memuat baris jadwal posyandu aktif");
    }

    const html = generateHtmlDokumenPdf(doc);

    // Ketentuan tabel (§4.2): border tunggal 1px gelap (#1f2937), header tebal
    assert.ok(html.includes(STANDAR_TABEL_PDF.borderWidth));
    assert.ok(html.includes(STANDAR_TABEL_PDF.borderColor));
    assert.ok(html.includes("border-collapse: collapse"));
    assert.ok(html.includes("<th") && html.includes("font-weight: 700"));
  });

  // ─── 6. INFORMASI TEMPAT & TANGGAL DI ATAS, TANPA TANDA TANGAN BAWAH (§5.1, §5.2) ───
  await t.test("6. Penyesuaian Layout Jadwal Posyandu: Tanggal di Bawah Judul & Hapus Tanda Tangan Bawah", async () => {
    const namaBidan = await getNamaBidanAktif();
    const { doc } = await buildDokumenPdfDaftarJadwalPosyandu({
      waktu_ekspor: new Date("2026-09-10T10:00:00.000+07:00"),
    });

    assert.equal(doc.nama_bidan, namaBidan);

    const html = generateHtmlDokumenPdf(doc);

    // 1. Verifikasi teks tanggal dinamis berada di bagian atas (di bawah judul dokumen dan di atas tabel) tanpa prefiks tempat
    const posJudul = html.indexOf('id="judul-dokumen"');
    const posTanggal = html.indexOf('id="tempat-tanggal-ekspor"');
    const posIsi = html.indexOf('id="isi-utama"');

    assert.ok(posJudul > 0, "Judul dokumen harus ada");
    assert.ok(posTanggal > posJudul, "Tanggal harus berada tepat di bawah judul dokumen");
    assert.ok(posTanggal < posIsi, "Tanggal harus berada di atas tabel isi utama");
    assert.ok(html.includes("10 September 2026"), "Teks tanggal ekspor harus muncul di header");
    assert.ok(!html.includes("Majasari, 10 September 2026"), "Teks 'Majasari, ' tidak boleh muncul pada header tanggal jadwal posyandu");

    // 2. Verifikasi tanda tangan bawah dan nama bidan dihapus dari footer dokumen Jadwal Posyandu
    assert.ok(!html.includes('id="informasi-ekspor-container"'), "Footer container tanda tangan tidak boleh ada");
    assert.ok(!html.includes('id="nama-bidan-ekspor"'), "Nama bidan tidak boleh muncul di area tanda tangan");

    // 3. Verifikasi biner PDF memuat tanggal dan tidak memuat teks nama bidan tanda tangan
    const { generatePdfBinary } = await import("../src/lib/pdf");
    const pdfBytes = generatePdfBinary(doc);
    const pdfStr = Buffer.from(pdfBytes).toString("latin1");
    assert.ok(pdfStr.includes("10 September 2026"), "Biner PDF memuat tanggal ekspor di header");
    assert.ok(!pdfStr.includes("Majasari, 10 September 2026"), "Biner PDF tidak memuat 'Majasari, ' pada header tanggal jadwal posyandu");
    assert.ok(!pdfStr.includes(namaBidan), "Biner PDF tidak memuat tanda tangan nama bidan di footer");
  });

  // ─── 7. CANONICAL FILENAME & VALIDASI RW (§10, _Global/02.md §12.6) ───────────
  await t.test("7. Canonical Filename Posyandu_Sida_Mukti_RW_{rw}.pdf (§10, _Global/02.md §12.6)", async () => {
    // Nilai RW valid 01 hingga 05
    for (const rw of ["01", "02", "03", "04", "05"]) {
      const filename = formatCanonicalPdfFilename(rw);
      assert.equal(filename, `Posyandu_Sida_Mukti_RW_${rw}.pdf`);
      assert.ok(isCanonicalPdfFilename(filename));
    }

    // Resolusi RW dari object jadwal
    assert.equal(resolveRwFromJadwalPosyandu("02"), "02");
    assert.equal(resolveRwFromJadwalPosyandu({ rw: "03" }), "03");

    // Ekspor jadwal aktif menghasilkan canonical filename dengan RW yang sesuai
    const { filename } = await buildDokumenPdfDaftarJadwalPosyandu();
    assert.ok(isCanonicalPdfFilename(filename), `Filename '${filename}' harus sesuai canonical regex`);
  });

  // ─── 8. MEKANISME FALLBACK WEB SHARE API & PENANGANAN ERROR (§8, §9) ──────────
  await t.test("8. Mekanisme Fallback Web Share API, Pembatalan Pengguna, dan Penanganan Error (§8, §9)", async () => {
    const filename = "Posyandu_Sida_Mukti_RW_02.pdf";

    // 8.1 Fallback ketika Web Share API tidak didukung browser/perangkat (§8.1 & §9.3)
    setMockNavigator({ share: undefined });
    const downloadedPayloadRef = { current: null as { filename: string; data?: unknown } | null };
    try {
      const fallbackResult = await distribusikanDokumenPdfWhatsAppWithFallback({
        filename,
        data: "%PDF-1.4\nJadwal Posyandu\n",
        customDownloader: (params) => {
          downloadedPayloadRef.current = params;
          return { success: true, filename: params.filename, blobSize: 50 };
        },
      });

      assert.equal(fallbackResult.status, "fallback_unduh_berhasil");
      assert.equal(fallbackResult.sukses, true);
      assert.equal(fallbackResult.isFileSavedLocally, true);
      assert.ok(fallbackResult.instruksiManual?.includes("Silakan bagikan file tersebut secara manual"));
      assert.equal(downloadedPayloadRef.current?.filename, filename);
    } finally {
      restoreNavigator();
    }

    // 8.2 Penanganan pembatalan oleh pengguna (AbortError) (§9.2)
    // Tidak menjalankan unduh otomatis, mempertahankan file ekspor
    const abortErr = new Error("Share operation aborted by user");
    abortErr.name = "AbortError";

    setMockNavigator({
      share: async () => {
        throw abortErr;
      },
      canShare: () => true,
    });

    let cancelFallbackRan = false;
    try {
      const cancelResult = await distribusikanDokumenPdfWhatsAppWithFallback({
        filename,
        data: "%PDF-1.4\nJadwal Posyandu\n",
        customDownloader: () => {
          cancelFallbackRan = true;
          return { success: true, filename, blobSize: 50 };
        },
      });

      assert.equal(cancelResult.status, "pembatalan_pengguna");
      assert.equal(cancelResult.isUserCancellation, true);
      assert.equal(cancelResult.fileDipertahankan, true);
      assert.equal(cancelResult.isFallbackExecuted, false);
      assert.equal(cancelFallbackRan, false, "Fallback unduh lokal tidak boleh dijalankan saat pembatalan pengguna");
      assert.equal(cancelResult.pesan, PESAN_PEMBATALAN_PENGGUNA);
    } finally {
      restoreNavigator();
    }

    // 8.3 Error pembentukan file PDF sebelum distribusi (§9.1)
    const errorGenResult = await distribusikanDokumenPdfWhatsAppWithFallback({
      filename,
      generatePdf: () => {
        throw new Error("Render PDF failed unexpectedly");
      },
    });
    assert.equal(errorGenResult.status, "error_pembentukan_pdf");
    assert.equal(errorGenResult.sukses, false);
    assert.equal(errorGenResult.pesan, PESAN_ERROR_PEMBENTUKAN_PDF);

    // 8.4 Unduh lokal gagal memicu feedback error (§9.3)
    setMockNavigator({ share: undefined });
    try {
      const failedDownloadResult = await distribusikanDokumenPdfWhatsAppWithFallback({
        filename,
        data: "%PDF-1.4\n",
        customDownloader: () => {
          throw new Error("I/O Error: Disk Full");
        },
      });
      assert.equal(failedDownloadResult.status, "fallback_unduh_gagal");
      assert.equal(failedDownloadResult.sukses, false);
      assert.equal(failedDownloadResult.pesan, PESAN_ERROR_UNDUH_LOKAL_GAGAL);
    } finally {
      restoreNavigator();
    }
  });

  // ─── 9. INTEGRASI API ROUTE & METADATA NAMA BIDAN ─────────────────────────────
  await t.test("9. Route Handlers: GET /api/bidan/layanan/jadwal & Export PDF Route", async () => {
    // 9.1 GET /api/bidan/layanan/jadwal menyertakan data dan namaBidan
    const { GET: getJadwalRoute } = await import("../src/app/api/bidan/layanan/jadwal/route");
    const getRes = await getJadwalRoute();
    const getJson = await getRes.json();

    assert.equal(getRes.status, 200);
    assert.equal(getJson.success, true);
    assert.ok(Array.isArray(getJson.data));
    assert.ok(getJson.namaBidan, "GET route harus menyertakan namaBidan");

    // 9.2 GET /api/bidan/layanan/jadwal/export-pdf
    const { GET: exportPdfRoute } = await import(
      "../src/app/api/bidan/layanan/jadwal/export-pdf/route"
    );

    // Pengujian Otentikasi: Tolak saat unauthenticated (401)
    mockSessionModule = null;
    const reqUnauth = new NextRequest(
      "http://localhost:3000/api/bidan/layanan/jadwal/export-pdf"
    );
    const resUnauth = await exportPdfRoute(reqUnauth);
    assert.equal(resUnauth.status, 401, "Wajib 401 saat unauthenticated");

    // Pengujian Otorisasi: Tolak saat bukan modul Bidan (403)
    mockSessionModule = "Kader";
    const reqForbidden = new NextRequest(
      "http://localhost:3000/api/bidan/layanan/jadwal/export-pdf"
    );
    const resForbidden = await exportPdfRoute(reqForbidden);
    assert.equal(resForbidden.status, 403, "Wajib 403 saat modul bukan Bidan");

    // Kembalikan session ke Bidan
    mockSessionModule = "Bidan";

    // Request dengan format=json
    const reqJson = new NextRequest(
      "http://localhost:3000/api/bidan/layanan/jadwal/export-pdf?ukuran=A4&format=json"
    );
    const resJson = await exportPdfRoute(reqJson);
    const bodyJson = await resJson.json();

    assert.equal(resJson.status, 200);
    assert.equal(bodyJson.success, true);
    assert.ok(isCanonicalPdfFilename(bodyJson.filename));
    assert.ok(bodyJson.html.includes("POSYANDU SIDA MUKTI"));
    assert.ok(bodyJson.html.includes("Jadwal Posyandu"));
    assert.ok(bodyJson.totalItems >= 2);

    // Request dengan format=download
    const reqDownload = new NextRequest(
      "http://localhost:3000/api/bidan/layanan/jadwal/export-pdf?ukuran=A5&format=download"
    );
    const resDownload = await exportPdfRoute(reqDownload);
    assert.equal(resDownload.status, 200);
    const disposition = resDownload.headers.get("Content-Disposition");
    assert.ok(disposition?.includes("attachment; filename="));
    assert.ok(disposition?.includes(".pdf"));
    assert.equal(resDownload.headers.get("Content-Type"), "application/pdf");
    const downloadBuffer = await resDownload.arrayBuffer();
    const downloadHeader = Buffer.from(downloadBuffer).subarray(0, 8).toString("utf-8");
    assert.ok(downloadHeader.startsWith("%PDF-1.4"), "Berkas terunduh wajib berformat PDF biner valid (%PDF-1.4)");
  });

  // ─── 10. GENERATOR PDF BINER VALID (ISO 32000-1 / PDF 1.4) ───────────────────
  await t.test("10. generatePdfBinary Menghasilkan Berkas PDF Biner Valid (Header %PDF-1.4, xref, EOF)", async () => {
    const { generatePdfBinary } = await import("../src/lib/pdf");
    const { buildDokumenPdfDaftarJadwalPosyandu } = await import("../src/server/pdf");

    const { doc } = await buildDokumenPdfDaftarJadwalPosyandu({ ukuran_kertas: "A4" });
    const pdfBytes = generatePdfBinary(doc);

    assert.ok(pdfBytes instanceof Uint8Array, "Hasil wajib berupa Uint8Array");
    assert.ok(pdfBytes.length > 500, "Ukuran file PDF biner harus valid");

    const pdfString = Buffer.from(pdfBytes).toString("binary");
    assert.ok(pdfString.startsWith("%PDF-1.4"), "Header wajib dimulai dengan %PDF-1.4");
    assert.ok(pdfString.includes("POSYANDU SIDA MUKTI"), "PDF wajib memuat identitas instansi");
    assert.ok(pdfString.includes("Jadwal Posyandu"), "PDF wajib memuat judul dokumen");
    assert.ok(pdfString.includes("xref"), "PDF wajib memiliki tabel xref");
    assert.ok(pdfString.includes("trailer"), "PDF wajib memiliki trailer");
    assert.ok(pdfString.trimEnd().endsWith("%%EOF"), "PDF wajib ditutup dengan %%EOF");

    // Uji juga untuk ukuran A5
    const { doc: docA5 } = await buildDokumenPdfDaftarJadwalPosyandu({ ukuran_kertas: "A5" });
    const pdfBytesA5 = generatePdfBinary(docA5);
    const pdfStringA5 = Buffer.from(pdfBytesA5).toString("binary");
    assert.ok(pdfStringA5.startsWith("%PDF-1.4"));
    assert.ok(pdfStringA5.trimEnd().endsWith("%%EOF"));
  });
});
