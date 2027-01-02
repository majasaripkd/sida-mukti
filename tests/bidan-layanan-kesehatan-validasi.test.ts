import test from "node:test";
import assert from "node:assert/strict";
import {
  createLayananKesehatanSchema,
  updateLayananKesehatanSchema,
  dokumentasiSlotSchema,
  KATEGORI_LAYANAN_VALUES,
  LAYANAN_ICON_KEYS,
  MAX_LABEL_FOKUS_LENGTH,
} from "../src/lib/validations/schema";

test("Tab Layanan Kesehatan: Validasi Input Zod Terpusat Suite (Dinamis)", async (t) => {
  await t.test("1. Validasi Input Kosong Harus Ditolak", () => {
    const resJudulKosong = updateLayananKesehatanSchema.safeParse({
      judul_layanan: "",
      deskripsi_layanan: "Deskripsi valid.",
    });
    assert.equal(resJudulKosong.success, false, "Judul kosong wajib ditolak");
    if (!resJudulKosong.success) {
      const err = resJudulKosong.error.flatten().fieldErrors.judul_layanan?.[0];
      assert.match(err ?? "", /tidak boleh kosong/i);
    }

    const resSpasiKosong = createLayananKesehatanSchema.safeParse({
      judul_layanan: "   ",
      deskripsi_layanan: "Deskripsi valid.",
    });
    assert.equal(resSpasiKosong.success, false, "Judul hanya spasi wajib ditolak");

    const resDeskripsiKosong = updateLayananKesehatanSchema.safeParse({
      judul_layanan: "Judul Valid",
      deskripsi_layanan: "",
    });
    assert.equal(resDeskripsiKosong.success, false, "Deskripsi kosong wajib ditolak");
    if (!resDeskripsiKosong.success) {
      const err = resDeskripsiKosong.error.flatten().fieldErrors.deskripsi_layanan?.[0];
      assert.match(err ?? "", /tidak boleh kosong/i);
    }
  });

  await t.test("2. Batas Karakter Judul Maksimal 50 Karakter", () => {
    const res50 = updateLayananKesehatanSchema.safeParse({
      judul_layanan: "A".repeat(50),
      deskripsi_layanan: "Deskripsi valid.",
    });
    assert.equal(res50.success, true, "Judul tepat 50 karakter wajib diterima");

    const res51 = updateLayananKesehatanSchema.safeParse({
      judul_layanan: "A".repeat(51),
      deskripsi_layanan: "Deskripsi valid.",
    });
    assert.equal(res51.success, false, "Judul 51 karakter wajib ditolak");
    if (!res51.success) {
      const err = res51.error.flatten().fieldErrors.judul_layanan?.[0];
      assert.match(err ?? "", /maksimal 50 karakter/i);
    }
  });

  await t.test("3. Batas Karakter Isi Deskripsi Maksimal 500 Karakter", () => {
    const res500 = updateLayananKesehatanSchema.safeParse({
      judul_layanan: "Judul Layanan",
      deskripsi_layanan: "B".repeat(500),
    });
    assert.equal(res500.success, true, "Deskripsi tepat 500 karakter wajib diterima");

    const res501 = updateLayananKesehatanSchema.safeParse({
      judul_layanan: "Judul Layanan",
      deskripsi_layanan: "B".repeat(501),
    });
    assert.equal(res501.success, false, "Deskripsi 501 karakter wajib ditolak");
    if (!res501.success) {
      const err = res501.error.flatten().fieldErrors.deskripsi_layanan?.[0];
      assert.match(err ?? "", /maksimal 500 karakter/i);
    }
  });

  await t.test("4. Validasi label_fokus (maks 40) dan allowlist ikon_key", () => {
    const valid = createLayananKesehatanSchema.safeParse({
      judul_layanan: "Gizi Balita",
      deskripsi_layanan: "Pemantauan gizi dan PMT.",
      label_fokus: "L".repeat(MAX_LABEL_FOKUS_LENGTH),
      ikon_key: LAYANAN_ICON_KEYS[0],
    });
    assert.equal(valid.success, true);

    const tooLongLabel = createLayananKesehatanSchema.safeParse({
      judul_layanan: "Gizi Balita",
      deskripsi_layanan: "Pemantauan gizi dan PMT.",
      label_fokus: "L".repeat(MAX_LABEL_FOKUS_LENGTH + 1),
    });
    assert.equal(tooLongLabel.success, false);

    const invalidIcon = createLayananKesehatanSchema.safeParse({
      judul_layanan: "Gizi Balita",
      deskripsi_layanan: "Pemantauan gizi dan PMT.",
      ikon_key: "ikon_tidak_valid" as unknown as string,
    });
    assert.equal(invalidIcon.success, false);
  });

  await t.test("5. Nilai Kategori Layanan Canonical Tetap 4 Fokus Utama", () => {
    assert.equal(KATEGORI_LAYANAN_VALUES.length, 4);
    assert.deepEqual(KATEGORI_LAYANAN_VALUES, [
      "Kesehatan Ibu & Anak",
      "Layanan Imunisasi Dasar",
      "Skrining Kesehatan Usia Produktif",
      "Kesehatan Lansia",
    ]);
  });

  await t.test("6. Validasi dokumentasiSlotSchema Dinamis (tanpa batas kaku 1..5)", () => {
    assert.equal(dokumentasiSlotSchema.safeParse(1).success, true);
    assert.equal(dokumentasiSlotSchema.safeParse(6).success, true);
    assert.equal(dokumentasiSlotSchema.safeParse(20).success, true);
    assert.equal(dokumentasiSlotSchema.safeParse(0).success, false);
    assert.equal(dokumentasiSlotSchema.safeParse(-1).success, false);
    assert.equal(dokumentasiSlotSchema.safeParse(32768).success, false);
  });
});
