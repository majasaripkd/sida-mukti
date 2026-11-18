import assert from "node:assert/strict";
import {
  YA_TIDAK_OPTIONS,
  section3Schema,
  evaluasiIndikatorSection3IbuNifasMenyusui,
  section4Schema,
  evaluasiKriteriaEdukasiSection4IbuNifasMenyusui,
  section5Schema,
  formIbuNifasMenyusuiFullSchema,
} from "../src/lib/validations/k2-ibu-nifas-menyusui";

console.log("=== Running Tests: K2 Ibu Nifas/Menyusui Section 3, 4, 5 ===");

// ─── Test 1: Constants ───────────────────────────────────────────────────────
console.log("Test 1: YA_TIDAK_OPTIONS Constants");
assert.deepEqual(YA_TIDAK_OPTIONS, ["Ya", "Tidak"]);
console.log("✓ Test 1 Passed");

// ─── Test 2: Section 3 Schema Validation (Gejala TBC) ────────────────────────
console.log("Test 2: Section 3 Schema Validation");

// 2a. Payload lengkap valid
const validS3Full = section3Schema.parse({
  batuk_terus_menerus: "Ya",
  demam_lebih_2_minggu: "Tidak",
  bb_tidak_naik_turun_2_bulan: "Ya",
  kontak_erat_tbc: "Tidak",
});
assert.equal(validS3Full.batuk_terus_menerus, "Ya");
assert.equal(validS3Full.demam_lebih_2_minggu, "Tidak");
assert.equal(validS3Full.bb_tidak_naik_turun_2_bulan, "Ya");
assert.equal(validS3Full.kontak_erat_tbc, "Tidak");

// 2b. Payload kosong (field opsional)
const validS3Empty = section3Schema.parse({});
assert.equal(validS3Empty.batuk_terus_menerus, undefined);

// 2c. Nilai enum tidak valid ditolak
assert.throws(() => {
  section3Schema.parse({ batuk_terus_menerus: "Mungkin" });
});
assert.throws(() => {
  section3Schema.parse({ kontak_erat_tbc: "Pernah" });
});
console.log("✓ Test 2 Passed");

// ─── Test 3: Section 3 Indikator Rujukan Otomatis ─────────────────────────────
console.log("Test 3: Section 3 Indikator Rujukan Otomatis (≥ 2 gejala = Merah)");

// 3a. Kosong / undefined -> false (Hijau / Tidak Wajib Rujuk)
assert.equal(evaluasiIndikatorSection3IbuNifasMenyusui({}), false);

// 3b. 0 gejala "Ya" -> false
assert.equal(
  evaluasiIndikatorSection3IbuNifasMenyusui({
    batuk_terus_menerus: "Tidak",
    demam_lebih_2_minggu: "Tidak",
    bb_tidak_naik_turun_2_bulan: "Tidak",
    kontak_erat_tbc: "Tidak",
  }),
  false,
);

// 3c. 1 gejala "Ya" -> false
assert.equal(
  evaluasiIndikatorSection3IbuNifasMenyusui({
    batuk_terus_menerus: "Ya",
    demam_lebih_2_minggu: "Tidak",
    bb_tidak_naik_turun_2_bulan: "Tidak",
    kontak_erat_tbc: "Tidak",
  }),
  false,
);
assert.equal(
  evaluasiIndikatorSection3IbuNifasMenyusui({
    batuk_terus_menerus: "Tidak",
    demam_lebih_2_minggu: "Tidak",
    bb_tidak_naik_turun_2_bulan: "Tidak",
    kontak_erat_tbc: "Ya",
  }),
  false,
);

// 3d. Tepat 2 gejala "Ya" -> true (Merah / Wajib Rujuk!)
assert.equal(
  evaluasiIndikatorSection3IbuNifasMenyusui({
    batuk_terus_menerus: "Ya",
    demam_lebih_2_minggu: "Ya",
    bb_tidak_naik_turun_2_bulan: "Tidak",
    kontak_erat_tbc: "Tidak",
  }),
  true,
);
assert.equal(
  evaluasiIndikatorSection3IbuNifasMenyusui({
    batuk_terus_menerus: "Tidak",
    demam_lebih_2_minggu: "Ya",
    bb_tidak_naik_turun_2_bulan: "Tidak",
    kontak_erat_tbc: "Ya",
  }),
  true,
);

