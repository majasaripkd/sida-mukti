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

  await t.test("2. MenuPage renders title and titleSuffix in horizontal row", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        MenuPage,
        {
          title: "Dashboard",
          titleSuffix: React.createElement(DashboardSyncControl, {
            buttonId: "btn-manual-sync",
            connectionText: "Tersinkron dengan state backend terbaru secara real-time.",
            isLoading: false,
            isOnline: true,
            isReconnecting: false,
            onRefresh: () => {},
          }),
        },
        React.createElement("div", { id: "test-content" }, "Content")
      )
    );

    assert.ok(markup.includes('id="page-title"'), "Wajib memuat id page-title");
    assert.ok(markup.includes("Dashboard"), "Wajib memuat judul Dashboard");
    assert.ok(markup.includes("flex items-center gap-2.5"), "Judul dan elemen sinkronisasi wajib berada di baris horizontal sejajar");
    assert.ok(markup.includes("btn-manual-sync"), "Tombol sync wajib berada di dalam header title");
  });

  await t.test("3. Source code verification: old sync cards removed from K2, K3, Pendaftaran, and Bidan", () => {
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

    // Pastikan tombol teks "Sinkronkan Sekarang" / "Sinkronkan" lama sudah digantikan oleh DashboardSyncControl
    assert.ok(!k2Code.includes(">Sinkronkan Sekarang<"), "Tombol teks lama di K2 harus sudah dihapus");
    assert.ok(!k3Code.includes(">Sinkronkan Sekarang<"), "Tombol teks lama di K3 harus sudah dihapus");
    assert.ok(!pendaftaranCode.includes(">Sinkronkan Sekarang<"), "Tombol teks lama di Pendaftaran harus sudah dihapus");
    assert.ok(!bidanCode.includes(">Sinkronkan<"), "Tombol teks lama di Bidan harus sudah dihapus");

    // Pastikan menggunakan DashboardSyncControl
    assert.ok(k2Code.includes("DashboardSyncControl"), "K2 wajib menggunakan DashboardSyncControl");
    assert.ok(k3Code.includes("DashboardSyncControl"), "K3 wajib menggunakan DashboardSyncControl");
    assert.ok(pendaftaranCode.includes("DashboardSyncControl"), "Pendaftaran wajib menggunakan DashboardSyncControl");
    assert.ok(bidanCode.includes("DashboardSyncControl"), "Bidan wajib menggunakan DashboardSyncControl");

    // Pastikan teks indikator pemuatan data operasional di dalam kontainer utama telah dihapus
    assert.ok(!k2Code.includes("Memuat data operasional"), "Teks indikator pemuatan data operasional Kluster 2 harus sudah dihapus");
    assert.ok(!k3Code.includes("Memuat data operasional"), "Teks indikator pemuatan data operasional Kluster 3 harus sudah dihapus");
    assert.ok(!pendaftaranCode.includes("Memuat data operasional"), "Teks indikator pemuatan data operasional antrean harus sudah dihapus");
  });

  await t.test("4. Source code verification: Pendaftaran, K2, and K3 all pass suffixText to DashboardSyncControl", () => {
    const k2Code = fs.readFileSync(path.resolve(process.cwd(), "src/components/queue/kluster-dua-dashboard-sync.tsx"), "utf-8");
    const k3Code = fs.readFileSync(path.resolve(process.cwd(), "src/components/queue/kluster-tiga-dashboard-sync.tsx"), "utf-8");
    const pendaftaranCode = fs.readFileSync(path.resolve(process.cwd(), "src/components/queue/queue-dashboard-sync.tsx"), "utf-8");

    assert.ok(k2Code.includes("lastSyncTime"), "K2 wajib menarik lastSyncTime dari useVersionedPolling");
    assert.ok(k2Code.includes("suffixText="), "K2 wajib menyertakan suffixText pada DashboardSyncControl");
    assert.ok(k2Code.includes("Diperbarui:"), "K2 wajib menyertakan teks Diperbarui: pada suffixText");

    assert.ok(k3Code.includes("lastSyncTime"), "K3 wajib menarik lastSyncTime dari useVersionedPolling");
    assert.ok(k3Code.includes("suffixText="), "K3 wajib menyertakan suffixText pada DashboardSyncControl");
    assert.ok(k3Code.includes("Diperbarui:"), "K3 wajib menyertakan teks Diperbarui: pada suffixText");

    assert.ok(pendaftaranCode.includes("lastSyncTime"), "Pendaftaran wajib menarik lastSyncTime dari useVersionedPolling");
    assert.ok(pendaftaranCode.includes("suffixText="), "Pendaftaran wajib menyertakan suffixText pada DashboardSyncControl");
    assert.ok(pendaftaranCode.includes("Diperbarui:"), "Pendaftaran wajib menyertakan teks Diperbarui: pada suffixText");
  });
});

