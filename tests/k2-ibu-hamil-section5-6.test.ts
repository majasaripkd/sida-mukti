import assert from "node:assert/strict";
import {
  section5Schema,
  section6Schema,
  evaluasiKriteriaEdukasiKelasIbu,
  YA_TIDAK_OPTIONS,
} from "../src/lib/validations/k2-ibu-hamil";

console.log("=== Running Tests: K2 Ibu Hamil Section 5 & Section 6 ===");

// ─── Test 1: Constants Check ───────────────────────────────────────────────────
console.log("Test 1: Constants Check");
assert.deepEqual(YA_TIDAK_OPTIONS, ["Ya", "Tidak"]);
console.log("✓ Test 1 Passed");

// ─── Test 2: Section 5 Schema Validation ───────────────────────────────────────
console.log("Test 2: Section 5 Schema Validation");

// Valid payload: Ya
const validS5Ya = section5Schema.parse({
  mengikuti_kelas_ibu: "Ya",
});
assert.equal(validS5Ya.mengikuti_kelas_ibu, "Ya");

// Valid payload: Tidak
const validS5Tidak = section5Schema.parse({
  mengikuti_kelas_ibu: "Tidak",
});
assert.equal(validS5Tidak.mengikuti_kelas_ibu, "Tidak");

// Valid empty payload (optional)
const validS5Empty = section5Schema.parse({});
assert.equal(validS5Empty.mengikuti_kelas_ibu, undefined);

// Valid null payload
const validS5Null = section5Schema.parse({
  mengikuti_kelas_ibu: null,
});
assert.equal(validS5Null.mengikuti_kelas_ibu, null);

// Invalid value rejected
assert.throws(() => {
  section5Schema.parse({ mengikuti_kelas_ibu: "Mungkin" });
});
console.log("✓ Test 2 Passed");

// ─── Test 3: Section 5 Helper Evaluation (Pemicu Edukasi) ──────────────────────
console.log("Test 3: Section 5 Helper Evaluation (Pemicu Edukasi)");
// "Jika Tidak mengikuti kelas ibu hamil, berikan edukasi"
assert.equal(
  evaluasiKriteriaEdukasiKelasIbu({ mengikuti_kelas_ibu: "Tidak" }),
  true,
);
assert.equal(
  evaluasiKriteriaEdukasiKelasIbu({ mengikuti_kelas_ibu: "Ya" }),
  false,
);
assert.equal(
  evaluasiKriteriaEdukasiKelasIbu({ mengikuti_kelas_ibu: null }),
  false,
);
assert.equal(
  evaluasiKriteriaEdukasiKelasIbu({}),
  false,
);
console.log("✓ Test 3 Passed");

// ─── Test 4: Section 6 Schema Validation ───────────────────────────────────────
console.log("Test 4: Section 6 Schema Validation");

// Valid payload: Edukasi Ya, Rujuk Ya
const validS6BothYa = section6Schema.parse({
  edukasi: "Ya",
  keterangan_edukasi: "Edukasi nutrisi 1000 HPK dan tanda bahaya kehamilan",
  rujuk: "Ya",
  keterangan_rujuk: "Rujuk ke RSUD untuk penanganan KEK dan anemia",
});
assert.equal(validS6BothYa.edukasi, "Ya");
assert.equal(
  validS6BothYa.keterangan_edukasi,
  "Edukasi nutrisi 1000 HPK dan tanda bahaya kehamilan",
);
assert.equal(validS6BothYa.rujuk, "Ya");
assert.equal(
  validS6BothYa.keterangan_rujuk,
  "Rujuk ke RSUD untuk penanganan KEK dan anemia",
);

// Valid payload: Edukasi Tidak, Rujuk Tidak (keterangan_rujuk opsional)
const validS6BothTidak = section6Schema.parse({
  edukasi: "Tidak",
  keterangan_edukasi: "Sasaran menolak karena terburu-buru",
  rujuk: "Tidak",
});
assert.equal(validS6BothTidak.edukasi, "Tidak");
assert.equal(
  validS6BothTidak.keterangan_edukasi,
  "Sasaran menolak karena terburu-buru",
);
assert.equal(validS6BothTidak.rujuk, "Tidak");
assert.equal(validS6BothTidak.keterangan_rujuk, undefined);

// Valid payload: Rujuk Tidak with optional alasan/keterangan
const validS6TidakWithAlasan = section6Schema.parse({
  edukasi: "Ya",
  deskripsi_edukasi: "Materi tanda persalinan",
  rujuk: "Tidak",
  deskripsi_rujuk: "Kondisi ibu dan janin sehat sesuai kurva KIA",
});
assert.equal(validS6TidakWithAlasan.edukasi, "Ya");
assert.equal(validS6TidakWithAlasan.deskripsi_edukasi, "Materi tanda persalinan");
assert.equal(validS6TidakWithAlasan.rujuk, "Tidak");
assert.equal(
  validS6TidakWithAlasan.deskripsi_rujuk,
  "Kondisi ibu dan janin sehat sesuai kurva KIA",
);

// Valid empty payload (optional)
const validS6Empty = section6Schema.parse({});
assert.equal(validS6Empty.edukasi, undefined);
assert.equal(validS6Empty.rujuk, undefined);

// Invalid edukasi option rejected
assert.throws(() => {
  section6Schema.parse({ edukasi: "Belum" });
});

// Invalid rujuk option rejected
assert.throws(() => {
  section6Schema.parse({ rujuk: "Mungkin" });
});

console.log("✓ Test 4 Passed");

console.log("=== All Section 5 & Section 6 Tests Passed Successfully ===");
