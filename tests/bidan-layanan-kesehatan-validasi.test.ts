import test from "node:test";
import assert from "node:assert/strict";
import {
  updateLayananKesehatanSchema,
  KATEGORI_LAYANAN_VALUES,
} from "../src/lib/validations/schema";

test("Tab Layanan Kesehatan: Validasi Input Zod Terpusat Suite (Dokumen Spesifik §2.5, §2.6, Global 02 §14.3, §14.4, §16.6)", async (t) => {
  await t.test("1. Validasi Input Kosong Harus Ditolak (§2.5)", () => {
    // Judul kosong
    const resJudulKosong = updateLayananKesehatanSchema.safeParse({
      judul_layanan: "",
      deskripsi_layanan: "Deskripsi valid.",
    });
    assert.equal(resJudulKosong.success, false, "Judul kosong wajib ditolak");
    if (!resJudulKosong.success) {
      const err = resJudulKosong.error.flatten().fieldErrors.judul_layanan?.[0];
      assert.match(err ?? "", /tidak boleh kosong/i);
    }

    // Deskripsi kosong
    const resDeskripsiKosong = updateLayananKesehatanSchema.safeParse({
      judul_layanan: "Judul Valid",
      deskripsi_layanan: "",
    });
    assert.equal(resDeskripsiKosong.success, false, "Deskripsi kosong wajib ditolak");
    if (!resDeskripsiKosong.success) {
      const err = resDeskripsiKosong.error.flatten().fieldErrors.deskripsi_layanan?.[0];
      assert.match(err ?? "", /tidak boleh kosong/i);
    }

    // Keduanya kosong
    const resDuaKosong = updateLayananKesehatanSchema.safeParse({
      judul_layanan: "",
      deskripsi_layanan: "",
    });
    assert.equal(resDuaKosong.success, false, "Keduanya kosong wajib ditolak");
  });

  await t.test("2. Batas Karakter Judul Maksimal 50 Karakter (§2.6, Global 02 §14.3)", () => {
    // Tepat 50 karakter -> Wajib diterima
    const judul50 = "A".repeat(50);
    const res50 = updateLayananKesehatanSchema.safeParse({
      judul_layanan: judul50,
      deskripsi_layanan: "Deskripsi valid.",
    });
    assert.equal(res50.success, true, "Judul tepat 50 karakter wajib diterima");

    // 51 karakter -> Wajib ditolak
    const judul51 = "A".repeat(51);
    const res51 = updateLayananKesehatanSchema.safeParse({
      judul_layanan: judul51,
      deskripsi_layanan: "Deskripsi valid.",
    });
    assert.equal(res51.success, false, "Judul 51 karakter wajib ditolak");
    if (!res51.success) {
      const err = res51.error.flatten().fieldErrors.judul_layanan?.[0];
      assert.match(err ?? "", /maksimal 50 karakter/i);
    }
  });

  await t.test("3. Batas Karakter Isi Deskripsi Maksimal 500 Karakter (§2.6, Global 02 §14.4)", () => {
    // Tepat 500 karakter -> Wajib diterima
    const deskripsi500 = "B".repeat(500);
    const res500 = updateLayananKesehatanSchema.safeParse({
      judul_layanan: "Judul Layanan",
      deskripsi_layanan: deskripsi500,
    });
    assert.equal(res500.success, true, "Deskripsi tepat 500 karakter wajib diterima");

    // 501 karakter -> Wajib ditolak
    const deskripsi501 = "B".repeat(501);
    const res501 = updateLayananKesehatanSchema.safeParse({
      judul_layanan: "Judul Layanan",
      deskripsi_layanan: deskripsi501,
    });
    assert.equal(res501.success, false, "Deskripsi 501 karakter wajib ditolak");
    if (!res501.success) {
      const err = res501.error.flatten().fieldErrors.deskripsi_layanan?.[0];
      assert.match(err ?? "", /maksimal 500 karakter/i);
    }
  });

  await t.test("4. Nilai Kategori Layanan Canonical Wajib Tepat 4 Fokus Utama (§2.1, Global 02 §14.2)", () => {
    assert.equal(KATEGORI_LAYANAN_VALUES.length, 4);
    assert.deepEqual(KATEGORI_LAYANAN_VALUES, [
      "Kesehatan Ibu & Anak",
      "Layanan Imunisasi Dasar",
      "Skrining Kesehatan Usia Produktif",
      "Kesehatan Lansia",
    ]);
  });
});
