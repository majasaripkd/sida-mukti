import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
// @ts-expect-error jsdom does not bundle TypeScript declaration files
import { JSDOM } from "jsdom";
import { type QueueCallSignal } from "../src/types/queue";

/**
 * Test logic behavior for queue audio synchronization baseline.
 * Simulates useQueueAudioSync effect execution across:
 * 1. Initial page load / login with existing historical queue call (must NOT play audio).
 * 2. Initial page load / login with pre-existing sessionStorage value from past session (must NOT play audio).
 * 3. Subsequent real-time queue call from Kluster 2 or 3 (MUST play audio).
 * 4. Duplicate / stale poll snapshot (must NOT play audio).
 */

const CALL_VERSION_STORAGE_KEY = "sipm:last-played-queue-call-version";

function isNewerVersion(candidate: string, current: string): boolean {
  try {
    return BigInt(candidate) > BigInt(current);
  } catch {
    return false;
  }
}

class TestQueueAudioSyncHarness {
  private observedCallVersion: string | null = null;
  public playedCalls: Array<{ category: string; queueNumber: number | string }> = [];
  public storage: Record<string, string> = {};

  public triggerEffect(latestCall: { category: string; queueNumber: number | string; version: string } | null) {
    if (!latestCall) return;

    if (this.observedCallVersion === null) {
      this.observedCallVersion = latestCall.version;
      this.storage[CALL_VERSION_STORAGE_KEY] = latestCall.version;
      return;
    }

    if (isNewerVersion(latestCall.version, this.observedCallVersion)) {
      this.observedCallVersion = latestCall.version;
      this.storage[CALL_VERSION_STORAGE_KEY] = latestCall.version;
      this.playedCalls.push({ category: latestCall.category, queueNumber: latestCall.queueNumber });
    }
  }

  public getObservedVersion() {
    return this.observedCallVersion;
  }
}

