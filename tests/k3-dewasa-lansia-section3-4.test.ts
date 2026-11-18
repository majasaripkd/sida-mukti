import assert from "node:assert/strict";
import {
  TEKANAN_DARAH_KLASIFIKASI_K3_OPTIONS,
  GULA_DARAH_K3_OPTIONS,
  TES_FUNGSI_INDERA_K3_OPTIONS,
  klasifikasiTekananDarahK3,
  evaluasiIndikatorSection3DewasaLansia,
  section3DewasaLansiaSchema,
  section4DewasaLansiaSchema,
} from "../src/lib/validations/k3-dewasa-lansia";

console.log("=== Running Tests: K3 Dewasa/Lansia Section 3 & Section 4 ===");

// ─── Test 1: Konstanta Opsi Choice Chips Section 3 ───────────────────────────
console.log("Test 1: Konstanta Opsi Choice Chips Section 3");
assert.deepEqual(TEKANAN_DARAH_KLASIFIKASI_K3_OPTIONS, [
  "Rendah (R)",
  "Normal (N)",
  "Tinggi (T)",
]);
assert.deepEqual(GULA_DARAH_K3_OPTIONS, [
  "Rendah (R)",
  "Normal (N)",
  "Tinggi (T)",
]);
console.log("✓ Test 1 Passed: Opsi Tekanan Darah dan Gula Darah sesuai dokumen sumber");

// ─── Test 2: Konstanta Opsi Choice Chips Section 4 ───────────────────────────
console.log("Test 2: Konstanta Opsi Choice Chips Section 4");
assert.deepEqual(TES_FUNGSI_INDERA_K3_OPTIONS, ["Normal", "Gangguan"]);
console.log("✓ Test 2 Passed: Opsi Tes Fungsi Indera sesuai dokumen sumber");

// ─── Test 3: Klasifikasi Tekanan Darah — Input Kosong / Tidak Valid ──────────
console.log("Test 3: Klasifikasi Tekanan Darah — Input Kosong / Tidak Valid");

// Null/undefined input -> null
assert.equal(klasifikasiTekananDarahK3(null, 80), null);
assert.equal(klasifikasiTekananDarahK3(120, null), null);
assert.equal(klasifikasiTekananDarahK3(null, null), null);
assert.equal(klasifikasiTekananDarahK3(undefined, 80), null);
assert.equal(klasifikasiTekananDarahK3(120, undefined), null);

// String kosong -> null
assert.equal(klasifikasiTekananDarahK3("", "80"), null);
assert.equal(klasifikasiTekananDarahK3("120", ""), null);
assert.equal(klasifikasiTekananDarahK3("", ""), null);

console.log("✓ Test 3 Passed: Input kosong/null mengembalikan null");

// ─── Test 4: Klasifikasi Tekanan Darah — Normal ──────────────────────────────
console.log("Test 4: Klasifikasi Tekanan Darah — Normal (N)");

// Normal (N): Sistole 100–139 DAN Diastole 60–89 mmHg
assert.equal(klasifikasiTekananDarahK3(100, 60), "Normal (N)");
assert.equal(klasifikasiTekananDarahK3(120, 80), "Normal (N)");
assert.equal(klasifikasiTekananDarahK3(110, 75), "Normal (N)");
assert.equal(klasifikasiTekananDarahK3(139, 89), "Normal (N)");
assert.equal(klasifikasiTekananDarahK3(100, 70), "Normal (N)");

console.log("✓ Test 4 Passed: Klasifikasi Normal (N) terverifikasi");

// ─── Test 5: Klasifikasi Tekanan Darah — Rendah ──────────────────────────────
console.log("Test 5: Klasifikasi Tekanan Darah — Rendah (R)");

