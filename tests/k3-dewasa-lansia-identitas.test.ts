import assert from "node:assert/strict";
import {
  RIWAYAT_KELUARGA_PENYAKIT_K3_OPTIONS,
  RIWAYAT_DIRI_SENDIRI_K3_OPTIONS,
  PERILAKU_BERISIKO_K3_OPTIONS,
  noHpDewasaLansiaSchema,
  usiaSnapshotDewasaLansiaSchema,
  data1xRiwayatPerilakuK3Schema,
  identitasDewasaLansiaPayloadSchema,
} from "../src/lib/validations/k3-dewasa-lansia";

console.log("=== Running Tests: K3 Dewasa/Lansia Identitas & Data 1x Manual ===");

// ─── Test 1: Konstanta Opsi Choice Chips ───────────────────────────────────────
console.log("Test 1: Konstanta Opsi Choice Chips");
assert.deepEqual(RIWAYAT_KELUARGA_PENYAKIT_K3_OPTIONS, [
  "Hipertensi",
  "DM (Diabetes Melitus)",
  "Stroke",
  "Jantung",
  "Asma",
  "Kanker",
  "Kolesterol Tinggi",
]);

assert.deepEqual(RIWAYAT_DIRI_SENDIRI_K3_OPTIONS, [
  "Hipertensi",
  "DM (Diabetes Melitus)",
  "Stroke",
  "Jantung",
  "Asma",
  "Kanker",
  "Kolesterol Tinggi",
]);

assert.deepEqual(PERILAKU_BERISIKO_K3_OPTIONS, [
  "Merokok (YA/TIDAK)",
  "Konsumsi Tinggi Gula (YA/TIDAK)",
  "Konsumsi Tinggi Garam (YA/TIDAK)",
  "Konsumsi Tinggi Lemak (YA/TIDAK)",
]);
console.log("✓ Test 1 Passed: Seluruh opsi Choice Chips sesuai dokumen sumber");

// ─── Test 2: Validasi No. HP (Regex Numerik, Opsional, Max 15 Digit) ──────────
console.log("Test 2: Validasi No. HP");

// 2a. No HP valid dengan angka 0 di depan
const validHp = noHpDewasaLansiaSchema.parse("081234567890");
assert.equal(validHp, "081234567890");

// 2b. No HP kosong (string kosong) tidak memblokir submit
const emptyHp = noHpDewasaLansiaSchema.parse("");
assert.equal(emptyHp, "");

// 2c. No HP undefined (opsional)
const undefinedHp = noHpDewasaLansiaSchema.parse(undefined);
assert.equal(undefinedHp, undefined);

// 2d. No HP mengandung karakter non-numerik DILARANG
assert.throws(
  () => noHpDewasaLansiaSchema.parse("08123abc456"),
  (err: unknown) => {
    assert.match(String(err), /Nomor HP hanya boleh berisi karakter angka/);
    return true;
  },
);

// 2e. No HP melebihi 15 digit DILARANG
assert.throws(
  () => noHpDewasaLansiaSchema.parse("0812345678901234"), // 16 digit
  (err: unknown) => {
    assert.match(String(err), /Panjang nomor HP maksimal 15 digit/);
    return true;
  },
);
console.log("✓ Test 2 Passed: Validasi No. HP ketat dan opsional");

// ─── Test 3: Validasi Snapshot Usia (Nilai Statis/Hardcoded) ───────────────────
console.log("Test 3: Validasi Snapshot Usia");

// 3a. Usia valid integer
assert.equal(usiaSnapshotDewasaLansiaSchema.parse(25), 25);
assert.equal(usiaSnapshotDewasaLansiaSchema.parse(60), 60);

// 3b. Usia negatif dilarang
assert.throws(() => usiaSnapshotDewasaLansiaSchema.parse(-1));

// 3c. Usia desimal dilarang
assert.throws(() => usiaSnapshotDewasaLansiaSchema.parse(25.5));

// 3d. Usia undefined/null dilarang
assert.throws(() => usiaSnapshotDewasaLansiaSchema.parse(undefined));
console.log("✓ Test 3 Passed: Snapshot Usia tervalidasi sebagai integer non-negatif");

// ─── Test 4: Validasi Data 1x Manual Riwayat dan Perilaku ────────────────────
console.log("Test 4: Validasi Data 1x Manual Riwayat dan Perilaku");

// 4a. Pilihan valid multi-select
const validData1x = data1xRiwayatPerilakuK3Schema.parse({
  riwayat_keluarga_penyakit: ["Hipertensi", "Stroke"],
  riwayat_diri_sendiri: ["Asma"],
  perilaku_berisiko_diri_sendiri: ["Merokok (YA/TIDAK)", "Konsumsi Tinggi Gula (YA/TIDAK)"],
});
assert.deepEqual(validData1x.riwayat_keluarga_penyakit, ["Hipertensi", "Stroke"]);
assert.deepEqual(validData1x.riwayat_diri_sendiri, ["Asma"]);
assert.deepEqual(validData1x.perilaku_berisiko_diri_sendiri, [
  "Merokok (YA/TIDAK)",
  "Konsumsi Tinggi Gula (YA/TIDAK)",
]);

// 4b. Array kosong (tidak ada riwayat yang dipilih) diperbolehkan
const emptyData1x = data1xRiwayatPerilakuK3Schema.parse({});
assert.deepEqual(emptyData1x.riwayat_keluarga_penyakit, []);
assert.deepEqual(emptyData1x.riwayat_diri_sendiri, []);
assert.deepEqual(emptyData1x.perilaku_berisiko_diri_sendiri, []);

// 4c. Opsi tidak valid ditolak
assert.throws(() =>
  data1xRiwayatPerilakuK3Schema.parse({
    riwayat_keluarga_penyakit: ["Penyakit Tidak Dikenal"],
  }),
);

console.log("✓ Test 4 Passed: Multi-select Choice Chips tervalidasi");

// ─── Test 5: Full Identitas Payload Schema ────────────────────────────────────
console.log("Test 5: Full Identitas Payload Schema");

const fullPayload = identitasDewasaLansiaPayloadSchema.parse({
  usia: 45,
  nama_ayah: "Budi Santoso",
  nama_ibu: "Siti Rahma",
  no_hp: "081298765432",
  riwayat_keluarga_penyakit: ["DM (Diabetes Melitus)"],
  riwayat_diri_sendiri: ["Hipertensi"],
  perilaku_berisiko_diri_sendiri: ["Konsumsi Tinggi Garam (YA/TIDAK)"],
});

assert.equal(fullPayload.usia, 45);
assert.equal(fullPayload.nama_ayah, "Budi Santoso");
assert.equal(fullPayload.nama_ibu, "Siti Rahma");
assert.equal(fullPayload.no_hp, "081298765432");
assert.deepEqual(fullPayload.riwayat_keluarga_penyakit, ["DM (Diabetes Melitus)"]);
assert.deepEqual(fullPayload.riwayat_diri_sendiri, ["Hipertensi"]);
assert.deepEqual(fullPayload.perilaku_berisiko_diri_sendiri, [
  "Konsumsi Tinggi Garam (YA/TIDAK)",
]);

console.log("✓ Test 5 Passed: Full Payload Identitas tervalidasi");
console.log("\n=== ALL TESTS PASSED SUCCESSFULLY! ===");
