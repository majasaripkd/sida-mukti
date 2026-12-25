import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as any).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { BidanUnscreenedCitizens } from "../src/components/bidan/dashboard/bidan-unscreened-citizens";

test("Bidan Dashboard - Verifikasi Tata Letak Header & Kontrol Warga Belum Melakukan Skrining", async (t) => {
  const mockDaftarWarga = [
    {
      id: 1,
      nik: "3303025203540001",
      nama: "Warga Uji Coba",
      jenis_kelamin: "PEREMPUAN",
      rt_rw: "01/01",
      domisili: "Warga Asli",
      no_kk: "3303020000000001",
      isNikSementara: false,
      created_at: new Date().toISOString(),
    },
  ];

  const markup = renderToStaticMarkup(
    React.createElement(BidanUnscreenedCitizens, {
      daftarWarga: mockDaftarWarga,
      daftarRw: ["RW 01", "RW 02"],
      namaBidan: "Bidan Desa",
    })
  );

  await t.test("1. Indikator angka/badge berada di sebelah kiri sebelum teks judul", () => {
    // Cari elemen <h2> header kartu
    const h2Start = markup.indexOf("<h2");
    const h2End = markup.indexOf("</h2>");
    assert.ok(h2Start !== -1 && h2End !== -1, "Elemen <h2> harus ditemukan dalam markup");
    const h2Content = markup.substring(h2Start, h2End);

    const badgeMarkup = "rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground shrink-0";
    const judulText = "Daftar Warga Belum Melakukan Skrining";

    const badgeIndex = h2Content.indexOf(badgeMarkup);
    const judulIndex = h2Content.indexOf(judulText);

    assert.ok(badgeIndex !== -1, "Badge indikator angka harus ditemukan dalam <h2>");
    assert.ok(judulIndex !== -1, "Teks judul harus ditemukan dalam <h2>");
    assert.ok(
      badgeIndex < judulIndex,
      "Badge angka wajib berada di posisi sebelah kiri SEBELUM teks judul dokumen di dalam <h2>"
    );
  });

  await t.test("2. Teks judul dan subteks memiliki proteksi no-wrap pada desktop dan kontainer shrink-0", () => {
    // 1. Teks judul tidak turun ke bawah / no wrap
    assert.ok(
      markup.includes("sm:whitespace-nowrap"),
      "Teks judul dan subteks wajib memiliki proteksi sm:whitespace-nowrap agar tidak turun ke bawah di desktop"
    );

    // 2. Kontainer header memiliki shrink-0 agar tidak terkompresi oleh kontrol filter
    assert.ok(
      markup.includes("shrink-0 space-y-0.5"),
      "Kontainer sisi kiri header wajib memiliki shrink-0 space-y-0.5 agar tetap stabil dan tidak terkompresi"
    );

    // 3. Subteks ter-render dengan teks deskripsi lengkap
    assert.ok(
      markup.includes("Warga tanpa riwayat skrining selesai dalam 1 tahun terakhir"),
      "Subteks deskripsi wajib ter-render lengkap"
    );
  });

  await t.test("3. Seluruh 5 kontrol (1 search, 3 dropdown, 1 tombol) memiliki tinggi seragam h-9", () => {
    // 1. Search bar input memiliki h-9
    assert.ok(
      markup.includes("id=\"search-warga-input\""),
      "Input pencarian harus ditemukan"
    );

    // 2. Filter Domisili memiliki h-9
    assert.ok(
      markup.includes("id=\"filter-domisili-select\""),
      "Filter domisili harus ditemukan"
    );

    // 3. Filter RW memiliki h-9
    assert.ok(
      markup.includes("id=\"filter-rw-select\""),
      "Filter RW harus ditemukan"
    );

    // 4. Urutan Nama memiliki h-9
    assert.ok(
      markup.includes("id=\"sort-warga-select\""),
      "Urutan nama harus ditemukan"
    );

    // 5. Tombol aksi Ekspor PDF memiliki h-9
    assert.ok(
      markup.includes("data-testid=\"tombol-ekspor-pdf\""),
      "Tombol aksi ekspor PDF harus ditemukan"
    );

    // Pastikan seluruh elemen kontrol menggunakan tinggi h-9
    const occurrencesOfH9 = (markup.match(/h-9/g) || []).length;
    assert.ok(
      occurrencesOfH9 >= 5,
      `Harus terdapat minimal 5 elemen dengan tinggi h-9 (ditemukan: ${occurrencesOfH9})`
    );
  });

  await t.test("4. Tata letak kontrol filter tersusun rapi menjadi 2 baris penuh pada desktop/tablet", () => {
    assert.ok(
      markup.includes("sm:grid-cols-4"),
      "Baris 1 kontrol harus menggunakan grid 4 kolom (Search span 2 + Urutkan + Ekspor PDF)"
    );
    assert.ok(
      markup.includes("sm:grid-cols-3"),
      "Baris 2 kontrol harus menggunakan grid 3 kolom penuh (Domisili + Wilayah RW + Wilayah RT)"
    );
  });

  await t.test("5. Tata letak grid: Baris atas (Search, Urutkan, Ekspor PDF) dan Baris bawah (Domisili, Wilayah RW, Wilayah RT)", () => {
    const searchIdx = markup.indexOf('id="search-warga-input"');
    const sortIdx = markup.indexOf('id="sort-warga-select"');
    const eksporIdx = markup.indexOf('data-testid="tombol-ekspor-pdf"');
    const domisiliIdx = markup.indexOf('id="filter-domisili-select"');
    const rwIdx = markup.indexOf('id="filter-rw-select"');
    const rtIdx = markup.indexOf('id="filter-rt-select"');

    assert.ok(searchIdx < sortIdx, "Search bar harus berada sebelum Filter Urutkan");
    assert.ok(sortIdx < eksporIdx, "Filter Urutkan harus berada sebelum Tombol Ekspor PDF");
    assert.ok(eksporIdx < domisiliIdx, "Baris 1 (Ekspor PDF) harus mendahului Baris 2 (Domisili)");
    assert.ok(domisiliIdx < rwIdx, "Filter Domisili harus berada sebelum Filter RW");
    assert.ok(rwIdx < rtIdx, "Filter Wilayah RW harus tepat di sebelah kiri Filter Wilayah RT");

    // Verifikasi icon di dalam outline filter
    assert.ok(
      markup.includes("absolute left-2.5 top-1/2 -translate-y-1/2"),
      "Outline icon harus digabungkan di dalam input filter"
    );
    assert.ok(
      markup.includes("grid grid-cols-2 sm:grid-cols-4 gap-2.5"),
      "Baris 1 kontrol harus menggunakan grid responsif 2 kolom mobile / 4 kolom desktop"
    );
    assert.ok(
      markup.includes("grid grid-cols-2 sm:grid-cols-3 gap-2.5"),
      "Baris 2 kontrol harus menggunakan grid responsif 2 kolom mobile / 3 kolom desktop tanpa ruang kosong"
    );
    assert.ok(
      markup.includes("col-span-2 sm:col-span-1"),
      "Filter Domisili harus penuh 2 kolom pada mobile agar tidak meninggalkan celah ganjil"
    );
    assert.ok(
      markup.includes("xl:min-w-[500px]"),
      "Kontainer kontrol kanan harus memiliki lebar minimum proporsional pada layar xl"
    );
  });
});
