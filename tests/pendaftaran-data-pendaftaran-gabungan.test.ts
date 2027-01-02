/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
import fs from "node:fs";
import path from "node:path";

let mockedAuthModule: string | null = "Meja Pendaftaran";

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

  return origLoad.call(this, request, parent, isMain);
};

import "./safety-sensor";

import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
// @ts-expect-error jsdom does not bundle TypeScript types in this repo
import { JSDOM } from "jsdom";
import {
  jenis_kelamin,
  status_antrean,
  status_keaktifan_warga,
  status_keluarga,
  status_pernikahan,
} from "@prisma/client";
import type { QueueDeskEntry } from "../src/server/data";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function setSelectValue(
  dom: any,
  selectEl: HTMLSelectElement,
  nextValue: string,
): void {
  const nativeSetter = Object.getOwnPropertyDescriptor(
    dom.window.HTMLSelectElement.prototype,
    "value",
  )?.set;
  nativeSetter?.call(selectEl, nextValue);
  selectEl.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
}

test("Penggabungan Antrean Hari Ini + Arsip Pendaftaran Menjadi Data Pendaftaran", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getOperationalDate,
    getRegistrationArchiveQueues,
    getRegistrationQueues,
  } = await import("../src/server/queue");
  const { GET: getRegistrationHistoryRoute } = await import(
    "../src/app/api/queue/registration/history/route"
  );
  const {
    PERIODE_PENDAFTARAN_OPTIONS,
    RIWAYAT_PENDAFTARAN_TABS,
    RiwayatPendaftaranContainer,
    filterArsipClientSafeguard,
  } = await import("../src/components/pendaftaran/riwayat-pendaftaran-container");

  // ─── 1. Navigasi, Redirect Aman, & Kontrak Halaman Baru ───
  await t.test("1. Sidebar memuat tepat 2 submenu tanpa 'Arsip', redirect lama aman, dan halaman baru membaca searchParams.periode", () => {
    const layout = readRepoFile("src/app/meja-pendaftaran/layout.tsx");
    assert.ok(layout.includes('href: "/meja-pendaftaran/riwayat-pendaftaran/data-pendaftaran"'));
    assert.ok(layout.includes('label: "Data Pendaftaran"'));
    assert.ok(layout.includes('href: "/meja-pendaftaran/riwayat-pendaftaran/antrean-dilewati"'));
    assert.ok(layout.includes('label: "Antrean Dilewati"'));
    assert.ok(!layout.includes('label: "Antrean Hari Ini"'));
    assert.ok(!layout.includes('label: "Arsip Pendaftaran"'));
    assert.ok(!layout.includes("Arsip"), "Tidak boleh ada kata Arsip pada sidebar Meja Pendaftaran");

    assert.ok(
      readRepoFile("src/app/meja-pendaftaran/riwayat-pendaftaran/page.tsx").includes(
        'redirect("/meja-pendaftaran/riwayat-pendaftaran/data-pendaftaran")',
      ),
    );
    assert.ok(
      readRepoFile("src/app/meja-pendaftaran/riwayat-pendaftaran/antrean-hari-ini/page.tsx").includes(
        'redirect("/meja-pendaftaran/riwayat-pendaftaran/data-pendaftaran?periode=HARI_INI")',
      ),
    );
    assert.ok(
      readRepoFile("src/app/meja-pendaftaran/riwayat-pendaftaran/arsip-pendaftaran/page.tsx").includes(
        'redirect("/meja-pendaftaran/riwayat-pendaftaran/data-pendaftaran?periode=MTD")',
      ),
    );

    const newPage = readRepoFile(
      "src/app/meja-pendaftaran/riwayat-pendaftaran/data-pendaftaran/page.tsx",
    );
    assert.ok(newPage.includes("searchParams"));
    assert.ok(newPage.includes("parsePeriode"));
    assert.ok(newPage.includes("initialAturanStatusUsia"));
    assert.ok(newPage.includes('activeTab="data-pendaftaran"'));
    assert.ok(newPage.includes("initialPeriode={initialPeriode}"));
    assert.ok(newPage.includes("hideTabBar"));

    assert.deepEqual(
      RIWAYAT_PENDAFTARAN_TABS.map((tab) => tab.id),
      ["data-pendaftaran", "antrean-dilewati"],
    );
    assert.deepEqual(
      PERIODE_PENDAFTARAN_OPTIONS.map((opt) => opt.value),
      ["HARI_INI", "MTD", "YTD", "SEMUA"],
    );
  });

  // ─── 2. Backend DB Nyata (sida_mukti_test): Inklusif Hari Ini, Status Adaptif, & Snapshot rtRw ───
  const tag = `GabunganDaftar${Date.now()}`;
  const suffix = String(Date.now()).slice(-8);
  const operationalDate = getOperationalDate();
  const todayStr = operationalDate.toISOString().split("T")[0]!;
  const prevYearDateOnly = new Date(Date.UTC(operationalDate.getUTCFullYear() - 1, 5, 15));
  const yesterdayDateOnly = new Date(operationalDate.getTime() - 24 * 60 * 60 * 1000);

  const createdWargaIds: number[] = [];
  const createdRegIds: number[] = [];
  const createdAntreanIds: string[] = [];

  try {
    const warga = await prisma.master_warga.create({
      data: {
        nama: `${tag} Warga Snapshot`,
        nik: `3279${suffix}0001`,
        no_kk: `3279${suffix}9999`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("1995-03-10"),
        rt_rw: "09/09", // Sengaja berbeda dari snapshot rt_rw_saat_daftar "01/02"
        status_keluarga: status_keluarga.ISTRI,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    createdWargaIds.push(warga.id);

    // 1. Pendaftaran HARI INI status MENUNGGU + baris tabel antrean
    const regTodayWait = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: warga.id,
        rt_rw_saat_daftar: "01/02",
        nomor_antrean: "A-961",
        sasaran_saat_daftar: "Ibu Hamil",
        status_antrean: status_antrean.MENUNGGU,
        tanggal_pendaftaran: operationalDate,
        waktu_daftar: new Date(operationalDate.getTime() + 60 * 60 * 1000),
      },
    });
    createdRegIds.push(regTodayWait.id);

    const antreanTodayWait = await prisma.antrean.create({
      data: {
        riwayat_pendaftaran_id: regTodayWait.id,
        kategori: "KLUSTER_2",
        nomor_antrean: 961,
        tanggal_operasional: operationalDate,
        status: status_antrean.MENUNGGU,
      },
    });
    createdAntreanIds.push(antreanTodayWait.id);

    // 2. Pendaftaran HARI INI status DILEWATI
    const regTodaySkipped = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: warga.id,
        rt_rw_saat_daftar: "01/02",
        nomor_antrean: "A-962",
        sasaran_saat_daftar: "Ibu Hamil",
        status_antrean: status_antrean.DILEWATI,
        tanggal_pendaftaran: operationalDate,
        waktu_daftar: new Date(operationalDate.getTime() + 2 * 60 * 60 * 1000),
        waktu_dilewati: new Date(operationalDate.getTime() + 3 * 60 * 60 * 1000),
      },
    });
    createdRegIds.push(regTodaySkipped.id);

    // 3. Pendaftaran HARI LALU (tahun lalu) status SELESAI
    const regPrevYearDone = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: warga.id,
        rt_rw_saat_daftar: "02/03",
        nomor_antrean: "B-963",
        sasaran_saat_daftar: "Dewasa",
        status_antrean: status_antrean.SELESAI,
        tanggal_pendaftaran: prevYearDateOnly,
        waktu_daftar: prevYearDateOnly,
        waktu_selesai: prevYearDateOnly,
      },
    });
    createdRegIds.push(regPrevYearDone.id);

    // 4. Pendaftaran kemarin menggantung MENUNGGU (tidak boleh bocor ke query historis)
    const regYesterdayHanging = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: warga.id,
        rt_rw_saat_daftar: "02/03",
        nomor_antrean: "B-964",
        sasaran_saat_daftar: "Dewasa",
        status_antrean: status_antrean.MENUNGGU,
        tanggal_pendaftaran: yesterdayDateOnly,
        waktu_daftar: yesterdayDateOnly,
      },
    });
    createdRegIds.push(regYesterdayHanging.id);

    await t.test("2a. Prioritas snapshot rt_rw_saat_daftar konsisten di getRegistrationQueues dan getRegistrationArchiveQueues", async () => {
      const todayRows = await getRegistrationQueues();
      const foundToday = todayRows.find((r) => r.registrationId === regTodayWait.id);
      assert.ok(foundToday, "Antrean hari ini wajib ditemukan");
      assert.equal(
        foundToday.rtRw,
        "01/02",
        "getRegistrationQueues wajib memprioritaskan snapshot rt_rw_saat_daftar (01/02), bukan master_warga.rt_rw (09/09)",
      );

      const archiveRows = await getRegistrationArchiveQueues({
        search: tag,
        periode: "MTD",
      });
      const foundArchiveToday = archiveRows.find(
        (r) => r.registrationId === regTodayWait.id,
      );
      assert.ok(foundArchiveToday, "Pendaftaran hari ini wajib muncul di MTD inklusif");
      assert.equal(foundArchiveToday.rtRw, "01/02");
    });

    await t.test("2b. MTD, YTD, SEMUA, dan tanggal kustom inklusif sampai hari operasional berjalan & tidak membocorkan status aktif lama", async () => {
      const mtd = await getRegistrationArchiveQueues({ search: tag, periode: "MTD" });
      const mtdNums = mtd.map((i) => i.receiptNumber);
      assert.ok(mtdNums.includes("A-961"), "MENUNGGU hari ini wajib tampil di MTD");
      assert.ok(mtdNums.includes("A-962"), "DILEWATI hari ini wajib tampil di MTD");
      assert.ok(!mtdNums.includes("B-963"), "Data tahun lalu tidak boleh masuk MTD");
      assert.ok(!mtdNums.includes("B-964"), "Status MENUNGGU menggantung hari lalu tidak boleh bocor");

      const ytd = await getRegistrationArchiveQueues({ search: tag, periode: "YTD" });
      const ytdNums = ytd.map((i) => i.receiptNumber);
      assert.ok(ytdNums.includes("A-961"));
      assert.ok(ytdNums.includes("A-962"));
      assert.ok(!ytdNums.includes("B-963"));

      const semua = await getRegistrationArchiveQueues({ search: tag, periode: "SEMUA" });
      const semuaNums = semua.map((i) => i.receiptNumber);
      assert.ok(semuaNums.includes("A-961"));
      assert.ok(semuaNums.includes("A-962"));
      assert.ok(semuaNums.includes("B-963"));
      assert.ok(!semuaNums.includes("B-964"));

      const onlyMenunggu = await getRegistrationArchiveQueues({
        search: tag,
        periode: "SEMUA",
        status: status_antrean.MENUNGGU,
      });
      assert.deepEqual(
        onlyMenunggu.map((i) => i.receiptNumber),
        ["A-961"],
        "Filter status MENUNGGU pada lintas hari hanya boleh mengembalikan antrean hari ini",
      );

      const customToday = await getRegistrationArchiveQueues({
        search: tag,
        tanggalDari: operationalDate,
        tanggalSampai: operationalDate,
      });
      assert.deepEqual(
        customToday.map((i) => i.receiptNumber).sort(),
        ["A-961", "A-962"],
      );
    });

    await t.test("2c. API GET /api/queue/registration/history mendukung periode=HARI_INI, MTD/YTD/SEMUA tanpa tab=arsip, dan validasi tanggal kalender", async () => {
      mockedAuthModule = "Meja Pendaftaran";

      const resToday = await getRegistrationHistoryRoute(
        new Request("http://localhost:3000/api/queue/registration/history?periode=HARI_INI"),
      );
      assert.equal(resToday.status, 200);
      const todayJson = (await resToday.json()) as QueueDeskEntry[];
      const todayEntry = todayJson.find((i) => i.registrationId === regTodayWait.id);
      assert.ok(todayEntry);
      assert.equal(todayEntry.id, antreanTodayWait.id, "periode=HARI_INI wajib memakai ID antrean asli");

      const resMtdNoTab = await getRegistrationHistoryRoute(
        new Request(
          `http://localhost:3000/api/queue/registration/history?periode=MTD&search=${encodeURIComponent(tag)}`,
        ),
      );
      assert.equal(resMtdNoTab.status, 200);
      const mtdJson = (await resMtdNoTab.json()) as QueueDeskEntry[];
      assert.ok(mtdJson.some((i) => i.receiptNumber === "A-961"));
      assert.ok(mtdJson.some((i) => i.receiptNumber === "A-962"));

      // Tanggal kalender tidak valid (mis. 2027-02-31) diabaikan aman tanpa melempar error 500
      const resInvalidDate = await getRegistrationHistoryRoute(
        new Request(
          `http://localhost:3000/api/queue/registration/history?tanggal_dari=2027-02-31&search=${encodeURIComponent(tag)}`,
        ),
      );
      assert.equal(resInvalidDate.status, 200);
    });
  } finally {
    if (createdAntreanIds.length > 0) {
      await prisma.antrean.deleteMany({ where: { id: { in: createdAntreanIds } } });
    }
    if (createdRegIds.length > 0) {
      await prisma.riwayat_pendaftaran.deleteMany({ where: { id: { in: createdRegIds } } });
    }
    if (createdWargaIds.length > 0) {
      await prisma.master_warga.deleteMany({ where: { id: { in: createdWargaIds } } });
    }
  }

  // ─── 3. Client Safeguard: Inklusif Hari Ini, Anti Tanggal Masa Depan, Status Parity ───
  await t.test("3. filterArsipClientSafeguard inklusif hari ini, menolak tanggal masa depan, dan menjaga paritas status", () => {
    const tomorrow = new Date(operationalDate.getTime() + 24 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0]!;
    const yesterday = yesterdayDateOnly.toISOString().split("T")[0]!;

    const sample: QueueDeskEntry[] = [
      {
        id: "rp-today-wait",
        category: "KLUSTER_2",
        registrationId: 1,
        queueNumber: 1,
        receiptNumber: "A-001",
        residentName: "Hari Ini Menunggu",
        sasaranIndividu: "Bayi",
        status: "MENUNGGU",
        tanggalDaftar: todayStr,
      },
      {
        id: "rp-today-skip",
        category: "KLUSTER_2",
        registrationId: 2,
        queueNumber: 2,
        receiptNumber: "A-002",
        residentName: "Hari Ini Dilewati",
        sasaranIndividu: "Bayi",
        status: "DILEWATI",
        tanggalDaftar: todayStr,
      },
      {
        id: "rp-past-done",
        category: "KLUSTER_3",
        registrationId: 3,
        queueNumber: 1,
        receiptNumber: "B-001",
        residentName: "Kemarin Selesai",
        sasaranIndividu: "Dewasa",
        status: "SELESAI",
        tanggalDaftar: yesterday,
      },
      {
        id: "rp-past-hanging",
        category: "KLUSTER_3",
        registrationId: 4,
        queueNumber: 2,
        receiptNumber: "B-002",
        residentName: "Kemarin Menggantung",
        sasaranIndividu: "Dewasa",
        status: "MENUNGGU",
        tanggalDaftar: yesterday,
      },
      {
        id: "rp-future",
        category: "KLUSTER_2",
        registrationId: 5,
        queueNumber: 3,
        receiptNumber: "A-003",
        residentName: "Masa Depan",
        sasaranIndividu: "Balita",
        status: "SELESAI",
        tanggalDaftar: tomorrow,
      },
    ];

    assert.deepEqual(
      filterArsipClientSafeguard(sample, { periode: "SEMUA" }).map((i) => i.id),
      ["rp-today-wait", "rp-today-skip", "rp-past-done"],
    );
    assert.deepEqual(
      filterArsipClientSafeguard(sample, { periode: "MTD" }).map((i) => i.id),
      ["rp-today-wait", "rp-today-skip"],
    );
    assert.deepEqual(
      filterArsipClientSafeguard(sample, { periode: "SEMUA", status: "MENUNGGU" }).map(
        (i) => i.id,
      ),
      ["rp-today-wait"],
    );
  });

  // ─── 4. Pengujian Interaktif JSDOM: Polling, URL ReplaceState, Aksi Per-Item, Reset, & Empty State ───
  await t.test("4. Perilaku interaktif Data Pendaftaran: tanpa polling arsip, stop polling di MTD, aksi per tanggal aktual, & guard rp-...", async (st) => {
    const dom = new JSDOM("<!doctype html><html><body></body></html>", {
      url: "https://localhost:3000/meja-pendaftaran/riwayat-pendaftaran/data-pendaftaran",
    });

    const origWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    const origSelf = Object.getOwnPropertyDescriptor(globalThis, "self");
    const origDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
    const origNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const origIO = Object.getOwnPropertyDescriptor(globalThis, "IntersectionObserver");
    const origFetch = globalThis.fetch;
    const origActEnv = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    const origGlobalReact = (globalThis as any).React;

    Object.defineProperty(dom.window.document, "hidden", { value: false, configurable: true });
    Object.defineProperty(dom.window.document, "visibilityState", { value: "visible", configurable: true });
    Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true, writable: true });
    Object.defineProperty(globalThis, "self", { value: dom.window, configurable: true, writable: true });
    Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true, writable: true });
    Object.defineProperty(globalThis, "navigator", {
      value: { userAgent: "JSDOM Test", onLine: true },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "IntersectionObserver", {
      value: class MockIO {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
      configurable: true,
      writable: true,
    });
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    (globalThis as unknown as { React: typeof React }).React = React;

    const requestedUrls: string[] = [];
    const yesterday = yesterdayDateOnly.toISOString().split("T")[0]!;

    const todayItems: QueueDeskEntry[] = [
      {
        id: "antrean-today-1",
        category: "KLUSTER_2",
        registrationId: 201,
        queueNumber: 1,
        receiptNumber: "A-001",
        residentName: "Siti Hari Ini",
        sasaranIndividu: "Ibu Hamil",
        status: "MENUNGGU",
        nik: "3273010101010001",
        rtRw: "01/02",
        tanggalDaftar: todayStr,
        waktuDaftar: `${todayStr}T08:00:00.000Z`,
      },
    ];

    const mtdItems: QueueDeskEntry[] = [
      {
        id: "rp-201",
        category: "KLUSTER_2",
        registrationId: 201,
        queueNumber: 1,
        receiptNumber: "A-001",
        residentName: "Siti Hari Ini",
        sasaranIndividu: "Ibu Hamil",
        status: "MENUNGGU",
        nik: "3273010101010001",
        rtRw: "01/02",
        tanggalDaftar: todayStr,
        waktuDaftar: `${todayStr}T08:00:00.000Z`,
      },
      {
        id: "rp-202",
        category: "KLUSTER_2",
        registrationId: 202,
        queueNumber: 2,
        receiptNumber: "A-002",
        residentName: "Budi Dilewati Hari Ini",
        sasaranIndividu: "Bayi",
        status: "DILEWATI",
        nik: "3273010101010002",
        rtRw: "01/02",
        tanggalDaftar: todayStr,
        waktuDaftar: `${todayStr}T08:15:00.000Z`,
        waktuDilewati: `${todayStr}T09:00:00.000Z`,
      },
      {
        id: "rp-199",
        category: "KLUSTER_3",
        registrationId: 199,
        queueNumber: 1,
        receiptNumber: "B-001",
        residentName: "Joko Arsip Kemarin",
        sasaranIndividu: "Dewasa",
        status: "SELESAI",
        nik: "3273010101010099",
        rtRw: "02/03",
        tanggalDaftar: yesterday,
        waktuDaftar: `${yesterday}T08:00:00.000Z`,
        waktuSelesai: `${yesterday}T08:30:00.000Z`,
      },
    ];

    let emptyToday = false;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      requestedUrls.push(url);
      if (url.includes("/api/wilayah")) {
        const includeHist = url.includes("include_historical=true");
        return jsonResponse({
          success: true,
          data: {
            rw_list: [],
            active_rw_codes: [],
            all_rw_codes: [],
            all_rt_codes: [],
            rt_by_rw: {},
            active_rt_by_rw: {},
            include_historical: includeHist,
            timestamp: new Date().toISOString(),
          },
        });
      }
      if (url.includes("tab=arsip")) {
        return jsonResponse(mtdItems);
      }
      return jsonResponse(emptyToday ? [] : todayItems);
    }) as typeof fetch;

    const { HeaderSyncProvider } = await import("../src/components/header-sync-provider");
    const host = dom.window.document.createElement("div");
    dom.window.document.body.appendChild(host);
    let root: ReturnType<typeof createRoot> | null = null;

    const flush = async () => {
      for (let i = 0; i < 4; i++) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    };

    try {
      // 4a. Default HARI_INI: kosong -> pesan empty state adaptif + catatan Antrean Dilewati + ZERO fetch arsip!
      emptyToday = true;
      root = createRoot(host);
      await act(async () => {
        root!.render(
          React.createElement(
            HeaderSyncProvider as any,
            null,
            React.createElement(RiwayatPendaftaranContainer as any, {
              activeTab: "data-pendaftaran",
              initialPeriode: "HARI_INI",
              hideTabBar: true,
            }),
          ),
        );
        await flush();
      });

      assert.ok(
        host.textContent?.includes(
          "Belum ada data pendaftaran hari ini. Ubah filter Periode untuk melihat data sebelumnya.",
        ),
        "Empty state mode HARI_INI wajib menampilkan instruksi ubah filter Periode",
      );
      assert.ok(
        host.textContent?.includes("Antrean Dilewati"),
        "Mode HARI_INI wajib menampilkan catatan/tautan ke submenu Antrean Dilewati",
      );
      assert.equal(
        requestedUrls.filter((u) => u.includes("tab=arsip")).length,
        0,
        "Mode HARI_INI TIDAK boleh memanggil endpoint ?tab=arsip",
      );

      // 4b. Ganti ke SEMUA -> URL ?periode=SEMUA tersinkron, include_historical=true aktif, aksi per item presisi!
      requestedUrls.length = 0;
      const periodeSelect = dom.window.document.getElementById(
        "filter-arsip-periode-select",
      ) as HTMLSelectElement;
      assert.ok(periodeSelect);

      await act(async () => {
        setSelectValue(dom, periodeSelect, "SEMUA");
        await flush();
      });

      assert.ok(
        dom.window.location.search.includes("periode=SEMUA"),
        "Perpindahan periode wajib menyinkronkan query ?periode=... lewat history.replaceState",
      );
      assert.ok(
        requestedUrls.some((u) => u.includes("/api/wilayah?include_historical=true")),
        "Mode historis wajib memanggil useWilayahOptions({ includeHistorical: true })",
      );
      assert.ok(
        dom.window.document.getElementById("filter-arsip-rw-select"),
        "Filter RW wajib muncul pada mode historis",
      );
      assert.ok(
        dom.window.document.getElementById("filter-arsip-domisili-select"),
        "Filter Domisili wajib muncul pada mode historis",
      );

      // Guardrail aksi per item:
      // 1. rp-201 (hari ini, MENUNGGU): boleh Cetak Ulang Struk, TIDAK boleh Panggil Ulang
      assert.ok(dom.window.document.getElementById("btn-cetak-ulang-rp-201"));
      assert.equal(dom.window.document.getElementById("btn-panggil-ulang-rp-201"), null);
      assert.ok(dom.window.document.getElementById("btn-lihat-rp-201"));

      // 2. rp-202 (hari ini, DILEWATI): TIDAK boleh Cetak Ulang Struk maupun Panggil Ulang
      assert.equal(dom.window.document.getElementById("btn-cetak-ulang-rp-202"), null);
      assert.equal(dom.window.document.getElementById("btn-panggil-ulang-rp-202"), null);
      assert.ok(dom.window.document.getElementById("btn-lihat-rp-202"));

      // 3. rp-199 (kemarin, SELESAI): read-only penuh (Arsip Tersimpan), hanya Lihat Rincian Data
      assert.equal(dom.window.document.getElementById("btn-cetak-ulang-rp-199"), null);
      assert.equal(dom.window.document.getElementById("btn-panggil-ulang-rp-199"), null);
      assert.ok(dom.window.document.getElementById("btn-lihat-rp-199"));
      assert.ok(host.textContent?.includes("Arsip Tersimpan"));

      // 4c. Reset Filter mengembalikan ke HARI_INI dan memperbarui URL
      emptyToday = false;
      const resetBtn = dom.window.document.getElementById(
        "btn-reset-filter-data-pendaftaran",
      ) as HTMLButtonElement;
      assert.ok(resetBtn);
      await act(async () => {
        resetBtn.click();
        await flush();
      });
      assert.equal(periodeSelect.value, "HARI_INI");
      assert.ok(dom.window.location.search.includes("periode=HARI_INI"));

      // 4d. Buka langsung dengan initialPeriode="MTD" -> keluar dari skeleton loading tanpa fetch HARI_INI
      await act(async () => {
        root!.unmount();
      });
      requestedUrls.length = 0;
      root = createRoot(host);
      await act(async () => {
        root!.render(
          React.createElement(
            HeaderSyncProvider as any,
            null,
            React.createElement(RiwayatPendaftaranContainer as any, {
              activeTab: "data-pendaftaran",
              initialPeriode: "MTD",
              hideTabBar: true,
            }),
          ),
        );
        await flush();
      });

      assert.equal(
        requestedUrls.filter((u) => u.includes("periode=HARI_INI")).length,
        0,
        "Membuka Data Pendaftaran dengan initialPeriode=MTD tidak boleh memanggil fetch HARI_INI",
      );
      assert.ok(
        host.textContent?.includes("Siti Hari Ini"),
        "Loading awal wajib selesai dan menampilkan data MTD",
      );

      // 4e. Verifikasi polling 3 detik berjalan di HARI_INI tanpa tab=arsip, dan berhenti saat pindah ke MTD
      await act(async () => {
        root!.unmount();
      });
      await st.test("4e. Polling 3 detik berhenti di MTD dan tidak pernah memanggil tab=arsip saat HARI_INI", async (tt) => {
        tt.mock.timers.enable({ apis: ["setTimeout", "Date"] });
        requestedUrls.length = 0;
        root = createRoot(host);
        await act(async () => {
          root!.render(
            React.createElement(
              HeaderSyncProvider as any,
              null,
              React.createElement(RiwayatPendaftaranContainer as any, {
                activeTab: "data-pendaftaran",
                initialPeriode: "HARI_INI",
                hideTabBar: true,
              }),
            ),
          );
          await flush();
        });

        const initialTodayCount = requestedUrls.filter((u) =>
          u.includes("periode=HARI_INI"),
        ).length;
        assert.equal(initialTodayCount, 1);
        assert.equal(requestedUrls.filter((u) => u.includes("tab=arsip")).length, 0);

        // Maju 3.2 detik -> polling HARI_INI berjalan tanpa request tab=arsip
        await act(async () => {
          tt.mock.timers.tick(3_200);
          await flush();
        });
        assert.ok(
          requestedUrls.filter((u) => u.includes("periode=HARI_INI")).length >= 2,
          "Polling real-time 3 detik wajib berjalan pada mode HARI_INI",
        );
        assert.equal(
          requestedUrls.filter((u) => u.includes("tab=arsip")).length,
          0,
          "Polling HARI_INI dilarang memanggil ?tab=arsip",
        );

        // Pindah ke MTD -> polling berhenti
        const selectEl = dom.window.document.getElementById(
          "filter-arsip-periode-select",
        ) as HTMLSelectElement;
        await act(async () => {
          setSelectValue(dom, selectEl, "MTD");
          await flush();
        });
        const historyCountAfterMtd = requestedUrls.filter((u) =>
          u.includes("/api/queue/registration/history"),
        ).length;

        await act(async () => {
          tt.mock.timers.tick(10_000);
          await flush();
        });
        const historyCountLater = requestedUrls.filter((u) =>
          u.includes("/api/queue/registration/history"),
        ).length;
        assert.equal(
          historyCountLater,
          historyCountAfterMtd,
          "Polling real-time wajib berhenti total saat melihat periode MTD",
        );
      });
    } finally {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
      }
      dom.window.close();
      if (origWindow) Object.defineProperty(globalThis, "window", origWindow);
      else Reflect.deleteProperty(globalThis, "window");
      if (origSelf) Object.defineProperty(globalThis, "self", origSelf);
      else Reflect.deleteProperty(globalThis, "self");
      if (origDocument) Object.defineProperty(globalThis, "document", origDocument);
      else Reflect.deleteProperty(globalThis, "document");
      if (origNavigator) Object.defineProperty(globalThis, "navigator", origNavigator);
      else Reflect.deleteProperty(globalThis, "navigator");
      if (origIO) Object.defineProperty(globalThis, "IntersectionObserver", origIO);
      else Reflect.deleteProperty(globalThis, "IntersectionObserver");
      globalThis.fetch = origFetch;
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = origActEnv;
      (globalThis as any).React = origGlobalReact;
    }
  });
});
