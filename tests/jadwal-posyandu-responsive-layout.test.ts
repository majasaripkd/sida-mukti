import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { JadwalPosyanduTab } from "../src/components/bidan/layanan/jadwal-posyandu-tab";
import { JadwalPosyanduCard } from "../src/components/bidan/layanan/jadwal-posyandu-card";
import type { JadwalPosyanduItem } from "../src/lib/validations/schema";

test("Tab Jadwal Posyandu — Responsivitas 1 Kolom Mobile/Tablet (< 1024px) & 4 Kolom Desktop (>= 1024px)", async (t) => {
  const rootDir = process.cwd();
  const tabFilePath = path.join(rootDir, "src/components/bidan/layanan/jadwal-posyandu-tab.tsx");
  const cardGridFilePath = path.join(rootDir, "src/components/ui/card-grid.tsx");

  const tabSource = fs.readFileSync(tabFilePath, "utf-8");
  const cardGridSource = fs.readFileSync(cardGridFilePath, "utf-8");

  await t.test("1. Loading skeleton tab Jadwal Posyandu memakai 1 kolom mobile/tablet dan 4 kolom desktop", () => {
    const markup = renderToStaticMarkup(React.createElement(JadwalPosyanduTab));

    assert.ok(
      markup.includes("grid grid-cols-1 lg:grid-cols-4 gap-4"),
      "Loading skeleton awal harus menggunakan grid 1 kolom pada mobile/tablet dan 4 kolom pada desktop (lg)"
    );
    assert.ok(
      !markup.includes("grid-cols-2"),
      "Loading skeleton Jadwal Posyandu tidak boleh memakai grid-cols-2"
    );
  });

  await t.test("2. Kontainer daftar jadwal aktif memakai 1 kolom mobile/tablet (< 1024px) dan 4 kolom desktop tanpa mengubah CardGrid global", () => {
    assert.ok(
      !tabSource.includes("CardGrid"),
      "JadwalPosyanduTab tidak lagi memakai komponen CardGrid global agar menu lain tetap aman"
    );
    assert.ok(
      tabSource.includes('gridClassName="grid grid-cols-1 lg:grid-cols-4 gap-4"'),
      "Skeleton gridClassName wajib grid-cols-1 lg:grid-cols-4 gap-4"
    );
    assert.ok(
      tabSource.includes('<div className="grid grid-cols-1 lg:grid-cols-4 gap-4 items-stretch">'),
      "Daftar kartu aktif wajib menggunakan grid-cols-1 lg:grid-cols-4 gap-4 items-stretch"
    );
    assert.ok(
      tabSource.includes("animationIndex={idx}") &&
        tabSource.includes("animationBaseDelay={25}") &&
        tabSource.includes("animationBatchSize={16}"),
      "Animasi kemunculan bertahap (stagger) pada daftar kartu wajib tetap dipertahankan"
    );

    // Pastikan CardGrid global tidak berubah
    assert.ok(
      cardGridSource.includes('"sm:grid-cols-2 lg:grid-cols-4"') &&
        cardGridSource.includes('"grid-cols-2"'),
      "Komponen global CardGrid untuk modul lain harus tetap tidak berubah"
    );
  });

  await t.test("3. Proporsi kartu JadwalPosyanduCard rapi pada mobile/tablet dan mempertahankan urutan tata letak internal", () => {
    const todayJadwal: JadwalPosyanduItem = {
      id: 101,
      hari: "Sabtu",
      tanggalRaw: "2026-12-12",
      tanggalFormatted: "12 Desember 2026",
      jamBuka: "08:00",
      jamTutup: "11:30",
      jamOperasional: "08:00 - 11:30 WIB",
      rw: "01",
      isToday: true,
      createdAt: "2026-12-12T00:00:00.000Z",
    };

    const markup = renderToStaticMarkup(
      React.createElement(JadwalPosyanduCard, {
        jadwal: todayJadwal,
        onEdit: () => {},
        onDelete: () => {},
      })
    );

    // Padding dan tinggi seragam
    assert.ok(markup.includes("p-4 sm:p-5"), "Kartu memakai padding lega p-4 sm:p-5");
    assert.ok(markup.includes("h-full"), "Kartu memakai h-full agar tinggi baris seragam");

    // Tidak memakai kelas mikro 2-kolom mobile yang sempit
    assert.ok(
      !/(?:^|[\s"])p-2\.5(?:$|[\s"])/.test(markup),
      "Kartu tidak boleh memakai padding sempit p-2.5"
    );
    assert.ok(!markup.includes("text-[9.5px]"), "Kartu tidak boleh memakai font terlalu kecil 9.5px");
    assert.ok(!markup.includes("text-[10px]"), "Kartu tidak boleh memakai font terlalu kecil 10px");

    // Skala teks dan ikon proporsional mobile/tablet (< lg) serta desktop (>= lg)
    assert.ok(
      markup.includes("text-base sm:text-lg lg:text-base"),
      "Tanggal utama memakai skala proporsional mobile/tablet/desktop"
    );
    assert.ok(
      markup.includes("text-xs sm:text-sm lg:text-xs"),
      "Baris rincian memakai ukuran huruf proporsional pada mobile, tablet, dan desktop"
    );
    assert.ok(
      markup.includes("h-6 w-6 sm:h-7 sm:w-7 lg:h-6 lg:w-6"),
      "Wadah ikon rincian memakai ukuran proporsional pada mobile, tablet, dan desktop"
    );

    // Urutan tata letak internal tetap terjaga: Wilayah RW -> Hari Ini -> Hari -> Tanggal -> Jam -> Edit/Hapus
    const idxRw = markup.indexOf("Wilayah RW 01");
    const idxToday = markup.indexOf("Hari Ini");
    const idxHari = markup.indexOf("Sabtu");
    const idxTanggal = markup.indexOf("12 Desember 2026");
    const idxJam = markup.indexOf("08:00 - 11:30 WIB");
    const idxEdit = markup.indexOf("Edit Jadwal");
    const idxHapus = markup.indexOf("Hapus Jadwal");

    assert.ok(idxRw > -1 && idxToday > idxRw, "Badge Wilayah RW dan Hari Ini berada di bagian atas");
    assert.ok(idxHari > idxToday && idxTanggal > idxHari, "Hari dan tanggal utama berada di bawah badge header");
    assert.ok(idxJam > idxTanggal, "Jam operasional berada di bagian rincian tengah");
    assert.ok(idxEdit > idxJam && idxHapus > idxEdit, "Tombol aksi Edit dan Hapus berada di pojok kanan bawah");
    assert.ok(
      markup.includes("border-border/40 flex items-center justify-end"),
      "Footer kartu tetap rata kanan dengan justify-end"
    );
  });
});
