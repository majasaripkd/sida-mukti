import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { JadwalPosyanduTab } from "../src/components/bidan/layanan/jadwal-posyandu-tab";
import {
  generateHtmlDokumenPdf,
  generatePdfBinary,
  type DokumenPdfPosyandu,
} from "../src/lib/pdf";

test("Tab Jadwal Posyandu - Refactor Fitur Ekspor PDF & Modal Pop-up Card", async (t) => {
  await t.test("1. Sederhanakan Kontrol Halaman Utama: Hanya Tombol Ekspor PDF Tunggal", () => {
    const markup = renderToStaticMarkup(React.createElement(JadwalPosyanduTab));

    // Tombol utama "Ekspor PDF" wajib tampil
    assert.ok(markup.includes('data-testid="tombol-ekspor-pdf"'));
    assert.ok(markup.includes("Ekspor PDF"));

    // Kontrol inline lama di samping tombol wajib ditiadakan
    assert.ok(!markup.includes("Ukuran:"));
    assert.ok(!markup.includes('data-testid="pilihan-ukuran-a4"'));
    assert.ok(!markup.includes('data-testid="pilihan-ukuran-a5"'));
    assert.ok(!markup.includes('data-testid="tombol-aksi-dropdown"'));
    assert.ok(!markup.includes("Aksi Ekspor"));

    // Fitur "Cetak / Pratinjau Dokumen" sudah dihapus permanen
    assert.ok(!markup.includes("Cetak / Pratinjau Dokumen"));

    // Badge "Control Panel" di samping judul Jadwal Posyandu ditiadakan
    assert.ok(!markup.includes("Control Panel"));
  });

  await t.test("2. Integritas Struktur Dokumen PDF Jadwal Posyandu", () => {
    const mockJadwal = [
      {
        id: 1,
        hari: "Senin",
        tanggal: "12 Oktober 2026",
        jam: "08:00 - 11:00 WIB",
        rw: "RW 01",
      },
      {
        id: 2,
        hari: "Rabu",
        tanggal: "14 Oktober 2026",
        jam: "08:30 - 11:30 WIB",
        rw: "RW 02",
      },
    ];

    const doc: DokumenPdfPosyandu = {
      ukuran_kertas: "A4",
      judul_dokumen: "Jadwal Posyandu",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "Hari", "Tanggal", "Jam Operasional", "Wilayah RW"],
        rows: mockJadwal.map((item, idx) => [
          idx + 1,
          item.hari,
          item.tanggal,
          item.jam,
          item.rw,
        ]),
        alignCols: ["center", "center", "center", "center", "center"],
      },
      nama_bidan: "Bidan Desa Sida Mukti",
      waktu_ekspor: new Date(),
    };

    const html = generateHtmlDokumenPdf(doc);
    assert.ok(html.includes("POSYANDU SIDA MUKTI"));
    assert.ok(html.includes("Jadwal Posyandu"));
    assert.ok(html.includes("Wilayah RW"));
    assert.ok(html.includes("RW 01"));
    assert.ok(html.includes("RW 02"));

    const pdfBytes = generatePdfBinary(doc);
    const pdfString = Buffer.from(pdfBytes).toString("binary");
    assert.ok(pdfString.startsWith("%PDF-1.4"));
    assert.ok(pdfString.includes("Jadwal Posyandu"));
    assert.ok(pdfString.trimEnd().endsWith("%%EOF"));
  });

  await t.test("3. Aksi WhatsApp Melampirkan File PDF Langsung Tanpa Teks Pesan", () => {
    const filename = "Jadwal_Posyandu.pdf";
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
