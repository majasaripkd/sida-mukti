// Mock server-only (and capture action mock hooks when needed) before loading modules
import Module from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import {
  extractDatabaseName,
  TEST_DATABASE_NAME,
  verifyDatabaseSafety,
} from "./safety-sensor";
import type { KelompokOrganisasiGroup } from "../src/server/struktur-organisasi";

type ModuleLoadFn = (request: string, parent: unknown, isMain: boolean) => unknown;
const nodeModule = Module as unknown as {
  _load: ModuleLoadFn;
  createRequire: typeof Module.createRequire;
};

const origLoad = nodeModule._load;

let mockGetGroupedAction:
  | ((kategori: "PKD" | "FKD") => Promise<{ success: boolean; data?: KelompokOrganisasiGroup[]; error?: string }>)
  | null = null;
let mockSaveBatchAction:
  | ((
      kategori: "PKD" | "FKD",
      groupsRaw: unknown,
    ) => Promise<{ success: boolean; data?: KelompokOrganisasiGroup[]; error?: string }>)
  | null = null;
let mockGetBidanProfileAction:
  | (() => Promise<{ success: boolean; data?: unknown; error?: string }>)
  | null = null;

nodeModule._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  if (request === "@/server/actions" && (mockGetGroupedAction || mockSaveBatchAction)) {
    const actualActions = origLoad.call(this, request, parent, isMain) as Record<string, unknown>;
    return {
      ...actualActions,
      getStrukturOrganisasiGroupedAction: async (kategori: "PKD" | "FKD") =>
        mockGetGroupedAction
          ? mockGetGroupedAction(kategori)
          : (actualActions.getStrukturOrganisasiGroupedAction as (k: "PKD" | "FKD") => Promise<unknown>)(kategori),
      saveStrukturOrganisasiBatchAction: async (kategori: "PKD" | "FKD", groupsRaw: unknown) =>
        mockSaveBatchAction
          ? mockSaveBatchAction(kategori, groupsRaw)
          : (actualActions.saveStrukturOrganisasiBatchAction as (k: "PKD" | "FKD", g: unknown) => Promise<unknown>)(
              kategori,
              groupsRaw,
            ),
      getBidanProfileAction: async () =>
        mockGetBidanProfileAction
          ? mockGetBidanProfileAction()
          : (actualActions.getBidanProfileAction as () => Promise<unknown>)(),
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

(globalThis as { React?: typeof React }).React = React;

type JsdomWindow = Window & typeof globalThis;
type JsdomConstructor = new (
  html: string,
  options?: { url?: string },
) => { window: JsdomWindow };

const requireFromTest = nodeModule.createRequire(import.meta.url);
const { JSDOM } = requireFromTest("jsdom") as { JSDOM: JsdomConstructor };

async function flushAsync(rounds = 6): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function setReactInputValue(win: JsdomWindow, input: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, "value");
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new win.Event("input", { bubbles: true }));
  input.dispatchEvent(new win.Event("change", { bubbles: true }));
}

async function withJsdom(fn: (ctx: { dom: { window: JsdomWindow }; container: HTMLElement }) => Promise<void>) {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: "http://localhost:3000/bidan/user",
  });

  const prev = {
    IS_REACT_ACT_ENVIRONMENT: (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT,
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    HTMLInputElement: globalThis.HTMLInputElement,
    Node: globalThis.Node,
    Event: globalThis.Event,
    navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"),
  };

  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    HTMLInputElement: dom.window.HTMLInputElement,
    Node: dom.window.Node,
    Event: dom.window.Event,
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    writable: true,
    value: dom.window.navigator,
  });

  const container = dom.window.document.getElementById("root")!;
  try {
    await fn({ dom, container });
  } finally {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = prev.IS_REACT_ACT_ENVIRONMENT;
    Object.assign(globalThis, {
      window: prev.window,
      document: prev.document,
      HTMLElement: prev.HTMLElement,
      HTMLInputElement: prev.HTMLInputElement,
      Node: prev.Node,
      Event: prev.Event,
    });
    if (prev.navigator) {
      Object.defineProperty(globalThis, "navigator", prev.navigator);
    }
    dom.window.close();
  }
}

