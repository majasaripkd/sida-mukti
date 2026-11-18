import assert from "node:assert/strict";
import {
  section1SkilasSchema,
  section2SkilasSchema,
  section3SkilasSchema,
  formSkilasFullSchema,
  INDIKATOR_KEMAMPUAN_OPTIONS,
  INDIKATOR_GEJALA_OPTIONS,
  TES_BISIK_OPTIONS,
  EDUKASI_RUJUK_SKILAS_OPTIONS,
  evaluasiIndikatorSection2Skilas,
} from "../src/lib/validations/k3-skilas";

console.log("=== Running Tests: K3 SKILAS Section 1, Section 2, Section 3 ===");

// ─── Test 1: Section 1 — Waktu ke Posyandu ───────────────────────────────────
console.log("Test 1: Section 1 — Waktu ke Posyandu (Date picker & Validasi Tanggal)");

// 1a. Tanggal hari ini (today) diterima
const today = new Date();
const validToday = section1SkilasSchema.parse({
  waktu_ke_posyandu: today.toISOString().slice(0, 10),
});
assert.ok(validToday.waktu_ke_posyandu instanceof Date);

// 1b. Tanggal di masa lalu diterima
const pastDate = "2024-05-12";
const validPast = section1SkilasSchema.parse({
  waktu_ke_posyandu: pastDate,
});
assert.ok(validPast.waktu_ke_posyandu instanceof Date);

// 1c. Tanggal di masa depan DILARANG (tidak boleh berada di masa depan)
const tomorrow = new Date();
tomorrow.setDate(tomorrow.getDate() + 2);
const futureDateStr = tomorrow.toISOString().slice(0, 10);

assert.throws(
  () => {
    section1SkilasSchema.parse({
      waktu_ke_posyandu: futureDateStr,
    });
  },
  (err: unknown) => {
    assert.match(
      String(err),
      /Tanggal maksimum yang diperbolehkan adalah tanggal hari ini/,
    );
    return true;
  },
);

// 1d. Tanggal kosong / tidak diisi DILARANG
assert.throws(() => {
  section1SkilasSchema.parse({});
});

console.log("✓ Test 1 Passed: Validasi Section 1 Waktu ke Posyandu ketat dan melarang tanggal masa depan");

// ─── Test 2: Section 2 — Konstanta Opsi Indikator ──────────────────────────────
console.log("Test 2: Section 2 — Konstanta Opsi Indikator");

assert.deepEqual(INDIKATOR_KEMAMPUAN_OPTIONS, ["Ya", "Tidak"]);
assert.deepEqual(INDIKATOR_GEJALA_OPTIONS, ["Ya", "Tidak"]);
assert.deepEqual(TES_BISIK_OPTIONS, ["Ya", "Tidak", "Tidak Dapat Dilakukan"]);
assert.deepEqual(EDUKASI_RUJUK_SKILAS_OPTIONS, ["Ya", "Tidak"]);

console.log("✓ Test 2 Passed: Seluruh konstanta opsi Choice Chips sesuai spesifikasi");

// ─── Test 3: Section 2 — Logika Indikator Tidak Wajib Rujuk (Hijau) ───────────
console.log("Test 3: Section 2 — Logika Indikator Tidak Wajib Rujuk (Hijau Daun Segar)");

// 3a. Semua kemampuan "Ya" dan semua gejala "Tidak", tes bisik "Tidak"
const allNormal = {
  orientasi_waktu_tempat: "Ya" as const,
  mengulang_ketiga_kata: "Ya" as const,
  tes_berdiri_kursi: "Ya" as const,
  tes_melihat: "Ya" as const,
  bb_berkurang_3kg: "Tidak" as const,
  hilang_nafsu_makan: "Tidak" as const,
  lila_kurang_21cm: "Tidak" as const,
  masalah_pada_mata: "Tidak" as const,
  gangguan_pendengaran_tes_bisik: "Tidak" as const,
  perasaan_sedih_tertekan: "Tidak" as const,
  sedikit_minat_kesenangan: "Tidak" as const,
};
assert.equal(
  evaluasiIndikatorSection2Skilas(allNormal),
  false,
  "Seluruh indikator normal harus menghasilkan Tidak Wajib Rujuk (false)",
);

