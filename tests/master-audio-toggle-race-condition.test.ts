/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";

import {
  setMasterAudioLocalState,
  ensureMasterAudioEnabledForDesk,
  useMasterAudio,
  MASTER_AUDIO_STORAGE_KEY,
} from "../src/hooks/use-master-audio";
import {
  setTvAudioEnabled,
  useTvAudio,
  TV_AUDIO_STORAGE_KEY,
} from "../src/hooks/use-tv-audio";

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

function captureHook(): ReturnType<typeof useMasterAudio> {
  let captured: ReturnType<typeof useMasterAudio> | null = null;
  function TestHookComponent() {
    captured = useMasterAudio();
    return null;
  }
  renderToStaticMarkup(React.createElement(TestHookComponent));
  return captured!;
}

function captureTvHook(): ReturnType<typeof useTvAudio> {
  let captured: ReturnType<typeof useTvAudio> | null = null;
  function TestTvHookComponent() {
    captured = useTvAudio();
    return null;
  }
  renderToStaticMarkup(React.createElement(TestTvHookComponent));
  return captured!;
}

test("Master Audio Toggle Anti-Bounce & Race Condition Protection Test Suite", async (t) => {
  const origWindow = (globalThis as any).window;
  const origFetch = (globalThis as any).fetch;

  t.beforeEach(() => {
    const mockStorage = new MockStorage();
    (globalThis as any).window = {
      localStorage: mockStorage,
      sessionStorage: new MockStorage(),
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    };
  });

  t.afterEach(() => {
    (globalThis as any).window = origWindow;
    (globalThis as any).fetch = origFetch;
  });

  await t.test("1. setMasterAudioLocalState — Pembaruan manual langsung tanpa isRemoteSync selalu diterapkan", () => {
    setMasterAudioLocalState(true);
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(MASTER_AUDIO_STORAGE_KEY),
      "true",
      "Manual update ke true harus tersimpan di storage",
    );

    setMasterAudioLocalState(false);
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(MASTER_AUDIO_STORAGE_KEY),
      "false",
      "Manual update ke false harus tersimpan di storage",
    );
  });

  await t.test("2. Anti-Bounce: Sinkronisasi remote sync diabaikan saat mutasi baru saja dilakukan", async () => {
    // Setup state awal: false
    setMasterAudioLocalState(false);

    // Mock fetch untuk endpoint audio-master-switch
    let postCallCount = 0;
    (globalThis as any).fetch = async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        postCallCount++;
        // Simulasi latensi jaringan 50ms
        await new Promise((resolve) => setTimeout(resolve, 50));
        return {
          ok: true,
          json: async () => ({
            success: true,
            enabled: true,
            isAudioMasterEnabled: true,
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          enabled: false,
          isAudioMasterEnabled: false,
        }),
      };
    };

    const hook = captureHook();

    // Simulasi klik pengguna untuk mengaktifkan suara
    const togglePromise = hook.toggleMasterAudio();

    // Verifikasi optimistic UI update seketika berubah menjadi true (ON)
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(MASTER_AUDIO_STORAGE_KEY),
      "true",
      "Optimistic UI harus langsung mengubah storage menjadi true",
    );

    // Simulasi respons polling usang tiba dari server saat request mutasi masih berjalan
    // (Misalnya respon polling snapshot yang dikirim sebelum POST dieksekusi)
    setMasterAudioLocalState(false, { isRemoteSync: true });

    // Verifikasi tombol toggle TIDAK memantul kembali ke false!
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(MASTER_AUDIO_STORAGE_KEY),
      "true",
      "State TIDAK BOLEH memantul kembali ke false akibat remote sync usang",
    );

    // Tunggu mutasi POST selesai
    await togglePromise;
    assert.strictEqual(postCallCount, 1, "POST request wajib terkirim ke server");

    // Sekalipun polling snapshot usang tiba sesaat setelah POST (dalam settling window 2.5s):
    setMasterAudioLocalState(false, { isRemoteSync: true });

    // Verifikasi tetap true
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(MASTER_AUDIO_STORAGE_KEY),
      "true",
      "State tetap terlindungi dari polling usang sesaat setelah mutasi selesai",
    );
  });

  await t.test("3. refreshMasterAudio dibatalkan saat toggle diklik agar GET tertunda tidak menimpa state baru", async () => {
    // Setup state awal: false
    setMasterAudioLocalState(false);

    let getAborted = false;
    (globalThis as any).fetch = async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        return {
          ok: true,
          json: async () => ({ success: true, enabled: true, isAudioMasterEnabled: true }),
        };
      }
      // GET request yang tertunda
      if (init?.signal) {
        init.signal.addEventListener("abort", () => {
          getAborted = true;
        });
      }
      // Tunggu lebih lama dari mutasi
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (init?.signal?.aborted) {
        throw new Error("Aborted");
      }
      return {
        ok: true,
        json: async () => ({ enabled: false, isAudioMasterEnabled: false }),
      };
    };

    const hook = captureHook();

    // 1. Modal dibuka -> pemicuan refreshMasterAudio
    const refreshPromise = hook.refreshMasterAudio();

    // 2. Pengguna langsung mengklik toggle (POST) sebelum refresh selesai
    await hook.toggleMasterAudio();

    // Tunggu refresh selesai (atau teraborsi)
    await refreshPromise;

    // Verifikasi GET request teraborsi
    assert.strictEqual(getAborted, true, "GET request dari refreshMasterAudio harus dibatalkan saat user mengklik toggle");

    // Verifikasi state akhir tetap true (tidak tertimpa respon GET lama)
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(MASTER_AUDIO_STORAGE_KEY),
      "true",
      "State akhir harus tetap true tanpa berbalik nonaktif",
    );
  });

  await t.test("4. Begitu juga sebaliknya: Mematikan suara (true -> false) terlindungi dari pantulan", async () => {
    // Setup state awal: true
    setMasterAudioLocalState(true);

    (globalThis as any).fetch = async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        return {
          ok: true,
          json: async () => ({ success: true, enabled: false, isAudioMasterEnabled: false }),
        };
      }
      return {
        ok: true,
        json: async () => ({ enabled: true, isAudioMasterEnabled: true }),
      };
    };

    const hook = captureHook();
    const togglePromise = hook.toggleMasterAudio();

    // Optimistic UI update: langsung false
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(MASTER_AUDIO_STORAGE_KEY),
      "false",
      "Optimistic UI harus langsung false",
    );

    // Stale snapshot tiba membawa 'true'
    setMasterAudioLocalState(true, { isRemoteSync: true });

    // Verifikasi tidak memantul kembali ke true
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(MASTER_AUDIO_STORAGE_KEY),
      "false",
      "Tidak boleh memantul kembali ke true saat menonaktifkan suara",
    );

    await togglePromise;

    // Settling guard: stale polling respon tetap diabaikan
    setMasterAudioLocalState(true, { isRemoteSync: true });
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(MASTER_AUDIO_STORAGE_KEY),
      "false",
      "Tetap false setelah mutasi selesai",
    );
  });

  await t.test("5. Audio 1 (useTvAudio) Anti-Bounce, Abort GET usang, dan Settling Guard", async () => {
    setTvAudioEnabled(false);

    let getAborted = false;
    let postBody: Record<string, unknown> | null = null;
    (globalThis as any).fetch = async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        postBody = JSON.parse(String(init.body ?? "{}"));
        await new Promise((resolve) => setTimeout(resolve, 40));
        return {
          ok: true,
          json: async () => ({
            success: true,
            enabled: true,
            isAudioMasterEnabled: true,
            isTvAudioEnabled: true,
          }),
        };
      }
      if (init?.signal) {
        init.signal.addEventListener("abort", () => {
          getAborted = true;
        });
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (init?.signal?.aborted) {
        throw new Error("Aborted");
      }
      return {
        ok: true,
        json: async () => ({
          enabled: true,
          isAudioMasterEnabled: true,
          isTvAudioEnabled: false,
        }),
      };
    };

    const tvHook = captureTvHook();
    const refreshPromise = tvHook.refreshTvAudio();
    const togglePromise = tvHook.toggleTvAudio(true);

    // Optimistic UI langsung menjadi true
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(TV_AUDIO_STORAGE_KEY),
      "true",
      "Optimistic UI Audio 1 wajib langsung true",
    );

    // Stale remote sync tidak boleh memantulkan kembali ke false
    setTvAudioEnabled(false, { isRemoteSync: true });
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(TV_AUDIO_STORAGE_KEY),
      "true",
      "Audio 1 tidak boleh memantul kembali ke false selama mutasi",
    );

    const result = await togglePromise;
    await refreshPromise;

    assert.strictEqual(getAborted, true, "GET refreshTvAudio usang wajib dibatalkan saat toggle Audio 1");
    assert.deepStrictEqual(postBody, { isTvAudioEnabled: true });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.isTvAudioEnabled, true);
    assert.strictEqual(result.isAudioMasterEnabled, true);

    // Settling window setelah POST selesai
    setTvAudioEnabled(false, { isRemoteSync: true });
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(TV_AUDIO_STORAGE_KEY),
      "true",
      "Audio 1 tetap true selama jendela settling 2500ms",
    );
  });

  await t.test("6. Audio 1 (useTvAudio) rollback otomatis saat request POST gagal", async () => {
    setTvAudioEnabled(true);

    (globalThis as any).fetch = async () => ({
      ok: false,
      status: 500,
      json: async () => ({ error: "Server error" }),
    });

    const tvHook = captureTvHook();
    const result = await tvHook.toggleTvAudio(false);

    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.isTvAudioEnabled, true);
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(TV_AUDIO_STORAGE_KEY),
      "true",
      "State Audio 1 wajib rollback ke true ketika POST gagal",
    );
  });

  await t.test("7. ensureMasterAudioEnabledForDesk hanya mengaktifkan master tanpa mengubah Audio 1 (TV)", async () => {
    setMasterAudioLocalState(false, { skipChildReset: true });
    setTvAudioEnabled(false);

    let capturedBody: Record<string, unknown> | null = null;
    (globalThis as any).fetch = async (_url: string, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body ?? "{}"));
      return {
        ok: true,
        json: async () => ({
          success: true,
          enabled: true,
          isAudioMasterEnabled: true,
          isTvAudioEnabled: false,
        }),
      };
    };

    const ok = await ensureMasterAudioEnabledForDesk();
    assert.strictEqual(ok, true);
    assert.deepStrictEqual(capturedBody, { enabled: true, isAudioMasterEnabled: true });
    assert.strictEqual(
      Object.prototype.hasOwnProperty.call(capturedBody, "isTvAudioEnabled"),
      false,
      "Helper tidak boleh mengirimkan field isTvAudioEnabled ke server",
    );
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(MASTER_AUDIO_STORAGE_KEY),
      "true",
    );
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(TV_AUDIO_STORAGE_KEY),
      "false",
      "Audio 1 (TV) wajib tetap false saat helper master untuk Audio 2 dipanggil",
    );

    // Uji rollback saat gagal tidak menyentuh Audio 1
    setMasterAudioLocalState(false, { skipChildReset: true });
    setTvAudioEnabled(true);
    (globalThis as any).fetch = async () => ({
      ok: false,
      status: 500,
      json: async () => ({}),
    });

    const failedOk = await ensureMasterAudioEnabledForDesk();
    assert.strictEqual(failedOk, false);
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(MASTER_AUDIO_STORAGE_KEY),
      "false",
    );
    assert.strictEqual(
      (globalThis as any).window.localStorage.getItem(TV_AUDIO_STORAGE_KEY),
      "true",
      "Rollback ensureMasterAudioEnabledForDesk tidak boleh mematikan Audio 1",
    );
  });
});
