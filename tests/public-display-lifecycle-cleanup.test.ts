/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import "./safety-sensor";

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
// @ts-expect-error jsdom does not bundle TypeScript declaration files
import { JSDOM } from "jsdom";

(globalThis as unknown as { React: typeof React }).React = React;

test("Public Queue Display — Manajemen Siklus Hidup Pairing, Timeout Otomatis & Pembersihan Riwayat", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    createPublicDisplayPairing,
    listPublicDisplayPairings,
    expireDisplaySessions,
    clearExpiredPublicDisplayPairings,
    revokePublicDisplay,
    getPublicDisplayQueueSnapshot,
    PAIRING_TIMEOUT_MS
  } = await import("../src/server/public-display");

  const createdTestIds: string[] = [];

  t.after(async () => {
    // Pastikan seluruh data tiruan pengujian dibersihkan dari basis data pengujian
    if (createdTestIds.length > 0) {
      await prisma.sesi_public_display.deleteMany({
        where: { id: { in: createdTestIds } }
      });
      await prisma.public_display.deleteMany({
        where: { display_id: { in: createdTestIds } }
      });
    }
  });

  await t.test("1. BATAS KEDALUWARSA OTOMATIS (TIMEOUT PAIRING)", async () => {
    // 1.1 Verifikasi konstanta TTL pairing berada dalam rentang wajar 15-30 menit (maks 1 jam)
    assert.ok(PAIRING_TIMEOUT_MS >= 15 * 60 * 1000, "TTL pairing minimal 15 menit");
    assert.ok(PAIRING_TIMEOUT_MS <= 60 * 60 * 1000, "TTL pairing maksimal 60 menit");

    // 1.2 Buat dua sesi pairing: satu akan disimulasikan timeout, satu lagi baru dibuat
    const stalePairing = await createPublicDisplayPairing("KLUSTER_2");
    const freshPairing = await createPublicDisplayPairing("KLUSTER_3");
    createdTestIds.push(stalePairing.displayId, freshPairing.displayId);

    // Simulasikan stalePairing telah dibuat 35 menit yang lalu (melebihi TTL)
    const thirtyFiveMinutesAgo = new Date(Date.now() - 35 * 60 * 1000);
    await prisma.sesi_public_display.update({
      where: { id: stalePairing.displayId },
      data: { dibuat_pada: thirtyFiveMinutesAgo }
    });

    // 1.3 Jalankan expireDisplaySessions
    await expireDisplaySessions();

    // 1.4 Verifikasi status sesi pada database
    const staleSession = await prisma.sesi_public_display.findUnique({
      where: { id: stalePairing.displayId }
    });
    const freshSession = await prisma.sesi_public_display.findUnique({
      where: { id: freshPairing.displayId }
    });

    assert.equal(
      staleSession?.status,
      "EXPIRED",
      "Sesi pairing yang menggantung melebihi TTL wajib otomatis menjadi EXPIRED"
    );
    assert.equal(
      staleSession?.credential_hash,
      null,
      "Credential hash sesi expired harus di-nullkan untuk keamanan"
    );

    assert.equal(
      freshSession?.status,
      "PAIRING",
      "Sesi pairing yang baru dibuat harus tetap berstatus PAIRING"
    );

    // 1.5 Verifikasi entitas public_display untuk sesi yang expired disetel TIDAK_AKTIF
    const staleDisplayEntity = await prisma.public_display.findUnique({
      where: { display_id: stalePairing.displayId }
    });
    assert.equal(
      staleDisplayEntity?.status_display,
      "TIDAK_AKTIF",
      "Status public_display untuk pairing yang kedaluwarsa harus TIDAK_AKTIF"
    );

    // 1.6 Buat sesi pairing lain yang melewati batas waktu TTL tanpa menjalankan expireDisplaySessions terlebih dahulu
    const unverifiedPairing = await createPublicDisplayPairing("KLUSTER_2_AND_3");
    createdTestIds.push(unverifiedPairing.displayId);
    await prisma.sesi_public_display.update({
      where: { id: unverifiedPairing.displayId },
      data: { dibuat_pada: thirtyFiveMinutesAgo }
    });

    // Upaya koneksi pertama kali dengan tiket kedaluwarsa langsung dideteksi isExpired dan melempar error "expired"
    await assert.rejects(
      async () => {
        await getPublicDisplayQueueSnapshot({
          credential: unverifiedPairing.credential,
          displayId: unverifiedPairing.displayId
        });
      },
      (err: any) => err.reason === "expired" || err.message.includes("expired"),
      "Koneksi dari TV dengan sesi pairing yang melewati TTL wajib ditolak dengan status expired"
    );

    // 1.7 Sesi yang sudah kedaluwarsa dan dinonaktifkan (TIDAK_AKTIF) ditolak dengan aman
    await assert.rejects(
      async () => {
        await getPublicDisplayQueueSnapshot({
          credential: stalePairing.credential,
          displayId: stalePairing.displayId
        });
      },
      (err: any) =>
        err.reason === "disconnected" ||
        err.reason === "expired" ||
        err.message.includes("disconnected") ||
        err.message.includes("expired"),
      "Koneksi dari TV dengan sesi pairing yang sudah tidak aktif/expired harus ditolak"
    );
  });

  await t.test("2. FITUR PEMBERSIHAN RIWAYAT EXPIRED (PER ITEM & BULK)", async () => {
    // 2.1 Buat sesi uji dan jadikan EXPIRED
    const expiredItemA = await createPublicDisplayPairing("KLUSTER_2");
    const expiredItemB = await createPublicDisplayPairing("KLUSTER_3");
    const activeItem = await createPublicDisplayPairing("KLUSTER_2_AND_3");
    createdTestIds.push(expiredItemA.displayId, expiredItemB.displayId, activeItem.displayId);

    await revokePublicDisplay(expiredItemA.displayId);
    await revokePublicDisplay(expiredItemB.displayId);

    // Verifikasi kedua item berstatus EXPIRED dan activeItem berstatus PAIRING
    const listBefore = await listPublicDisplayPairings();
    const itemAFound = listBefore.find((p) => p.displayId === expiredItemA.displayId);
    const itemBFound = listBefore.find((p) => p.displayId === expiredItemB.displayId);
    const activeFound = listBefore.find((p) => p.displayId === activeItem.displayId);

    assert.equal(itemAFound?.status, "EXPIRED");
    assert.equal(itemBFound?.status, "EXPIRED");
    assert.equal(activeFound?.status, "PAIRING");

    // 2.2 Uji penghapusan riwayat per item: hapus expiredItemA saja
    const singleResult = await clearExpiredPublicDisplayPairings(expiredItemA.displayId);
    assert.equal(singleResult.deletedCount, 1, "Satu item expired harus terhapus");

    const listAfterSingle = await listPublicDisplayPairings();
    assert.equal(
      listAfterSingle.some((p) => p.displayId === expiredItemA.displayId),
      false,
      "Item A yang sudah dihapus tidak boleh muncul di daftar"
    );
    assert.equal(
      listAfterSingle.some((p) => p.displayId === expiredItemB.displayId),
      true,
      "Item B yang belum dihapus harus tetap ada"
    );

    // Verifikasi entitas public_display untuk Item A juga terhapus
    const entityA = await prisma.public_display.findUnique({
      where: { display_id: expiredItemA.displayId }
    });
    assert.equal(entityA, null, "Entitas public_display Item A harus terhapus bersih");

    // 2.3 Uji pembersihan seluruh riwayat expired (bulk clean)
    const bulkResult = await clearExpiredPublicDisplayPairings();
    assert.ok(bulkResult.deletedCount >= 1, "Pembersihan massal harus menghapus item expired yang tersisa");

    const listAfterBulk = await listPublicDisplayPairings();
    assert.equal(
      listAfterBulk.some((p) => p.displayId === expiredItemB.displayId),
      false,
      "Item B harus terhapus setelah pembersihan massal"
    );
    assert.equal(
      listAfterBulk.some((p) => p.displayId === activeItem.displayId),
      true,
      "Sesi yang aktif (PAIRING) tidak boleh terhapus oleh pembersihan riwayat expired"
    );

    // 2.4 Memanggil pembersihan ketika tidak ada item expired mengembalikan deletedCount: 0 secara aman
    const emptyResult = await clearExpiredPublicDisplayPairings();
    assert.equal(emptyResult.deletedCount, 0, "Pembersihan aman saat tidak ada sesi expired");
  });

  await t.test("3. VERIFIKASI RUTE API PEMBERSIHAN RIWAYAT PAIRING", () => {
    const pairingsRoutePath = path.resolve(
      __dirname,
      "../src/app/api/v1/public-display/pairings/route.ts"
    );
    assert.ok(fs.existsSync(pairingsRoutePath), "File pairings/route.ts harus ada");
    const pairingsRouteContent = fs.readFileSync(pairingsRoutePath, "utf-8");

    // Memiliki metode DELETE untuk pembersihan riwayat
    assert.ok(
      pairingsRouteContent.includes("export async function DELETE"),
      "Route pairings/route.ts wajib menyediakan handler DELETE"
    );
    assert.ok(
      pairingsRouteContent.includes("clearExpiredPublicDisplayPairings"),
      "Handler DELETE wajib memanggil clearExpiredPublicDisplayPairings"
    );

    const dynamicRoutePath = path.resolve(
      __dirname,
      "../src/app/api/v1/public-display/pairings/[displayId]/route.ts"
    );
    assert.ok(fs.existsSync(dynamicRoutePath), "File pairings/[displayId]/route.ts harus ada");
    const dynamicRouteContent = fs.readFileSync(dynamicRoutePath, "utf-8");

    // Menangani sesi expired secara aman
    assert.ok(
      dynamicRouteContent.includes("clearExpiredPublicDisplayPairings"),
      "Route pairings/[displayId] wajib menangani pembersihan sesi expired"
    );
  });

  await t.test("4. VERIFIKASI TATA LETAK & TOMBOL UI DIALOG KONEKSI LAYAR PUBLIK", () => {
    const dialogPath = path.resolve(
      __dirname,
      "../src/components/pendaftaran/public-display-dialog.tsx"
    );
    assert.ok(fs.existsSync(dialogPath), "File public-display-dialog.tsx harus ada");
    const dialogContent = fs.readFileSync(dialogPath, "utf-8");

    // 4.1 Tombol "Hapus Riwayat Pairing" harus ada
    assert.ok(
      dialogContent.includes("Hapus Riwayat Pairing"),
      "Dialog wajib menyediakan tombol bernama 'Hapus Riwayat Pairing'"
    );

    // 4.2 Tombol berada di sebelah kanan "Buat Pairing Baru"
    const createBtnIndex = dialogContent.indexOf("Buat Pairing Baru");
    const deleteBtnIndex = dialogContent.indexOf("Hapus Riwayat Pairing");
    assert.ok(createBtnIndex !== -1, "Tombol 'Buat Pairing Baru' harus ada");
    assert.ok(deleteBtnIndex !== -1, "Tombol 'Hapus Riwayat Pairing' harus ada");
    assert.ok(
      deleteBtnIndex > createBtnIndex,
      "Tombol 'Hapus Riwayat Pairing' harus diletakkan setelah (di sebelah kanan) tombol 'Buat Pairing Baru'"
    );

    // 4.3 Tombol Hapus per item tetap disediakan untuk riwayat yang EXPIRED
    assert.ok(
      dialogContent.includes("clearExpiredPairings"),
      "Dialog wajib memiliki fungsi pembersihan riwayat kedaluwarsa"
    );
    assert.ok(
      dialogContent.includes("Hapus riwayat kedaluwarsa"),
      "Tombol hapus per item untuk status expired wajib memiliki tooltip/title yang sesuai"
    );

    // 4.4 Tombol "Salin URL" harus ada dan diletakkan di sebelah kiri tombol "Aktifkan/Putuskan"
    assert.ok(
      dialogContent.includes("Salin URL"),
      "Dialog wajib menyediakan tombol 'Salin URL' pada kartu perangkat terdaftar"
    );
    const copyUrlBtnIndex = dialogContent.indexOf("Salin URL");
    const powerBtnIndex = dialogContent.indexOf("Aktifkan");
    assert.ok(copyUrlBtnIndex !== -1, "Tombol 'Salin URL' harus ditemukan");
    assert.ok(powerBtnIndex !== -1, "Tombol 'Aktifkan' harus ditemukan");
    assert.ok(
      copyUrlBtnIndex < powerBtnIndex,
      "Tombol 'Salin URL' harus diletakkan di sebelah kiri tombol 'Aktifkan/Putuskan'"
    );

    // 4.5 Menggunakan outline icon tautan URL (Link)
    assert.ok(
      dialogContent.includes("<Link") && dialogContent.includes("Link"),
      "Tombol 'Salin URL' wajib menggunakan outline icons tautan/rantai URL (Link)"
    );

    // 4.6 Teks ID dihilangkan dari kartu perangkat
    assert.ok(
      !dialogContent.includes("ID: <code") && !dialogContent.includes("ID: "),
      "Tampilan teks ID wajib dihilangkan dari kartu perangkat"
    );

    // 4.7 Posisi teks waktu berakhir dan ikon outline jam rapi dan sejajar
    assert.ok(
      dialogContent.includes("Berakhir:") && dialogContent.includes("<Clock"),
      "Informasi waktu berakhir dan ikon jam harus tetap tersedia dan sejajar"
    );

    // 4.8 Tombol Hapus Riwayat Pairing dinonaktifkan saat belum ada data kedaluwarsa & ada pengaman loading/error
    assert.ok(
      dialogContent.includes("hasExpiredPairings"),
      "Tombol 'Hapus Riwayat Pairing' wajib memeriksa ketersediaan riwayat kedaluwarsa"
    );
    assert.ok(
      dialogContent.includes('id="reload-pairings-btn"') && dialogContent.includes("Muat Ulang"),
      "Dialog wajib menyediakan tombol 'Muat Ulang' saat daftar gagal dimuat"
    );
  });

  await t.test("5. STABILITAS DIALOG LAYAR PUBLIK: TIDAK TERBATALKAN DETAK HEADER, LOADING/ERROR RAMAH, & HAPUS PER ITEM (sida_mukti_test)", async () => {
    // Siapkan 2 data nyata di database testing sida_mukti_test: 1 aktif (PAIRING) & 1 kedaluwarsa (EXPIRED)
    const activePairing = await createPublicDisplayPairing("KLUSTER_2");
    const expiredPairing = await createPublicDisplayPairing("KLUSTER_3");
    createdTestIds.push(activePairing.displayId, expiredPairing.displayId);
    await revokePublicDisplay(expiredPairing.displayId);

    const dom = new JSDOM("<!doctype html><html><body></body></html>", {
      url: "https://localhost:3000/meja-pendaftaran",
    });

    const origWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    const origDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
    const origNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const origLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const origFetch = globalThis.fetch;
    const origWarn = console.warn;
    const origActEnv = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

    let root: ReturnType<typeof createRoot> | null = null;

    try {
      Object.defineProperty(dom.window.document, "visibilityState", {
        value: "visible",
        configurable: true,
      });
      Object.defineProperty(dom.window.document, "hidden", {
        value: false,
        configurable: true,
      });
      Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true, writable: true });
      Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true, writable: true });
      Object.defineProperty(globalThis, "navigator", {
        value: { ...dom.window.navigator, onLine: true },
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, "localStorage", {
        value: dom.window.localStorage,
        configurable: true,
        writable: true,
      });
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
      console.warn = () => {};

      const { PublicDisplayDialog } = await import("../src/components/pendaftaran/public-display-dialog");

      // Wrapper untuk mensimulasikan parent TopHeader yang terus re-render tiap 350ms & membuat inline callback baru
      let triggerParentTick: (() => void) | null = null;
      function SlowHeaderWrapper({ initialOpen = true }: { initialOpen?: boolean }) {
        const [tick, setTick] = useState(0);
        const [lastCount, setLastCount] = useState(0);
        triggerParentTick = () => setTick((tVal) => tVal + 1);
        return React.createElement(
          "div",
          { "data-tick": String(tick), "data-active-count": String(lastCount) },
          React.createElement(PublicDisplayDialog, {
            isOpen: initialOpen,
            onClose: () => {},
            onActiveCountChange: (count: number) => setLastCount(count),
          })
        );
      }

      // 5.1 Simulasi jaringan lambat (1.4 detik) sementara header berdetak berkali-kali -> request TIDAK boleh dibatalkan
      let listFetchCount = 0;
      let abortedCount = 0;
      let resolveSlowFetch!: () => void;
      const slowFetchDone = new Promise<void>((resolve) => {
        resolveSlowFetch = resolve;
      });

      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url === "/api/v1/public-display/pairings" && (!init?.method || init.method === "GET")) {
          listFetchCount += 1;
          const dbRows = await listPublicDisplayPairings();
          const scopedRows = dbRows.filter(
            (p) => p.displayId === activePairing.displayId || p.displayId === expiredPairing.displayId
          );
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(resolve, 1_400);
            init?.signal?.addEventListener(
              "abort",
              () => {
                abortedCount += 1;
                clearTimeout(timer);
                reject(new DOMException("The operation was aborted.", "AbortError"));
              },
              { once: true }
            );
          });
          resolveSlowFetch();
          return new Response(JSON.stringify(scopedRows), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }) as typeof fetch;

      const mountNode = dom.window.document.createElement("div");
      dom.window.document.body.appendChild(mountNode);
      root = createRoot(mountNode);

      await act(async () => {
        root!.render(React.createElement(SlowHeaderWrapper));
      });

      // Simulasikan pembaruan header berkali-kali saat request jaringan lambat (1.4 detik) masih berjalan
      await act(async () => {
        await new Promise((r) => setTimeout(r, 350));
        triggerParentTick?.();
        await new Promise((r) => setTimeout(r, 350));
        triggerParentTick?.();
        await new Promise((r) => setTimeout(r, 350));
        triggerParentTick?.();
      });

      // Saat masih memuat dan header sudah berdetak >= 2 kali:
      // - Request tidak terbatalkan, hanya ada 1 panggilan GET
      // - Tidak boleh tampil angka palsu "0 perangkat terdaftar" atau teks kosong
      // - Tampil indikator pemuatan awal & tombol Hapus Riwayat Pairing nonaktif
      assert.equal(abortedCount, 0, "Request lambat tidak boleh dibatalkan oleh detak re-render header");
      assert.equal(listFetchCount, 1, "Hanya 1 request pemuatan awal yang berjalan");
      assert.ok(
        dom.window.document.getElementById("pairings-loading-state"),
        "Indikator pemuatan awal harus tampil selama daftar belum selesai dimuat"
      );
      assert.equal(
        mountNode.textContent?.includes("0 perangkat terdaftar"),
        false,
        "Dilarang menampilkan '0 perangkat terdaftar' palsu saat masih memuat"
      );
      assert.equal(
        mountNode.textContent?.includes("Belum ada TV atau proyektor nirkabel yang dipairing saat ini."),
        false,
        "Dilarang menampilkan pesan kosong palsu saat masih memuat"
      );

      // Picu visibilitychange & online saat request masih berlangsung -> tidak boleh memotong request aktif
      await act(async () => {
        dom.window.document.dispatchEvent(new dom.window.Event("visibilitychange"));
        dom.window.dispatchEvent(new dom.window.Event("online"));
        await slowFetchDone;
        await new Promise((r) => setTimeout(r, 50));
      });

      assert.equal(abortedCount, 0, "visibilitychange/online tidak boleh membatalkan request aktif yang masih berjalan");
      assert.equal(listFetchCount, 1, "Polling latar belakang harus melewati request yang sedang berjalan");
      assert.ok(
        mountNode.textContent?.includes("2 perangkat terdaftar"),
        "Setelah respons lambat selesai, daftar 2 perangkat harus tampil utuh"
      );

      const bulkDeleteBtnAfterLoad = dom.window.document.getElementById(
        "clear-expired-pairings-btn"
      ) as HTMLButtonElement | null;
      assert.ok(bulkDeleteBtnAfterLoad);
      assert.equal(
        bulkDeleteBtnAfterLoad.disabled,
        false,
        "Tombol 'Hapus Riwayat Pairing' aktif ketika ada minimal 1 riwayat EXPIRED"
      );

      // 5.2 Hapus satu item kedaluwarsa via tombol Hapus per item -> item aktif lain tetap utuh & tombol bulk nonaktif kembali
      let lastDeleteUrl = "";
      let resolveDeleteDone!: () => void;
      const deleteDonePromise = new Promise<void>((resolve) => {
        resolveDeleteDone = resolve;
      });
      let resolveReloadAfterDeleteDone!: () => void;
      const reloadAfterDeleteDonePromise = new Promise<void>((resolve) => {
        resolveReloadAfterDeleteDone = resolve;
      });

      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.startsWith("/api/v1/public-display/pairings") && init?.method === "DELETE") {
          lastDeleteUrl = url;
          const parsedUrl = new URL(url, "https://localhost:3000");
          const targetId = parsedUrl.searchParams.get("displayId") ?? undefined;
          const result = await clearExpiredPublicDisplayPairings(targetId);
          resolveDeleteDone();
          return new Response(JSON.stringify(result), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/v1/public-display/pairings") {
          const dbRows = await listPublicDisplayPairings();
          const scopedRows = dbRows.filter(
            (p) => p.displayId === activePairing.displayId || p.displayId === expiredPairing.displayId
          );
          resolveReloadAfterDeleteDone();
          return new Response(JSON.stringify(scopedRows), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }) as typeof fetch;

      const deleteExpiredItemBtn = dom.window.document.querySelector(
        'button[title="Hapus riwayat kedaluwarsa"]'
      ) as HTMLButtonElement | null;
      assert.ok(deleteExpiredItemBtn, "Tombol hapus per item kedaluwarsa harus ditemukan");

      await act(async () => {
        deleteExpiredItemBtn.click();
        await deleteDonePromise;
        await reloadAfterDeleteDonePromise;
        await new Promise((r) => setTimeout(r, 30));
      });

      assert.ok(
        lastDeleteUrl.includes(`displayId=${encodeURIComponent(expiredPairing.displayId)}`),
        "Penghapusan item kedaluwarsa harus mengirim parameter displayId spesifik"
      );
      assert.ok(
        mountNode.textContent?.includes("1 perangkat terdaftar"),
        "Item aktif lain harus tetap tampil (1 perangkat terdaftar)"
      );
      assert.equal(
        bulkDeleteBtnAfterLoad.disabled,
        true,
        "Tombol 'Hapus Riwayat Pairing' harus otomatis nonaktif saat tidak ada lagi riwayat EXPIRED"
      );

      // Verifikasi langsung di sida_mukti_test bahwa item aktif tidak ikut terhapus
      const remainingActiveInDb = await prisma.sesi_public_display.findUnique({
        where: { id: activePairing.displayId },
      });
      const deletedExpiredInDb = await prisma.sesi_public_display.findUnique({
        where: { id: expiredPairing.displayId },
      });
      assert.ok(remainingActiveInDb, "Item aktif di database sida_mukti_test tidak boleh terhapus");
      assert.equal(deletedExpiredInDb, null, "Item kedaluwarsa harus terhapus dari sida_mukti_test");

      // 5.3 Uji tampilan gagal muat jaringan -> tidak boleh tampil 0 perangkat terdaftar, harus tampil tombol Muat Ulang & bisa pulih
      await act(async () => {
        root!.unmount();
      });
      root = null;

      let shouldFailLoad = true;
      let resolveFailFetch!: () => void;
      const failFetchDone = new Promise<void>((resolve) => {
        resolveFailFetch = resolve;
      });
      let resolveRecoveryFetch!: () => void;
      const recoveryFetchDone = new Promise<void>((resolve) => {
        resolveRecoveryFetch = resolve;
      });

      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url === "/api/v1/public-display/pairings") {
          if (shouldFailLoad) {
            resolveFailFetch();
            return new Response(JSON.stringify({ error: "Gangguan koneksi database sementara" }), {
              status: 500,
              headers: { "Content-Type": "application/json" },
            });
          }
          const dbRows = await listPublicDisplayPairings();
          const scopedRows = dbRows.filter((p) => p.displayId === activePairing.displayId);
          resolveRecoveryFetch();
          return new Response(JSON.stringify(scopedRows), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }) as typeof fetch;

      root = createRoot(mountNode);
      await act(async () => {
        root!.render(React.createElement(SlowHeaderWrapper));
      });
      await act(async () => {
        await failFetchDone;
        await new Promise((r) => setTimeout(r, 40));
      });

      const errorCard = dom.window.document.getElementById("pairings-load-error");
      const reloadBtn = dom.window.document.getElementById("reload-pairings-btn") as HTMLButtonElement | null;
      assert.ok(errorCard, "Pesan galat ramah wajib tampil saat gagal memuat daftar");
      assert.ok(reloadBtn, "Tombol 'Muat Ulang' wajib tersedia saat gagal memuat daftar");
      assert.equal(
        mountNode.textContent?.includes("0 perangkat terdaftar"),
        false,
        "Dilarang menampilkan '0 perangkat terdaftar' palsu saat gagal memuat"
      );
      assert.equal(
        mountNode.textContent?.includes("Belum ada TV atau proyektor nirkabel yang dipairing saat ini."),
        false,
        "Dilarang menampilkan teks kosong palsu saat gagal memuat"
      );

      // Pulihkan jaringan dan klik Muat Ulang
      shouldFailLoad = false;
      await act(async () => {
        reloadBtn.click();
        await recoveryFetchDone;
        await new Promise((r) => setTimeout(r, 40));
      });

      assert.equal(
        dom.window.document.getElementById("pairings-load-error"),
        null,
        "Pesan galat harus hilang setelah Muat Ulang berhasil"
      );
      assert.ok(
        mountNode.textContent?.includes("1 perangkat terdaftar"),
        "Daftar perangkat dari sida_mukti_test harus langsung tampil setelah Muat Ulang"
      );
    } finally {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
      }
      console.warn = origWarn;
      globalThis.fetch = origFetch;
      if (origWindow) Object.defineProperty(globalThis, "window", origWindow);
      else delete (globalThis as any).window;
      if (origDocument) Object.defineProperty(globalThis, "document", origDocument);
      else delete (globalThis as any).document;
      if (origNavigator) Object.defineProperty(globalThis, "navigator", origNavigator);
      else delete (globalThis as any).navigator;
      if (origLocalStorage) Object.defineProperty(globalThis, "localStorage", origLocalStorage);
      else delete (globalThis as any).localStorage;
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = origActEnv;
      dom.window.close();
    }
  });
});
