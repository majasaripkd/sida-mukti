/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React, { act } from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
// @ts-expect-error jsdom does not ship TypeScript types in this project
import { JSDOM } from "jsdom";

import {
  TV_AUDIO_STORAGE_KEY,
  setTvAudioEnabled,
} from "../src/hooks/use-tv-audio";
import {
  DESK_AUDIO_STORAGE_KEY,
  setDeskAudioEnabled,
} from "../src/hooks/use-desk-audio";
import { setMasterAudioLocalState } from "../src/hooks/use-master-audio";
import {
  INITIAL_AUDIO_MANAGER_STATE,
  getAudioManager,
} from "../src/lib/audio-manager";
import {
  AudioConfigPanel,
  getScopedFeedback,
  shouldSyncMasterAudioOnTvToggle,
} from "../src/components/queue/audio-config-dialog";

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

test("Penyederhanaan Audio Menjadi 2 Saklar & Sinkronisasi Audio 1 (Layar Publik) Test Suite", async (t) => {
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

  await t.test("1. setTvAudioEnabled — Persistensi dan sinkronisasi storage untuk cache lokal Audio 1", () => {
    const win = (globalThis as any).window;
    assert.strictEqual(
      win.sessionStorage.getItem(TV_AUDIO_STORAGE_KEY),
      null,
      "Storage awal boleh kosong sebelum inisialisasi/sinkronisasi server",
    );

    // Nonaktifkan Audio 1 (Layar Publik)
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

    // Aktifkan kembali Audio 1 (Layar Publik)
    setTvAudioEnabled(true);
    assert.strictEqual(
      win.sessionStorage.getItem(TV_AUDIO_STORAGE_KEY),
      "true",
      "sessionStorage harus terisi 'true' setelah diaktifkan",
    );
    assert.strictEqual(
      win.localStorage.getItem(TV_AUDIO_STORAGE_KEY),
      "true",
      "localStorage harus terisi 'true' untuk sinkronisasi antar-tab",
    );
  });

  await t.test("2. AudioConfigDialog — Hanya menampilkan 2 saklar utama (tanpa '#audio-toggle-btn' / 'Aktifkan Suara')", () => {
    const dialogCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/audio-config-dialog.tsx"),
      "utf-8"
    );

    // 2.1 Saklar ketiga lama wajib sudah dihapus
    assert.ok(
      !dialogCode.includes('id="audio-toggle-btn"'),
      "Saklar ketiga '#audio-toggle-btn' wajib telah dihapus dari AudioConfigDialog",
    );
    assert.ok(
      !dialogCode.includes("Aktifkan Suara"),
      "Label saklar ketiga 'Aktifkan Suara' tidak boleh lagi tampil di AudioConfigDialog",
    );

    // 2.2 Verifikasi kedua saklar utama tetap menggunakan role="switch"
    assert.ok(
      dialogCode.includes("useTvAudio"),
      "AudioConfigDialog wajib mengimpor dan menggunakan useTvAudio",
    );
    assert.ok(
      dialogCode.includes('id="public-display-audio-toggle"'),
      "Wajib memuat tombol dengan id 'public-display-audio-toggle'",
    );
    assert.ok(
      dialogCode.includes('id="public-display-audio-toggle"\n            type="button"\n            role="switch"'),
      "Saklar Audio 1 wajib berupa role='switch'",
    );
    assert.ok(
      dialogCode.includes('id="btn-desk-audio-toggle"'),
      "Wajib memuat tombol dengan id 'btn-desk-audio-toggle'",
    );

    // 2.3 Urutan: Audio 1 (Layar Publik) -> Audio 2 (Meja Pendaftaran)
    const posTvAudio = dialogCode.indexOf("Audio 1 (Layar Publik)\n");
    const posDeskAudio = dialogCode.indexOf("Audio 2 (Meja Pendaftaran)\n");
    assert.ok(posTvAudio !== -1, "Wajib ada opsi 'Audio 1 (Layar Publik)'");
    assert.ok(posDeskAudio !== -1, "Wajib ada opsi 'Audio 2 (Meja Pendaftaran)'");
    assert.ok(
      posTvAudio < posDeskAudio,
      "Baris Audio 1 (Layar Publik) wajib diletakkan DI ATAS baris Audio 2 (Meja Pendaftaran)",
    );

    // 2.4 Kontrol Uji Suara menyebut speaker perangkat lokal ini
    assert.ok(
      dialogCode.includes("speaker perangkat lokal ini"),
      "Keterangan Uji Suara wajib menjelaskan nada uji diputar pada speaker perangkat lokal ini",
    );
  });

  await t.test("3. AudioConfigDialog — Panduan Operasional hanya menjelaskan 2 saklar", () => {
    const dialogCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/audio-config-dialog.tsx"),
      "utf-8"
    );

    assert.ok(
      !dialogCode.includes("pada bilah atas Layar Publik"),
      "Redaksi tidak boleh mengarahkan ke 'pada bilah atas Layar Publik'",
    );
    assert.ok(
      !dialogCode.includes("di bilah atas Layar Publik"),
      "Redaksi tidak boleh merujuk ke 'di bilah atas Layar Publik'",
    );
    assert.ok(
      !dialogCode.includes("dialog Audio ini"),
      "Panduan tidak boleh merujuk ke 'dialog Audio ini'",
    );
    assert.ok(
      dialogCode.includes("Operasional → Audio"),
      "Panduan wajib menjelaskan aktivasi melalui menu Operasional → Audio",
    );
    assert.ok(
      dialogCode.includes("Audio 1 (Layar Publik)"),
      "Panduan wajib menyebutkan Audio 1 (Layar Publik)",
    );
    assert.ok(
      dialogCode.includes("Audio 2 (Meja Pendaftaran)"),
      "Panduan wajib menyebutkan Audio 2 (Meja Pendaftaran)",
    );
  });

  await t.test("4. PublicQueueDisplayClient — Mengikuti snapshot server, bukan localStorage TV lokal", () => {
    const publicDisplayCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/public-queue-display-client.tsx"),
      "utf-8"
    );

    assert.ok(
      !publicDisplayCode.includes('id="public-display-audio-toggle"'),
      "Tombol audio tidak boleh ada di Layar Publik",
    );
    assert.ok(
      !publicDisplayCode.includes('id="public-display-audio-toggle-collapsed"'),
      "Tombol audio tidak boleh ada di bilah ciut Layar Publik",
    );
    assert.ok(
      !publicDisplayCode.includes("useTvAudio"),
      "PublicQueueDisplayClient tidak boleh bergantung pada localStorage/useTvAudio lokal",
    );
    assert.ok(
      publicDisplayCode.includes("snapshot?.isTvAudioEnabled !== false"),
      "PublicQueueDisplayClient wajib mengikuti snapshot?.isTvAudioEnabled dari server",
    );
    assert.ok(
      publicDisplayCode.includes("snapshot?.isAudioMasterEnabled !== false"),
      "PublicQueueDisplayClient wajib ikut memeriksa snapshot?.isAudioMasterEnabled dari server",
    );
    assert.ok(
      publicDisplayCode.includes("public-display-autoplay-unlock-button"),
      "Mekanisme tombol 'Ketuk untuk Suara TV' wajib tetap dipertahankan",
    );
    assert.ok(
      publicDisplayCode.includes("Ketuk untuk Suara TV"),
      "Label tombol izin browser wajib diganti menjadi 'Ketuk untuk Suara TV'",
    );
    assert.ok(
      !publicDisplayCode.includes("<span>Izinkan Suara</span>"),
      "Label lama 'Izinkan Suara' tidak boleh lagi digunakan di PublicQueueDisplayClient",
    );
    assert.ok(
      publicDisplayCode.includes('id="public-display-autoplay-notice"'),
      "Pita keterangan singkat non-blocking wajib ada di PublicQueueDisplayClient",
    );
    assert.ok(
      !publicDisplayCode.includes('<span className="hidden sm:inline">Izinkan Suara</span>'),
      "Mode collapsed tidak boleh menyembunyikan teks tombol izin suara browser",
    );
    assert.ok(
      publicDisplayCode.includes("x-public-display-autoplay-blocked"),
      "PublicQueueDisplayClient wajib mengirim header x-public-display-autoplay-blocked",
    );
  });

  await t.test("5. Independensi Audio 2 & Perlindungan isRemoteSync pada alur baru", () => {
    const win = (globalThis as any).window;

    // Set kondisi: Audio 1 mati (false), Audio 2 aktif (true) — mode cadangan
    setTvAudioEnabled(false);
    setDeskAudioEnabled(true);
    assert.strictEqual(win.sessionStorage.getItem(TV_AUDIO_STORAGE_KEY), "false");
    assert.strictEqual(win.sessionStorage.getItem(DESK_AUDIO_STORAGE_KEY), "true");

    // Remote sync master=false TIDAK boleh mematikan preferensi lokal Audio 1 / Audio 2 secara sepihak
    setMasterAudioLocalState(false, { isRemoteSync: true });
    assert.strictEqual(
      win.sessionStorage.getItem(DESK_AUDIO_STORAGE_KEY),
      "true",
      "Remote sync master=false tidak boleh menghapus preferensi lokal Audio 2",
    );

    // Mengaktifkan/mematikan Audio 2 tidak boleh mengubah Audio 1
    setDeskAudioEnabled(false);
    assert.strictEqual(win.sessionStorage.getItem(TV_AUDIO_STORAGE_KEY), "false");
    setDeskAudioEnabled(true);
    assert.strictEqual(
      win.sessionStorage.getItem(TV_AUDIO_STORAGE_KEY),
      "false",
      "Mengaktifkan Audio 2 tidak boleh menyalakan Audio 1",
    );

    // Kembalikan ke default aman
    setDeskAudioEnabled(false);
    setTvAudioEnabled(true);
    setMasterAudioLocalState(true);
  });

  await t.test("6. Status Nyata TV di bawah Audio 1, Panduan Izin Permanen, & Deteksi Perubahan Polling", () => {
    const dialogCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/audio-config-dialog.tsx"),
      "utf-8"
    );
    const pollingCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/use-versioned-polling.ts"),
      "utf-8"
    );

    assert.ok(
      dialogCode.includes("usePendaftaranSync"),
      "AudioConfigPanel wajib membaca publicDisplayAudioStatus secara opsional via usePendaftaranSync()",
    );
    assert.ok(
      dialogCode.includes('id="public-display-audio-real-status"'),
      "Wajib menampilkan status nyata TV tepat di bawah saklar Audio 1",
    );
    assert.ok(
      dialogCode.includes("Aktif — Belum ada Layar Publik (TV) yang terhubung."),
      "Wajib memuat teks status saat belum ada TV terhubung",
    );
    assert.ok(
      dialogCode.includes("TV terhubung, tetapi menunggu sentuhan 1x di layar TV agar suara keluar."),
      "Wajib memuat teks status saat 1 TV menunggu sentuhan",
    );
    assert.ok(
      dialogCode.includes("TV menunggu sentuhan 1x di layar TV agar suara keluar."),
      "Wajib memuat teks status multi-TV menunggu sentuhan",
    );
    assert.ok(
      dialogCode.includes("TV terhubung & izin suara browser aktif (siap berbunyi)."),
      "Wajib memuat teks status saat 1 TV siap berbunyi",
    );
    assert.ok(
      dialogCode.includes("TV terhubung & siap berbunyi."),
      "Wajib memuat teks status multi-TV siap berbunyi",
    );
    assert.ok(
      dialogCode.includes("TV terhubung — memeriksa izin suara browser TV…"),
      "Wajib memuat teks status saat izin suara TV sedang diperiksa",
    );
    assert.ok(
      dialogCode.includes("Site settings / Setelan situs") &&
        dialogCode.includes("Sound / Suara") &&
        dialogCode.includes("Allow / Izinkan"),
      "Panduan Operasional wajib memuat langkah izin permanen Site Settings -> Sound -> Allow",
    );
    assert.ok(
      dialogCode.includes("Ketuk untuk Suara TV") && !dialogCode.includes("Izinkan Suara"),
      "Panduan Operasional wajib konsisten memakai istilah 'Ketuk untuk Suara TV'",
    );
    assert.ok(
      pollingCode.includes("publicDisplayAudioStatus") &&
        pollingCode.includes("connectedCount") &&
        pollingCode.includes("readyCount") &&
        pollingCode.includes("blockedCount") &&
        pollingCode.includes("unknownCount"),
      "use-versioned-polling.ts wajib ikut memantau perubahan publicDisplayAudioStatus",
    );
  });

  await t.test("7. Kartu Bluetooth (Progressive Disclosure), Uji Suara & Panduan Operasional Terkonsolidasi", () => {
    const dialogCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/audio-config-dialog.tsx"),
      "utf-8",
    );

    const guideStart = dialogCode.indexOf('id="panduan-operasional-content"');
    assert.ok(guideStart !== -1, "Wajib memiliki blok panduan operasional #panduan-operasional-content");
    const guideCode = dialogCode.slice(guideStart);

    // 7.1 Judul & saklar Bluetooth tetap utuh, tombol panduan diringkas tanpa '(Klik untuk melihat)'
    assert.ok(
      dialogCode.includes("Bluetooth (Speaker Lokal / Cadangan)") &&
        dialogCode.includes('id="bluetooth-toggle-btn"'),
      "Kartu Bluetooth wajib menampilkan judul yang diperjelas dan menjaga ID #bluetooth-toggle-btn",
    );
    assert.ok(
      dialogCode.includes("Panduan Operasional &amp; Pengaturan Speaker") &&
        !dialogCode.includes("(Klik untuk melihat)"),
      "Label tombol panduan wajib ringkas tanpa akhiran '(Klik untuk melihat)'",
    );

    // 7.2 Seluruh teks edukatif panjang dikonsolidasikan di dalam Panduan Operasional
    assert.ok(
      guideCode.includes("Normal (Pakai TV Aula)") &&
        guideCode.includes("Cadangan (TV Bermasalah)") &&
        guideCode.includes("Speaker Bluetooth Lokal"),
      "Panduan Operasional wajib menampilkan Ringkasan 3 Skenario Cepat di bagian atas",
    );
    assert.ok(
      guideCode.includes("perangkat/browser ini saja") &&
        guideCode.includes("Smart TV / Layar Publik") &&
        guideCode.includes("Printer Portabel") &&
        guideCode.includes("Operasional → Printer Portabel") &&
        guideCode.includes("disimpan lokal di browser ini"),
      "Panduan Operasional wajib memuat pembedaan 3 penggunaan Bluetooth dan penyimpanan lokal browser",
    );
    assert.ok(
      guideCode.includes("pairing") &&
        guideCode.includes("Google Chrome atau Microsoft Edge desktop") &&
        guideCode.includes("HTTPS") &&
        guideCode.includes("termasuk kabel, USB, atau HDMI") &&
        guideCode.includes("kabel audio fisik (AUX/HDMI)") &&
        guideCode.includes("delay") &&
        guideCode.includes("speaker perangkat lokal ini"),
      "Panduan Operasional wajib mengonsolidasikan langkah pairing, keterbatasan browser/HTTPS, output non-Bluetooth, dan saran kabel fisik",
    );

    // 7.3 Detail teknis dan tombol pilih Bluetooth hanya muncul saat bluetoothToggle aktif
    assert.ok(
      dialogCode.includes("{!bluetoothToggle && (") &&
        dialogCode.includes("{bluetoothToggle && (") &&
        !dialogCode.includes("Saklar Bluetooth sedang nonaktif.") &&
        !dialogCode.includes("Nyalakan saklar Bluetooth terlebih dahulu untuk memilih perangkat output lokal."),
      "Saat Bluetooth mati tidak boleh ada teks duplikat 'Nyalakan saklar Bluetooth terlebih dahulu...'",
    );

    // 7.4 Alasan tombol nonaktif hanya untuk !isOutputSelectionSupported atau bluetoothAvailable === false
    assert.ok(
      dialogCode.includes("bluetoothAvailable === false") &&
        dialogCode.includes("isBluetoothSelectDisabled") &&
        dialogCode.includes("bluetoothDisabledReason"),
      "Tombol pilih Bluetooth wajib ikut nonaktif saat bluetoothAvailable === false dan menampilkan alasan dinamis",
    );

    // 7.5 Pemisahan feedbackScope, tampilan activeOutputLabel, isCustomOutputActive, & pengingat Audio 2
    assert.ok(
      dialogCode.includes("activeOutputLabel") &&
        dialogCode.includes("isCustomOutputActive") &&
        dialogCode.includes("getScopedFeedback(feedback, feedbackScope, 'bluetooth')") &&
        dialogCode.includes("getScopedFeedback(feedback, feedbackScope, 'test')") &&
        dialogCode.includes('role="status"') &&
        dialogCode.includes('aria-live="polite"'),
      "AudioConfigPanel wajib memisahkan tampilan feedback Bluetooth dan Uji Suara memakai feedbackScope",
    );
    assert.ok(
      dialogCode.includes("showDeskAudio && bluetoothToggle && !effectiveDeskAudio") &&
        dialogCode.includes("Audio 2 (Meja Pendaftaran) masih nonaktif") &&
        dialogCode.includes("Audio 1 (Layar Publik)"),
      "Wajib menampilkan pengingat kuning saat Bluetooth aktif tetapi Audio 2 masih nonaktif",
    );

    // 7.6 Label tombol pemutus output berbahasa Indonesia sambil menjaga ID & title
    assert.ok(
      dialogCode.includes('id="btn-disconnect-output"') &&
        dialogCode.includes('title="Kembalikan output ke sistem default"') &&
        dialogCode.includes("Putuskan Output") &&
        !dialogCode.includes("Disconnect Output"),
      "Tombol pemutus output wajib memakai label Bahasa Indonesia dengan tetap menjaga ID dan title lama",
    );

    // 7.7 Verifikasi larangan string usang / terlarang
    assert.ok(
      !dialogCode.includes("Izinkan Suara") &&
        !dialogCode.includes("Aktifkan Suara") &&
        !dialogCode.includes('id="audio-toggle-btn"'),
      "AudioConfigPanel tidak boleh mengandung frasa terlarang atau ID saklar lama",
    );

    // 7.8 Render SSR awal (saklar Bluetooth mati): ringkas 1 baris, tanpa kotak duplikat / tombol disabled
    const markup = renderToStaticMarkup(
      React.createElement(AudioConfigPanel, { variant: "page" }),
    );
    assert.ok(
      markup.includes("Bluetooth (Speaker Lokal / Cadangan)"),
      "SSR harus merender judul kartu Bluetooth yang diperjelas",
    );
    assert.ok(
      markup.includes("Nonaktif · Output saat ini:") &&
        markup.includes("Output sistem default"),
      "SSR awal wajib menampilkan 1 baris status ringkas Bluetooth dengan output aktual",
    );
    assert.ok(
      !markup.includes("Bluetooth tersedia pada sistem.") &&
        !markup.includes("Saklar Bluetooth sedang nonaktif.") &&
        !markup.includes("Nyalakan saklar Bluetooth terlebih dahulu") &&
        !markup.includes("Bawaan sistem") &&
        !markup.includes('id="btn-pilih-bluetooth"') &&
        !markup.includes('id="bluetooth-audio-feedback"') &&
        !markup.includes('id="test-audio-feedback"'),
      "SSR awal saat saklar Bluetooth mati harus menyembunyikan detail teknis, tombol disabled, dan kotak feedback kosong",
    );
    assert.ok(
      markup.includes("Periksa volume dan izin suara di speaker perangkat ini.") &&
        markup.includes('id="btn-uji-suara"'),
      "SSR awal wajib menampilkan bagian Uji Coba Audio yang ringkas dan tombol Uji Suara",
    );
    assert.ok(
      markup.includes("Panduan Operasional &amp; Pengaturan Speaker") &&
        !markup.includes("(Klik untuk melihat)"),
      "SSR awal wajib merender judul accordion Panduan Operasional tanpa '(Klik untuk melihat)'",
    );
  });

  await t.test("8. Pemisahan feedbackScope, Guard handleToggleTvAudio, dan Verifikasi DOM Interaktif", async () => {
    // 8.1 Initial state & helper getScopedFeedback
    assert.strictEqual(
      INITIAL_AUDIO_MANAGER_STATE.feedbackScope,
      "global",
      "INITIAL_AUDIO_MANAGER_STATE wajib memiliki feedbackScope default 'global'",
    );
    assert.strictEqual(
      getScopedFeedback("Suara panggilan antrean diaktifkan.", "global", "bluetooth"),
      "",
      "Pesan global tidak boleh tampil di kartu Bluetooth",
    );
    assert.strictEqual(
      getScopedFeedback("Suara panggilan antrean diaktifkan.", "global", "test"),
      "",
      "Pesan global tidak boleh tampil di area Uji Suara",
    );
    assert.strictEqual(
      getScopedFeedback("Playback uji berhasil diputar.", "test", "bluetooth"),
      "",
      "Pesan Uji Suara tidak boleh tampil di kartu Bluetooth",
    );
    assert.strictEqual(
      getScopedFeedback("Playback uji berhasil diputar.", "test", "test"),
      "Playback uji berhasil diputar.",
      "Pesan Uji Suara wajib tampil di area Uji Suara",
    );
    assert.strictEqual(
      getScopedFeedback("Perangkat terputus.", "bluetooth", "bluetooth"),
      "Perangkat terputus.",
      "Pesan Bluetooth wajib tampil di kartu Bluetooth",
    );
    assert.strictEqual(
      getScopedFeedback("Perangkat terputus.", "bluetooth", "test"),
      "",
      "Pesan Bluetooth tidak boleh tampil di area Uji Suara",
    );
    assert.strictEqual(
      getScopedFeedback("Panggilan antrean A001 selesai diputar.", "call", "bluetooth"),
      "",
      "Pesan panggilan antrean tidak boleh nyasar ke kartu Bluetooth",
    );
    assert.strictEqual(
      getScopedFeedback("Pesan tanpa scope.", undefined, "bluetooth"),
      "",
      "Pesan tanpa scope tidak boleh tampil di kartu Bluetooth",
    );

    // 8.2 Guard handleToggleTvAudio tidak memicu aktivasi ulang master lokal saat mematikan Audio 1
    assert.strictEqual(
      shouldSyncMasterAudioOnTvToggle({
        nextState: false,
        isMasterAudioEnabled: false,
        result: { ok: true, isAudioMasterEnabled: true },
      }),
      false,
      "Mematikan Audio 1 tidak boleh memicu setMasterAudioLocalState(true)",
    );
    assert.strictEqual(
      shouldSyncMasterAudioOnTvToggle({
        nextState: false,
        isMasterAudioEnabled: true,
        result: { ok: true, isAudioMasterEnabled: true },
      }),
      false,
      "Mematikan Audio 1 saat master sudah true tidak boleh memicu setMasterAudioLocalState(true)",
    );
    assert.strictEqual(
      shouldSyncMasterAudioOnTvToggle({
        nextState: true,
        isMasterAudioEnabled: true,
        result: { ok: true, isAudioMasterEnabled: true },
      }),
      false,
      "Menyalakan Audio 1 saat master lokal sudah true tidak boleh memicu aktivasi ulang master lokal",
    );
    assert.strictEqual(
      shouldSyncMasterAudioOnTvToggle({
        nextState: true,
        isMasterAudioEnabled: false,
        result: { ok: false, isAudioMasterEnabled: true },
      }),
      false,
      "Jika request ke server gagal, master lokal tidak boleh diaktifkan",
    );
    assert.strictEqual(
      shouldSyncMasterAudioOnTvToggle({
        nextState: true,
        isMasterAudioEnabled: false,
        result: { ok: true, isAudioMasterEnabled: false },
      }),
      false,
      "Jika server mengembalikan master false, master lokal tidak boleh diaktifkan",
    );
    assert.strictEqual(
      shouldSyncMasterAudioOnTvToggle({
        nextState: true,
        isMasterAudioEnabled: false,
        result: { ok: true, isAudioMasterEnabled: true },
      }),
      true,
      "Hanya saat menyalakan Audio 1 dari kondisi master lokal false dan server konfirmasi true",
    );

    // 8.3 Penandaan feedbackScope pada setiap sumber di AudioManager
    const origUrlDesc = Object.getOwnPropertyDescriptor(globalThis, "URL");
    const mockURL = {
      ...globalThis.URL,
      createObjectURL: () => "blob:mock-test-tone",
      revokeObjectURL: () => {},
    };
    Object.defineProperty(globalThis, "URL", {
      value: mockURL,
      configurable: true,
      writable: true,
    });

    const manager = getAudioManager();
    try {
      manager.setAudioEnabled(true);
      assert.strictEqual(manager.getState().feedbackScope, "global");
      assert.strictEqual(manager.getState().feedback, "Suara panggilan antrean diaktifkan.");

      manager.setBluetoothToggle(false);
      await manager.chooseBluetoothOutput();
      assert.strictEqual(manager.getState().feedbackScope, "bluetooth");

      await manager.handleOutputLost("Perangkat Bluetooth terputus.");
      assert.strictEqual(manager.getState().feedbackScope, "bluetooth");

      await manager.disconnectOutput();
      assert.strictEqual(manager.getState().feedbackScope, "bluetooth");

      await manager.testAudio();
      assert.strictEqual(manager.getState().feedbackScope, "test");

      manager.setAudioEnabled(false);
      assert.strictEqual(manager.getState().feedbackScope, "global");
      await manager.enqueueCall("KLUSTER_2", "A001");
      assert.strictEqual(manager.getState().feedbackScope, "call");
      await manager.recallQueueAudio("KLUSTER_2", "A001");
      assert.strictEqual(manager.getState().feedbackScope, "call");

      // 8.4 Uji render DOM interaktif (jsdom + createRoot) untuk pemisahan feedback & progressive disclosure
      const dom = new JSDOM("<!doctype html><html><body><div id=\"root\"></div></body></html>", {
        url: "https://localhost:3000/meja-pendaftaran/operasional/audio",
      });
      const prevWindow = (globalThis as any).window;
      const prevDocument = (globalThis as any).document;
      const prevNavigator = (globalThis as any).navigator;
      const prevFetch = (globalThis as any).fetch;
      const prevEvent = (globalThis as any).Event;
      const prevCustomEvent = (globalThis as any).CustomEvent;
      const prevActEnv = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

      (globalThis as any).window = dom.window;
      (globalThis as any).document = dom.window.document;
      (globalThis as any).Event = dom.window.Event;
      (globalThis as any).CustomEvent = dom.window.CustomEvent;
      Object.defineProperty(globalThis, "navigator", {
        value: dom.window.navigator,
        configurable: true,
        writable: true,
      });
      (globalThis as any).fetch = async () => ({
        ok: true,
        json: async () => ({ isAudioMasterEnabled: true, isTvAudioEnabled: true }),
      });
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

      const container = dom.window.document.getElementById("root")!;
      const root = createRoot(container);

      try {
        setDeskAudioEnabled(false);
        setMasterAudioLocalState(true, { skipChildReset: true });
        manager.setBluetoothToggle(false);

        await act(async () => {
          root.render(React.createElement(AudioConfigPanel, { variant: "page" }));
        });

        // Bluetooth OFF: tombol pilih tidak dirender
        assert.strictEqual(container.querySelector("#btn-pilih-bluetooth"), null);
        assert.strictEqual(container.querySelector("#bluetooth-audio-feedback"), null);

        // Nyalakan saklar Bluetooth + set feedback global
        await act(async () => {
          manager.setBluetoothToggle(true);
          manager.setAudioEnabled(true);
        });

        assert.ok(container.querySelector("#btn-pilih-bluetooth"), "Tombol pilih Bluetooth tampil saat saklar aktif");
        assert.ok(
          container.textContent?.includes("Audio 2 (Meja Pendaftaran) masih nonaktif"),
          "Pengingat kuning Audio 2 nonaktif wajib tampil saat Bluetooth aktif dan Audio 2 mati",
        );
        assert.strictEqual(
          container.querySelector("#bluetooth-audio-feedback"),
          null,
          "Pesan global 'Suara panggilan antrean diaktifkan.' tidak boleh tampil di kartu Bluetooth",
        );
        assert.strictEqual(
          container.querySelector("#test-audio-feedback"),
          null,
          "Pesan global tidak boleh tampil di bagian Uji Coba Audio",
        );

        // Picu Uji Suara -> hanya tampil di #test-audio-feedback
        await act(async () => {
          await manager.testAudio();
        });
        assert.strictEqual(
          container.querySelector("#bluetooth-audio-feedback"),
          null,
          "Hasil Uji Suara tidak boleh tampil di dalam kartu Bluetooth",
        );
        assert.ok(
          container.querySelector("#test-audio-feedback")?.textContent?.includes("Playback uji berhasil"),
          "Hasil Uji Suara wajib tampil tepat di bagian Uji Coba Audio",
        );

        // Picu event Bluetooth terputus -> hanya tampil di #bluetooth-audio-feedback
        await act(async () => {
          await manager.handleOutputLost("Perangkat Bluetooth terputus.");
        });
        assert.ok(
          container.querySelector("#bluetooth-audio-feedback")?.textContent?.includes("Perangkat Bluetooth terputus."),
          "Pesan perangkat Bluetooth terputus wajib tampil di kartu Bluetooth",
        );
        assert.strictEqual(
          container.querySelector("#test-audio-feedback"),
          null,
          "Pesan Bluetooth tidak boleh tampil di bagian Uji Coba Audio",
        );
      } finally {
        await act(async () => {
          root.unmount();
        });
        dom.window.close();
        (globalThis as any).window = prevWindow;
        (globalThis as any).document = prevDocument;
        (globalThis as any).Event = prevEvent;
        (globalThis as any).CustomEvent = prevCustomEvent;
        Object.defineProperty(globalThis, "navigator", {
          value: prevNavigator,
          configurable: true,
          writable: true,
        });
        (globalThis as any).fetch = prevFetch;
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = prevActEnv;
      }
    } finally {
      manager.setBluetoothToggle(false);
      manager.setAudioEnabled(true);
      if (origUrlDesc) Object.defineProperty(globalThis, "URL", origUrlDesc);
    }
  });
});
