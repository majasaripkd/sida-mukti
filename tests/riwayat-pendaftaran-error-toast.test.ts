/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only, lib/auth, dan queue delegate in-memory sebelum memuat route handler
import Module from "node:module";

let mockedAuthModule: string | null = "Meja Pendaftaran";
let mockedTodayQueueImpl: () => Promise<unknown[]> = async () => [];
let mockedArchiveQueueImpl: (opts?: unknown) => Promise<unknown[]> = async () => [];

const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as any)._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};

  if (
    request === "@/lib/auth" ||
    request === "../lib/auth" ||
    request.endsWith("/lib/auth") ||
    request.endsWith("\\lib\\auth")
  ) {
    return {
      auth: async () =>
        mockedAuthModule
          ? {
              user: {
                id: "test-user",
                name: mockedAuthModule,
                module: mockedAuthModule,
              },
            }
          : null,
    };
  }

  if (request === "@/server/queue" || request.endsWith("/server/queue") || request.endsWith("\\server\\queue")) {
    return {
      getRegistrationQueues: () => mockedTodayQueueImpl(),
      getRegistrationArchiveQueues: (opts?: unknown) => mockedArchiveQueueImpl(opts),
    };
  }

  return origLoad.call(this, request, parent, isMain);
};

// Load safety sensor terlebih dahulu agar pengujian selalu terkunci ke sida_mukti_test
import "./safety-sensor";

import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
// @ts-expect-error jsdom does not bundle TypeScript types in this repo
import { JSDOM } from "jsdom";

import {
  FRIENDLY_INVALID_RESPONSE_MESSAGE,
  FRIENDLY_NETWORK_ERROR_MESSAGE,
  FRIENDLY_OFFLINE_ERROR_MESSAGE,
  FRIENDLY_TIMEOUT_ERROR_MESSAGE,
  NetworkRequestError,
  RequestTimeoutError,
} from "../src/lib/fetch-client";

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function htmlResponse(html: string, status: number): Response {
  return new Response(html, {
    status,
    headers: { "Content-Type": "text/html" },
  });
}

