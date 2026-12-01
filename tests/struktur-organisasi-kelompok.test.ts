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
});
