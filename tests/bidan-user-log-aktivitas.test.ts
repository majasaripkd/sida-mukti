/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading modules in test runner
import Module from "node:module";

const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";

test("Modul Bidan – Menu User: Suite Pengujian TAB LOG AKTIVITAS (Spesifik §6.1–§6.11, Global 01 §14.5, §20.1, §20.2; Global 02 §13, §16.4, §16.5; Global 03 §6, §13.1, §22)", async (t) => {
  const { USER_TABS } = await import("../src/components/bidan/user/bidan-user-container");
  const {
    recordLogAktivitas,
    getLogAktivitasPaginated,
    cleanupLogAktivitas,
    KATEGORI_LABEL_TO_ENUM,
    KATEGORI_ENUM_TO_LABEL,
    STATUS_IKON_LABEL_TO_ENUM,
    STATUS_IKON_ENUM_TO_LABEL,
  } = await import("../src/server/log-aktivitas");
  const { fetchLogAktivitasAction } = await import("../src/server/actions");
  const prisma = (await import("../src/lib/prisma")).default;

  // ─── SUITE 1: NAVIGASI & INTEGRASI TAB LOG AKTIVITAS (§1.1, Global 01 §14.5) ──
  await t.test("1. Tab Log Aktivitas Merupakan Tab Kelima Canonical pada Menu User (§1.1, Global 01 §14.5)", () => {
    const logTab = USER_TABS.find((tab) => tab.id === "log-aktivitas");
    assert.ok(logTab, "Tab 'log-aktivitas' wajib terdaftar pada USER_TABS");
    assert.equal(logTab.label, "Log Aktivitas", "Label tab wajib 'Log Aktivitas'");
    assert.equal(USER_TABS[4]?.id, "log-aktivitas", "Tab 'log-aktivitas' wajib berada pada urutan kelima (index 4)");
  });

  // ─── SUITE 2: PENCATATAN LOG AKTIVITAS DENGAN SNAPSHOT & ENUM CANONICAL (§6.3–§6.5, Global 02 §13) ──
  await t.test("2. recordLogAktivitas Mencatat Log dengan Snapshot Identitas Aktor dan Enum Canonical (§6.3–§6.5, Global 02 §13)", async () => {
    // A. Log Login Kader Autentikasi (§6.3, §6.5)
    const logLogin = await recordLogAktivitas({
      kategori_aktivitas: "Autentikasi",
      jenis_ikon_status: "Info",
      nama_aktor_snapshot: "Akun Meja Kluster 2",
      jabatan_aktor_snapshot: "Meja Kluster 2",
      deskripsi_aktivitas: "Login ke sistem modul Meja Kluster 2",
    });

    assert.ok(logLogin, "Log login kader wajib berhasil disimpan");
    assert.equal(logLogin.kategori_aktivitas, "Autentikasi");
    assert.equal(logLogin.jenis_ikon_status, "Info");
    assert.equal(logLogin.nama_aktor_snapshot, "Akun Meja Kluster 2");
    assert.equal(logLogin.jabatan_aktor_snapshot, "Meja Kluster 2");
    assert.ok(logLogin.id, "ID log serializable string wajib ada");

    // B. Log Data Warga (§6.5)
    const logWarga = await recordLogAktivitas({
      kategori_aktivitas: "Data Warga",
      jenis_ikon_status: "Success",
      nama_aktor_snapshot: "Bidan Desa",
      jabatan_aktor_snapshot: "Bidan",
      deskripsi_aktivitas: "Menambahkan data warga baru: Anita Rahayu (NIK: 3201010101010999)",
    });

    assert.ok(logWarga, "Log tambah warga wajib berhasil disimpan");
    assert.equal(logWarga.kategori_aktivitas, "Data Warga");
    assert.equal(logWarga.jenis_ikon_status, "Success");

    // C. Log Sistem / Rolling Tugas (§6.5)
    const logRolling = await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Success",
      nama_aktor_snapshot: "Bidan Desa",
      jabatan_aktor_snapshot: "Bidan",
      deskripsi_aktivitas: "Menjalankan eksekusi rolling penugasan kader posyandu",
    });

    assert.ok(logRolling, "Log rolling tugas wajib berhasil disimpan");
    assert.equal(logRolling.kategori_aktivitas, "Sistem");
    assert.equal(logRolling.jenis_ikon_status, "Success");
  });

  // ─── SUITE 3: ENUM DAN MAPPING STATUS IKON (§6.7, Global 03 §22) ───────────
  await t.test("3. Mapping Enum Kategori dan Jenis Ikon Status Konsisten (§6.7, Global 02 §13.2, §13.3; Global 03 §22)", () => {
    // 3 Kategori Canonical (§13.2)
    assert.equal(KATEGORI_LABEL_TO_ENUM["Autentikasi"], "AUTENTIKASI");
    assert.equal(KATEGORI_LABEL_TO_ENUM["Data Warga"], "DATA_WARGA");
    assert.equal(KATEGORI_LABEL_TO_ENUM["Sistem"], "SISTEM");

    // 4 Jenis Ikon Status Canonical (§13.3, §22)
    assert.equal(STATUS_IKON_LABEL_TO_ENUM["Success"], "SUCCESS");
    assert.equal(STATUS_IKON_LABEL_TO_ENUM["Info"], "INFO");
    assert.equal(STATUS_IKON_LABEL_TO_ENUM["Warning"], "WARNING");
    assert.equal(STATUS_IKON_LABEL_TO_ENUM["Danger"], "DANGER");
  });

  // ─── SUITE 4: QUERY DATA, PARTIAL SEARCH, DAN FILTER KATEGORI (§6.8, §6.9, Global 03 §6) ──
  await t.test("4. getLogAktivitasPaginated Mendukung Partial Search dan Filter Choice Chips (§6.8, §6.9)", async () => {
    // A. Filter Kategori: Autentikasi
    const filterAuth = await getLogAktivitasPaginated({ kategori: "Autentikasi" });
    assert.ok(filterAuth.items.length >= 1);
    for (const item of filterAuth.items) {
      assert.equal(item.kategori_aktivitas, "Autentikasi");
    }

    // B. Filter Kategori: Data Warga
    const filterWarga = await getLogAktivitasPaginated({ kategori: "Data Warga" });
    assert.ok(filterWarga.items.length >= 1);
    for (const item of filterWarga.items) {
      assert.equal(item.kategori_aktivitas, "Data Warga");
    }

    // C. Partial Search pada Nama Aktor Snapshot (§6.8)
    const searchAktor = await getLogAktivitasPaginated({ search: "Meja Kluster 2" });
    assert.ok(searchAktor.items.length >= 1);
    assert.ok(
      searchAktor.items.some(
        (it) => it.nama_aktor_snapshot.includes("Meja Kluster 2") || it.deskripsi_aktivitas.includes("Meja Kluster 2")
      )
    );

    // D. Partial Search pada Deskripsi Aktivitas (§6.8)
    const searchDeskripsi = await getLogAktivitasPaginated({ search: "rolling" });
    assert.ok(searchDeskripsi.items.length >= 1);
    assert.ok(searchDeskripsi.items.some((it) => it.deskripsi_aktivitas.toLowerCase().includes("rolling")));
  });

  // ─── SUITE 5: SERVER ACTION & INFINITE SCROLL PAGING (§6.10, Global 01 §20.1, Global 03 §13.1) ─
  await t.test("5. Server Action fetchLogAktivitasAction Mendukung Cursor Paging untuk Infinite Scroll (§6.10, Global 03 §13.1)", async () => {
    const page1 = await fetchLogAktivitasAction({ limit: 2 });
    assert.ok(Array.isArray(page1.items));
    assert.ok(page1.items.length <= 2);

    if (page1.hasMore && page1.nextCursor) {
      const page2 = await fetchLogAktivitasAction({ cursor: page1.nextCursor, limit: 2 });
      assert.ok(Array.isArray(page2.items));
      // Pastikan item page 2 tidak menduplikasi item page 1
      const page1Ids = new Set(page1.items.map((i) => i.id));
      for (const item of page2.items) {
        assert.ok(!page1Ids.has(item.id), `ID ${item.id} tidak boleh duplikat antara page 1 dan page 2`);
      }
    }
  });

  // ─── SUITE 6: RETENSI 2 TAHUN DAN CLEANUP OTOMATIS (§6.11, Global 02 §13.7, §16.5) ────
  await t.test("6. cleanupLogAktivitas Menghapus Log Lebih Lama dari 2 Tahun (§6.11, Global 02 §16.5)", async () => {
    // Buat data uji bertanggal 3 tahun yang lalu
    const waktuLampau = new Date();
    waktuLampau.setFullYear(waktuLampau.getFullYear() - 3);

    const logLampau = await prisma.log_aktivitas.create({
      data: {
        kategori_aktivitas: "SISTEM",
        jenis_ikon_status: "INFO",
        nama_aktor_snapshot: "Uji Retensi",
        jabatan_aktor_snapshot: "Sistem",
        deskripsi_aktivitas: "Log lampau melebihi retensi 2 tahun",
        waktu_aktivitas: waktuLampau,
      },
    });

    assert.ok(logLampau.id);

    // Jalankan pembersihan retensi 2 tahun
    const hasilCleanup = await cleanupLogAktivitas();
    assert.ok(hasilCleanup.dihapus >= 1, "Log yang melebihi retensi 2 tahun wajib terhapus");

    // Pastikan log lampau telah terhapus
    const checkDeleted = await prisma.log_aktivitas.findUnique({
      where: { id: logLampau.id },
    });
    assert.equal(checkDeleted, null, "Record log lampau harus null (sudah dibersihkan)");
  });
});
