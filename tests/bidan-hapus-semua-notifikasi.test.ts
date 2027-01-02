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
import * as fs from "node:fs";
import * as path from "node:path";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
// @ts-expect-error jsdom does not bundle TypeScript declaration files
import { JSDOM } from "jsdom";

(globalThis as unknown as { React: typeof React }).React = React;

test("Fitur Hapus Semua Notifikasi & Penyesuaian UI/UX Notifikasi Bidan — Test Suite", async (t) => {
  const prisma = (await import("../src/lib/prisma")).default;
  const { kirimNotifikasiBidan } = await import("../src/server/notifikasi");
  const { deleteAllBidanNotifications } = await import("../src/server/bidan-dashboard");

  await t.test("1. Verifikasi fungsi deleteAllBidanNotifications pada database laboratorium sida_mukti_test", async () => {
    // 1.1 Pastikan akun modul Bidan tersedia
    const bidanAccount = await prisma.akun_modul.findUnique({
      where: { nama_modul: "Bidan" },
    });
    assert.ok(bidanAccount, "Akun modul Bidan harus tersedia di database");

    // 1.2 Masukkan data notifikasi uji coba
    const timestamp = Date.now();
    const testMsg1 = `Uji Coba Notifikasi 1 - ${timestamp}`;
    const testMsg2 = `Uji Coba Notifikasi 2 - ${timestamp}`;

    await kirimNotifikasiBidan(testMsg1);
    await kirimNotifikasiBidan(testMsg2);

    // 1.3 Verifikasi data uji coba berhasil masuk
    const countBefore = await prisma.notifikasi.count({
      where: { akun_modul_id: bidanAccount.id },
    });
    assert.ok(countBefore >= 2, "Notifikasi pengujian harus berhasil masuk ke database");

    // 1.4 Eksekusi fungsi hapus semua notifikasi
    await deleteAllBidanNotifications();

    // 1.5 Verifikasi seluruh notifikasi Bidan telah terhapus
    const countAfter = await prisma.notifikasi.count({
      where: { akun_modul_id: bidanAccount.id },
    });
    assert.equal(countAfter, 0, "Seluruh notifikasi Bidan harus terhapus bersih (count 0)");
  });

  await t.test("2. Verifikasi UI bidan-account-menu.tsx & bidan-notifications-provider.tsx: toggle switch di header Pemberitahuan, ikon trash di kanan, dan pop-up card konfirmasi", async () => {
    const accountMenuPath = path.resolve(__dirname, "../src/components/bidan/bidan-account-menu.tsx");
    const providerPath = path.resolve(__dirname, "../src/components/bidan/bidan-notifications-provider.tsx");
    const topHeaderPath = path.resolve(__dirname, "../src/components/top-header.tsx");
    const content = fs.readFileSync(accountMenuPath, "utf-8");
    const providerContent = fs.readFileSync(providerPath, "utf-8");
    const topHeaderContent = fs.readFileSync(topHeaderPath, "utf-8");

    // 2.1 Header panel Pemberitahuan tidak memuat label "Modul Bidan", tetap satu baris dengan tombol kembali
    const notifHeaderMatch = content.match(
      /<span className="font-semibold text-sm text-foreground">Pemberitahuan<\/span>[\s\S]*?<\/div>/
    );
    assert.ok(notifHeaderMatch, "Header notifikasi drill-down harus ditemukan");
    const headerMarkup = notifHeaderMatch[0];
    assert.ok(
      !headerMarkup.includes("Modul Bidan"),
      "Label 'Modul Bidan' di dalam header notifikasi harus sudah dihilangkan"
    );

    // 2.2 Toggle PushNotificationControl berada tepat di sebelah kiri ikon Trash2
    assert.ok(
      headerMarkup.includes("<PushNotificationControl"),
      "Header Pemberitahuan harus memuat komponen toggle PushNotificationControl"
    );
    assert.ok(
      headerMarkup.includes("Trash2"),
      "Ikon tempat sampah (Trash2) harus ada pada header notifikasi"
    );
    assert.ok(
      headerMarkup.includes('id="btn-hapus-semua-notifikasi"'),
      "Tombol ikon tempat sampah harus memiliki id 'btn-hapus-semua-notifikasi'"
    );
    assert.ok(
      headerMarkup.indexOf("<PushNotificationControl") <
      headerMarkup.indexOf('id="btn-hapus-semua-notifikasi"'),
      "Tombol toggle harus berada di sebelah kiri ikon tempat sampah (btn-hapus-semua-notifikasi)"
    );

    // 2.3 Panel drill-down Pemberitahuan menampilkan status Aktif / Nonaktif & daftar scrollable
    assert.ok(
      content.includes('id="notifikasi-dropdown"'),
      "Kontainer panel Pemberitahuan harus mempertahankan id 'notifikasi-dropdown'"
    );
    assert.ok(
      content.includes("max-h-80 overflow-y-auto space-y-2"),
      "Daftar notifikasi harus memiliki area scroll vertikal yang rapi"
    );
    assert.ok(
      content.includes("'Aktif'") && content.includes("'Nonaktif'"),
      "Submenu Pemberitahuan harus menampilkan status Aktif / Nonaktif notifikasi perangkat"
    );
    assert.ok(
      content.includes("btn-kembali-menu-akun"),
      "Submenu drill-down Pemberitahuan harus menyediakan tombol kembali ke menu akun"
    );
    assert.ok(
      content.includes("void markAllAsRead()"),
      "Penanda terbaca wajib dipanggil saat submenu Pemberitahuan dibuka"
    );
    assert.ok(
      !topHeaderContent.includes('id="notifikasi-bell-btn"'),
      "Ikon lonceng lama harus dihilangkan dari TopHeader"
    );
    assert.ok(
      topHeaderContent.includes("isBidan ? (") && topHeaderContent.includes("accountSlot"),
      "TopHeader khusus modul Bidan wajib menampilkan accountSlot di tablet/mobile tanpa tombol logout lama"
    );

    // 2.4 Pop-up card konfirmasi dengan pesan 'Hapus semua notifikasi?' tetap utuh
    assert.ok(
      content.includes("Hapus semua notifikasi?"),
      "Harus memuat teks pesan 'Hapus semua notifikasi?' pada pop-up konfirmasi"
    );
    assert.ok(
      /Tidak\s*<\/Button>/.test(content),
      "Harus memuat tombol aksi 'Tidak' pada pop-up card konfirmasi"
    );
    assert.ok(
      /Ya\s*<\/Button>/.test(content),
      "Harus memuat tombol aksi 'Ya' pada pop-up card konfirmasi"
    );
    assert.ok(
      providerContent.includes("fetch('/api/bidan/notifikasi'"),
      "Provider notifikasi harus memanggil endpoint /api/bidan/notifikasi saat konfirmasi Ya"
    );
    assert.ok(
      providerContent.includes("method: 'DELETE'"),
      "Metode HTTP yang dipanggil harus DELETE"
    );
  });

  await t.test("3. Verifikasi struktur komponen & hook notifikasi Bidan sesuai spesifikasi UI/UX", () => {
    const controlPath = path.resolve(__dirname, "../src/components/bidan/push-notification-control.tsx");
    const controlContent = fs.readFileSync(controlPath, "utf-8");

    // Kartu, teks panjang, tombol lama, dan kotak feedback harus dihapus
    assert.ok(!controlContent.includes("Notifikasi Perangkat Aktif"));
    assert.ok(!controlContent.includes("Notifikasi Sistem Perangkat"));
    assert.ok(!controlContent.includes("Terima pemberitahuan pop-up, suara, atau getar"));
    assert.ok(!controlContent.includes("Aktifkan Notifikasi"));
    assert.ok(!controlContent.includes('id="btn-nonaktifkan-push"'));
    assert.ok(!controlContent.includes('id="btn-aktifkan-push-notifikasi"'));
    assert.ok(!controlContent.includes('role="alert"'));
    assert.ok(!controlContent.includes("clearFeedback"));

    // Toggle switch kapsul konsisten dengan Meja Pendaftaran
    assert.ok(controlContent.includes('role="switch"'));
    assert.ok(controlContent.includes("h-6 w-11"));
    assert.ok(controlContent.includes("rounded-full"));
    assert.ok(controlContent.includes("bg-primary"));
    assert.ok(controlContent.includes("bg-muted-foreground/30"));
    assert.ok(controlContent.includes("Loader2"));

    const hookPath = path.resolve(__dirname, "../src/hooks/use-push-notification.ts");
    const hookContent = fs.readFileSync(hookPath, "utf-8");
    assert.ok(!hookContent.includes("Notifikasi sistem perangkat berhasil diaktifkan!"));
    assert.ok(!hookContent.includes("Notifikasi sistem perangkat telah dinonaktifkan."));
    assert.ok(!hookContent.includes("setFeedback"));
    assert.ok(hookContent.includes("useSyncExternalStore"));
    assert.ok(hookContent.includes("/api/push/subscribe"));
    assert.ok(hookContent.includes("/api/push/unsubscribe"));

    const layoutPath = path.resolve(__dirname, "../src/app/bidan/layout.tsx");
    const layoutContent = fs.readFileSync(layoutPath, "utf-8");
    assert.ok(layoutContent.includes("<SidebarLayout") && layoutContent.includes("</SidebarLayout>"));
    assert.ok(
      layoutContent.indexOf("</SidebarLayout>") < layoutContent.indexOf("<PushNotificationBanner"),
      "PushNotificationBanner harus ditempatkan di luar SidebarLayout agar tidak muncul sebagai banner di atas Dashboard atau ikut me-remount saat pindah menu"
    );

    const bannerPath = path.resolve(__dirname, "../src/components/bidan/push-notification-banner.tsx");
    const bannerContent = fs.readFileSync(bannerPath, "utf-8");
    assert.ok(!bannerContent.includes("Aktifkan Sekarang"));
    assert.ok(bannerContent.includes("Aktifkan"));
    assert.ok(bannerContent.includes("Nanti"));
    assert.ok(bannerContent.includes("createPortal"));
    assert.ok(bannerContent.includes("10_000"));
    assert.ok(
      bannerContent.includes("bottom-[calc(5.25rem+env(safe-area-inset-bottom))]"),
      "Pop-up mobile harus memberi ruang aman di atas bottom navigation"
    );
    assert.ok(
      bannerContent.includes("md:bottom-6"),
      "Pop-up desktop harus tampil rapi di pojok bawah"
    );
  });

  await t.test("4. Verifikasi interaktif DOM: pop-up otomatis, timer 10 detik, tombol Aktifkan/Nanti, kondisi khusus, dan sinkronisasi toggle", async (st) => {
    const dom = new JSDOM("<!doctype html><html><body></body></html>", {
      url: "https://localhost:3000/bidan/dashboard",
    });

    const origWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    const origDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
    const origNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const origNotification = Object.getOwnPropertyDescriptor(globalThis, "Notification");
    const origSessionStorage = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
    const origFetch = globalThis.fetch;
    const origActEnv = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    const origVapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

    // Mock state Web Push & Browser APIs
    let mockPermission: NotificationPermission = "default";
    let mockSubscription: {
      endpoint: string;
      toJSON: () => { keys: { p256dh: string; auth: string } };
      unsubscribe: () => Promise<boolean>;
    } | null = null;
    let requestPermissionImpl: () => Promise<NotificationPermission> = async () => {
      mockPermission = "granted";
      return "granted";
    };
    let pushSupportEnabled = true;
    const apiCalls: string[] = [];

    const mockNotification: any = {
      get permission() {
        return mockPermission;
      },
      requestPermission: () => requestPermissionImpl(),
    };

    const mockRegistration = {
      active: { state: "activated" },
      waiting: null,
      pushManager: {
        getSubscription: async () => mockSubscription,
        subscribe: async () => {
          mockSubscription = {
            endpoint: "https://fcm.googleapis.com/fcm/send/mock-endpoint-ui-test",
            toJSON: () => ({ keys: { p256dh: "mock-p256dh", auth: "mock-auth" } }),
            unsubscribe: async () => {
              mockSubscription = null;
              return true;
            },
          };
          return mockSubscription;
        },
      },
    };

    const mockNavigator: any = {
      userAgent: "JSDOM Test Agent",
      onLine: true,
      get serviceWorker() {
        return pushSupportEnabled
          ? {
            getRegistration: async () => mockRegistration,
            register: async () => mockRegistration,
            ready: Promise.resolve(mockRegistration),
          }
          : undefined;
      },
    };

    Object.defineProperty(dom.window, "PushManager", {
      value: function MockPushManager() { },
      configurable: true,
    });
    Object.defineProperty(dom.window, "Notification", {
      value: mockNotification,
      configurable: true,
    });

    Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true, writable: true });
    Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true, writable: true });
    Object.defineProperty(globalThis, "navigator", { value: mockNavigator, configurable: true, writable: true });
    Object.defineProperty(globalThis, "Notification", { value: mockNotification, configurable: true, writable: true });
    Object.defineProperty(globalThis, "sessionStorage", { value: dom.window.sessionStorage, configurable: true, writable: true });
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8";

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      apiCalls.push(url);
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const { PushNotificationBanner, PUSH_DISMISS_STORAGE_KEY } = await import(
      "../src/components/bidan/push-notification-banner"
    );
    const { PushNotificationControl } = await import(
      "../src/components/bidan/push-notification-control"
    );
    const { resetPushNotificationStoreForTest, syncPushNotificationState } = await import(
      "../src/hooks/use-push-notification"
    );

    const mountHost = dom.window.document.createElement("div");
    dom.window.document.body.appendChild(mountHost);
    let root: ReturnType<typeof createRoot> | null = null;

    const resetScenario = async (opts?: {
      permission?: NotificationPermission;
      subscribed?: boolean;
      supported?: boolean;
      dismissedInSession?: boolean;
    }) => {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
        root = null;
      }
      dom.window.sessionStorage.clear();
      if (opts?.dismissedInSession) {
        dom.window.sessionStorage.setItem(PUSH_DISMISS_STORAGE_KEY, "true");
      }
      pushSupportEnabled = opts?.supported ?? true;
      if (pushSupportEnabled) {
        Object.defineProperty(dom.window, "PushManager", {
          value: function MockPushManager() { },
          configurable: true,
        });
        Object.defineProperty(dom.window, "Notification", {
          value: mockNotification,
          configurable: true,
        });
        Object.defineProperty(globalThis, "Notification", {
          value: mockNotification,
          configurable: true,
          writable: true,
        });
      } else {
        delete (dom.window as any).PushManager;
      }

      mockPermission = opts?.permission ?? "default";
      mockSubscription = opts?.subscribed
        ? {
          endpoint: "https://fcm.googleapis.com/fcm/send/existing-sub",
          toJSON: () => ({ keys: { p256dh: "mock-p256dh", auth: "mock-auth" } }),
          unsubscribe: async () => {
            mockSubscription = null;
            return true;
          },
        }
        : null;
      requestPermissionImpl = async () => {
        mockPermission = "granted";
        return "granted";
      };
      apiCalls.length = 0;
      resetPushNotificationStoreForTest();
    };

    const mountBoth = async () => {
      root = createRoot(mountHost);
      await act(async () => {
        root!.render(
          React.createElement(
            React.Fragment,
            null,
            React.createElement(PushNotificationControl),
            React.createElement(PushNotificationBanner)
          )
        );
      });
      await act(async () => {
        await syncPushNotificationState();
      });
    };

    try {
      await st.test("4.1 Pop-up muncul otomatis dengan teks & dua tombol ('Aktifkan' & 'Nanti') dan tertutup saat klik 'Nanti'", async () => {
        await resetScenario({ permission: "default", subscribed: false });
        await mountBoth();

        const popup = dom.window.document.getElementById("push-notification-popup");
        assert.ok(popup, "Pop-up otomatis harus muncul saat notifikasi belum diaktifkan");
        assert.ok(
          popup.textContent?.includes(
            "Notifikasi Perangkat: Aktifkan pemberitahuan pop-up dan getar agar tetap menerima info penting saat aplikasi ditutup."
          ),
          "Teks pesan pop-up harus dipertahankan persis"
        );

        const btnAktifkan = dom.window.document.getElementById("btn-push-popup-aktifkan");
        const btnNanti = dom.window.document.getElementById("btn-push-popup-nanti");
        assert.equal(btnAktifkan?.textContent?.trim(), "Aktifkan");
        assert.equal(btnNanti?.textContent?.trim(), "Nanti");

        await act(async () => {
          btnNanti?.click();
        });

        assert.equal(
          dom.window.document.getElementById("push-notification-popup"),
          null,
          "Pop-up harus langsung tertutup saat klik 'Nanti'"
        );
        assert.equal(
          dom.window.sessionStorage.getItem(PUSH_DISMISS_STORAGE_KEY),
          "true",
          "Status penutupan harus disimpan di sessionStorage"
        );
      });

      await st.test("4.2 Pop-up otomatis tertutup setelah 10 detik jika tidak ada aksi", async (tt) => {
        tt.mock.timers.enable({ apis: ["setTimeout"] });
        await resetScenario({ permission: "default", subscribed: false });
        await mountBoth();

        assert.ok(
          dom.window.document.getElementById("push-notification-popup"),
          "Pop-up harus tampil pada t=0"
        );

        await act(async () => {
          tt.mock.timers.tick(9_500);
        });
        assert.ok(
          dom.window.document.getElementById("push-notification-popup"),
          "Pop-up masih harus tampil sebelum 10 detik"
        );

        await act(async () => {
          tt.mock.timers.tick(600);
        });
        assert.equal(
          dom.window.document.getElementById("push-notification-popup"),
          null,
          "Pop-up harus otomatis tertutup setelah 10 detik"
        );
        assert.equal(
          dom.window.sessionStorage.getItem(PUSH_DISMISS_STORAGE_KEY),
          "true",
          "Auto-close 10 detik harus menyimpan status penutupan sesi"
        );
      });

      await st.test("4.3 Klik 'Aktifkan' membatalkan timer 10 detik selama dialog izin berlangsung, menyinkronkan toggle ON, lalu menutup pop-up", async (tt) => {
        tt.mock.timers.enable({ apis: ["setTimeout"] });
        await resetScenario({ permission: "default", subscribed: false });

        let resolvePermission!: (perm: NotificationPermission) => void;
        requestPermissionImpl = () =>
          new Promise<NotificationPermission>((resolve) => {
            resolvePermission = (perm) => {
              mockPermission = perm;
              resolve(perm);
            };
          });

        await mountBoth();

        const toggleBefore = dom.window.document.getElementById("push-notification-toggle-btn");
        assert.equal(toggleBefore?.getAttribute("aria-checked"), "false");

        // Biarkan pop-up terbuka selama 7 detik sebelum tombol Aktifkan diklik
        await act(async () => {
          tt.mock.timers.tick(7_000);
        });
        assert.ok(
          dom.window.document.getElementById("push-notification-popup"),
          "Pop-up masih harus tampil pada detik ke-7 sebelum diklik"
        );

        const btnAktifkan = dom.window.document.getElementById("btn-push-popup-aktifkan");
        await act(async () => {
          btnAktifkan?.click();
        });

        // Lanjutkan waktu 6 detik lagi (total 13 detik > batas 10 detik) saat dialog izin belum selesai
        await act(async () => {
          tt.mock.timers.tick(6_000);
        });

        const popupDuringDialog = dom.window.document.getElementById("push-notification-popup");
        assert.ok(
          popupDuringDialog,
          "Pop-up TIDAK boleh tertutup setelah total 13 detik saat dialog izin browser masih berlangsung"
        );
        assert.ok(
          popupDuringDialog.textContent?.includes("Mengaktifkan..."),
          "Tombol Aktifkan harus menampilkan indikator proses selama aktivasi berlangsung"
        );
        assert.ok(
          popupDuringDialog.querySelector('[data-testid="push-popup-loading-bar"]'),
          "Pop-up harus menampilkan bilah indikator proses berjalan saat mengaktifkan"
        );

        await act(async () => {
          resolvePermission("granted");
        });

        assert.equal(
          dom.window.document.getElementById("push-notification-popup"),
          null,
          "Pop-up harus menutup rapi setelah aktivasi selesai"
        );
        assert.ok(apiCalls.includes("/api/push/subscribe"), "Harus memanggil endpoint /api/push/subscribe");

        const toggleAfter = dom.window.document.getElementById("push-notification-toggle-btn");
        assert.equal(
          toggleAfter?.getAttribute("aria-checked"),
          "true",
          "Status toggle di header Pemberitahuan harus langsung tersinkronisasi aktif"
        );

        // Klik toggle menjadi OFF -> memanggil /api/push/unsubscribe tanpa memunculkan ulang pop-up di sesi sama
        await act(async () => {
          (toggleAfter as HTMLButtonElement).click();
        });
        assert.ok(apiCalls.includes("/api/push/unsubscribe"), "Harus memanggil endpoint /api/push/unsubscribe");
        assert.equal(toggleAfter?.getAttribute("aria-checked"), "false");
        assert.equal(
          dom.window.document.getElementById("push-notification-popup"),
          null,
          "Pop-up tidak boleh muncul ulang saat toggle dimatikan di sesi yang sama"
        );
      });

      await st.test("4.4 Kondisi khusus (permission denied & browser tidak mendukung) ditangani aman oleh toggle", async () => {
        // 4.4.1 Izin diblokir browser
        await resetScenario({ permission: "denied", subscribed: false });
        await mountBoth();

        assert.equal(
          dom.window.document.getElementById("push-notification-popup"),
          null,
          "Pop-up tidak boleh muncul saat izin diblokir browser"
        );
        const blockedToggle = dom.window.document.getElementById(
          "push-notification-toggle-btn"
        ) as HTMLButtonElement | null;
        assert.ok(blockedToggle);
        assert.equal(blockedToggle.disabled, true);
        assert.equal(blockedToggle.getAttribute("aria-checked"), "false");
        assert.equal(dom.window.document.querySelector('[role="alert"]'), null);

        // 4.4.2 Browser tidak mendukung PushManager/SW
        await resetScenario({ supported: false });
        await mountBoth();

        assert.equal(
          dom.window.document.getElementById("push-notification-popup"),
          null,
          "Pop-up tidak boleh muncul saat browser tidak mendukung"
        );
        const unsupportedToggle = dom.window.document.getElementById(
          "push-notification-toggle-btn"
        ) as HTMLButtonElement | null;
        assert.ok(unsupportedToggle);
        assert.equal(unsupportedToggle.disabled, true);
        assert.equal(unsupportedToggle.getAttribute("aria-checked"), "false");
        assert.equal(dom.window.document.querySelector('[role="alert"]'), null);
      });

      await st.test("4.5 Klik toggle header Pemberitahuan ke ON menampilkan indikator loading, mengaktifkan push, menutup pop-up aktif, dan status tutup sesi bertahan saat remount", async () => {
        await resetScenario({ permission: "default", subscribed: false });

        let resolvePermission!: (perm: NotificationPermission) => void;
        requestPermissionImpl = () =>
          new Promise<NotificationPermission>((resolve) => {
            resolvePermission = (perm) => {
              mockPermission = perm;
              resolve(perm);
            };
          });

        await mountBoth();

        assert.ok(
          dom.window.document.getElementById("push-notification-popup"),
          "Pop-up awal tampil sebelum toggle diaktifkan"
        );

        const toggle = dom.window.document.getElementById(
          "push-notification-toggle-btn"
        ) as HTMLButtonElement | null;
        assert.ok(toggle);
        assert.equal(toggle.getAttribute("aria-checked"), "false");

        await act(async () => {
          toggle.click();
        });

        assert.equal(toggle.getAttribute("aria-busy"), "true", "Toggle harus menandai status loading");
        assert.ok(toggle.querySelector("svg.animate-spin"), "Toggle harus menampilkan indikator loading spinner");
        assert.ok(
          toggle.className.includes("ring-2") && toggle.className.includes("animate-pulse"),
          "Track toggle harus menampilkan animasi denyut/ring saat berproses"
        );
        const loadingBadge = dom.window.document.querySelector('[data-testid="push-toggle-loading-indicator"]');
        assert.ok(loadingBadge, "Label visual 'Memproses...' harus tampil di samping toggle saat loading");
        assert.ok(loadingBadge.textContent?.includes("Memproses..."));

        await act(async () => {
          resolvePermission("granted");
        });

        assert.equal(toggle.getAttribute("aria-busy"), "false");
        assert.equal(toggle.getAttribute("aria-checked"), "true");
        assert.equal(
          dom.window.document.querySelector('[data-testid="push-toggle-loading-indicator"]'),
          null,
          "Indikator 'Memproses...' harus hilang setelah proses selesai"
        );
        assert.equal(
          dom.window.document.getElementById("push-notification-popup"),
          null,
          "Pop-up otomatis tertutup saat notifikasi diaktifkan dari toggle"
        );

        // Uji remount komponen dengan status sessionStorage tersimpan (simulasi perpindahan menu setelah 'Nanti')
        await resetScenario({ permission: "default", subscribed: false, dismissedInSession: true });
        await mountBoth();
        assert.equal(
          dom.window.document.getElementById("push-notification-popup"),
          null,
          "Pop-up tidak boleh muncul ulang pada sesi yang sama setelah ditutup"
        );
      });
    } finally {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
      }
      resetPushNotificationStoreForTest();
      globalThis.fetch = origFetch;
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = origActEnv;
      if (origVapid === undefined) {
        delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      } else {
        process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = origVapid;
      }
      if (origWindow) Object.defineProperty(globalThis, "window", origWindow);
      if (origDocument) Object.defineProperty(globalThis, "document", origDocument);
      if (origNavigator) Object.defineProperty(globalThis, "navigator", origNavigator);
      if (origNotification) Object.defineProperty(globalThis, "Notification", origNotification);
      if (origSessionStorage) Object.defineProperty(globalThis, "sessionStorage", origSessionStorage);
      dom.window.close();
    }
  });

  await t.test("5. Pembersihan akhir dan status database laboratorium sida_mukti_test", async () => {
    const bidanAccount = await prisma.akun_modul.findUnique({
      where: { nama_modul: "Bidan" },
    });
    if (bidanAccount) {
      const remainingNotif = await prisma.notifikasi.count({
        where: { akun_modul_id: bidanAccount.id },
      });
      assert.equal(remainingNotif, 0, "Data pengujian di sida_mukti_test harus bersih kembali");
    }
  });
});
