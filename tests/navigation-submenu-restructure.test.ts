/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";

// Mock server-only sebelum memuat komponen yang mengimpor server actions
const nodeModule = Module as unknown as {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
};
const origLoad = nodeModule._load;
nodeModule._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import { BidanDashboardContainer } from "../src/components/bidan/dashboard/bidan-dashboard-container";
import { WargaBelumSkriningContainer } from "../src/components/bidan/master-warga/warga-belum-skrining-container";
import { BidanLayananContainer } from "../src/components/bidan/layanan/bidan-layanan-container";
import type { BidanDashboardSnapshot } from "../src/server/bidan-dashboard";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
}

function makeMockDashboardSnapshot(): BidanDashboardSnapshot {
  return {
    version: "101",
    timestamp: new Date().toISOString(),
    statistik: {
      totalWarga: { total: 100, k2Percent: 45, k3Percent: 55 },
      skriningWarga: {
        totalWarga: 100,
        telahSkriningCount: 60,
        belumSkriningCount: 40,
        persentaseTelahSkrining: 60,
        persentaseBelumSkrining: 40,
        semuaWargaTelahSkrining: false,
      },
      wargaSehat: { total: 50, k2Percent: 50, k3Percent: 50 },
      sasaranDirujuk: { total: 10 },
    },
    trenKehadiranTahunBerjalan: [],
    kehadiranPerRwBulanBerjalan: [],
    daftarWargaBelumSkrining: [
      {
        id: 1,
        nik: "3303025203540001",
        nama: "Siti Aminah",
        jenis_kelamin: "PEREMPUAN",
        rt_rw: "01/01",
        domisili: "Warga Asli",
        no_kk: "3303020000000001",
        isNikSementara: false,
        created_at: new Date().toISOString(),
      },
    ],
    daftarRw: ["RW 01", "RW 02", "RW 03", "RW 04", "RW 05"],
    namaBidan: "Bidan Uji",
    notifikasi: {
      unreadCount: 0,
      items: [],
    },
  };
}