// 3b. Pengecualian pada Tes Bisik: "Tidak Dapat Dilakukan" bersifat netral & diabaikan
const neutralTesBisik = {
  ...allNormal,
  gangguan_pendengaran_tes_bisik: "Tidak Dapat Dilakukan" as const,
};
assert.equal(
  evaluasiIndikatorSection2Skilas(neutralTesBisik),
  false,
  "Opsi 'Tidak Dapat Dilakukan' pada Tes Bisik bersifat netral dan tidak boleh memicu Wajib Rujuk",
);

console.log("✓ Test 3 Passed: Logika kondisi Tidak Wajib Rujuk dan pengecualian Tes Bisik bekerja sesuai spesifikasi");

// ─── Test 4: Section 2 — Logika Kondisi Wajib Rujuk (Merah) ────────────────────
console.log("Test 4: Section 2 — Logika Kondisi Wajib Rujuk (Merah)");

// 4a. Sasaran menjawab "Tidak" pada salah satu Indikator Kemampuan/Fungsional
assert.equal(
  evaluasiIndikatorSection2Skilas({
    ...allNormal,
    orientasi_waktu_tempat: "Tidak",
  }),
  true,
  "orientasi_waktu_tempat 'Tidak' memicu Wajib Rujuk",
);

assert.equal(
  evaluasiIndikatorSection2Skilas({
    ...allNormal,
    mengulang_ketiga_kata: "Tidak",
  }),
  true,
  "mengulang_ketiga_kata 'Tidak' memicu Wajib Rujuk",
);

assert.equal(
  evaluasiIndikatorSection2Skilas({
    ...allNormal,
    tes_berdiri_kursi: "Tidak",
  }),
  true,
  "tes_berdiri_kursi 'Tidak' memicu Wajib Rujuk",
);

assert.equal(
  evaluasiIndikatorSection2Skilas({
    ...allNormal,
    tes_melihat: "Tidak",
  }),
  true,
  "tes_melihat 'Tidak' memicu Wajib Rujuk",
);

// 4b. Sasaran menjawab "Ya" pada salah satu Indikator Gejala & Risiko
assert.equal(
  evaluasiIndikatorSection2Skilas({
    ...allNormal,
    bb_berkurang_3kg: "Ya",
  }),
  true,
  "bb_berkurang_3kg 'Ya' memicu Wajib Rujuk",
);

assert.equal(
  evaluasiIndikatorSection2Skilas({
    ...allNormal,
    hilang_nafsu_makan: "Ya",
  }),
  true,
  "hilang_nafsu_makan 'Ya' memicu Wajib Rujuk",
);

assert.equal(
  evaluasiIndikatorSection2Skilas({
    ...allNormal,
    lila_kurang_21cm: "Ya",
  }),
  true,
  "lila_kurang_21cm 'Ya' memicu Wajib Rujuk",
);

assert.equal(
  evaluasiIndikatorSection2Skilas({
    ...allNormal,
    masalah_pada_mata: "Ya",
  }),
  true,
  "masalah_pada_mata 'Ya' memicu Wajib Rujuk",
);

assert.equal(
  evaluasiIndikatorSection2Skilas({
    ...allNormal,
    gangguan_pendengaran_tes_bisik: "Ya",
  }),
  true,
  "gangguan_pendengaran_tes_bisik 'Ya' memicu Wajib Rujuk",
);

assert.equal(
  evaluasiIndikatorSection2Skilas({
    ...allNormal,
    perasaan_sedih_tertekan: "Ya",
  }),
  true,
  "perasaan_sedih_tertekan 'Ya' memicu Wajib Rujuk",
);

