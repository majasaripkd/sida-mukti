import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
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

  await t.test("1. Kartu kontrol tidak menduplikasi judul/subteks namun mempertahankan aria-label aksesibilitas", () => {
    assert.ok(
      markup.includes('aria-label="Daftar Warga Belum Melakukan Skrining"'),
      "Pembungkus <section> wajib mempertahankan aria-label aksesibilitas"
    );
    assert.ok(
      !markup.includes("<h2"),
      "Kartu kontrol tidak boleh lagi merender heading <h2> duplikat"
    );
    assert.ok(
      !markup.includes("Warga tanpa riwayat skrining selesai dalam 1 tahun terakhir"),
      "Kartu kontrol tidak boleh lagi merender subteks duplikat"
    );
  });

  await t.test("2. Indikator jumlah memakai format ribuan Indonesia dengan tabular-nums dan tombol kondisional tersembunyi di awal", () => {
    assert.ok(
      markup.includes('data-testid="indikator-jumlah-warga"'),
      "Indikator jumlah warga harus tersedia di baris pertama kartu kontrol"
    );
    assert.ok(
      markup.includes("tabular-nums"),
      "Indikator jumlah warga wajib memakai tabular-nums agar lebar angka stabil"
    );
    assert.ok(
      markup.includes("1 warga"),
      "Indikator jumlah warga awal wajib menampilkan jumlah terformat diikuti kata 'warga'"
    );
    assert.ok(
      !markup.includes('id="search-warga-clear-btn"'),
      "Tombol hapus cepat pencarian (×) hanya boleh muncul saat ada kata kunci"
    );
    assert.ok(
      !markup.includes('id="btn-reset-filter-warga-belum-skrining"'),
      "Tombol Reset filter hanya boleh muncul saat ada filter atau pencarian aktif"
    );

    const mockRibuan = Array.from({ length: 1205 }, (_, i) => ({
      ...mockDaftarWarga[0]!,
      id: i + 1,
      nik: String(3303025203540000 + i),
      nama: `Warga ${i + 1}`,
    }));
    const markupRibuan = renderToStaticMarkup(
      React.createElement(BidanUnscreenedCitizens, {
        daftarWarga: mockRibuan,
        daftarRw: ["RW 01", "RW 02"],
        namaBidan: "Bidan Desa",
      })
    );
    assert.ok(
      markupRibuan.includes("1.205 warga"),
      "Indikator jumlah harus memformat ribuan Indonesia (contoh: 1.205 warga)"
    );
  });

  await t.test("3. Seluruh kontrol baris atas dan filter memiliki tinggi seragam serta label dropdown tanpa truncate", () => {
    assert.ok(markup.includes('id="search-warga-input"'), "Input pencarian harus ditemukan");
    assert.ok(markup.includes('id="filter-domisili-select"'), "Filter domisili harus ditemukan");
    assert.ok(markup.includes('id="filter-rw-select"'), "Filter RW harus ditemukan");
    assert.ok(markup.includes('id="filter-rt-select"'), "Filter RT harus ditemukan");
    assert.ok(markup.includes('id="sort-warga-select"'), "Filter Urutkan harus ditemukan");
    assert.ok(markup.includes('data-testid="tombol-ekspor-pdf"'), "Tombol aksi ekspor PDF mandiri harus ditemukan");

    const gridStart = markup.indexOf('id="warga-card-grid"');
    const controlsMarkup = gridStart !== -1 ? markup.slice(0, gridStart) : markup;

    const occurrencesOfH9 = (controlsMarkup.match(/h-9/g) || []).length;
    assert.ok(
      occurrencesOfH9 >= 7,
      `Seluruh elemen kontrol (baris atas + 4 dropdown min-h-9) harus konsisten setinggi h-9 (ditemukan: ${occurrencesOfH9})`
    );
    assert.ok(
      !controlsMarkup.includes("truncate"),
      "Label opsi dropdown dan tombol kontrol tidak boleh memakai class truncate agar teks tidak terpotong menjadi '...'"
    );
  });

  await t.test("4. Baris 2 filter tersusun grid 4 kolom simetris (Domisili -> RW -> RT -> Urutkan) dan adaptif di mobile", () => {
    assert.ok(
      markup.includes("grid grid-cols-2 md:grid-cols-4 gap-2.5 pt-3 border-t border-gray-100"),
      "Baris 2 kontrol wajib menggunakan grid 2 kolom mobile / 4 kolom tablet-desktop"
    );
    assert.ok(
      markup.includes("col-span-2 sm:col-span-1"),
      "Filter label panjang (Domisili & Urutkan) wajib melebar 2 kolom di layar sempit agar teks utuh"
    );

    const searchIdx = markup.indexOf('id="search-warga-input"');
    const countIdx = markup.indexOf('data-testid="indikator-jumlah-warga"');
    const domisiliIdx = markup.indexOf('id="filter-domisili-select"');
    const rwIdx = markup.indexOf('id="filter-rw-select"');
    const rtIdx = markup.indexOf('id="filter-rt-select"');
    const sortIdx = markup.indexOf('id="sort-warga-select"');

    assert.ok(searchIdx < countIdx, "Search bar harus berada sebelum indikator jumlah warga");
    assert.ok(countIdx < domisiliIdx, "Baris 1 harus mendahului Baris 2 (Domisili)");
    assert.ok(domisiliIdx < rwIdx, "Filter Domisili harus berada sebelum Filter Wilayah RW");
    assert.ok(rwIdx < rtIdx, "Filter Wilayah RW harus berada sebelum Filter Wilayah RT");
    assert.ok(rtIdx < sortIdx, "Filter Wilayah RT harus berada sebelum Filter Urutkan");
  });

  await t.test("5. Mendukung kontrol ekspor eksternal (hideExportButton) dan menyembunyikan kontrol saat zero-state", () => {
    const controlledMarkup = renderToStaticMarkup(
      React.createElement(BidanUnscreenedCitizens, {
        daftarWarga: mockDaftarWarga,
        daftarRw: ["RW 01", "RW 02"],
        namaBidan: "Bidan Desa",
        isExportModalOpen: false,
        onExportModalOpenChange: () => {},
        hideExportButton: true,
      })
    );
    assert.ok(
      !controlledMarkup.includes('data-testid="tombol-ekspor-pdf"'),
      "Tombol Ekspor PDF bawaan wajib disembunyikan saat hideExportButton bernilai true"
    );
    assert.ok(
      !controlledMarkup.includes('data-testid="pemicu-ekspor-pdf-root"'),
      "Wrapper tombol Ekspor PDF bawaan wajib disembunyikan saat hideExportButton bernilai true"
    );

    const zeroStateMarkup = renderToStaticMarkup(
      React.createElement(BidanUnscreenedCitizens, {
        daftarWarga: [],
        daftarRw: ["RW 01", "RW 02"],
        namaBidan: "Bidan Desa",
      })
    );
    assert.ok(
      zeroStateMarkup.includes("Semua warga telah melakukan skrining"),
      "Zero-state harus langsung menampilkan pesan seluruh warga sudah skrining"
    );
    assert.ok(
      !zeroStateMarkup.includes('id="search-warga-input"'),
      "Kartu kontrol pencarian dan filter wajib disembunyikan saat daftarWarga kosong"
    );
    assert.ok(
      !zeroStateMarkup.includes('data-testid="indikator-jumlah-warga"'),
      "Indikator jumlah wajib ikut disembunyikan saat seluruh warga sudah skrining"
    );
  });
});
