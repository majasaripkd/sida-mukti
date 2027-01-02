import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { JadwalSection } from "../src/components/landing/jadwal-section";
import type { ActiveJadwalItem } from "../src/server/landing";

test("JadwalSection - Perataan Tengah Komponen Card Jadwal Posyandu", async (t) => {
  const dummyJadwalList: ActiveJadwalItem[] = [
    {
      id: 1,
      hari: "Sabtu",
      tanggalRaw: "2026-12-12",
      tanggalFormatted: "12 Desember 2026",
      jamBuka: "08:00",
      jamTutup: "11:30",
      jamOperasional: "08.00 - 11.30 WIB",
      rw: "01",
      isToday: false,
    },
    {
      id: 2,
      hari: "Minggu",
      tanggalRaw: "2026-12-20",
      tanggalFormatted: "20 Desember 2026",
      jamBuka: "08:00",
      jamTutup: "11:30",
      jamOperasional: "08.00 - 11.30 WIB",
      rw: "02",
      isToday: true,
    },
  ];

  await t.test("1. Badge wilayah dan badge Hari Ini memiliki perataan tengah horizontal (justify-center)", () => {
    const markup = renderToStaticMarkup(
      React.createElement(JadwalSection, { jadwalList: dummyJadwalList })
    );

    // Memastikan header kartu menggunakan justify-center untuk meratakan badge ke tengah secara horizontal
    assert.ok(
      markup.includes("flex flex-wrap items-center justify-center gap-2 mb-2.5 sm:mb-3"),
      "Header kartu wajib memiliki kelas 'justify-center' agar badge wilayah dan badge Hari Ini berada di tengah horizontal"
    );
    assert.ok(markup.includes("Wilayah RW 01"));
    assert.ok(markup.includes("Wilayah RW 02"));
    assert.ok(markup.includes("Hari Ini"));
  });

  await t.test("2. Judul tanggal dan hari memiliki perataan tengah horizontal (text-center)", () => {
    const markup = renderToStaticMarkup(
      React.createElement(JadwalSection, { jadwalList: dummyJadwalList })
    );

    assert.ok(
      markup.includes("mb-2.5 sm:mb-3 text-center"),
      "Blok hari & judul tanggal wajib memiliki kelas 'text-center' agar berada di posisi tengah horizontal"
    );
    assert.ok(markup.includes("12 Desember 2026"));
    assert.ok(markup.includes("20 Desember 2026"));
  });

  await t.test("3. Blok informasi jadwal berada di tengah horizontal (justify-center) dengan konten w-fit", () => {
    const markup = renderToStaticMarkup(
      React.createElement(JadwalSection, { jadwalList: dummyJadwalList })
    );

    assert.ok(
      markup.includes("pt-2 sm:pt-2.5 border-t border-gray-100 flex justify-center"),
      "Pembatas atas blok informasi wajib memiliki 'flex justify-center' agar blok informasi berada di tengah horizontal"
    );
    assert.ok(
      markup.includes("space-y-2 sm:space-y-2.5 text-xs sm:text-sm text-gray-700 w-fit max-w-full text-left"),
      "Kontainer informasi wajib memiliki kelas 'w-fit' untuk menjaga keselarasan kolom vertikal antar icon"
    );
  });

  await t.test("4. Setiap outline icon dan teks keterangan sejajar rapi di tengah secara vertikal (items-center)", () => {
    const markup = renderToStaticMarkup(
      React.createElement(JadwalSection, { jadwalList: dummyJadwalList })
    );

    assert.ok(
      markup.includes("flex items-center gap-2.5 sm:gap-3"),
      "Setiap baris informasi wajib menggunakan 'items-center' agar outline icon dan teks sejajar secara vertikal"
    );
    assert.ok(markup.includes("Hari &amp; Tanggal") || markup.includes("Hari & Tanggal"));
    assert.ok(markup.includes("Jam Operasional"));
    assert.ok(markup.includes("Sasaran Wilayah"));
  });

  await t.test("5. Empty state tetap berfungsi dengan baik ketika daftar jadwal kosong", () => {
    const markup = renderToStaticMarkup(
      React.createElement(JadwalSection, { jadwalList: [] })
    );

    assert.ok(markup.includes("id=\"jadwal-empty-state\""));
    assert.ok(markup.includes("Jadwal Belum Tersedia"));
  });
});