test("Riwayat Pendaftaran — Penanganan Error HTTP & Floating Toast Informatif", async (t) => {
  const {
    RIWAYAT_ERROR_TOAST_AUTO_DISMISS_MS,
    RIWAYAT_HISTORY_ERROR_MESSAGES,
    RegistrationHistoryHttpError,
    RiwayatPendaftaranContainer,
    mapRegistrationHistoryHttpError,
    resolveHistoryClientError,
    shouldTriggerPollingErrorToast,
  } = await import("../src/components/pendaftaran/riwayat-pendaftaran-container");
  await t.test("1. Safety Sensor tetap terkunci ke database testing sida_mukti_test", () => {
    const dbUrl = process.env.DATABASE_URL ?? "";
    const parsed = new URL(dbUrl);
    assert.equal(parsed.pathname, "/sida_mukti_test");
    assert.equal(/^\/neondb$/i.test(parsed.pathname), false);
  });

  await t.test("2. Endpoint GET /api/queue/registration/history menjaga 401, 403, 200 & membungkus error internal menjadi JSON 500 ramah", async () => {
    const { GET } = await import("../src/app/api/queue/registration/history/route");
    const origError = console.error;
    const loggedErrors: unknown[][] = [];
    console.error = (...args: unknown[]) => {
      loggedErrors.push(args);
    };

    try {
      // 2a. 401 Unauthenticated
      mockedAuthModule = null;
      const res401 = await GET(new Request("http://localhost:3000/api/queue/registration/history"));
      assert.equal(res401.status, 401);
      assert.deepEqual(await res401.json(), { code: "UNAUTHENTICATED" });

      // 2b. 403 Forbidden (modul lain)
      mockedAuthModule = "Bidan";
      const res403 = await GET(new Request("http://localhost:3000/api/queue/registration/history"));
      assert.equal(res403.status, 403);
      assert.deepEqual(await res403.json(), { code: "FORBIDDEN" });

      // 2c. 200 Sukses hari ini & arsip mempertahankan Cache-Control dan struktur data
      mockedAuthModule = "Meja Pendaftaran";
      mockedTodayQueueImpl = async () => [{ id: "q-1", receiptNumber: "A-001", status: "MENUNGGU" }];
      mockedArchiveQueueImpl = async () => [{ id: "q-old", receiptNumber: "A-099", status: "SELESAI" }];

      const res200Today = await GET(new Request("http://localhost:3000/api/queue/registration/history"));
      assert.equal(res200Today.status, 200);
      assert.equal(res200Today.headers.get("Cache-Control"), "no-store, max-age=0");
      assert.deepEqual(await res200Today.json(), [
        { id: "q-1", receiptNumber: "A-001", status: "MENUNGGU" },
      ]);

      const res200Archive = await GET(
        new Request("http://localhost:3000/api/queue/registration/history?tab=arsip"),
      );
      assert.equal(res200Archive.status, 200);
      assert.equal(res200Archive.headers.get("Cache-Control"), "no-store, max-age=0");
      assert.deepEqual(await res200Archive.json(), [
        { id: "q-old", receiptNumber: "A-099", status: "SELESAI" },
      ]);

      // 2d. 500 Internal error pada operasional hari ini -> JSON ramah + console.error
      mockedTodayQueueImpl = async () => {
        throw new Error("Simulated DB failure today");
      };
      const res500Today = await GET(new Request("http://localhost:3000/api/queue/registration/history"));
      assert.equal(res500Today.status, 500);
      assert.equal(res500Today.headers.get("Cache-Control"), "no-store, max-age=0");
      const body500Today = (await res500Today.json()) as { code?: string; message?: string };
      assert.equal(body500Today.code, "INTERNAL_ERROR");
      assert.ok(
        body500Today.message && body500Today.message.includes("Antrean Hari Ini"),
        "Pesan 500 hari ini harus ramah bahasa Indonesia",
      );

      // 2e. 500 Internal error pada tab arsip -> JSON ramah + console.error
      mockedArchiveQueueImpl = async () => {
        throw new Error("Simulated DB failure archive");
      };
      const res500Archive = await GET(
        new Request("http://localhost:3000/api/queue/registration/history?tab=arsip"),
      );
      assert.equal(res500Archive.status, 500);
      assert.equal(res500Archive.headers.get("Cache-Control"), "no-store, max-age=0");
      const body500Archive = (await res500Archive.json()) as { code?: string; message?: string };
      assert.equal(body500Archive.code, "INTERNAL_ERROR");
      assert.ok(
        body500Archive.message && body500Archive.message.includes("Arsip Pendaftaran"),
        "Pesan 500 arsip harus ramah bahasa Indonesia",
      );

      assert.equal(loggedErrors.length, 2, "Detail error internal wajib dicatat via console.error");
    } finally {
      console.error = origError;
    }
  });

  await t.test("3. Pemetaan pesan error ramah berdasarkan status HTTP, kode backend, pesan bisnis, dan error jaringan", () => {
    const origWarn = console.warn;
    console.warn = () => {};

    try {
      // 401 & UNAUTHENTICATED
      assert.equal(
        mapRegistrationHistoryHttpError(401, { code: "UNAUTHENTICATED" }).message,
        RIWAYAT_HISTORY_ERROR_MESSAGES.UNAUTHENTICATED,
      );
      assert.equal(
        mapRegistrationHistoryHttpError(400, { code: "UNAUTHENTICATED" }).message,
        RIWAYAT_HISTORY_ERROR_MESSAGES.UNAUTHENTICATED,
      );

      // 403 & FORBIDDEN
      const forbiddenMsg = mapRegistrationHistoryHttpError(403, { code: "FORBIDDEN" }).message;
      assert.equal(forbiddenMsg, RIWAYAT_HISTORY_ERROR_MESSAGES.FORBIDDEN);
      assert.ok(forbiddenMsg.includes("Meja Pendaftaran"));
      assert.ok(forbiddenMsg.includes("Keluar di kanan atas"));

      // 500 (null / raw english / structured INTERNAL_ERROR)
      assert.equal(
        mapRegistrationHistoryHttpError(500, null, "today").message,
        RIWAYAT_HISTORY_ERROR_MESSAGES.SERVER_ERROR_TODAY,
      );
      assert.equal(
        mapRegistrationHistoryHttpError(500, { error: "Internal Server Error" }, "today").message,
        RIWAYAT_HISTORY_ERROR_MESSAGES.SERVER_ERROR_TODAY,
      );
      assert.equal(
        mapRegistrationHistoryHttpError(500, { code: "INTERNAL_ERROR", message: "Apapun" }, "archive").message,
        RIWAYAT_HISTORY_ERROR_MESSAGES.SERVER_ERROR_ARCHIVE,
      );

      // 502 / 503 / 504
      for (const gatewayStatus of [502, 503, 504]) {
        const mapped = mapRegistrationHistoryHttpError(gatewayStatus, null);
        assert.equal(mapped.message, RIWAYAT_HISTORY_ERROR_MESSAGES.GATEWAY_UNAVAILABLE);
        assert.equal(mapped.errorKey, "http:gateway");
      }

      // Pesan bisnis spesifik backend tetap dipertahankan
      assert.equal(
        mapRegistrationHistoryHttpError(400, { error: "Rentang tanggal tidak valid." }).message,
        "Rentang tanggal tidak valid.",
      );
      assert.equal(
        mapRegistrationHistoryHttpError(409, { message: "Antrean sudah diproses." }).message,
        "Antrean sudah diproses.",
      );

      // Fallback umum ramah menggantikan kalimat lama yang kaku
      const fallbackToday = mapRegistrationHistoryHttpError(404, null, "today").message;
      assert.equal(fallbackToday, RIWAYAT_HISTORY_ERROR_MESSAGES.FALLBACK_TODAY);
      assert.equal(fallbackToday.includes("Gagal memuat antrean hari berjalan."), false);

      // Normalisasi offline, jaringan terputus, timeout, dan HTML proxy via fetch-client tetap utuh
      const origDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
      try {
        Object.defineProperty(globalThis, "navigator", {
          configurable: true,
          writable: true,
          value: { onLine: false },
        });
        assert.equal(
          resolveHistoryClientError(
            new NetworkRequestError(FRIENDLY_OFFLINE_ERROR_MESSAGE),
            "Fallback",
            "test",
          ).message,
          FRIENDLY_OFFLINE_ERROR_MESSAGE,
        );

        Object.defineProperty(globalThis, "navigator", {
          configurable: true,
          writable: true,
          value: { onLine: true },
        });
        assert.equal(
          resolveHistoryClientError(
            new NetworkRequestError(FRIENDLY_NETWORK_ERROR_MESSAGE),
            "Fallback",
            "test",
          ).message,
          FRIENDLY_NETWORK_ERROR_MESSAGE,
        );
        assert.equal(
          resolveHistoryClientError(
            new RequestTimeoutError(FRIENDLY_TIMEOUT_ERROR_MESSAGE),
            "Fallback",
            "test",
          ).message,
          FRIENDLY_TIMEOUT_ERROR_MESSAGE,
        );
        assert.equal(
          resolveHistoryClientError(
            new SyntaxError("Unexpected token '<', \"<!DOCTYPE\" is not valid JSON"),
            "Fallback",
            "test",
          ).message,
          FRIENDLY_INVALID_RESPONSE_MESSAGE,
        );
        assert.equal(
          resolveHistoryClientError(
            new RegistrationHistoryHttpError(401, RIWAYAT_HISTORY_ERROR_MESSAGES.UNAUTHENTICATED, "http:401"),
            "Fallback",
            "test",
          ).message,
          RIWAYAT_HISTORY_ERROR_MESSAGES.UNAUTHENTICATED,
        );
      } finally {
        if (origDesc) {
          Object.defineProperty(globalThis, "navigator", origDesc);
        } else {
          Reflect.deleteProperty(globalThis, "navigator");
        }
      }
    } finally {
      console.warn = origWarn;
    }
  });

  await t.test("4. Logika anti-spam polling mencegah toast muncul berulang untuk error identik", () => {
    // Load awal / manual refresh selalu tampil
    assert.equal(
      shouldTriggerPollingErrorToast({
        isBackgroundPoll: false,
        forceOnReconnect: false,
        consecutiveErrorCount: 1,
        silentThreshold: 3,
        lastNotifiedErrorKey: "http:500:today",
        nextErrorKey: "http:500:today",
      }),
      true,
    );

    // Polling latar belakang: tahan error sesaat < threshold 3
    assert.equal(
      shouldTriggerPollingErrorToast({
        isBackgroundPoll: true,
        forceOnReconnect: false,
        consecutiveErrorCount: 2,
        silentThreshold: 3,
        lastNotifiedErrorKey: null,
        nextErrorKey: "http:500:today",
      }),
      false,
    );

    // Polling latar belakang: tampilkan pada threshold ke-3 saat belum pernah dinotifikasi
    assert.equal(
      shouldTriggerPollingErrorToast({
        isBackgroundPoll: true,
        forceOnReconnect: false,
        consecutiveErrorCount: 3,
        silentThreshold: 3,
        lastNotifiedErrorKey: null,
        nextErrorKey: "http:500:today",
      }),
      true,
    );

    // Polling latar belakang: error sama persis tidak boleh memunculkan ulang toast
    assert.equal(
      shouldTriggerPollingErrorToast({
        isBackgroundPoll: true,
        forceOnReconnect: false,
        consecutiveErrorCount: 4,
        silentThreshold: 3,
        lastNotifiedErrorKey: "http:500:today",
        nextErrorKey: "http:500:today",
      }),
      false,
    );

    // Polling latar belakang: error berubah jenis -> munculkan toast baru
    assert.equal(
      shouldTriggerPollingErrorToast({
        isBackgroundPoll: true,
        forceOnReconnect: false,
        consecutiveErrorCount: 4,
        silentThreshold: 3,
        lastNotifiedErrorKey: "http:500:today",
        nextErrorKey: "http:401",
      }),
      true,
    );

    // Pemulihan koneksi (event online) diizinkan memunculkan toast jika gagal lagi
    assert.equal(
      shouldTriggerPollingErrorToast({
        isBackgroundPoll: true,
        forceOnReconnect: true,
        consecutiveErrorCount: 1,
        silentThreshold: 3,
        lastNotifiedErrorKey: null,
        nextErrorKey: "http:500:today",
      }),
      true,
    );
  });

  await t.test("5. Pengujian interaktif DOM: portal pojok kanan bawah, auto-dismiss 10 detik + jeda hover, tombol X, ganti tab, anti-spam polling, & tanpa redirect login", async (st) => {
    const dom = new JSDOM("<!doctype html><html><body></body></html>", {
      url: "https://localhost:3000/meja-pendaftaran/riwayat",
    });

    const origWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    const origSelf = Object.getOwnPropertyDescriptor(globalThis, "self");
    const origDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
    const origNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const origIntersectionObserver = Object.getOwnPropertyDescriptor(globalThis, "IntersectionObserver");
    const origFetch = globalThis.fetch;
    const origWarn = console.warn;
    const origActEnv = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    const origGlobalReact = (globalThis as any).React;

    Object.defineProperty(dom.window.document, "hidden", {
      value: false,
      configurable: true,
    });
    Object.defineProperty(dom.window.document, "visibilityState", {
      value: "visible",
      configurable: true,
    });

    Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true, writable: true });
    Object.defineProperty(globalThis, "self", { value: dom.window, configurable: true, writable: true });
    Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true, writable: true });
    Object.defineProperty(globalThis, "navigator", {
      value: { userAgent: "JSDOM Test Agent", onLine: true },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "IntersectionObserver", {
      value: class MockIntersectionObserver {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
      configurable: true,
      writable: true,
    });
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    (globalThis as unknown as { React: typeof React }).React = React;
    console.warn = () => {};

    let fetchResponder: (url: string) => Response | Promise<Response> = () => jsonResponse([], 200);
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/wilayah")) {
        return jsonResponse({ success: true, data: { rw_list: [], active_rw_codes: [], all_rw_codes: [], all_rt_codes: [], rt_by_rw: {}, active_rt_by_rw: {}, include_historical: false, timestamp: new Date().toISOString() } }, 200);
      }
      return fetchResponder(url);
    }) as typeof fetch;

    const mountHost = dom.window.document.createElement("div");
    dom.window.document.body.appendChild(mountHost);
    let root: ReturnType<typeof createRoot> | null = null;

    const unmountContainer = async () => {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
        root = null;
      }
    };

    const flushMicrotasks = async () => {
      for (let i = 0; i < 4; i++) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    };

    const { HeaderSyncProvider, useHeaderSync } = await import(
      "../src/components/header-sync-provider"
    );
    const { DashboardSyncControl } = await import(
      "../src/components/queue/dashboard-sync-control"
    );

    const NavbarSyncSlot = () => {
      const headerSync = useHeaderSync();
      if (!headerSync) return null;
      return React.createElement(DashboardSyncControl, {
        variant: "navbar",
        buttonId: headerSync.buttonId,
        connectionText: headerSync.connectionText,
        isLoading: headerSync.isLoading,
        isOnline: headerSync.isOnline,
        isReconnecting: headerSync.isReconnecting,
        onRefresh: headerSync.onRefresh,
        refreshLabel: headerSync.refreshLabel,
      });
    };

    const mountContainer = async () => {
      await unmountContainer();
      root = createRoot(mountHost);
      await act(async () => {
        root!.render(
          React.createElement(
            HeaderSyncProvider,
            null,
            React.createElement(NavbarSyncSlot),
            React.createElement(RiwayatPendaftaranContainer),
          ),
        );
        await flushMicrotasks();
      });
    };

    try {
      await st.test("5a. Floating toast muncul via portal di pojok kanan bawah tanpa tombol redirect login dan dapat ditutup dengan X", async () => {
        fetchResponder = () => jsonResponse({ code: "FORBIDDEN" }, 403);
        await mountContainer();

        const toastEl = dom.window.document.getElementById("riwayat-pendaftaran-error-toast");
        assert.ok(toastEl, "Floating toast harus dirender melalui portal ke document.body");
        assert.equal(mountHost.contains(toastEl), false, "Toast tidak boleh berada di dalam konten halaman statis");
        assert.ok(toastEl.className.includes("fixed"));
        assert.ok(toastEl.className.includes("sm:right-6"));
        assert.ok(toastEl.className.includes("md:bottom-6"));
        assert.ok(
          toastEl.textContent?.includes(RIWAYAT_HISTORY_ERROR_MESSAGES.FORBIDDEN),
          "Toast 403 harus menampilkan pesan ramah akun bukan Meja Pendaftaran",
        );

        // Pastikan tidak ada tombol atau tautan redirect login
        assert.equal(toastEl.querySelector("a"), null, "Toast tidak boleh memiliki link redirect");
        const buttons = Array.from(toastEl.querySelectorAll("button"));
        assert.equal(buttons.length, 1, "Toast hanya boleh memiliki 1 tombol yaitu tombol tutup X");

        const closeBtn = dom.window.document.getElementById("btn-tutup-error-toast-riwayat");
        assert.ok(closeBtn, "Tombol tutup X harus tersedia");

        await act(async () => {
          (closeBtn as HTMLButtonElement).click();
        });

        assert.equal(
          dom.window.document.getElementById("riwayat-pendaftaran-error-toast"),
          null,
          "Toast harus langsung hilang saat tombol X ditekan",
        );
        await unmountContainer();
      });

      await st.test("5b. Auto-dismiss 10 detik dan jeda hitung mundur saat kursor hover di atas toast", async (tt) => {
        tt.mock.timers.enable({ apis: ["setTimeout", "Date"] });
        fetchResponder = () => htmlResponse("<html>502 Bad Gateway</html>", 502);
        await mountContainer();

        // fetchClient melakukan 1x auto-retry GET (450 ms) pada status 502 sebelum melempar respons gagal
        await act(async () => {
          tt.mock.timers.tick(500);
          await flushMicrotasks();
        });

        const toastInitial = dom.window.document.getElementById("riwayat-pendaftaran-error-toast");
        assert.ok(toastInitial, "Toast harus muncul pada kegagalan awal");
        assert.ok(toastInitial.textContent?.includes(RIWAYAT_HISTORY_ERROR_MESSAGES.GATEWAY_UNAVAILABLE));

        // Maju 6 detik -> masih tampil
        await act(async () => {
          tt.mock.timers.tick(6_000);
          await flushMicrotasks();
        });
        const toastBeforeHover = dom.window.document.getElementById("riwayat-pendaftaran-error-toast");
        assert.ok(toastBeforeHover, "Toast masih harus tampil pada detik ke-6");

        // Arahkan kursor ke toast (mouseOver memicu React onMouseEnter) lalu tunggu 8 detik (total 14 detik > 10 detik)
        await act(async () => {
          toastBeforeHover.dispatchEvent(
            new dom.window.MouseEvent("mouseover", { bubbles: true }),
          );
          await flushMicrotasks();
        });
        await act(async () => {
          tt.mock.timers.tick(8_000);
          await flushMicrotasks();
        });
        const toastWhileHovered = dom.window.document.getElementById("riwayat-pendaftaran-error-toast");
        assert.ok(toastWhileHovered, "Toast TIDAK boleh hilang selama pointer masih hover");

        // Lepaskan kursor (mouseout memicu React onMouseLeave) -> sisa ~4 detik lagi lalu hilang otomatis
        await act(async () => {
          toastWhileHovered.dispatchEvent(
            new dom.window.MouseEvent("mouseout", { bubbles: true, relatedTarget: dom.window.document.body }),
          );
          await flushMicrotasks();
        });
        await act(async () => {
          tt.mock.timers.tick(3_000);
          await flushMicrotasks();
        });
        assert.ok(
          dom.window.document.getElementById("riwayat-pendaftaran-error-toast"),
          "Toast masih tampil sebelum sisa waktu ~4 detik habis",
        );

        await act(async () => {
          tt.mock.timers.tick(1_500);
          await flushMicrotasks();
        });
        assert.equal(
          dom.window.document.getElementById("riwayat-pendaftaran-error-toast"),
          null,
          "Toast harus otomatis hilang setelah total 10 detik waktu aktif terpenuhi",
        );
        assert.equal(RIWAYAT_ERROR_TOAST_AUTO_DISMISS_MS, 10_000);
        await unmountContainer();
      });

      await st.test("5c. Polling berulang error sama tidak memunculkan ulang toast, kecuali error berubah, refresh manual, atau online", async (tt) => {
        tt.mock.timers.enable({ apis: ["setTimeout", "Date"] });
        let currentStatus = 500;
        let currentBody: unknown = { code: "INTERNAL_ERROR", message: "Gangguan server" };
        let fetchCallCount = 0;

        fetchResponder = () => {
          fetchCallCount += 1;
          return jsonResponse(currentBody, currentStatus);
        };
        await mountContainer();
        assert.equal(fetchCallCount, 1, "Load awal harus memanggil endpoint 1 kali");

        // Toast 500 muncul pada load awal dengan konteks Data Pendaftaran
        const toast500 = dom.window.document.getElementById("riwayat-pendaftaran-error-toast");
        assert.ok(toast500);
        assert.ok(toast500.textContent?.includes(RIWAYAT_HISTORY_ERROR_MESSAGES.SERVER_ERROR_DATA_PENDAFTARAN));

        // Tutup toast secara manual
        await act(async () => {
          (dom.window.document.getElementById("btn-tutup-error-toast-riwayat") as HTMLButtonElement).click();
          await flushMicrotasks();
        });
        assert.equal(dom.window.document.getElementById("riwayat-pendaftaran-error-toast"), null);

        // Biarkan 3 siklus polling latar belakang berjalan dengan error 500 yang sama persis
        for (const stepMs of [4_600, 7_000, 10_500]) {
          await act(async () => {
            tt.mock.timers.tick(stepMs);
            await flushMicrotasks();
          });
        }
        assert.equal(fetchCallCount, 4, "3 siklus polling latar belakang harus telah berjalan");
        assert.equal(
          dom.window.document.getElementById("riwayat-pendaftaran-error-toast"),
          null,
          "Polling latar belakang dengan error 500 yang sama tidak boleh memunculkan ulang toast yang sudah ditutup",
        );

        // Ubah jenis error menjadi 401 -> toast baru harus muncul pada polling berikutnya
        currentStatus = 401;
        currentBody = { code: "UNAUTHENTICATED" };
        await act(async () => {
          tt.mock.timers.tick(15_500);
          await flushMicrotasks();
        });
        assert.equal(fetchCallCount, 5, "Polling berikutnya harus memanggil endpoint lagi");
        const toast401 = dom.window.document.getElementById("riwayat-pendaftaran-error-toast");
        assert.ok(toast401, "Toast harus muncul kembali ketika jenis error berubah (500 -> 401)");
        assert.ok(toast401.textContent?.includes(RIWAYAT_HISTORY_ERROR_MESSAGES.UNAUTHENTICATED));

        // Tutup toast 401, lalu klik tombol Muat Ulang -> toast harus muncul kembali untuk respons manual refresh
        await act(async () => {
          (dom.window.document.getElementById("btn-tutup-error-toast-riwayat") as HTMLButtonElement).click();
          await flushMicrotasks();
        });
        assert.equal(dom.window.document.getElementById("riwayat-pendaftaran-error-toast"), null);

        const refreshBtn = dom.window.document.querySelector('button[aria-label="Muat ulang data pendaftaran"]');
        assert.ok(refreshBtn, "Tombol Muat Ulang harus tersedia");
        await act(async () => {
          (refreshBtn as HTMLButtonElement).click();
          await flushMicrotasks();
        });
        assert.ok(
          dom.window.document.getElementById("riwayat-pendaftaran-error-toast"),
          "Manual refresh (Muat Ulang) harus menampilkan kembali toast meski jenis error sama",
        );

        // Tutup lagi, lalu simulasikan event 'online' -> toast harus muncul kembali bila fetch pasca-pulih gagal
        await act(async () => {
          (dom.window.document.getElementById("btn-tutup-error-toast-riwayat") as HTMLButtonElement).click();
          await flushMicrotasks();
        });
        assert.equal(dom.window.document.getElementById("riwayat-pendaftaran-error-toast"), null);

        await act(async () => {
          dom.window.dispatchEvent(new dom.window.Event("online"));
          await flushMicrotasks();
        });
        assert.ok(
          dom.window.document.getElementById("riwayat-pendaftaran-error-toast"),
          "Event online harus mengizinkan toast muncul kembali bila sinkronisasi tetap gagal",
        );

        // Sinkronisasi berikutnya berhasil (200) -> toast langsung hilang
        currentStatus = 200;
        currentBody = [];
        await act(async () => {
          (dom.window.document.querySelector('button[aria-label="Muat ulang data pendaftaran"]') as HTMLButtonElement).click();
          await flushMicrotasks();
        });
        assert.equal(
          dom.window.document.getElementById("riwayat-pendaftaran-error-toast"),
          null,
          "Toast harus langsung hilang saat sinkronisasi data berikutnya berhasil",
        );

        await unmountContainer();
      });

      await st.test("5d. Toast langsung dibersihkan saat pengguna berpindah ke tab lain", async () => {
        fetchResponder = () => jsonResponse({ code: "UNAUTHENTICATED" }, 401);
        await mountContainer();

        assert.ok(
          dom.window.document.getElementById("riwayat-pendaftaran-error-toast"),
          "Toast harus tampil sebelum berpindah tab",
        );

        // Alihkan ke server sehat lalu klik tab Antrean Dilewati -> toast lama harus langsung bersih
        fetchResponder = () => jsonResponse([], 200);
        const tabDilewatiBtn = Array.from(
          dom.window.document.querySelectorAll("button") as Iterable<HTMLButtonElement>,
        ).find((btn) => btn.textContent?.includes("Antrean Dilewati"));
        assert.ok(tabDilewatiBtn, "Tab Antrean Dilewati harus tersedia");

        await act(async () => {
          (tabDilewatiBtn as HTMLButtonElement).click();
        });

        assert.equal(
          dom.window.document.getElementById("riwayat-pendaftaran-error-toast"),
          null,
          "Toast harus langsung dibersihkan saat berpindah tab",
        );
        await unmountContainer();
      });

      await st.test("5e. Mode historis (MTD) mempertahankan pesan bisnis backend & sentuhan layar menjeda auto-dismiss", async (tt) => {
        tt.mock.timers.enable({ apis: ["setTimeout", "Date"] });
        fetchResponder = (url) => {
          if (url.includes("tab=arsip")) {
            return jsonResponse({ error: "Rentang tanggal tidak valid." }, 400);
          }
          return jsonResponse([], 200);
        };
        await mountContainer();

        const periodeSelect = dom.window.document.getElementById(
          "filter-arsip-periode-select",
        ) as HTMLSelectElement | null;
        assert.ok(periodeSelect, "Dropdown Periode harus tersedia di Data Pendaftaran");

        await act(async () => {
          const nativeSetter = Object.getOwnPropertyDescriptor(
            dom.window.HTMLSelectElement.prototype,
            "value",
          )?.set;
          nativeSetter?.call(periodeSelect, "MTD");
          periodeSelect.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
          await flushMicrotasks();
        });

        const toastArsip = dom.window.document.getElementById("riwayat-pendaftaran-error-toast");
        assert.ok(toastArsip, "Toast error harus muncul pada mode historis MTD");
        assert.ok(
          toastArsip.textContent?.includes("Rentang tanggal tidak valid."),
          "Pesan bisnis spesifik dari backend harus dipertahankan utuh pada toast",
        );

        // Jeda dengan touchstart selama 11 detik (> 10 detik) -> toast tetap ada saat disentuh
        await act(async () => {
          toastArsip.dispatchEvent(new dom.window.Event("touchstart", { bubbles: true }));
          await flushMicrotasks();
        });
        await act(async () => {
          tt.mock.timers.tick(11_000);
          await flushMicrotasks();
        });
        const toastWhileTouched = dom.window.document.getElementById("riwayat-pendaftaran-error-toast");
        assert.ok(toastWhileTouched, "Toast tidak boleh hilang saat area toast sedang disentuh");

        // Lepaskan sentuhan -> lanjut hitung mundur 10 detik lalu hilang otomatis
        await act(async () => {
          toastWhileTouched.dispatchEvent(new dom.window.Event("touchend", { bubbles: true }));
          await flushMicrotasks();
        });
        await act(async () => {
          tt.mock.timers.tick(10_200);
          await flushMicrotasks();
        });
        assert.equal(
          dom.window.document.getElementById("riwayat-pendaftaran-error-toast"),
          null,
          "Toast harus otomatis hilang setelah sentuhan dilepaskan dan sisa waktu habis",
        );
        await unmountContainer();
      });
    } finally {
      await unmountContainer();
      dom.window.close();
      if (origWindow) Object.defineProperty(globalThis, "window", origWindow);
      else Reflect.deleteProperty(globalThis, "window");
      if (origSelf) Object.defineProperty(globalThis, "self", origSelf);
      else Reflect.deleteProperty(globalThis, "self");
      if (origDocument) Object.defineProperty(globalThis, "document", origDocument);
      else Reflect.deleteProperty(globalThis, "document");
      if (origNavigator) Object.defineProperty(globalThis, "navigator", origNavigator);
      else Reflect.deleteProperty(globalThis, "navigator");
      if (origIntersectionObserver) {
        Object.defineProperty(globalThis, "IntersectionObserver", origIntersectionObserver);
      } else {
        Reflect.deleteProperty(globalThis, "IntersectionObserver");
      }
      globalThis.fetch = origFetch;
      console.warn = origWarn;
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = origActEnv;
      (globalThis as any).React = origGlobalReact;
    }
  });
});
