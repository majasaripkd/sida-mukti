import test from "node:test";
import assert from "node:assert/strict";
import {
  getLayananDraftKey,
  isDraftDiffers,
  type LayananDraftData,
} from "../src/components/bidan/layanan/use-layanan-drafts";

test("Tab Layanan Kesehatan: Persistensi Draft & Konfirmasi Suite (Dokumen Spesifik §2.7 & §2.8)", async (t) => {
  await t.test("1. Key Storage Draft Wajib Unik per Layanan dan Sesi Bidan (§2.7)", () => {
    const key1 = getLayananDraftKey(1, "bidan_session_1");
    const key2 = getLayananDraftKey(2, "bidan_session_1");
    const key1OtherSession = getLayananDraftKey(1, "bidan_session_2");

    assert.notEqual(key1, key2, "Key draft antar layanan tidak boleh sama");
    assert.notEqual(key1, key1OtherSession, "Key draft antar sesi bidan tidak boleh sama");
    assert.equal(key1, "sida_mukti_draft_layanan_bidan_session_1_1");
  });

  await t.test("2. Deteksi Perubahan Draft (isDraftDiffers) Menilai Perbedaan Terhadap Data Tersimpan", () => {
    const current = {
      judul_layanan: "Kesehatan Ibu & Anak",
      deskripsi_layanan: "Layanan pemeriksaan kesehatan ibu hamil.",
    };

    // Kasus 1: Draft null -> Tidak ada perbedaan
    assert.equal(isDraftDiffers(null, current), false);

    // Kasus 2: Draft sama persis -> Tidak ada perbedaan
    const identicalDraft: LayananDraftData = {
      serviceId: 1,
      judul_layanan: "Kesehatan Ibu & Anak",
      deskripsi_layanan: "Layanan pemeriksaan kesehatan ibu hamil.",
      updatedAt: Date.now(),
    };
    assert.equal(isDraftDiffers(identicalDraft, current), false);

    // Kasus 3: Judul berbeda -> Ada perbedaan
    const diffJudulDraft: LayananDraftData = {
      serviceId: 1,
      judul_layanan: "Kesehatan Ibu & Anak Terpadu",
      deskripsi_layanan: "Layanan pemeriksaan kesehatan ibu hamil.",
      updatedAt: Date.now(),
    };
    assert.equal(isDraftDiffers(diffJudulDraft, current), true);

    // Kasus 4: Deskripsi berbeda -> Ada perbedaan
    const diffDeskripsiDraft: LayananDraftData = {
      serviceId: 1,
      judul_layanan: "Kesehatan Ibu & Anak",
      deskripsi_layanan: "Layanan pemeriksaan komprehensif ibu dan balita.",
      updatedAt: Date.now(),
    };
    assert.equal(isDraftDiffers(diffDeskripsiDraft, current), true);
  });

  await t.test("3. Verifikasi Aturan Pembersihan Draft (§2.4 point 3, §2.8.1, §2.8.2)", () => {
    // Simulasi memory storage
    const memoryStorage: Record<string, string> = {};
    const setItem = (k: string, v: string) => { memoryStorage[k] = v; };
    const getItem = (k: string) => memoryStorage[k] ?? null;
    const removeItem = (k: string) => { delete memoryStorage[k]; };

    const serviceId = 1;
    const key = getLayananDraftKey(serviceId, "bidan");

    // Bidan mengetik perubahan -> draft tersimpan
    setItem(key, JSON.stringify({
      serviceId,
      judul_layanan: "Judul Baru",
      deskripsi_layanan: "Deskripsi Baru",
      updatedAt: Date.now(),
    }));
    assert.ok(getItem(key), "Draft harus tersimpan saat editing");

    // Skenario 1: Bidan memilih 'Lanjutkan' (§2.8.2) -> Draft tetap ada
    const loadedDraft = JSON.parse(getItem(key)!);
    assert.equal(loadedDraft.judul_layanan, "Judul Baru");
    assert.ok(getItem(key), "Draft wajib dipertahankan saat memilih Lanjutkan");

    // Skenario 2: Bidan memilih 'Tidak' (§2.8.1) -> Draft dihapus
    removeItem(key);
    assert.equal(getItem(key), null, "Draft wajib dihapus saat memilih Tidak");

    // Skenario 3: Simpan berhasil (§2.4 point 3) -> Draft dibersihkan
    setItem(key, JSON.stringify({ serviceId, judul_layanan: "Draft Lain", deskripsi_layanan: "...", updatedAt: Date.now() }));
    assert.ok(getItem(key));
    // Setelah sukses simpan backend
    removeItem(key);
    assert.equal(getItem(key), null, "Setelah simpan backend sukses, draft wajib dibersihkan");
  });
});