// 3e. 3 gejala "Ya" -> true (Merah / Wajib Rujuk!)
assert.equal(
  evaluasiIndikatorSection3IbuNifasMenyusui({
    batuk_terus_menerus: "Ya",
    demam_lebih_2_minggu: "Ya",
    bb_tidak_naik_turun_2_bulan: "Ya",
    kontak_erat_tbc: "Tidak",
  }),
  true,
);

// 3f. 4 gejala "Ya" -> true (Merah / Wajib Rujuk!)
assert.equal(
  evaluasiIndikatorSection3IbuNifasMenyusui({
    batuk_terus_menerus: "Ya",
    demam_lebih_2_minggu: "Ya",
    bb_tidak_naik_turun_2_bulan: "Ya",
    kontak_erat_tbc: "Ya",
  }),
  true,
);
console.log("✓ Test 3 Passed");

// ─── Test 4: Section 4 Schema Validation ─────────────────────────────────────
console.log("Test 4: Section 4 Schema Validation");

// 4a. Payload lengkap valid
const validS4Full = section4Schema.parse({
  ibu_nifas_dapat_vit_a: "Ya",
  jumlah_kapsul_vit_a: 2,
  konsumsi_vit_a: "Ya",
  menyusui: "Ya",
  kb_pasca_persalinan: "Tidak",
});
assert.equal(validS4Full.ibu_nifas_dapat_vit_a, "Ya");
assert.equal(validS4Full.jumlah_kapsul_vit_a, 2);
assert.equal(validS4Full.konsumsi_vit_a, "Ya");
assert.equal(validS4Full.menyusui, "Ya");
assert.equal(validS4Full.kb_pasca_persalinan, "Tidak");

// 4b. Payload kosong valid
const validS4Empty = section4Schema.parse({});
assert.equal(validS4Empty.ibu_nifas_dapat_vit_a, undefined);

// 4c. Jumlah kapsul negatif atau 0 ditolak
assert.throws(() => {
  section4Schema.parse({ jumlah_kapsul_vit_a: 0 });
});
assert.throws(() => {
  section4Schema.parse({ jumlah_kapsul_vit_a: -1 });
});
// 4d. Nilai non-integer untuk kapsul ditolak
assert.throws(() => {
  section4Schema.parse({ jumlah_kapsul_vit_a: 1.5 });
});
console.log("✓ Test 4 Passed");

// ─── Test 5: Section 4 Kriteria Pemicu Edukasi & Logika Sistem ─────────────────
console.log("Test 5: Section 4 Kriteria Pemicu Edukasi");

// 5a. Ibu Menyusui: Evaluasi konsumsi Vitamin A secara setara dan nyata (tanpa bypass)
// Menjawab "Tidak" pada penerimaan Vitamin A (Menyusui = "Ya", KB = "Tidak") -> true
assert.equal(
  evaluasiKriteriaEdukasiSection4IbuNifasMenyusui({
    statusMedis: "Ibu Menyusui",
    ibu_nifas_dapat_vit_a: "Tidak",
    konsumsi_vit_a: null,
    menyusui: "Ya",
    kb_pasca_persalinan: "Tidak",
  }),
  true,
);

// Ibu Menyusui: menerima Vitamin A ("Ya"), tetapi konsumsi "Tidak" -> true
assert.equal(
  evaluasiKriteriaEdukasiSection4IbuNifasMenyusui({
    statusMedis: "Ibu Menyusui",
    ibu_nifas_dapat_vit_a: "Ya",
    konsumsi_vit_a: "Tidak",
    menyusui: "Ya",
    kb_pasca_persalinan: "Tidak",
  }),
  true,
);

