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
    extractRwInfo,
    groupKaderByRw,
    partitionAndGroupKaderByKategoriAndRw,
    flattenKategoriRwGroups,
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

    assert.equal(createKaderSchema.safeParse({ ...payloadValid, rt_rw: "02/06" }).success, true);
    assert.equal(createKaderSchema.safeParse({ ...payloadValid, rt_rw: "02/00" }).success, false);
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
    const testNik3 = "9988776655443323";
    const testNik4 = "9988776655443324";
    const createdIds: number[] = [];

    await prisma.kader.deleteMany({
      where: { nik: { in: [testNik1, testNik2, testNik3, testNik4] } },
    });

    const baselineKaderIds = (
      await prisma.kader.findMany({
        select: { id: true },
        orderBy: [{ urutan_tampil: "asc" }, { id: "asc" }],
      })
    ).map((r) => r.id);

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
      assert.equal(organogram[orgIdx1]!.rt_rw, "03/02");
      assert.equal(organogram[orgIdx2]!.kategori_kader, "Kader K2");
      assert.equal(organogram[orgIdx2]!.rt_rw, "01/05");

      // Uji pengelompokan RW murni dan sinkronisasi urutan RW pada getActiveKaderOrganogram
      assert.deepEqual(extractRwInfo("01/05"), { rwKey: "05", rwLabel: "RW 05" });
      assert.deepEqual(extractRwInfo("2/3"), { rwKey: "03", rwLabel: "RW 03" });
      const groupedSample = partitionAndGroupKaderByKategoriAndRw([
        { id: 1, kategori_kader: "Kader K2", rt_rw: "01/02" },
        { id: 2, kategori_kader: "Kader K3", rt_rw: "01/01" },
        { id: 3, kategori_kader: "Kader K2", rt_rw: "02/01" },
        { id: 4, kategori_kader: "Kader K2", rt_rw: "03/02" },
      ]);
      assert.deepEqual(
        groupedSample.k2Groups.map((g) => ({ rw: g.rwLabel, ids: g.items.map((i) => i.id) })),
        [
          { rw: "RW 02", ids: [1, 4] },
          { rw: "RW 01", ids: [3] },
        ],
      );
      assert.deepEqual(
        flattenKategoriRwGroups(groupedSample).map((i) => i.id),
        [1, 4, 3, 2],
      );

      // Verifikasi konsistensi RW di sida_mukti_test ketika terdapat kader nonaktif di awal RW
      const createdNonaktifRw1 = await createKader({
        nik: testNik3,
        nama_kader: "Kader Uji Nonaktif RW 01",
        tanggal_lahir: null,
        rt_rw: "01/01",
        jabatan: "Anggota",
        kategori_kader: "Kader K2",
        status_keaktifan_kader: "Nonaktif",
      });
      createdIds.push(createdNonaktifRw1.id);

      const createdAktifRw1 = await createKader({
        nik: testNik4,
        nama_kader: "Kader Uji Aktif RW 01",
        tanggal_lahir: null,
        rt_rw: "02/01",
        jabatan: "Anggota",
        kategori_kader: "Kader K2",
        status_keaktifan_kader: "Aktif",
      });
      createdIds.push(createdAktifRw1.id);

      const listWithExtra = await listKader();
      const nonaktifIdx = listWithExtra.findIndex((k) => k.id === createdNonaktifRw1.id);
      const aktifRw5Idx = listWithExtra.findIndex((k) => k.id === created2.id);
      assert.ok(nonaktifIdx !== -1 && aktifRw5Idx !== -1);
      // Letakkan nonaktif RW 01 sebelum aktif RW 05, sementara aktif RW 01 berada paling akhir
      const customOrder = [
        createdNonaktifRw1.id,
        created2.id,
        ...listWithExtra
          .map((k) => k.id)
          .filter((id) => id !== createdNonaktifRw1.id && id !== created2.id),
      ];
      await reorderKader({ orderedIds: customOrder });
      const organogramRwSync = await getActiveKaderOrganogram();
      const rw1ActivePos = organogramRwSync.findIndex((k) => k.id === createdAktifRw1.id);
      const rw5ActivePos = organogramRwSync.findIndex((k) => k.id === created2.id);
      assert.ok(
        rw1ActivePos !== -1 && rw5ActivePos !== -1 && rw1ActivePos < rw5ActivePos,
        "Urutan RW pada getActiveKaderOrganogram wajib mengikuti urutan blok RW dari Data Kader",
      );
      assert.deepEqual(
        groupKaderByRw(organogramRwSync.filter((k) => k.kategori_kader === "Kader K2")).map((g) => g.rwLabel),
        Array.from(
          new Set(
            organogramRwSync
              .filter((k) => k.kategori_kader === "Kader K2")
              .map((k) => extractRwInfo(k.rt_rw).rwLabel),
          ),
        ),
      );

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
      if (baselineKaderIds.length > 0) {
        await reorderKader({ orderedIds: baselineKaderIds });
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

  // ─── SUITE 5: UI TAB DATA KADER (FORM BUILDER RW, LIVE PREVIEW & AUTO-SAVE) ─
  await t.test("12. UI DataKaderTab: Form Builder Kelompok RW Gaya PKD, Reorder RW & Anggota, Live Preview, Rollback Error & Nonaktif Saat Filter/Cari", async () => {
    const baseKaders: KaderWithDerived[] = [
      {
        id: 101,
        nik: null,
        nama_kader: "Siti Aminah",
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
        nama_kader: "Rina Wulandari",
        tanggal_lahir: new Date("1991-02-01"),
        rt_rw: "02/01",
        no_hp: null,
        jabatan: "Anggota",
        kategori_kader: "Kader K2",
        urutan_tampil: 2,
        foto_profil: null,
        status_keaktifan_kader: "Nonaktif",
        created_at: new Date(),
        updated_at: null,
        usia: 35,
      },
      {
        id: 103,
        nik: null,
        nama_kader: "Dewi Sartika",
        tanggal_lahir: new Date("1990-01-01"),
        rt_rw: "01/02",
        no_hp: null,
        jabatan: "Sekretaris",
        kategori_kader: "Kader K2",
        urutan_tampil: 3,
        foto_profil: null,
        status_keaktifan_kader: "Aktif",
        created_at: new Date(),
        updated_at: null,
        usia: 36,
      },
      {
        id: 104,
        nik: null,
        nama_kader: "Budi Hartati",
        tanggal_lahir: new Date("1989-05-10"),
        rt_rw: "01/03",
        no_hp: null,
        jabatan: "Koordinator K3",
        kategori_kader: "Kader K3",
        urutan_tampil: 4,
        foto_profil: null,
        status_keaktifan_kader: "Aktif",
        created_at: new Date(),
        updated_at: null,
        usia: 37,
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

          // 1. Header Terintegrasi & Pemilih Kategori gaya PKD
          const textInitial = container.textContent || "";
          assert.ok(textInitial.includes("Data Kader"));
          assert.equal(textInitial.includes("Daftar Data Kader Posyandu"), false);
          assert.equal(container.querySelector("h2")?.textContent?.trim(), "Data Kader");
          assert.equal(
            container.querySelector("h2")?.nextElementSibling?.textContent?.trim(),
            "Kader K2",
            "Badge header awal harus menampilkan Kader K2",
          );
          assert.ok(textInitial.includes("Form Builder") && textInitial.includes("Live Preview"));
          assert.ok(textInitial.includes("Pilih Kategori:"));
          assert.ok(textInitial.includes("Total 2 kelompok RW, 3 kader"));
          assert.equal(
            container.querySelectorAll('button[title="Hapus Kelompok"]').length,
            0,
            "Tidak boleh ada tombol hapus kelompok RW",
          );

          // Tidak boleh ada tombol simpan manual untuk tata letak
          const manualSaveBtn = Array.from(container.querySelectorAll("button")).find((b) =>
            /simpan urutan|simpan tata letak/i.test(b.textContent || ""),
          );
          assert.equal(manualSaveBtn, undefined, "Tidak boleh ada tombol simpan manual");

          // 2. Pastikan kelompok RW tampil berurutan (1: RW 01, 2: RW 02)
          const rwBlocksInitial = Array.from(
            container.querySelectorAll("[data-rw-builder-group]"),
          ).map((el) => el.getAttribute("data-rw-builder-group"));
          assert.deepEqual(rwBlocksInitial, ["RW 01", "RW 02"]);

          // 3. Geser anggota di dalam RW 01 (tukar Rina Wulandari ke atas Siti Aminah)
          const rw1Block = container.querySelector('[data-rw-builder-group="RW 01"]')!;
          const memberUpBtnsRw1 = Array.from(
            rw1Block.querySelectorAll('button[aria-label="Sudah di urutan paling atas"], button[aria-label="Urutan ke atas"]'),
          ) as HTMLButtonElement[];
          assert.equal(memberUpBtnsRw1.length, 2);
          assert.equal(memberUpBtnsRw1[0]!.disabled, true);
          assert.equal(memberUpBtnsRw1[1]!.disabled, false);

          await act(async () => {
            memberUpBtnsRw1[1]!.click();
          });
          await flushAsync();

          assert.deepEqual(
            savedOrderedIds,
            [102, 101, 103, 104],
            "Auto-save wajib mempartisi Kader K2 [102, 101, 103] lalu Kader K3 [104]",
          );
          const rw1NamesAfterMove = Array.from(
            container.querySelectorAll('[data-rw-builder-group="RW 01"] h5'),
          ).map((el) => el.textContent?.trim());
          assert.deepEqual(rw1NamesAfterMove, ["Rina Wulandari", "Siti Aminah"]);

          // 4. Geser kelompok RW 02 ke atas RW 01
          const groupUpBtns = Array.from(
            container.querySelectorAll('button[aria-label="Kelompok RW sudah di urutan paling atas"], button[aria-label="Geser kelompok RW ke atas"]'),
          ) as HTMLButtonElement[];
          assert.equal(groupUpBtns.length, 2);
          assert.equal(groupUpBtns[0]!.disabled, true);
          assert.equal(groupUpBtns[1]!.disabled, false);

          await act(async () => {
            groupUpBtns[1]!.click();
          });
          await flushAsync();

          assert.deepEqual(
            savedOrderedIds,
            [103, 102, 101, 104],
            "Menggeser RW 02 ke atas RW 01 wajib menempatkan anggota RW 02 [103] sebelum RW 01 [102, 101]",
          );
          const rwBlocksAfterSwap = Array.from(
            container.querySelectorAll("[data-rw-builder-group]"),
          ).map((el) => el.getAttribute("data-rw-builder-group"));
          assert.deepEqual(rwBlocksAfterSwap, ["RW 02", "RW 01"]);

          // 5. Simulasi gagal simpan ke server: rollback & tampilkan banner error
          shouldFailReorder = true;
          const groupDownBtns = Array.from(
            container.querySelectorAll('button[aria-label="Kelompok RW sudah di urutan paling bawah"], button[aria-label="Geser kelompok RW ke bawah"]'),
          ) as HTMLButtonElement[];
          await act(async () => {
            groupDownBtns[0]!.click();
          });
          await flushAsync();

          const rwBlocksAfterFail = Array.from(
            container.querySelectorAll("[data-rw-builder-group]"),
          ).map((el) => el.getAttribute("data-rw-builder-group"));
          assert.deepEqual(
            rwBlocksAfterFail,
            ["RW 02", "RW 01"],
            "Urutan kelompok RW wajib rollback saat server gagal",
          );
          assert.ok(
            container.textContent?.includes("Simulasi gagal simpan urutan kader"),
            "Banner error wajib tampil saat simpan urutan gagal",
          );

          // 6. Filter status bukan Semua menonaktifkan tombol panah RW & anggota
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
          assert.ok(disabledInFilter.length >= 6, "Seluruh panah RW dan anggota wajib disabled saat filter Aktif");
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

          // 7. Pencarian menonaktifkan tombol panah dengan tooltip penjelas
          const searchInput = container.querySelector('input[placeholder="Cari berdasarkan Nama"]') as HTMLInputElement;
          await act(async () => {
            setReactInputValue(dom.window, searchInput, "Siti");
          });
          await flushAsync();

          const disabledInSearch = container.querySelectorAll(
            'button[aria-label*="Kosongkan pencarian dan pilih filter"]',
          ) as NodeListOf<HTMLButtonElement>;
          assert.ok(disabledInSearch.length >= 4, "Panah wajib disabled saat kotak pencarian terisi");

          await act(async () => {
            setReactInputValue(dom.window, searchInput, "");
          });
          await flushAsync();

          // 8. Pindah ke kategori Kader K3
          const k3SelectorBtn = Array.from(container.querySelectorAll("button")).find(
            (b) => b.textContent?.trim() === "Kader K3",
          ) as HTMLButtonElement;
          await act(async () => {
            k3SelectorBtn.click();
          });
          await flushAsync();

          assert.ok(container.textContent?.includes("Budi Hartati"));
          assert.ok(container.textContent?.includes("Total 1 kelompok RW, 1 kader"));

          // 9. Pindah ke mode Live Preview (Pratinjau Langsung Publik)
          const previewBtn = Array.from(container.querySelectorAll("button")).find((b) =>
            b.textContent?.includes("Live Preview"),
          ) as HTMLButtonElement;
          await act(async () => {
            previewBtn.click();
          });
          await flushAsync();

          const previewText = container.textContent || "";
          assert.equal(
            container.querySelector("h2")?.nextElementSibling?.textContent?.trim(),
            "K2 & K3",
            "Badge header pada mode Live Preview harus menampilkan K2 & K3",
          );
          assert.ok(
            previewText.includes("Live Preview menampilkan seluruh kader aktif dari K2 dan K3"),
            "Keterangan singkat pada kartu filter harus tampil saat mode Live Preview",
          );
          assert.ok(previewText.includes("Pratinjau Langsung Publik"));
          assert.ok(previewText.includes("Kader K2") && previewText.includes("Kader K3"));
          assert.ok(previewText.includes("Siti Aminah") && previewText.includes("Dewi Sartika"));
          assert.ok(previewText.includes("Budi Hartati"));
          assert.equal(
            previewText.includes("Rina Wulandari"),
            false,
            "Kader Nonaktif tidak boleh tampil di Live Preview publik",
          );
          assert.equal(previewText.includes("Sekretaris"), false, "Jabatan tidak tampil di Live Preview");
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

  // ─── SUITE 6: LANDING PAGE TAB KADER POSYANDU (KADER K2 & KADER K3 PER RW) ──
  await t.test("13. OrganogramChart Tab Kader Posyandu: Kelompok Kader K2 & Kader K3 per RW, Kartu Foto+Nama+RW, dan Grid 5 Desktop / 2 Tablet-HP", async () => {
    await withJsdom(async ({ container }) => {
      const { OrganogramChart } = await import("../src/components/landing/organogram-chart");
      const { createRoot } = await import("react-dom/client");
      const root = createRoot(container);

      const sampleSixInRw1 = Array.from({ length: 6 }, (_, idx) => ({
        id: idx + 1,
        nama_kader: `Kader RW1-${idx + 1}`,
        jabatan: `Jabatan ${idx + 1}`,
        kategori_kader: "Kader K2" as const,
        rt_rw: `0${idx + 1}/01`,
        foto_profil: null,
      }));

      await act(async () => {
        root.render(
          React.createElement(OrganogramChart, {
            kaderList: [
              ...sampleSixInRw1,
              {
                id: 7,
                nama_kader: "Siti RW2",
                jabatan: "Ketua RW2",
                kategori_kader: "Kader K2",
                rt_rw: "01/02",
                foto_profil: null,
              },
              {
                id: 8,
                nama_kader: "Budi Hartati",
                jabatan: "Koordinator K3",
                kategori_kader: "Kader K3",
                rt_rw: "01/03",
                foto_profil: null,
              },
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
      assert.ok(text.includes("RW 01") && text.includes("RW 02") && text.includes("RW 03"));
      assert.ok(text.includes("Kader RW1-6"), "Kader ke-6 di RW 01 harus tetap tampil di kelompok RW 01");
      assert.ok(text.includes("Siti RW2"), "Nama kader K2 RW 02 harus tampil");
      assert.ok(text.includes("Budi Hartati"), "Nama kader K3 harus tampil");
      assert.equal(text.includes("Jabatan 1"), false, "Jabatan tidak boleh ditampilkan pada kartu Kader Posyandu");
      assert.equal(text.includes("Ketua RW2"), false, "Jabatan tidak boleh ditampilkan pada kartu Kader Posyandu");
      assert.equal(text.includes("Koordinator K3"), false, "Jabatan tidak boleh ditampilkan pada kartu Kader Posyandu");
      assert.equal(text.includes("Kader Aktif"), false, "Label status tidak boleh ditampilkan pada kartu Kader Posyandu");

      // Pastikan setiap blok RW memakai grid-cols-2 lg:grid-cols-5 (tanpa md:grid-cols-3)
      const rw1GroupEl = container.querySelector('[data-kader-rw-group="RW 01"]');
      assert.ok(rw1GroupEl, "Kelompok RW 01 harus dirender terpisah");
      const rw1GridEl = rw1GroupEl!.querySelector(".grid");
      assert.ok(rw1GridEl, "Grid RW 01 harus ditemukan");
      assert.ok(rw1GridEl!.className.includes("grid-cols-2"), "Tablet/HP wajib 2 kolom");
      assert.ok(rw1GridEl!.className.includes("lg:grid-cols-5"), "Desktop wajib maks 5 kolom per baris");
      assert.equal(
        rw1GridEl!.className.includes("md:grid-cols-3"),
        false,
        "Kelas tablet 3 kolom wajib dihilangkan agar konsisten 2 kolom",
      );
      assert.equal(
        rw1GridEl!.children.length,
        6,
        "Semua 6 kader RW 01 berada dalam satu grid lg:grid-cols-5 sehingga kartu ke-6 otomatis turun ke baris kedua",
      );

      // Pastikan keterangan RW tampil di bawah nama kader pada setiap kartu
      const firstCardSubtext = rw1GridEl!.children[0]!.querySelector("p")?.textContent?.trim();
      assert.equal(firstCardSubtext, "RW 01");

      await act(async () => {
        root.render(
          React.createElement(OrganogramChart, {
            kaderList: [
              { id: 1, nama_kader: "Siti Aminah", jabatan: "Ketua K2", kategori_kader: "Kader K2", rt_rw: "01/01", foto_profil: null },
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
          let tambahClosedCount = 0;
          let tambahSuccessKader: KaderWithDerived | null = null;

          await act(async () => {
            root.render(
              React.createElement(TambahKaderModal, {
                isOpen: true,
                onClose: () => {
                  tambahClosedCount += 1;
                },
                onSuccess: (newKader: KaderWithDerived) => {
                  tambahSuccessKader = newKader;
                },
              }),
            );
          });
          await flushAsync();

          const formBackdrop = dom.window.document.body.querySelector('div[aria-hidden="true"]');
          const formPanels = dom.window.document.body.querySelectorAll('div[role="dialog"]');
          const formPanel = formPanels[1] as HTMLElement | undefined;
          assert.ok(formBackdrop, "Backdrop modal form harus terpasang");
          assert.ok(formPanel, "Panel modal form harus terpasang");
          assert.ok(formPanel.className.includes("max-w-lg"), "Panel form harus berukuran max-w-lg");
          assert.equal(
            formPanel.className.includes("transition-all"),
            false,
            "Panel modal tidak boleh memakai transition-all agar bebas layout reflow saat beralih ke pop-up sukses",
          );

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

          // Verifikasi transisi halus pop-up sukses tanpa layout reflow dan tanpa kedipan backdrop
          assert.equal(
            dom.window.document.body.querySelector("#tambah-kader-form"),
            null,
            "Panel formulir harus di-unmount saat pop-up konfirmasi sukses muncul",
          );
          const successBackdrop = dom.window.document.body.querySelector('div[aria-hidden="true"]');
          assert.equal(
            successBackdrop,
            formBackdrop,
            "Backdrop gelap (backdrop-blur-md) harus tetap statis (node yang sama) tanpa berkedip",
          );
          const successPanels = dom.window.document.body.querySelectorAll('div[role="dialog"]');
          const successPanel = successPanels[1] as HTMLElement | undefined;
          assert.ok(successPanel, "Panel pop-up sukses harus terpasang");
          assert.notEqual(
            successPanel,
            formPanel,
            "Panel pop-up sukses wajib di-mount sebagai panel terpisah melalui panelKey",
          );
          assert.ok(successPanel.className.includes("max-w-xs"), "Pop-up sukses harus berukuran max-w-xs");
          assert.ok(successPanel.className.includes("text-center"), "Pop-up sukses harus text-center");
          assert.ok(
            successPanel.className.includes("modal-confirm-pop-in"),
            "Panel pop-up sukses harus menggunakan animasi masuk GPU-composited modal-confirm-pop-in",
          );
          assert.equal(
            successPanel.className.includes("transition-all"),
            false,
            "Panel pop-up sukses tidak boleh memiliki transition-all",
          );
          assert.equal(
            successPanel.className.includes("max-w-lg"),
            false,
            "Panel pop-up sukses tidak boleh membawa kelas max-w-lg",
          );

          const successTitle = dom.window.document.body.querySelector("#tambah-kader-success-title");
          assert.equal(
            successTitle?.textContent?.trim(),
            "Data kader berhasil ditambahkan",
            "Judul pop-up sukses harus tepat",
          );
          assert.ok(
            (dom.window.document.body.textContent || "").includes(
              "Data kader baru berhasil disimpan ke dalam sistem.",
            ),
            "Deskripsi pop-up sukses harus tetap utuh",
          );

          const successContentWrapper = successTitle?.parentElement?.parentElement as HTMLElement | null;
          assert.ok(successContentWrapper, "Wrapper konten pop-up sukses harus ada");
          assert.equal(
            successContentWrapper.className.includes("animate-in"),
            false,
            "Wrapper konten tidak boleh menjalankan animasi animate-in ganda yang bertabrakan di frame ke-0",
          );

          const iconBadge = successContentWrapper.firstElementChild as HTMLElement | null;
          assert.ok(iconBadge, "Badge ikon centang pop-up sukses harus ada");
          assert.ok(
            iconBadge.className.includes("modal-confirm-icon-in"),
            "Badge ikon centang harus memakai animasi mikro bertahap modal-confirm-icon-in",
          );

          // Verifikasi seluruh proteksi modal tetap berlaku pada pop-up sukses
          assert.equal(
            dom.window.document.body.querySelector('button[aria-label="Tutup modal"]'),
            null,
            "Tombol silang (X) harus tetap disembunyikan pada pop-up sukses",
          );
          await act(async () => {
            (successBackdrop as HTMLElement).click();
            dom.window.document.dispatchEvent(
              new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
            );
          });
          await flushAsync();
          assert.equal(
            tambahClosedCount,
            0,
            "Klik backdrop dan tombol Esc tidak boleh menutup pop-up konfirmasi",
          );
          assert.equal(
            tambahSuccessKader,
            null,
            "onSuccess belum boleh dipanggil sebelum tombol Selesai diklik",
          );

          const selesaiBtn = dom.window.document.body.querySelector("#tambah-kader-success-btn") as HTMLButtonElement | null;
          assert.ok(selesaiBtn, "Tombol Selesai harus tersedia pada pop-up sukses");
          assert.equal(selesaiBtn.textContent?.trim(), "Selesai");
          await act(async () => {
            selesaiBtn.click();
          });
          await flushAsync();

          assert.ok(tambahSuccessKader, "Klik Selesai harus menjalankan onSuccess(savedKader)");
          assert.equal((tambahSuccessKader as KaderWithDerived).id, 301);
          assert.equal((tambahSuccessKader as KaderWithDerived).nama_kader, "Siti Opsional Tgl");
          assert.equal(tambahClosedCount, 1, "Klik Selesai harus menutup modal");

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

  await t.test("15. Kontrak Animasi GPU & Kompatibilitas Reduced Motion Pop-Up Konfirmasi Modal", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const globalsCssPath = path.resolve(process.cwd(), "src/app/globals.css");
    const modalUiPath = path.resolve(process.cwd(), "src/components/ui/modal.tsx");

    const globalsCss = fs.readFileSync(globalsCssPath, "utf-8");
    const modalUi = fs.readFileSync(modalUiPath, "utf-8");

    assert.ok(
      globalsCss.includes("@keyframes modalConfirmPopIn") && globalsCss.includes(".modal-confirm-pop-in"),
      "globals.css wajib mendefinisikan animasi .modal-confirm-pop-in",
    );
    assert.ok(
      globalsCss.includes("@keyframes modalConfirmIconIn") && globalsCss.includes(".modal-confirm-icon-in"),
      "globals.css wajib mendefinisikan animasi mikro .modal-confirm-icon-in",
    );
    assert.ok(
      globalsCss.includes("cubic-bezier(0.22, 1, 0.36, 1)"),
      "Animasi pop-up konfirmasi wajib memakai kurva deselerasi halus cubic-bezier(0.22, 1, 0.36, 1)",
    );
    assert.ok(
      globalsCss.includes("will-change: transform, opacity"),
      "Animasi pop-up konfirmasi wajib mengoptimalkan layer GPU via will-change: transform, opacity",
    );

    const reducedMotionMatch = globalsCss.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\n\}/);
    assert.ok(reducedMotionMatch, "Blok @media (prefers-reduced-motion: reduce) wajib ada di globals.css");
    assert.ok(
      reducedMotionMatch[0].includes(".modal-confirm-pop-in") &&
        reducedMotionMatch[0].includes(".modal-confirm-icon-in"),
      "Kelas animasi pop-up konfirmasi wajib ikut dinonaktifkan pada prefers-reduced-motion: reduce",
    );

    assert.ok(modalUi.includes("panelKey"), "Modal wajib mendukung properti opsional panelKey");
    assert.ok(
      modalUi.includes("panelAnimationClassName"),
      "Modal wajib mendukung properti opsional panelAnimationClassName",
    );
    assert.match(modalUi, /hideCloseButton\s*=\s*false/, "Default hideCloseButton pada Modal harus tetap false");
    assert.match(
      modalUi,
      /closeOnBackdropClick\s*=\s*true/,
      "Default closeOnBackdropClick pada Modal harus tetap true",
    );
    assert.match(modalUi, /closeOnEsc\s*=\s*true/, "Default closeOnEsc pada Modal harus tetap true");
  });
});
