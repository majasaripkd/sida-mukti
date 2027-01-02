// Mock server-only sebelum memuat modul server (sama seperti test suite lainnya)
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (
  request: string,
  parent: unknown,
  isMain: boolean
) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

// Load safety sensor terlebih dahulu agar seluruh pengujian terkunci ke sida_mukti_test
import "./safety-sensor";

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  FRIENDLY_INVALID_RESPONSE_MESSAGE,
  FRIENDLY_NETWORK_ERROR_MESSAGE,
  FRIENDLY_OFFLINE_ERROR_MESSAGE,
  FRIENDLY_TIMEOUT_ERROR_MESSAGE,
  NetworkRequestError,
  RequestTimeoutError,
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  isInvalidJsonResponseError,
  isNetworkError,
  isTimeoutError,
  normalizeClientError,
  readJsonSafely,
} from "../src/lib/fetch-client";

const ROOT_DIR = path.resolve(process.cwd());

function readWorkspaceFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), "utf8");
}

function withMockedNavigatorOnline<T>(onLine: boolean, fn: () => Promise<T> | T): Promise<T> | T {
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    writable: true,
    value: { ...(originalDescriptor?.value ?? {}), onLine },
  });

  const restore = () => {
    if (originalDescriptor) {
      Object.defineProperty(globalThis, "navigator", originalDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, "navigator");
    }
  };

  try {
    const result = fn();
    if (result && typeof (result as Promise<T>).then === "function") {
      return (result as Promise<T>).finally(restore);
    }
    restore();
    return result;
  } catch (err) {
    restore();
    throw err;
  }
}

