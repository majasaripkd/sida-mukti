/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
(globalThis as any).React = React;

import {
  TV_AUDIO_STORAGE_KEY,
  setTvAudioEnabled,
} from "../src/hooks/use-tv-audio";
import {
  DESK_AUDIO_STORAGE_KEY,
  setDeskAudioEnabled,
} from "../src/hooks/use-desk-audio";
import { setMasterAudioLocalState } from "../src/hooks/use-master-audio";

class MockStorage {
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

test("Pemindahan Tombol Audio TV ('Aktifkan Suara' / 'Suara Aktif') ke Pop-up Konfigurasi Audio Test Suite", async (t) => {
  const origWindow = (globalThis as any).window;

  t.beforeEach(() => {
    const mockSession = new MockStorage();
    const mockLocal = new MockStorage();
    (globalThis as any).window = {
      sessionStorage: mockSession,
      localStorage: mockLocal,
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    };
  });

  t.afterEach(() => {
    (globalThis as any).window = origWindow;
  });

  await t.test("1. useTvAudio & setTvAudioEnabled — Persistensi dan sinkronisasi storage", () => {
    const win = (globalThis as any).window;
    assert.strictEqual(
      win.sessionStorage.getItem(TV_AUDIO_STORAGE_KEY),
      null,
      "Storage awal harus null (default false)",
    );

    // Aktifkan Suara TV
    setTvAudioEnabled(true);
    assert.strictEqual(
      win.sessionStorage.getItem(TV_AUDIO_STORAGE_KEY),
      "true",
      "sessionStorage harus terisi 'true' setelah diaktifkan",
    );
    assert.strictEqual(
      win.localStorage.getItem(TV_AUDIO_STORAGE_KEY),
      "true",
      "localStorage harus terisi 'true' untuk sinkronisasi antar-tab Layar Publik",
    );

    // Nonaktifkan Suara TV
    setTvAudioEnabled(false);
    assert.strictEqual(
      win.sessionStorage.getItem(TV_AUDIO_STORAGE_KEY),
      "false",
      "sessionStorage harus terisi 'false' setelah dinonaktifkan",
    );
    assert.strictEqual(
      win.localStorage.getItem(TV_AUDIO_STORAGE_KEY),
      "false",
      "localStorage harus terisi 'false'",
    );
  });

  await t.test("2. AudioConfigDialog — Layout baru: Sakelar Audio 1 (Layar Publik) diletakkan tepat di bawah Aktifkan Suara", () => {
    const dialogCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/audio-config-dialog.tsx"),
      "utf-8"
    );

    // 2.1 Verifikasi import useTvAudio
    assert.ok(
      dialogCode.includes("useTvAudio"),
      "AudioConfigDialog wajib mengimpor dan menggunakan useTvAudio",
    );

    // 2.2 Verifikasi tombol id 'public-display-audio-toggle' berada di dalam dialog
    assert.ok(
      dialogCode.includes('id="public-display-audio-toggle"'),
      "Wajib memuat tombol dengan id 'public-display-audio-toggle' di dalam dialog",
    );

    // 2.3 Verifikasi tombol menggunakan komponen toggle switch (role="switch") selaras
    assert.ok(
      dialogCode.includes('id="public-display-audio-toggle"\n                type="button"\n                role="switch"'),
      "Tombol wajib berupa sakelar switch toggle dengan role='switch'",
    );

    // 2.4 Verifikasi urutan penempatan layout dalam JSX:
    // Aktifkan Suara -> Audio 1 (Layar Publik) -> Audio 2 (Meja Pendaftaran)
    const posMaster = dialogCode.indexOf(">Aktifkan Suara<");
    const posTvAudio = dialogCode.indexOf("Audio 1 (Layar Publik)\n");
    const posDeskAudio = dialogCode.indexOf("Audio 2 (Meja Pendaftaran)\n");

    assert.ok(posMaster !== -1, "Wajib ada '>Aktifkan Suara<'");
    assert.ok(posTvAudio !== -1, "Wajib ada opsi 'Audio 1 (Layar Publik)'");
    assert.ok(posDeskAudio !== -1, "Wajib ada opsi 'Audio 2 (Meja Pendaftaran)'");

    assert.ok(
      posMaster < posTvAudio,
      "Baris Audio 1 (Layar Publik) wajib diletakkan DI BAWAH baris opsi Aktifkan Suara",
    );
    assert.ok(
      posTvAudio < posDeskAudio,
      "Baris Audio 1 (Layar Publik) wajib diletakkan DI ATAS baris Audio 2 (Meja Pendaftaran)",
    );
  });

  await t.test("3. AudioConfigDialog — Redaksi Panduan Operasional & Pengaturan Speaker telah diperbarui", () => {
    const dialogCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/audio-config-dialog.tsx"),
      "utf-8"
    );

    // Verifikasi redaksi lama sudah TIDAK ada
    assert.ok(
      !dialogCode.includes("pada bilah atas Layar Publik"),
      "Redaksi Poin 3 tidak boleh lagi mengarahkan ke 'pada bilah atas Layar Publik'",
    );
    assert.ok(
      !dialogCode.includes("di bilah atas Layar Publik"),
      "Redaksi Poin 4 tidak boleh lagi merujuk ke 'di bilah atas Layar Publik'",
    );

    // Verifikasi redaksi baru merujuk ke halaman menu Operasional → Audio
    assert.ok(
      !dialogCode.includes("dialog Audio ini"),
      "Panduan tidak boleh lagi merujuk ke 'dialog Audio ini'",
    );
    assert.ok(
      dialogCode.includes("Operasional → Audio"),
      "Panduan wajib menjelaskan aktivasi melalui halaman Operasional → Audio",
    );
    assert.ok(
      dialogCode.includes("Audio 1 (Layar Publik)"),
      "Panduan wajib menyebutkan baris opsi Audio 1 (Layar Publik)",
    );
  });

