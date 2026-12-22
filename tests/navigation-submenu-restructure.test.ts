/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
(globalThis as any).React = React;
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

    assert.ok(html.includes(">Warga Belum Skrining<"), "Judul halaman wajib 'Warga Belum Skrining'");
    assert.ok(
      html.includes("Daftar Warga Belum Melakukan Skrining"),
      "Subjudul lengkap wajib tetap dipertahankan di dalam konten"
    );
    assert.ok(html.includes("Siti Aminah"), "Wajib menampilkan data warga belum skrining");
    assert.ok(
      html.includes('id="btn-manual-sync-warga-belum-skrining"'),
      "Wajib menampilkan tombol sinkronisasi manual"
    );

    const src = readRepoFile(
      "src/components/bidan/master-warga/warga-belum-skrining-container.tsx"
    );
    assert.ok(src.includes("/api/bidan/dashboard"), "Wajib melakukan polling ke /api/bidan/dashboard");
    assert.ok(src.includes("lastVersionRef"), "Wajib menjaga rekonsiliasi berbasis version");
    assert.ok(src.includes("incomingVersion > lastVersionRef.current"));
  });

  await t.test("3. Seluruh rute induk melakukan redirect ke submenu default masing-masing", () => {
    const redirects: Array<[string, string]> = [
      ["src/app/bidan/master-warga/page.tsx", "/bidan/master-warga/warga-belum-skrining"],
      ["src/app/bidan/layanan/page.tsx", "/bidan/layanan/layanan-kesehatan"],
      ["src/app/bidan/user/page.tsx", "/bidan/user/data-kader"],
      [
        "src/app/meja-pendaftaran/riwayat-pendaftaran/page.tsx",
        "/meja-pendaftaran/riwayat-pendaftaran/antrean-hari-ini",
      ],
      [
        "src/app/meja-kluster-2/riwayat-skrining/page.tsx",
        "/meja-kluster-2/riwayat-skrining/riwayat-hari-ini",
      ],
      [
        "src/app/meja-kluster-3/riwayat-skrining/page.tsx",
        "/meja-kluster-3/riwayat-skrining/riwayat-hari-ini",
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

  await t.test("4. Seluruh 19 halaman submenu tersedia dan mengaktifkan mode tanpa bar tab", () => {
    const pages: Array<[string, string[]]> = [
      ["src/app/bidan/master-warga/warga-belum-skrining/page.tsx", ["WargaBelumSkriningContainer"]],
      ["src/app/bidan/master-warga/data-warga/page.tsx", ["MasterWargaContainer", 'title="Data Warga"']],
      ["src/app/bidan/master-warga/sasaran/page.tsx", ["SasaranContainer", 'title="Sasaran"', "getJumlahSasaranIndividu"]],
      ["src/app/bidan/layanan/layanan-kesehatan/page.tsx", ['title="Layanan Kesehatan"', 'activeTab="layanan-kesehatan"', "hideTabBar"]],
      ["src/app/bidan/layanan/jadwal-posyandu/page.tsx", ['title="Jadwal Posyandu"', 'activeTab="jadwal-posyandu"', "hideTabBar"]],
      ["src/app/bidan/layanan/dokumentasi/page.tsx", ['title="Dokumentasi"', 'activeTab="dokumentasi"', "hideTabBar"]],
      ["src/app/bidan/user/data-kader/page.tsx", ['title="Data Kader"', 'activeTab="data-kader"', "hideTabBar", "listKader"]],
      ["src/app/bidan/user/struktur-organisasi/page.tsx", ['title="Struktur Organisasi"', 'activeTab="struktur-organisasi"', "hideTabBar"]],
      ["src/app/bidan/user/rolling-tugas/page.tsx", ['title="Rolling Tugas"', 'activeTab="rolling-tugas"', "hideTabBar", "listKader"]],
      ["src/app/bidan/user/account/page.tsx", ['title="Account"', 'activeTab="account"', "hideTabBar"]],
      ["src/app/bidan/user/profile/page.tsx", ['title="Profile"', 'activeTab="profile"', "hideTabBar"]],
      ["src/app/bidan/user/log-aktivitas/page.tsx", ['title="Log Aktivitas"', 'activeTab="log-aktivitas"', "hideTabBar"]],
      ["src/app/meja-pendaftaran/riwayat-pendaftaran/antrean-hari-ini/page.tsx", ['title="Antrean Hari Ini"', 'activeTab="antrean-hari-ini"', "hideTabBar"]],
      ["src/app/meja-pendaftaran/riwayat-pendaftaran/antrean-dilewati/page.tsx", ['title="Antrean Dilewati"', 'activeTab="antrean-dilewati"', "hideTabBar"]],
      ["src/app/meja-pendaftaran/riwayat-pendaftaran/arsip-pendaftaran/page.tsx", ['title="Arsip Pendaftaran"', 'activeTab="arsip-pendaftaran"', "hideTabBar"]],
      ["src/app/meja-kluster-2/riwayat-skrining/riwayat-hari-ini/page.tsx", ['title="Riwayat Hari Ini"', 'activeTab="riwayat-hari-ini"', "hideTabBar"]],
      ["src/app/meja-kluster-2/riwayat-skrining/arsip-k2/page.tsx", ['title="Arsip K2"', 'activeTab="arsip-k2"', "hideTabBar"]],
      ["src/app/meja-kluster-3/riwayat-skrining/riwayat-hari-ini/page.tsx", ['title="Riwayat Hari Ini"', 'activeTab="riwayat-hari-ini"', "hideTabBar"]],
      ["src/app/meja-kluster-3/riwayat-skrining/arsip-k3/page.tsx", ['title="Arsip K3"', 'activeTab="arsip-k3"', "hideTabBar"]],
    ];

    for (const [file, tokens] of pages) {
      assert.ok(fs.existsSync(path.resolve(process.cwd(), file)), `File ${file} wajib ada`);
      const content = readRepoFile(file);
      for (const token of tokens) {
        assert.ok(content.includes(token), `${file} wajib memuat ${token}`);
      }
    }
  });

  await t.test("5. Konfigurasi 4 layout modul memuat submenu lengkap & urutan default Master Warga", () => {
    const bidanLayout = readRepoFile("src/app/bidan/layout.tsx");
    assert.ok(bidanLayout.includes('href: "/bidan/master-warga/warga-belum-skrining"'));
    assert.ok(bidanLayout.includes("alwaysNavigateToDefault: true"));
    assert.ok(
      bidanLayout.indexOf('label: "Warga Belum Skrining"') <
        bidanLayout.indexOf('label: "Data Warga"'),
      "Warga Belum Skrining wajib berada di urutan pertama di bawah Master Warga"
    );
    assert.ok(bidanLayout.includes('href: "/bidan/master-warga/sasaran"'));
    assert.ok(
      bidanLayout.indexOf('label: "Data Warga"') <
        bidanLayout.indexOf('label: "Sasaran"'),
      "Submenu Sasaran wajib berada tepat di bawah Data Warga"
    );
    assert.ok(
      !bidanLayout.includes('description: "Kelola seluruh data warga dan sasaran individu"'),
      "Deskripsi submenu Data Warga tidak boleh lagi menyebut sasaran individu"
    );
    assert.ok(bidanLayout.includes("isDefault: true"));
    assert.ok(
      bidanLayout.indexOf("</SidebarLayout>") < bidanLayout.indexOf("<PushNotificationBanner"),
      "PushNotificationBanner wajib tetap berada di luar SidebarLayout"
    );

    const pendaftaranLayout = readRepoFile("src/app/meja-pendaftaran/layout.tsx");
    assert.ok(pendaftaranLayout.includes("/meja-pendaftaran/riwayat-pendaftaran/antrean-hari-ini"));
    assert.ok(pendaftaranLayout.includes("/meja-pendaftaran/riwayat-pendaftaran/antrean-dilewati"));
    assert.ok(pendaftaranLayout.includes("/meja-pendaftaran/riwayat-pendaftaran/arsip-pendaftaran"));
    assert.ok(pendaftaranLayout.includes("<PendaftaranSyncProvider>"));

    const k2Layout = readRepoFile("src/app/meja-kluster-2/layout.tsx");
    assert.ok(k2Layout.includes("/meja-kluster-2/riwayat-skrining/riwayat-hari-ini"));
    assert.ok(k2Layout.includes("/meja-kluster-2/riwayat-skrining/arsip-k2"));
    assert.ok(k2Layout.includes("disabled: !activeQueueId && !isFormScreeningPage"));

    const k3Layout = readRepoFile("src/app/meja-kluster-3/layout.tsx");
    assert.ok(k3Layout.includes("/meja-kluster-3/riwayat-skrining/riwayat-hari-ini"));
    assert.ok(k3Layout.includes("/meja-kluster-3/riwayat-skrining/arsip-k3"));
    assert.ok(k3Layout.includes("disabled: !activeQueueId && !isFormScreeningPage"));
  });

  await t.test("6. SidebarLayout mendukung accordion, floating flyout collapsed, dan Bottom Sheet mobile", () => {
    const sidebar = readRepoFile("src/components/sidebar-layout.tsx");
    assert.ok(sidebar.includes("children?: readonly SidebarNavigationSubItem[]"));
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
      riwayatSrc.includes("Ringkasan jumlah data riwayat pendaftaran"),
      "RiwayatPendaftaranContainer wajib tetap menampilkan indikator jumlah data saat bar tab disembunyikan"
    );
  });

  await t.test("8. Pemisahan fitur Data Warga vs submenu baru Sasaran", () => {
    const dataWargaPage = readRepoFile("src/app/bidan/master-warga/data-warga/page.tsx");
    assert.ok(
      !dataWargaPage.includes("getJumlahSasaranIndividu"),
      "Halaman Data Warga tidak boleh lagi memanggil getJumlahSasaranIndividu"
    );

    const masterContainer = readRepoFile("src/components/bidan/master-warga/master-warga-container.tsx");
    assert.ok(!masterContainer.includes("SasaranSlider"), "Data Warga tidak boleh merender SasaranSlider");
    assert.ok(!masterContainer.includes("DownloadSasaranModal"), "Data Warga tidak boleh merender DownloadSasaranModal");
    assert.ok(!masterContainer.includes("/api/bidan/master-warga/sasaran"), "Data Warga tidak boleh melakukan polling sasaran");
    assert.ok(masterContainer.includes("export function deduplicateWarga"), "deduplicateWarga wajib tetap diekspor");

    const areaPengelolaan = readRepoFile("src/components/bidan/master-warga/area-pengelolaan.tsx");
    assert.ok(!areaPengelolaan.includes('id="download-sasaran-btn"'), "Tombol Download Sasaran wajib keluar dari AreaPengelolaan");
    assert.ok(!areaPengelolaan.includes('id="dropdown-sasaran"'), "Dropdown Sasaran wajib keluar dari AreaPengelolaan");
    assert.ok(areaPengelolaan.includes("lg:grid-cols-4"), "Grid filter Data Warga wajib 4 kolom di desktop");
    assert.ok(areaPengelolaan.includes("export const SASARAN_OPTIONS"), "SASARAN_OPTIONS wajib tetap diekspor");

    const sasaranContainer = readRepoFile("src/components/bidan/master-warga/sasaran-container.tsx");
    assert.ok(sasaranContainer.includes("SasaranSlider"), "SasaranContainer wajib memakai SasaranSlider");
    assert.ok(sasaranContainer.includes("DownloadSasaranModal"), "SasaranContainer wajib memakai DownloadSasaranModal");
    assert.ok(sasaranContainer.includes('id="download-sasaran-btn"'), "SasaranContainer wajib memuat tombol Download Sasaran");
    assert.ok(sasaranContainer.includes('buttonId="btn-manual-sync-sasaran"'), "SasaranContainer wajib memiliki ID sync khusus");
    assert.ok(sasaranContainer.includes("readOnly={true}"), "Pratinjau kartu di Sasaran wajib mode read-only");
    assert.ok(sasaranContainer.includes('params.set("domisili", domisili)'), "Polling sasaran wajib mengirim parameter domisili");
    assert.ok(!sasaranContainer.includes("TambahWargaModal"), "SasaranContainer tidak boleh memuat TambahWargaModal");
    assert.ok(!sasaranContainer.includes("ImportWargaModal"), "SasaranContainer tidak boleh memuat ImportWargaModal");
    assert.ok(!sasaranContainer.includes("ModalEksporLaporan"), "SasaranContainer tidak boleh memuat ModalEksporLaporan");

    const wargaCards = readRepoFile("src/components/bidan/master-warga/warga-cards-section.tsx");
    assert.ok(wargaCards.includes("readOnly = false"), "WargaCardsSection wajib mempertahankan default non-readOnly (4 aksi penuh)");

    const sasaranRoute = readRepoFile("src/app/api/bidan/master-warga/sasaran/route.ts");
    assert.ok(sasaranRoute.includes('searchParams.get("domisili")'), "API sasaran wajib membaca parameter query domisili");

    const downloadModal = readRepoFile("src/components/bidan/master-warga/download-sasaran-modal.tsx");
    assert.ok(downloadModal.includes("16 kolom"), "Deskripsi Excel di DownloadSasaranModal wajib tertulis 16 kolom");
    assert.ok(downloadModal.includes("nama_pasangan, alamat"), "Daftar kolom Excel di DownloadSasaranModal wajib menyertakan alamat");
  });
});
