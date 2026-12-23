/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as any).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import {
  CollapsibleStatSection,
  resolveStorageKey,
  getSavedStatSectionState,
} from "../src/components/queue/collapsible-stat-section";

test("CollapsibleStatSection - Komponen Reusable Toggle Stat Cards", async (t) => {
  await t.test("Default state: Terbuka (isOpen = true) dengan teks 'Sembunyikan Ringkasan' dan A11y attributes lengkap", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        CollapsibleStatSection,
        null,
        React.createElement("div", { id: "test-card-content" }, "Isi Kartu Statistik")
      )
    );

    // 1. Tombol toggle ID & A11y
    assert.ok(
      markup.includes('id="btn-toggle-stat-cards"'),
      "Tombol harus memiliki id 'btn-toggle-stat-cards'"
    );
    assert.ok(
      markup.includes('aria-expanded="true"'),
      "Tombol default harus memiliki aria-expanded='true'"
    );
    assert.ok(
      markup.includes('aria-controls="operational-stat-cards-section"'),
      "Tombol harus memiliki aria-controls='operational-stat-cards-section'"
    );

    // 2. Aksesibilitas ikon-only (tanpa teks tombol terbuka)
    assert.ok(
      markup.includes('aria-label="Sembunyikan Ringkasan"'),
      "Saat terbuka harus memiliki aria-label 'Sembunyikan Ringkasan'"
    );
    assert.ok(
      markup.includes('title="Sembunyikan Ringkasan"'),
      "Saat terbuka harus memiliki title tooltip 'Sembunyikan Ringkasan'"
    );
    assert.ok(
      !markup.includes("<span>Sembunyikan Ringkasan</span>"),
      "Tidak boleh ada teks visual 'Sembunyikan Ringkasan' di tombol (hanya dropdown icon)"
    );

    // 3. Kontainer seksi statistik
    assert.ok(
      markup.includes('id="operational-stat-cards-section"'),
      "Kontainer harus memiliki id 'operational-stat-cards-section'"
    );
    assert.ok(
      markup.includes('aria-hidden="false"'),
      "Kontainer terbuka harus memiliki aria-hidden='false'"
    );
    assert.ok(
      markup.includes("grid-rows-[1fr]"),
      "Kontainer terbuka harus memiliki kelas grid-rows-[1fr]"
    );
    assert.ok(
      markup.includes("opacity-100"),
      "Kontainer terbuka harus memiliki kelas opacity-100"
    );

    // 4. Isi children tetap utuh
    assert.ok(
      markup.includes('id="test-card-content"'),
      "Konten kartu statistik children harus ter-render utuh"
    );
    assert.ok(
      markup.includes("Isi Kartu Statistik"),
      "Teks children harus ter-render"
    );
  });

  await t.test("Closed state: Tertutup (defaultOpen = false) dengan ikon dropdown tertutup dan A11y", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        CollapsibleStatSection,
        { defaultOpen: false },
        React.createElement("div", { id: "test-card-content" }, "Isi Kartu Statistik")
      )
    );

    // 1. A11y aria-expanded false
    assert.ok(
      markup.includes('aria-expanded="false"'),
      "Tombol saat tertutup harus memiliki aria-expanded='false'"
    );

    // 2. Aksesibilitas ikon-only (tanpa teks tombol tertutup)
    assert.ok(
      markup.includes('aria-label="Tampilkan Ringkasan"'),
      "Saat tertutup harus memiliki aria-label 'Tampilkan Ringkasan'"
    );
    assert.ok(
      markup.includes('title="Tampilkan Ringkasan"'),
      "Saat tertutup harus memiliki title tooltip 'Tampilkan Ringkasan'"
    );
    assert.ok(
      !markup.includes("<span>Tampilkan Ringkasan</span>"),
      "Tidak boleh ada teks visual 'Tampilkan Ringkasan' di tombol (hanya dropdown icon)"
    );

    // 3. Kontainer seksi statistik
    assert.ok(
      markup.includes('aria-hidden="true"'),
      "Kontainer tertutup harus memiliki aria-hidden='true'"
    );
    assert.ok(
      markup.includes("grid-rows-[0fr]"),
      "Kontainer tertutup harus memiliki kelas grid-rows-[0fr]"
    );
    assert.ok(
      markup.includes("opacity-0"),
      "Kontainer tertutup harus memiliki kelas opacity-0"
    );
    assert.ok(
      markup.includes("pointer-events-none"),
      "Kontainer tertutup harus memiliki kelas pointer-events-none"
    );
  });

  await t.test("Dashboard integration: 4 file dashboard membungkus stat card dengan CollapsibleStatSection", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");

    const pendaftaranCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/queue-dashboard-sync.tsx"),
      "utf-8"
    );
    const k2Code = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/kluster-dua-dashboard-sync.tsx"),
      "utf-8"
    );
    const k3Code = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/kluster-tiga-dashboard-sync.tsx"),
      "utf-8"
    );
    const bidanCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/bidan/dashboard/bidan-dashboard-container.tsx"),
      "utf-8"
    );

    // 1. Dashboard Meja Pendaftaran
    assert.ok(
      pendaftaranCode.includes("CollapsibleStatSection"),
      "queue-dashboard-sync.tsx wajib mengimpor CollapsibleStatSection"
    );
    assert.ok(
      pendaftaranCode.includes("<CollapsibleStatSection>") &&
        pendaftaranCode.includes("<PendaftaranStatCards") &&
        pendaftaranCode.includes("</CollapsibleStatSection>"),
      "queue-dashboard-sync.tsx wajib membungkus PendaftaranStatCards dengan CollapsibleStatSection"
    );

    // 2. Dashboard Meja Kluster 2
    assert.ok(
      k2Code.includes("CollapsibleStatSection"),
      "kluster-dua-dashboard-sync.tsx wajib mengimpor CollapsibleStatSection"
    );
    assert.ok(
      k2Code.includes("<CollapsibleStatSection>") &&
        k2Code.includes("<KlusterDuaStatCards") &&
        k2Code.includes("</CollapsibleStatSection>"),
      "kluster-dua-dashboard-sync.tsx wajib membungkus KlusterDuaStatCards dengan CollapsibleStatSection"
    );

    // 3. Dashboard Meja Kluster 3
    assert.ok(
      k3Code.includes("CollapsibleStatSection"),
      "kluster-tiga-dashboard-sync.tsx wajib mengimpor CollapsibleStatSection"
    );
    assert.ok(
      k3Code.includes("<CollapsibleStatSection>") &&
        k3Code.includes("<KlusterTigaStatCards") &&
        k3Code.includes("</CollapsibleStatSection>"),
      "kluster-tiga-dashboard-sync.tsx wajib membungkus KlusterTigaStatCards dengan CollapsibleStatSection"
    );

    // 4. Dashboard Bidan
    assert.ok(
      bidanCode.includes("CollapsibleStatSection"),
      "bidan-dashboard-container.tsx wajib mengimpor CollapsibleStatSection"
    );
    assert.ok(
      bidanCode.includes("<CollapsibleStatSection>") &&
        bidanCode.includes("<BidanStatCards") &&
        bidanCode.includes("</CollapsibleStatSection>"),
      "bidan-dashboard-container.tsx wajib membungkus BidanStatCards dengan CollapsibleStatSection"
    );
  });

  await t.test("Header alignment: MenuPage menyediakan slot portal toggle rata kanan yang tersembunyi saat kosong", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");

    const menuPageCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/menu-page.tsx"),
      "utf-8"
    );

    assert.ok(
      menuPageCode.includes('id="dashboard-header-toggle-portal"'),
      "MenuPage wajib memuat target portal id='dashboard-header-toggle-portal'"
    );
    assert.ok(
      menuPageCode.includes("justify-end"),
      "MenuPage wajib meratakan tombol toggle stat cards di sebelah kanan (justify-end)"
    );
    assert.ok(
      menuPageCode.includes("empty:hidden"),
      "Slot portal wajib menggunakan empty:hidden agar tidak menyisakan baris kosong di halaman selain Dashboard"
    );
  });

  await t.test("resolveStorageKey: Resolusi kunci storage otomatis per kluster & rute", () => {
    // 1. Meja Kluster 2 tanpa notifikasi dan dengan notifikasi
    assert.equal(
      resolveStorageKey(undefined, "/meja-kluster-2/dashboard"),
      "stat_cards_open_kluster_2"
    );
    assert.equal(
      resolveStorageKey(undefined, "/meja-kluster-2/dashboard?notifikasi=referensi-tidak-tersedia"),
      "stat_cards_open_kluster_2"
    );

    // 2. Meja Kluster 3 tanpa notifikasi dan dengan notifikasi
    assert.equal(
      resolveStorageKey(undefined, "/meja-kluster-3/dashboard"),
      "stat_cards_open_kluster_3"
    );
    assert.equal(
      resolveStorageKey(undefined, "/meja-kluster-3/dashboard?notifikasi=referensi-tidak-tersedia"),
      "stat_cards_open_kluster_3"
    );

    // 3. Meja Pendaftaran dan Bidan
    assert.equal(
      resolveStorageKey(undefined, "/meja-pendaftaran/dashboard"),
      "stat_cards_open_pendaftaran"
    );
    assert.equal(
      resolveStorageKey(undefined, "/bidan/dashboard"),
      "stat_cards_open_bidan"
    );

    // 4. Custom storageKey override
    assert.equal(
      resolveStorageKey("custom_storage_key", "/meja-kluster-2/dashboard"),
      "custom_storage_key"
    );
  });

  await t.test("State persistence: Membaca status tersimpan dari localStorage di lingkungan browser", () => {
    // Setup mock browser environment (window & localStorage)
    const store: Record<string, string> = {
      stat_cards_open_kluster_2: "false",
      stat_cards_open_kluster_3: "false",
    };

    (globalThis as any).window = {
      location: {
        pathname: "/meja-kluster-2/dashboard",
      },
      localStorage: {
        getItem: (key: string) => store[key] ?? null,
        setItem: (key: string, val: string) => {
          store[key] = val;
        },
        removeItem: (key: string) => {
          delete store[key];
        },
      },
    };
    (globalThis as any).localStorage = (globalThis as any).window.localStorage;

    try {
      // 1. Validasi getSavedStatSectionState membaca 'false' saat kartu disembunyikan
      assert.strictEqual(
        getSavedStatSectionState("stat_cards_open_kluster_2", true),
        false,
        "Harus membaca status tersimpan 'false' dari localStorage"
      );

      // 2. Validasi getSavedStatSectionState membaca 'true' saat kartu terbuka
      store.stat_cards_open_kluster_2 = "true";
      assert.strictEqual(
        getSavedStatSectionState("stat_cards_open_kluster_2", false),
        true,
        "Harus membaca status tersimpan 'true' dari localStorage"
      );

      // 3. Fallback jika key tidak ditemukan di storage
      assert.strictEqual(
        getSavedStatSectionState("key_tidak_ada", true),
        true,
        "Harus mengembalikan fallback true jika key belum ada di storage"
      );
      assert.strictEqual(
        getSavedStatSectionState("key_tidak_ada", false),
        false,
        "Harus mengembalikan fallback false jika key belum ada di storage"
      );

      // 4. SSR Render stability: renderToStaticMarkup identik dengan server HTML (mencegah hydration mismatch)
      const markupK2 = renderToStaticMarkup(
        React.createElement(
          CollapsibleStatSection,
          null,
          React.createElement("div", { id: "test-k2" }, "Isi K2")
        )
      );

      assert.ok(
        markupK2.includes('aria-expanded="true"'),
        "SSR default harus selalu konsisten terbuka (aria-expanded='true') untuk sinkronisasi hydration"
      );
      assert.ok(
        markupK2.includes("grid-rows-[1fr]"),
        "SSR default harus memiliki kelas grid-rows-[1fr]"
      );
    } finally {
      // Bersihkan mock browser global
      delete (globalThis as any).window;
      delete (globalThis as any).localStorage;
    }
  });

  await t.test("Zero-flicker on browser refresh: Inline pre-hydration script & disabled initial transition", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        CollapsibleStatSection,
        { storageKey: "stat_cards_open_kluster_2" },
        React.createElement("div", { id: "test-card" }, "Kartu")
      )
    );

    // 1. Script inline pre-hydration disematkan untuk meredam kedipan saat refresh
    assert.ok(
      markup.includes('localStorage.getItem(k)==="false"'),
      "Wajib memuat inline pre-hydration script untuk collapse sebelum browser paint"
    );

    // 2. Transisi dinonaktifkan pada initial render agar tidak terjadi animasi 300ms saat reload
    assert.ok(
      !markup.includes("transition-all duration-300"),
      "Initial SSR markup tidak boleh menyertakan kelas transition-all agar tidak ada kedipan animasi saat refresh"
    );
  });
});


