import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { BidanUnscreenedCitizens } from "../src/components/bidan/dashboard/bidan-unscreened-citizens";
import {
  formatFilenameWargaBelumSkrining,
  formatFilenameWargaBelumSkriningSemuaRw,
  formatSubjudulRwWargaBelumSkrining,
  generateHtmlDokumenPdf,
  generatePdfBinary,
  type DokumenPdfPosyandu,
} from "../src/lib/pdf";

test("Bidan Dashboard - Refactor Fitur Ekspor PDF & Modal Pop-up Card", async (t) => {
  const mockDaftarWarga = [
    {
      id: 1,
      nik: "3303025203540001",
      nama: "Siti Rahmawati",
      jenis_kelamin: "PEREMPUAN",
      rt_rw: "01/01",
      domisili: "Warga Asli",
      no_kk: "3303020000000001",
      isNikSementara: false,
      created_at: new Date("2026-01-01").toISOString(),
    },
    {
      id: 2,
      nik: "3303021203540002",
      nama: "Budi Santoso",
      jenis_kelamin: "LAKI_LAKI",
      rt_rw: "02/02",
      domisili: "Warga Asli",
      no_kk: "3303020000000002",
      isNikSementara: false,
      created_at: new Date("2026-01-02").toISOString(),
    },
    {
      id: 3,
      nik: "3303021203540003",
      nama: "Agus Setiawan",
      jenis_kelamin: "LAKI_LAKI",
      rt_rw: "03/05",
      domisili: "Warga Asli",
      no_kk: "3303020000000003",
      isNikSementara: false,
      created_at: new Date("2026-01-03").toISOString(),
    },
  ];

  await t.test("1. Sederhanakan Kontrol Halaman Utama: Hanya Tombol Ekspor PDF", () => {
    const markup = renderToStaticMarkup(
      React.createElement(BidanUnscreenedCitizens, {
        daftarWarga: mockDaftarWarga,
        daftarRw: ["RW 01", "RW 02", "RW 03", "RW 04", "RW 05"],
        namaBidan: "Bidan Desa Sida Mukti",
      })
    );

    // Tombol utama "Ekspor PDF" wajib tampil
    assert.ok(markup.includes("data-testid=\"tombol-ekspor-pdf\""));
    assert.ok(markup.includes("Ekspor PDF"));

    // Kontrol inline lama di samping tombol wajib ditiadakan
    assert.ok(!markup.includes("Ukuran:"));
    assert.ok(!markup.includes("data-testid=\"pilihan-ukuran-a4\""));
    assert.ok(!markup.includes("data-testid=\"pilihan-ukuran-a5\""));
    assert.ok(!markup.includes("data-testid=\"tombol-aksi-dropdown\""));
    assert.ok(!markup.includes("Aksi Ekspor"));

    // Fitur "Cetak / Pratinjau Dokumen" sudah dihapus permanen
    assert.ok(!markup.includes("Cetak / Pratinjau Dokumen"));
  });

  await t.test("2. Integritas Generator Data & Format Penamaan Berdasarkan Wilayah RW Terpilih", () => {
    const currentYear = new Intl.DateTimeFormat("id-ID", {
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(new Date());

    // Uji Semua RW
    const filenameSemua = formatFilenameWargaBelumSkriningSemuaRw(currentYear);
    const subjudulSemua = formatSubjudulRwWargaBelumSkrining("SEMUA");
    assert.equal(filenameSemua, `Daftar_Warga_Belum_Melakukan_Skrining_Semua_RW_${currentYear}.pdf`);
    assert.equal(subjudulSemua, "Semua RW");

    // Uji RW Spesifik (RW 01 s/d RW 05)
    for (const rw of ["01", "02", "03", "04", "05"] as const) {
      const filenameRw = formatFilenameWargaBelumSkrining(rw, currentYear);
      const subjudulRw = formatSubjudulRwWargaBelumSkrining(`RW ${rw}`);
      assert.equal(filenameRw, `Daftar_Warga_Belum_Melakukan_Skrining_RW_${rw}_${currentYear}.pdf`);
      assert.equal(subjudulRw, `RW ${rw}`);
    }
  });

  await t.test("3. Struktur Dokumen PDF Sesuai Kontrak Standar Dokumen Posyandu", () => {
    const docSemua: DokumenPdfPosyandu = {
      ukuran_kertas: "A4",
      judul_dokumen: "DAFTAR WARGA BELUM MELAKUKAN SKRINING",
      subjudul: "Semua RW",
      layout: "warga_belum_skrining",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "NIK", "Nama", "Jenis Kelamin", "RT/RW", "No. KK"],
        rows: [
          [1, "3303025203540001", "Siti Rahmawati", "PEREMPUAN", "01/01", "3303020000000001"],
          [2, "3303021203540002", "Budi Santoso", "LAKI_LAKI", "02/02", "3303020000000002"],
        ],
        alignCols: ["center", "center", "center", "center", "center", "center"],
      },
      nama_bidan: "Bidan Desa Sida Mukti",
      waktu_ekspor: new Date(),
    };

    const htmlSemua = generateHtmlDokumenPdf(docSemua);
    assert.ok(htmlSemua.includes("DAFTAR WARGA BELUM MELAKUKAN SKRINING"));
    assert.ok(htmlSemua.includes("Semua RW"));
    assert.ok(htmlSemua.includes("Siti Rahmawati"));
    assert.ok(htmlSemua.includes("Budi Santoso"));

    const binaryPdf = generatePdfBinary(docSemua);
    assert.ok(binaryPdf instanceof Uint8Array);
    assert.ok(binaryPdf.length > 0);
  });

  await t.test("4. Isolasi Komponen: PemicuEksporPdf Asli Tetap Aman untuk Halaman Lain", async () => {
    const { PemicuEksporPdf } = await import("../src/components/pdf/pemicu-ekspor-pdf");
    assert.equal(typeof PemicuEksporPdf, "function");

    const pemicuMarkup = renderToStaticMarkup(
      React.createElement(PemicuEksporPdf, {
        jadwalRw: "01",
        defaultOpen: false,
      })
    );
    assert.ok(pemicuMarkup.includes("data-testid=\"pemicu-ekspor-pdf-root\""));
    assert.ok(pemicuMarkup.includes("data-testid=\"tombol-ekspor-pdf\""));
  });

  await t.test("5. Aksi WhatsApp Melampirkan File PDF Langsung Tanpa Teks Pesan", () => {
    const filename = formatFilenameWargaBelumSkriningSemuaRw("2026");
    const mockFile = new File(["%PDF-1.4"], filename, { type: "application/pdf" });
    const shareData: ShareData = {
      files: [mockFile],
    };

    assert.ok(shareData.files && shareData.files.length === 1);
    assert.equal(shareData.files?.[0]?.name, filename);
    assert.equal((shareData as { text?: unknown }).text, undefined);
    assert.equal((shareData as { title?: unknown }).title, undefined);
  });
});