// Rendah (R): Sistole < 100 ATAU Diastole < 60 mmHg
// (tanpa kondisi Tinggi)
assert.equal(klasifikasiTekananDarahK3(95, 60), "Rendah (R)");   // Sistole < 100
assert.equal(klasifikasiTekananDarahK3(89, 59), "Rendah (R)");   // keduanya Rendah
assert.equal(klasifikasiTekananDarahK3(110, 55), "Rendah (R)");  // Diastole < 60
assert.equal(klasifikasiTekananDarahK3(0, 0), "Rendah (R)");     // Sistole dan Diastole 0

console.log("✓ Test 5 Passed: Klasifikasi Rendah (R) terverifikasi");

// ─── Test 6: Klasifikasi Tekanan Darah — Tinggi ──────────────────────────────
console.log("Test 6: Klasifikasi Tekanan Darah — Tinggi (T)");

// Tinggi (T): Sistole >= 140 ATAU Diastole >= 90 mmHg
assert.equal(klasifikasiTekananDarahK3(140, 70), "Tinggi (T)");  // Sistole >= 140
assert.equal(klasifikasiTekananDarahK3(110, 90), "Tinggi (T)");  // Diastole >= 90
assert.equal(klasifikasiTekananDarahK3(150, 95), "Tinggi (T)");  // Keduanya Tinggi
assert.equal(klasifikasiTekananDarahK3(140, 90), "Tinggi (T)");  // Batas bawah Tinggi

console.log("✓ Test 6 Passed: Klasifikasi Tinggi (T) terverifikasi");

// ─── Test 7: Hierarki Risiko Tertinggi (Tinggi > Rendah > Normal) ────────────
console.log("Test 7: Hierarki Risiko Tertinggi — Tinggi (T) > Rendah (R) > Normal (N)");

// Sistole Tinggi (>= 140) DAN Diastole Rendah (< 60): hasilnya Tinggi (T) — hierarki
assert.equal(klasifikasiTekananDarahK3(140, 50), "Tinggi (T)");

// Sistole Rendah (< 100) DAN Diastole Normal (60–89): hasilnya Rendah (R) — hierarki
assert.equal(klasifikasiTekananDarahK3(95, 70), "Rendah (R)");

// Sistole Normal (100–139) DAN Diastole Rendah (< 60): hasilnya Rendah (R) — hierarki
assert.equal(klasifikasiTekananDarahK3(110, 55), "Rendah (R)");

// Sistole Normal (100–139) DAN Diastole Normal (60–89): hasilnya Normal (N)
assert.equal(klasifikasiTekananDarahK3(120, 78), "Normal (N)");

console.log("✓ Test 7 Passed: Hierarki risiko tertinggi Tinggi > Rendah > Normal diimplementasikan dengan benar");

// ─── Test 8: Sanitasi Input String (Koma, Spasi) ─────────────────────────────
console.log("Test 8: Sanitasi Input String");

// Sanitasi pemisah koma
assert.equal(klasifikasiTekananDarahK3("120,5", "75,0"), "Normal (N)");
assert.equal(klasifikasiTekananDarahK3("140,0", "90,0"), "Tinggi (T)");

// Sanitasi spasi/whitespace
assert.equal(klasifikasiTekananDarahK3(" 110 ", " 70 "), "Normal (N)");
assert.equal(klasifikasiTekananDarahK3(" 85 ", " 65 "), "Rendah (R)");

console.log("✓ Test 8 Passed: Sanitasi input string (koma, spasi) berfungsi");

// ─── Test 9: Evaluasi Indikator Rujuk Section 3 ──────────────────────────────
console.log("Test 9: Evaluasi Indikator Rujuk Section 3");

// 9a. Kedua null/undefined -> Tidak Wajib Rujuk (false)
assert.equal(
  evaluasiIndikatorSection3DewasaLansia({}),
  false,
);
assert.equal(
  evaluasiIndikatorSection3DewasaLansia({ tekanan_darah: null, gula_darah: null }),
  false,
);