test("Penanganan Error Jaringan, AbortError, Retry GET, PWA, & DB Testing Aman", async (t) => {
  await t.test("1. Safety Sensor & Pengujian Terisolasi di sida_mukti_test (dengan Pembersihan)", async () => {
    const prisma = (await import("../src/lib/prisma")).default;
    const dbUrl = process.env.DATABASE_URL ?? "";
    const parsedDbUrl = new URL(dbUrl);
    assert.equal(
      parsedDbUrl.pathname,
      "/sida_mukti_test",
      `DATABASE_URL harus menuju database testing sida_mukti_test, terbaca: ${parsedDbUrl.pathname}`,
    );
    assert.ok(
      !/^\/neondb$/i.test(parsedDbUrl.pathname),
      "Dilarang menyentuh database produksi neondb",
    );

    const akunCount = await prisma.akun_modul.count();
    assert.ok(akunCount >= 0, "Koneksi Prisma ke sida_mukti_test harus berjalan normal");

    // Uji siklus buat-baca-hapus notifikasi percobaan pada database testing lalu bersihkan kembali
    const bidan = await prisma.akun_modul.findUnique({ where: { nama_modul: "Bidan" } });
    if (bidan) {
      const beforeCount = await prisma.notifikasi.count({
        where: { akun_modul_id: bidan.id },
      });

      const createdTestNotif = await prisma.notifikasi.create({
        data: {
          akun_modul_id: bidan.id,
          isi_notifikasi: "__TEST_NETWORK_ERROR_HANDLING__",
          status_baca: false,
        },
      });

      try {
        const fetched = await prisma.notifikasi.findUnique({
          where: { id: createdTestNotif.id },
        });
        assert.ok(fetched, "Data testing harus terbaca dari sida_mukti_test");
      } finally {
        await prisma.notifikasi.delete({
          where: { id: createdTestNotif.id },
        });
      }

      const afterCount = await prisma.notifikasi.count({
        where: { akun_modul_id: bidan.id },
      });
      assert.equal(
        afterCount,
        beforeCount,
        "Seluruh data testing sementara harus bersih kembali seperti semula",
      );
    }

    await prisma.$disconnect();
  });

  await t.test("2. Normalisasi Error Jaringan Browser -> Pesan Ramah Indonesia (Tanpa Failed to fetch)", async () => {
    const technicalErrors: unknown[] = [
      new TypeError("Failed to fetch"),
      new Error("NetworkError when attempting to fetch resource."),
      new TypeError("Load failed"),
      new Error("Workbox error: no-response"),
      new Error("net::ERR_INTERNET_DISCONNECTED"),
    ];

    await withMockedNavigatorOnline(true, () => {
      const warnings: unknown[][] = [];
      const origWarn = console.warn;
      console.warn = (...args: unknown[]) => {
        warnings.push(args);
      };

      try {
        for (const err of technicalErrors) {
          assert.equal(isNetworkError(err), true, `Harus terdeteksi sebagai network error: ${String(err)}`);
          const msg = getFriendlyErrorMessage(err, "Gagal memproses.", "test/network");
          assert.equal(msg, FRIENDLY_NETWORK_ERROR_MESSAGE);
          assert.equal(msg.toLowerCase().includes("failed to fetch"), false);
          assert.equal(msg.toLowerCase().includes("networkerror"), false);
        }
        assert.equal(
          warnings.length,
          technicalErrors.length,
          "Error teknis asli tetap dicatat ke console.warn untuk debugging",
        );
      } finally {
        console.warn = origWarn;
      }
    });

    await withMockedNavigatorOnline(false, () => {
      const msg = getFriendlyErrorMessage(
        new TypeError("Failed to fetch"),
        "Gagal memproses.",
        "test/offline",
      );
      assert.equal(msg, FRIENDLY_OFFLINE_ERROR_MESSAGE);
    });
  });

  await t.test("3. Deteksi AbortError Diabaikan Diam-Diam, TimeoutError Tetap Terlaporkan", () => {
    const abortDom = new DOMException("The operation was aborted.", "AbortError");
    const abortErr = new Error("signal is aborted without reason");
    abortErr.name = "AbortError";
    const abortMsgOnly = new Error("The user aborted a request.");

    const warnings: unknown[][] = [];
    const origWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args);
    };

    try {
      for (const err of [abortDom, abortErr, abortMsgOnly]) {
        assert.equal(isAbortError(err), true);
        assert.equal(isNetworkError(err), false);
        const normalized = normalizeClientError(err, "Fallback", "test/abort");
        assert.equal(normalized.isAborted, true);
        assert.equal(normalized.message, "");
      }
      assert.equal(warnings.length, 0, "AbortError tidak boleh mencemari console.warn");

      const timeoutErr = new RequestTimeoutError();
      assert.equal(isAbortError(timeoutErr), false);
      assert.equal(isTimeoutError(timeoutErr), true);
      assert.equal(
        getFriendlyErrorMessage(timeoutErr, "Fallback", "test/timeout"),
        FRIENDLY_TIMEOUT_ERROR_MESSAGE,
      );

      const syntaxErr = new SyntaxError("Unexpected token '<', \"<!DOCTYPE\" is not valid JSON");
      assert.equal(isInvalidJsonResponseError(syntaxErr), true);
      assert.equal(
        getFriendlyErrorMessage(syntaxErr, "Fallback", "test/html-proxy"),
        FRIENDLY_INVALID_RESPONSE_MESSAGE,
      );
    } finally {
      console.warn = origWarn;
    }
  });

  await t.test("4. Pesan Error Bisnis Backend & Helper Payload Tidak Pernah Tertimpa", () => {
    const origWarn = console.warn;
    console.warn = () => {};

    try {
      const businessMessages = [
        "NIK sudah terdaftar.",
        "Warga telah didaftarkan di antrean hari ini pada Meja Kluster 2.",
        "Sandi lama salah",
        "Nomor antrean sedang dipanggil.",
      ];

      for (const msg of businessMessages) {
        assert.equal(isNetworkError(new Error(msg)), false);
        assert.equal(
          getFriendlyErrorMessage(new Error(msg), "Fallback umum", "test/business"),
          msg,
          `Pesan bisnis "${msg}" wajib dipertahankan utuh`,
        );
      }

      assert.equal(
        extractResponseErrorMessage({ error: "NIK sudah terdaftar." }, "Fallback"),
        "NIK sudah terdaftar.",
      );
      assert.equal(
        extractResponseErrorMessage({ message: "Antrean sudah dilewati." }, "Fallback"),
        "Antrean sudah dilewati.",
      );
      assert.equal(extractResponseErrorMessage(null, "Fallback"), "Fallback");
    } finally {
      console.warn = origWarn;
    }
  });

  await t.test("5. fetchClient: Auto-Retry Ringan Khusus GET & Anti-Duplikasi Mutasi", async () => {
    const origFetch = globalThis.fetch;
    const origWarn = console.warn;
    console.warn = () => {};

    try {
      await withMockedNavigatorOnline(true, async () => {
        // 5a. GET gagal jaringan lalu 503 lalu berhasil pada percobaan ke-3 (retries dibatasi maksimal 2)
        let getCalls = 0;
        globalThis.fetch = (async () => {
          getCalls++;
          if (getCalls === 1) {
            throw new TypeError("Failed to fetch");
          }
          if (getCalls === 2) {
            return new Response(JSON.stringify({ error: "Cold start" }), { status: 503 });
          }
          return new Response(JSON.stringify({ ok: true, attempt: getCalls }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }) as typeof fetch;

        const res = await fetchClient("/api/test-get", {
          method: "GET",
          retries: 5, // sengaja > MAX_GET_RETRIES untuk menguji batas maksimal 2
          retryDelayMs: 5,
          timeoutMs: 2_000,
        });
        assert.equal(getCalls, 3, "GET hanya boleh mencoba ulang maksimal 2 kali (total 3 panggilan)");
        assert.equal(res.status, 200);
        const body = await readJsonSafely<{ ok: boolean; attempt: number }>(res);
        assert.deepEqual(body, { ok: true, attempt: 3 });

        // 5b. Mutasi (POST, PATCH, PUT, DELETE) TIDAK PERNAH boleh retry otomatis
        for (const method of ["POST", "PATCH", "PUT", "DELETE"] as const) {
          let mutCalls = 0;
          globalThis.fetch = (async () => {
            mutCalls++;
            throw new TypeError("Failed to fetch");
          }) as typeof fetch;

          await assert.rejects(
            () =>
              fetchClient("/api/test-mutation", {
                method,
                retries: 2, // harus dipaksa menjadi 0 oleh fetchClient
                retryDelayMs: 5,
                timeoutMs: 2_000,
              }),
            (err: unknown) =>
              err instanceof NetworkRequestError && err.message === FRIENDLY_NETWORK_ERROR_MESSAGE,
          );
          assert.equal(mutCalls, 1, `Mutasi ${method} tidak boleh auto-retry untuk mencegah duplikasi data`);
        }

        // 5c. Timeout terukur pada GET (retries: 0)
        globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(new DOMException("Aborted", "AbortError"));
            });
          })) as typeof fetch;

        await assert.rejects(
          () =>
            fetchClient("/api/test-timeout", {
              method: "GET",
              retries: 0,
              timeoutMs: 25,
            }),
          (err: unknown) =>
            err instanceof RequestTimeoutError && err.message === FRIENDLY_TIMEOUT_ERROR_MESSAGE,
        );

        // 5d. Pembatalan oleh caller AbortController tetap melempar AbortError asli
        const externalController = new AbortController();
        setTimeout(() => externalController.abort(), 15);
        await assert.rejects(
          () =>
            fetchClient("/api/test-abort", {
              method: "GET",
              retries: 2,
              timeoutMs: 2_000,
              signal: externalController.signal,
            }),
          (err: unknown) => isAbortError(err),
        );
      });
    } finally {
      globalThis.fetch = origFetch;
      console.warn = origWarn;
    }
  });

  await t.test("6. Konfigurasi PWA, Service Worker, & Cron Vercel Tetap Aman", () => {
    const nextConfig = readWorkspaceFile("next.config.mjs");
    assert.ok(
      nextConfig.includes('handler: "NetworkOnly"') &&
        nextConfig.includes('url.pathname.startsWith("/api/")'),
      "next.config.mjs harus mengatur strategi NetworkOnly untuk endpoint /api/...",
    );
    assert.ok(
      nextConfig.includes('entry?.options?.cacheName !== "apis"'),
      "next.config.mjs harus menghapus rule default NetworkFirst 10s cacheName 'apis'",
    );
    assert.ok(
      nextConfig.includes("defaultRuntimeCaching"),
      "next.config.mjs harus tetap mempertahankan caching aset statis dan audio dari defaultRuntimeCaching",
    );

    const pwaRegister = readWorkspaceFile("src/components/pwa-register.tsx");
    assert.ok(
      pwaRegister.includes('process.env.NODE_ENV === \'production\'') &&
        pwaRegister.includes(".unregister()") &&
        pwaRegister.includes("window.caches"),
      "PwaRegister hanya boleh mendaftarkan /sw.js di production dan membersihkan SW/cache lama di dev",
    );

    const pushHook = readWorkspaceFile("src/hooks/use-push-notification.ts");
    assert.ok(
      pushHook.includes("process.env.NODE_ENV !== 'production'") &&
        pushHook.includes("fetchClient") &&
        pushHook.includes("getFriendlyErrorMessage"),
      "use-push-notification harus aman di dev mode, berfungsi di production, dan memakai fetchClient",
    );

    const vercelConfig = JSON.parse(readWorkspaceFile("vercel.json")) as {
      crons?: Array<{ path: string; schedule: string }>;
    };
    const queueResetCron = vercelConfig.crons?.find((c) =>
      c.path.startsWith("/api/cron/queue-reset"),
    );
    assert.ok(queueResetCron, "Cron /api/cron/queue-reset pada vercel.json tidak boleh berubah");
  });

  await t.test("7. Penguatan Polling Real-Time & Kebersihan Error di Komponen Klien", () => {
    const pollingFiles = [
      "src/components/queue/use-versioned-polling.ts",
      "src/components/queue/queue-desk-panel.tsx",
      "src/components/pendaftaran/riwayat-pendaftaran-container.tsx",
      "src/components/kluster-2/riwayat-skrining-container.tsx",
      "src/components/kluster-3/riwayat-skrining-container.tsx",
      "src/components/bidan/dashboard/bidan-dashboard-container.tsx",
      "src/components/bidan/bidan-notifications-provider.tsx",
      "src/components/pendaftaran/public-display-dialog.tsx",
    ];

    for (const relPath of pollingFiles) {
      const src = readWorkspaceFile(relPath);
      assert.ok(src.includes("AbortController"), `${relPath} harus memakai AbortController`);
      assert.ok(src.includes("document.hidden"), `${relPath} harus mengecek document.hidden`);
      assert.ok(src.includes("navigator.onLine"), `${relPath} harus mengecek navigator.onLine`);
      assert.ok(src.includes("visibilitychange"), `${relPath} harus merespons visibilitychange`);
      assert.ok(src.includes("@/lib/fetch-client"), `${relPath} harus mengimpor utilitas @/lib/fetch-client`);
    }

    const directFetchSyncFiles = [
      "src/components/pendaftaran/pendaftaran-sync-provider.tsx",
      "src/components/queue/cluster-desk-provider.tsx",
      "src/components/queue/queue-dashboard-sync.tsx",
      "src/components/queue/public-queue-display-client.tsx",
      "src/components/queue/queue-desk-panel.tsx",
      "src/components/pendaftaran/riwayat-pendaftaran-container.tsx",
      "src/components/kluster-2/riwayat-skrining-container.tsx",
      "src/components/kluster-3/riwayat-skrining-container.tsx",
      "src/components/bidan/dashboard/bidan-dashboard-container.tsx",
      "src/components/bidan/bidan-notifications-provider.tsx",
      "src/components/pendaftaran/public-display-dialog.tsx",
    ];

    for (const relPath of directFetchSyncFiles) {
      const src = readWorkspaceFile(relPath);
      assert.ok(src.includes("fetchClient"), `${relPath} harus menggunakan wrapper fetchClient`);
    }

    const clientFilesWithoutRawErrors = [
      "src/components/pendaftaran/tambah-warga-modal.tsx",
      "src/components/pendaftaran/konfirmasi-identitas-modal.tsx",
      "src/components/pendaftaran/struk-antrean-modal.tsx",
      "src/components/pendaftaran/pendaftaran-status-medis.tsx",
      "src/components/forms/queue-screening-gate.tsx",
      "src/components/forms/screening-identity-section.tsx",
      "src/components/kluster-2/modal-edit-skrining.tsx",
      "src/components/kluster-3/modal-edit-skrining.tsx",
      "src/components/bidan/layanan/dokumentasi-card.tsx",
      "src/components/bidan/layanan/jadwal-posyandu-form.tsx",
      "src/components/bidan/layanan/jadwal-posyandu-tab.tsx",
      "src/components/bidan/layanan/layanan-kesehatan-edit-modal.tsx",
      "src/components/bidan/master-warga/download-sasaran-modal.tsx",
      "src/components/bidan/master-warga/import-warga-modal.tsx",
      "src/components/bidan/master-warga/modal-edit-skrining-bidan.tsx",
      "src/components/bidan/master-warga/modal-ekspor-laporan.tsx",
      "src/components/bidan/master-warga/tambah-warga-modal.tsx",
      "src/components/bidan/master-warga/warga-cards-section.tsx",
      "src/components/bidan/user/edit-kader-modal.tsx",
      "src/components/bidan/user/edit-profile-modal.tsx",
      "src/components/bidan/user/rolling-tugas-tab.tsx",
      "src/components/bidan/user/struktur-organisasi-tab.tsx",
      "src/components/bidan/user/tambah-kader-modal.tsx",
      "src/components/laporan/modal-ekspor-excel.tsx",
    ];

    for (const relPath of clientFilesWithoutRawErrors) {
      const src = readWorkspaceFile(relPath);
      assert.ok(
        src.includes("getFriendlyErrorMessage"),
        `${relPath} harus memetakan error dengan getFriendlyErrorMessage`,
      );
      assert.equal(
        /err instanceof Error \? err\.message/.test(src) ||
          /error instanceof Error \? error\.message/.test(src),
        false,
        `${relPath} tidak boleh mengembalikan raw Error.message tanpa getFriendlyErrorMessage`,
      );
    }
  });
});
