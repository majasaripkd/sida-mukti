import Module from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";

import {
  extractDatabaseName,
  TEST_DATABASE_NAME,
  verifyDatabaseSafety,
} from "./safety-sensor";

(globalThis as { React?: typeof React }).React = React;

type JsdomWindow = Window & typeof globalThis;
type JsdomConstructor = new (
  html: string,
  options?: { url?: string },
) => { window: JsdomWindow };

const requireFromTest = Module.createRequire(import.meta.url);
const { JSDOM } = requireFromTest("jsdom") as { JSDOM: JsdomConstructor };

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
};

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createMockRouter() {
  return {
    back: () => {},
    forward: () => {},
    refresh: () => {},
    push: () => {},
    replace: () => {},
    prefetch: async () => {},
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function flushMicrotasks(rounds = 4): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function makeK2Item(idx: number, labelPrefix: string) {
  return {
    id: 1000 + idx,
    hasilSkriningId: 2000 + idx,
    wargaId: 3000 + idx,
    nama: `${labelPrefix} K2 ${idx}`,
    nik: `320101010101${String(idx).padStart(4, "0")}`,
    sasaran_saat_daftar: "Bayi",
    kategori_form_skrining: "Form Bayi/Balita/Apras",
    tanggal_kunjungan: "2026-10-10",
    waktu_selesai: "2026-10-10T03:00:00.000Z",
    kesimpulan_rujukan: false,
    indikator_tbc_positif: false,
    hasPendingAnnualScreening: false,
    pendingForms: [],
    pendingForm: null,
    activeQueue: null,
    isBulanLalu: false,
  };
}

function makeK3Item(idx: number, labelPrefix: string) {
  return {
    id: 5000 + idx,
    hasilSkriningId: 6000 + idx,
    wargaId: 7000 + idx,
    nama: `${labelPrefix} K3 ${idx}`,
    nik: `320202020202${String(idx).padStart(4, "0")}`,
    rt_rw: "01/01",
    sasaran_saat_daftar: "Dewasa",
    kategori_form_skrining: "Form Dewasa/Lansia",
    tanggal_kunjungan: "2026-10-10",
    waktu_selesai: "2026-10-10T03:00:00.000Z",
    kesimpulan_rujukan: false,
    indikator_tbc_positif: false,
    hasPendingAnnualScreening: false,
    pendingForms: [],
    pendingForm: null,
    activeQueue: null,
    isBulanLalu: false,
  };
}

interface RecordedFetchCall {
  url: string;
  page: string | null;
  periode: string | null;
  rw: string | null;
  signal: AbortSignal | undefined;
}

async function withMountedDom(
  url: string,
  fn: (ctx: {
    dom: { window: JsdomWindow };
    container: HTMLElement;
    triggerIntersection: () => void;
    setFetchHandler: (
      handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
    ) => void;
  }) => Promise<void>,
): Promise<void> {
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url });

  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const originalFetch = globalThis.fetch;
  const originalIntersectionObserver = globalThis.IntersectionObserver;
  const originalRAF = globalThis.requestAnimationFrame;
  const originalCAF = globalThis.cancelAnimationFrame;
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const originalHTMLElement = globalThis.HTMLElement;
  const originalHTMLSelectElement = globalThis.HTMLSelectElement;
  const originalNode = globalThis.Node;
  const originalActEnv = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;

  let activeObserverCallback: IntersectionObserverCallback | null = null;
  let activeObserverTarget: Element | null = null;
  let fetchHandler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> = async () =>
    new Response(JSON.stringify({ items: [], total: 0, hasMore: false }), { status: 200 });

  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    HTMLSelectElement: dom.window.HTMLSelectElement,
    Node: dom.window.Node,
    fetch: (input: RequestInfo | URL, init?: RequestInit) => fetchHandler(input, init),
    requestAnimationFrame: (cb: FrameRequestCallback) =>
      setTimeout(() => cb(Date.now()), 0) as unknown as number,
    cancelAnimationFrame: (id: number) => clearTimeout(id),
    IntersectionObserver: class {
      private cb: IntersectionObserverCallback;
      constructor(cb: IntersectionObserverCallback) {
        this.cb = cb;
        activeObserverCallback = cb;
      }
      observe(target: Element) {
        activeObserverTarget = target;
      }
      disconnect() {
        if (activeObserverCallback === this.cb) {
          activeObserverCallback = null;
          activeObserverTarget = null;
        }
      }
      unobserve() {}
      takeRecords() {
        return [];
      }
    },
  });

  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    writable: true,
    value: dom.window.navigator,
  });

  const container = dom.window.document.getElementById("root")!;
  try {
    await fn({
      dom,
      container,
      triggerIntersection: () => {
        if (!activeObserverCallback || !activeObserverTarget) return;
        activeObserverCallback(
          [
            {
              isIntersecting: true,
              target: activeObserverTarget,
            } as IntersectionObserverEntry,
          ],
          {} as IntersectionObserver,
        );
      },
      setFetchHandler: (handler) => {
        fetchHandler = handler;
      },
    });
  } finally {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = originalActEnv;
    Object.assign(globalThis, {
      window: originalWindow,
      document: originalDocument,
      fetch: originalFetch,
      requestAnimationFrame: originalRAF,
      cancelAnimationFrame: originalCAF,
      IntersectionObserver: originalIntersectionObserver,
      HTMLElement: originalHTMLElement,
      HTMLSelectElement: originalHTMLSelectElement,
      Node: originalNode,
    });
    if (originalNavigator) {
      Object.defineProperty(globalThis, "navigator", originalNavigator);
    }
    dom.window.close();
  }
}

