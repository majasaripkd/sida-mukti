/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
(globalThis as any).React = React;
import { renderToStaticMarkup } from "react-dom/server";

import {
  TV_AUDIO_STORAGE_KEY,
  setTvAudioEnabled,
} from "../src/hooks/use-tv-audio";
import {
  DESK_AUDIO_STORAGE_KEY,
  setDeskAudioEnabled,
} from "../src/hooks/use-desk-audio";
import { setMasterAudioLocalState } from "../src/hooks/use-master-audio";
import { AudioConfigPanel } from "../src/components/queue/audio-config-dialog";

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

  await t.test("7. Kartu Bluetooth & Panduan Operasional — Ruang lingkup lokal, alasan nonaktif, status output & umpan balik, pengingat Audio 2", () => {
    const dialogCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/audio-config-dialog.tsx"),
      "utf-8",
    );

    // 7.1 Judul & penjelasan ruang lingkup lokal Bluetooth
    assert.ok(
      dialogCode.includes("Bluetooth (Speaker Lokal / Cadangan)") &&
        dialogCode.includes('id="bluetooth-toggle-btn"'),
      "Kartu Bluetooth wajib menampilkan judul yang diperjelas dan menjaga ID #bluetooth-toggle-btn",
    );
    assert.ok(
      dialogCode.includes("perangkat/browser ini saja") &&
        dialogCode.includes("Smart TV / Layar Publik") &&
        dialogCode.includes("Printer Portabel") &&
        dialogCode.includes("disimpan lokal di browser ini"),
      "Deskripsi Bluetooth wajib menjelaskan ruang lingkup lokal dan membedakannya dari TV serta Printer Portabel",
    );

    // 7.2 Kotak status saat saklar mati tidak membingungkan
    assert.ok(
      dialogCode.includes("if (!bluetoothToggle)") &&
        dialogCode.includes("Saklar Bluetooth sedang nonaktif."),
      "Saat saklar Bluetooth mati, status wajib tampil netral dan meminta saklar dinyalakan terlebih dahulu",
    );

    // 7.3 Alasan tombol nonaktif & kondisi bluetoothAvailable === false
    assert.ok(
      dialogCode.includes("bluetoothAvailable === false") &&
        dialogCode.includes("isBluetoothSelectDisabled") &&
        dialogCode.includes("bluetoothDisabledReason"),
      "Tombol pilih Bluetooth wajib ikut nonaktif saat bluetoothAvailable === false dan menampilkan alasan dinamis di dalam kartu",
    );
    assert.ok(
      dialogCode.includes("Google Chrome atau Microsoft Edge desktop") &&
        dialogCode.includes("HTTPS") &&
        dialogCode.includes("termasuk kabel, USB, atau HDMI"),
      "Kartu Bluetooth wajib memuat catatan keterbatasan browser/HTTPS serta kemungkinan output non-Bluetooth",
    );

    // 7.4 Tampilan activeOutputLabel, isCustomOutputActive, dan feedback aksesibel
    assert.ok(
      dialogCode.includes("activeOutputLabel") &&
        dialogCode.includes("isCustomOutputActive") &&
        dialogCode.includes("feedbackText") &&
        dialogCode.includes('role="status"') &&
        dialogCode.includes('aria-live="polite"'),
      "AudioConfigPanel wajib menampilkan activeOutputLabel, status isCustomOutputActive, dan feedback aksesibel",
    );

    // 7.5 Pengingat saat Bluetooth aktif tetapi Audio 2 masih nonaktif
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

    // 7.7 Konsolidasi catatan Bluetooth di Panduan Operasional
    assert.ok(
      dialogCode.includes("pairing") &&
        dialogCode.includes("Operasional → Printer Portabel") &&
        dialogCode.includes("kabel audio fisik (AUX/HDMI)") &&
        dialogCode.includes("delay"),
      "Panduan Operasional wajib mengonsolidasikan langkah pairing, pembedaan 3 Bluetooth, dan saran kabel fisik",
    );

    // 7.8 Verifikasi larangan string usang / terlarang
    assert.ok(
      !dialogCode.includes("Izinkan Suara") &&
        !dialogCode.includes("Aktifkan Suara") &&
        !dialogCode.includes('id="audio-toggle-btn"'),
      "AudioConfigPanel tidak boleh mengandung frasa terlarang atau ID saklar lama",
    );

    // 7.9 Render SSR awal (saklar Bluetooth mati): status netral tampil, tidak menampilkan 'Bluetooth tersedia pada sistem.'
    const markup = renderToStaticMarkup(
      React.createElement(AudioConfigPanel, { variant: "page" }),
    );
    assert.ok(
      markup.includes("Bluetooth (Speaker Lokal / Cadangan)"),
      "SSR harus merender judul kartu Bluetooth yang diperjelas",
    );
    assert.ok(
      markup.includes("Saklar Bluetooth sedang nonaktif.") &&
        !markup.includes("Bluetooth tersedia pada sistem."),
      "SSR awal saat saklar Bluetooth mati tidak boleh menampilkan kotak 'Bluetooth tersedia pada sistem.'",
    );
    assert.ok(
      markup.includes("Output sistem default") &&
        markup.includes("Bawaan sistem"),
      "SSR awal wajib menampilkan label output default sistem",
    );
    assert.ok(
      markup.includes("Nyalakan saklar Bluetooth terlebih dahulu untuk memilih perangkat output lokal."),
      "SSR awal wajib menampilkan teks alasan tombol pilih Bluetooth nonaktif secara langsung",
    );
    assert.ok(
      markup.includes('id="btn-pilih-bluetooth"') && markup.includes('disabled=""'),
      "SSR awal wajib menonaktifkan tombol pilih Bluetooth saat saklar mati",
    );
  });
});