  await t.test("4. PublicQueueDisplayClient — Bilah atas Layar Publik bersih dari tombol audio lama", () => {
    const publicDisplayCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/public-queue-display-client.tsx"),
      "utf-8"
    );

    // Pastikan tombol audio lama tidak ada di Layar Publik
    assert.ok(
      !publicDisplayCode.includes('id="public-display-audio-toggle"'),
      "Tombol id 'public-display-audio-toggle' tidak boleh ada di Layar Publik",
    );
    assert.ok(
      !publicDisplayCode.includes('id="public-display-audio-toggle-collapsed"'),
      "Tombol id 'public-display-audio-toggle-collapsed' tidak boleh ada di bilah ciut Layar Publik",
    );

    // Pastikan Layar Publik mengimpor useTvAudio untuk mendengarkan status audio terpusat
    assert.ok(
      publicDisplayCode.includes("useTvAudio"),
      "PublicQueueDisplayClient wajib menggunakan useTvAudio",
    );
  });

  await t.test("5. Aturan Independensi & Kepatuhan Saklar Master", () => {
    const win = (globalThis as any).window;

    // Awal: Master aktif, aktifkan Audio Meja & Suara TV
    setMasterAudioLocalState(true);
    setDeskAudioEnabled(true);
    setTvAudioEnabled(true);

    assert.strictEqual(win.sessionStorage.getItem(DESK_AUDIO_STORAGE_KEY), "true");
    assert.strictEqual(win.sessionStorage.getItem(TV_AUDIO_STORAGE_KEY), "true");

    // ATURAN 1 (A): Matikan master -> kedua sub-kontrol wajib mati bersamaan
    setMasterAudioLocalState(false);
    assert.strictEqual(
      win.sessionStorage.getItem(DESK_AUDIO_STORAGE_KEY),
      "false",
      "Audio Meja wajib otomatis mati saat saklar induk nonaktif",
    );
    assert.strictEqual(
      win.sessionStorage.getItem(TV_AUDIO_STORAGE_KEY),
      "false",
      "Suara TV wajib otomatis nonaktif saat saklar induk nonaktif",
    );

    // ATURAN 1 (B): Aktifkan master kembali -> kedua sub-kontrol TETAP false (tidak aktif serentak)
    setMasterAudioLocalState(true);
    assert.strictEqual(
      win.sessionStorage.getItem(DESK_AUDIO_STORAGE_KEY),
      "false",
      "Audio Meja tetap false sampai diaktifkan manual oleh operator",
    );
    assert.strictEqual(
      win.sessionStorage.getItem(TV_AUDIO_STORAGE_KEY),
      "false",
      "Suara TV tetap false sampai diaktifkan manual oleh operator",
    );
  });
});
