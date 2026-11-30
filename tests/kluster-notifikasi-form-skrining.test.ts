import Module from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
(globalThis as { React?: typeof React }).React = React;
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { NextRequest } from "next/server";

type JsdomWindow = Window & typeof globalThis;
type JsdomConstructor = new (
  html: string,
  options?: { url?: string },
) => { window: JsdomWindow };
const requireFromTest = Module.createRequire(import.meta.url);
const { JSDOM } = requireFromTest("jsdom") as { JSDOM: JsdomConstructor };
import {
  jenis_kelamin,
  kategori_pelayanan_skrining,
  status_antrean,
  status_keluarga,
  status_pernikahan,
} from "@prisma/client";

import "./safety-sensor";

class RedirectSignal extends Error {
  readonly location: string;
  readonly digest: string;

  constructor(location: string) {
    super(`NEXT_REDIRECT:${location}`);
    this.name = "RedirectSignal";
    this.location = location;
    this.digest = `NEXT_REDIRECT;replace;${location};307;`;
  }
}

let mockedSessionModule: string | undefined = "Meja Kluster 2";
let mockedAuthError: unknown = null;
let mockedActiveQueueOverride: ((meja: "KLUSTER_2" | "KLUSTER_3") => Promise<{ id: string } | null>) | null = null;
let mockedScreeningContextOverride: ((queueId: string, desk: "KLUSTER_2" | "KLUSTER_3") => Promise<unknown>) | null = null;

type NodeModuleInternal = {
  _load: (request: string, parent: NodeModule | null | undefined, isMain: boolean) => unknown;
};

const moduleInternal = Module as unknown as NodeModuleInternal;
const originalModuleLoad = moduleInternal._load;
let realQueueModule: typeof import("../src/server/queue") | null = null;

moduleInternal._load = function (request: string, parent: NodeModule | null | undefined, isMain: boolean) {
  if (request === "server-only") {
    return {};
  }

  if (request === "next/navigation") {
    const actual = originalModuleLoad.call(this, request, parent, isMain) as Record<string, unknown>;
    return {
      ...actual,
      redirect: (url: string) => {
        throw new RedirectSignal(url);
      },
    };
  }

  if (request === "@/lib/auth" || request.endsWith("/lib/auth") || request.endsWith("\\lib\\auth")) {
    return {
      auth: async () => {
        if (mockedAuthError) {
          throw mockedAuthError;
        }
        return mockedSessionModule ? { user: { module: mockedSessionModule } } : null;
      },
      signIn: async () => undefined,
      signOut: async () => undefined,
      authModuleStorage: { run: async () => undefined },
    };
  }

  const isQueueRequest =
    request === "@/server/queue" ||
    request.endsWith("/server/queue") ||
    request.endsWith("\\server\\queue");

  if (isQueueRequest && parent?.filename && !parent.filename.endsWith("kluster-notifikasi-form-skrining.test.ts")) {
    if (!realQueueModule) {
      realQueueModule = originalModuleLoad.call(this, request, parent, isMain) as typeof import("../src/server/queue");
    }
    const baseQueue = realQueueModule;
    return {
      ...baseQueue,
      getActiveDeskQueue: async (meja: "KLUSTER_2" | "KLUSTER_3") => {
        if (mockedActiveQueueOverride) {
          return mockedActiveQueueOverride(meja);
        }
        return baseQueue.getActiveDeskQueue(meja);
      },
      getQueueScreeningContext: async (queueId: string, desk: "KLUSTER_2" | "KLUSTER_3") => {
        if (mockedScreeningContextOverride) {
          return mockedScreeningContextOverride(queueId, desk);
        }
        return baseQueue.getQueueScreeningContext(queueId, desk);
      },
    };
  }

  return originalModuleLoad.call(this, request, parent, isMain);
};

async function expectRedirect(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
    assert.fail("Expected RedirectSignal to be thrown");
  } catch (error) {
    if (error instanceof RedirectSignal) {
      return error.location;
    }
    throw error;
  }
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