// Ibu Menyusui: menerima Vitamin A ("Ya") DAN konsumsi "Ya" -> false (karena konsumsi Vit A)
assert.equal(
  evaluasiKriteriaEdukasiSection4IbuNifasMenyusui({
    statusMedis: "Ibu Menyusui",
    ibu_nifas_dapat_vit_a: "Ya",
    konsumsi_vit_a: "Ya",
    menyusui: "Ya",
    kb_pasca_persalinan: "Tidak",
  }),
  false,
);

// Ibu Menyusui: jika KB = "Ya" -> false
assert.equal(
  evaluasiKriteriaEdukasiSection4IbuNifasMenyusui({
    statusMedis: "Ibu Menyusui",
    ibu_nifas_dapat_vit_a: "Tidak",
    menyusui: "Ya",
    kb_pasca_persalinan: "Ya",
  }),
  false,
);

// Ibu Menyusui: jika Menyusui = "Tidak" -> false
assert.equal(
  evaluasiKriteriaEdukasiSection4IbuNifasMenyusui({
    statusMedis: "Ibu Menyusui",
    ibu_nifas_dapat_vit_a: "Tidak",
    menyusui: "Tidak",
    kb_pasca_persalinan: "Tidak",
  }),
  false,
);

// Ibu Menyusui: jika belum diisi (null) -> false (tanpa bypass otomatis)
assert.equal(
  evaluasiKriteriaEdukasiSection4IbuNifasMenyusui({
    statusMedis: "Ibu Menyusui",
    ibu_nifas_dapat_vit_a: null,
    konsumsi_vit_a: null,
    menyusui: "Ya",
    kb_pasca_persalinan: "Tidak",
  }),
  false,
);

// 5b. Ibu Nifas: Evaluasi konsumsi Vitamin A
// Evaluasi langsung jawaban "Tidak" dari penerimaan Vit A -> true
assert.equal(
  evaluasiKriteriaEdukasiSection4IbuNifasMenyusui({
    statusMedis: "Ibu Nifas",
    ibu_nifas_dapat_vit_a: "Tidak",
    konsumsi_vit_a: null,
    menyusui: "Ya",
    kb_pasca_persalinan: "Tidak",
  }),
  true,
);

// Ibu Nifas: menerima Vitamin A ("Ya"), tetapi konsumsi "Tidak" -> true
assert.equal(
  evaluasiKriteriaEdukasiSection4IbuNifasMenyusui({
    statusMedis: "Ibu Nifas",
    ibu_nifas_dapat_vit_a: "Ya",
    konsumsi_vit_a: "Tidak",
    menyusui: "Ya",
    kb_pasca_persalinan: "Tidak",
  }),
  true,
);

// Ibu Nifas: menerima Vitamin A ("Ya") DAN konsumsi "Ya" -> false (karena konsumsi Vit A)
assert.equal(
  evaluasiKriteriaEdukasiSection4IbuNifasMenyusui({
    statusMedis: "Ibu Nifas",
    ibu_nifas_dapat_vit_a: "Ya",
    konsumsi_vit_a: "Ya",
    menyusui: "Ya",
    kb_pasca_persalinan: "Tidak",
  }),
  false,
);

// Ibu Nifas: tidak konsumsi Vit A, Menyusui = "Ya", tetapi KB = "Ya" -> false
assert.equal(
  evaluasiKriteriaEdukasiSection4IbuNifasMenyusui({
    statusMedis: "Ibu Nifas",
    ibu_nifas_dapat_vit_a: "Tidak",
    menyusui: "Ya",
    kb_pasca_persalinan: "Ya",
  }),
  false,
);

// Ibu Nifas: mendapatkan Vitamin A "Tidak", konsumsi Vitamin A "Tidak" -> true
assert.equal(
  evaluasiKriteriaEdukasiSection4IbuNifasMenyusui({
    statusMedis: "Ibu Nifas",
    ibu_nifas_dapat_vit_a: "Tidak",
    konsumsi_vit_a: "Tidak",
    menyusui: "Ya",
    kb_pasca_persalinan: "Tidak",
  }),
  true,
);