test("Tombol Segarkan Data Riwayat K2 & K3 (0 Tab, 500ms spin, indikator ringan, reset page, & anti-race condition)", async (t) => {
  const { RiwayatSkriningKluster2Container } = await import(
    "../src/components/kluster-2/riwayat-skrining-container"
  );
  const { RiwayatSkriningKluster3Container } = await import(
    "../src/components/kluster-3/riwayat-skrining-container"
  );
  const { HeaderSyncProvider, useHeaderSync, useRegisterHeaderSync } = await import(
    "../src/components/header-sync-provider"
  );
  const { DashboardSyncControl } = await import(
    "../src/components/queue/dashboard-sync-control"
  );

  function NavbarSyncSlot() {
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
      suffixText: headerSync.lastSyncTime
        ? React.createElement(
            "span",
            null,
            "• ",
            React.createElement("span", { className: "hidden sm:inline" }, "Diperbarui: "),
            `${headerSync.lastSyncTime} WIB`,
          )
        : undefined,
    });
  }

  function wrapWithNavbarSync(child: React.ReactElement) {
    return React.createElement(
      AppRouterContext.Provider,
      { value: createMockRouter() },
      React.createElement(
        HeaderSyncProvider,
        null,
        React.createElement("header", { id: "test-navbar" }, React.createElement(NavbarSyncSlot)),
        child,
      ),
    );
  }

  await t.test("1. Pengaman Database Testing & Struktur Kode Konsisten K2 & K3 (0 Tab)", () => {
    verifyDatabaseSafety();
    const dbUrl = process.env.DATABASE_URL ?? "";
    assert.equal(
      extractDatabaseName(dbUrl),
      TEST_DATABASE_NAME,
      "Pengujian wajib terisolasi pada sida_mukti_test",
    );

    const k2Src = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/kluster-2/riwayat-skrining-container.tsx"),
      "utf-8",
    );
    const k3Src = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/kluster-3/riwayat-skrining-container.tsx"),
      "utf-8",
    );

    for (const [label, src] of [
      ["Kluster 2", k2Src],
      ["Kluster 3", k3Src],
    ] as const) {
      assert.ok(src.includes("MIN_MANUAL_REFRESH_SPIN_MS = 500"), `${label}: konstanta minimum spin 500 ms wajib ada`);
      assert.ok(src.includes("const handleManualRefresh = useCallback("), `${label}: handler handleManualRefresh wajib ada`);
      assert.ok(src.includes("pageRef.current = 1;"), `${label}: handleManualRefresh wajib mereset pageRef.current ke 1`);
      assert.ok(src.includes("clearRefreshTimer"), `${label}: pembersihan timer refresh wajib ada`);
      assert.ok(src.includes("useRegisterHeaderSync"), `${label}: wajib mendaftarkan tombol Segarkan ke navbar`);
      assert.ok(src.includes('refreshLabel: "Segarkan"'), `${label}: label Segarkan di navbar wajib dipertahankan`);
      assert.ok(src.includes("formatHeaderSyncTimeWib"), `${label}: wajib memformat waktu WIB seragam saat fetch berhasil`);
      assert.ok(src.includes('aria-label="Menyinkronkan data"'), `${label}: indikator spinner ringkasan data wajib ada`);
      assert.ok(src.includes("isLatestActiveRequest()"), `${label}: penjaga race condition pada request aktif wajib ada`);
      assert.ok(!src.includes("TabNavigation"), `${label}: halaman Data Riwayat wajib 0 tab (tanpa TabNavigation)`);
      assert.ok(!src.includes("alert("), `${label}: dilarang memakai alert() bawaan browser`);
      assert.ok(src.includes("handleAfterEditSaved"), `${label}: reload pasca-edit wajib aman tanpa menghapus halaman 1..N-1`);
    }
  });

  await t.test("1b. HeaderSyncProvider: token unik per mount & tidak menghapus kontrol halaman baru saat halaman lama unmount", async () => {
    await withMountedDom("https://posyandu.local/", async ({ dom, container }) => {
      function PageA() {
        useRegisterHeaderSync({
          buttonId: "btn-sync-page-a",
          connectionText: "A online",
          isLoading: false,
          isOnline: true,
          lastSyncTime: "10.00.00",
          onRefresh: () => {},
        });
        return React.createElement("div", null, "Page A");
      }

      function PageB() {
        useRegisterHeaderSync({
          buttonId: "btn-sync-page-b",
          connectionText: "B online",
          isLoading: false,
          isOnline: true,
          lastSyncTime: "10.00.05",
          onRefresh: () => {},
        });
        return React.createElement("div", null, "Page B");
      }

      function NonSyncPage() {
        return React.createElement("div", null, "Non Sync Page");
      }

      const root = createRoot(container);
      try {
        await act(async () => {
          root.render(wrapWithNavbarSync(React.createElement(PageA)));
        });
        assert.ok(dom.window.document.getElementById("btn-sync-page-a"));
        assert.equal(dom.window.document.querySelectorAll("#test-navbar button").length, 1);

        await act(async () => {
          root.render(
            wrapWithNavbarSync(
              React.createElement(
                React.Fragment,
                null,
                React.createElement(PageA),
                React.createElement(PageB),
              ),
            ),
          );
        });
        assert.ok(dom.window.document.getElementById("btn-sync-page-b"));
        assert.equal(dom.window.document.querySelectorAll("#test-navbar button").length, 1);

        await act(async () => {
          root.render(wrapWithNavbarSync(React.createElement(PageB)));
        });
        assert.ok(dom.window.document.getElementById("btn-sync-page-b"));

        await act(async () => {
          root.render(wrapWithNavbarSync(React.createElement(NonSyncPage)));
        });
        assert.equal(dom.window.document.querySelectorAll("#test-navbar button").length, 0);
      } finally {
        await act(async () => {
          root.unmount();
        });
      }
    });
  });

  for (const desk of [
    {
      name: "Kluster 2",
      Component: RiwayatSkriningKluster2Container,
      buttonId: "btn-segarkan-k2",
      rwSelectId: "filter-rw-k2",
      periodeSelectId: "filter-periode-k2",
      makeItem: makeK2Item,
    },
    {
      name: "Kluster 3",
      Component: RiwayatSkriningKluster3Container,
      buttonId: "btn-segarkan-k3",
      rwSelectId: "filter-rw-k3",
      periodeSelectId: "filter-periode-k3",
      makeItem: makeK3Item,
    },
  ] as const) {
    await t.test(`2. [${desk.name}] 0 tab, default HARI_INI, spin minimum ~500 ms, cegah klik ganda, & indikator ringkasan`, async () => {
      await withMountedDom("https://posyandu.local/", async ({ dom, container, setFetchHandler }) => {
        let refreshCycle = 0;
        const calls: RecordedFetchCall[] = [];

        setFetchHandler(async (input, init) => {
          const url = String(input);
          const parsed = new URL(url, "https://posyandu.local");
          calls.push({
            url,
            page: parsed.searchParams.get("page"),
            periode: parsed.searchParams.get("periode"),
            rw: parsed.searchParams.get("rw"),
            signal: init?.signal ?? undefined,
          });
          const label = refreshCycle === 0 ? "Awal" : "Terbaru";
          return new Response(
            JSON.stringify({
              items: [desk.makeItem(1, label)],
              total: 1,
              hasMore: false,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        });

        const root = createRoot(container);
        try {
          await act(async () => {
            root.render(wrapWithNavbarSync(React.createElement(desk.Component)));
          });
          await flushMicrotasks();

          // Tidak boleh ada tablist (0 tab)
          assert.equal(
            dom.window.document.querySelectorAll('[role="tab"]').length,
            0,
            `${desk.name}: Halaman Data Riwayat wajib tanpa tab horizontal`,
          );

          // Request awal menggunakan periode=HARI_INI
          const initialRiwayatCall = calls.find((c) => c.url.includes("/riwayat?"));
          assert.ok(initialRiwayatCall, `${desk.name}: Request awal ke endpoint riwayat wajib dikirim`);
          assert.equal(initialRiwayatCall.periode, "HARI_INI", `${desk.name}: Periode default wajib HARI_INI`);

          // Tombol Ekspor Excel selalu tampil di default HARI_INI
          assert.ok(
            container.querySelector('[data-testid="btn-ekspor-excel"]'),
            `${desk.name}: Tombol Ekspor Excel wajib selalu tersedia`,
          );

          assert.ok(container.textContent?.includes("Awal"));

          const btnSegarkan = dom.window.document.getElementById(desk.buttonId) as HTMLButtonElement | null;
          assert.ok(btnSegarkan, `${desk.name}: Tombol #${desk.buttonId} harus tersedia di navbar`);
          assert.equal(btnSegarkan.disabled, false);

          // Ganti ke periode MTD lalu uji tombol Segarkan
          const periodeSelect = dom.window.document.getElementById(desk.periodeSelectId) as HTMLSelectElement;
          await act(async () => {
            periodeSelect.value = "MTD";
            periodeSelect.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
          });
          await flushMicrotasks();

          refreshCycle = 1;
          const callsBeforeClick = calls.filter((c) => c.url.includes("/riwayat?")).length;
          await act(async () => {
            btnSegarkan.click();
          });
          await flushMicrotasks();

          assert.ok(container.textContent?.includes("Terbaru"));
          assert.equal(btnSegarkan.disabled, true);
          const refreshIcon = btnSegarkan.querySelector("svg");
          assert.ok((refreshIcon?.getAttribute("class") ?? "").includes("animate-spin"));
          assert.ok(container.querySelector('[aria-label="Menyinkronkan data"]'));

          await act(async () => {
            btnSegarkan.click();
          });
          assert.equal(
            calls.filter((c) => c.url.includes("/riwayat?")).length - callsBeforeClick,
            1,
          );

          await act(async () => {
            await sleep(560);
          });
          await flushMicrotasks();

          assert.equal(btnSegarkan.disabled, false);
          assert.ok(!(refreshIcon?.getAttribute("class") ?? "").includes("animate-spin"));
          assert.equal(container.querySelector('[aria-label="Menyinkronkan data"]'), null);
        } finally {
          await act(async () => {
            root.unmount();
          });
        }
      });
    });

    await t.test(`3. [${desk.name}] Reset pageRef ke 1 saat refresh manual sehingga infinite scroll lanjut ke halaman 2`, async () => {
      await withMountedDom("https://posyandu.local/", async ({ dom, container, triggerIntersection, setFetchHandler }) => {
        const requestedPages: string[] = [];

        setFetchHandler(async (input) => {
          const url = String(input);
          if (!url.includes("/riwayat?")) {
            return new Response(JSON.stringify({ rw_list: [] }), { status: 200 });
          }
          const parsed = new URL(url, "https://posyandu.local");
          const page = parsed.searchParams.get("page") ?? "1";
          requestedPages.push(page);
          const pageNum = Number(page);
          return new Response(
            JSON.stringify({
              items: [desk.makeItem(pageNum, "Paging")],
              total: 32,
              hasMore: pageNum < 3,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        });

        const root = createRoot(container);
        try {
          await act(async () => {
            const DeskComponent = desk.Component as React.ComponentType<{
              initialPeriode?: "HARI_INI" | "MTD" | "YTD" | "SEMUA";
            }>;
            root.render(wrapWithNavbarSync(React.createElement(DeskComponent, { initialPeriode: "MTD" })));
          });
          await flushMicrotasks();

          await act(async () => {
            triggerIntersection();
          });
          await flushMicrotasks();

          assert.deepEqual(requestedPages, ["1", "2"]);

          const btnSegarkan = dom.window.document.getElementById(desk.buttonId) as HTMLButtonElement;
          await act(async () => {
            btnSegarkan.click();
          });
          await flushMicrotasks();
          await act(async () => {
            await sleep(560);
          });
          await flushMicrotasks();

          assert.deepEqual(requestedPages, ["1", "2", "1"]);

          await act(async () => {
            triggerIntersection();
          });
          await flushMicrotasks();

          assert.deepEqual(requestedPages, ["1", "2", "1", "2"]);
        } finally {
          await act(async () => {
            root.unmount();
          });
        }
      });
    });

    await t.test(`4. [${desk.name}] Anti-race condition: request refresh dibatalkan oleh pergantian filter & unmount aman`, async () => {
      await withMountedDom("https://posyandu.local/", async ({ dom, container, setFetchHandler }) => {
        const pendingRefresh = createDeferred<Response>();
        let refreshSignal: AbortSignal | null | undefined;
        let phase: "init" | "manual-refresh" | "filter-rw" = "init";

        setFetchHandler(async (input, init) => {
          const url = String(input);
          if (!url.includes("/riwayat?")) {
            return new Response(JSON.stringify({ rw_list: [] }), { status: 200 });
          }
          const parsed = new URL(url, "https://posyandu.local");
          const rw = parsed.searchParams.get("rw");

          if (phase === "manual-refresh") {
            refreshSignal = init?.signal;
            return pendingRefresh.promise;
          }
          if (rw === "02") {
            return new Response(
              JSON.stringify({
                items: [desk.makeItem(99, "FilterRW02")],
                total: 1,
                hasMore: false,
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            );
          }
          return new Response(
            JSON.stringify({
              items: [desk.makeItem(1, "DataAwal")],
              total: 1,
              hasMore: false,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        });

        const root = createRoot(container);
        try {
          await act(async () => {
            const DeskComponent = desk.Component as React.ComponentType<{
              initialPeriode?: "HARI_INI" | "MTD" | "YTD" | "SEMUA";
            }>;
            root.render(wrapWithNavbarSync(React.createElement(DeskComponent, { initialPeriode: "MTD" })));
          });
          await flushMicrotasks();

          phase = "manual-refresh";
          const btnSegarkan = dom.window.document.getElementById(desk.buttonId) as HTMLButtonElement;
          await act(async () => {
            btnSegarkan.click();
          });
          assert.equal(btnSegarkan.disabled, true);
          assert.equal(refreshSignal?.aborted, false);

          phase = "filter-rw";
          const rwSelect = dom.window.document.getElementById(desk.rwSelectId) as HTMLSelectElement;
          await act(async () => {
            rwSelect.value = "02";
            rwSelect.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
          });
          await flushMicrotasks();

          assert.equal(refreshSignal?.aborted, true);
          assert.ok(container.textContent?.includes("FilterRW02"));
          assert.equal(btnSegarkan.disabled, false);

          await act(async () => {
            pendingRefresh.resolve(
              new Response(
                JSON.stringify({
                  items: [desk.makeItem(888, "StaleRefresh")],
                  total: 1,
                  hasMore: false,
                }),
                { status: 200, headers: { "Content-Type": "application/json" } },
              ),
            );
          });
          await flushMicrotasks();

          assert.ok(
            container.textContent?.includes("FilterRW02") && !container.textContent?.includes("StaleRefresh"),
          );

          await act(async () => {
            btnSegarkan.click();
          });
          await flushMicrotasks();
          assert.equal(btnSegarkan.disabled, true);

          await act(async () => {
            root.unmount();
          });
          await sleep(560);
        } finally {
          await act(async () => {
            root.unmount();
          });
        }
      });
    });
  }
});