test("Penanganan Error & Notifikasi Ramah Pembukaan Form Skrining K2/K3", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { getOperationalDate } = await import("../src/server/queue");
  const { validasiReferensiAntreanUntukForm } = await import("../src/server/actions");
  const { default: MejaKluster2DashboardPage } = await import("../src/app/meja-kluster-2/dashboard/page");
  const { default: MejaKluster3DashboardPage } = await import("../src/app/meja-kluster-3/dashboard/page");
  const { KlusterDuaDashboardSync } = await import("../src/components/queue/kluster-dua-dashboard-sync");
  const { KlusterTigaDashboardSync } = await import("../src/components/queue/kluster-tiga-dashboard-sync");
  const { PATCH: patchIdentity } = await import("../src/app/api/queue/[queueId]/identity/route");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();
  const createdWargaIds: number[] = [];
  const createdRegIds: number[] = [];
  const createdQueueIds: string[] = [];

  async function createTestQueue(params: {
    nikSuffix: string;
    kategori: kategori_pelayanan_skrining;
    status: status_antrean;
    tanggalLahir: Date;
    tanggalOperasional?: Date;
    nomorAntrean: number;
    sasaranSaatDaftar: string;
  }) {
    const warga = await prisma.master_warga.create({
      data: {
        nik: `9988${params.nikSuffix}${String(timestamp).slice(-8)}`.slice(0, 16),
        nama: `Warga Uji Notif ${params.nikSuffix} ${timestamp}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: params.tanggalLahir,
        no_kk: `320101${String(timestamp).slice(-10)}`,
        status_keluarga: status_keluarga.ANAK,
        status_pernikahan: status_pernikahan.BELUM_KAWIN,
        rt_rw: "01/01",
      },
    });
    createdWargaIds.push(warga.id);

    const regDate = params.tanggalOperasional ?? operationalDate;
    const reg = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: warga.id,
        rt_rw_saat_daftar: warga.rt_rw,
        nomor_antrean: `${params.kategori === "KLUSTER_2" ? "A" : "B"}-${params.nomorAntrean}`,
        sasaran_saat_daftar: params.sasaranSaatDaftar,
        status_antrean: params.status,
        tanggal_pendaftaran: regDate,
      },
    });
    createdRegIds.push(reg.id);

    const queue = await prisma.antrean.create({
      data: {
        riwayat_pendaftaran_id: reg.id,
        nomor_antrean: params.nomorAntrean,
        kategori: params.kategori,
        status: params.status,
        tanggal_operasional: regDate,
      },
    });
    createdQueueIds.push(queue.id);

    return { warga, reg, queue };
  }

  try {
    await t.test("1. validasiReferensiAntreanUntukForm memisahkan domain error vs gangguan sementara pada database uji", async () => {
      const tglBayi = new Date();
      tglBayi.setMonth(tglBayi.getMonth() - 8);

      const tglDewasa = new Date();
      tglDewasa.setFullYear(tglDewasa.getFullYear() - 35);

      const activeK2 = await createTestQueue({
        nikSuffix: "01",
        kategori: kategori_pelayanan_skrining.KLUSTER_2,
        status: status_antrean.DIPANGGIL,
        tanggalLahir: tglBayi,
        nomorAntrean: 990001 + (timestamp % 10000),
        sasaranSaatDaftar: "Bayi",
      });

      const waitingK2 = await createTestQueue({
        nikSuffix: "02",
        kategori: kategori_pelayanan_skrining.KLUSTER_2,
        status: status_antrean.MENUNGGU,
        tanggalLahir: tglBayi,
        nomorAntrean: 990002 + (timestamp % 10000),
        sasaranSaatDaftar: "Bayi",
      });

      const activeK3 = await createTestQueue({
        nikSuffix: "03",
        kategori: kategori_pelayanan_skrining.KLUSTER_3,
        status: status_antrean.DIPANGGIL,
        tanggalLahir: tglDewasa,
        nomorAntrean: 990003 + (timestamp % 10000),
        sasaranSaatDaftar: "Dewasa",
      });

      const yesterday = new Date(operationalDate.getTime() - 24 * 60 * 60 * 1000);
      const oldK2 = await createTestQueue({
        nikSuffix: "04",
        kategori: kategori_pelayanan_skrining.KLUSTER_2,
        status: status_antrean.DIPANGGIL,
        tanggalLahir: tglBayi,
        tanggalOperasional: yesterday,
        nomorAntrean: 990004 + (timestamp % 10000),
        sasaranSaatDaftar: "Bayi",
      });

      // Warga terdaftar di K2 sebagai Bayi, lalu tanggal lahir diubah menjadi usia Dewasa (>18 thn)
      const eligibilityChangedK2 = await createTestQueue({
        nikSuffix: "05",
        kategori: kategori_pelayanan_skrining.KLUSTER_2,
        status: status_antrean.DIPANGGIL,
        tanggalLahir: tglDewasa,
        nomorAntrean: 990005 + (timestamp % 10000),
        sasaranSaatDaftar: "Bayi",
      });

      mockedSessionModule = "Meja Kluster 2";
      mockedAuthError = null;
      mockedActiveQueueOverride = null;
      mockedScreeningContextOverride = null;

      // A. Antrean aktif valid berhasil membuka konteks skrining
      const validCtx = await validasiReferensiAntreanUntukForm("KLUSTER_2", activeK2.queue.id);
      assert.equal(validCtx.queueId, activeK2.queue.id);

      // B. Hak akses meja berbeda -> akses-form-ditolak
      mockedSessionModule = "Meja Kluster 3";
      const wrongModuleRedirect = await expectRedirect(() =>
        validasiReferensiAntreanUntukForm("KLUSTER_2", activeK2.queue.id),
      );
      assert.equal(wrongModuleRedirect, "/meja-kluster-2/dashboard?notifikasi=akses-form-ditolak");

      // C. Status belum aktif (MENUNGGU) -> antrean-tidak-aktif
      mockedSessionModule = "Meja Kluster 2";
      const waitingRedirect = await expectRedirect(() =>
        validasiReferensiAntreanUntukForm("KLUSTER_2", waitingK2.queue.id),
      );
      assert.equal(waitingRedirect, "/meja-kluster-2/dashboard?notifikasi=antrean-tidak-aktif");

      // D. Beda meja, beda hari operasional, atau ID tidak ditemukan -> referensi-tidak-valid
      const wrongDeskRedirect = await expectRedirect(() =>
        validasiReferensiAntreanUntukForm("KLUSTER_2", activeK3.queue.id),
      );
      assert.equal(wrongDeskRedirect, "/meja-kluster-2/dashboard?notifikasi=referensi-tidak-valid");

      const wrongDayRedirect = await expectRedirect(() =>
        validasiReferensiAntreanUntukForm("KLUSTER_2", oldK2.queue.id),
      );
      assert.equal(wrongDayRedirect, "/meja-kluster-2/dashboard?notifikasi=referensi-tidak-valid");

      const notFoundRedirect = await expectRedirect(() =>
        validasiReferensiAntreanUntukForm("KLUSTER_2", "antrean-tidak-ada-999"),
      );
      assert.equal(notFoundRedirect, "/meja-kluster-2/dashboard?notifikasi=referensi-tidak-valid");

      // E. Data warga berubah sehingga tidak lagi memenuhi syarat form meja tersebut -> sasaran-tidak-memenuhi-syarat
      const eligibilityRedirect = await expectRedirect(() =>
        validasiReferensiAntreanUntukForm("KLUSTER_2", eligibilityChangedK2.queue.id),
      );
      assert.equal(eligibilityRedirect, "/meja-kluster-2/dashboard?notifikasi=sasaran-tidak-memenuhi-syarat");

      // F. Tidak ada ?antrean dan tidak ada antrean aktif -> referensi-tidak-tersedia
      mockedActiveQueueOverride = async () => null;
      const missingActiveRedirect = await expectRedirect(() =>
        validasiReferensiAntreanUntukForm("KLUSTER_2", undefined),
      );
      assert.equal(missingActiveRedirect, "/meja-kluster-2/dashboard?notifikasi=referensi-tidak-tersedia");
      mockedActiveQueueOverride = null;

      // G. Gangguan database/koneksi sementara saat getActiveDeskQueue atau getQueueScreeningContext -> dicatat di log & arahkan ke gangguan-sementara
      const loggedErrors: unknown[][] = [];
      const originalConsoleError = console.error;
      console.error = (...args: unknown[]) => {
        loggedErrors.push(args);
      };

      try {
        mockedSessionModule = "Meja Kluster 3";
        mockedActiveQueueOverride = async () => {
          throw new Error("Can't reach database server");
        };
        const activeTransientRedirect = await expectRedirect(() =>
          validasiReferensiAntreanUntukForm("KLUSTER_3", undefined),
        );
        assert.equal(activeTransientRedirect, "/meja-kluster-3/dashboard?notifikasi=gangguan-sementara");
        assert.ok(loggedErrors.length >= 1, "Gangguan koneksi saat ambil antrean aktif wajib dicatat di log server");

        mockedActiveQueueOverride = null;
        mockedSessionModule = "Meja Kluster 2";
        mockedScreeningContextOverride = async () => {
          const err = new Error("Connection terminated unexpectedly");
          err.name = "PrismaClientInitializationError";
          throw err;
        };
        const contextTransientRedirect = await expectRedirect(() =>
          validasiReferensiAntreanUntukForm("KLUSTER_2", activeK2.queue.id),
        );
        assert.equal(contextTransientRedirect, "/meja-kluster-2/dashboard?notifikasi=gangguan-sementara");
        assert.ok(
          loggedErrors.some((entry) =>
            String(entry[0]).includes("[validasiReferensiAntreanUntukForm]"),
          ),
          "Gangguan sementara saat memuat konteks skrining wajib dicatat di log server",
        );
      } finally {
        console.error = originalConsoleError;
        mockedActiveQueueOverride = null;
        mockedScreeningContextOverride = null;
      }
    });

    await t.test("2. Dashboard Meja Kluster 2 & 3 memetakan semua kode ke teks ramah dan non-teknis", async () => {
      const codes = [
        "akses-form-ditolak",
        "antrean-tidak-aktif",
        "referensi-tidak-valid",
        "referensi-tidak-tersedia",
        "sasaran-tidak-memenuhi-syarat",
        "gangguan-sementara",
      ] as const;

      for (const code of codes) {
        const elementK2 = await MejaKluster2DashboardPage({
          searchParams: Promise.resolve({ notifikasi: code }),
        });
        const elementK3 = await MejaKluster3DashboardPage({
          searchParams: Promise.resolve({ notifikasi: code }),
        });

        const msgK2 = (elementK2 as React.ReactElement<{ pesanNotifikasi?: string }>).props.pesanNotifikasi;
        const msgK3 = (elementK3 as React.ReactElement<{ pesanNotifikasi?: string }>).props.pesanNotifikasi;

        assert.ok(msgK2 && msgK2.length > 20, `K2 harus punya pesan ramah untuk ${code}`);
        assert.ok(msgK3 && msgK3.length > 20, `K3 harus punya pesan ramah untuk ${code}`);
        assert.equal(msgK2, msgK3, `Pesan notifikasi K2 & K3 harus konsisten untuk ${code}`);
        assert.ok(
          !/referensi antrean tidak valid/i.test(msgK2),
          `Pesan ${code} tidak boleh memuat istilah teknis 'Referensi antrean tidak valid'`,
        );

        const htmlK2 = renderToStaticMarkup(
          React.createElement(AppRouterContext.Provider, { value: createMockRouter() }, elementK2),
        );
        assert.ok(htmlK2.includes('role="alert"'), `Banner alert untuk ${code} wajib dirender`);
        assert.ok(htmlK2.includes('aria-label="Tutup notifikasi"'), `Tombol tutup untuk ${code} wajib tersedia`);
      }

      const unknownElement = await MejaKluster2DashboardPage({
        searchParams: Promise.resolve({ notifikasi: "kode-asal" }),
      });
      assert.equal(
        (unknownElement as React.ReactElement<{ pesanNotifikasi?: string }>).props.pesanNotifikasi,
        undefined,
      );
    });

    await t.test("3. Banner Dashboard K2 & K3 membersihkan parameter ?notifikasi dari URL dan dapat ditutup", async () => {
      const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
        url: "https://posyandu.local/meja-kluster-2/dashboard?tab=antrean&notifikasi=gangguan-sementara#fokus",
      });

      const originalWindow = globalThis.window;
      const originalDocument = globalThis.document;
      const originalFetch = globalThis.fetch;
      const originalIntersectionObserver = globalThis.IntersectionObserver;
      const originalRAF = globalThis.requestAnimationFrame;
      const originalCAF = globalThis.cancelAnimationFrame;
      const originalActEnv = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;

      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
      Object.assign(globalThis, {
        window: dom.window,
        document: dom.window.document,
        fetch: async () => new Response(JSON.stringify([]), { status: 200 }),
        requestAnimationFrame: (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 0) as unknown as number,
        cancelAnimationFrame: (id: number) => clearTimeout(id),
        IntersectionObserver: class {
          observe() {}
          disconnect() {}
          unobserve() {}
        },
      });

      const container = dom.window.document.getElementById("root")!;
      const root = createRoot(container);

      const Kluster2Comp = KlusterDuaDashboardSync as React.ComponentType<{ pesanNotifikasi?: string }>;
      const Kluster3Comp = KlusterTigaDashboardSync as React.ComponentType<{ pesanNotifikasi?: string }>;

      try {
        await act(async () => {
          root.render(
            React.createElement(
              AppRouterContext.Provider,
              { value: createMockRouter() },
              React.createElement(Kluster2Comp, {
                pesanNotifikasi: "Terjadi gangguan koneksi sementara saat memuat form skrining.",
              }),
            ),
          );
        });

        assert.equal(
          dom.window.location.href,
          "https://posyandu.local/meja-kluster-2/dashboard?tab=antrean#fokus",
          "Parameter notifikasi di URL K2 wajib dibersihkan tanpa mengubah query lain/hash",
        );

        const alertEl = dom.window.document.querySelector('[role="alert"]');
        assert.ok(alertEl, "Banner peringatan K2 harus tampil sebelum ditutup");

        const closeBtn = dom.window.document.querySelector('button[aria-label="Tutup notifikasi"]') as HTMLButtonElement | null;
        assert.ok(closeBtn, "Tombol tutup banner K2 wajib ada");

        await act(async () => {
          closeBtn.click();
        });

        assert.equal(
          dom.window.document.querySelector('[role="alert"]'),
          null,
          "Banner peringatan K2 harus hilang setelah tombol tutup ditekan",
        );

        // Uji perilaku identik untuk Meja Kluster 3
        dom.window.history.replaceState(
          null,
          "",
          "/meja-kluster-3/dashboard?notifikasi=sasaran-tidak-memenuhi-syarat",
        );

        await act(async () => {
          root.render(
            React.createElement(
              AppRouterContext.Provider,
              { value: createMockRouter() },
              React.createElement(Kluster3Comp, {
                pesanNotifikasi: "Data warga mengalami perubahan setelah pendaftaran.",
              }),
            ),
          );
        });

        assert.equal(
          dom.window.location.href,
          "https://posyandu.local/meja-kluster-3/dashboard",
          "Parameter notifikasi di URL K3 wajib dibersihkan",
        );

        const alertK3 = dom.window.document.querySelector('[role="alert"]');
        assert.ok(alertK3, "Banner peringatan K3 harus tampil");

        const closeBtnK3 = dom.window.document.querySelector('button[aria-label="Tutup notifikasi"]') as HTMLButtonElement | null;
        assert.ok(closeBtnK3, "Tombol tutup banner K3 wajib ada");

        await act(async () => {
          closeBtnK3.click();
        });

        assert.equal(
          dom.window.document.querySelector('[role="alert"]'),
          null,
          "Banner peringatan K3 harus hilang setelah tombol tutup ditekan",
        );

        // Simulasikan refresh halaman dengan URL yang sudah bersih (pesanNotifikasi = undefined)
        const freshContainer = dom.window.document.createElement("div");
        const freshRoot = createRoot(freshContainer);
        await act(async () => {
          freshRoot.render(
            React.createElement(
              AppRouterContext.Provider,
              { value: createMockRouter() },
              React.createElement(Kluster3Comp, {
                pesanNotifikasi: undefined,
              }),
            ),
          );
        });
        assert.equal(
          freshContainer.querySelector('[role="alert"]'),
          null,
          "Setelah refresh dengan URL yang sudah dibersihkan, banner lama tidak boleh muncul kembali",
        );
        await act(async () => {
          freshRoot.unmount();
        });
      } finally {
        await act(async () => {
          root.unmount();
        });
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = originalActEnv;
        Object.assign(globalThis, {
          window: originalWindow,
          document: originalDocument,
          fetch: originalFetch,
          requestAnimationFrame: originalRAF,
          cancelAnimationFrame: originalCAF,
          IntersectionObserver: originalIntersectionObserver,
        });
        dom.window.close();
      }
    });

    await t.test("4. Endpoint PATCH /api/queue/[queueId]/identity memakai pesan ramah saat sesi antrean selesai/berganti hari", async () => {
      const tglDewasa = new Date();
      tglDewasa.setFullYear(tglDewasa.getFullYear() - 30);

      const finishedQueue = await createTestQueue({
        nikSuffix: "06",
        kategori: kategori_pelayanan_skrining.KLUSTER_3,
        status: status_antrean.SELESAI,
        tanggalLahir: tglDewasa,
        nomorAntrean: 990006 + (timestamp % 10000),
        sasaranSaatDaftar: "Dewasa",
      });

      mockedSessionModule = "Meja Kluster 3";
      mockedAuthError = null;

      const req = new NextRequest(`http://localhost/api/queue/${finishedQueue.queue.id}/identity`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: "KLUSTER_3",
          noHp: "081234567890",
        }),
      });

      const res = await patchIdentity(req, {
        params: Promise.resolve({ queueId: finishedQueue.queue.id }),
      });
      const json = (await res.json()) as { message?: string };

      assert.equal(res.status, 409);
      assert.ok(json.message, "Respons harus memuat pesan penolakan");
      assert.ok(
        !/referensi antrean tidak valid/i.test(json.message),
        "Endpoint identity tidak boleh memakai kalimat teknis 'Referensi antrean tidak valid'",
      );
      assert.ok(
        json.message.includes("sesi antrean sudah selesai atau berganti hari"),
        "Pesan harus menjelaskan bahwa sesi antrean sudah selesai atau berganti hari",
      );
    });
  } finally {
    mockedActiveQueueOverride = null;
    mockedScreeningContextOverride = null;
    mockedAuthError = null;

    if (createdQueueIds.length > 0) {
      await prisma.event_sinkronisasi_antrean.deleteMany({
        where: { antrean_id: { in: createdQueueIds } },
      });
      await prisma.antrean.deleteMany({
        where: { id: { in: createdQueueIds } },
      });
    }
    if (createdRegIds.length > 0) {
      await prisma.riwayat_pendaftaran.deleteMany({
        where: { id: { in: createdRegIds } },
      });
    }
    if (createdWargaIds.length > 0) {
      await prisma.master_warga.deleteMany({
        where: { id: { in: createdWargaIds } },
      });
    }
  }
});