test("Struktur Organisasi Kelompok Pendamping (PKD & FKD) — End-to-End di sida_mukti_test", async (t) => {
  const prisma = (await import("../src/lib/prisma")).default;
  const {
    ensureInitialStrukturData,
    getStrukturOrganisasiGrouped,
    saveStrukturOrganisasiBatch,
  } = await import("../src/server/struktur-organisasi");

  // Snapshot baseline database testing agar bersih kembali setelah pengujian selesai
  const baselineMembers = await prisma.struktur_organisasi.findMany({
    orderBy: { id: "asc" },
  });
  const baselineGroups = await prisma.struktur_organisasi_kelompok.findMany({
    orderBy: { id: "asc" },
  });

  t.after(async () => {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.struktur_organisasi_kelompok.deleteMany({});
        await tx.struktur_organisasi.deleteMany({});

        if (baselineGroups.length > 0) {
          await tx.struktur_organisasi_kelompok.createMany({
            data: baselineGroups.map((g) => ({
              kategori_organisasi: g.kategori_organisasi,
              kelompok_pokja: g.kelompok_pokja,
              urutan_kelompok: g.urutan_kelompok,
              created_at: g.created_at,
              updated_at: g.updated_at,
            })),
          });
        }

        if (baselineMembers.length > 0) {
          await tx.struktur_organisasi.createMany({
            data: baselineMembers.map((m) => ({
              kategori_organisasi: m.kategori_organisasi,
              kelompok_pokja: m.kelompok_pokja,
              nama_anggota: m.nama_anggota,
              jabatan: m.jabatan,
              is_bidan: m.is_bidan,
              urutan_tampil: m.urutan_tampil,
              foto_profil: m.foto_profil,
              nik: m.nik,
              no_hp: m.no_hp,
              created_at: m.created_at,
              updated_at: m.updated_at,
            })),
          });
        }
      });
    } finally {
      mockGetGroupedAction = null;
      mockSaveBatchAction = null;
      mockGetBidanProfileAction = null;
      await prisma.$disconnect();
    }
  });

  await t.test("1. Keamanan Eksklusif Database Testing & Ketersediaan Tabel Pendamping", async () => {
    verifyDatabaseSafety();
    assert.equal(
      extractDatabaseName(process.env.DATABASE_URL || ""),
      TEST_DATABASE_NAME,
      "Pengujian wajib berjalan eksklusif di sida_mukti_test",
    );

    const tables = await prisma.$queryRawUnsafe<{ tablename: string }[]>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = 'struktur_organisasi_kelompok'",
    );
    assert.equal(tables.length, 1, "Tabel struktur_organisasi_kelompok harus tersedia di sida_mukti_test");

    const indexes = await prisma.$queryRawUnsafe<{ indexname: string }[]>(
      "SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'struktur_organisasi_kelompok' AND indexname = 'struktur_organisasi_kelompok_kategori_kelompok_key'",
    );
    assert.equal(indexes.length, 1, "Unique index kombinasi kategori & nama kelompok harus tersedia");
  });

  await t.test("2. Tambah Kelompok Kosong Saat FKD 0 Kelompok & Persistensi Setelah Reload", async () => {
    // Pastikan FKD dimulai dari kondisi 0 kelompok
    await prisma.$transaction(async (tx) => {
      await tx.struktur_organisasi_kelompok.deleteMany({ where: { kategori_organisasi: "FKD" } });
      await tx.struktur_organisasi.deleteMany({ where: { kategori_organisasi: "FKD" } });
    });

    const initialFkd = await getStrukturOrganisasiGrouped("FKD");
    assert.equal(initialFkd.length, 0, "FKD awal harus tetap 0 kelompok (tidak tertimpa seed otomatis)");

    // Tambah 1 kelompok FKD baru dengan 0 anggota
    const afterAddOne = await saveStrukturOrganisasiBatch("FKD", [
      {
        kelompok_pokja: "Pimpinan Inti Uji",
        urutan_kelompok: 1,
        anggota: [],
      },
    ]);
    assert.equal(afterAddOne.length, 1);
    assert.equal(afterAddOne[0]?.kelompok_pokja, "Pimpinan Inti Uji");
    assert.equal(afterAddOne[0]?.anggota.length, 0);

    // Simulasi muat ulang halaman / query ulang dari database
    const reloadedFkd = await getStrukturOrganisasiGrouped("FKD");
    assert.equal(reloadedFkd.length, 1, "Kelompok kosong baru wajib tetap bertahan setelah dimuat ulang");
    assert.equal(reloadedFkd[0]?.kelompok_pokja, "Pimpinan Inti Uji");
    assert.equal(reloadedFkd[0]?.urutan_kelompok, 1);
    assert.equal(reloadedFkd[0]?.anggota.length, 0);

    // Tambah kelompok kosong ke-2
    await saveStrukturOrganisasiBatch("FKD", [
      { kelompok_pokja: "Pimpinan Inti Uji", urutan_kelompok: 1, anggota: [] },
      { kelompok_pokja: "Pokja Uji Kosong", urutan_kelompok: 2, anggota: [] },
    ]);

    const reloadedTwo = await getStrukturOrganisasiGrouped("FKD");
    assert.equal(reloadedTwo.length, 2);
    assert.deepEqual(
      reloadedTwo.map((g) => g.kelompok_pokja),
      ["Pimpinan Inti Uji", "Pokja Uji Kosong"],
    );
  });

  await t.test("3. Tambah Anggota, Edit Anggota, Geser Urutan Kelompok (Non-Alfabetis), & Hapus Kelompok", async () => {
    // Tambah 2 anggota ke kelompok pertama dan biarkan kelompok kedua tetap kosong
    await saveStrukturOrganisasiBatch("FKD", [
      {
        kelompok_pokja: "Pimpinan Inti Uji",
        urutan_kelompok: 1,
        anggota: [
          {
            kategori_organisasi: "FKD",
            kelompok_pokja: "Pimpinan Inti Uji",
            nama_anggota: "Budi Uji",
            jabatan: "Ketua FKD",
            is_bidan: false,
            urutan_tampil: 1,
            foto_profil: null,
            nik: null,
            no_hp: "081200000001",
          },
          {
            kategori_organisasi: "FKD",
            kelompok_pokja: "Pimpinan Inti Uji",
            nama_anggota: "Sari Uji",
            jabatan: "Sekretaris",
            is_bidan: false,
            urutan_tampil: 2,
            foto_profil: null,
            nik: null,
            no_hp: null,
          },
        ],
      },
      {
        kelompok_pokja: "Alfa Kelompok Uji",
        urutan_kelompok: 2,
        anggota: [],
      },
    ]);

    const loadedWithMembers = await getStrukturOrganisasiGrouped("FKD");
    assert.equal(loadedWithMembers.length, 2);
    // "Pimpinan Inti Uji" secara alfabetis di belakang "Alfa Kelompok Uji", namun urutan_kelompok harus tetap nomor 1
    assert.equal(loadedWithMembers[0]?.kelompok_pokja, "Pimpinan Inti Uji");
    assert.equal(loadedWithMembers[0]?.anggota.length, 2);
    assert.equal(loadedWithMembers[1]?.kelompok_pokja, "Alfa Kelompok Uji");
    assert.equal(loadedWithMembers[1]?.anggota.length, 0);

    // Edit nama & jabatan anggota pertama, lalu geser "Alfa Kelompok Uji" ke posisi 1
    await saveStrukturOrganisasiBatch("FKD", [
      {
        kelompok_pokja: "Alfa Kelompok Uji",
        urutan_kelompok: 1,
        anggota: [],
      },
      {
        kelompok_pokja: "Pimpinan Inti Uji",
        urutan_kelompok: 2,
        anggota: [
          {
            kategori_organisasi: "FKD",
            kelompok_pokja: "Pimpinan Inti Uji",
            nama_anggota: "Budi Uji Revisi",
            jabatan: "Ketua Umum FKD",
            is_bidan: false,
            urutan_tampil: 1,
            foto_profil: null,
            nik: null,
            no_hp: "081200000001",
          },
          {
            kategori_organisasi: "FKD",
            kelompok_pokja: "Pimpinan Inti Uji",
            nama_anggota: "Sari Uji",
            jabatan: "Sekretaris",
            is_bidan: false,
            urutan_tampil: 2,
            foto_profil: null,
            nik: null,
            no_hp: null,
          },
        ],
      },
    ]);

    const reloadedReordered = await getStrukturOrganisasiGrouped("FKD");
    assert.deepEqual(
      reloadedReordered.map((g) => ({ name: g.kelompok_pokja, order: g.urutan_kelompok })),
      [
        { name: "Alfa Kelompok Uji", order: 1 },
        { name: "Pimpinan Inti Uji", order: 2 },
      ],
    );
    assert.equal(reloadedReordered[1]?.anggota[0]?.nama_anggota, "Budi Uji Revisi");
    assert.equal(reloadedReordered[1]?.anggota[0]?.jabatan, "Ketua Umum FKD");

    // Hapus satu kelompok lalu hapus kelompok terakhir
    await saveStrukturOrganisasiBatch("FKD", [
      {
        kelompok_pokja: "Alfa Kelompok Uji",
        urutan_kelompok: 1,
        anggota: [],
      },
    ]);
    const afterDeleteOne = await getStrukturOrganisasiGrouped("FKD");
    assert.equal(afterDeleteOne.length, 1);
    assert.equal(afterDeleteOne[0]?.kelompok_pokja, "Alfa Kelompok Uji");

    await saveStrukturOrganisasiBatch("FKD", []);
    const afterDeleteAll = await getStrukturOrganisasiGrouped("FKD");
    assert.equal(afterDeleteAll.length, 0, "Penghapusan seluruh kelompok FKD wajib kembali ke 0 kelompok");
  });

  await t.test("4. Keamanan PKD, Fallback Data Lama, Constraint Unik, & Sinkronisasi Profil Bidan", async () => {
    // Pastikan PKD existing tetap utuh melalui fallback meskipun tabel pendamping PKD belum terisi
    const pkdGroups = await getStrukturOrganisasiGrouped("PKD");
    const expectedPkdNames = [...new Set(baselineMembers.filter((m) => m.kategori_organisasi === "PKD").map((m) => m.kelompok_pokja))];
    assert.deepEqual(
      pkdGroups.map((g) => g.kelompok_pokja),
      expectedPkdNames,
      "Data PKD lama wajib tetap tampil utuh lewat fallback tabel pendamping",
    );

    // Pastikan ensureInitialStrukturData tidak menimpa saat hanya ada kelompok kosong di tabel pendamping (0 baris anggota)
    await prisma.$transaction(async (tx) => {
      await tx.struktur_organisasi.deleteMany({});
      await tx.struktur_organisasi_kelompok.deleteMany({});
      await tx.struktur_organisasi_kelompok.create({
        data: {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Kelompok Parsial Uji",
          urutan_kelompok: 1,
        },
      });
    });

    await ensureInitialStrukturData();
    const afterPartialGuard = await getStrukturOrganisasiGrouped("FKD");
    assert.equal(afterPartialGuard.length, 1);
    assert.equal(afterPartialGuard[0]?.kelompok_pokja, "Kelompok Parsial Uji");
    const pkdAfterPartialGuard = await getStrukturOrganisasiGrouped("PKD");
    assert.equal(pkdAfterPartialGuard.length, 0, "ensureInitialStrukturData tidak boleh menimpa kondisi parsial");

    // Verifikasi constraint unik (kategori_organisasi, kelompok_pokja)
    await assert.rejects(
      () =>
        prisma.struktur_organisasi_kelompok.create({
          data: {
            kategori_organisasi: "FKD",
            kelompok_pokja: "Kelompok Parsial Uji",
            urutan_kelompok: 2,
          },
        }),
      /Unique constraint/i,
      "Duplikasi kombinasi kategori dan nama kelompok harus ditolak database",
    );

    // Verifikasi sinkronisasi profil Bidan (is_bidan: true)
    const bidan = await prisma.bidan.findFirst({ orderBy: { id: "asc" } });
    assert.ok(bidan, "Data canonical Bidan harus tersedia di sida_mukti_test");

    await saveStrukturOrganisasiBatch("FKD", [
      {
        kelompok_pokja: "Kelompok Bidan Uji",
        urutan_kelompok: 1,
        anggota: [
          {
            kategori_organisasi: "FKD",
            kelompok_pokja: "Kelompok Bidan Uji",
            nama_anggota: "Nama Lama Placeholder",
            jabatan: "Pembina FKD",
            is_bidan: true,
            urutan_tampil: 1,
            foto_profil: null,
            nik: null,
            no_hp: null,
          },
        ],
      },
    ]);

    const bidanSyncedFkd = await getStrukturOrganisasiGrouped("FKD");
    assert.equal(bidanSyncedFkd[0]?.anggota[0]?.nama_anggota, bidan.nama_bidan);
    assert.equal(bidanSyncedFkd[0]?.anggota[0]?.foto_profil, bidan.foto_profil);
    assert.equal(bidanSyncedFkd[0]?.anggota[0]?.nik, bidan.nik);
    assert.equal(bidanSyncedFkd[0]?.anggota[0]?.no_hp, bidan.no_hp);
  });

  await t.test("5. Stabilitas State Frontend: Re-render Parent Tidak Menghapus Kelompok Kosong Baru & Gagal Simpan Tidak Memunculkan Pop-up Sukses", async () => {
    let fkdFetchCount = 0;
    let shouldFailSave = false;

    mockGetGroupedAction = async (kategori) => {
      if (kategori === "FKD") {
        fkdFetchCount += 1;
        return { success: true, data: [] };
      }
      return {
        success: true,
        data: [
          {
            kelompok_pokja: "Pengurus Inti",
            urutan_kelompok: 1,
            anggota: [],
          },
        ],
      };
    };

    mockSaveBatchAction = async (kategori, groupsRaw) => {
      if (shouldFailSave) {
        return { success: false, error: "Simulasi gagal menyimpan ke server" };
      }
      const rawList = groupsRaw as {
        kelompok_pokja: string;
        urutan_kelompok: number;
        anggota: {
          nama_anggota: string;
          jabatan: string;
          is_bidan: boolean;
          urutan_tampil: number;
          foto_profil: string | null;
          nik: string | null;
          no_hp: string | null;
        }[];
      }[];
      const mapped: KelompokOrganisasiGroup[] = rawList.map((g, gIdx) => ({
        kelompok_pokja: g.kelompok_pokja,
        urutan_kelompok: g.urutan_kelompok || gIdx + 1,
        anggota: g.anggota.map((m, mIdx) => ({
          id: 9000 + mIdx,
          kategori_organisasi: kategori,
          kelompok_pokja: g.kelompok_pokja,
          nama_anggota: m.nama_anggota,
          jabatan: m.jabatan,
          is_bidan: m.is_bidan,
          urutan_tampil: m.urutan_tampil,
          foto_profil: m.foto_profil,
          nik: m.nik,
          no_hp: m.no_hp,
          created_at: new Date(),
          updated_at: null,
        })),
      }));
      return { success: true, data: mapped };
    };

    mockGetBidanProfileAction = async () => ({
      success: true,
      data: null,
    });

    await withJsdom(async ({ dom, container }) => {
      const { BidanUserContainer } = await import("../src/components/bidan/user/bidan-user-container");
      const { createRoot } = await import("react-dom/client");
      const root = createRoot(container);

      await act(async () => {
        root.render(
          React.createElement(BidanUserContainer, {
            initialKaderList: [],
          }),
        );
      });
      await flushAsync();

      // Pindah ke tab Struktur Organisasi
      const strukturTabBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
        btn.textContent?.includes("Struktur Organisasi"),
      );
      assert.ok(strukturTabBtn, "Tombol tab Struktur Organisasi harus ditemukan");

      await act(async () => {
        strukturTabBtn.click();
      });
      await flushAsync();

      assert.equal(fkdFetchCount, 1, "Load awal FKD harus berjalan tepat 1 kali");

      // Pilih lembaga FKD (kondisi 0 kelompok)
      const fkdBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
        btn.textContent?.includes("FKD (Forum Kesehatan Desa)"),
      );
      assert.ok(fkdBtn, "Tombol pilih lembaga FKD harus ada");

      await act(async () => {
        fkdBtn.click();
      });
      await flushAsync();

      assert.ok(
        container.textContent?.includes("Belum ada kelompok pengurus pada FKD"),
        "Kondisi awal FKD harus menampilkan state 0 kelompok",
      );

      // Buka modal Tambah Kelompok
      const addGroupBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
        btn.textContent?.includes("Tambah Kelompok Baru"),
      );
      assert.ok(addGroupBtn, "Tombol Tambah Kelompok Baru harus ada");

      await act(async () => {
        addGroupBtn.click();
      });
      await flushAsync();

      const groupInput = dom.window.document.body.querySelector(
        'input[placeholder*="Pimpinan Inti"]',
      ) as HTMLInputElement | null;
      assert.ok(groupInput, "Input nama kelompok di modal harus tampil");

      await act(async () => {
        setReactInputValue(dom.window, groupInput, "Pokja Baru Bertahan");
      });

      const confirmAddBtn = Array.from(dom.window.document.body.querySelectorAll("button")).find(
        (btn) => btn.textContent?.trim() === "Tambahkan",
      );
      assert.ok(confirmAddBtn, "Tombol Tambahkan harus ditemukan");

      await act(async () => {
        confirmAddBtn.click();
      });
      await flushAsync();

      // Pop-up berhasil harus muncul
      assert.ok(
        dom.window.document.body.textContent?.includes("Kelompok baru telah ditambahkan"),
        "Pop-up sukses harus tampil setelah persistGroups berhasil",
      );

      // Simulasi parent BidanUserContainer re-render karena revalidatePath("/bidan/user")
      await act(async () => {
        root.render(
          React.createElement(BidanUserContainer, {
            initialKaderList: [],
          }),
        );
      });
      await flushAsync();

      assert.equal(
        fkdFetchCount,
        1,
        "Re-render parent dari revalidatePath DILARANG memicu re-fetch ulang FKD",
      );
      assert.ok(
        container.textContent?.includes("Pokja Baru Bertahan"),
        "Kelompok kosong baru wajib tetap tampil setelah parent re-render",
      );

      // Tutup pop-up sukses
      const closeSuccessBtn = dom.window.document.body.querySelector(
        "#member-action-success-close-btn",
      ) as HTMLButtonElement | null;
      assert.ok(closeSuccessBtn);
      await act(async () => {
        closeSuccessBtn.click();
      });
      await flushAsync();

      // Simulasi gagal menyimpan ke server: pop-up sukses TIDAK boleh muncul dan kelompok gagal harus di-rollback
      shouldFailSave = true;
      const headerAddBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
        btn.textContent?.trim() === "Tambah Kelompok",
      );
      assert.ok(headerAddBtn);
      await act(async () => {
        headerAddBtn.click();
      });
      await flushAsync();

      const secondInput = dom.window.document.body.querySelector(
        'input[placeholder*="Pimpinan Inti"]',
      ) as HTMLInputElement | null;
      assert.ok(secondInput);
      await act(async () => {
        setReactInputValue(dom.window, secondInput, "Pokja Gagal Simpan");
      });

      const secondConfirmBtn = Array.from(dom.window.document.body.querySelectorAll("button")).find(
        (btn) => btn.textContent?.trim() === "Tambahkan",
      );
      assert.ok(secondConfirmBtn);
      await act(async () => {
        secondConfirmBtn.click();
      });
      await flushAsync();

      assert.equal(
        dom.window.document.body.textContent?.includes("Kelompok baru telah ditambahkan"),
        false,
        "Pop-up sukses DILARANG muncul ketika penyimpanan server gagal",
      );
      assert.equal(
        container.textContent?.includes("Pokja Gagal Simpan"),
        false,
        "State kelompok gagal simpan wajib di-rollback",
      );
      assert.ok(
        container.textContent?.includes("Simulasi gagal menyimpan ke server"),
        "Banner error wajib tampil saat gagal menyimpan",
      );

      await act(async () => {
        root.unmount();
      });
    });
  });

  await t.test("6. Edit Nama Kelompok (PKD & FKD) di Database sida_mukti_test: Kelompok Kosong, Berisi Anggota, Urutan Terjaga, & Persistensi Reload", async () => {
    const bidan = await prisma.bidan.findFirst({ orderBy: { id: "asc" } });
    assert.ok(bidan, "Data canonical Bidan harus tersedia di sida_mukti_test");

    // 6A. Skenario FKD: Kelompok kosong & kelompok berisi anggota (termasuk tautan Bidan)
    await saveStrukturOrganisasiBatch("FKD", [
      {
        kelompok_pokja: "Kelompok Kosong Awal",
        urutan_kelompok: 1,
        anggota: [],
      },
      {
        kelompok_pokja: "Pimpinan Inti Awal",
        urutan_kelompok: 2,
        anggota: [
          {
            kategori_organisasi: "FKD",
            kelompok_pokja: "Pimpinan Inti Awal",
            nama_anggota: "Bidan Placeholder",
            jabatan: "Pembina FKD",
            is_bidan: true,
            urutan_tampil: 1,
            foto_profil: null,
            nik: null,
            no_hp: null,
          },
          {
            kategori_organisasi: "FKD",
            kelompok_pokja: "Pimpinan Inti Awal",
            nama_anggota: "H. Ahmad Uji",
            jabatan: "Ketua FKD",
            is_bidan: false,
            urutan_tampil: 2,
            foto_profil: null,
            nik: "3303010101010001",
            no_hp: "081234567890",
          },
        ],
      },
      {
        kelompok_pokja: "Pokja Akhir Tetap",
        urutan_kelompok: 3,
        anggota: [
          {
            kategori_organisasi: "FKD",
            kelompok_pokja: "Pokja Akhir Tetap",
            nama_anggota: "Sari Pokja",
            jabatan: "Koordinator",
            is_bidan: false,
            urutan_tampil: 1,
            foto_profil: null,
            nik: null,
            no_hp: null,
          },
        ],
      },
    ]);

    // Ubah nama kelompok kosong (urutan 1) dan kelompok berisi anggota (urutan 2 -> nama alfabetis di belakang urutan 3)
    await saveStrukturOrganisasiBatch("FKD", [
      {
        kelompok_pokja: "Kelompok Kosong Revisi",
        urutan_kelompok: 1,
        anggota: [],
      },
      {
        kelompok_pokja: "Zebra Pimpinan Revisi",
        urutan_kelompok: 2,
        anggota: [
          {
            kategori_organisasi: "FKD",
            kelompok_pokja: "Zebra Pimpinan Revisi",
            nama_anggota: bidan.nama_bidan,
            jabatan: "Pembina FKD",
            is_bidan: true,
            urutan_tampil: 1,
            foto_profil: bidan.foto_profil,
            nik: bidan.nik,
            no_hp: bidan.no_hp,
          },
          {
            kategori_organisasi: "FKD",
            kelompok_pokja: "Zebra Pimpinan Revisi",
            nama_anggota: "H. Ahmad Uji",
            jabatan: "Ketua FKD",
            is_bidan: false,
            urutan_tampil: 2,
            foto_profil: null,
            nik: "3303010101010001",
            no_hp: "081234567890",
          },
        ],
      },
      {
        kelompok_pokja: "Pokja Akhir Tetap",
        urutan_kelompok: 3,
        anggota: [
          {
            kategori_organisasi: "FKD",
            kelompok_pokja: "Pokja Akhir Tetap",
            nama_anggota: "Sari Pokja",
            jabatan: "Koordinator",
            is_bidan: false,
            urutan_tampil: 1,
            foto_profil: null,
            nik: null,
            no_hp: null,
          },
        ],
      },
    ]);

    const reloadedFkd = await getStrukturOrganisasiGrouped("FKD");
    assert.deepEqual(
      reloadedFkd.map((g) => ({ name: g.kelompok_pokja, order: g.urutan_kelompok, count: g.anggota.length })),
      [
        { name: "Kelompok Kosong Revisi", order: 1, count: 0 },
        { name: "Zebra Pimpinan Revisi", order: 2, count: 2 },
        { name: "Pokja Akhir Tetap", order: 3, count: 1 },
      ],
      "Urutan kelompok dan jumlah anggota FKD wajib tetap terjaga setelah nama kelompok diubah",
    );
    assert.equal(reloadedFkd[1]?.anggota[0]?.kelompok_pokja, "Zebra Pimpinan Revisi");
    assert.equal(reloadedFkd[1]?.anggota[0]?.nama_anggota, bidan.nama_bidan);
    assert.equal(reloadedFkd[1]?.anggota[1]?.kelompok_pokja, "Zebra Pimpinan Revisi");
    assert.equal(reloadedFkd[1]?.anggota[1]?.nik, "3303010101010001");
    assert.equal(reloadedFkd[1]?.anggota[1]?.no_hp, "081234567890");

    const oldFkdMembers = await prisma.struktur_organisasi.count({
      where: {
        kategori_organisasi: "FKD",
        kelompok_pokja: { in: ["Kelompok Kosong Awal", "Pimpinan Inti Awal"] },
      },
    });
    assert.equal(oldFkdMembers, 0, "Tidak boleh ada sisa anggota dengan nama kelompok FKD lama");

    // 6B. Skenario PKD: Ubah nama kelompok PKD berisi anggota & kelompok kosong, lalu muat ulang
    await saveStrukturOrganisasiBatch("PKD", [
      {
        kelompok_pokja: "Pengurus Inti PKD",
        urutan_kelompok: 1,
        anggota: [
          {
            kategori_organisasi: "PKD",
            kelompok_pokja: "Pengurus Inti PKD",
            nama_anggota: "Siti Rahmawati",
            jabatan: "Ketua PKD",
            is_bidan: false,
            urutan_tampil: 1,
            foto_profil: null,
            nik: null,
            no_hp: null,
          },
        ],
      },
      {
        kelompok_pokja: "Seksi Kosong PKD",
        urutan_kelompok: 2,
        anggota: [],
      },
    ]);

    await saveStrukturOrganisasiBatch("PKD", [
      {
        kelompok_pokja: "Pengurus Inti PKD Utama",
        urutan_kelompok: 1,
        anggota: [
          {
            kategori_organisasi: "PKD",
            kelompok_pokja: "Pengurus Inti PKD Utama",
            nama_anggota: "Siti Rahmawati",
            jabatan: "Ketua PKD",
            is_bidan: false,
            urutan_tampil: 1,
            foto_profil: null,
            nik: null,
            no_hp: null,
          },
        ],
      },
      {
        kelompok_pokja: "Seksi Pelayanan PKD",
        urutan_kelompok: 2,
        anggota: [],
      },
    ]);

    const reloadedPkd = await getStrukturOrganisasiGrouped("PKD");
    assert.deepEqual(
      reloadedPkd.map((g) => ({ name: g.kelompok_pokja, order: g.urutan_kelompok, count: g.anggota.length })),
      [
        { name: "Pengurus Inti PKD Utama", order: 1, count: 1 },
        { name: "Seksi Pelayanan PKD", order: 2, count: 0 },
      ],
    );
    assert.equal(reloadedPkd[0]?.anggota[0]?.kelompok_pokja, "Pengurus Inti PKD Utama");
    assert.equal(reloadedPkd[0]?.anggota[0]?.nama_anggota, "Siti Rahmawati");
  });

  await t.test("7. UI Edit Nama Kelompok (PKD & FKD): Ikon Edit, Pre-filled Modal, Validasi, Rollback, Live Preview, & Tampilan Publik", async () => {
    let saveCallCount = 0;
    let shouldFailSave = false;
    let lastSavedPayload: { kategori: "PKD" | "FKD"; groups: unknown } | null = null;

    const createMember = (
      id: number,
      kategori: "PKD" | "FKD",
      kelompok: string,
      nama: string,
      jabatan: string,
      urutan: number,
    ) => ({
      id,
      kategori_organisasi: kategori,
      kelompok_pokja: kelompok,
      nama_anggota: nama,
      jabatan,
      is_bidan: false,
      urutan_tampil: urutan,
      foto_profil: null,
      nik: null,
      no_hp: null,
      created_at: new Date(),
      updated_at: null,
    });

    let pkdStore: KelompokOrganisasiGroup[] = [
      {
        kelompok_pokja: "Pengurus Inti",
        urutan_kelompok: 1,
        anggota: [createMember(101, "PKD", "Pengurus Inti", "Siti Rahmawati", "Ketua PKD", 1)],
      },
      {
        kelompok_pokja: "Seksi Kesehatan",
        urutan_kelompok: 2,
        anggota: [],
      },
    ];

    let fkdStore: KelompokOrganisasiGroup[] = [
      {
        kelompok_pokja: "Pimpinan Inti",
        urutan_kelompok: 1,
        anggota: [createMember(201, "FKD", "Pimpinan Inti", "H. Ahmad Fauzi", "Ketua FKD", 1)],
      },
      {
        kelompok_pokja: "Pokja I",
        urutan_kelompok: 2,
        anggota: [],
      },
    ];

    mockGetGroupedAction = async (kategori) => ({
      success: true,
      data: kategori === "PKD" ? pkdStore : fkdStore,
    });

    mockSaveBatchAction = async (kategori, groupsRaw) => {
      saveCallCount += 1;
      lastSavedPayload = { kategori, groups: groupsRaw };
      if (shouldFailSave) {
        return { success: false, error: "Simulasi gagal menyimpan perubahan nama kelompok" };
      }
      const rawList = groupsRaw as {
        kelompok_pokja: string;
        urutan_kelompok: number;
        anggota: {
          nama_anggota: string;
          jabatan: string;
          is_bidan: boolean;
          urutan_tampil: number;
          foto_profil: string | null;
          nik: string | null;
          no_hp: string | null;
        }[];
      }[];
      const mapped: KelompokOrganisasiGroup[] = rawList.map((g, gIdx) => ({
        kelompok_pokja: g.kelompok_pokja,
        urutan_kelompok: g.urutan_kelompok || gIdx + 1,
        anggota: g.anggota.map((m, mIdx) => ({
          id: (kategori === "PKD" ? 3000 : 4000) + gIdx * 100 + mIdx,
          kategori_organisasi: kategori,
          kelompok_pokja: g.kelompok_pokja,
          nama_anggota: m.nama_anggota,
          jabatan: m.jabatan,
          is_bidan: m.is_bidan,
          urutan_tampil: m.urutan_tampil,
          foto_profil: m.foto_profil,
          nik: m.nik,
          no_hp: m.no_hp,
          created_at: new Date(),
          updated_at: null,
        })),
      }));
      if (kategori === "PKD") {
        pkdStore = mapped;
      } else {
        fkdStore = mapped;
      }
      return { success: true, data: mapped };
    };

    mockGetBidanProfileAction = async () => ({
      success: true,
      data: null,
    });

    try {
      await withJsdom(async ({ dom, container }) => {
        const { BidanUserContainer } = await import("../src/components/bidan/user/bidan-user-container");
        const { OrganogramChart } = await import("../src/components/landing/organogram-chart");
        const { createRoot } = await import("react-dom/client");
        const root = createRoot(container);

        await act(async () => {
          root.render(
            React.createElement(BidanUserContainer, {
              initialKaderList: [],
            }),
          );
        });
        await flushAsync();

        // Buka tab Struktur Organisasi (default kategori: PKD, mode: Form Builder)
        const strukturTabBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("Struktur Organisasi"),
        );
        assert.ok(strukturTabBtn, "Tombol tab Struktur Organisasi harus ditemukan");

        await act(async () => {
          strukturTabBtn.click();
        });
        await flushAsync();

        // Pastikan tombol Edit Nama Kelompok ada di sebelah tombol Hapus Kelompok
        const editButtons = Array.from(
          container.querySelectorAll('button[aria-label="Edit Nama Kelompok"]'),
        ) as HTMLButtonElement[];
        assert.equal(editButtons.length, 2, "Kedua kelompok PKD harus memiliki tombol Edit Nama Kelompok");
        assert.equal(editButtons[0]?.getAttribute("title"), "Edit Nama Kelompok");
        assert.equal(
          editButtons[0]?.nextElementSibling?.getAttribute("title"),
          "Hapus Kelompok",
          "Tombol Edit Nama Kelompok harus berada tepat di sebelah tombol Hapus Kelompok",
        );

        // 1. Klik Edit pada kelompok pertama PKD ("Pengurus Inti") -> modal pre-filled
        await act(async () => {
          editButtons[0]!.click();
        });
        await flushAsync();

        assert.ok(
          dom.window.document.body.textContent?.includes("Edit Nama Kelompok"),
          "Judul modal edit nama kelompok harus tampil",
        );
        const modalInput = dom.window.document.body.querySelector(
          'input[placeholder*="Pengurus Inti"]',
        ) as HTMLInputElement | null;
        assert.ok(modalInput, "Input nama kelompok di modal edit harus tampil");
        assert.equal(modalInput.value, "Pengurus Inti", "Input wajib terisi otomatis dengan nama kelompok saat ini");

        // 2. Tidak ada perubahan setelah trim -> tutup langsung tanpa memanggil server
        await act(async () => {
          setReactInputValue(dom.window, modalInput, "   Pengurus Inti   ");
        });
        const saveBtnNoChange = Array.from(dom.window.document.body.querySelectorAll("button")).find(
          (btn) => btn.textContent?.trim() === "Simpan",
        ) as HTMLButtonElement | undefined;
        assert.ok(saveBtnNoChange, "Tombol Simpan harus ada pada mode edit");
        await act(async () => {
          saveBtnNoChange.click();
        });
        await flushAsync();

        assert.equal(saveCallCount, 0, "Tanpa perubahan setelah dirapikan spasi tidak boleh memanggil server");
        assert.equal(
          dom.window.document.body.textContent?.includes("Edit Nama Kelompok"),
          false,
          "Modal edit wajib langsung tertutup saat nama tidak berubah",
        );

        // 3. Validasi kosong, > 100 karakter, dan duplikat case-insensitive pada PKD
        const reopenEditBtn = container.querySelector(
          'button[aria-label="Edit Nama Kelompok"]',
        ) as HTMLButtonElement | null;
        assert.ok(reopenEditBtn);
        await act(async () => {
          reopenEditBtn.click();
        });
        await flushAsync();

        const editInput = dom.window.document.body.querySelector(
          'input[placeholder*="Pengurus Inti"]',
        ) as HTMLInputElement | null;
        assert.ok(editInput);

        // 3a. Kosong (tombol Simpan disabled + Enter memunculkan pesan tanpa memanggil server)
        await act(async () => {
          setReactInputValue(dom.window, editInput, "   ");
        });
        const saveBtnEmpty = Array.from(dom.window.document.body.querySelectorAll("button")).find(
          (btn) => btn.textContent?.trim() === "Simpan",
        ) as HTMLButtonElement | undefined;
        assert.ok(saveBtnEmpty);
        assert.equal(saveBtnEmpty.disabled, true, "Tombol Simpan harus nonaktif saat nama kelompok kosong");

        await act(async () => {
          editInput.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        });
        await flushAsync();
        assert.equal(saveCallCount, 0);
        assert.ok(
          dom.window.document.body.textContent?.includes("Nama kelompok tidak boleh kosong."),
        );

        // 3b. Melebihi 100 karakter
        await act(async () => {
          setReactInputValue(dom.window, editInput, "K".repeat(101));
        });
        const saveBtnOverLimit = Array.from(dom.window.document.body.querySelectorAll("button")).find(
          (btn) => btn.textContent?.trim() === "Simpan",
        ) as HTMLButtonElement | undefined;
        assert.ok(saveBtnOverLimit);
        await act(async () => {
          saveBtnOverLimit.click();
        });
        await flushAsync();
        assert.equal(saveCallCount, 0, "Nama > 100 karakter dilarang dikirim ke server");
        assert.ok(
          dom.window.document.body.textContent?.includes("Nama kelompok maksimal 100 karakter."),
        );

        // 3c. Duplikat case-insensitive dengan kelompok lain di PKD ("Seksi Kesehatan")
        await act(async () => {
          setReactInputValue(dom.window, editInput, "seksi kesehatan");
        });
        const saveBtnDup = Array.from(dom.window.document.body.querySelectorAll("button")).find(
          (btn) => btn.textContent?.trim() === "Simpan",
        ) as HTMLButtonElement | undefined;
        assert.ok(saveBtnDup);
        await act(async () => {
          saveBtnDup.click();
        });
        await flushAsync();
        assert.equal(saveCallCount, 0, "Duplikat nama kelompok pada PKD dilarang dikirim ke server");
        assert.ok(
          dom.window.document.body.textContent?.includes('Kelompok "seksi kesehatan" sudah ada di PKD.'),
        );

        // 4. Perbaikan huruf kapital pada kelompok itu sendiri ("Pengurus Inti" -> "pengurus inti") harus diizinkan
        await act(async () => {
          setReactInputValue(dom.window, editInput, "pengurus inti");
        });
        const saveBtnCapFix = Array.from(dom.window.document.body.querySelectorAll("button")).find(
          (btn) => btn.textContent?.trim() === "Simpan",
        ) as HTMLButtonElement | undefined;
        assert.ok(saveBtnCapFix);
        await act(async () => {
          saveBtnCapFix.click();
        });
        await flushAsync();

        assert.equal(saveCallCount, 1, "Perbaikan kapitalisasi pada kelompok itu sendiri wajib tersimpan");
        assert.ok(
          dom.window.document.body.textContent?.includes("Nama kelompok telah diperbarui"),
          "Pop-up notifikasi sukses wajib muncul setelah berhasil mengubah nama kelompok",
        );

        const closeSuccessBtn1 = dom.window.document.body.querySelector(
          "#member-action-success-close-btn",
        ) as HTMLButtonElement | null;
        assert.ok(closeSuccessBtn1);
        await act(async () => {
          closeSuccessBtn1.click();
        });
        await flushAsync();

        // Ubah nama kelompok PKD ke nama baru yang jelas dan verifikasi payload anggota & Live Preview
        const pkdEditBtnAfter = container.querySelector(
          'button[aria-label="Edit Nama Kelompok"]',
        ) as HTMLButtonElement | null;
        assert.ok(pkdEditBtnAfter);
        await act(async () => {
          pkdEditBtnAfter.click();
        });
        await flushAsync();

        const pkdInputRename = dom.window.document.body.querySelector(
          'input[placeholder*="Pengurus Inti"]',
        ) as HTMLInputElement | null;
        assert.ok(pkdInputRename);
        assert.equal(pkdInputRename.value, "pengurus inti");

        await act(async () => {
          setReactInputValue(dom.window, pkdInputRename, "Pengurus Inti Utama");
        });
        const savePkdRenameBtn = Array.from(dom.window.document.body.querySelectorAll("button")).find(
          (btn) => btn.textContent?.trim() === "Simpan",
        ) as HTMLButtonElement | undefined;
        assert.ok(savePkdRenameBtn);
        await act(async () => {
          savePkdRenameBtn.click();
        });
        await flushAsync();

        assert.equal(saveCallCount, 2);
        assert.equal(
          (lastSavedPayload as { kategori: string } | null)?.kategori,
          "PKD",
        );
        const savedPkdGroups = (lastSavedPayload as {
          groups: { kelompok_pokja: string; anggota: { kelompok_pokja: string }[] }[];
        }).groups;
        assert.equal(savedPkdGroups[0]?.kelompok_pokja, "Pengurus Inti Utama");
        assert.equal(savedPkdGroups[0]?.anggota[0]?.kelompok_pokja, "Pengurus Inti Utama");
        assert.ok(container.textContent?.includes("Pengurus Inti Utama"));

        const closeSuccessBtn2 = dom.window.document.body.querySelector(
          "#member-action-success-close-btn",
        ) as HTMLButtonElement | null;
        assert.ok(closeSuccessBtn2);
        await act(async () => {
          closeSuccessBtn2.click();
        });
        await flushAsync();

        // Verifikasi Live Preview PKD menampilkan nama kelompok baru
        const livePreviewBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("Live Preview"),
        );
        assert.ok(livePreviewBtn);
        await act(async () => {
          livePreviewBtn.click();
        });
        await flushAsync();
        assert.ok(container.textContent?.includes("Pengurus Inti Utama"));
        assert.ok(container.textContent?.includes("Siti Rahmawati"));

        // Kembali ke Form Builder dan pindah ke kategori FKD
        const builderBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("Form Builder"),
        );
        assert.ok(builderBtn);
        await act(async () => {
          builderBtn.click();
        });
        await flushAsync();

        const fkdBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("FKD (Forum Kesehatan Desa)"),
        );
        assert.ok(fkdBtn);
        await act(async () => {
          fkdBtn.click();
        });
        await flushAsync();

        // 5. Edit kelompok FKD yang masih kosong (urutan ke-2: "Pokja I" -> "Pokja I - Pemberdayaan")
        const fkdEditButtons = Array.from(
          container.querySelectorAll('button[aria-label="Edit Nama Kelompok"]'),
        ) as HTMLButtonElement[];
        assert.equal(fkdEditButtons.length, 2, "Kedua kelompok FKD harus memiliki tombol Edit Nama Kelompok");

        await act(async () => {
          fkdEditButtons[1]!.click();
        });
        await flushAsync();

        const fkdInput = dom.window.document.body.querySelector(
          'input[placeholder*="Pimpinan Inti"]',
        ) as HTMLInputElement | null;
        assert.ok(fkdInput);
        assert.equal(fkdInput.value, "Pokja I");

        await act(async () => {
          setReactInputValue(dom.window, fkdInput, "Pokja I - Pemberdayaan");
        });
        const saveFkdBtn = Array.from(dom.window.document.body.querySelectorAll("button")).find(
          (btn) => btn.textContent?.trim() === "Simpan",
        ) as HTMLButtonElement | undefined;
        assert.ok(saveFkdBtn);
        await act(async () => {
          saveFkdBtn.click();
        });
        await flushAsync();

        assert.equal(saveCallCount, 3);
        assert.ok(container.textContent?.includes("Pokja I - Pemberdayaan"));
        assert.ok(dom.window.document.body.textContent?.includes("Nama kelompok telah diperbarui"));

        const closeSuccessBtn3 = dom.window.document.body.querySelector(
          "#member-action-success-close-btn",
        ) as HTMLButtonElement | null;
        assert.ok(closeSuccessBtn3);
        await act(async () => {
          closeSuccessBtn3.click();
        });
        await flushAsync();

        // 6. Simulasi server gagal saat edit nama kelompok FKD -> rollback & tanpa pop-up sukses
        shouldFailSave = true;
        const fkdFirstEditBtn = container.querySelector(
          'button[aria-label="Edit Nama Kelompok"]',
        ) as HTMLButtonElement | null;
        assert.ok(fkdFirstEditBtn);
        await act(async () => {
          fkdFirstEditBtn.click();
        });
        await flushAsync();

        const fkdFailInput = dom.window.document.body.querySelector(
          'input[placeholder*="Pimpinan Inti"]',
        ) as HTMLInputElement | null;
        assert.ok(fkdFailInput);
        await act(async () => {
          setReactInputValue(dom.window, fkdFailInput, "Pimpinan Gagal Simpan");
        });
        const saveFailBtn = Array.from(dom.window.document.body.querySelectorAll("button")).find(
          (btn) => btn.textContent?.trim() === "Simpan",
        ) as HTMLButtonElement | undefined;
        assert.ok(saveFailBtn);
        await act(async () => {
          saveFailBtn.click();
        });
        await flushAsync();

        assert.equal(
          dom.window.document.body.textContent?.includes("Nama kelompok telah diperbarui"),
          false,
          "Pop-up sukses DILARANG muncul saat server gagal menyimpan edit nama kelompok",
        );
        assert.equal(
          container.textContent?.includes("Pimpinan Gagal Simpan"),
          false,
          "Nama kelompok gagal simpan wajib di-rollback ke nama sebelumnya",
        );
        assert.ok(
          container.textContent?.includes("Pimpinan Inti"),
          "Nama kelompok lama wajib tampil kembali setelah rollback",
        );
        assert.ok(
          container.textContent?.includes("Simulasi gagal menyimpan perubahan nama kelompok"),
          "Banner error wajib tampil saat edit nama kelompok gagal disimpan",
        );

        // 7. Verifikasi tampilan publik OrganogramChart menampilkan hasil nama kelompok PKD & FKD terbaru
        await act(async () => {
          root.render(
            React.createElement(OrganogramChart, {
              kaderList: [],
              pkdGroups: pkdStore,
              fkdGroups: fkdStore,
            }),
          );
        });
        await flushAsync();

        assert.ok(
          container.textContent?.includes("Pengurus Inti Utama"),
          "Tampilan publik PKD wajib menampilkan nama kelompok baru",
        );

        const publicFkdTab = Array.from(container.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("Forum Kesehatan Desa"),
        );
        assert.ok(publicFkdTab);
        await act(async () => {
          publicFkdTab.click();
        });
        await flushAsync();

        assert.ok(
          container.textContent?.includes("Pokja I - Pemberdayaan"),
          "Tampilan publik FKD wajib menampilkan nama kelompok baru",
        );

        await act(async () => {
          root.unmount();
        });
      });
    } finally {
      mockGetGroupedAction = null;
      mockSaveBatchAction = null;
      mockGetBidanProfileAction = null;
    }
  });

  await t.test("8. Timing Modal Loading, Pop-Up Sukses GPU, Rollback Gagal (PKD & FKD), & Kontrak Server Action", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");

    // Verifikasi kontrak optimasi Server Action saveStrukturOrganisasiBatchAction
    const actionsSrc = fs.readFileSync(path.resolve(process.cwd(), "src/server/actions.ts"), "utf-8");
    const batchActionMatch = actionsSrc.match(
      /export async function saveStrukturOrganisasiBatchAction[\s\S]*?\n\}\n/,
    );
    assert.ok(batchActionMatch, "Fungsi saveStrukturOrganisasiBatchAction harus ditemukan di src/server/actions.ts");
    assert.ok(
      batchActionMatch[0].includes('revalidatePath("/")'),
      'saveStrukturOrganisasiBatchAction wajib mempertahankan revalidatePath("/") untuk Landing Page',
    );
    assert.ok(
      batchActionMatch[0].includes("recordLogAktivitas"),
      "saveStrukturOrganisasiBatchAction wajib mempertahankan pencatatan recordLogAktivitas",
    );
    assert.equal(
      batchActionMatch[0].includes('revalidatePath("/bidan/user")'),
      false,
      'saveStrukturOrganisasiBatchAction tidak boleh memanggil revalidatePath("/bidan/user") yang memicu listKader() ulang',
    );

    const createMember = (
      id: number,
      kategori: "PKD" | "FKD",
      kelompok: string,
      nama: string,
      jabatan: string,
      urutan: number,
    ) => ({
      id,
      kategori_organisasi: kategori,
      kelompok_pokja: kelompok,
      nama_anggota: nama,
      jabatan,
      is_bidan: false,
      urutan_tampil: urutan,
      foto_profil: null,
      nik: null,
      no_hp: null,
      created_at: new Date(),
      updated_at: null,
    });

    let pkdStore: KelompokOrganisasiGroup[] = [
      {
        kelompok_pokja: "Pengurus Inti",
        urutan_kelompok: 1,
        anggota: [createMember(101, "PKD", "Pengurus Inti", "Siti Rahmawati", "Ketua PKD", 1)],
      },
      {
        kelompok_pokja: "Seksi Kesehatan",
        urutan_kelompok: 2,
        anggota: [],
      },
    ];

    let fkdStore: KelompokOrganisasiGroup[] = [
      {
        kelompok_pokja: "Pimpinan Inti",
        urutan_kelompok: 1,
        anggota: [createMember(201, "FKD", "Pimpinan Inti", "H. Ahmad Fauzi", "Ketua FKD", 1)],
      },
      {
        kelompok_pokja: "Pokja I",
        urutan_kelompok: 2,
        anggota: [],
      },
    ];

    const mapGroupsPayload = (kategori: "PKD" | "FKD", groupsRaw: unknown): KelompokOrganisasiGroup[] => {
      const rawList = groupsRaw as {
        kelompok_pokja: string;
        urutan_kelompok: number;
        anggota: {
          nama_anggota: string;
          jabatan: string;
          is_bidan: boolean;
          urutan_tampil: number;
          foto_profil: string | null;
          nik: string | null;
          no_hp: string | null;
        }[];
      }[];
      return rawList.map((g, gIdx) => ({
        kelompok_pokja: g.kelompok_pokja,
        urutan_kelompok: g.urutan_kelompok || gIdx + 1,
        anggota: g.anggota.map((m, mIdx) => ({
          id: (kategori === "PKD" ? 5000 : 6000) + gIdx * 100 + mIdx,
          kategori_organisasi: kategori,
          kelompok_pokja: g.kelompok_pokja,
          nama_anggota: m.nama_anggota,
          jabatan: m.jabatan,
          is_bidan: m.is_bidan,
          urutan_tampil: m.urutan_tampil,
          foto_profil: m.foto_profil,
          nik: m.nik,
          no_hp: m.no_hp,
          created_at: new Date(),
          updated_at: null,
        })),
      }));
    };

    type SaveActionResult = { success: boolean; data?: KelompokOrganisasiGroup[]; error?: string };
    let pendingSave:
      | {
          kategori: "PKD" | "FKD";
          groupsRaw: unknown;
          resolve: (res: SaveActionResult) => void;
        }
      | null = null;

    mockGetGroupedAction = async (kategori) => ({
      success: true,
      data: kategori === "PKD" ? pkdStore : fkdStore,
    });

    mockSaveBatchAction = (kategori, groupsRaw) =>
      new Promise<SaveActionResult>((resolve) => {
        pendingSave = { kategori, groupsRaw, resolve };
      });

    mockGetBidanProfileAction = async () => ({
      success: true,
      data: null,
    });

    const resolvePendingSuccess = async () => {
      assert.ok(pendingSave, "Harus ada permintaan saveStrukturOrganisasiBatchAction yang sedang menunggu");
      const current = pendingSave;
      pendingSave = null;
      const mapped = mapGroupsPayload(current.kategori, current.groupsRaw);
      if (current.kategori === "PKD") {
        pkdStore = mapped;
      } else {
        fkdStore = mapped;
      }
      await act(async () => {
        current.resolve({ success: true, data: mapped });
      });
      await flushAsync();
    };

    const resolvePendingFailure = async (errorMessage: string) => {
      assert.ok(pendingSave, "Harus ada permintaan saveStrukturOrganisasiBatchAction yang sedang menunggu");
      const current = pendingSave;
      pendingSave = null;
      await act(async () => {
        current.resolve({ success: false, error: errorMessage });
      });
      await flushAsync();
    };

    const assertSuccessModalGpuAndClose = async (
      doc: Document,
      expectedTitle: string,
      expectedDescription?: string,
    ) => {
      const titleEl = doc.body.querySelector("#member-action-success-title") as HTMLElement | null;
      assert.ok(titleEl, `Pop-up sukses "${expectedTitle}" harus langsung tampil setelah server merespons`);
      assert.equal(titleEl.textContent?.trim(), expectedTitle);
      if (expectedDescription) {
        assert.ok(doc.body.textContent?.includes(expectedDescription));
      }

      const modalPanel = titleEl.closest('div[role="dialog"]') as HTMLElement | null;
      assert.ok(modalPanel, "Panel dialog pop-up sukses harus ditemukan");
      assert.ok(
        modalPanel.className.includes("modal-confirm-pop-in"),
        "Panel pop-up sukses wajib memakai animasi GPU modal-confirm-pop-in",
      );
      assert.equal(
        modalPanel.className.includes("animate-in"),
        false,
        "Panel pop-up sukses tidak boleh memakai kelas animate-in bawaan jika sudah memakai modal-confirm-pop-in",
      );

      const contentWrapper = titleEl.parentElement?.parentElement as HTMLElement | null;
      assert.ok(contentWrapper, "Wrapper konten pop-up sukses harus ditemukan");
      assert.equal(
        contentWrapper.className.includes("animate-in"),
        false,
        "Wrapper konten pop-up sukses tidak boleh memakai animasi ganda animate-in",
      );

      const iconBadge = contentWrapper.firstElementChild as HTMLElement | null;
      assert.ok(iconBadge, "Badge ikon centang pop-up sukses harus ditemukan");
      assert.ok(
        iconBadge.className.includes("modal-confirm-icon-in"),
        "Badge ikon centang pop-up sukses wajib memakai kelas modal-confirm-icon-in",
      );
      assert.equal(
        iconBadge.className.includes("animate-in"),
        false,
        "Badge ikon centang tidak boleh memakai animasi ganda animate-in",
      );

      const closeBtn = doc.body.querySelector("#member-action-success-close-btn") as HTMLButtonElement | null;
      assert.ok(closeBtn, "Tombol Tutup pop-up sukses harus tersedia");
      await act(async () => {
        closeBtn.click();
      });
      await flushAsync();
      assert.equal(doc.body.querySelector("#member-action-success-title"), null);
    };

    const findBodyButton = (doc: Document, label: string): HTMLButtonElement | undefined =>
      Array.from(doc.body.querySelectorAll("button")).find(
        (btn) => btn.textContent?.trim() === label,
      ) as HTMLButtonElement | undefined;

    try {
      await withJsdom(async ({ dom, container }) => {
        const { BidanUserContainer } = await import("../src/components/bidan/user/bidan-user-container");
        const { createRoot } = await import("react-dom/client");
        const root = createRoot(container);

        await act(async () => {
          root.render(
            React.createElement(BidanUserContainer, {
              initialKaderList: [],
            }),
          );
        });
        await flushAsync();

        // Masuk ke tab Struktur Organisasi (default PKD)
        const strukturTabBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("Struktur Organisasi"),
        );
        assert.ok(strukturTabBtn, "Tombol tab Struktur Organisasi harus ditemukan");
        await act(async () => {
          strukturTabBtn.click();
        });
        await flushAsync();

        // ── 8A. PKD: Tambah Anggota (loading tertahan -> sukses -> pop-up GPU) ──
        const addPkdMemberBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("Tambah Anggota"),
        ) as HTMLButtonElement | undefined;
        assert.ok(addPkdMemberBtn, "Tombol Tambah Anggota PKD harus ada");
        await act(async () => {
          addPkdMemberBtn.click();
        });
        await flushAsync();

        const pkdNameInput = dom.window.document.body.querySelector(
          'input[placeholder="Contoh: Siti Rahmawati"]',
        ) as HTMLInputElement | null;
        const pkdRoleInput = dom.window.document.body.querySelector(
          'input[placeholder*="Ketua / Sekretaris"]',
        ) as HTMLInputElement | null;
        assert.ok(pkdNameInput && pkdRoleInput);

        await act(async () => {
          setReactInputValue(dom.window, pkdNameInput, "Dewi Lestari");
          setReactInputValue(dom.window, pkdRoleInput, "Sekretaris PKD");
        });

        const applyAddPkdBtn = findBodyButton(dom.window.document, "Terapkan");
        assert.ok(applyAddPkdBtn);
        await act(async () => {
          applyAddPkdBtn.click();
        });

        // Saat request server belum selesai: modal tetap terbuka, tombol Terapkan menampilkan "Menyimpan...", Kembali nonaktif
        assert.ok(
          dom.window.document.body.textContent?.includes("Tambah Anggota Struktur Organisasi"),
          "Modal Tambah Anggota PKD wajib tetap terbuka selama proses simpan ke server berlangsung",
        );
        const savingAddPkdBtn = Array.from(dom.window.document.body.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("Menyimpan..."),
        ) as HTMLButtonElement | undefined;
        const cancelAddPkdBtn = findBodyButton(dom.window.document, "Kembali");
        assert.ok(savingAddPkdBtn && savingAddPkdBtn.disabled, 'Tombol submit harus menampilkan "Menyimpan..." dan nonaktif');
        assert.ok(cancelAddPkdBtn && cancelAddPkdBtn.disabled, 'Tombol "Kembali" wajib dinonaktifkan saat Menyimpan...');
        assert.equal(
          dom.window.document.body.querySelector("#member-action-success-title"),
          null,
          "Pop-up sukses tidak boleh muncul sebelum server selesai menyimpan",
        );

        await resolvePendingSuccess();
        assert.equal(
          dom.window.document.body.textContent?.includes("Tambah Anggota Struktur Organisasi"),
          false,
          "Modal Tambah Anggota PKD wajib tertutup setelah penyimpanan berhasil",
        );
        await assertSuccessModalGpuAndClose(dom.window.document, "Anggota baru telah ditambahkan");

        // ── 8B. PKD: Edit Anggota (loading tertahan -> sukses -> pop-up GPU) ──
        const editPkdMemberBtns = container.querySelectorAll('button[title="Edit"]');
        assert.ok(editPkdMemberBtns.length >= 1);
        await act(async () => {
          (editPkdMemberBtns[0] as HTMLButtonElement).click();
        });
        await flushAsync();

        const editPkdRoleInput = dom.window.document.body.querySelector(
          'input[placeholder*="Ketua / Sekretaris"]',
        ) as HTMLInputElement | null;
        assert.ok(editPkdRoleInput);
        await act(async () => {
          setReactInputValue(dom.window, editPkdRoleInput, "Ketua PKD Utama");
        });

        const applyEditPkdBtn = findBodyButton(dom.window.document, "Terapkan");
        assert.ok(applyEditPkdBtn);
        await act(async () => {
          applyEditPkdBtn.click();
        });

        assert.ok(
          dom.window.document.body.textContent?.includes("Edit Anggota Struktur Organisasi"),
          "Modal Edit Anggota PKD wajib tetap terbuka selama proses simpan berlangsung",
        );
        const savingEditPkdBtn = Array.from(dom.window.document.body.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("Menyimpan..."),
        ) as HTMLButtonElement | undefined;
        const cancelEditPkdBtn = findBodyButton(dom.window.document, "Kembali");
        assert.ok(savingEditPkdBtn && savingEditPkdBtn.disabled);
        assert.ok(cancelEditPkdBtn && cancelEditPkdBtn.disabled);

        await resolvePendingSuccess();
        assert.equal(
          dom.window.document.body.textContent?.includes("Edit Anggota Struktur Organisasi"),
          false,
        );
        await assertSuccessModalGpuAndClose(
          dom.window.document,
          "Data telah berhasil diperbarui",
          "Perubahan data anggota berhasil disimpan ke dalam bagan struktur.",
        );

        // ── 8C. PKD: Hapus Anggota (loading tertahan -> sukses -> pop-up GPU) ──
        const deletePkdMemberBtns = container.querySelectorAll('button[title="Hapus"]');
        assert.equal(deletePkdMemberBtns.length, 2);
        await act(async () => {
          (deletePkdMemberBtns[1] as HTMLButtonElement).click();
        });
        await flushAsync();

        const confirmDeleteMemberBtn = findBodyButton(dom.window.document, "Ya");
        assert.ok(confirmDeleteMemberBtn);
        await act(async () => {
          confirmDeleteMemberBtn.click();
        });

        assert.ok(
          dom.window.document.body.textContent?.includes("Yakin ingin menghapus?"),
          "Modal Konfirmasi Hapus Anggota wajib tetap terbuka selama penghapusan berlangsung",
        );
        const deletingMemberBtn = Array.from(dom.window.document.body.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("Menghapus..."),
        ) as HTMLButtonElement | undefined;
        const cancelDeleteMemberBtn = findBodyButton(dom.window.document, "Tidak");
        assert.ok(deletingMemberBtn && deletingMemberBtn.disabled);
        assert.ok(cancelDeleteMemberBtn && cancelDeleteMemberBtn.disabled);

        await resolvePendingSuccess();
        assert.equal(dom.window.document.body.textContent?.includes("Yakin ingin menghapus?"), false);
        await assertSuccessModalGpuAndClose(
          dom.window.document,
          "Data berhasil dihapus",
          "Data anggota berhasil dihapus dari struktur organisasi.",
        );

        // ── 8D. PKD: Hapus Kelompok (loading tertahan -> sukses -> pop-up GPU) ──
        const deletePkdGroupBtns = container.querySelectorAll('button[title="Hapus Kelompok"]');
        assert.equal(deletePkdGroupBtns.length, 2);
        await act(async () => {
          (deletePkdGroupBtns[1] as HTMLButtonElement).click();
        });
        await flushAsync();

        const confirmDeletePkdGroupBtn = findBodyButton(dom.window.document, "Ya");
        assert.ok(confirmDeletePkdGroupBtn);
        await act(async () => {
          confirmDeletePkdGroupBtn.click();
        });

        assert.ok(
          dom.window.document.body.textContent?.includes("Yakin ingin menghapus kelompok ini?"),
          "Modal Konfirmasi Hapus Kelompok PKD wajib tetap terbuka selama proses hapus berlangsung",
        );
        assert.ok(
          dom.window.document.body.textContent?.includes("Seksi Kesehatan"),
          "Nama kelompok PKD yang sedang dihapus harus tetap tampil stabil selama loading",
        );
        const deletingPkdGroupBtn = Array.from(dom.window.document.body.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("Menghapus..."),
        ) as HTMLButtonElement | undefined;
        const cancelDeletePkdGroupBtn = findBodyButton(dom.window.document, "Tidak");
        assert.ok(deletingPkdGroupBtn && deletingPkdGroupBtn.disabled);
        assert.ok(cancelDeletePkdGroupBtn && cancelDeletePkdGroupBtn.disabled);

        await resolvePendingSuccess();
        assert.equal(dom.window.document.body.textContent?.includes("Yakin ingin menghapus kelompok ini?"), false);
        await assertSuccessModalGpuAndClose(
          dom.window.document,
          "Data berhasil dihapus",
          "Kelompok berhasil dihapus dari struktur organisasi.",
        );

        // ── 8E. PKD: Gagal Tambah Anggota -> Modal tertutup, rollback, error banner, tanpa pop-up sukses ──
        const addPkdFailBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("Tambah Anggota"),
        ) as HTMLButtonElement | undefined;
        assert.ok(addPkdFailBtn);
        await act(async () => {
          addPkdFailBtn.click();
        });
        await flushAsync();

        const failPkdNameInput = dom.window.document.body.querySelector(
          'input[placeholder="Contoh: Siti Rahmawati"]',
        ) as HTMLInputElement | null;
        const failPkdRoleInput = dom.window.document.body.querySelector(
          'input[placeholder*="Ketua / Sekretaris"]',
        ) as HTMLInputElement | null;
        assert.ok(failPkdNameInput && failPkdRoleInput);
        await act(async () => {
          setReactInputValue(dom.window, failPkdNameInput, "Anggota Gagal PKD");
          setReactInputValue(dom.window, failPkdRoleInput, "Anggota");
        });

        const applyFailPkdBtn = findBodyButton(dom.window.document, "Terapkan");
        assert.ok(applyFailPkdBtn);
        await act(async () => {
          applyFailPkdBtn.click();
        });
        await resolvePendingFailure("Simulasi gagal tambah anggota PKD");

        assert.equal(dom.window.document.body.textContent?.includes("Tambah Anggota Struktur Organisasi"), false);
        assert.equal(dom.window.document.body.querySelector("#member-action-success-title"), null);
        assert.equal(container.textContent?.includes("Anggota Gagal PKD"), false);
        assert.ok(container.textContent?.includes("Simulasi gagal tambah anggota PKD"));

        // ── 8F. Pindah ke FKD: Tambah Anggota, Edit Anggota, Hapus Kelompok (Indeks 0), & Gagal Rollback ──
        const fkdBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("FKD (Forum Kesehatan Desa)"),
        );
        assert.ok(fkdBtn);
        await act(async () => {
          fkdBtn.click();
        });
        await flushAsync();

        // Tambah Anggota FKD
        const addFkdMemberBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("Tambah Anggota"),
        ) as HTMLButtonElement | undefined;
        assert.ok(addFkdMemberBtn);
        await act(async () => {
          addFkdMemberBtn.click();
        });
        await flushAsync();

        const fkdNameInput = dom.window.document.body.querySelector(
          'input[placeholder="Contoh: Siti Rahmawati"]',
        ) as HTMLInputElement | null;
        const fkdRoleInput = dom.window.document.body.querySelector(
          'input[placeholder*="Ketua / Sekretaris"]',
        ) as HTMLInputElement | null;
        assert.ok(fkdNameInput && fkdRoleInput);
        await act(async () => {
          setReactInputValue(dom.window, fkdNameInput, "Eka Prasetya");
          setReactInputValue(dom.window, fkdRoleInput, "Sekretaris FKD");
        });

        const applyAddFkdBtn = findBodyButton(dom.window.document, "Terapkan");
        assert.ok(applyAddFkdBtn);
        await act(async () => {
          applyAddFkdBtn.click();
        });

        assert.ok(dom.window.document.body.textContent?.includes("Tambah Anggota Struktur Organisasi"));
        const savingAddFkdBtn = Array.from(dom.window.document.body.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("Menyimpan..."),
        ) as HTMLButtonElement | undefined;
        const cancelAddFkdBtn = findBodyButton(dom.window.document, "Kembali");
        assert.ok(savingAddFkdBtn && savingAddFkdBtn.disabled);
        assert.ok(cancelAddFkdBtn && cancelAddFkdBtn.disabled);

        await resolvePendingSuccess();
        assert.equal(dom.window.document.body.textContent?.includes("Tambah Anggota Struktur Organisasi"), false);
        await assertSuccessModalGpuAndClose(dom.window.document, "Anggota baru telah ditambahkan");

        // Edit Anggota FKD
        const editFkdMemberBtn = container.querySelector('button[title="Edit"]') as HTMLButtonElement | null;
        assert.ok(editFkdMemberBtn);
        await act(async () => {
          editFkdMemberBtn.click();
        });
        await flushAsync();

        const editFkdRoleInput = dom.window.document.body.querySelector(
          'input[placeholder*="Ketua / Sekretaris"]',
        ) as HTMLInputElement | null;
        assert.ok(editFkdRoleInput);
        await act(async () => {
          setReactInputValue(dom.window, editFkdRoleInput, "Ketua Umum FKD");
        });

        const applyEditFkdBtn = findBodyButton(dom.window.document, "Terapkan");
        assert.ok(applyEditFkdBtn);
        await act(async () => {
          applyEditFkdBtn.click();
        });

        assert.ok(dom.window.document.body.textContent?.includes("Edit Anggota Struktur Organisasi"));
        const savingEditFkdBtn = Array.from(dom.window.document.body.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("Menyimpan..."),
        ) as HTMLButtonElement | undefined;
        const cancelEditFkdBtn = findBodyButton(dom.window.document, "Kembali");
        assert.ok(savingEditFkdBtn && savingEditFkdBtn.disabled);
        assert.ok(cancelEditFkdBtn && cancelEditFkdBtn.disabled);

        await resolvePendingSuccess();
        assert.equal(dom.window.document.body.textContent?.includes("Edit Anggota Struktur Organisasi"), false);
        await assertSuccessModalGpuAndClose(
          dom.window.document,
          "Data telah berhasil diperbarui",
          "Perubahan data anggota berhasil disimpan ke dalam bagan struktur.",
        );

        // Hapus Kelompok FKD (indeks 0: "Pimpinan Inti" ketika "Pokja I" masih ada)
        const deleteFkdGroupBtns = container.querySelectorAll('button[title="Hapus Kelompok"]');
        assert.equal(deleteFkdGroupBtns.length, 2);
        await act(async () => {
          (deleteFkdGroupBtns[0] as HTMLButtonElement).click();
        });
        await flushAsync();

        const confirmDeleteFkdGroupBtn = findBodyButton(dom.window.document, "Ya");
        assert.ok(confirmDeleteFkdGroupBtn);
        await act(async () => {
          confirmDeleteFkdGroupBtn.click();
        });

        assert.ok(
          dom.window.document.body.textContent?.includes("Yakin ingin menghapus kelompok ini?"),
          "Modal Konfirmasi Hapus Kelompok FKD wajib tetap terbuka selama proses hapus berlangsung",
        );
        assert.ok(
          dom.window.document.body.textContent?.includes("Pimpinan Inti"),
          "Nama kelompok FKD yang dihapus wajib tetap stabil (tidak tertukar dengan Pokja I)",
        );
        const deletingFkdGroupBtn = Array.from(dom.window.document.body.querySelectorAll("button")).find((btn) =>
          btn.textContent?.includes("Menghapus..."),
        ) as HTMLButtonElement | undefined;
        const cancelDeleteFkdGroupBtn = findBodyButton(dom.window.document, "Tidak");
        assert.ok(deletingFkdGroupBtn && deletingFkdGroupBtn.disabled);
        assert.ok(cancelDeleteFkdGroupBtn && cancelDeleteFkdGroupBtn.disabled);

        await resolvePendingSuccess();
        assert.equal(dom.window.document.body.textContent?.includes("Yakin ingin menghapus kelompok ini?"), false);
        await assertSuccessModalGpuAndClose(
          dom.window.document,
          "Data berhasil dihapus",
          "Kelompok berhasil dihapus dari struktur organisasi.",
        );

        // Gagal Hapus Kelompok FKD terakhir ("Pokja I") -> modal tertutup, rollback, error banner, tanpa pop-up sukses
        const deleteLastFkdBtn = container.querySelector('button[title="Hapus Kelompok"]') as HTMLButtonElement | null;
        assert.ok(deleteLastFkdBtn);
        await act(async () => {
          deleteLastFkdBtn.click();
        });
        await flushAsync();

        const confirmDeleteLastFkdBtn = findBodyButton(dom.window.document, "Ya");
        assert.ok(confirmDeleteLastFkdBtn);
        await act(async () => {
          confirmDeleteLastFkdBtn.click();
        });
        await resolvePendingFailure("Simulasi gagal hapus kelompok FKD");

        assert.equal(dom.window.document.body.textContent?.includes("Yakin ingin menghapus kelompok ini?"), false);
        assert.equal(dom.window.document.body.querySelector("#member-action-success-title"), null);
        assert.ok(container.textContent?.includes("Pokja I"), "Kelompok FKD gagal hapus wajib di-rollback");
        assert.ok(container.textContent?.includes("Simulasi gagal hapus kelompok FKD"));

        await act(async () => {
          root.unmount();
        });
      });
    } finally {
      pendingSave = null;
      mockGetGroupedAction = null;
      mockSaveBatchAction = null;
      mockGetBidanProfileAction = null;
    }
  });
});