test("Restrukturisasi Navigasi Submenu & Pemisahan Warga Belum Skrining", async (t) => {
  await t.test("1. Dashboard Bidan hanya merender stat cards & grafik tanpa daftar warga belum skrining", () => {
    const html = renderToStaticMarkup(
      React.createElement(BidanDashboardContainer, {
        initialSnapshot: makeMockDashboardSnapshot(),
      })
    );

    assert.ok(html.includes("Total Warga"), "Dashboard wajib tetap menampilkan stat cards");
    assert.ok(html.includes("Skrining Warga"), "Dashboard wajib tetap menampilkan kartu Skrining Warga");
    assert.ok(
      !html.includes("Daftar Warga Belum Melakukan Skrining"),
      "Dashboard Bidan tidak boleh lagi merender daftar warga belum skrining"
    );
    assert.ok(
      !html.includes("Siti Aminah"),
      "Data warga belum skrining tidak boleh muncul di halaman Dashboard"
    );

    // File komponen asli tetap dipertahankan
    assert.ok(
      fs.existsSync(
        path.resolve(process.cwd(), "src/components/bidan/dashboard/bidan-unscreened-citizens.tsx")
      ),
      "File bidan-unscreened-citizens.tsx wajib tetap dipertahankan"
    );
  });

  await t.test("2. WargaBelumSkriningContainer merender judul & daftar dengan sinkronisasi real-time", () => {
    const html = renderToStaticMarkup(
      React.createElement(WargaBelumSkriningContainer, {
        initialSnapshot: makeMockDashboardSnapshot(),
      })
    );

    assert.ok(html.includes(">Warga Belum Skrining<"), "Judul halaman wajib tetap tersedia (sr-only) sebagai 'Warga Belum Skrining'");
    assert.ok(html.includes("sr-only"), "Judul halaman wajib disembunyikan secara visual menggunakan sr-only");
    assert.ok(
      html.includes('aria-label="Daftar Warga Belum Melakukan Skrining"'),
      "Section daftar wajib mempertahankan aria-label 'Daftar Warga Belum Melakukan Skrining'"
    );
    const sectionStart = html.indexOf('aria-label="Daftar Warga Belum Melakukan Skrining"');
    assert.ok(sectionStart !== -1, "Pembungkus section daftar harus ditemukan");
    const headerPart = html.slice(0, sectionStart);
    const sectionPart = html.slice(sectionStart);

    assert.ok(
      headerPart.includes('data-testid="badge-total-warga-belum-skrining"') &&
        headerPart.includes("1 warga") &&
        headerPart.includes("tabular-nums"),
      "Kartu header wajib menampilkan badge total warga belum skrining terformat dengan tabular-nums"
    );
    assert.ok(
      headerPart.includes('data-testid="tombol-ekspor-pdf"') &&
        headerPart.includes('data-testid="pemicu-ekspor-pdf-root"'),
      "Tombol Ekspor PDF wajib dirender pada kartu header atas"
    );
    assert.ok(
      !sectionPart.includes("tombol-ekspor-pdf"),
      "Tombol Ekspor PDF tidak boleh terduplikasi di dalam kartu kontrol daftar"
    );
    assert.ok(
      !sectionPart.includes("<h2") &&
        !sectionPart.includes("Warga tanpa riwayat skrining selesai dalam 1 tahun terakhir"),
      "Kartu kontrol tidak boleh lagi menampilkan judul atau subteks duplikat"
    );
    assert.ok(html.includes("Siti Aminah"), "Wajib menampilkan data warga belum skrining");
    assert.ok(
      !html.includes('id="btn-manual-sync-warga-belum-skrining"'),
      "Tombol sinkronisasi manual tidak boleh lagi dirender di body halaman"
    );

    const src = readRepoFile(
      "src/components/bidan/master-warga/warga-belum-skrining-container.tsx"
    );
    assert.ok(src.includes("useRegisterHeaderSync"), "Wajib mendaftarkan tombol sinkronisasi ke navbar");
    assert.ok(
      src.includes("btn-manual-sync-warga-belum-skrining"),
      "Wajib menjaga ID tombol sinkronisasi 'btn-manual-sync-warga-belum-skrining'"
    );
    assert.ok(src.includes("/api/bidan/dashboard"), "Wajib melakukan polling ke /api/bidan/dashboard");
    assert.ok(src.includes("lastVersionRef"), "Wajib menjaga rekonsiliasi berbasis version");
    assert.ok(src.includes("incomingVersion > lastVersionRef.current"));
  });

  await t.test("3. Seluruh rute induk melakukan redirect ke submenu default masing-masing", () => {
    const redirects: Array<[string, string]> = [
      ["src/app/bidan/master-warga/page.tsx", "/bidan/master-warga/data-warga"],
      ["src/app/bidan/layanan/page.tsx", "/bidan/layanan/layanan-kesehatan"],
      ["src/app/bidan/user/page.tsx", "/bidan/user/data-kader"],
      [
        "src/app/meja-pendaftaran/riwayat-pendaftaran/page.tsx",
        "/meja-pendaftaran/riwayat-pendaftaran/data-pendaftaran",
      ],
      [
        "src/app/meja-pendaftaran/riwayat-pendaftaran/antrean-hari-ini/page.tsx",
        "/meja-pendaftaran/riwayat-pendaftaran/data-pendaftaran?periode=HARI_INI",
      ],
      [
        "src/app/meja-pendaftaran/riwayat-pendaftaran/arsip-pendaftaran/page.tsx",
        "/meja-pendaftaran/riwayat-pendaftaran/data-pendaftaran?periode=MTD",
      ],
      [
        "src/app/meja-pendaftaran/operasional/page.tsx",
        "/meja-pendaftaran/operasional/printer",
      ],
      [
        "src/app/meja-kluster-2/riwayat-skrining/page.tsx",
        "/meja-kluster-2/riwayat-skrining/data-riwayat",
      ],
      [
        "src/app/meja-kluster-2/riwayat-skrining/riwayat-hari-ini/page.tsx",
        "/meja-kluster-2/riwayat-skrining/data-riwayat?periode=HARI_INI",
      ],
      [
        "src/app/meja-kluster-2/riwayat-skrining/arsip-k2/page.tsx",
        "/meja-kluster-2/riwayat-skrining/data-riwayat?periode=MTD",
      ],
      [
        "src/app/meja-kluster-3/riwayat-skrining/page.tsx",
        "/meja-kluster-3/riwayat-skrining/data-riwayat",
      ],
      [
        "src/app/meja-kluster-3/riwayat-skrining/riwayat-hari-ini/page.tsx",
        "/meja-kluster-3/riwayat-skrining/data-riwayat?periode=HARI_INI",
      ],
      [
        "src/app/meja-kluster-3/riwayat-skrining/arsip-k3/page.tsx",
        "/meja-kluster-3/riwayat-skrining/data-riwayat?periode=MTD",
      ],
    ];

    for (const [file, target] of redirects) {
      const content = readRepoFile(file);
      assert.ok(
        content.includes(`redirect("${target}")`),
        `${file} wajib mengarahkan ke ${target}`
      );
    }
  });

  await t.test("4. Seluruh halaman submenu tersedia dan mengaktifkan mode tanpa bar tab", () => {
    const pages: Array<[string, string[]]> = [
      ["src/app/bidan/master-warga/import-warga/page.tsx", ["ImportWargaContainer", 'title="Import Warga"']],
      ["src/app/bidan/master-warga/tambah-warga/page.tsx", ["TambahWargaContainer", 'title="Tambah Warga"']],
      ["src/app/bidan/master-warga/download-sasaran/page.tsx", ["redirect(", "/bidan/master-warga/sasaran", "searchParams"]],
      ["src/app/bidan/master-warga/warga-belum-skrining/page.tsx", ["WargaBelumSkriningContainer"]],
      ["src/app/bidan/master-warga/data-warga/page.tsx", ["MasterWargaContainer", 'title="Data Warga"']],
      ["src/app/bidan/master-warga/status-medis/page.tsx", ["StatusMedisContainer", 'title="Status Ibu"', "listStatusMedisWargaPaginated"]],
      ["src/app/bidan/master-warga/wilayah/page.tsx", ["WilayahContainer", 'title="Wilayah RT/RW"']],
      ["src/app/bidan/master-warga/status-usia/page.tsx", ["StatusUsiaContainer", 'title="Aturan Status Usia"', "getStatusUsiaOverview"]],
      ["src/app/bidan/master-warga/sasaran/page.tsx", ["SasaranContainer", 'title="Laporan Sasaran"', "getJumlahSasaranIndividu", "listWargaPaginated", "DOWNLOAD_SASARAN_PAGE_SIZE", "getAturanStatusUsiaAktif"]],
      ["src/app/meja-kluster-2/riwayat-skrining/data-riwayat/page.tsx", ['title="Data Riwayat K2"', "initialPeriode={initialPeriode}", "hideTabBar"]],
      ["src/app/meja-kluster-2/riwayat-skrining/kewajiban-tahunan/page.tsx", ['title="Kewajiban Tahunan"', "KewajibanTahunanKluster2Container"]],
      ["src/app/bidan/master-warga/laporan/page.tsx", ["LaporanContainer", 'title="Laporan"', "force-dynamic", "revalidate = 0"]],
      ["src/app/meja-kluster-3/riwayat-skrining/data-riwayat/page.tsx", ['title="Data Riwayat K3"', "initialPeriode={initialPeriode}", "hideTabBar"]],
      ["src/app/meja-kluster-3/riwayat-skrining/kewajiban-tahunan/page.tsx", ['title="Kewajiban Tahunan"', "KewajibanTahunanKluster3Container"]],
      ["src/app/bidan/layanan/layanan-kesehatan/page.tsx", ['title="Layanan Kesehatan"', 'activeTab="layanan-kesehatan"', "hideTabBar"]],
      ["src/app/bidan/layanan/jadwal-posyandu/page.tsx", ['title="Jadwal Posyandu"', 'activeTab="jadwal-posyandu"', "hideTabBar"]],
      ["src/app/bidan/layanan/dokumentasi/page.tsx", ['title="Dokumentasi"', 'activeTab="dokumentasi"', "hideTabBar"]],
      ["src/components/bidan/layanan/layanan-kesehatan-tab.tsx", ["MenuHeaderCard"]],
      ["src/components/bidan/layanan/jadwal-posyandu-tab.tsx", ["MenuHeaderCard"]],
      ["src/components/bidan/layanan/dokumentasi-tab.tsx", ["MenuHeaderCard"]],
      ["src/app/bidan/user/data-kader/page.tsx", ['title="Data Kader"', 'activeTab="data-kader"', "hideTabBar", "listKader"]],
      ["src/app/bidan/user/struktur-organisasi/page.tsx", ['title="Struktur Organisasi"', 'activeTab="struktur-organisasi"', "hideTabBar"]],
      ["src/components/bidan/user/data-kader-tab.tsx", ["MenuHeaderCard"]],
      ["src/components/bidan/user/struktur-organisasi-tab.tsx", ["MenuHeaderCard"]],
      ["src/app/bidan/user/rolling-tugas/page.tsx", ['title="Rolling Tugas"', 'activeTab="rolling-tugas"', "hideTabBar", "listKader", "MenuHeaderCard"]],
      ["src/app/bidan/user/account/page.tsx", ['title="Account"', 'activeTab="account"', "hideTabBar"]],
      ["src/app/bidan/user/profile/page.tsx", ['title="Profile"', 'activeTab="profile"', "hideTabBar"]],
      ["src/app/bidan/user/log-aktivitas/page.tsx", ['title="Log Aktivitas"', 'activeTab="log-aktivitas"', "hideTabBar"]],
      ["src/app/meja-pendaftaran/riwayat-pendaftaran/data-pendaftaran/page.tsx", ['title="Data Pendaftaran"', 'activeTab="data-pendaftaran"', "initialPeriode={initialPeriode}", "hideTabBar"]],
      ["src/app/meja-pendaftaran/riwayat-pendaftaran/antrean-dilewati/page.tsx", ['title="Antrean Dilewati"', 'activeTab="antrean-dilewati"', "hideTabBar"]],
    ];

    for (const [file, tokens] of pages) {
      assert.ok(fs.existsSync(path.resolve(process.cwd(), file)), `File ${file} wajib ada`);
      const content = readRepoFile(file);
      for (const token of tokens) {
        assert.ok(content.includes(token), `${file} wajib memuat ${token}`);
      }
    }
  });

  await t.test("5. Konfigurasi 4 layout modul memuat submenu lengkap & restrukturisasi 6 menu utama Bidan", () => {
    const bidanLayout = readRepoFile("src/app/bidan/layout.tsx");
    assert.ok(bidanLayout.includes('label: "Dashboard"'));
    assert.ok(bidanLayout.includes('label: "Master Data"'));
    assert.ok(bidanLayout.includes('label: "Master Warga"'));
    assert.ok(bidanLayout.includes('label: "Pelaporan"'));
    assert.ok(bidanLayout.includes('label: "Kader"'));
    assert.ok(bidanLayout.includes('label: "Konten Beranda"'));
    assert.ok(!bidanLayout.includes('label: "User"'), "Menu induk User wajib diganti menjadi Kader");
    assert.ok(!bidanLayout.includes('label: "Layanan"'), "Menu induk Layanan wajib diganti menjadi Konten Beranda");
    assert.ok(
      bidanLayout.indexOf('label: "Dashboard"') < bidanLayout.indexOf('label: "Master Data"') &&
        bidanLayout.indexOf('label: "Master Data"') < bidanLayout.indexOf('label: "Master Warga"') &&
        bidanLayout.indexOf('label: "Master Warga"') < bidanLayout.indexOf('label: "Pelaporan"') &&
        bidanLayout.indexOf('label: "Pelaporan"') < bidanLayout.indexOf('label: "Kader"') &&
        bidanLayout.indexOf('label: "Kader"') < bidanLayout.indexOf('label: "Konten Beranda"'),
      "Urutan 6 menu utama Bidan wajib Dashboard -> Master Data -> Master Warga -> Pelaporan -> Kader -> Konten Beranda"
    );

    // Label ringkas mobile (shortLabel) untuk 6 menu utama
    for (const shortLabel of ["Beranda", "Data", "Warga", "Laporan", "Kader", "Konten"]) {
      assert.ok(
        bidanLayout.includes(`shortLabel: "${shortLabel}"`),
        `Layout Bidan wajib mendefinisikan shortLabel "${shortLabel}" untuk Bottom Navigation mobile`
      );
    }

    // Tidak ada matchPath yang bertabrakan antar grup dengan prefix sama
    assert.ok(
      !bidanLayout.includes("alwaysNavigateToDefault: true"),
      "Layout Bidan tidak boleh lagi memakai alwaysNavigateToDefault: true"
    );
    assert.ok(
      !bidanLayout.includes('matchPath: "/bidan/master-warga"'),
      "Master Data/Master Warga/Pelaporan tidak boleh memakai matchPath /bidan/master-warga"
    );
    assert.ok(
      !bidanLayout.includes('matchPath: "/bidan/user"'),
      "Kader tidak boleh memakai matchPath /bidan/user agar tidak ikut aktif di halaman Profile/Account/Log Aktivitas"
    );

    // Master Data: 4 submenu, urutan Import Warga -> Tambah Warga -> Wilayah RT/RW -> Data Warga
    assert.ok(bidanLayout.includes('href: "/bidan/master-warga/import-warga"'));
    assert.ok(bidanLayout.includes('href: "/bidan/master-warga/tambah-warga"'));
    assert.ok(bidanLayout.includes('href: "/bidan/master-warga/wilayah"'));
    assert.ok(bidanLayout.includes('href: "/bidan/master-warga/data-warga"'));
    assert.ok(
      bidanLayout.indexOf('label: "Import Warga"') <
        bidanLayout.indexOf('label: "Tambah Warga"') &&
        bidanLayout.indexOf('label: "Tambah Warga"') <
          bidanLayout.indexOf('label: "Wilayah RT/RW"') &&
        bidanLayout.indexOf('label: "Wilayah RT/RW"') <
          bidanLayout.indexOf('label: "Data Warga"'),
      "Urutan submenu Master Data wajib Import Warga -> Tambah Warga -> Wilayah RT/RW -> Data Warga"
    );

    // Master Warga: 3 submenu, urutan Laporan Sasaran -> Status Ibu -> Aturan Status Usia
    assert.ok(bidanLayout.includes('href: "/bidan/master-warga/sasaran"'));
    assert.ok(bidanLayout.includes('href: "/bidan/master-warga/status-medis"'));
    assert.ok(bidanLayout.includes('href: "/bidan/master-warga/status-usia"'));
    assert.ok(!bidanLayout.includes('href: "/bidan/master-warga/download-sasaran"'), "Submenu terpisah Download Sasaran wajib sudah digabung ke Laporan Sasaran");
    assert.ok(!bidanLayout.includes('label: "Download Sasaran"'), "Label Download Sasaran tidak boleh lagi menjadi submenu terpisah");
    assert.ok(!bidanLayout.includes('label: "Rekap Sasaran"'), "Label lama Rekap Sasaran wajib sudah diganti menjadi Laporan Sasaran");
    assert.ok(
      bidanLayout.indexOf('label: "Laporan Sasaran"') <
        bidanLayout.indexOf('label: "Status Ibu"') &&
        bidanLayout.indexOf('label: "Status Ibu"') <
          bidanLayout.indexOf('label: "Aturan Status Usia"'),
      "Urutan submenu Master Warga wajib Laporan Sasaran -> Status Ibu -> Aturan Status Usia"
    );

    // Pelaporan: 3 submenu, urutan Warga Belum Skrining -> Hasil Skrining -> Laporan
    assert.ok(bidanLayout.includes('href: "/bidan/master-warga/warga-belum-skrining"'));
    assert.ok(bidanLayout.includes('href: "/bidan/master-warga/hasil-skrining"'));
    assert.ok(bidanLayout.includes('href: "/bidan/master-warga/laporan"'));
    assert.ok(
      bidanLayout.indexOf('label: "Warga Belum Skrining"') <
        bidanLayout.indexOf('label: "Hasil Skrining"') &&
        bidanLayout.indexOf('label: "Hasil Skrining"') <
          bidanLayout.indexOf('label: "Laporan"'),
      "Urutan submenu Pelaporan wajib Warga Belum Skrining -> Hasil Skrining -> Laporan"
    );

    // Kader: 4 submenu, menu akun/sistem tetap di Avatar Bidan
    assert.ok(
      bidanLayout.indexOf('label: "Data Kader"') <
        bidanLayout.indexOf('label: "Struktur Organisasi"') &&
        bidanLayout.indexOf('label: "Struktur Organisasi"') <
          bidanLayout.indexOf('label: "Rolling Tugas"') &&
        bidanLayout.indexOf('label: "Rolling Tugas"') <
          bidanLayout.indexOf('label: "Riwayat Petugas"'),
      "Urutan submenu Kader wajib Data Kader -> Struktur Organisasi -> Rolling Tugas -> Riwayat Petugas"
    );
    assert.ok(!bidanLayout.includes('href: "/bidan/user/account"'), "Account wajib dipindahkan dari sidebar ke menu Avatar");
    assert.ok(!bidanLayout.includes('href: "/bidan/user/profile"'), "Profile wajib dipindahkan dari sidebar ke menu Avatar");
    assert.ok(!bidanLayout.includes('href: "/bidan/user/log-aktivitas"'), "Log Aktivitas wajib dipindahkan dari sidebar ke menu Avatar");

    // Konten Beranda: 3 submenu
    assert.ok(
      bidanLayout.indexOf('label: "Layanan Kesehatan"') <
        bidanLayout.indexOf('label: "Jadwal Posyandu"') &&
        bidanLayout.indexOf('label: "Jadwal Posyandu"') <
          bidanLayout.indexOf('label: "Dokumentasi"'),
      "Urutan submenu Konten Beranda wajib Layanan Kesehatan -> Jadwal Posyandu -> Dokumentasi"
    );
    assert.ok(
      bidanLayout.includes('description: "Kelola kartu layanan yang tampil di halaman beranda publik"'),
      "Deskripsi Layanan Kesehatan wajib menjelaskan konten beranda publik"
    );

    // Verifikasi tidak ada duplikasi href di dalam array children
    const childrenMatch = bidanLayout.match(/children:\s*\[[\s\S]*?\]/g) ?? [];
    const childHrefs: string[] = [];
    for (const block of childrenMatch) {
      const matches = block.matchAll(/href:\s*"([^"]+)"/g);
      for (const m of matches) {
        if (m[1]) childHrefs.push(m[1]);
      }
    }
    assert.equal(childHrefs.length, 17, "Total submenu Bidan wajib tepat 17 item unik");
    assert.equal(new Set(childHrefs).size, childHrefs.length, "Tidak boleh ada duplikasi submenu antar-grup");

    assert.ok(
      !bidanLayout.includes('description: "Kelola seluruh data warga, impor, dan laporan"'),
      "Deskripsi lama submenu Data Warga yang menyebut laporan tidak boleh ada lagi"
    );
    assert.ok(bidanLayout.includes("isDefault: true"));
    assert.ok(bidanLayout.includes("<BidanNotificationsProvider>"), "Layout Bidan wajib membungkus dengan BidanNotificationsProvider");
    assert.ok(bidanLayout.includes("<BidanAccountMenu"), "Layout Bidan wajib memasang BidanAccountMenu");
    assert.ok(bidanLayout.includes("sidebarFooter="), "Avatar desktop wajib dipasang di slot sidebarFooter");
    assert.ok(bidanLayout.includes("headerAccountSlot="), "Avatar mobile/tablet wajib dipasang di slot headerAccountSlot");
    assert.ok(
      bidanLayout.indexOf("</SidebarLayout>") < bidanLayout.indexOf("<PushNotificationBanner"),
      "PushNotificationBanner wajib tetap berada di luar SidebarLayout"
    );

    const pendaftaranLayout = readRepoFile("src/app/meja-pendaftaran/layout.tsx");
    assert.ok(pendaftaranLayout.includes("/meja-pendaftaran/riwayat-pendaftaran/data-pendaftaran"));
    assert.ok(pendaftaranLayout.includes("/meja-pendaftaran/riwayat-pendaftaran/antrean-dilewati"));
    assert.ok(pendaftaranLayout.includes('label: "Data Pendaftaran"'));
    assert.ok(pendaftaranLayout.includes('label: "Antrean Dilewati"'));
    assert.ok(!pendaftaranLayout.includes("/meja-pendaftaran/riwayat-pendaftaran/antrean-hari-ini"));
    assert.ok(!pendaftaranLayout.includes("/meja-pendaftaran/riwayat-pendaftaran/arsip-pendaftaran"));
    assert.ok(!pendaftaranLayout.includes("Arsip"), "Label submenu Meja Pendaftaran tidak boleh lagi memakai kata Arsip");
    assert.ok(pendaftaranLayout.includes('label: "Operasional"'));
    assert.ok(pendaftaranLayout.includes("/meja-pendaftaran/operasional/printer"));
    assert.ok(pendaftaranLayout.includes("/meja-pendaftaran/operasional/layar-publik"));
    assert.ok(pendaftaranLayout.includes("/meja-pendaftaran/operasional/audio"));
    assert.ok(
      pendaftaranLayout.indexOf('label: "Riwayat Pendaftaran"') <
        pendaftaranLayout.indexOf('label: "Operasional"'),
      "Menu Operasional wajib diletakkan tepat di bawah Riwayat Pendaftaran"
    );
    assert.ok(pendaftaranLayout.includes("<PendaftaranSyncProvider>"));

    const k2Layout = readRepoFile("src/app/meja-kluster-2/layout.tsx");
    assert.ok(k2Layout.includes("/meja-kluster-2/riwayat-skrining/data-riwayat"));
    assert.ok(k2Layout.includes("/meja-kluster-2/riwayat-skrining/kewajiban-tahunan"));
    assert.ok(k2Layout.includes('label: "Data Riwayat K2"'));
    assert.ok(k2Layout.includes('label: "Kewajiban Tahunan"'));
    assert.ok(!k2Layout.includes("Arsip"), "Label submenu K2 tidak boleh lagi memakai kata Arsip");
    assert.ok(k2Layout.includes("disabled: !activeQueueId && !isFormScreeningPage"));

    const k3Layout = readRepoFile("src/app/meja-kluster-3/layout.tsx");
    assert.ok(k3Layout.includes("/meja-kluster-3/riwayat-skrining/data-riwayat"));
    assert.ok(k3Layout.includes("/meja-kluster-3/riwayat-skrining/kewajiban-tahunan"));
    assert.ok(k3Layout.includes('label: "Data Riwayat K3"'));
    assert.ok(k3Layout.includes('label: "Kewajiban Tahunan"'));
    assert.ok(!k3Layout.includes("Arsip"), "Label submenu K3 tidak boleh lagi memakai kata Arsip");
    assert.ok(k3Layout.includes("disabled: !activeQueueId && !isFormScreeningPage"));
  });

  await t.test("6. SidebarLayout mendukung accordion, floating flyout collapsed, dan Bottom Sheet mobile", () => {
    const sidebar = readRepoFile("src/components/sidebar-layout.tsx");
    assert.ok(sidebar.includes("children?: readonly SidebarNavigationSubItem[]"));
    assert.ok(sidebar.includes("indicator?: SidebarNavigationIndicator"));
    assert.ok(sidebar.includes("alwaysNavigateToDefault"));
    assert.ok(sidebar.includes("role=\"menu\""), "Floating flyout saat collapsed wajib tersedia");
    assert.ok(sidebar.includes("role=\"dialog\""), "Bottom Sheet mobile wajib menggunakan role dialog");
    assert.ok(sidebar.includes("Pilih submenu"), "Bottom Sheet wajib memuat subteks 'Pilih submenu'");
    assert.ok(sidebar.includes("e.key === 'Escape'"), "Bottom Sheet wajib mendukung tombol Escape");
    assert.ok(
      sidebar.includes("document.body.style.overflow = 'hidden'"),
      "Bottom Sheet wajib mengunci scroll latar saat terbuka"
    );
    assert.ok(sidebar.includes("Utama"), "Submenu default pada Bottom Sheet wajib ditandai 'Utama'");
    assert.ok(sidebar.includes("sidebar_collapsed"), "Persistensi collapse sidebar wajib dipertahankan");
    assert.ok(sidebar.includes("useKeyboardDetector"), "Deteksi keyboard virtual wajib dipertahankan");
    assert.ok(sidebar.includes("sidebarFooter?:"), "SidebarLayout wajib menyediakan slot opsional sidebarFooter");
    assert.ok(sidebar.includes("headerAccountSlot?:"), "SidebarLayout wajib menyediakan slot opsional headerAccountSlot");
    assert.ok(sidebar.includes("lg:flex") && sidebar.includes("lg:hidden"), "Breakpoint sidebar/bottom nav wajib menggunakan lg (1024px)");
    assert.ok(sidebar.includes("grid-cols-[1fr]") && sidebar.includes("grid-cols-[0fr]"), "Bottom Navigation wajib memakai pola Expanding Pill");
    assert.ok(sidebar.includes("shortLabel?: string"), "SidebarNavigationItem wajib mendukung shortLabel opsional");
    assert.ok(sidebar.includes("md:max-w-xl"), "Wadah Bottom Navigation tablet wajib melebar ke md:max-w-xl");
  });

  await t.test("7. Kompatibilitas mundur container tab (default vs hideTabBar)", async () => {
    const { BidanUserContainer } = await import(
      "../src/components/bidan/user/bidan-user-container"
    );

    const layananDefault = renderToStaticMarkup(React.createElement(BidanLayananContainer));
    assert.ok(layananDefault.includes('role="tablist"'), "Default BidanLayananContainer wajib menampilkan tab bar");

    const layananSub = renderToStaticMarkup(
      React.createElement(BidanLayananContainer, {
        activeTab: "jadwal-posyandu",
        hideTabBar: true,
      })
    );
    assert.ok(!layananSub.includes('role="tablist"'), "Mode hideTabBar wajib menyembunyikan bar tab horizontal");

    const userDefault = renderToStaticMarkup(
      React.createElement(BidanUserContainer, { initialKaderList: [] })
    );
    assert.ok(userDefault.includes('role="tablist"'), "Default BidanUserContainer wajib menampilkan tab bar");

    const userSub = renderToStaticMarkup(
      React.createElement(BidanUserContainer, {
        initialKaderList: [],
        activeTab: "account",
        hideTabBar: true,
      })
    );
    assert.ok(!userSub.includes('role="tablist"'), "Mode hideTabBar User wajib menyembunyikan bar tab horizontal");

    const riwayatSrc = readRepoFile("src/components/pendaftaran/riwayat-pendaftaran-container.tsx");
    assert.ok(
      riwayatSrc.includes("Ringkasan periode data pendaftaran"),
      "RiwayatPendaftaranContainer wajib menampilkan ringkasan periode data pendaftaran saat bar tab disembunyikan"
    );
  });

  await t.test("8. Pemisahan halaman Data Warga, Import/Tambah Warga, dan penggabungan Laporan Sasaran", () => {
    const dataWargaPage = readRepoFile("src/app/bidan/master-warga/data-warga/page.tsx");
    assert.ok(
      !dataWargaPage.includes("getJumlahSasaranIndividu"),
      "Halaman Data Warga tidak boleh lagi memanggil getJumlahSasaranIndividu"
    );

    const masterContainer = readRepoFile("src/components/bidan/master-warga/master-warga-container.tsx");
    assert.ok(!masterContainer.includes("SasaranSlider"), "Data Warga tidak boleh merender SasaranSlider");
    assert.ok(!masterContainer.includes("DownloadSasaranModal"), "Data Warga tidak boleh merender DownloadSasaranModal");
    assert.ok(!masterContainer.includes("TambahWargaModal"), "Data Warga tidak boleh lagi merender modal TambahWargaModal");
    assert.ok(!masterContainer.includes("ImportWargaModal"), "Data Warga tidak boleh lagi merender modal ImportWargaModal");
    assert.ok(!masterContainer.includes("/api/bidan/master-warga/sasaran"), "Data Warga tidak boleh melakukan polling sasaran");
    assert.ok(masterContainer.includes("export function deduplicateWarga"), "deduplicateWarga wajib tetap diekspor");
    assert.ok(masterContainer.includes("MenuHeaderCard"), "Data Warga wajib memakai MenuHeaderCard");

    const areaPengelolaan = readRepoFile("src/components/bidan/master-warga/area-pengelolaan.tsx");
    assert.ok(!areaPengelolaan.includes('id="download-sasaran-btn"'), "Tombol Download Sasaran wajib keluar dari AreaPengelolaan");
    assert.ok(!areaPengelolaan.includes('id="dropdown-sasaran"'), "Dropdown Sasaran wajib keluar dari AreaPengelolaan");
    assert.ok(!areaPengelolaan.includes('id="tambah-warga-btn"'), "Tombol Tambah Warga wajib keluar dari AreaPengelolaan");
    assert.ok(!areaPengelolaan.includes('id="import-warga-btn"'), "Tombol Import Warga wajib keluar dari AreaPengelolaan");
    assert.ok(areaPengelolaan.includes("lg:grid-cols-5"), "Grid filter Data Warga wajib 5 kolom di desktop");
    assert.ok(areaPengelolaan.includes("export const SASARAN_OPTIONS"), "SASARAN_OPTIONS wajib tetap diekspor");

    const sasaranContainer = readRepoFile("src/components/bidan/master-warga/sasaran-container.tsx");
    assert.ok(sasaranContainer.includes("MenuHeaderCard"), "SasaranContainer wajib memakai MenuHeaderCard");
    assert.ok(sasaranContainer.includes('title="Laporan Sasaran"'), "SasaranContainer wajib menampilkan judul Laporan Sasaran");
    assert.ok(sasaranContainer.includes("SasaranSlider"), "SasaranContainer wajib memakai SasaranSlider");
    assert.ok(sasaranContainer.includes("DownloadSasaranContainer"), "SasaranContainer wajib mengomposisikan DownloadSasaranContainer");
    assert.ok(sasaranContainer.includes("embedded"), "SasaranContainer wajib merender DownloadSasaranContainer dalam mode embedded");
    assert.ok(!sasaranContainer.includes("WargaCardsSection"), "Laporan Sasaran tidak boleh menampilkan daftar kartu warga");
    assert.ok(!sasaranContainer.includes("DownloadSasaranModal"), "Laporan Sasaran tidak boleh membuka modal DownloadSasaranModal");
    assert.ok(!sasaranContainer.includes("btn-rekap-lihat-unduh-sasaran"), "Tombol jembatan lama btn-rekap-lihat-unduh-sasaran wajib dihapus");
    assert.ok(!sasaranContainer.includes("/bidan/master-warga/download-sasaran"), "Laporan Sasaran tidak boleh lagi memiliki tautan jembatan ke rute lama download-sasaran");
    assert.ok(!sasaranContainer.includes("sasaran-dropdown-domisili"), "SasaranContainer tidak boleh menduplikasi dropdown domisili");
    assert.ok(sasaranContainer.includes('buttonId: "btn-manual-sync-sasaran"'), "SasaranContainer wajib memiliki ID sync khusus di navbar");
    assert.ok(sasaranContainer.includes('params.set("domisili", domisili)'), "Polling sasaran wajib mengirim parameter domisili");
    assert.ok(sasaranContainer.includes("window.history.replaceState"), "SasaranContainer wajib menyinkronkan filter ke query string URL via replaceState");
    assert.ok(
      sasaranContainer.includes("isWilayahLoading") &&
        sasaranContainer.includes("menggunakan_default_fallback"),
      "SasaranContainer wajib menunggu konfigurasi wilayah aktual sebelum mereset RW/RT dari URL"
    );
    assert.ok(!sasaranContainer.includes("TambahWargaModal"), "SasaranContainer tidak boleh memuat TambahWargaModal");
    assert.ok(!sasaranContainer.includes("ImportWargaModal"), "SasaranContainer tidak boleh memuat ImportWargaModal");
    assert.ok(!sasaranContainer.includes("ModalEksporLaporan"), "SasaranContainer tidak boleh memuat ModalEksporLaporan");

    const downloadContainer = readRepoFile("src/components/bidan/master-warga/download-sasaran-container.tsx");
    assert.ok(downloadContainer.includes("MenuHeaderCard"), "DownloadSasaranContainer wajib tetap memakai MenuHeaderCard pada mode standalone");
    assert.ok(downloadContainer.includes("embedded?: boolean"), "DownloadSasaranContainer wajib mendukung prop opsional embedded");
    assert.ok(!downloadContainer.includes("WargaCardsSection"), "DownloadSasaranContainer tidak boleh menampilkan kartu warga");
    assert.ok(downloadContainer.includes('buttonId: "btn-manual-sync-download-sasaran"'), "DownloadSasaranContainer wajib mempertahankan ID sync header unik untuk mode standalone");
    assert.ok(downloadContainer.includes("/api/bidan/master-warga/warga"), "DownloadSasaranContainer wajib mengambil pratinjau terpaginasi");
    assert.ok(downloadContainer.includes("/api/bidan/master-warga/download-sasaran"), "DownloadSasaranContainer wajib mengunduh dari endpoint download-sasaran");
    assert.ok(downloadContainer.includes("getSasaranOptions"), "DownloadSasaranContainer wajib menyinkronkan label rentang usia dinamis");
    assert.ok(downloadContainer.includes("getAmbangUsia") && downloadContainer.includes("statusMedisMaxTahun"), "DownloadSasaranContainer wajib memakai getAmbangUsia(...).statusMedisMaxTahun untuk badge status_medis");
    assert.ok(downloadContainer.includes("Data diperbarui — Muat ulang tabel"), "DownloadSasaranContainer wajib menampilkan indikator halus saat polling mendeteksi perbedaan total");
    assert.ok(downloadContainer.includes('"A4"') && downloadContainer.includes('"A5"'), "DownloadSasaranContainer wajib mendukung pilihan kertas A4 dan A5");

    const importModal = readRepoFile("src/components/bidan/master-warga/import-warga-modal.tsx");
    assert.ok(importModal.includes('variant?: "modal" | "page"'), "ImportWargaModal wajib mendukung variant page/modal");
    assert.ok(importModal.includes('variant = "modal"'), "Default variant ImportWargaModal wajib tetap modal");

    const tambahModal = readRepoFile("src/components/bidan/master-warga/tambah-warga-modal.tsx");
    assert.ok(tambahModal.includes('variant?: "modal" | "page"'), "TambahWargaModal wajib mendukung variant page/modal");
    assert.ok(tambahModal.includes('variant = "modal"'), "Default variant TambahWargaModal wajib tetap modal");

    const menuHeaderCard = readRepoFile("src/components/ui/menu-header-card.tsx");
    assert.ok(!/^\s*['"]use client['"]/m.test(menuHeaderCard), "MenuHeaderCard tidak boleh memakai directive 'use client'");

    const wargaCards = readRepoFile("src/components/bidan/master-warga/warga-cards-section.tsx");
    assert.ok(wargaCards.includes("readOnly = false"), "WargaCardsSection wajib mempertahankan default non-readOnly (4 aksi penuh)");

    const sasaranRoute = readRepoFile("src/app/api/bidan/master-warga/sasaran/route.ts");
    assert.ok(sasaranRoute.includes('searchParams.get("domisili")'), "API sasaran wajib membaca parameter query domisili");

    const downloadModal = readRepoFile("src/components/bidan/master-warga/download-sasaran-modal.tsx");
    assert.ok(downloadModal.includes("16 kolom"), "Deskripsi Excel di DownloadSasaranModal wajib tertulis 16 kolom");
    assert.ok(downloadModal.includes("nama_pasangan, alamat"), "Daftar kolom Excel di DownloadSasaranModal wajib menyertakan alamat");
  });

  await t.test("9. Pemisahan fitur Laporan dari Data Warga ke submenu baru Laporan", () => {
    const masterContainer = readRepoFile("src/components/bidan/master-warga/master-warga-container.tsx");
    assert.ok(!masterContainer.includes("isLaporanModalOpen"), "Data Warga tidak boleh lagi menyimpan state isLaporanModalOpen");
    assert.ok(!masterContainer.includes("onLaporanClick"), "Data Warga tidak boleh lagi mengirim prop onLaporanClick");
    assert.ok(!masterContainer.includes("ModalEksporLaporan"), "Data Warga tidak boleh lagi merender ModalEksporLaporan");

    const areaPengelolaan = readRepoFile("src/components/bidan/master-warga/area-pengelolaan.tsx");
    assert.ok(!areaPengelolaan.includes('id="laporan-btn"'), "Tombol Laporan wajib dihilangkan dari AreaPengelolaan");
    assert.ok(!areaPengelolaan.includes('id="kelola-wilayah-btn"'), "Tombol Kelola RT/RW wajib dihilangkan dari AreaPengelolaan karena dipindah ke submenu Wilayah RT/RW");
    assert.ok(!areaPengelolaan.includes('id="tambah-warga-btn"'), "Tombol Tambah Warga wajib dihilangkan dari AreaPengelolaan karena dipindah ke submenu Tambah Warga");
    assert.ok(!areaPengelolaan.includes('id="import-warga-btn"'), "Tombol Import Warga wajib dihilangkan dari AreaPengelolaan karena dipindah ke submenu Import Warga");
    assert.ok(areaPengelolaan.includes("@deprecated Tombol Laporan"), "Prop onLaporanClick wajib ditandai @deprecated");
    assert.ok(areaPengelolaan.includes("@deprecated Tombol Tambah Warga"), "Prop onTambahWargaClick wajib ditandai @deprecated");
    assert.ok(areaPengelolaan.includes("@deprecated Tombol Import Warga"), "Prop onImportWargaClick wajib ditandai @deprecated");
    assert.ok(areaPengelolaan.includes("lg:grid-cols-5"), "Grid filter Data Warga wajib tetap 5 kolom di desktop");

    // ModalEksporLaporan tetap dipertahankan untuk kompatibilitas konstanta & test lama
    assert.ok(
      fs.existsSync(path.resolve(process.cwd(), "src/components/bidan/master-warga/modal-ekspor-laporan.tsx")),
      "File modal-ekspor-laporan.tsx wajib tetap dipertahankan"
    );

    const laporanContainer = readRepoFile("src/components/bidan/master-warga/laporan-container.tsx");
    assert.ok(laporanContainer.includes("SASARAN_LAPORAN_OPTIONS"), "LaporanContainer wajib memakai ulang SASARAN_LAPORAN_OPTIONS");
    assert.ok(laporanContainer.includes("RW_LAPORAN_OPTIONS"), "LaporanContainer wajib memakai ulang RW_LAPORAN_OPTIONS");
    assert.ok(laporanContainer.includes("BULAN_LAPORAN_OPTIONS"), "LaporanContainer wajib memakai ulang BULAN_LAPORAN_OPTIONS");
    assert.ok(laporanContainer.includes("ModalSnapshotBelumTersedia"), "LaporanContainer wajib memakai ulang ModalSnapshotBelumTersedia");
    assert.ok(laporanContainer.includes("/api/v1/laporan/years"), "LaporanContainer wajib mengambil tahun dinamis");
    assert.ok(laporanContainer.includes("/api/v1/laporan/snapshot"), "LaporanContainer wajib memeriksa & membentuk snapshot");
    assert.ok(laporanContainer.includes("/api/v1/laporan/export"), "LaporanContainer wajib mengunduh Excel lewat endpoint resmi");
    assert.ok(laporanContainer.includes("/api/v1/laporan/tahunan"), "LaporanContainer wajib memakai endpoint tahunan");
    assert.ok(!laporanContainer.includes("dropdown-domisili"), "Halaman Laporan tidak boleh menambahkan filter Domisili");
    assert.ok(!laporanContainer.includes("status-keaktifan"), "Halaman Laporan tidak boleh menambahkan filter Status Keaktifan");
  });

  await t.test("10. Guardrail anti-impor konstanta client di Server Component Bidan & error boundary", () => {
    const isUseClientFile = (filePath: string): boolean => {
      const content = fs.readFileSync(filePath, "utf-8");
      return /^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*["']use client["']\s*;?/.test(content);
    };

    const resolveLocalImport = (specifier: string, fromFile: string): string | null => {
      let base: string;
      if (specifier.startsWith("@/")) {
        base = path.resolve(process.cwd(), "src", specifier.slice(2));
      } else if (specifier.startsWith(".")) {
        base = path.resolve(path.dirname(fromFile), specifier);
      } else {
        return null;
      }

      for (const candidate of [
        base,
        `${base}.ts`,
        `${base}.tsx`,
        path.join(base, "index.ts"),
        path.join(base, "index.tsx"),
      ]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return candidate;
        }
      }
      return null;
    };

    const collectPageFiles = (dir: string): string[] => {
      const results: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...collectPageFiles(fullPath));
        } else if (entry.name === "page.tsx") {
          results.push(fullPath);
        }
      }
      return results;
    };

    const bidanPages = collectPageFiles(path.resolve(process.cwd(), "src/app/bidan"));
    assert.ok(bidanPages.length > 0, "Harus menemukan file page.tsx di src/app/bidan");

    const violations: string[] = [];
    const importRegex = /import\s+(?!type\s)([\s\S]*?)\s+from\s+["']([^"']+)["']/g;

    for (const pageFile of bidanPages) {
      if (isUseClientFile(pageFile)) continue;
      const source = fs.readFileSync(pageFile, "utf-8");
      const relPage = path.relative(process.cwd(), pageFile);
      let match: RegExpExecArray | null;
      while ((match = importRegex.exec(source)) !== null) {
        const clause = match[1]?.trim() ?? "";
        const specifier = match[2] ?? "";
        const resolved = resolveLocalImport(specifier, pageFile);
        if (!resolved || !isUseClientFile(resolved)) continue;

        if (clause.includes("* as ")) {
          violations.push(`${relPage}: namespace import dari client module (${specifier})`);
          continue;
        }

        const namedMatch = clause.match(/\{([\s\S]*?)\}/);
        const namedBlock = namedMatch?.[1];
        if (!namedBlock) continue;
        const specifiers = namedBlock
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);

        for (const item of specifiers) {
          if (/^type\s+/.test(item)) continue;
          const importedName = item.split(/\s+as\s+/)[0]?.trim() ?? "";
          if (!importedName) continue;

          const isAllCapsConstant = /^[A-Z][A-Z0-9_]*$/.test(importedName) && !/[a-z]/.test(importedName);
          const isLowercaseValue = /^[a-z_]/.test(importedName);
          if (isAllCapsConstant || isLowercaseValue) {
            violations.push(
              `${relPage}: mengimpor nilai non-komponen "${importedName}" dari client module ${specifier}`
            );
          }
        }
      }
    }

    assert.deepEqual(
      violations,
      [],
      `Server Component Bidan dilarang mengimpor konstanta/nilai non-komponen dari file "use client":\n${violations.join("\n")}`
    );

    // Pastikan halaman gabungan Laporan Sasaran (sasaran/page.tsx) memakai limit lokal & meneruskan prop pageSize
    const sasaranPage = readRepoFile("src/app/bidan/master-warga/sasaran/page.tsx");
    assert.ok(
      !/import\s+\{[^}]*DOWNLOAD_SASARAN_PAGE_SIZE[^}]*\}\s+from\s+["']@\/components\/bidan\/master-warga\/download-sasaran-container["']/.test(
        sasaranPage
      ),
      "sasaran/page.tsx tidak boleh mengimpor DOWNLOAD_SASARAN_PAGE_SIZE dari download-sasaran-container.tsx"
    );
    assert.ok(
      /const\s+DOWNLOAD_SASARAN_PAGE_SIZE\s*=\s*\d+\s*;/.test(sasaranPage),
      "sasaran/page.tsx wajib mendefinisikan konstanta lokal numerik DOWNLOAD_SASARAN_PAGE_SIZE"
    );
    assert.ok(
      /limit:\s*DOWNLOAD_SASARAN_PAGE_SIZE/.test(sasaranPage),
      "listWargaPaginated di sasaran/page.tsx wajib memakai konstanta limit lokal"
    );
    assert.ok(
      sasaranPage.includes("pageSize={DOWNLOAD_SASARAN_PAGE_SIZE}"),
      "sasaran/page.tsx wajib meneruskan prop pageSize ke SasaranContainer"
    );

    // Pastikan rute lama download-sasaran/page.tsx mengarahkan ke /bidan/master-warga/sasaran sambil meneruskan query filter
    const downloadSasaranPage = readRepoFile("src/app/bidan/master-warga/download-sasaran/page.tsx");
    assert.ok(
      downloadSasaranPage.includes('redirect("/bidan/master-warga/sasaran")'),
      "download-sasaran/page.tsx wajib mengarahkan ke /bidan/master-warga/sasaran saat tanpa query string"
    );
    assert.ok(
      downloadSasaranPage.includes("redirect(`/bidan/master-warga/sasaran?${queryString}`)"),
      "download-sasaran/page.tsx wajib meneruskan query filter valid ke /bidan/master-warga/sasaran"
    );
    for (const key of ["sp.sasaran", "sp.status", "sp.domisili", "sp.rw", "sp.rt"]) {
      assert.ok(
        downloadSasaranPage.includes(key),
        `download-sasaran/page.tsx wajib meneruskan parameter ${key}`
      );
    }

    // Guardrail edge case pada DownloadSasaranContainer
    const downloadContainer = readRepoFile("src/components/bidan/master-warga/download-sasaran-container.tsx");
    assert.ok(
      downloadContainer.includes("pageSize?: number;"),
      "DownloadSasaranContainer wajib menerima prop opsional pageSize"
    );
    assert.ok(
      downloadContainer.includes("page > totalPages") && downloadContainer.includes("setPage(totalPages)"),
      "DownloadSasaranContainer wajib menjepit nomor halaman otomatis saat totalPages berkurang"
    );
    assert.ok(
      downloadContainer.includes("window.history.replaceState"),
      "DownloadSasaranContainer wajib menyinkronkan filter ke query string URL via replaceState"
    );
    assert.ok(
      downloadContainer.includes("isWilayahLoading") &&
        downloadContainer.includes("menggunakan_default_fallback"),
      "Validasi awal RW/RT wajib menunggu konfigurasi wilayah aktual dari server"
    );

    // Guardrail keberadaan & aksi dasar src/app/bidan/error.tsx
    const errorBoundaryPath = path.resolve(process.cwd(), "src/app/bidan/error.tsx");
    assert.ok(fs.existsSync(errorBoundaryPath), "File src/app/bidan/error.tsx wajib ada");
    const errorBoundary = readRepoFile("src/app/bidan/error.tsx");
    assert.ok(
      isUseClientFile(errorBoundaryPath),
      'src/app/bidan/error.tsx wajib menggunakan directive "use client"'
    );
    assert.ok(errorBoundary.includes("Coba Lagi"), 'src/app/bidan/error.tsx wajib menyediakan tombol "Coba Lagi"');
    assert.ok(errorBoundary.includes("reset()"), "Tombol Coba Lagi wajib memanggil fungsi reset()");
    assert.ok(
      errorBoundary.includes('href="/bidan/dashboard"'),
      "src/app/bidan/error.tsx wajib menyediakan tautan kembali ke /bidan/dashboard"
    );
    assert.ok(errorBoundary.includes("error.digest"), "src/app/bidan/error.tsx wajib menampilkan error.digest bila tersedia");
    assert.ok(
      !errorBoundary.includes("error.stack") && !errorBoundary.includes("error.message"),
      "src/app/bidan/error.tsx tidak boleh menampilkan stack trace atau pesan teknis sensitif"
    );
  });
});