// Ibu Nifas: mendapatkan Vitamin A "Tidak", tetapi konsumsi Vitamin A "Ya" -> false
assert.equal(
  evaluasiKriteriaEdukasiSection4IbuNifasMenyusui({
    statusMedis: "Ibu Nifas",
    ibu_nifas_dapat_vit_a: "Tidak",
    konsumsi_vit_a: "Ya",
    menyusui: "Ya",
    kb_pasca_persalinan: "Tidak",
  }),
  false,
);
console.log("✓ Test 5 Passed");

// ─── Test 6: Section 5 Schema Validation ─────────────────────────────────────
console.log("Test 6: Section 5 Schema Validation (Edukasi & Rujuk)");

// 6a. Payload lengkap valid
const validS5Full = section5Schema.parse({
  edukasi: "Ya",
  keterangan_edukasi: "Edukasi gizi ibu nifas dan pemakaian KB pasca salin.",
  rujuk: "Tidak",
  keterangan_rujuk: "Sasaran sehat tanpa komplikasi.",
});
assert.equal(validS5Full.edukasi, "Ya");
assert.equal(validS5Full.keterangan_edukasi, "Edukasi gizi ibu nifas dan pemakaian KB pasca salin.");
assert.equal(validS5Full.rujuk, "Tidak");
assert.equal(validS5Full.keterangan_rujuk, "Sasaran sehat tanpa komplikasi.");

// 6b. Payload kosong valid
const validS5Empty = section5Schema.parse({});
assert.equal(validS5Empty.edukasi, undefined);
assert.equal(validS5Empty.rujuk, undefined);

// 6c. Enum tidak valid ditolak
assert.throws(() => {
  section5Schema.parse({ edukasi: "Mungkin" });
});
assert.throws(() => {
  section5Schema.parse({ rujuk: "Perlu" });
});
console.log("✓ Test 6 Passed");

// ─── Test 7: Full Combined Schema Validation ─────────────────────────────────
console.log("Test 7: Full Combined Schema Validation");

const validFull = formIbuNifasMenyusuiFullSchema.parse({
  // Identitas Snapshot & Data 1x
  usia: 28,
  nama_pasangan: "Budi Santoso",
  no_hp: "081234567890",
  anak_ke: 2,
  tempat_bersalin: "RSUD Sehat",
  cara_persalinan: "Normal",
  bb_sebelum_hamil: 52.5,
  tb_sebelum_hamil: 160.0,
  tanggal_bersalin: "2026-08-01",
  // Section 1
  waktu_ke_posyandu: new Date().toISOString().slice(0, 10),
  // Section 2
  berat_badan: 55.0,
  sesuai_kurva_bb: "Ya",
  lila: 25.0,
  kek: "≥ 23.5 cm",
  sistole: 110,
  diastole: 70,
  sesuai_kurva_sistole_diastole: "Ya",
  // Section 3
  batuk_terus_menerus: "Tidak",
  demam_lebih_2_minggu: "Tidak",
  bb_tidak_naik_turun_2_bulan: "Tidak",
  kontak_erat_tbc: "Tidak",
  // Section 4
  ibu_nifas_dapat_vit_a: "Ya",
  jumlah_kapsul_vit_a: 2,
  konsumsi_vit_a: "Ya",
  menyusui: "Ya",
  kb_pasca_persalinan: "Ya",
  // Section 5
  edukasi: "Ya",
  keterangan_edukasi: "Penyuluhan ASI eksklusif dan perawatan tali pusat.",
  rujuk: "Tidak",
  keterangan_rujuk: "Kondisi stabil.",
});

assert.equal(validFull.usia, 28);
assert.equal(validFull.batuk_terus_menerus, "Tidak");
assert.equal(validFull.ibu_nifas_dapat_vit_a, "Ya");
assert.equal(validFull.edukasi, "Ya");
assert.equal(validFull.rujuk, "Tidak");
console.log("✓ Test 7 Passed");

console.log("=== All Tests Passed Successfully ===");
