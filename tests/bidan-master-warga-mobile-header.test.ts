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

test("Bidan Master Warga — Navbar Sync Indicator & Hidden Page Title Test Suite", async (t) => {
  await t.test("1. MenuPage menyembunyikan judul 'Master Warga' secara visual (sr-only) tanpa ruang kosong", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        MenuPage,
        {
          title: "Master Warga",
        },
        React.createElement("div", { id: "content" })
      )
    );

    assert.ok(
      markup.includes('id="page-title"'),
      "Wajib memuat elemen heading dengan id='page-title' untuk aksesibilitas"
    );
    assert.ok(
      markup.includes("sr-only"),
      "Judul halaman wajib disembunyikan secara visual menggunakan sr-only"
    );
    assert.ok(
      !markup.includes("space-y-6"),
      "MenuPage tidak boleh memiliki space-y-6 yang menyisakan celah kosong"
    );
    assert.ok(
      markup.includes("empty:hidden"),
      "Slot portal toggle dashboard wajib memiliki empty:hidden agar tidak menyisakan baris kosong"
    );
    assert.ok(
      markup.includes("Master Warga"),
      "Wajib tetap memuat teks judul 'Master Warga' bagi screen reader"
    );
  });

  await t.test("2. Kontrol sinkronisasi di navbar menampilkan indikator titik status dan tombol outline permanen", () => {
    // 2.1 Kondisi Normal / Selesai: Titik hijau (bg-emerald-500), tombol outline permanen
    const markupNormal = renderToStaticMarkup(
      React.createElement(DashboardSyncControl, {
        variant: "navbar",
        buttonId: "btn-manual-sync-master-warga",
        connectionText: "Tersinkron dengan data master warga terbaru secara real-time.",
        isLoading: false,
        isOnline: true,
        onRefresh: () => {},
        suffixText: "• 22.20.26 WIB",
      })
    );

    assert.ok(
      markupNormal.includes("bg-emerald-500"),
      "Titik indikator wajib hijau (bg-emerald-500) saat kondisi normal / sinkronisasi selesai"
    );
    assert.ok(
      markupNormal.includes('id="btn-manual-sync-master-warga"'),
      "Wajib memiliki tombol manual sync outline permanen dengan id 'btn-manual-sync-master-warga'"
    );
    assert.ok(
      markupNormal.includes("border-border"),
      "Tombol manual sync wajib bergaya outline dengan border-border"
    );
    assert.ok(
      markupNormal.includes("lucide-refresh-cw"),
      "Tombol manual sync wajib memuat ikon outline RefreshCw"
    );

    // 2.2 Kondisi Sinkronisasi Berjalan: Titik oranye/kuning (bg-amber-500) & ikon spinning
    const markupSyncing = renderToStaticMarkup(
      React.createElement(DashboardSyncControl, {
        variant: "navbar",
        buttonId: "btn-manual-sync-master-warga",
        connectionText: "Tersinkron dengan data master warga terbaru secara real-time.",
        isLoading: true,
        isOnline: true,
        onRefresh: () => {},
        suffixText: "• 22.20.26 WIB",
      })
    );

    assert.ok(
      markupSyncing.includes("bg-amber-500"),
      "Titik indikator wajib oranye/kuning (bg-amber-500) saat sinkronisasi sedang berjalan"
    );
    assert.ok(
      markupSyncing.includes("animate-ping"),
      "Titik indikator wajib menampilkan pulse/ping saat sinkronisasi berjalan"
    );
    assert.ok(
      markupSyncing.includes("animate-spin"),
      "Ikon RefreshCw wajib berputar (animate-spin) saat sinkronisasi sedang berjalan"
    );

    // 2.3 Kondisi Offline: Titik merah (bg-red-500)
    const markupOffline = renderToStaticMarkup(
      React.createElement(DashboardSyncControl, {
        variant: "navbar",
        buttonId: "btn-manual-sync-master-warga",
        connectionText: "Terputus — Menyambungkan ulang...",
        isLoading: false,
        isOnline: false,
        onRefresh: () => {},
        suffixText: "• 22.20.26 WIB",
      })
    );

    assert.ok(
      markupOffline.includes("bg-red-500"),
      "Titik indikator wajib merah (bg-red-500) saat offline"
    );
  });

  await t.test("3. Teks 'Sinkronisasi...' dan label 'Terakhir disinkronkan:' dihilangkan, waktu tampil ringkas di mobile", () => {
    const markup = renderToStaticMarkup(
      React.createElement(DashboardSyncControl, {
        variant: "navbar",
        buttonId: "btn-manual-sync-master-warga",
        connectionText: "Tersinkron dengan data master warga terbaru secara real-time.",
        isLoading: true,
        isOnline: true,
        onRefresh: () => {},
        suffixText: React.createElement(
          "span",
          null,
          "• ",
          React.createElement("span", { className: "hidden sm:inline" }, "Diperbarui: "),
          "22.20.26 WIB"
        ),
      })
    );

    assert.ok(
      !markup.includes("Sinkronisasi…") && !markup.includes("Sinkronisasi..."),
      "Teks 'Sinkronisasi...' wajib dihilangkan dari kontrol navbar"
    );
    assert.ok(
      !markup.includes("Terakhir disinkronkan:"),
      "Label 'Terakhir disinkronkan:' wajib dihilangkan"
    );
    assert.ok(
      markup.includes("22.20.26 WIB"),
      "Wajib memuat nilai waktu secara ringkas"
    );
    assert.ok(
      markup.includes("hidden sm:inline"),
      "Label 'Diperbarui:' disembunyikan di mobile dan ditampilkan di layar sm ke atas"
    );
    assert.ok(
      markup.includes("whitespace-nowrap"),
      "Waktu sinkronisasi wajib memiliki whitespace-nowrap agar tidak terpotong"
    );
  });

  await t.test("4. Verifikasi source code MasterWargaContainer & MenuPage", () => {
    const masterWargaCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/bidan/master-warga/master-warga-container.tsx"),
      "utf-8"
    );
    const menuPageCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/menu-page.tsx"),
      "utf-8"
    );

    assert.ok(
      masterWargaCode.includes("useRegisterHeaderSync"),
      "MasterWargaContainer wajib mendaftarkan kontrol sync ke navbar via useRegisterHeaderSync"
    );
    assert.ok(
      masterWargaCode.includes("btn-manual-sync-master-warga"),
      "MasterWargaContainer wajib mendefinisikan id tombol 'btn-manual-sync-master-warga'"
    );
    assert.ok(
      !masterWargaCode.includes("titleSuffix="),
      "MasterWargaContainer tidak boleh lagi memakai prop titleSuffix"
    );
    assert.ok(
      !masterWargaCode.includes("Terakhir disinkronkan:"),
      "Teks 'Terakhir disinkronkan:' harus sudah dihapus dari master-warga-container.tsx"
    );
    assert.ok(
      !masterWargaCode.includes("Sinkronisasi…") && !masterWargaCode.includes("Sinkronisasi..."),
      "Teks 'Sinkronisasi…' harus sudah dihapus dari master-warga-container.tsx"
    );

    assert.ok(
      menuPageCode.includes('id="dashboard-header-toggle-portal"'),
      "MenuPage wajib mempertahankan portal target toggle"
    );
    assert.ok(
      menuPageCode.includes("sr-only"),
      "MenuPage wajib menyembunyikan heading page-title dengan sr-only"
    );
    assert.ok(
      menuPageCode.includes("empty:hidden"),
      "MenuPage wajib menyembunyikan slot portal kosong dengan empty:hidden"
    );
  });
});