// 9b. Tekanan Darah Tinggi -> Wajib Rujuk! (true)
assert.equal(
  evaluasiIndikatorSection3DewasaLansia({ tekanan_darah: "Tinggi (T)" }),
  true,
);

// 9c. Gula Darah Tinggi -> Wajib Rujuk! (true)
assert.equal(
  evaluasiIndikatorSection3DewasaLansia({ gula_darah: "Tinggi (T)" }),
  true,
);

// 9d. Keduanya Tinggi -> Wajib Rujuk! (true)
assert.equal(
  evaluasiIndikatorSection3DewasaLansia({
    tekanan_darah: "Tinggi (T)",
    gula_darah: "Tinggi (T)",
  }),
  true,
);

// 9e. Tekanan Darah Normal, Gula Darah Normal -> Tidak Wajib Rujuk (false)
assert.equal(
  evaluasiIndikatorSection3DewasaLansia({
    tekanan_darah: "Normal (N)",
    gula_darah: "Normal (N)",
  }),
  false,
);

// 9f. Tekanan Darah Rendah, Gula Darah Normal -> Tidak Wajib Rujuk (false)
assert.equal(
  evaluasiIndikatorSection3DewasaLansia({
    tekanan_darah: "Rendah (R)",
    gula_darah: "Normal (N)",
  }),
  false,
);

// 9g. Tekanan Darah Normal, Gula Darah Rendah -> Tidak Wajib Rujuk (false)
assert.equal(
  evaluasiIndikatorSection3DewasaLansia({
    tekanan_darah: "Normal (N)",
    gula_darah: "Rendah (R)",
  }),
  false,
);

// 9h. Tekanan Darah Tinggi, Gula Darah Normal -> Wajib Rujuk! (true)
assert.equal(
  evaluasiIndikatorSection3DewasaLansia({
    tekanan_darah: "Tinggi (T)",
    gula_darah: "Normal (N)",
  }),
  true,
);

// 9i. Tekanan Darah Normal, Gula Darah Tinggi -> Wajib Rujuk! (true)
assert.equal(
  evaluasiIndikatorSection3DewasaLansia({
    tekanan_darah: "Normal (N)",
    gula_darah: "Tinggi (T)",
  }),
  true,
);

console.log("✓ Test 9 Passed: Evaluasi Indikator Rujuk Section 3 sesuai aturan dokumen sumber");

// ─── Test 10: Zod Schema Section 3 — Valid Payload ───────────────────────────
console.log("Test 10: Zod Schema Section 3 — Valid Payload");

// 10a. Payload lengkap valid
const validS3Full = section3DewasaLansiaSchema.parse({
  lingkar_perut: 80,
  sistole: 120,
  diastole: 75,
  tekanan_darah: "Normal (N)",
  gula_darah: "Normal (N)",
});
assert.equal(validS3Full.lingkar_perut, 80);
assert.equal(validS3Full.sistole, 120);
assert.equal(validS3Full.diastole, 75);
assert.equal(validS3Full.tekanan_darah, "Normal (N)");
assert.equal(validS3Full.gula_darah, "Normal (N)");

// 10b. Payload kosong (seluruh field opsional/nullable — tidak memblokir submit)
const validS3Empty = section3DewasaLansiaSchema.parse({});
assert.equal(validS3Empty.lingkar_perut, undefined);
assert.equal(validS3Empty.sistole, undefined);
assert.equal(validS3Empty.diastole, undefined);
assert.equal(validS3Empty.tekanan_darah, undefined);
assert.equal(validS3Empty.gula_darah, undefined);

// 10c. Nilai tekanan_darah enum tidak valid ditolak
assert.throws(() => {
  section3DewasaLansiaSchema.parse({ tekanan_darah: "Kategori Tidak Valid" as never });
});

// 10d. Nilai gula_darah enum tidak valid ditolak
assert.throws(() => {
  section3DewasaLansiaSchema.parse({ gula_darah: "Tidak Dikenal" as never });
});

