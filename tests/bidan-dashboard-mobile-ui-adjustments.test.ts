/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { BidanStatCards } from "../src/components/bidan/dashboard/bidan-stat-cards";
import { DashboardSyncControl } from "../src/components/queue/dashboard-sync-control";
import { BidanUnscreenedCitizens } from "../src/components/bidan/dashboard/bidan-unscreened-citizens";
import type { BidanDashboardStatistik } from "../src/server/bidan-dashboard";

test("Bidan Dashboard Mobile UI Adjustments Test Suite", async (t) => {
  await t.test("1. Kartu Warga Sehat badge persentase menggunakan fit-content / inline-block dan gap-1", () => {
    const mockStatistik: BidanDashboardStatistik = {
      totalWarga: { total: 413, k2Percent: 48, k3Percent: 52 },
      skriningWarga: {
        totalWarga: 413,
        telahSkriningCount: 10,
        belumSkriningCount: 403,
        persentaseTelahSkrining: 2,
        persentaseBelumSkrining: 98,
        semuaWargaTelahSkrining: false,
      },
      wargaSehat: { total: 4, k2Percent: 75, k3Percent: 25 },
      sasaranDirujuk: { total: 2 },
    };

    const markup = renderToStaticMarkup(
      React.createElement(BidanStatCards, { statistik: mockStatistik })
    );

    // 1. Badge persentase tidak membentang penuh (memiliki w-fit dan inline-block)
    assert.ok(
      markup.includes("inline-block w-fit"),
      "Badge persentase Warga Sehat wajib menggunakan inline-block w-fit agar fit-content"
    );
    assert.ok(
      markup.includes("px-2 py-0.5"),
      "Badge persentase Warga Sehat wajib memiliki padding vertikal compact py-0.5"
    );

    // 2. Kontainer menggunakan flex-col items-center gap-1 agar teks bulan di bawahnya naik rapi dan rata tengah
    assert.ok(
      markup.includes("flex flex-col items-center gap-1"),
      "Kontainer Warga Sehat wajib menggunakan flex-col items-center gap-1"
    );

    // 3. Teks persentase dan teks bulan ada di markup
    assert.ok(markup.includes("75% = K2, 25% = K3"), "Wajib memuat persentase 75% = K2, 25% = K3");
    assert.ok(markup.includes("Bulan"), "Wajib memuat teks Bulan");
  });

  await t.test("2. Header DashboardSyncControl menyembunyikan teks 'Diperbarui:' pada mobile dan menjaga whitespace-nowrap", () => {
    const mobileSuffix = React.createElement(
      "span",
      null,
      "• ",
      React.createElement("span", { className: "hidden sm:inline" }, "Diperbarui: "),
      "10.24.37 WIB"
    );

    const markup = renderToStaticMarkup(
      React.createElement(DashboardSyncControl, {
        variant: "navbar",
        buttonId: "btn-manual-sync-bidan",
        connectionText: "Tersinkron dengan state backend terbaru secara real-time.",
        isLoading: false,
        isOnline: true,
        onRefresh: () => {},
        suffixText: mobileSuffix,
      })
    );

    // 1. Suffix text span memiliki whitespace-nowrap agar tidak terpotong ke bawah (text wrap)
    assert.ok(
      markup.includes("whitespace-nowrap"),
      "Suffix text wajib memiliki whitespace-nowrap agar tidak turun ke bawah"
    );

    // 2. Tombol refresh memiliki shrink-0
    assert.ok(
      markup.includes("shrink-0"),
      "Tombol manual sync wajib memiliki shrink-0 agar layout tetap stabil"
    );

    // 3. Suffix text memiliki kelas hidden sm:inline pada 'Diperbarui:'
    assert.ok(
      markup.includes("hidden sm:inline"),
      "Teks 'Diperbarui:' wajib disembunyikan pada mobile (< sm) dengan kelas hidden sm:inline"
    );
    assert.ok(
      markup.includes("10.24.37 WIB"),
      "Jam dan zona waktu wajib tetap ter-render"
    );
  });

  await t.test("3. Kartu Sasaran Dirujuk tersusun vertikal tepat di bawah badge Wajib Rujuk dan rata tengah tanpa titik pemisah", () => {
    const mockStatistik: BidanDashboardStatistik = {
      totalWarga: { total: 413, k2Percent: 48, k3Percent: 52 },
      skriningWarga: {
        totalWarga: 413,
        telahSkriningCount: 10,
        belumSkriningCount: 403,
        persentaseTelahSkrining: 2,
        persentaseBelumSkrining: 98,
        semuaWargaTelahSkrining: false,
      },
      wargaSehat: { total: 4, k2Percent: 75, k3Percent: 25 },
      sasaranDirujuk: { total: 2 },
    };

    const markup = renderToStaticMarkup(
      React.createElement(BidanStatCards, { statistik: mockStatistik })
    );

    const articles = markup.split("<article").slice(1);
    const sasaranDirujukArticle = articles[3];
    assert.ok(sasaranDirujukArticle, "Card Sasaran Dirujuk harus ditemukan");

    assert.ok(
      sasaranDirujukArticle.includes("flex flex-col items-center gap-1 text-xs"),
      "Kontainer Sasaran Dirujuk wajib menggunakan flex flex-col items-center gap-1 text-xs"
    );
    assert.ok(
      sasaranDirujukArticle.includes("Wajib Rujuk"),
      "Wajib memuat badge 'Wajib Rujuk'"
    );
    assert.ok(
      sasaranDirujukArticle.includes("Bulan"),
      "Wajib memuat teks Bulan"
    );
    assert.ok(
      !sasaranDirujukArticle.includes("•"),
      "Card Sasaran Dirujuk tidak boleh memuat titik pemisah (•)"
    );
  });

  await t.test("4. Filter dan tombol pada Daftar Warga Belum Melakukan Skrining menggunakan grid 2 kolom di mobile dan tinggi seragam h-9", () => {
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

    // 1. Grid 2 kolom di mobile dan 4 kolom di tablet/desktop untuk 4 dropdown filter & urutkan
    assert.ok(
      markup.includes("grid grid-cols-2 md:grid-cols-4 gap-2.5"),
      "Kontrol filter dan urutkan harus menggunakan grid 2 kolom dengan gap-2.5 pada mobile dan 4 kolom di tablet/desktop"
    );
    assert.ok(
      markup.includes("col-span-2 sm:col-span-1"),
      "Dropdown berlabel panjang (Domisili & Urutkan) harus melebar 2 kolom di layar mobile sempit agar teks utuh"
    );

    // 2. Input pencarian full width di mobile dan melebar proporsional di desktop
    assert.ok(
      markup.includes("id=\"search-warga-input\""),
      "Input pencarian harus ditemukan"
    );
    assert.ok(
      markup.includes("w-full min-w-0 sm:flex-1"),
      "Input pencarian harus menggunakan w-full pada mobile dan melebar proporsional (sm:flex-1) pada layar lebih besar"
    );

    // 3. Dropdown dan tombol menggunakan w-full pada mobile, tinggi konsisten h-9/min-h-9, dan tanpa truncate
    assert.ok(
      markup.includes("id=\"filter-domisili-select\""),
      "Filter domisili harus ditemukan"
    );
    assert.ok(
      markup.includes("id=\"filter-rw-select\""),
      "Filter RW harus ditemukan"
    );
    assert.ok(
      markup.includes("id=\"filter-rt-select\""),
      "Filter RT harus ditemukan"
    );
    assert.ok(
      markup.includes("id=\"sort-warga-select\""),
      "Urutan nama harus ditemukan"
    );
    assert.ok(
      markup.includes("data-testid=\"tombol-ekspor-pdf\""),
      "Tombol ekspor PDF harus ditemukan"
    );
    assert.ok(
      markup.includes("justify-center"),
      "Tombol ekspor PDF harus rata tengah saat melebar di mobile"
    );
    const gridStart = markup.indexOf('id="warga-card-grid"');
    const controlsMarkup = gridStart !== -1 ? markup.slice(0, gridStart) : markup;
    assert.ok(
      !controlsMarkup.includes("truncate"),
      "Label opsi dropdown tidak boleh memakai truncate agar tidak terpotong menjadi '...' di mobile"
    );
  });

  await t.test("5. 4 Stat Card Dashboard Bidan menampilkan ikon outline di sebelah kiri teks judul dalam flex container rata tengah", () => {
    const mockStatistik: BidanDashboardStatistik = {
      totalWarga: { total: 413, k2Percent: 48, k3Percent: 52 },
      skriningWarga: {
        totalWarga: 413,
        telahSkriningCount: 10,
        belumSkriningCount: 403,
        persentaseTelahSkrining: 2,
        persentaseBelumSkrining: 98,
        semuaWargaTelahSkrining: false,
      },
      wargaSehat: { total: 4, k2Percent: 75, k3Percent: 25 },
      sasaranDirujuk: { total: 2 },
    };

    const markup = renderToStaticMarkup(
      React.createElement(BidanStatCards, { statistik: mockStatistik })
    );

    const articles = markup.split("<article").slice(1);
    assert.equal(articles.length, 4, "Harus terdapat 4 card statistik pada Dashboard Bidan");

    // 1. Setiap card wajib memiliki kontainer header flex items-center justify-center gap-2 mb-2
    for (const article of articles) {
      assert.ok(
        article.includes("flex items-center justify-center gap-2 mb-2"),
        "Header judul card wajib menggunakan flex items-center justify-center gap-2 mb-2"
      );
      assert.ok(
        article.includes("h-7 w-7"),
        "Kotak outline ikon wajib berukuran compact h-7 w-7"
      );
      assert.ok(
        article.includes('width="16" height="16"'),
        "Ikon outline di dalam header wajib diperkecil menjadi ukuran 16px"
      );
      assert.ok(
        article.includes("whitespace-nowrap"),
        "Teks judul card wajib memiliki whitespace-nowrap agar tidak turun baris (wrap) pada mode desktop 4 kolom"
      );
    }

    // 2. Card 1: Total Warga - ikon di sebelah kiri teks judul
    const card1 = articles[0];
    assert.ok(card1, "Card 1 harus ditemukan");
    const card1IconIndex = card1.indexOf("lucide-users");
    const card1TextIndex = card1.indexOf("Total Warga");
    assert.ok(card1IconIndex !== -1 && card1TextIndex !== -1, "Card 1 harus memuat ikon dan teks");
    assert.ok(card1IconIndex < card1TextIndex, "Ikon Total Warga wajib berada di sebelah kiri teks judul");

    // 3. Card 2: Skrining Warga - ikon di sebelah kiri teks judul
    const card2 = articles[1];
    assert.ok(card2, "Card 2 harus ditemukan");
    const card2IconIndex = card2.indexOf("lucide-circle-check");
    const card2TextIndex = card2.indexOf("Skrining Warga");
    assert.ok(card2IconIndex !== -1 && card2TextIndex !== -1, "Card 2 harus memuat ikon dan teks");
    assert.ok(card2IconIndex < card2TextIndex, "Ikon Skrining Warga wajib berada di sebelah kiri teks judul");

    // 4. Card 3: Warga Sehat - ikon di sebelah kiri teks judul
    const card3 = articles[2];
    assert.ok(card3, "Card 3 harus ditemukan");
    const card3IconIndex = card3.indexOf("lucide-heart-pulse");
    const card3TextIndex = card3.indexOf("Warga Sehat");
    assert.ok(card3IconIndex !== -1 && card3TextIndex !== -1, "Card 3 harus memuat ikon dan teks");
    assert.ok(card3IconIndex < card3TextIndex, "Ikon Warga Sehat wajib berada di sebelah kiri teks judul");

    // 5. Card 4: Sasaran Dirujuk - ikon di sebelah kiri teks judul
    const card4 = articles[3];
    assert.ok(card4, "Card 4 harus ditemukan");
    const card4IconIndex = card4.indexOf("lucide-triangle-alert");
    const card4TextIndex = card4.indexOf("Sasaran Dirujuk");
    assert.ok(card4IconIndex !== -1 && card4TextIndex !== -1, "Card 4 harus memuat ikon dan teks");
    assert.ok(card4IconIndex < card4TextIndex, "Ikon Sasaran Dirujuk wajib berada di sebelah kiri teks judul");

    // 6. Verifikasi styling dinamis Card 2 saat seluruh warga telah skrining (100%)
    const mockStatistik100: BidanDashboardStatistik = {
      ...mockStatistik,
      skriningWarga: {
        ...mockStatistik.skriningWarga,
        telahSkriningCount: 413,
        belumSkriningCount: 0,
        persentaseTelahSkrining: 100,
        persentaseBelumSkrining: 0,
        semuaWargaTelahSkrining: true,
      },
    };

    const markup100 = renderToStaticMarkup(
      React.createElement(BidanStatCards, { statistik: mockStatistik100 })
    );
    const card2100 = markup100.split("<article").slice(1)[1];
    assert.ok(card2100, "Card 2 (100%) harus ditemukan");
    assert.ok(
      card2100.includes("bg-emerald-100 text-emerald-700 border-emerald-300"),
      "Card 2 wajib menampilkan styling hijau penuh saat semua warga telah skrining"
    );
  });
});
