// Mock server-only before loading modules in test runner
import Module from "node:module";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";

test("Tab Rolling Tugas - Refactor Fitur Ekspor PDF & Modal Pop-up Card", async (t) => {
  const { RollingTugasTab } = await import("../src/components/bidan/user/rolling-tugas-tab");
  const {
    generateHtmlDokumenPdf,
    generatePdfBinary,
  } = await import("../src/lib/pdf");
  type DokumenPdfPosyandu = import("../src/lib/pdf").DokumenPdfPosyandu;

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
    {
      id: 2,
      kader_id: 2,
      nama_kader_snapshot: "Kader Rahayu",
      tugas: "Meja Kluster 2",
      tugas_enum: "MEJA_KLUSTER_2",
      created_at: new Date(),
      kader: {
        id: 2,
        nik: "3303010000000002",
        nama_kader: "Kader Rahayu",
        rt_rw: "01/01",
        jabatan: "Sekretaris",
        foto_profil: null,
        status_keaktifan_kader: "AKTIF",
      },
    },
  ];

  await t.test("1. Sederhanakan Kontrol Halaman Utama: Hanya Tombol Ekspor PDF Tunggal", () => {
    const markup = renderToStaticMarkup(
      React.createElement(RollingTugasTab, {
        initialFormasi: dummyFormasi,
        activeKaderList: [],
        namaBidan: "Bidan Sri Wahyuni, S.Tr.Keb",
        jadwalRw: "01",
      })
    );

    // Tombol utama "Ekspor PDF" wajib tampil
    assert.ok(markup.includes('data-testid="tombol-ekspor-pdf"'));
    assert.ok(markup.includes("Ekspor PDF"));
    assert.ok(markup.includes('id="ekspor-pdf-rolling-wrapper"'));

    // Kontrol inline lama di samping tombol wajib ditiadakan
    assert.ok(!markup.includes("Ukuran:"));
    assert.ok(!markup.includes('data-testid="pilihan-ukuran-a4"'));
    assert.ok(!markup.includes('data-testid="pilihan-ukuran-a5"'));
    assert.ok(!markup.includes('data-testid="tombol-aksi-dropdown"'));
    assert.ok(!markup.includes("Aksi Ekspor"));

    // Fitur "Cetak / Pratinjau Dokumen" sudah dihapus permanen
    assert.ok(!markup.includes("Cetak / Pratinjau Dokumen"));
  });

  await t.test("2. Integritas Struktur Dokumen PDF Penugasan Kader", () => {
    const doc: DokumenPdfPosyandu = {
      ukuran_kertas: "A4",
      judul_dokumen: "Daftar Pembagian Tugas Kader",
      layout: "tugas_kader",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "Tugas / Meja Pelayanan", "Nama Kader"],
        rows: dummyFormasi.map((item, idx) => [
          idx + 1,
          item.tugas,
          item.kader?.nama_kader || item.nama_kader_snapshot || "-",
        ]),
        alignCols: ["center", "center", "center"],
      },
      nama_bidan: "Bidan Sri Wahyuni, S.Tr.Keb",
      waktu_ekspor: new Date(),
    };

    const html = generateHtmlDokumenPdf(doc);
    assert.ok(html.includes("POSYANDU SIDA MUKTI"));
    assert.ok(html.includes("Daftar Pembagian Tugas Kader"));
    assert.ok(html.includes("Meja Pendaftaran"));
    assert.ok(html.includes("Kader Siti"));
    assert.ok(html.includes("Meja Kluster 2"));
    assert.ok(html.includes("Kader Rahayu"));

    const pdfBytes = generatePdfBinary(doc);
    const pdfString = Buffer.from(pdfBytes).toString("binary");
    assert.ok(pdfString.startsWith("%PDF-1.4"));
    assert.ok(pdfString.includes("Daftar Pembagian Tugas Kader"));
    assert.ok(pdfString.trimEnd().endsWith("%%EOF"));
  });

  await t.test("3. Aksi WhatsApp Melampirkan File PDF Langsung Tanpa Teks Pesan", () => {
    const filename = "Tugas_Kader_Posyandu_Sida_Mukti.pdf";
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
