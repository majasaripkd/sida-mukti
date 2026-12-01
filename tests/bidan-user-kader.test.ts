/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only (and capture action mock hooks when needed) before loading modules in test runner
import Module from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import type { KaderWithDerived } from "../src/server/kader";

type ModuleLoadFn = (request: string, parent: unknown, isMain: boolean) => unknown;
const nodeModule = Module as unknown as {
  _load: ModuleLoadFn;
  createRequire: typeof Module.createRequire;
};

const origLoad = nodeModule._load;

let mockReorderKaderAction:
  | ((orderedIds: unknown) => Promise<{ success: boolean; data?: KaderWithDerived[]; error?: string }>)
  | null = null;
let mockCreateKaderAction:
  | ((rawInput: unknown) => Promise<{ success: boolean; data?: KaderWithDerived; error?: string }>)
  | null = null;

nodeModule._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  if (request === "@/server/actions" || request.endsWith("/server/actions") || request.endsWith("\\server\\actions")) {
    const actualActions = origLoad.call(this, request, parent, isMain) as Record<string, unknown>;
    return {
      ...actualActions,
      reorderKaderAction: async (orderedIds: unknown) =>
        mockReorderKaderAction
          ? mockReorderKaderAction(orderedIds)
          : (actualActions.reorderKaderAction as (ids: unknown) => Promise<unknown>)(orderedIds),
      createKaderAction: async (rawInput: unknown) =>
        mockCreateKaderAction
          ? mockCreateKaderAction(rawInput)
          : (actualActions.createKaderAction as (input: unknown) => Promise<unknown>)(rawInput),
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

async function withJsdom(
  fn: (ctx: { dom: { window: JsdomWindow }; container: HTMLElement }) => Promise<void>,
) {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: "http://localhost:3000/bidan/user",
  });

  const prev = {
    IS_REACT_ACT_ENVIRONMENT: (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT,
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    HTMLInputElement: globalThis.HTMLInputElement,
    Node: globalThis.Node,
    Event: globalThis.Event,
    IntersectionObserver: (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver,
    navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"),
  };

  class MockIntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    HTMLInputElement: dom.window.HTMLInputElement,
    Node: dom.window.Node,
    Event: dom.window.Event,
    IntersectionObserver: MockIntersectionObserver,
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
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      prev.IS_REACT_ACT_ENVIRONMENT;
    Object.assign(globalThis, {
      window: prev.window,
      document: prev.document,
      HTMLElement: prev.HTMLElement,
      HTMLInputElement: prev.HTMLInputElement,
      Node: prev.Node,
      Event: prev.Event,
      IntersectionObserver: prev.IntersectionObserver,
    });
    if (prev.navigator) {
      Object.defineProperty(globalThis, "navigator", prev.navigator);
    }
    dom.window.close();
  }
}

test("Modul Bidan – Menu User: Suite Pengujian Navigasi Terpadu, Tab Data Kader & Organogram Landing Page", async (t) => {
  const { USER_TABS } = await import("../src/components/bidan/user/bidan-user-container");
  const {
    createKaderSchema,
    updateKaderSchema,
    reorderKaderSchema,
    nikKaderSchema,
    jabatanKaderSchema,
    kategoriKaderSchema,
    tanggalLahirKaderSchema,
    tanggalLahirKaderOptionalSchema,
    fotoProfilSchema,
    validateFotoKaderFile,
    MAX_FOTO_KADER_SIZE,
    ERROR_FOTO_KADER_SIZE,
    ERROR_FOTO_KADER_FORMAT,
    STATUS_KEAKTIFAN_KADER_VALUES,
    KATEGORI_KADER_VALUES,
  } = await import("../src/lib/validations/kader");

  // ─── SUITE 1: NAVIGASI TERPADU 6 TAB ──────────────────────────────────────────
  await t.test("1. Struktur Navigasi Halaman Terpadu Terdiri Atas Tepat 6 Tab Canonical", () => {
    assert.equal(USER_TABS.length, 6, "Menu User wajib memiliki tepat 6 tab canonical");

    const expectedTabs: { id: string; label: string }[] = [
      { id: "data-kader", label: "Data Kader" },
      { id: "struktur-organisasi", label: "Struktur Organisasi" },
      { id: "rolling-tugas", label: "Rolling Tugas" },
      { id: "account", label: "Account" },
      { id: "profile", label: "Profile" },
      { id: "log-aktivitas", label: "Log Aktivitas" },
    ];

    for (let i = 0; i < expectedTabs.length; i++) {
      const expected = expectedTabs[i]!;
      const actual = USER_TABS[i]!;
      assert.ok(actual, `Tab index ${i} harus terdefinisi`);
      assert.equal(actual.id, expected.id, `Tab index ${i} id wajib '${expected.id}'`);
      assert.equal(actual.label, expected.label, `Tab index ${i} label wajib '${expected.label}'`);
    }
  });

  await t.test("2. Default Tab Aktif Wajib Merender Tab Pertama 'data-kader' (Global 03 §5.6)", () => {
    const firstTab = USER_TABS[0];
    assert.ok(firstTab, "Tab pertama harus ada");
    assert.equal(firstTab.id, "data-kader", "Tab default aktif pertama wajib 'data-kader'");
    assert.equal(firstTab.label, "Data Kader", "Label tab pertama wajib 'Data Kader'");
  });

  await t.test("3. Keunikan ID Tab untuk Navigasi Deterministik (Spesifik §1.1)", () => {
    const ids = USER_TABS.map((tab) => tab.id);
    const uniqueIds = new Set(ids);
    assert.equal(uniqueIds.size, ids.length, "Setiap ID tab wajib bersifat unik");
  });

  // ─── SUITE 2: VALIDASI SKEMA DATA KADER ─────────────────────────────────────
  await t.test("4. Validasi NIK Kader Wajib 16 Digit Angka KTP (Global 02 §6.2)", () => {
    assert.equal(nikKaderSchema.safeParse("3303012345670001").success, true);
    assert.equal(nikKaderSchema.safeParse("33030123456700").success, false);
    assert.equal(nikKaderSchema.safeParse("33030123456700019").success, false);
    assert.equal(nikKaderSchema.safeParse("330301234567000A").success, false);
  });

  await t.test("5. Validasi Tanggal Lahir Kader Opsional & Tidak Boleh Melebihi Hari Ini (Asia/Jakarta)", () => {
    assert.equal(tanggalLahirKaderSchema.safeParse("1990-05-15").success, true);

    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 30);
    const futureStr = futureDate.toISOString().split("T")[0];
    assert.equal(tanggalLahirKaderSchema.safeParse(futureStr).success, false);
    assert.equal(tanggalLahirKaderOptionalSchema.safeParse(futureStr).success, false);

    assert.equal(tanggalLahirKaderOptionalSchema.safeParse("1990-02-31").success, false);

    const emptyParsed = tanggalLahirKaderOptionalSchema.safeParse("");
    assert.equal(emptyParsed.success, true);
    assert.equal(emptyParsed.data, null);

    const nullParsed = tanggalLahirKaderOptionalSchema.safeParse(null);
    assert.equal(nullParsed.success, true);
    assert.equal(nullParsed.data, null);
  });

  await t.test("6. Validasi Format RT/RW Tetap Wajib (Global 02 §6.6)", () => {
    const payloadValid = {
      nik: "3303012345670001",
      nama_kader: "Siti Rahayu",
      tanggal_lahir: "1992-04-10",
      rt_rw: "02/05",
      jabatan: "Ketua",
      kategori_kader: "Kader K2" as const,
    };
    assert.equal(createKaderSchema.safeParse(payloadValid).success, true, "RT/RW '02/05' harus valid");

    assert.equal(createKaderSchema.safeParse({ ...payloadValid, rt_rw: "" }).success, false);
    const withoutRtRw = { ...payloadValid } as Partial<typeof payloadValid>;
    delete withoutRtRw.rt_rw;
    assert.equal(createKaderSchema.safeParse(withoutRtRw).success, false);

    assert.equal(createKaderSchema.safeParse({ ...payloadValid, rt_rw: "02/06" }).success, false);
    assert.equal(createKaderSchema.safeParse({ ...payloadValid, rt_rw: "0205" }).success, false);
  });

  await t.test("7. Validasi Foto Profil Kader Format .jpg/.png dan Batas Ukuran 1 MB (Global 02 §6.9)", () => {
    assert.equal(fotoProfilSchema.safeParse("/uploads/kader/foto.jpg").success, true);
    assert.equal(fotoProfilSchema.safeParse("/uploads/kader/foto.png").success, true);
    assert.equal(fotoProfilSchema.safeParse("/uploads/kader/foto.jpeg").success, true);
    assert.equal(fotoProfilSchema.safeParse(null).success, true);

    assert.equal(fotoProfilSchema.safeParse("/uploads/kader/foto.gif").success, false);
    assert.equal(fotoProfilSchema.safeParse("/uploads/kader/foto.pdf").success, false);

    const validFileCheck = validateFotoKaderFile({
      name: "profil.jpg",
      size: 500 * 1024,
      type: "image/jpeg",
    });
    assert.equal(validFileCheck.valid, true);

    const oversizedCheck = validateFotoKaderFile({
      name: "profil.jpg",
      size: MAX_FOTO_KADER_SIZE + 100,
      type: "image/jpeg",
    });
    assert.equal(oversizedCheck.valid, false);
    assert.equal(oversizedCheck.error, ERROR_FOTO_KADER_SIZE);

    const invalidTypeCheck = validateFotoKaderFile({
      name: "document.pdf",
      size: 200 * 1024,
      type: "application/pdf",
    });
    assert.equal(invalidTypeCheck.valid, false);
    assert.equal(invalidTypeCheck.error, ERROR_FOTO_KADER_FORMAT);
  });

  await t.test("8. Validasi Jabatan Wajib (maks 50), Kategori Kader K2/K3 Wajib, Status & NIK Opsional", () => {
    assert.deepEqual(STATUS_KEAKTIFAN_KADER_VALUES, ["Aktif", "Nonaktif"]);
    assert.deepEqual(KATEGORI_KADER_VALUES, ["Kader K2", "Kader K3"]);

    assert.equal(jabatanKaderSchema.safeParse("").success, false);
    assert.equal(jabatanKaderSchema.safeParse("   ").success, false);
    assert.equal(jabatanKaderSchema.safeParse("A".repeat(51)).success, false);
    assert.equal(jabatanKaderSchema.safeParse("Koordinator Meja Pendaftaran Posyandu").success, true);

    assert.equal(kategoriKaderSchema.safeParse("Kader K2").success, true);
    assert.equal(kategoriKaderSchema.safeParse("Kader K3").success, true);
    assert.equal(kategoriKaderSchema.safeParse("Kader K1").success, false);
    assert.equal(kategoriKaderSchema.safeParse("").success, false);

    assert.equal(
      createKaderSchema.safeParse({
        nama_kader: "Dewi Lestari",
        rt_rw: "01/03",
        kategori_kader: "Kader K2",
      }).success,
      false,
      "createKaderSchema harus menolak jika jabatan kosong/tidak diisi",
    );

    assert.equal(
      createKaderSchema.safeParse({
        nama_kader: "Dewi Lestari",
        rt_rw: "01/03",
        jabatan: "Sekretaris",
      }).success,
      false,
      "createKaderSchema harus menolak jika kategori_kader tidak dipilih",
    );

    const resTanpaNikDanTgl = createKaderSchema.parse({
      nama_kader: "Dewi Lestari",
      rt_rw: "01/03",
      jabatan: "Sekretaris",
      kategori_kader: "Kader K3",
    });
    assert.equal(resTanpaNikDanTgl.status_keaktifan_kader, "Aktif");
    assert.equal(resTanpaNikDanTgl.nik, null);
    assert.equal(resTanpaNikDanTgl.tanggal_lahir, null);
    assert.equal(resTanpaNikDanTgl.kategori_kader, "Kader K3");

    const resNikKosong = createKaderSchema.parse({
      nik: "",
      nama_kader: "Dewi Lestari",
      tanggal_lahir: "",
      rt_rw: "01/03",
      jabatan: "Sekretaris",
      kategori_kader: "Kader K2",
    });
    assert.equal(resNikKosong.nik, null);
    assert.equal(resNikKosong.tanggal_lahir, null);
  });

  await t.test("9. Validasi Update Data Kader & Skema Reorder Kader", () => {
    const updatePayload = {
      nama_kader: "Dewi Lestari S.Pd",
      jabatan: "Bendahara",
      kategori_kader: "Kader K3" as const,
      tanggal_lahir: null,
      status_keaktifan_kader: "Nonaktif" as const,
    };
    const parsed = updateKaderSchema.safeParse(updatePayload);
    assert.equal(parsed.success, true);
    assert.equal(parsed.data?.nama_kader, "Dewi Lestari S.Pd");
    assert.equal(parsed.data?.jabatan, "Bendahara");
    assert.equal(parsed.data?.kategori_kader, "Kader K3");
    assert.equal(parsed.data?.tanggal_lahir, null);
    assert.equal(parsed.data?.status_keaktifan_kader, "Nonaktif");

    assert.equal(updateKaderSchema.safeParse({ jabatan: "  " }).success, false);

    assert.equal(reorderKaderSchema.safeParse({ orderedIds: [3, 1, 2] }).success, true);
    assert.equal(reorderKaderSchema.safeParse({ orderedIds: [] }).success, false);
    assert.equal(reorderKaderSchema.safeParse({ orderedIds: [1, 1, 2] }).success, false);
  });

  // ─── SUITE 3: BUSINESS LOGIC, URUTAN TAMPIL, NULLABLE TANGGAL LAHIR & CLEANUP ─
  await t.test("10. createKader (nullable tanggal_lahir, urutan_tampil akhir), reorderKader, listKader, organogram & softDeleteKader", async () => {
    const {
      createKader,
      getKaderById,
      listKader,
      reorderKader,
      getActiveKaderOrganogram,
      softDeleteKader,
      checkNikKaderUniqueness,
    } = await import("../src/server/kader");
    const prisma = (await import("../src/lib/prisma")).default;

    const testNik1 = "9988776655443321";
    const testNik2 = "9988776655443322";
    const createdIds: number[] = [];

    await prisma.kader.deleteMany({
      where: { nik: { in: [testNik1, testNik2] } },
    });

    try {
      const check1 = await checkNikKaderUniqueness(testNik1);
      assert.equal(check1.isUnique, true, "NIK baru harus dinyatakan unik");

      const created1 = await createKader({
        nik: testNik1,
        nama_kader: "Kader Uji Tanpa Tgl Lahir",
        tanggal_lahir: null,
        rt_rw: "03/02",
        jabatan: "Koordinator Posyandu Wilayah RT 03",
        kategori_kader: "Kader K3",
        no_hp: "081299998881",
        status_keaktifan_kader: "Aktif",
      });
      createdIds.push(created1.id);

      assert.ok(created1.id);
      assert.equal(created1.tanggal_lahir, null, "tanggal_lahir harus tersimpan sebagai null");
      assert.equal(created1.usia, null, "usia harus bernilai null jika tanggal_lahir kosong");
      assert.equal(created1.kategori_kader, "Kader K3");
      assert.equal(created1.jabatan, "Koordinator Posyandu Wilayah RT 03");

      const created2 = await createKader({
        nik: testNik2,
        nama_kader: "Kader Uji Dengan Tgl Lahir",
        tanggal_lahir: "1994-03-12",
        rt_rw: "01/05",
        jabatan: "Ketua Kader Posyandu",
        kategori_kader: "Kader K2",
        no_hp: "081299998882",
        status_keaktifan_kader: "Aktif",
      });
      createdIds.push(created2.id);

      assert.ok(typeof created2.usia === "number", "Usia harus berupa angka bila tanggal_lahir diisi");
      assert.equal(
        created2.urutan_tampil,
        created1.urutan_tampil + 1,
        "Kader baru wajib ditempatkan pada urutan terakhir (max + 1)",
      );

      const checkDuplicate = await checkNikKaderUniqueness(testNik1);
      assert.equal(checkDuplicate.isUnique, false);
      const checkSelf = await checkNikKaderUniqueness(testNik1, created1.id);
      assert.equal(checkSelf.isUnique, true);

      const currentList = await listKader();
      const idx1 = currentList.findIndex((k) => k.id === created1.id);
      const idx2 = currentList.findIndex((k) => k.id === created2.id);
      assert.ok(idx1 !== -1 && idx2 !== -1 && idx1 < idx2, "created1 awalnya harus tampil sebelum created2");

      const swappedOrderIds = currentList.map((k) => {
        if (k.id === created1.id) return created2.id;
        if (k.id === created2.id) return created1.id;
        return k.id;
      });
      const reordered = await reorderKader({ orderedIds: swappedOrderIds });
      const newIdx1 = reordered.findIndex((k) => k.id === created1.id);
      const newIdx2 = reordered.findIndex((k) => k.id === created2.id);
      assert.ok(newIdx2 < newIdx1, "Setelah reorderKader, created2 wajib tampil sebelum created1");

      const organogram = await getActiveKaderOrganogram();
      const orgIdx1 = organogram.findIndex((k) => k.id === created1.id);
      const orgIdx2 = organogram.findIndex((k) => k.id === created2.id);
      assert.ok(orgIdx2 !== -1 && orgIdx1 !== -1 && orgIdx2 < orgIdx1);
      assert.equal(organogram[orgIdx1]!.kategori_kader, "Kader K3");
      assert.equal(organogram[orgIdx2]!.kategori_kader, "Kader K2");

      await assert.rejects(
        () => reorderKader({ orderedIds: [99999999] }),
        /tidak ditemukan/i,
      );

      const softDeleted = await softDeleteKader(created1.id);
      assert.equal(softDeleted.status_keaktifan_kader, "Nonaktif");
      const inDb = await getKaderById(created1.id);
      assert.equal(inDb.status_keaktifan_kader, "Nonaktif");

      const organogramAfterSoftDelete = await getActiveKaderOrganogram();
      assert.equal(
        organogramAfterSoftDelete.some((k) => k.id === created1.id),
        false,
        "Kader Nonaktif tidak boleh muncul di organogram landing page",
      );
    } finally {
      if (createdIds.length > 0) {
        await prisma.kader.deleteMany({
          where: { id: { in: createdIds } },
        });
      }
    }
  });

  // ─── SUITE 4: FILTER PENCARIAN KADER ────────────────────────────────────────
  await t.test("11. Filter Pencarian Kader Wajib Hanya Mencocokkan Huruf Awal Nama Kader secara Case-Insensitive (startsWith)", () => {
    const mockKaderList = [
      { id: 91, nama_kader: "Alya", jabatan: "Bendahara", nik: "3303040404050505", status_keaktifan_kader: "Aktif" },
      { id: 92, nama_kader: "Naya", jabatan: "Anggota", nik: "3333333333333333", status_keaktifan_kader: "Aktif" },
      { id: 93, nama_kader: "Novi", jabatan: "Anggota", nik: "3030303030303333", status_keaktifan_kader: "Aktif" },
    ];

    const filterKader = (list: typeof mockKaderList, query: string, status: string = "Semua") => {
      const debouncedQuery = query.trim().toLowerCase();
      return list.filter((k) => {
        const matchStatus = status === "Semua" ? true : k.status_keaktifan_kader === status;
        if (!matchStatus) return false;
        if (!debouncedQuery) return true;
        return k.nama_kader.toLowerCase().startsWith(debouncedQuery);
      });
    };

    const resultN = filterKader(mockKaderList, "n");
    assert.deepEqual(resultN.map((k) => k.nama_kader), ["Naya", "Novi"]);

    const resultUpperN = filterKader(mockKaderList, "N");
    assert.deepEqual(resultUpperN.map((k) => k.nama_kader), ["Naya", "Novi"]);

    const resultAl = filterKader(mockKaderList, "al");
    assert.deepEqual(resultAl.map((k) => k.nama_kader), ["Alya"]);
  });

  // ─── SUITE 5: UI TAB DATA KADER (PANAH ATAS/BAWAH, AUTO-SAVE & ROLLBACK) ───
  await t.test("12. UI DataKaderTab: Optimistik Reorder Panah Atas/Bawah, Auto-Save, Rollback Error & Nonaktif Saat Filter/Cari", async () => {
    const baseKaders: KaderWithDerived[] = [
      {
        id: 101,
        nik: null,
        nama_kader: "Kader Pertama",
        tanggal_lahir: null,
        rt_rw: "01/01",
        no_hp: null,
        jabatan: "Ketua",
        kategori_kader: "Kader K2",
        urutan_tampil: 1,
        foto_profil: null,
        status_keaktifan_kader: "Aktif",
        created_at: new Date(),
        updated_at: null,
        usia: null,
      },
      {
        id: 102,
        nik: null,
        nama_kader: "Kader Kedua",
        tanggal_lahir: new Date("1990-01-01"),
        rt_rw: "02/01",
        no_hp: null,
        jabatan: "Sekretaris",
        kategori_kader: "Kader K3",
        urutan_tampil: 2,
        foto_profil: null,
        status_keaktifan_kader: "Nonaktif",
        created_at: new Date(),
        updated_at: null,
        usia: 36,
      },
    ];

    let savedOrderedIds: number[] | null = null;
    let shouldFailReorder = false;

    mockReorderKaderAction = async (orderedIds: unknown) => {
      const ids = orderedIds as number[];
      if (shouldFailReorder) {
        return { success: false, error: "Simulasi gagal simpan urutan kader" };
      }
      savedOrderedIds = ids;
      const reordered = ids.map((id, idx) => ({
        ...baseKaders.find((k) => k.id === id)!,
        urutan_tampil: idx + 1,
      }));
      return { success: true, data: reordered };
    };

    try {
      await withJsdom(async ({ dom, container }) => {
        const { DataKaderTab } = await import("../src/components/bidan/user/data-kader-tab");
        const { createRoot } = await import("react-dom/client");
        const root = createRoot(container);
        try {
          await act(async () => {
            root.render(React.createElement(DataKaderTab, { initialKaderList: baseKaders }));
          });
          await flushAsync();

          const upButtons = Array.from(
            container.querySelectorAll('button[aria-label="Sudah di urutan paling atas"], button[aria-label="Urutan ke atas"]'),
          ) as HTMLButtonElement[];
          const downButtons = Array.from(
            container.querySelectorAll('button[aria-label="Sudah di urutan paling bawah"], button[aria-label="Urutan ke bawah"]'),
          ) as HTMLButtonElement[];
          assert.equal(upButtons.length, 2);
          assert.equal(downButtons.length, 2);
          assert.equal(upButtons[0]!.disabled, true, "Panah atas item pertama wajib disabled");
          assert.equal(upButtons[1]!.disabled, false, "Panah atas item kedua wajib aktif");
          assert.equal(downButtons[0]!.disabled, false, "Panah bawah item pertama wajib aktif");
          assert.equal(downButtons[1]!.disabled, true, "Panah bawah item terakhir wajib disabled");

          await act(async () => {
            upButtons[1]!.click();
          });
          await flushAsync();

          assert.deepEqual(savedOrderedIds, [102, 101], "Auto-save wajib mengirim urutan baru [102, 101]");
          const renderedNamesAfterMove = Array.from(container.querySelectorAll("p[title]")).map((el) =>
            el.textContent?.trim(),
          );
          assert.deepEqual(renderedNamesAfterMove, ["Kader Kedua", "Kader Pertama"]);

          shouldFailReorder = true;
          const currentUpButtons = Array.from(
            container.querySelectorAll('button[aria-label="Sudah di urutan paling atas"], button[aria-label="Urutan ke atas"]'),
          ) as HTMLButtonElement[];
          await act(async () => {
            currentUpButtons[1]!.click();
          });
          await flushAsync();

          const renderedNamesAfterFail = Array.from(container.querySelectorAll("p[title]")).map((el) =>
            el.textContent?.trim(),
          );
          assert.deepEqual(
            renderedNamesAfterFail,
            ["Kader Kedua", "Kader Pertama"],
            "Urutan wajib rollback ke kondisi terakhir tersimpan saat server gagal",
          );
          assert.ok(
            container.textContent?.includes("Simulasi gagal simpan urutan kader"),
            "Banner error wajib tampil saat simpan urutan gagal",
          );

          const aktifChip = Array.from(container.querySelectorAll("button")).find(
            (b) => b.textContent?.trim() === "Aktif",
          ) as HTMLButtonElement;
          await act(async () => {
            aktifChip.click();
          });
          await flushAsync();

          const disabledInFilter = container.querySelectorAll(
            'button[aria-label*="Kosongkan pencarian dan pilih filter"]',
          ) as NodeListOf<HTMLButtonElement>;
          assert.ok(disabledInFilter.length >= 2, "Panah wajib dinonaktifkan dengan tooltip penjelas saat filter bukan Semua");
          for (const btn of Array.from(disabledInFilter)) {
            assert.equal(btn.disabled, true);
          }

          const semuaChip = Array.from(container.querySelectorAll("button")).find(
            (b) => b.textContent?.trim() === "Semua",
          ) as HTMLButtonElement;
          await act(async () => {
            semuaChip.click();
          });
          await flushAsync();

          const searchInput = container.querySelector('input[placeholder="Cari berdasarkan Nama"]') as HTMLInputElement;
          await act(async () => {
            setReactInputValue(dom.window, searchInput, "Kader");
          });
          await flushAsync();

          const disabledInSearch = container.querySelectorAll(
            'button[aria-label*="Kosongkan pencarian dan pilih filter"]',
          ) as NodeListOf<HTMLButtonElement>;
          assert.equal(disabledInSearch.length, 4, "Semua panah wajib disabled saat kotak pencarian terisi");
        } finally {
          await act(async () => {
            root.unmount();
          });
        }
      });
    } finally {
      mockReorderKaderAction = null;
    }
  });

  // ─── SUITE 6: LANDING PAGE TAB KADER POSYANDU (KADER K2 & KADER K3) ──────────
  await t.test("13. OrganogramChart Tab Kader Posyandu: Kelompok Kader K2 & Kader K3, Tanpa Subteks & Kartu Hanya Foto+Nama", async () => {
    await withJsdom(async ({ container }) => {
      const { OrganogramChart } = await import("../src/components/landing/organogram-chart");
      const { createRoot } = await import("react-dom/client");
      const root = createRoot(container);

      await act(async () => {
        root.render(
          React.createElement(OrganogramChart, {
            kaderList: [
              { id: 1, nama_kader: "Siti Aminah", jabatan: "Ketua K2", kategori_kader: "Kader K2", foto_profil: null },
              { id: 2, nama_kader: "Budi Hartati", jabatan: "Koordinator K3", kategori_kader: "Kader K3", foto_profil: null },
            ],
            pkdGroups: [],
            fkdGroups: [],
          }),
        );
      });
      await flushAsync();

      const kaderTabBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
        btn.textContent?.includes("Kader Posyandu"),
      ) as HTMLButtonElement;
      assert.ok(kaderTabBtn, "Tombol tab Kader Posyandu harus ditemukan");

      await act(async () => {
        kaderTabBtn.click();
      });
      await flushAsync();

      const text = container.textContent || "";
      assert.equal(
        text.includes("Posyandu Sida Mukti Desa Majasari"),
        false,
        "Teks 'Menampilkan ... kader aktif Posyandu Sida Mukti Desa Majasari' wajib dihapus",
      );
      assert.ok(text.includes("Kader K2"), "Label kelompok Kader K2 harus tampil");
      assert.ok(text.includes("Kader K3"), "Label kelompok Kader K3 harus tampil");
      assert.ok(text.includes("Siti Aminah"), "Nama kader K2 harus tampil");
      assert.ok(text.includes("Budi Hartati"), "Nama kader K3 harus tampil");
      assert.equal(text.includes("Ketua K2"), false, "Jabatan tidak boleh ditampilkan pada kartu Kader Posyandu");
      assert.equal(text.includes("Koordinator K3"), false, "Jabatan tidak boleh ditampilkan pada kartu Kader Posyandu");

      await act(async () => {
        root.render(
          React.createElement(OrganogramChart, {
            kaderList: [
              { id: 1, nama_kader: "Siti Aminah", jabatan: "Ketua K2", kategori_kader: "Kader K2", foto_profil: null },
            ],
            pkdGroups: [],
            fkdGroups: [],
          }),
        );
      });
      await flushAsync();
      assert.ok(
        container.textContent?.includes("Belum ada kader aktif yang terdaftar pada kelompok ini."),
        "Kelompok kosong wajib menampilkan kotak empty state seragam PKD/FKD",
      );

      await act(async () => {
        root.unmount();
      });
    });
  });

  // ─── SUITE 7: MODAL TAMBAH, EDIT & LIHAT DETAIL KADER ─────────────────────────
  await t.test("14. Modal Tambah, Edit, dan Lihat Detail Kader Sesuai Spesifikasi Baru", async () => {
    let submittedFormData: FormData | null = null;
    mockCreateKaderAction = async (rawInput: unknown) => {
      submittedFormData = rawInput as FormData;
      return {
        success: true,
        data: {
          id: 301,
          nik: null,
          nama_kader: String(submittedFormData.get("nama_kader") || ""),
          tanggal_lahir: null,
          rt_rw: String(submittedFormData.get("rt_rw") || ""),
          no_hp: null,
          jabatan: String(submittedFormData.get("jabatan") || ""),
          kategori_kader: (submittedFormData.get("kategori_kader") as "Kader K2" | "Kader K3") || "Kader K2",
          urutan_tampil: 1,
          foto_profil: null,
          status_keaktifan_kader: "Aktif",
          created_at: new Date(),
          updated_at: null,
          usia: null,
        },
      };
    };

    try {
      await withJsdom(async ({ dom, container }) => {
        const { TambahKaderModal } = await import("../src/components/bidan/user/tambah-kader-modal");
        const { EditKaderModal } = await import("../src/components/bidan/user/edit-kader-modal");
        const { LihatKaderModal } = await import("../src/components/bidan/user/lihat-kader-modal");
        const { createRoot } = await import("react-dom/client");
        const root = createRoot(container);
        try {
          await act(async () => {
            root.render(
              React.createElement(TambahKaderModal, {
                isOpen: true,
                onClose: () => {},
                onSuccess: () => {},
              }),
            );
          });
          await flushAsync();

          const bodyTextTambah = dom.window.document.body.textContent || "";
          assert.ok(bodyTextTambah.includes("Jabatan *"), "Label Jabatan wajib bertanda *");
          assert.ok(bodyTextTambah.includes("Kategori Kader *"), "Label Kategori Kader wajib bertanda *");
          assert.ok(bodyTextTambah.includes("Kader K2") && bodyTextTambah.includes("Kader K3"));
          assert.ok(bodyTextTambah.includes("Tanggal Lahir (Opsional)"), "Tanggal Lahir harus opsional tanpa *");
          assert.ok(bodyTextTambah.includes("RT / RW *"), "RT / RW harus tetap bertanda *");

          const namaInput = dom.window.document.body.querySelector('input[placeholder="Nama lengkap kader"]') as HTMLInputElement;
          const jabatanInput = dom.window.document.body.querySelector('input[placeholder*="Ketua"]') as HTMLInputElement;
          const rtRwInput = dom.window.document.body.querySelector('input[placeholder="Contoh: 01/05"]') as HTMLInputElement;
          const k3Btn = Array.from(dom.window.document.body.querySelectorAll("button")).find(
            (b) => b.textContent?.trim() === "Kader K3",
          ) as HTMLButtonElement;

          await act(async () => {
            setReactInputValue(dom.window, namaInput, "Siti Opsional Tgl");
            setReactInputValue(dom.window, jabatanInput, "Kader Posyandu Lansia");
            setReactInputValue(dom.window, rtRwInput, "01/04");
            k3Btn.click();
          });
          await flushAsync();

          const submitBtn = dom.window.document.body.querySelector('button[type="submit"][form="tambah-kader-form"]') as HTMLButtonElement;
          assert.equal(submitBtn.disabled, false, "Tombol Simpan wajib aktif walau Tanggal Lahir dikosongkan");

          await act(async () => {
            submitBtn.click();
          });
          await flushAsync();

          assert.ok(submittedFormData, "Form submit harus memanggil createKaderAction");
          assert.equal(submittedFormData!.get("jabatan"), "Kader Posyandu Lansia");
          assert.equal(submittedFormData!.get("kategori_kader"), "Kader K3");
          assert.equal(submittedFormData!.get("rt_rw"), "01/04");
          assert.equal(submittedFormData!.get("tanggal_lahir"), null);

          const sampleKaderNullTgl: KaderWithDerived = {
            id: 201,
            nik: null,
            nama_kader: "Kader Tanpa Tgl",
            tanggal_lahir: null,
            rt_rw: "02/05",
            no_hp: null,
            jabatan: "Bendahara",
            kategori_kader: "Kader K3",
            urutan_tampil: 1,
            foto_profil: null,
            status_keaktifan_kader: "Aktif",
            created_at: new Date(),
            updated_at: null,
            usia: null,
          };

          await act(async () => {
            root.render(
              React.createElement(EditKaderModal, {
                isOpen: true,
                onClose: () => {},
                kader: sampleKaderNullTgl,
                onSuccess: () => {},
              }),
            );
          });
          await flushAsync();

          const bodyTextEdit = dom.window.document.body.textContent || "";
          assert.ok(bodyTextEdit.includes("Usia Saat Ini (Dihitung)-"), "Usia null pada Edit modal wajib menampilkan '-'");
          assert.ok(bodyTextEdit.includes("Jabatan *"));
          assert.ok(bodyTextEdit.includes("Kategori Kader *"));
          assert.ok(bodyTextEdit.includes("Tanggal Lahir (Opsional)"));

          await act(async () => {
            root.render(
              React.createElement(LihatKaderModal, {
                isOpen: true,
                onClose: () => {},
                kader: sampleKaderNullTgl,
              }),
            );
          });
          await flushAsync();

          const bodyTextLihat = dom.window.document.body.textContent || "";
          assert.ok(bodyTextLihat.includes("JabatanBendahara"), "LihatKaderModal wajib menampilkan Jabatan");
          assert.ok(bodyTextLihat.includes("Kategori KaderKader K3"), "LihatKaderModal wajib menampilkan Kategori Kader");
          assert.ok(bodyTextLihat.includes("Tanggal Lahir-"), "Tanggal Lahir null wajib menampilkan '-'");
          assert.ok(bodyTextLihat.includes("Usia-"), "Usia null wajib menampilkan '-'");
        } finally {
          await act(async () => {
            root.unmount();
          });
        }
      });
    } finally {
      mockCreateKaderAction = null;
    }
  });
});
