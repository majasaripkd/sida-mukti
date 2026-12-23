/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
(globalThis as any).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { DashboardSyncControl } from "../src/components/queue/dashboard-sync-control";
import { MenuPage } from "../src/components/menu-page";

test("Dashboard Sync UI Refactoring Test Suite", async (t) => {
  await t.test("1. DashboardSyncControl renders indicator dot and outline sync button correctly", () => {
    // Kondisi: Online normal
    const markupOnline = renderToStaticMarkup(
      React.createElement(DashboardSyncControl, {
        buttonId: "btn-manual-sync",
        connectionText: "Tersinkron dengan state backend terbaru secara real-time.",
        isLoading: false,
        isOnline: true,
        isReconnecting: false,
        onRefresh: () => {},
      })
    );

    // Titik hijau
    assert.ok(markupOnline.includes("bg-emerald-500"), "Status online wajib menampilkan titik hijau (bg-emerald-500)");
    // Tombol outline dengan RefreshCw icon
    assert.ok(markupOnline.includes('id="btn-manual-sync"'), "Tombol manual sync wajib memiliki id yang sesuai");
    assert.ok(markupOnline.includes("border-border"), "Tombol manual sync wajib bergaya outline");
    assert.ok(markupOnline.includes("lucide-refresh-cw"), "Tombol manual sync wajib menggunakan ikon RefreshCw");
    // Live region aksesibilitas
    assert.ok(markupOnline.includes("sr-only"), "Wajib memuat elemen sr-only untuk aksesibilitas");
    assert.ok(markupOnline.includes('aria-live="polite"'), "Wajib memuat aria-live polite");

    // Kondisi: Reconnecting (kuning/amber dengan animasi)
    const markupReconnecting = renderToStaticMarkup(
      React.createElement(DashboardSyncControl, {
        buttonId: "btn-manual-sync-k2",
        connectionText: "Menyambungkan ulang dan merekonsiliasi state backend…",
        isLoading: false,
        isOnline: true,
        isReconnecting: true,
        onRefresh: () => {},
      })
    );
    assert.ok(markupReconnecting.includes("bg-amber-500"), "Status reconnecting wajib menampilkan warna kuning/amber");
    assert.ok(markupReconnecting.includes("animate-ping"), "Status reconnecting wajib menampilkan animasi ping/pulse");
    assert.ok(markupReconnecting.includes("animate-spin"), "Ikon sync berputar saat reconnecting/loading");

    // Kondisi: Offline (merah)
    const markupOffline = renderToStaticMarkup(
      React.createElement(DashboardSyncControl, {
        buttonId: "btn-manual-sync-k3",
        connectionText: "Terputus — akan menyinkronkan ulang ketika jaringan kembali.",
        isLoading: false,
        isOnline: false,
        isReconnecting: false,
        onRefresh: () => {},
      })
    );
    assert.ok(markupOffline.includes("bg-red-500"), "Status offline wajib menampilkan titik merah");
    // Kondisi: Dengan suffixText (seperti pada Dashboard Bidan)
    const markupWithSuffix = renderToStaticMarkup(
      React.createElement(DashboardSyncControl, {
        buttonId: "btn-manual-sync-bidan",
        connectionText: "Tersinkron dengan state backend terbaru secara real-time.",
        isLoading: false,
        isOnline: true,
        onRefresh: () => {},
        suffixText: "• Diperbarui: 13.40.50 WIB",
      })
    );
    assert.ok(markupWithSuffix.includes("• Diperbarui: 13.40.50 WIB"), "Suffix text wajib dirender di sebelah kanan tombol sync");
    assert.ok(markupWithSuffix.includes('id="btn-manual-sync-bidan"'), "Tombol sync Bidan memiliki id yang sesuai");
  });

  await t.test("2. MenuPage hides page-title with sr-only, removes space-y-6 ghost gap, and keeps empty:hidden portal", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        MenuPage,
        {
          title: "Dashboard",
        },
        React.createElement("div", { id: "test-content" }, "Content")
      )
    );

    assert.ok(markup.includes('id="page-title"'), "Wajib memuat id page-title untuk aksesibilitas");
    assert.ok(markup.includes("sr-only"), "Judul halaman wajib disembunyikan secara visual dengan sr-only");
    assert.ok(markup.includes("Dashboard"), "Teks judul Dashboard tetap tersedia untuk screen reader");
    assert.ok(!markup.includes("space-y-6"), "MenuPage tidak boleh memakai space-y-6 yang menghasilkan celah kosong");
    assert.ok(
      markup.includes('id="dashboard-header-toggle-portal"') && markup.includes("empty:hidden"),
      "Slot portal toggle dashboard wajib memiliki empty:hidden agar tidak menyisakan baris kosong"
    );
    assert.ok(!markup.includes("btn-manual-sync"), "Kontrol sinkronisasi tidak boleh lagi dirender di body MenuPage");
  });

  await t.test("2b. DashboardSyncControl navbar variant uses compact sizing and downward top-full tooltip", () => {
    const markupNavbar = renderToStaticMarkup(
      React.createElement(DashboardSyncControl, {
        variant: "navbar",
        buttonId: "btn-manual-sync",
        connectionText: "Tersinkron dengan state backend terbaru secara real-time.",
        isLoading: false,
        isOnline: true,
        onRefresh: () => {},
        suffixText: React.createElement(
          "span",
          null,
          "• ",
          React.createElement("span", { className: "hidden sm:inline" }, "Diperbarui: "),
          "22.43.37 WIB"
        ),
      })
    );

    assert.ok(markupNavbar.includes("h-6 w-6"), "Tombol navbar wajib ringkas h-6 w-6 agar pas dalam md:h-20");
    assert.ok(markupNavbar.includes("h-2 w-2"), "Titik indikator navbar wajib ringkas h-2 w-2");
    assert.ok(markupNavbar.includes("hidden sm:inline"), "Label 'Diperbarui: ' wajib disembunyikan di mobile");
    assert.ok(markupNavbar.includes("22.43.37 WIB"), "Waktu WIB wajib tetap tampil");

    const syncControlCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/dashboard-sync-control.tsx"),
      "utf-8"
    );
    assert.ok(
      syncControlCode.includes("top-full"),
      "Tooltip navbar wajib diarahkan ke bawah (top-full) agar tidak terpotong batas atas layar"
    );
    assert.ok(
      !syncControlCode.includes("bottom-full right-0"),
      "Tooltip navbar tidak boleh mengarah ke atas (bottom-full)"
    );
  });

  await t.test("3. Source code verification: old sync cards removed and Pola A registers to navbar via useRegisterHeaderSync", () => {
    const k2Code = fs.readFileSync(path.resolve(process.cwd(), "src/components/queue/kluster-dua-dashboard-sync.tsx"), "utf-8");
    const k3Code = fs.readFileSync(path.resolve(process.cwd(), "src/components/queue/kluster-tiga-dashboard-sync.tsx"), "utf-8");
    const pendaftaranCode = fs.readFileSync(path.resolve(process.cwd(), "src/components/queue/queue-dashboard-sync.tsx"), "utf-8");
    const bidanCode = fs.readFileSync(path.resolve(process.cwd(), "src/components/bidan/dashboard/bidan-dashboard-container.tsx"), "utf-8");

    // Pastikan tidak ada card kotak putih yang memuat judul "Sinkronisasi ... Real-Time" di body
    assert.ok(!k2Code.includes("Sinkronisasi Kluster 2 Real-Time"), "Card teks judul Kluster 2 harus sudah dihapus");
    assert.ok(!k3Code.includes("Sinkronisasi Kluster 3 Real-Time"), "Card teks judul Kluster 3 harus sudah dihapus");
    assert.ok(!pendaftaranCode.includes("Sinkronisasi Antrean Real-Time"), "Card teks judul Antrean harus sudah dihapus");

    // Pastikan teks "Real-Time Tersinkron" dan icon wifi lama di Bidan sudah dihapus
    assert.ok(!bidanCode.includes("Real-Time Tersinkron"), "Teks Real-Time Tersinkron di Bidan harus sudah dihapus");

    // Pastikan tombol teks lama sudah hilang
    assert.ok(!k2Code.includes(">Sinkronkan Sekarang<"), "Tombol teks lama di K2 harus sudah dihapus");
    assert.ok(!k3Code.includes(">Sinkronkan Sekarang<"), "Tombol teks lama di K3 harus sudah dihapus");
    assert.ok(!pendaftaranCode.includes(">Sinkronkan Sekarang<"), "Tombol teks lama di Pendaftaran harus sudah dihapus");
    assert.ok(!bidanCode.includes(">Sinkronkan<"), "Tombol teks lama di Bidan harus sudah dihapus");

    // Pastikan semuanya kini mendaftar ke navbar melalui useRegisterHeaderSync dan tidak lagi memakai titleSuffix
    for (const [label, code] of [
      ["K2", k2Code],
      ["K3", k3Code],
      ["Pendaftaran", pendaftaranCode],
      ["Bidan", bidanCode],
    ] as const) {
      assert.ok(code.includes("useRegisterHeaderSync"), `${label} wajib menggunakan useRegisterHeaderSync`);
      assert.ok(!code.includes("titleSuffix="), `${label} tidak boleh lagi merender kontrol sync via titleSuffix`);
      assert.ok(!code.includes("DashboardSyncControl"), `${label} tidak boleh lagi merender DashboardSyncControl langsung di halaman`);
    }

    // Pastikan teks indikator pemuatan data operasional di dalam kontainer utama telah dihapus
    assert.ok(!k2Code.includes("Memuat data operasional"), "Teks indikator pemuatan data operasional Kluster 2 harus sudah dihapus");
    assert.ok(!k3Code.includes("Memuat data operasional"), "Teks indikator pemuatan data operasional Kluster 3 harus sudah dihapus");
    assert.ok(!pendaftaranCode.includes("Memuat data operasional"), "Teks indikator pemuatan data operasional antrean harus sudah dihapus");
  });

  await t.test("4. Source code verification: Pendaftaran, K2, K3, and TopHeader format lastSyncTime uniformly", () => {
    const k2Code = fs.readFileSync(path.resolve(process.cwd(), "src/components/queue/kluster-dua-dashboard-sync.tsx"), "utf-8");
    const k3Code = fs.readFileSync(path.resolve(process.cwd(), "src/components/queue/kluster-tiga-dashboard-sync.tsx"), "utf-8");
    const pendaftaranCode = fs.readFileSync(path.resolve(process.cwd(), "src/components/queue/queue-dashboard-sync.tsx"), "utf-8");
    const topHeaderCode = fs.readFileSync(path.resolve(process.cwd(), "src/components/top-header.tsx"), "utf-8");
    const sidebarCode = fs.readFileSync(path.resolve(process.cwd(), "src/components/sidebar-layout.tsx"), "utf-8");

    assert.ok(k2Code.includes("lastSyncTime"), "K2 wajib meneruskan lastSyncTime ke useRegisterHeaderSync");
    assert.ok(k3Code.includes("lastSyncTime"), "K3 wajib meneruskan lastSyncTime ke useRegisterHeaderSync");
    assert.ok(pendaftaranCode.includes("lastSyncTime"), "Pendaftaran wajib meneruskan lastSyncTime ke useRegisterHeaderSync");

    assert.ok(sidebarCode.includes("HeaderSyncProvider"), "SidebarLayout wajib membungkus TopHeader dan children dengan HeaderSyncProvider");
    assert.ok(topHeaderCode.includes("useHeaderSync"), "TopHeader wajib membaca kontrol sinkron aktif via useHeaderSync");
    assert.ok(topHeaderCode.includes('variant="navbar"'), "TopHeader wajib merender DashboardSyncControl varian navbar");
    assert.ok(topHeaderCode.includes("Diperbarui: "), "TopHeader wajib menyertakan format desktop 'Diperbarui: '");
    assert.ok(topHeaderCode.includes("hidden sm:inline"), "TopHeader wajib menyembunyikan teks 'Diperbarui: ' pada layar mobile (< sm)");
  });
});