console.log("✓ Test 10 Passed: Zod Schema Section 3 tervalidasi");

// ─── Test 11: Zod Schema Section 3 — Nilai Tekanan Darah & Gula Darah ────────
console.log("Test 11: Zod Schema Section 3 — Seluruh Opsi Enum Tervalidasi");

// Tekanan Darah: Rendah (R), Normal (N), Tinggi (T)
for (const opsi of TEKANAN_DARAH_KLASIFIKASI_K3_OPTIONS) {
  const hasil = section3DewasaLansiaSchema.parse({ tekanan_darah: opsi });
  assert.equal(hasil.tekanan_darah, opsi);
}

// Gula Darah: Rendah (R), Normal (N), Tinggi (T)
for (const opsi of GULA_DARAH_K3_OPTIONS) {
  const hasil = section3DewasaLansiaSchema.parse({ gula_darah: opsi });
  assert.equal(hasil.gula_darah, opsi);
}

console.log("✓ Test 11 Passed: Seluruh enum Section 3 tervalidasi oleh Zod");

// ─── Test 12: Zod Schema Section 4 — Valid Payload ───────────────────────────
console.log("Test 12: Zod Schema Section 4 — Valid Payload");

// 12a. Payload lengkap valid
const validS4Full = section4DewasaLansiaSchema.parse({
  tes_hitungan_jari_mata_kanan: "Normal",
  tes_hitungan_jari_mata_kiri: "Gangguan",
  tes_berbisik_telinga_kanan: "Normal",
  tes_berbisik_telinga_kiri: "Gangguan",
});
assert.equal(validS4Full.tes_hitungan_jari_mata_kanan, "Normal");
assert.equal(validS4Full.tes_hitungan_jari_mata_kiri, "Gangguan");
assert.equal(validS4Full.tes_berbisik_telinga_kanan, "Normal");
assert.equal(validS4Full.tes_berbisik_telinga_kiri, "Gangguan");

// 12b. Payload kosong (seluruh field opsional/nullable — tidak memblokir submit)
const validS4Empty = section4DewasaLansiaSchema.parse({});
assert.equal(validS4Empty.tes_hitungan_jari_mata_kanan, undefined);
assert.equal(validS4Empty.tes_hitungan_jari_mata_kiri, undefined);
assert.equal(validS4Empty.tes_berbisik_telinga_kanan, undefined);
assert.equal(validS4Empty.tes_berbisik_telinga_kiri, undefined);

// 12c. Nilai enum tidak valid ditolak
assert.throws(() => {
  section4DewasaLansiaSchema.parse({ tes_hitungan_jari_mata_kanan: "Lemah" as never });
});
assert.throws(() => {
  section4DewasaLansiaSchema.parse({ tes_berbisik_telinga_kiri: "Sedikit Terganggu" as never });
});

console.log("✓ Test 12 Passed: Zod Schema Section 4 tervalidasi");

// ─── Test 13: Zod Schema Section 4 — Seluruh Opsi Enum ──────────────────────
console.log("Test 13: Zod Schema Section 4 — Seluruh Opsi Enum Tervalidasi");

const fieldsSection4 = [
  "tes_hitungan_jari_mata_kanan",
  "tes_hitungan_jari_mata_kiri",
  "tes_berbisik_telinga_kanan",
  "tes_berbisik_telinga_kiri",
] as const;

for (const field of fieldsSection4) {
  for (const opsi of TES_FUNGSI_INDERA_K3_OPTIONS) {
    const hasil = section4DewasaLansiaSchema.parse({ [field]: opsi });
    assert.equal(hasil[field], opsi);
  }
}

console.log("✓ Test 13 Passed: Seluruh 4 field Section 4 dan 2 opsi enum tervalidasi");

console.log("\n=== ALL TESTS PASSED SUCCESSFULLY! ===");
