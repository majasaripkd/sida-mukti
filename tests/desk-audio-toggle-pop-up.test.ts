/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";

import {
  DESK_AUDIO_STORAGE_KEY,
  setDeskAudioEnabled,
} from "../src/hooks/use-desk-audio";
import { AudioConfigDialog } from "../src/components/queue/audio-config-dialog";
import { MenuPage } from "../src/components/menu-page";
import { DashboardSyncControl } from "../src/components/queue/dashboard-sync-control";

// Mock minimal browser storage & window environments
class MockSessionStorage {
  private store: Record<string, string> = {};

  getItem(key: string): string | null {
    return Object.prototype.hasOwnProperty.call(this.store, key) ? (this.store[key] ?? null) : null;
  }

  setItem(key: string, value: string): void {
    this.store[key] = String(value);
  }

  removeItem(key: string): void {
    delete this.store[key];
  }

  clear(): void {
    this.store = {};
  }
}

test("Pemindahan Kontrol Audio Meja ke Pop-up Card Konfigurasi Audio Test Suite", async (t) => {
  await t.test("1. useDeskAudio & setDeskAudioEnabled — Persistensi dan sinkronisasi sessionStorage", () => {
    const mockStorage = new MockSessionStorage();
    (globalThis as any).window = {
      sessionStorage: mockStorage,
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    };

    assert.strictEqual(
      mockStorage.getItem(DESK_AUDIO_STORAGE_KEY),
      null,
      "Storage awal harus null (default false)",
    );

    // Aktifkan audio meja
    setDeskAudioEnabled(true);
    assert.strictEqual(
      mockStorage.getItem(DESK_AUDIO_STORAGE_KEY),
      "true",
      "sessionStorage harus terisi 'true' setelah diaktifkan",
    );

    // Matikan audio meja
    setDeskAudioEnabled(false);
    assert.strictEqual(
      mockStorage.getItem(DESK_AUDIO_STORAGE_KEY),
      "false",
      "sessionStorage harus terisi 'false' setelah dimatikan",
    );
  });

  await t.test("2. AudioConfigDialog — Memuat tepat 2 saklar utama (tanpa saklar ketiga 'Aktifkan Suara')", () => {
    const dialogCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/audio-config-dialog.tsx"),
      "utf-8"
    );

    // Verifikasi judul dialog
    assert.ok(
      dialogCode.includes("Audio"),
      "Pop-up card wajib memuat judul 'Audio'",
    );

    // Verifikasi saklar ketiga lama 'Aktifkan Suara' / '#audio-toggle-btn' sudah dihapus
    assert.ok(
      !dialogCode.includes('id="audio-toggle-btn"'),
      "Saklar ketiga '#audio-toggle-btn' wajib telah dihapus",
    );
    assert.ok(
      !dialogCode.includes("Aktifkan Suara"),
      "Teks saklar ketiga 'Aktifkan Suara' tidak boleh lagi tampil",
    );

    // Verifikasi kedua kontrol utama (Audio 1 & Audio 2) ada di dalam pop-up card
    assert.ok(
      dialogCode.includes("Audio 1 (Layar Publik)"),
      "Kontrol 'Audio 1 (Layar Publik)' wajib berada di dalam pop-up card",
    );
    assert.ok(
      dialogCode.includes('id="public-display-audio-toggle"'),
      "Wajib memuat tombol toggle dengan id 'public-display-audio-toggle'",
    );
    assert.ok(
      dialogCode.includes("Audio 2 (Meja Pendaftaran)"),
      "Kontrol 'Audio 2 (Meja Pendaftaran)' wajib berada di dalam pop-up card",
    );
    assert.ok(
      dialogCode.includes('id="btn-desk-audio-toggle"'),
      "Wajib memuat tombol toggle dengan id 'btn-desk-audio-toggle'",
    );
    assert.ok(
      dialogCode.includes('role="switch"'),
      "Tombol toggle wajib menggunakan role='switch'",
    );
    assert.ok(
      dialogCode.includes("useDeskAudio"),
      "AudioConfigDialog wajib mengimpor dan menggunakan useDeskAudio",
    );

    // Verifikasi panduan operasional pencegahan echo
    assert.ok(
      dialogCode.includes("mencegah suara bergema (echo)") ||
      dialogCode.includes("mencegah suara bergema (<em>echo</em>)"),
      "Wajib memuat deskripsi fungsi pencegahan echo atau pemutaran speaker laptop",
    );
  });

  await t.test("3. QueueDashboardSync — Kontrol sinkronisasi pindah ke navbar tanpa tombol Audio Meja lama", () => {
    const queueDashboardCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/queue-dashboard-sync.tsx"),
      "utf-8"
    );

    // Pastikan tombol Audio Meja lama tidak lagi berada di Dashboard
    assert.ok(
      !queueDashboardCode.includes("btn-desk-audio-toggle"),
      "Tombol Audio Meja tidak boleh berada di header Dashboard queue-dashboard-sync.tsx",
    );
    assert.ok(
      !queueDashboardCode.includes("Audio Meja: Aktif"),
      "Teks inline 'Audio Meja: Aktif' tidak boleh ada di header Dashboard",
    );

    // Pastikan sinkronisasi didaftarkan ke navbar via useRegisterHeaderSync tanpa titleSuffix
    assert.ok(
      queueDashboardCode.includes("useRegisterHeaderSync"),
      "QueueDashboardSync wajib mendaftarkan kontrol sync ke navbar via useRegisterHeaderSync",
    );
    assert.ok(
      !queueDashboardCode.includes("titleSuffix="),
      "QueueDashboardSync tidak boleh lagi memakai titleSuffix",
    );

    // Verifikasi rendering MenuPage (judul sr-only) dan DashboardSyncControl varian navbar
    const menuPageMarkup = renderToStaticMarkup(
      React.createElement(
        MenuPage,
        { title: "Dashboard" },
        React.createElement("div", null, "Dashboard Content")
      )
    );
    const syncMarkup = renderToStaticMarkup(
      React.createElement(DashboardSyncControl, {
        variant: "navbar",
        buttonId: "btn-manual-sync",
        connectionText: "Tersinkron dengan state backend terbaru secara real-time.",
        isLoading: false,
        isOnline: true,
        isReconnecting: false,
        onRefresh: () => {},
        suffixText: "• Diperbarui: 19.30.00 WIB",
      })
    );

    assert.ok(menuPageMarkup.includes("sr-only"), "Judul Dashboard harus disembunyikan secara visual (sr-only)");
    assert.ok(menuPageMarkup.includes("Dashboard"), "Judul Dashboard tetap tersedia untuk screen reader");
    assert.ok(syncMarkup.includes("bg-emerald-500"), "Titik status indikator hijau harus muncul");
    assert.ok(syncMarkup.includes('id="btn-manual-sync"'), "Tombol sinkronisasi manual harus muncul");
    assert.ok(syncMarkup.includes("• Diperbarui: 19.30.00 WIB"), "Waktu pembaruan harus sejajar");
    assert.ok(
      syncMarkup.includes("flex items-center gap-1.5 sm:gap-2 shrink-0"),
      "Semua elemen kontrol sinkronisasi navbar harus berada dalam satu baris fleksibel ringkas",
    );
  });

  await t.test("4. Panduan Operasional di AudioConfigDialog telah dimutakhirkan ke menu Operasional → Audio", () => {
    const dialogCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/audio-config-dialog.tsx"),
      "utf-8"
    );

    assert.ok(
      !dialogCode.includes("di samping judul Dashboard"),
      "Teks panduan operasional tidak boleh lagi menyebut 'di samping judul Dashboard'",
    );
    assert.ok(
      !dialogCode.includes("dari bilah atas laptop"),
      "Teks panduan operasional tidak boleh lagi menyebut 'dari bilah atas laptop'",
    );
    assert.ok(
      dialogCode.includes("Operasional → Audio"),
      "Teks panduan operasional wajib merujuk ke menu 'Operasional → Audio'",
    );
  });
});