test("useQueueAudioSync — Inisialisasi Login & Panggilan Real-Time Test Suite", async (t) => {
  await t.test("1. Login ke Meja Pendaftaran dengan antrean aktif/lampau TIDAK memutar audio (§2.5.2)", () => {
    const harness = new TestQueueAudioSyncHarness();

    // Skenario: tab sebelumnya memiliki versi lama di storage dari sesi kemarin/tadi pagi
    harness.storage[CALL_VERSION_STORAGE_KEY] = "2";

    // Kader login, sistem memuat snapshot terkini dari backend (versi 5 dari panggilan sebelumnya)
    harness.triggerEffect({ category: "KLUSTER_2", queueNumber: 1, version: "5" });

    // Audio TIDAK boleh berbunyi saat login/inisialisasi
    assert.strictEqual(
      harness.playedCalls.length,
      0,
      "Suara panggilan antrean TIDAK BOLEH berbunyi saat login/inisialisasi pertama kali",
    );

    // Versi baseline harus tercatat sesuai snapshot terkini
    assert.strictEqual(harness.getObservedVersion(), "5", "Baseline version harus disinkronkan ke 5");
    assert.strictEqual(harness.storage[CALL_VERSION_STORAGE_KEY], "5", "Storage harus dimutakhirkan ke 5");
  });

  await t.test("2. Polling dengan versi yang sama atau lebih kecil TIDAK memutar audio", () => {
    const harness = new TestQueueAudioSyncHarness();

    // Inisialisasi baseline versi 10
    harness.triggerEffect({ category: "KLUSTER_3", queueNumber: 1, version: "10" });
    assert.strictEqual(harness.playedCalls.length, 0);

    // Polling snapshot berikutnya membawa versi yang sama (10)
    harness.triggerEffect({ category: "KLUSTER_3", queueNumber: 1, version: "10" });
    assert.strictEqual(harness.playedCalls.length, 0, "Polling berulang tidak boleh memutar audio");

    // Polling dengan versi lebih kecil (misal race condition network)
    harness.triggerEffect({ category: "KLUSTER_3", queueNumber: 1, version: "9" });
    assert.strictEqual(harness.playedCalls.length, 0, "Versi lebih lama tidak boleh memutar audio");
  });

  await t.test("3. Panggilan baru dari Kluster 2 atau Kluster 3 saat dashboard terbuka HARUS memutar audio secara real-time", () => {
    const harness = new TestQueueAudioSyncHarness();

    // Inisialisasi baseline versi 10
    harness.triggerEffect({ category: "KLUSTER_2", queueNumber: 1, version: "10" });
    assert.strictEqual(harness.playedCalls.length, 0);

    // Kader Kluster 3 menekan tombol panggil -> versi naik menjadi 11
    harness.triggerEffect({ category: "KLUSTER_3", queueNumber: 2, version: "11" });

    assert.strictEqual(harness.playedCalls.length, 1, "Audio harus berbunyi tepat 1 kali untuk panggilan baru");
    assert.deepStrictEqual(harness.playedCalls[0], { category: "KLUSTER_3", queueNumber: 2 });
    assert.strictEqual(harness.getObservedVersion(), "11");
    assert.strictEqual(harness.storage[CALL_VERSION_STORAGE_KEY], "11");

    // Kader Kluster 2 menekan tombol panggil berikutnya -> versi naik menjadi 12
    harness.triggerEffect({ category: "KLUSTER_2", queueNumber: 3, version: "12" });

    assert.strictEqual(harness.playedCalls.length, 2, "Audio harus berbunyi lagi untuk panggilan baru selanjutnya");
    assert.deepStrictEqual(harness.playedCalls[1], { category: "KLUSTER_2", queueNumber: 3 });
  });

  async function runHookSyncScenario(
    scenario: (ctx: {
      renderState: (props: {
        latestCall: QueueCallSignal | null;
        recentCalls: QueueCallSignal[] | null;
        isReady: boolean;
      }) => Promise<void>;
      enqueuedCalls: Array<{ category: string; queueNumber: number | string }>;
      sessionStorage: Storage;
    }) => Promise<void>,
  ) {
    const dom = new JSDOM("<!doctype html><html><body></body></html>", {
      url: "https://localhost:3000/layar-publik",
    });

    const origWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    const origDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
    const origNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const globalObj = globalThis as unknown as Record<string, unknown>;
    const origActEnv = globalObj.IS_REACT_ACT_ENVIRONMENT;

    Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true, writable: true });
    Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true, writable: true });
    Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true, writable: true });
    globalObj.IS_REACT_ACT_ENVIRONMENT = true;

    const { useQueueAudioSync } = await import("../src/hooks/use-queue-audio-sync");
    const { getAudioManager } = await import("../src/lib/audio-manager");
    const manager = getAudioManager();
    manager.init();
    manager.setAudioEnabled(true);
    manager.clearAudioQueue();

    const enqueuedCalls: Array<{ category: string; queueNumber: number | string }> = [];
    const origEnqueue = manager.enqueueCall.bind(manager);
    manager.enqueueCall = async (category: "KLUSTER_2" | "KLUSTER_3", queueNumber: number | string) => {
      enqueuedCalls.push({ category, queueNumber });
      return true;
    };

    function TestSyncProbe(props: {
      latestCall: QueueCallSignal | null;
      recentCalls: QueueCallSignal[] | null;
      isReady: boolean;
    }) {
      useQueueAudioSync(props.latestCall, props.recentCalls, { isReady: props.isReady });
      return null;
    }

    const host = dom.window.document.createElement("div");
    dom.window.document.body.appendChild(host);
    const root = createRoot(host);

    try {
      await scenario({
        renderState: async (props) => {
          await act(async () => {
            root.render(React.createElement(TestSyncProbe, props));
          });
        },
        enqueuedCalls,
        sessionStorage: dom.window.sessionStorage,
      });
    } finally {
      await act(async () => {
        root.unmount();
      });
      manager.enqueueCall = origEnqueue;
      dom.window.close();
      if (origWindow) Object.defineProperty(globalThis, "window", origWindow);
      else delete globalObj.window;
      if (origDocument) Object.defineProperty(globalThis, "document", origDocument);
      else delete globalObj.document;
      if (origNavigator) Object.defineProperty(globalThis, "navigator", origNavigator);
      else delete globalObj.navigator;
      globalObj.IS_REACT_ACT_ENVIRONMENT = origActEnv;
    }
  }

  await t.test("4. Hook useQueueAudioSync nyata — Tab dibuka saat belum ada panggilan (kosong) lalu menerima panggilan pertama dari Dashboard", async () => {
    await runHookSyncScenario(async ({ renderState, enqueuedCalls, sessionStorage }) => {
      // 1. Snapshot belum diterima (isReady: false) -> belum mencatat baseline
      await renderState({ latestCall: null, recentCalls: null, isReady: false });
      assert.strictEqual(sessionStorage.getItem(CALL_VERSION_STORAGE_KEY), null);
      assert.strictEqual(enqueuedCalls.length, 0);

      // 2. Snapshot awal diterima dalam kondisi kosong (belum ada panggilan hari ini, isReady: true)
      await renderState({ latestCall: null, recentCalls: [], isReady: true });
      assert.strictEqual(
        sessionStorage.getItem(CALL_VERSION_STORAGE_KEY),
        "0",
        "Baseline harus diinisialisasi ke '0' saat snapshot awal kosong",
      );
      assert.strictEqual(enqueuedCalls.length, 0, "Tidak ada suara yang berbunyi saat kondisi awal kosong");

      // 3. Panggilan pertama dari menu Dashboard Kluster 2 (versi 4) tiba
      const firstCall: QueueCallSignal = { category: "KLUSTER_2", queueNumber: 1, version: "4" };
      await renderState({ latestCall: firstCall, recentCalls: [firstCall], isReady: true });

      assert.strictEqual(
        enqueuedCalls.length,
        1,
        "Panggilan pertama dari Dashboard HARUS langsung memicu audio di Layar Publik",
      );
      assert.deepStrictEqual(enqueuedCalls[0], { category: "KLUSTER_2", queueNumber: 1 });
      assert.strictEqual(sessionStorage.getItem(CALL_VERSION_STORAGE_KEY), "4");
    });
  });

  await t.test("5. Hook useQueueAudioSync nyata — Tab dibuka saat sudah ada panggilan lama tetap tidak memutar panggilan lama", async () => {
    await runHookSyncScenario(async ({ renderState, enqueuedCalls, sessionStorage }) => {
      const oldCall: QueueCallSignal = { category: "KLUSTER_3", queueNumber: 2, version: "15" };

      // 1. Snapshot awal datang dengan panggilan historis (versi 15)
      await renderState({ latestCall: oldCall, recentCalls: [oldCall], isReady: true });
      assert.strictEqual(enqueuedCalls.length, 0, "Panggilan historis pada snapshot awal TIDAK boleh berbunyi");
      assert.strictEqual(sessionStorage.getItem(CALL_VERSION_STORAGE_KEY), "15");

      // 2. Panggilan baru berikutnya (versi 16) datang -> HARUS berbunyi
      const newCall: QueueCallSignal = { category: "KLUSTER_2", queueNumber: 5, version: "16" };
      await renderState({ latestCall: newCall, recentCalls: [newCall, oldCall], isReady: true });
      assert.strictEqual(enqueuedCalls.length, 1);
      assert.deepStrictEqual(enqueuedCalls[0], { category: "KLUSTER_2", queueNumber: 5 });
    });
  });
});
