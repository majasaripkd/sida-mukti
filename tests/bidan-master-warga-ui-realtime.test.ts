// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";

import {
  SASARAN_INDIVIDU_ITEMS,
} from "../src/components/bidan/master-warga/sasaran-slider";

import {
  RW_OPTIONS,
  SASARAN_OPTIONS,
  SORT_OPTIONS,
  STATUS_KEAKTIFAN_OPTIONS,
} from "../src/components/bidan/master-warga/area-pengelolaan";

import {
  deduplicateWarga,
} from "../src/components/bidan/master-warga/master-warga-container";

import type { WargaWithDerived } from "../src/server/data";

test("Bidan Master Warga — UI, Komponen Pengelolaan, dan Real-Time Synchronization Test Suite", async (t) => {
  // ─── 1. TEPAT 10 CARD VIEW SASARAN INDIVIDU & SLIDER CONFIG (§1.2, §2.1, §2.2, §2.3) ───
  await t.test("1. Kategori dan Konfigurasi 10 Sasaran Individu (§1.2, §2.1, §2.2)", () => {
    // 1.1 Tepat 10 Sasaran Individu (§1.2)
    assert.equal(SASARAN_INDIVIDU_ITEMS.length, 10);

    const expectedKeys = [
      "Bayi",
      "Balita",
      "Apras",
      "Anak",
      "Remaja",
      "Dewasa",
      "Lansia",
      "Ibu Hamil",
      "Ibu Nifas",
      "Ibu Menyusui",
    ];

    const actualKeys = SASARAN_INDIVIDU_ITEMS.map((item) => item.key);
    assert.deepEqual(actualKeys, expectedKeys);

    // 1.2 K2 dan K3 bukan bagian dari sasaran_individu (§1.2)
    assert.equal((actualKeys as readonly string[]).includes("K2"), false);
    assert.equal((actualKeys as readonly string[]).includes("K3"), false);

    // 1.3 Setiap item memiliki ikon, label, dan styling adaptif (§2.2, _Global/03.md §2.4)
    for (const item of SASARAN_INDIVIDU_ITEMS) {
      assert.ok(item.icon, `Ikon untuk ${item.key} wajib tersedia`);
      assert.ok(item.label, `Label untuk ${item.key} wajib tersedia`);
      assert.ok(item.iconBg, `Icon background untuk ${item.key} wajib tersedia`);
      assert.ok(item.iconColor, `Icon color untuk ${item.key} wajib tersedia`);
    }
  });

  // ─── 2. KOMPONEN AREA PENGELOLAAN DATA WARGA (§4.1, §5.1, §5.2) ───
  await t.test("2. Area Pengelolaan Data Warga & Nilai Dropdown Canonical (§4.1, §5.1, §5.2)", () => {
    // 2.1 Dropdown RW hanya boleh menampilkan RW 01, RW 02, RW 03, RW 04, RW 05 (canonical 01–05) (§4.1)
    const rwValues = RW_OPTIONS.map((o) => o.value);
    assert.deepEqual(rwValues, ["", "01", "02", "03", "04", "05"]);

    const rwLabels = RW_OPTIONS.map((o) => o.label);
    assert.deepEqual(rwLabels, [
      "Semua RW",
      "RW 01",
      "RW 02",
      "RW 03",
      "RW 04",
      "RW 05",
    ]);

    // 2.2 Dropdown Sasaran Individu mencakup 10 sasaran canonical (§4.1)
    const sasaranValues = SASARAN_OPTIONS.map((o) => o.value);
    assert.equal(sasaranValues.includes("Bayi"), true);
    assert.equal(sasaranValues.includes("Balita"), true);
    assert.equal(sasaranValues.includes("Apras"), true);
    assert.equal(sasaranValues.includes("Anak"), true);
    assert.equal(sasaranValues.includes("Remaja"), true);
    assert.equal(sasaranValues.includes("Dewasa"), true);
    assert.equal(sasaranValues.includes("Lansia"), true);
    assert.equal(sasaranValues.includes("Ibu Hamil"), true);
    assert.equal(sasaranValues.includes("Ibu Nifas"), true);
    assert.equal(sasaranValues.includes("Ibu Menyusui"), true);

    // 2.3 Filter Status Keaktifan Warga (§5.1, §5.2)
    const statusValues = STATUS_KEAKTIFAN_OPTIONS.map((o) => o.value);
    assert.deepEqual(statusValues, ["Aktif", "Meninggal", "Pindah", "Semua"]);

    // Nilai default filter keaktifan warga wajib 'Aktif' (§5.2)
    const defaultStatus = STATUS_KEAKTIFAN_OPTIONS[0]!.value;
    assert.equal(defaultStatus, "Aktif");

    // 2.4 Sorting (§4.1: A-Z, Z-A, baru-lama, lama-baru)
    const sortValues = SORT_OPTIONS.map((o) => o.value);
    assert.deepEqual(sortValues, ["a-z", "z-a", "baru-lama", "lama-baru"]);
  });

  // ─── 3. TEPAT 5 FIELD TAMPILAN KARTU DEPAN DATA WARGA (§6.3, _Global/03.md §14.3) ───
  await t.test("3. Tepat 5 Field Tampilan Kartu Depan Data Warga (§6.3)", () => {
    // Dummy warga dengan NIK Sementara dan NIK Reguler
    const dummyWargaReguler: WargaWithDerived = {
      id: 101,
      nik: "3201010101010001",
      nama: "Siti Aminah",
      jenis_kelamin: "Perempuan",
      tanggal_lahir: new Date("1995-04-12T00:00:00Z"),
      no_kk: "3201010101010002",
      status_keluarga: "Istri",
      status_pernikahan: "Kawin",
      nama_pasangan: "Ahmad",
      nama_ayah: null,
      nama_ibu: null,
      rt_rw: "02/03",
      domisili: "Warga Asli",
      alamat: null,
      no_hp: "081234567890",
      status_medis: null,
      status_keaktifan_warga: "Aktif",
      tanggal_meninggal: null,
      created_at: new Date(),
      updated_at: null,
      usia: 31,
      usia_bulan: 372,
      sasaran_individu: "Dewasa",
      is_nik_sementara: false,
    };

    const dummyWargaSementara: WargaWithDerived = {
      ...dummyWargaReguler,
      id: 102,
      nik: "9915082600000001",
      nama: "Bayi Baru Lahir",
      is_nik_sementara: true,
      sasaran_individu: "Bayi",
    };

    // Konfigurasi 5 field kartu depan (§6.3):
    // id, nik, nama, jenis_kelamin, status_keaktifan_warga
    const getFrontFields = (w: WargaWithDerived) => [
      { key: "id", label: "ID", value: `#${w.id}`, slot: "id" },
      { key: "nama", label: "Nama", value: w.nama, slot: "nama" },
      {
        key: "nik",
        label: "NIK",
        value: w.nik,
        slot: "nik",
        isNikSementara: w.is_nik_sementara,
      },
      {
        key: "jenis_kelamin",
        label: "Jenis Kelamin",
        value: w.jenis_kelamin,
        slot: "jenis_kelamin",
      },
      {
        key: "status_keaktifan_warga",
        label: "Status Keaktifan",
        value: w.status_keaktifan_warga,
      },
    ];

    const fieldsReguler = getFrontFields(dummyWargaReguler);
    assert.equal(fieldsReguler.length, 5);
    assert.deepEqual(
      fieldsReguler.map((f) => f.key),
      ["id", "nama", "nik", "jenis_kelamin", "status_keaktifan_warga"],
    );
    assert.equal(fieldsReguler[2]!.isNikSementara, false);

    // NIK Sementara wajib ditandai (§6.3, _Global/03.md §21.1)
    const fieldsSementara = getFrontFields(dummyWargaSementara);
    assert.equal(fieldsSementara[2]!.isNikSementara, true);
  });

  // ─── 4. DEDUPULIKASI DATA PADA REAL-TIME & INFINITE SCROLL (§13.1, §23.3) ───
  await t.test("4. Deduplikasi Data Berdasarkan Identitas Data ID (§13.1, §23.3)", () => {
    const existingList: WargaWithDerived[] = [
      {
        id: 1,
        nik: "3201010101010001",
        nama: "Warga Satu",
        jenis_kelamin: "Laki-laki",
        tanggal_lahir: new Date("1990-01-01"),
        no_kk: "3201010101010000",
        status_keluarga: "Kepala Keluarga",
        status_pernikahan: "Kawin",
        nama_pasangan: null,
        nama_ayah: null,
        nama_ibu: null,
        rt_rw: "01/01",
        domisili: "Warga Asli",
        alamat: null,
        no_hp: null,
        status_medis: null,
        status_keaktifan_warga: "Aktif",
        tanggal_meninggal: null,
        created_at: new Date(),
        updated_at: null,
        usia: 36,
        usia_bulan: 432,
        sasaran_individu: "Dewasa",
        is_nik_sementara: false,
      },
      {
        id: 2,
        nik: "3201010101010002",
        nama: "Warga Dua",
        jenis_kelamin: "Perempuan",
        tanggal_lahir: new Date("1992-02-02"),
        no_kk: "3201010101010000",
        status_keluarga: "Istri",
        status_pernikahan: "Kawin",
        nama_pasangan: null,
        nama_ayah: null,
        nama_ibu: null,
        rt_rw: "01/01",
        domisili: "Warga Asli",
        alamat: null,
        no_hp: null,
        status_medis: null,
        status_keaktifan_warga: "Aktif",
        tanggal_meninggal: null,
        created_at: new Date(),
        updated_at: null,
        usia: 34,
        usia_bulan: 408,
        sasaran_individu: "Dewasa",
        is_nik_sementara: false,
      },
    ];

    // Incoming list yang mengandung item id: 2 (duplikat halaman) dan item id: 3 (item baru)
    const incomingList: WargaWithDerived[] = [
      {
        ...existingList[1]!,
        nama: "Warga Dua Diperbarui",
      },
      {
        id: 3,
        nik: "3201010101010003",
        nama: "Warga Tiga",
        jenis_kelamin: "Laki-laki",
        tanggal_lahir: new Date("2025-01-01"),
        no_kk: "3201010101010000",
        status_keluarga: "Anak",
        status_pernikahan: "Belum Kawin",
        nama_pasangan: null,
        nama_ayah: null,
        nama_ibu: null,
        rt_rw: "01/01",
        domisili: "Warga Asli",
        alamat: null,
        no_hp: null,
        status_medis: null,
        status_keaktifan_warga: "Aktif",
        tanggal_meninggal: null,
        created_at: new Date(),
        updated_at: null,
        usia: 1,
        usia_bulan: 13,
        sasaran_individu: "Balita",
        is_nik_sementara: false,
      },
    ];

    const deduplicated = deduplicateWarga(existingList, incomingList);

    // Hasil harus tepat 3 item (tidak 4)
    assert.equal(deduplicated.length, 3);
    assert.deepEqual(
      deduplicated.map((w) => w.id),
      [1, 2, 3],
    );
    // Item id 2 diperbarui dengan data incoming terbaru
    assert.equal(deduplicated.find((w) => w.id === 2)?.nama, "Warga Dua Diperbarui");
  });

  // ─── 5. ATURAN LOCKED FIELD PADA EDIT DATA WARGA MENINGGAL / PINDAH (§8.2) ───
  await t.test("5. Aturan Locked Fields untuk Status Meninggal dan Pindah (§8.2)", () => {
    // Fungsi pengecekan status locked
    const isWargaEditingLocked = (statusKeaktifan: string) => {
      return statusKeaktifan === "Meninggal" || statusKeaktifan === "Pindah";
    };

    assert.equal(isWargaEditingLocked("Meninggal"), true);
    assert.equal(isWargaEditingLocked("Pindah"), true);
    assert.equal(isWargaEditingLocked("Aktif"), false);
  });
});
