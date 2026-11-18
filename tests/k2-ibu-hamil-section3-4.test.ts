import assert from "node:assert/strict";
import {
  section3Schema,
  section4Schema,
  evaluasiIndikatorSection3IbuHamil,
  evaluasiKriteriaEdukasiTtd,
  evaluasiKriteriaEdukasiPmt,
  YA_TIDAK_OPTIONS,
  KONSUMSI_OPTIONS,
} from "../src/lib/validations/k2-ibu-hamil";

console.log("=== Running Tests: K2 Ibu Hamil Section 3 & Section 4 ===");

// ─── Test 1: Section 3 Constants ─────────────────────────────────────────────
console.log("Test 1: Constants");
assert.deepEqual(YA_TIDAK_OPTIONS, ["Ya", "Tidak"]);
assert.deepEqual(KONSUMSI_OPTIONS, ["Setiap Hari", "Tidak"]);
console.log("✓ Test 1 Passed");

// ─── Test 2: Section 3 Schema Validation ─────────────────────────────────────
console.log("Test 2: Section 3 Schema Validation");
// Valid full payload
const validS3Full = section3Schema.parse({
  batuk_terus_menerus: "Ya",
  demam_lebih_2_minggu: "Tidak",
  bb_tidak_naik_turun_2_bulan: "Ya",
  kontak_erat_tbc: "Tidak",
});
assert.equal(validS3Full.batuk_terus_menerus, "Ya");
assert.equal(validS3Full.demam_lebih_2_minggu, "Tidak");

// Valid empty/null payload (optional)
const validS3Empty = section3Schema.parse({});
assert.equal(validS3Empty.batuk_terus_menerus, undefined);

// Invalid value rejected
assert.throws(() => {
  section3Schema.parse({ batuk_terus_menerus: "Mungkin" });
});
console.log("✓ Test 2 Passed");

// ─── Test 3: Section 3 Multi-parameter Logic (Indikator Rujukan / TBC) ────────
console.log("Test 3: Section 3 Indikator Multi-parameter Logic");
// 0 gejala -> false
assert.equal(
  evaluasiIndikatorSection3IbuHamil({
    batuk_terus_menerus: "Tidak",
    demam_lebih_2_minggu: "Tidak",
    bb_tidak_naik_turun_2_bulan: "Tidak",
    kontak_erat_tbc: "Tidak",
  }),
  false,
);

// 1 gejala -> false
assert.equal(
  evaluasiIndikatorSection3IbuHamil({
    batuk_terus_menerus: "Ya",
    demam_lebih_2_minggu: "Tidak",
    bb_tidak_naik_turun_2_bulan: "Tidak",
    kontak_erat_tbc: "Tidak",
  }),
  false,
);
assert.equal(
  evaluasiIndikatorSection3IbuHamil({
    batuk_terus_menerus: "Tidak",
    demam_lebih_2_minggu: "Ya",
    bb_tidak_naik_turun_2_bulan: "Tidak",
    kontak_erat_tbc: "Tidak",
  }),
  false,
);

// 2 gejala -> true (Wajib Rujuk / TBC Positif)
assert.equal(
  evaluasiIndikatorSection3IbuHamil({
    batuk_terus_menerus: "Ya",
    demam_lebih_2_minggu: "Ya",
    bb_tidak_naik_turun_2_bulan: "Tidak",
    kontak_erat_tbc: "Tidak",
  }),
  true,
);
assert.equal(
  evaluasiIndikatorSection3IbuHamil({
    batuk_terus_menerus: "Tidak",
    demam_lebih_2_minggu: "Tidak",
    bb_tidak_naik_turun_2_bulan: "Ya",
    kontak_erat_tbc: "Ya",
  }),
  true,
);

// 3 gejala -> true
assert.equal(
  evaluasiIndikatorSection3IbuHamil({
    batuk_terus_menerus: "Ya",
    demam_lebih_2_minggu: "Ya",
    bb_tidak_naik_turun_2_bulan: "Ya",
    kontak_erat_tbc: "Tidak",
  }),
  true,
);

// 4 gejala -> true
assert.equal(
  evaluasiIndikatorSection3IbuHamil({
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
// Valid TTD & PMT
const validS4 = section4Schema.parse({
  ibu_hamil_mendapatkan_ttd: "Ya",
  jumlah_tablet_ttd: 30,
  ibu_hamil_konsumsi_ttd: "Setiap Hari",
  ibu_hamil_mendapatkan_pmt: "Ya",
  komposisi_jumlah_porsi_pmt: "Biskuit 3 keping / hari",
  ibu_hamil_konsumsi_pmt: "Setiap Hari",
});
assert.equal(validS4.jumlah_tablet_ttd, 30);
assert.equal(validS4.ibu_hamil_konsumsi_ttd, "Setiap Hari");
assert.equal(validS4.komposisi_jumlah_porsi_pmt, "Biskuit 3 keping / hari");

// Invalid tablet count (negative)
assert.throws(() => {
  section4Schema.parse({
    ibu_hamil_mendapatkan_ttd: "Ya",
    jumlah_tablet_ttd: -5,
  });
});

// Invalid option
assert.throws(() => {
  section4Schema.parse({
    ibu_hamil_konsumsi_ttd: "Kadang-kadang",
  });
});
console.log("✓ Test 4 Passed");

// ─── Test 5: Section 4 Logic (Edukasi TTD & PMT) ──────────────────────────────
console.log("Test 5: Section 4 Edukasi Triggers");
// Sasaran tidak mendapatkan TTD -> pemicu edukasi = true
assert.equal(
  evaluasiKriteriaEdukasiTtd({
    ibu_hamil_mendapatkan_ttd: "Tidak",
    ibu_hamil_konsumsi_ttd: null,
  }),
  true,
);

// Sasaran mendapatkan TTD tapi konsumsi Tidak -> pemicu edukasi = true
assert.equal(
  evaluasiKriteriaEdukasiTtd({
    ibu_hamil_mendapatkan_ttd: "Ya",
    ibu_hamil_konsumsi_ttd: "Tidak",
  }),
  true,
);

// Sasaran mendapatkan TTD dan konsumsi Setiap Hari -> pemicu edukasi = false
assert.equal(
  evaluasiKriteriaEdukasiTtd({
    ibu_hamil_mendapatkan_ttd: "Ya",
    ibu_hamil_konsumsi_ttd: "Setiap Hari",
  }),
  false,
);

// PMT konsumsi Tidak -> pemicu edukasi = true
assert.equal(
  evaluasiKriteriaEdukasiPmt({
    ibu_hamil_konsumsi_pmt: "Tidak",
  }),
  true,
);

// PMT konsumsi Setiap Hari -> pemicu edukasi = false
assert.equal(
  evaluasiKriteriaEdukasiPmt({
    ibu_hamil_konsumsi_pmt: "Setiap Hari",
  }),
  false,
);
console.log("✓ Test 5 Passed");

console.log("=== All Tests Passed Successfully ===");
