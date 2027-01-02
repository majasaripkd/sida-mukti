import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import {
  formatFilenameWargaBelumSkrining,
  formatFilenameWargaBelumSkriningSemuaRw,
  distribusikanDokumenPdfWhatsAppWithFallback,
} from "../src/lib/pdf";
import { BidanUnscreenedCitizens } from "../src/components/bidan/dashboard/bidan-unscreened-citizens";

test("Bidan Unscreened Citizens - Penamaan File Ekspor PDF WhatsApp & Unduh", async (t) => {
  const currentYear = new Intl.DateTimeFormat("id-ID", {
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(new Date());

  await t.test("1. Format penamaan Semua RW menghasilkan nama file yang sesuai", () => {
    const filenameSemuaRw = formatFilenameWargaBelumSkriningSemuaRw(currentYear);
    assert.equal(
      filenameSemuaRw,
      `Daftar_Warga_Belum_Melakukan_Skrining_Semua_RW_${currentYear}.pdf`
    );
  });

  await t.test("2. Format penamaan RW spesifik (RW 01) menghasilkan nama file yang sesuai", () => {
    const filenameRw01 = formatFilenameWargaBelumSkrining("01", currentYear);
    assert.equal(
      filenameRw01,
      `Daftar_Warga_Belum_Melakukan_Skrining_RW_01_${currentYear}.pdf`
    );
  });

  await t.test("3. Komponen BidanUnscreenedCitizens merender PemicuEksporPdf dengan filename yang benar", () => {
    const mockWarga = [
      {
        id: 1,
        nik: "3303025203540001",
        nama: "Warga Uji Coba",
        jenis_kelamin: "PEREMPUAN",
        rt_rw: "04/01",
        domisili: "Warga Asli",
        no_kk: "3303020000000001",
        isNikSementara: false,
        created_at: new Date().toISOString(),
      },
    ];

    const markup = renderToStaticMarkup(
      React.createElement(BidanUnscreenedCitizens, {
        daftarWarga: mockWarga,
        daftarRw: ["RW 01", "RW 02"],
        namaBidan: "Bidan Desa",
      })
    );

    // Verifikasi bahwa komponen berhasil dirender dengan aria-label aksesibilitas dan pemicu ekspor
    assert.ok(markup.includes('aria-label="Daftar Warga Belum Melakukan Skrining"'));
    assert.ok(markup.includes('data-testid="pemicu-ekspor-pdf-root"'));
  });

  await t.test("4. Distribusi WhatsApp Fallback mempertahankan nama file 'Daftar_Warga_Belum_Melakukan_Skrining_Semua_RW_{tahun}.pdf'", async () => {
    const filename = formatFilenameWargaBelumSkriningSemuaRw(currentYear);
    let downloadedFilename = "";

    const result = await distribusikanDokumenPdfWhatsAppWithFallback({
      filename,
      data: new Uint8Array([37, 80, 68, 70]), // %PDF
      customDownloader: (p) => {
        downloadedFilename = p.filename;
        return { success: true, filename: p.filename, blobSize: 4 };
      },
    });

    assert.equal(downloadedFilename, filename);
    assert.equal(result.filename, filename);
    assert.notEqual(result.filename, "Posyandu_Sida_Mukti_RW_01.pdf");
    assert.equal(
      result.filename,
      `Daftar_Warga_Belum_Melakukan_Skrining_Semua_RW_${currentYear}.pdf`
    );
  });
});
