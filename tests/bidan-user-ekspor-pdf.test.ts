// Mock server-only & _authorization before loading server modules
import Module from "node:module";
import { NextResponse, NextRequest } from "next/server";

const mockSessionModule: string | null = "Bidan";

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
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("Bidan User – Modul Ekspor PDF Posyandu Suite (_Global/06.md §1–§10.2, _Global/01.md §14.5, _Global/02.md §8.3, §12.2–§12.7, _Global/03.md §2.3, §16, §17, §18)", async (t) => {
  const {
    generateHtmlDokumenPdf,
    generatePdfBinary,
    formatCanonicalPdfFilename,
    resolveRwFromJadwalPosyandu,
    isCanonicalPdfFilename,
    getMarginPdf,
    STANDAR_TABEL_PDF,
    IDENTITAS_INSTANSI,
    ALAMAT_INSTANSI,
    ID_AKSI_WHATSAPP,
    ID_AKSI_UNDUH,
    LABEL_PEMICU_EKSPOR,
    bagikanDokumenPdfWhatsApp,
    unduhDokumenPdfLokal,
    distribusikanDokumenPdfWhatsAppWithFallback,
    PESAN_PEMBATALAN_PENGGUNA,
    PESAN_FALLBACK_MANUAL_SHARE,
  } = await import("../src/lib/pdf");

  const { PemicuEksporPdf } = await import("../src/components/pdf/pemicu-ekspor-pdf");
  const { RollingTugasTab } = await import("../src/components/bidan/user/rolling-tugas-tab");
  const {
    buildDokumenPdfPenugasanKader,
    getNamaBidanAktif,
  } = await import("../src/server/pdf");
  const prisma = (await import("../src/lib/prisma")).default;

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

  // Setup data bidan aktif
  const existingBidan = await prisma.bidan.findFirst();
  let testBidanId: number | null = null;
  if (!existingBidan) {
    const created = await prisma.bidan.create({
      data: {
        nik: "3303010000000001",
        nama_bidan: "Bidan Sri Wahyuni, S.Tr.Keb",
        tanggal_lahir: new Date("1988-05-12"),
        alamat: "Jl. Posyandu Majasari No. 12",
        rt_rw: "01/01",
        no_hp: "081234567890",
        email: "bidan.sri@sidamukti.desa.id",
      },
    });
    testBidanId = created.id;
  }

  t.after(async () => {
    restoreNavigator();
    if (testBidanId) {
      await prisma.bidan.delete({ where: { id: testBidanId } }).catch(() => { });
    }
  });

  // ─── TEST 1: §2.1 STANDAR UKURAN KERTAS (A4/A5) & MARGIN DOKUMEN ────────────
  await t.test("1. Standar Ukuran Kertas (A4 & A5) dan Margin Seluruh Sisi (A4: 20mm, A5: 15mm) (§2.1)", () => {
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
  });

  // ─── TEST 2: §3.1–§3.5 STRUKTUR IDENTITAS DAN HEADER DOKUMEN ────────────────
  await t.test("2. Struktur Header: Identitas Instansi, Alamat, Garis Pemisah, Judul Dinamis (§3.1–§3.5)", () => {
    assert.equal(IDENTITAS_INSTANSI, "POSYANDU SIDA MUKTI");
    assert.equal(ALAMAT_INSTANSI, "Majasari, Bukateja, Purbalingga, 53382");

    const sampleDoc: import("../src/lib/pdf").DokumenPdfPosyandu = {
      ukuran_kertas: "A4",
      judul_dokumen: "Daftar pembagian tugas kader",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "Tugas / Meja Pelayanan", "Nama Kader", "Jabatan"],
        rows: [[1, "Meja Pendaftaran", "Kader Siti", "Ketua"]],
      },
      nama_bidan: "Bidan Sri Wahyuni, S.Tr.Keb",
      waktu_ekspor: new Date("2026-09-10T08:30:00Z"),
    };

    const html = generateHtmlDokumenPdf(sampleDoc);

    // Verifikasi urutan elemen bagian atas (§3.1)
    const posIdentitas = html.indexOf('id="identitas-instansi"');
    const posAlamat = html.indexOf('id="alamat-instansi"');
    const posGaris = html.indexOf('id="garis-pemisah"');
    const posJudul = html.indexOf('id="judul-dokumen"');

    assert.ok(posIdentitas > 0, "Identitas instansi wajib ada");
    assert.ok(posAlamat > posIdentitas, "Alamat wajib di bawah identitas instansi (§3.1 & §3.3)");
    assert.ok(posGaris > posAlamat, "Garis pemisah wajib di bawah alamat (§3.1 & §3.4)");
    assert.ok(posJudul > posGaris, "Judul dokumen wajib di bawah garis pemisah (§3.1 & §3.5)");

    // Verifikasi format typography Roboto Bold & Center (§3.2, §3.3, §3.5)
    assert.ok(html.includes("text-align: center;"), "Header wajib rata tengah (§3.2, §3.3, §3.5)");
    assert.ok(html.includes("Roboto:wght@400;700"), "Wajib font Roboto (§3.2, §3.5, Global 03 §2.3)");
  });

  // ─── TEST 3: §4.1 & §4.2 KETENTUAN TABEL ISI UTAMA ─────────────────────────
  await t.test("3. Ketentuan Tabel Isi Utama: Border Tunggal 1px Gelap & Header Tebal (§4.1 & §4.2)", () => {
    assert.equal(STANDAR_TABEL_PDF.borderWidth, "1px");
    assert.equal(STANDAR_TABEL_PDF.borderStyle, "tunggal");
    assert.equal(STANDAR_TABEL_PDF.borderColor, "#1f2937"); // Gelap
    assert.equal(STANDAR_TABEL_PDF.headerFontWeight, "bold");

    const sampleDoc: import("../src/lib/pdf").DokumenPdfPosyandu = {
      ukuran_kertas: "A5",
      judul_dokumen: "Daftar pembagian tugas kader",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "Tugas", "Nama", "Jabatan"],
        rows: [[1, "Meja Kluster 2", "Kader Rahayu", "Anggota"]],
      },
      nama_bidan: "Bidan Sri Wahyuni, S.Tr.Keb",
      waktu_ekspor: new Date(),
    };

    const html = generateHtmlDokumenPdf(sampleDoc);
    assert.ok(html.includes("1px solid #1f2937"), "Tabel menggunakan border tunggal 1px gelap (§4.2)");
    assert.ok(html.includes("<th"), "Tabel memiliki elemen header <th> tebal (§4.2)");
  });

  // ─── TEST 4: §5.1 & §5.2 INFORMASI TEMPAT, TANGGAL, DAN NAMA BIDAN ─────────
  await t.test("4. Informasi Tempat, Tanggal, dan Nama Bidan di Bawah Kanan Dokumen (§5.1 & §5.2)", async () => {
    const activeBidan = await getNamaBidanAktif();
    assert.ok(activeBidan && activeBidan.length > 0, "nama_bidan dinamis dari database (§5.2, Global 02 §8.3)");

    const exportDate = new Date("2026-09-10T10:00:00Z");
    const sampleDoc: import("../src/lib/pdf").DokumenPdfPosyandu = {
      ukuran_kertas: "A4",
      judul_dokumen: "Daftar pembagian tugas kader",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "Tugas", "Nama", "Jabatan"],
        rows: [[1, "Meja Pendaftaran", "Kader Siti", "Ketua"]],
      },
      nama_bidan: activeBidan,
      waktu_ekspor: exportDate,
    };

    const html = generateHtmlDokumenPdf(sampleDoc);
    assert.ok(html.includes('id="informasi-ekspor-container"'), "Signature block ada di dokumen (§5.1)");
    assert.ok(html.includes("justify-content: flex-end"), "Informasi ekspor di bawah kanan (§5.1)");
    assert.ok(html.includes("Majasari,"), "Format tempat Majasari (§5.2)");
    assert.ok(html.includes(activeBidan), "Menampilkan nama_bidan dinamis (§5.2)");
  });

  // ─── TEST 5: §6.1 & §6.2 PEMICU EKSPOR & PILIHAN EKSPOR UI ──────────────────
  await t.test("5. Pemicu Ekspor Tombol 'Ekspor PDF' & Pilihan A4/A5/Dropdown (§6.1 & §6.2)", () => {
    // Render PemicuEksporPdf keadaan tertutup
    const closedHtml = renderToStaticMarkup(
      React.createElement(PemicuEksporPdf, {
        disabled: false,
        isOpen: false,
        ukuranKertas: "A4",
      })
    );
    assert.ok(closedHtml.includes(LABEL_PEMICU_EKSPOR), "Tombol 'Ekspor PDF' tersedia (§6.1)");
    assert.ok(!closedHtml.includes('data-testid="panel-pilihan-ekspor"'), "Pilihan belum muncul sebelum dibuka");

    // Render PemicuEksporPdf keadaan terbuka
    const openHtml = renderToStaticMarkup(
      React.createElement(PemicuEksporPdf, {
        disabled: false,
        isOpen: true,
        ukuranKertas: "A4",
      })
    );
    assert.ok(openHtml.includes('data-testid="pilihan-ukuran-a4"'), "Pilihan ukuran A4 tersedia (§6.2)");
    assert.ok(openHtml.includes('data-testid="pilihan-ukuran-a5"'), "Pilihan ukuran A5 tersedia (§6.2)");
    assert.ok(openHtml.includes('data-testid="tombol-aksi-dropdown"'), "Tombol aksi dropdown tersedia (§6.2)");
  });

  // ─── TEST 6: §7.1 & §7.2 OPSI WHATSAPP & UNDUH DOKUMEN LOKAL ───────────────
  await t.test("6. Opsi WhatsApp via Web Share API & Opsi Unduh PDF Lokal (§7.1 & §7.2)", async () => {
    let sharedWithTitle = "";
    let sharedFilesCount = 0;

    setMockNavigator({
      share: async (data: { title?: string; files?: File[] }) => {
        sharedWithTitle = data.title ?? "";
        sharedFilesCount = data.files?.length || 0;
      },
    });

    try {
      // Eksekusi bagikan WhatsApp (§7.1)
      const shareRes = await bagikanDokumenPdfWhatsApp({
        filename: "Posyandu_Sida_Mukti_RW_01.pdf",
        data: "%PDF-1.4 Mock",
        title: "Daftar Pembagian Tugas Kader",
      });
      assert.equal(shareRes.success, true);
      assert.equal(sharedWithTitle, "Daftar Pembagian Tugas Kader");
      assert.equal(sharedFilesCount, 1);

      // Eksekusi unduh lokal (§7.2)
      let downloadedFilename = "";
      let clickedDownloadLink = false;
      const mockAnchor: { style: Record<string, string>; click: () => void; href?: string; download?: string } = {
        style: {},
        click: () => {
          clickedDownloadLink = true;
        },
        set href(val: string) { },
        set download(val: string) {
          downloadedFilename = val;
        },
      };

      const g = globalThis as unknown as {
        window?: Record<string, unknown>;
        document?: {
          createElement: (tag: string) => unknown;
          body: { appendChild: (el: unknown) => unknown; removeChild: (el: unknown) => unknown };
        };
        URL: typeof URL;
      };
      const origWindow = g.window;
      const origDocument = g.document;
      const origURL = globalThis.URL;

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
        ...origURL,
        createObjectURL: () => "blob:mock",
        revokeObjectURL: () => { },
      } as unknown as typeof URL;

      try {
        const downloadRes = unduhDokumenPdfLokal({
          filename: "Posyandu_Sida_Mukti_RW_01.pdf",
          data: new Uint8Array([1, 2, 3]),
        });
        assert.equal(downloadRes.success, true);
        assert.equal(downloadedFilename, "Posyandu_Sida_Mukti_RW_01.pdf");
        assert.equal(clickedDownloadLink, true);
      } finally {
        if (origWindow === undefined) delete g.window;
        else g.window = origWindow;
        if (origDocument === undefined) delete g.document;
        else g.document = origDocument;
        globalThis.URL = origURL;
      }
    } finally {
      restoreNavigator();
    }
  });

  // ─── TEST 7: §8.1 MEKANISME FALLBACK KETIKA WEB SHARE API TIDAK DIDUKUNG ────
  await t.test("7. Fallback Web Share API Tidak Didukung: Otomatis Unduh Lokal & Instruksi Manual (§8.1)", async () => {
    setMockNavigator({ share: undefined });

    let localDownloadCalled = false;
    let feedbackResult: Awaited<ReturnType<typeof distribusikanDokumenPdfWhatsAppWithFallback>> | null = null;

    const g = globalThis as unknown as {
      window?: Record<string, unknown>;
      document?: {
        createElement: (tag: string) => unknown;
        body: { appendChild: (el: unknown) => unknown; removeChild: (el: unknown) => unknown };
      };
      URL: typeof URL;
    };
    const origWindow = g.window;
    const origDocument = g.document;
    const origURL = globalThis.URL;

    const mockAnchor: { style: Record<string, string>; click: () => void; href?: string; download?: string } = {
      style: {},
      click: () => {
        localDownloadCalled = true;
      },
      set href(val: string) { },
      set download(val: string) { },
    };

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
      ...origURL,
      createObjectURL: () => "blob:mock",
      revokeObjectURL: () => { },
    } as unknown as typeof URL;

    try {
      feedbackResult = await distribusikanDokumenPdfWhatsAppWithFallback({
        filename: "Posyandu_Sida_Mukti_RW_01.pdf",
        generatePdf: () => "%PDF-1.4 Mock",
      });

      assert.equal(localDownloadCalled, true, "Wajib otomatis mengunduh file secara lokal (§8.1)");
      assert.equal(feedbackResult.isFallbackExecuted, true, "Fallback dieksekusi (§8.1)");
      assert.equal(feedbackResult.pesan, PESAN_FALLBACK_MANUAL_SHARE, "Pesan instruksi manual share baku (§8.1)");
    } finally {
      if (origWindow === undefined) delete g.window;
      else g.window = origWindow;
      if (origDocument === undefined) delete g.document;
      else g.document = origDocument;
      globalThis.URL = origURL;
      restoreNavigator();
    }
  });

  // ─── TEST 8: §9.1–§9.3 DETEKSI ABORTERROR & HANDLING KEGAGALAN SHARING ───────
  await t.test("8. Deteksi Pembatalan Pengguna (AbortError) Tanpa Fallback Otomatis (§9.2)", async () => {
    setMockNavigator({
      share: async () => {
        const abortErr = new Error("The user cancelled the share operation");
        abortErr.name = "AbortError";
        throw abortErr;
      },
    });

    try {
      const fb = await distribusikanDokumenPdfWhatsAppWithFallback({
        filename: "Posyandu_Sida_Mukti_RW_01.pdf",
        generatePdf: () => "%PDF-1.4 Mock",
      });

      assert.equal(fb.status, "pembatalan_pengguna", "Status pembatalan pengguna (§9.2)");
      assert.equal(fb.isUserCancellation, true);
      assert.equal(fb.isFallbackExecuted, false, "Fallback otomatis DILARANG dijalankan saat user batal (§9.2)");
      assert.equal(fb.fileDipertahankan, true, "File PDF tetap dipertahankan (§9.2)");
      assert.equal(fb.pesan, PESAN_PEMBATALAN_PENGGUNA);
    } finally {
      restoreNavigator();
    }
  });

  // ─── TEST 9: §10 PENEGAKAN CANONICAL FILENAME Posyandu_Sida_Mukti_RW_{rw}.pdf
  await t.test("9. Penegakan Canonical Filename Posyandu_Sida_Mukti_RW_{rw}.pdf Seluruh Alur (§10)", () => {
    for (const rw of ["01", "02", "03", "04", "05"]) {
      const canonical = formatCanonicalPdfFilename(rw);
      assert.equal(canonical, `Posyandu_Sida_Mukti_RW_${rw}.pdf`);
      assert.equal(isCanonicalPdfFilename(canonical), true);
    }

    // Nama file Tugas Kader Posyandu Sida Mukti canonical
    assert.equal(isCanonicalPdfFilename("Tugas_Kader_Posyandu_Sida_Mukti.pdf"), true);

    // Penolakan nama file non-canonical pada download & distribution
    assert.throws(() => {
      unduhDokumenPdfLokal({
        filename: "Penugasan_Kader.pdf",
        data: "%PDF-1.4",
      });
    }, /Pelanggaran canonical filename pada alur 'download'/);

    assert.rejects(async () => {
      await bagikanDokumenPdfWhatsApp({
        filename: "Penugasan_Kader.pdf",
        data: "%PDF-1.4",
      });
    }, /Pelanggaran canonical filename pada alur 'distribution'/);
  });

  // ─── TEST 10: INTEGRASI SERVER BUILDER PENUGASAN KADER & CANONICAL RW ──────
  await t.test("10. Server Builder buildDokumenPdfPenugasanKader Menghasilkan Canonical Filename & Title (§3.5, §10)", async () => {
    const res = await buildDokumenPdfPenugasanKader({
      ukuran_kertas: "A4",
      jadwalRw: "02",
      useCanonicalFilename: true,
    });

    assert.equal(res.filename, "Posyandu_Sida_Mukti_RW_02.pdf", "Filename canonical per §10");
    assert.equal(res.canonicalFilename, "Posyandu_Sida_Mukti_RW_02.pdf");
    assert.equal(res.doc.judul_dokumen, "Daftar Pembagian Tugas Kader", "Judul canonical per §3.5");
    assert.equal(res.doc.ukuran_kertas, "A4");
    assert.equal(res.doc.isi_utama.tipe, "tabel");

    // Menghasilkan biner PDF valid
    const pdfBytes = generatePdfBinary(res.doc);
    assert.ok(pdfBytes instanceof Uint8Array);
    assert.ok(pdfBytes.length > 50, "Biner PDF berhasil di-generate");
  });

  // ─── TEST 11: INTEGRASI ROUTE HANDLER /api/bidan/user/rolling-pdf ──────────
  await t.test("11. Route Handler /api/bidan/user/rolling-pdf Mendukung Parameter rw & format download/json (§10)", async () => {
    const { GET } = await import("../src/app/api/bidan/user/rolling-pdf/route");

    // Uji format=json
    const reqJson = new NextRequest("http://localhost:3000/api/bidan/user/rolling-pdf?format=json&rw=03&ukuran=A5");
    const resJson = await GET(reqJson);
    assert.equal(resJson.status, 200);
    const bodyJson = await resJson.json();
    assert.equal(bodyJson.success, true);
    assert.equal(bodyJson.filename, "Posyandu_Sida_Mukti_RW_03.pdf");
    assert.ok(bodyJson.html.includes("Daftar Pembagian Tugas Kader"));

    // Uji format=download
    const reqDl = new NextRequest("http://localhost:3000/api/bidan/user/rolling-pdf?format=download&rw=04&ukuran=A4");
    const resDl = await GET(reqDl);
    assert.equal(resDl.status, 200);
    assert.equal(resDl.headers.get("Content-Type"), "application/pdf");
    assert.equal(
      resDl.headers.get("Content-Disposition"),
      'attachment; filename="Posyandu_Sida_Mukti_RW_04.pdf"'
    );
  });

  // ─── TEST 12: UI INTEGRASI ROLLING TUGAS TAB MENAMPILKAN PemicuEksporPdf ────
  await t.test("12. RollingTugasTab Mengintegrasikan PemicuEksporPdf di Mode Baca (§3.11, §6.1, §6.2)", () => {
    const dummyFormasi: React.ComponentProps<typeof RollingTugasTab>["initialFormasi"] = [
      {
        id: 1,
        kader_id: 1,
        nama_kader_snapshot: "Kader Siti",
        tugas: "Meja Pendaftaran",
        tugas_enum: "MEJA_PENDAFTARAN",
        created_at: new Date(),
        kader: {
          id: 1,
          nik: "3303010000000001",
          nama_kader: "Kader Siti",
          rt_rw: "01/01",
          jabatan: "Ketua",
          foto_profil: null,
          status_keaktifan_kader: "AKTIF",
        },
      },
    ];

    const tabHtml = renderToStaticMarkup(
      React.createElement(RollingTugasTab, {
        initialFormasi: dummyFormasi,
        activeKaderList: [],
        namaBidan: "Bidan Sri Wahyuni, S.Tr.Keb",
        jadwalRw: "01",
      })
    );

    assert.ok(tabHtml.includes("id=\"ekspor-pdf-rolling-wrapper\""), "Wrapper ekspor PDF terintegrasi pada tab (§3.11)");
    assert.ok(tabHtml.includes(LABEL_PEMICU_EKSPOR), "Tombol 'Ekspor PDF' dirender di Mode Baca (§6.1)");
  });

  // ─── TEST 13: PENYESUAIAN LAYOUT TUGAS KADER (CENTER ALIGN, TANGGAL ATAS, TANPA NAMA FOOTER) ────
  await t.test("13. Penyesuaian Layout PDF Tugas Kader: Rata Tengah Horizontal & Vertikal, Tanggal di Bawah Judul, Tanpa Nama di Bawah", async () => {
    const { doc } = await buildDokumenPdfPenugasanKader({
      ukuran_kertas: "A4",
      jadwalRw: "01",
      waktu_ekspor: new Date("2026-09-30T10:00:00Z"),
      nama_bidan: "Nanda Azahra",
    });

    assert.equal(doc.judul_dokumen, "Daftar Pembagian Tugas Kader");
    assert.equal(doc.layout, "tugas_kader");

    // 1. Verifikasi isi tabel rata tengah horizontal dan vertikal
    assert.equal(doc.isi_utama.tipe, "tabel");
    if (doc.isi_utama.tipe === "tabel") {
      assert.deepEqual(doc.isi_utama.alignCols, ["center", "center", "center"]);
    }

    const html = generateHtmlDokumenPdf(doc);

    // 2. Verifikasi posisi tanggal di atas, tepat di bawah judul
    const posJudul = html.indexOf('id="judul-dokumen"');
    const posTanggal = html.indexOf('id="tempat-tanggal-ekspor"');
    const posIsi = html.indexOf('id="isi-utama"');

    assert.ok(posJudul > 0, "Judul dokumen harus ada");
    assert.ok(posTanggal > posJudul, "Tanggal harus berada di bawah judul dokumen");
    assert.ok(posTanggal < posIsi, "Tanggal harus berada di atas tabel isi utama");
    assert.ok(html.includes("30 September 2026"));
    assert.ok(!html.includes("Majasari, 30 September 2026"));

    // 1. Verifikasi seluruh isi sel tabel memiliki text-align: center dan vertical-align: middle
    assert.ok(html.includes("text-align: center; vertical-align: middle;"));
    assert.ok(!html.includes("text-align: left; vertical-align: middle;"));

    // 3. Verifikasi teks nama bidan / kader tidak muncul di footer bawah
    assert.ok(!html.includes('id="informasi-ekspor-container"'), "Footer tanda tangan tidak boleh ada");
    assert.ok(!html.includes("Nanda Azahra"), "Teks 'Nanda Azahra' tidak boleh muncul di footer");

    // Verifikasi biner PDF
    const pdfBytes = generatePdfBinary(doc);
    assert.ok(pdfBytes instanceof Uint8Array);
    const pdfStr = Buffer.from(pdfBytes).toString("latin1");
    assert.ok(!pdfStr.includes("Nanda Azahra"), "Biner PDF tidak boleh memuat 'Nanda Azahra'");
    assert.ok(pdfStr.includes("30 September 2026"), "Biner PDF memuat tanggal ekspor");
    assert.ok(!pdfStr.includes("Majasari, 30 September 2026"), "Biner PDF tidak memuat 'Majasari, '");
  });
});