assert.equal(
  evaluasiIndikatorSection2Skilas({
    ...allNormal,
    sedikit_minat_kesenangan: "Ya",
  }),
  true,
  "sedikit_minat_kesenangan 'Ya' memicu Wajib Rujuk",
);

console.log("✓ Test 4 Passed: 1 indikator bermasalah memicu Wajib Rujuk (Merah) secara presisi");

// ─── Test 5: Section 2 — Zod Schema Validation ─────────────────────────────────
console.log("Test 5: Section 2 — Zod Schema Validation");

const parsedS2 = section2SkilasSchema.parse(allNormal);
assert.equal(parsedS2.orientasi_waktu_tempat, "Ya");
assert.equal(parsedS2.gangguan_pendengaran_tes_bisik, "Tidak");

// Nilai yang tidak valid ditolak Zod
assert.throws(() => {
  section2SkilasSchema.parse({
    orientasi_waktu_tempat: "Mungkin" as never,
  });
});

console.log("✓ Test 5 Passed: Zod schema Section 2 tervalidasi");

// ─── Test 6: Section 3 — Edukasi dan Rujuk ─────────────────────────────────────
console.log("Test 6: Section 3 — Edukasi dan Rujuk");

// 6a. Edukasi "Ya" dengan catatan edukasi
const s3Ya = section3SkilasSchema.parse({
  edukasi: "Ya",
  keterangan_edukasi: "Berikan edukasi gizi seimbang dan aktivitas fisik ringan",
  rujuk: "Tidak",
  keterangan_rujuk: "Kondisi fisik lansia prima",
});
assert.equal(s3Ya.edukasi, "Ya");
assert.equal(s3Ya.keterangan_edukasi, "Berikan edukasi gizi seimbang dan aktivitas fisik ringan");
assert.equal(s3Ya.rujuk, "Tidak");
assert.equal(s3Ya.keterangan_rujuk, "Kondisi fisik lansia prima");

// 6b. Edukasi "Tidak" dengan alasan mengapa tidak diberikan edukasi
const s3Tidak = section3SkilasSchema.parse({
  edukasi: "Tidak",
  keterangan_edukasi: "Sasaran terburu-buru pulang",
  rujuk: "Ya",
  keterangan_rujuk: "Dirujuk ke Puskesmas untuk pemeriksaan kognitif lanjut",
});
assert.equal(s3Tidak.edukasi, "Tidak");
assert.equal(s3Tidak.keterangan_edukasi, "Sasaran terburu-buru pulang");
assert.equal(s3Tidak.rujuk, "Ya");
assert.equal(s3Tidak.keterangan_rujuk, "Dirujuk ke Puskesmas untuk pemeriksaan kognitif lanjut");

console.log("✓ Test 6 Passed: Section 3 Edukasi dan Rujuk tervalidasi");

// ─── Test 7: Full Form SKILAS Combined Payload Validation ─────────────────────
console.log("Test 7: Full Form SKILAS Combined Payload Validation");

const fullPayload = formSkilasFullSchema.parse({
  usia_snapshot: 68,
  no_hp: "081234567890",
  waktu_ke_posyandu: today.toISOString().slice(0, 10),
  ...allNormal,
  edukasi: "Ya",
  keterangan_edukasi: "Edukasi pola hidup lansia sehat",
  rujuk: "Tidak",
  keterangan_rujuk: "",
});

assert.equal(fullPayload.usia_snapshot, 68);
assert.equal(fullPayload.no_hp, "081234567890");
assert.ok(fullPayload.waktu_ke_posyandu instanceof Date);
assert.equal(fullPayload.orientasi_waktu_tempat, "Ya");
assert.equal(fullPayload.edukasi, "Ya");

console.log("✓ Test 7 Passed: Full payload Form SKILAS tervalidasi lengkap");

console.log("\n=== ALL K3 SKILAS TESTS PASSED SUCCESSFULLY! ===");
