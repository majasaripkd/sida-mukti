import test from "node:test";
import assert from "node:assert/strict";

import {
  LAYANAN_TABS,
  type LayananTabId,
} from "../src/components/bidan/layanan/bidan-layanan-container";

test("Modul Bidan – Menu Layanan: Konsep Navigasi Test Suite (Dokumen Spesifik §1.1, Global 01 §14.4, Global 03 §4.1, §5.4, §5.6)", async (t) => {
  await t.test("1. Struktur Halaman Terpadu Terdiri Atas Tepat 3 (Tiga) Tab Canonical (§1.1, Global 01 §14.4)", () => {
    // Memastikan tepat 3 tab
    assert.equal(LAYANAN_TABS.length, 3, "Modul Layanan wajib memiliki tepat 3 tab");

    // Memastikan identitas dan urutan tab canonical
    const expectedTabs: { id: LayananTabId; label: string }[] = [
      { id: "layanan-kesehatan", label: "Layanan Kesehatan" },
      { id: "jadwal-posyandu", label: "Jadwal Posyandu" },
      { id: "dokumentasi", label: "Dokumentasi" },
    ];

    for (let i = 0; i < expectedTabs.length; i++) {
      const expected = expectedTabs[i];
      const actual = LAYANAN_TABS[i];
      assert.ok(expected, `Expected tab pada index ${i} harus terdefinisi`);
      assert.ok(actual, `Actual tab pada index ${i} harus terdefinisi`);
      assert.equal(actual.id, expected.id, `Tab index ${i} id wajib ${expected.id}`);
      assert.equal(actual.label, expected.label, `Tab index ${i} label wajib ${expected.label}`);
    }
  });

  await t.test("2. Default Tab Aktif Wajib Merender Tab Pertama (Global 03 §5.6)", () => {
    // Tab pertama adalah "layanan-kesehatan"
    const firstTab = LAYANAN_TABS[0];
    assert.ok(firstTab, "Tab pertama harus ada");
    assert.equal(firstTab.id, "layanan-kesehatan", "Tab pertama yang aktif secara default wajib Layanan Kesehatan");
  });

  await t.test("3. Verifikasi Keunikan ID Tab untuk Navigasi Deterministik", () => {
    const ids = LAYANAN_TABS.map((tab) => tab.id);
    const uniqueIds = new Set(ids);
    assert.equal(uniqueIds.size, ids.length, "Setiap ID tab wajib bersifat unik");
  });

  await t.test("4. Verifikasi Integritas Teks Label Tab Sesuai Dokumen Spesifik §1.1", () => {
    const labels = LAYANAN_TABS.map((tab) => tab.label);
    assert.deepEqual(labels, [
      "Layanan Kesehatan",
      "Jadwal Posyandu",
      "Dokumentasi",
    ]);
  });
});
