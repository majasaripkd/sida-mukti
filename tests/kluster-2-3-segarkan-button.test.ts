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
    hasPendingAnnualScreening: false,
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
  tab: string | null;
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

test("Tombol Segarkan Riwayat Skrining Kluster 2 & Kluster 3 (500ms spin, indikator ringan, reset page, & anti-race condition)", async (t) => {
  const { RiwayatSkriningKluster2Container } = await import(
    "../src/components/kluster-2/riwayat-skrining-container"
  );
  const { RiwayatSkriningKluster3Container } = await import(
    "../src/components/kluster-3/riwayat-skrining-container"
  );

  await t.test("1. Pengaman Database Testing & Struktur Kode Konsisten K2 & K3", () => {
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
      assert.ok(src.includes('aria-label="Segarkan"'), `${label}: label Segarkan wajib dipertahankan`);
      assert.ok(src.includes('aria-label="Menyinkronkan data"'), `${label}: indikator spinner ringkasan data wajib ada`);
      assert.ok(src.includes("isLatestActiveRequest()"), `${label}: penjaga race condition pada request aktif wajib ada`);
    }
    assert.ok(k2Src.includes("setPage(1);"), "Kluster 2: handleManualRefresh wajib mereset state page ke 1");
  });

  for (const desk of [
    {
      name: "Kluster 2",
      Component: RiwayatSkriningKluster2Container,
      arsipTabLabel: "Arsip K2",
      buttonId: "btn-segarkan-k2",
      rwSelectId: "filter-rw-k2",
      makeItem: makeK2Item,
    },
    {
      name: "Kluster 3",
      Component: RiwayatSkriningKluster3Container,
      arsipTabLabel: "Arsip K3",
      buttonId: "btn-segarkan-k3",
      rwSelectId: "filter-rw-k3",
      makeItem: makeK3Item,
    },
  ] as const) {
    await t.test(`2. [${desk.name}] Spin minimum ~500 ms, update instan, cegah klik ganda, & indikator ringkasan`, async () => {
      await withMountedDom("https://posyandu.local/", async ({ dom, container, setFetchHandler }) => {
        let refreshCycle = 0;
        const calls: RecordedFetchCall[] = [];

        setFetchHandler(async (input, init) => {
          const url = String(input);
          const parsed = new URL(url, "https://posyandu.local");
          calls.push({
            url,
            page: parsed.searchParams.get("page"),
            tab: parsed.searchParams.get("tab"),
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
            root.render(
              React.createElement(
                AppRouterContext.Provider,
                { value: createMockRouter() },
                React.createElement(desk.Component),
              ),
            );
          });
          await flushMicrotasks();

          // Pindah ke Tab Arsip K2/K3 tempat tombol Segarkan berada
          const arsipTab = Array.from(dom.window.document.querySelectorAll('[role="tab"]')).find(
            (el) => el.textContent?.trim() === desk.arsipTabLabel,
          ) as HTMLButtonElement | undefined;
          assert.ok(arsipTab, `${desk.name}: Tab ${desk.arsipTabLabel} harus ditemukan`);

          await act(async () => {
            arsipTab.click();
          });
          await flushMicrotasks();

          assert.ok(container.textContent?.includes("Awal"), `${desk.name}: Data awal harus tampil`);

          const btnSegarkan = dom.window.document.getElementById(desk.buttonId) as HTMLButtonElement | null;
          assert.ok(btnSegarkan, `${desk.name}: Tombol #${desk.buttonId} harus tersedia`);
          assert.equal(btnSegarkan.disabled, false);

          // Klik Segarkan saat server merespons instan (< 10 ms)
          refreshCycle = 1;
          const callsBeforeClick = calls.length;
          await act(async () => {
            btnSegarkan.click();
          });
          await flushMicrotasks();

          // Data kartu wajib langsung diperbarui tanpa menunggu 500 ms selesai
          assert.ok(
            container.textContent?.includes("Terbaru"),
            `${desk.name}: State daftar kartu harus langsung diperbarui dengan data terbaru`,
          );

          // Dalam jendela < 500 ms, tombol masih terkunci, ikon berputar, dan spinner ringkasan tampil
          assert.equal(btnSegarkan.disabled, true, `${desk.name}: Tombol harus disabled selama minimal ~500 ms`);
          const refreshIcon = btnSegarkan.querySelector("svg");
          assert.ok(refreshIcon, `${desk.name}: Ikon RefreshCw harus dirender`);
          assert.ok(
            (refreshIcon.getAttribute("class") ?? "").includes("animate-spin"),
            `${desk.name}: Ikon RefreshCw wajib mempertahankan kelas animate-spin selama >= 500 ms`,
          );
          const summarySpinner = container.querySelector('[aria-label="Menyinkronkan data"]');
          assert.ok(
            summarySpinner,
            `${desk.name}: Spinner ringan di samping teks ringkasan data wajib muncul saat isRefreshing aktif`,
          );

          // Klik ulang saat disabled tidak memicu request ganda
          await act(async () => {
            btnSegarkan.click();
          });
          assert.equal(
            calls.length - callsBeforeClick,
            1,
            `${desk.name}: Klik ganda selama proses berlangsung tidak boleh memicu request tambahan`,
          );

          // Tunggu melewati batas 500 ms
          await act(async () => {
            await sleep(560);
          });
          await flushMicrotasks();

          assert.equal(btnSegarkan.disabled, false, `${desk.name}: Tombol kembali aktif setelah ~500 ms`);
          assert.ok(
            !(refreshIcon.getAttribute("class") ?? "").includes("animate-spin"),
            `${desk.name}: Animasi putar berhenti setelah ~500 ms`,
          );
          assert.equal(
            container.querySelector('[aria-label="Menyinkronkan data"]'),
            null,
            `${desk.name}: Spinner ringkasan hilang setelah penyegaran selesai`,
          );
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
          const parsed = new URL(String(input), "https://posyandu.local");
          const page = parsed.searchParams.get("page") ?? "1";
          const tab = parsed.searchParams.get("tab") ?? "";
          if (tab.startsWith("arsip")) {
            requestedPages.push(page);
          }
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
            root.render(
              React.createElement(
                AppRouterContext.Provider,
                { value: createMockRouter() },
                React.createElement(desk.Component),
              ),
            );
          });
          await flushMicrotasks();

          const arsipTab = Array.from(dom.window.document.querySelectorAll('[role="tab"]')).find(
            (el) => el.textContent?.trim() === desk.arsipTabLabel,
          ) as HTMLButtonElement;
          await act(async () => {
            arsipTab.click();
          });
          await flushMicrotasks();

          // Scroll ke halaman 2
          await act(async () => {
            triggerIntersection();
          });
          await flushMicrotasks();

          assert.deepEqual(requestedPages, ["1", "2"], `${desk.name}: Scroll pertama harus memuat halaman 1 lalu 2`);

          // Klik Segarkan: harus reset page ke 1 dan fetch page 1
          const btnSegarkan = dom.window.document.getElementById(desk.buttonId) as HTMLButtonElement;
          await act(async () => {
            btnSegarkan.click();
          });
          await flushMicrotasks();
          await act(async () => {
            await sleep(560);
          });
          await flushMicrotasks();

          assert.deepEqual(
            requestedPages,
            ["1", "2", "1"],
            `${desk.name}: Refresh manual wajib memuat ulang halaman 1`,
          );

          // Scroll lagi setelah Segarkan: harus memanggil page 2 (bukan meloncati ke page 3!)
          await act(async () => {
            triggerIntersection();
          });
          await flushMicrotasks();

          assert.deepEqual(
            requestedPages,
            ["1", "2", "1", "2"],
            `${desk.name}: Setelah refresh manual, infinite scroll wajib berurutan ke halaman 2`,
          );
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
        let phase: "init" | "arsip" | "manual-refresh" | "filter-rw" = "init";

        setFetchHandler(async (input, init) => {
          const parsed = new URL(String(input), "https://posyandu.local");
          const tab = parsed.searchParams.get("tab") ?? "";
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
              items: [desk.makeItem(1, tab === "riwayat-hari-ini" ? "HariIni" : "Arsip")],
              total: 1,
              hasMore: false,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        });

        const root = createRoot(container);
        try {
          await act(async () => {
            root.render(
              React.createElement(
                AppRouterContext.Provider,
                { value: createMockRouter() },
                React.createElement(desk.Component),
              ),
            );
          });
          await flushMicrotasks();

          // Pastikan pada tab Riwayat Hari Ini, indikator spinner manual refresh tidak aktif saat polling/load awal
          assert.equal(
            container.querySelector('[aria-label="Menyinkronkan data"]'),
            null,
            `${desk.name}: Tab Riwayat Hari Ini tidak menampilkan spinner manual refresh saat load normal`,
          );

          // Pindah ke tab Arsip
          phase = "arsip";
          const arsipTab = Array.from(dom.window.document.querySelectorAll('[role="tab"]')).find(
            (el) => el.textContent?.trim() === desk.arsipTabLabel,
          ) as HTMLButtonElement;
          await act(async () => {
            arsipTab.click();
          });
          await flushMicrotasks();

          // Trigger manual refresh yang menggantung
          phase = "manual-refresh";
          const btnSegarkan = dom.window.document.getElementById(desk.buttonId) as HTMLButtonElement;
          await act(async () => {
            btnSegarkan.click();
          });
          assert.equal(btnSegarkan.disabled, true);
          assert.equal(refreshSignal?.aborted, false);

          // Sebelum manual refresh selesai, ubah filter RW -> memicu abort pada refresh lama
          phase = "filter-rw";
          const rwSelect = dom.window.document.getElementById(desk.rwSelectId) as HTMLSelectElement;
          assert.ok(rwSelect, `${desk.name}: Select RW #${desk.rwSelectId} harus ditemukan`);
          await act(async () => {
            rwSelect.value = "02";
            rwSelect.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
          });
          await flushMicrotasks();

          assert.equal(
            refreshSignal?.aborted,
            true,
            `${desk.name}: Pergantian filter harus membatalkan request refresh sebelumnya melalui AbortController`,
          );
          assert.ok(
            container.textContent?.includes("FilterRW02"),
            `${desk.name}: Data hasil filter RW terbaru wajib tampil`,
          );
          assert.equal(
            btnSegarkan.disabled,
            false,
            `${desk.name}: Status isRefreshing tidak boleh tersangkut true setelah dibatalkan filter baru`,
          );

          // Selesaikan promise lama yang sudah aborted: tidak boleh menimpa state baru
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
            `${desk.name}: Respons lama yang sudah dibatalkan tidak boleh menimpa data aktif terbaru`,
          );

          // Uji unmount di tengah timer 500 ms: tidak boleh error
          phase = "filter-rw";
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

    await t.test(`5. [${desk.name}] Lintas tab: pindah ke Riwayat Hari Ini saat refresh aktif mereset isRefreshing & polling background tetap normal`, async () => {
      await withMountedDom("https://posyandu.local/", async ({ dom, container, setFetchHandler }) => {
        const pendingArsipRefresh = createDeferred<Response>();
        let phase: "init" | "arsip" | "pending-refresh" | "back-today" = "init";
        let todayFetchCount = 0;

        setFetchHandler(async (input) => {
          const parsed = new URL(String(input), "https://posyandu.local");
          const tab = parsed.searchParams.get("tab") ?? "";
          if (tab === "riwayat-hari-ini") {
            todayFetchCount += 1;
          }
          if (phase === "pending-refresh" && tab.startsWith("arsip")) {
            return pendingArsipRefresh.promise;
          }
          return new Response(
            JSON.stringify({
              items: [desk.makeItem(1, tab === "riwayat-hari-ini" ? "HariIni" : "Arsip")],
              total: 1,
              hasMore: false,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        });

        const root = createRoot(container);
        try {
          await act(async () => {
            root.render(
              React.createElement(
                AppRouterContext.Provider,
                { value: createMockRouter() },
                React.createElement(desk.Component),
              ),
            );
          });
          await flushMicrotasks();

          const tabs = Array.from(dom.window.document.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
          const todayTab = tabs.find((el) => el.textContent?.trim() === "Riwayat Hari Ini")!;
          const arsipTab = tabs.find((el) => el.textContent?.trim() === desk.arsipTabLabel)!;

          // Pindah ke Arsip
          phase = "arsip";
          await act(async () => {
            arsipTab.click();
          });
          await flushMicrotasks();

          // Mulai manual refresh yang belum selesai
          phase = "pending-refresh";
          const btnSegarkan = dom.window.document.getElementById(desk.buttonId) as HTMLButtonElement;
          await act(async () => {
            btnSegarkan.click();
          });
          assert.equal(btnSegarkan.disabled, true);

          // Pindah kembali ke Tab Riwayat Hari Ini saat refresh masih berlangsung
          phase = "back-today";
          const countBeforeSwitch = todayFetchCount;
          await act(async () => {
            todayTab.click();
          });
          await flushMicrotasks();

          assert.ok(todayFetchCount > countBeforeSwitch, `${desk.name}: Tab Riwayat Hari Ini harus memuat data baru`);
          assert.equal(
            container.querySelector('[aria-label="Menyinkronkan data"]'),
            null,
            `${desk.name}: Spinner manual refresh harus bersih setelah berpindah ke Riwayat Hari Ini`,
          );

          // Kembali lagi ke Arsip untuk memastikan tombol Segarkan tidak terkunci
          await act(async () => {
            arsipTab.click();
          });
          await flushMicrotasks();
          const btnAfterReturn = dom.window.document.getElementById(desk.buttonId) as HTMLButtonElement;
          assert.equal(
            btnAfterReturn.disabled,
            false,
            `${desk.name}: Tombol Segarkan harus siap digunakan kembali setelah perpindahan tab`,
          );

          pendingArsipRefresh.resolve(
            new Response(JSON.stringify({ items: [], total: 0, hasMore: false }), { status: 200 }),
          );
          await flushMicrotasks();
        } finally {
          await act(async () => {
            root.unmount();
          });
        }
      });
    });
  }
});
