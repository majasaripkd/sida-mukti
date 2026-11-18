import assert from "node:assert/strict";
import {
  RIWAYAT_KELUARGA_PENYAKIT_K3_AKS_OPTIONS,
  RIWAYAT_DIRI_SENDIRI_K3_AKS_OPTIONS,
  PERILAKU_BERISIKO_K3_AKS_OPTIONS,
  noHpAksSchema,
  usiaSnapshotAksSchema,
  data1xRiwayatPerilakuAksSchema,
  identitasAksPayloadSchema,
} from "../src/lib/validations/k3-aks";

console.log("=== Running Tests: K3 AKS Identitas & Aturan Pengisian Data Riwayat dan Perilaku ===");

// ─── Test 1: Konstanta Opsi Choice Chips ───────────────────────────────────────
console.log("Test 1: Konstanta Opsi Choice Chips");
assert.deepEqual(RIWAYAT_KELUARGA_PENYAKIT_K3_AKS_OPTIONS, [
  "Hipertensi",
  "DM (Diabetes Melitus)",
  "Stroke",
  "Jantung",
  "Asma",
  "Kanker",
  "Kolesterol Tinggi",
]);

assert.deepEqual(RIWAYAT_DIRI_SENDIRI_K3_AKS_OPTIONS, [
  "Hipertensi",
  "DM (Diabetes Melitus)",
  "Stroke",
  "Jantung",
  "Asma",
  "Kanker",
  "Kolesterol Tinggi",
]);

assert.deepEqual(PERILAKU_BERISIKO_K3_AKS_OPTIONS, [
  "Merokok (YA/TIDAK)",
  "Konsumsi Tinggi Gula (YA/TIDAK)",
  "Konsumsi Tinggi Garam (YA/TIDAK)",
  "Konsumsi Tinggi Lemak (YA/TIDAK)",
]);
console.log("✓ Test 1 Passed: Seluruh opsi Choice Chips sesuai dokumen sumber K3_Aks.md");

// ─── Test 2: Validasi No. HP (Regex Numerik, Opsional, Max 15 Digit, String Type) ──
console.log("Test 2: Validasi No. HP");

// 2a. No. HP valid dengan angka 0 di depan tetap bertipe string dan angka 0 tidak hilang
const validHp = noHpAksSchema.parse("081234567890");
assert.equal(validHp, "081234567890");
assert.equal(typeof validHp, "string");

// 2b. No. HP kosong (string kosong) tidak memblokir submit
const emptyHp = noHpAksSchema.parse("");
assert.equal(emptyHp, "");

// 2c. No. HP undefined (opsional)
const undefinedHp = noHpAksSchema.parse(undefined);
assert.equal(undefinedHp, undefined);

// 2d. No. HP mengandung karakter non-numerik DILARANG
assert.throws(
  () => noHpAksSchema.parse("08123abc456"),
  (err: unknown) => {
    assert.match(String(err), /No\. HP hanya boleh berisi angka \(0-9\)\./);
    return true;
  },
);

// 2e. No. HP dengan spasi atau tanda minus DILARANG oleh regex ^[0-9]+$
assert.throws(
  () => noHpAksSchema.parse("0812-3456-7890"),
  (err: unknown) => {
    assert.match(String(err), /No\. HP hanya boleh berisi angka \(0-9\)\./);
    return true;
  },
);

// 2f. No. HP melebihi 15 digit DILARANG (maks 15 digit master_warga.no_hp)
assert.throws(
  () => noHpAksSchema.parse("0812345678901234"), // 16 digit
  (err: unknown) => {
    assert.match(String(err), /Panjang No\. HP maksimal 15 digit\./);
    return true;
  },
);

console.log("✓ Test 2 Passed: Validasi No. HP ketat numerik, text type, dan opsional");

// ─── Test 3: Validasi Snapshot Usia (Nilai Statis / Hardcoded Integer) ─────────
console.log("Test 3: Validasi Snapshot Usia");

// 3a. Usia valid integer
assert.equal(usiaSnapshotAksSchema.parse(60), 60);
assert.equal(usiaSnapshotAksSchema.parse(65), 65);
assert.equal(usiaSnapshotAksSchema.parse(82), 82);

// 3b. Usia negatif dilarang
assert.throws(
  () => usiaSnapshotAksSchema.parse(-1),
  (err: unknown) => {
    assert.match(String(err), /Usia tidak boleh bernilai negatif\./);
    return true;
  },
);

// 3c. Usia desimal dilarang
assert.throws(
  () => usiaSnapshotAksSchema.parse(65.5),
  (err: unknown) => {
    assert.match(String(err), /Usia harus berupa bilangan bulat\./);
    return true;
  },
);

// 3d. Usia undefined / null dilarang
assert.throws(
  () => usiaSnapshotAksSchema.parse(undefined),
  (err: unknown) => {
    assert.match(String(err), /Usia wajib tersedia/);
    return true;
  },
);

console.log("✓ Test 3 Passed: Snapshot Usia tervalidasi sebagai integer non-negatif");

// ─── Test 4: Validasi Data 1x Manual Riwayat dan Perilaku ────────────────────
console.log("Test 4: Validasi Data 1x Manual Riwayat dan Perilaku");

// 4a. Pilihan valid multi-select
const validData1x = data1xRiwayatPerilakuAksSchema.parse({
  riwayat_keluarga_penyakit: ["Hipertensi", "Stroke"],
  riwayat_diri_sendiri: ["Asma", "Kolesterol Tinggi"],
  perilaku_berisiko_diri_sendiri: [
    "Merokok (YA/TIDAK)",
    "Konsumsi Tinggi Gula (YA/TIDAK)",
  ],
});
assert.deepEqual(validData1x.riwayat_keluarga_penyakit, [
  "Hipertensi",
  "Stroke",
]);
assert.deepEqual(validData1x.riwayat_diri_sendiri, [
  "Asma",
  "Kolesterol Tinggi",
]);
assert.deepEqual(validData1x.perilaku_berisiko_diri_sendiri, [
  "Merokok (YA/TIDAK)",
  "Konsumsi Tinggi Gula (YA/TIDAK)",
]);

// 4b. Array kosong (tidak ada riwayat yang dipilih) diperbolehkan
const emptyData1x = data1xRiwayatPerilakuAksSchema.parse({});
assert.deepEqual(emptyData1x.riwayat_keluarga_penyakit, []);
assert.deepEqual(emptyData1x.riwayat_diri_sendiri, []);
assert.deepEqual(emptyData1x.perilaku_berisiko_diri_sendiri, []);

// 4c. Opsi tidak valid ditolak
assert.throws(() =>
  data1xRiwayatPerilakuAksSchema.parse({
    riwayat_keluarga_penyakit: ["Penyakit Tidak Dikenal"],
  }),
);

console.log("✓ Test 4 Passed: Multi-select Choice Chips tervalidasi");

// ─── Test 5: Full Identitas AKS Payload Schema ────────────────────────────────
console.log("Test 5: Full Identitas AKS Payload Schema");

const fullPayload = identitasAksPayloadSchema.parse({
  usia: 65,
  no_hp: "081298765432",
  riwayat_keluarga_penyakit: ["DM (Diabetes Melitus)"],
  riwayat_diri_sendiri: ["Hipertensi"],
  perilaku_berisiko_diri_sendiri: ["Konsumsi Tinggi Garam (YA/TIDAK)"],
});

assert.equal(fullPayload.usia, 65);
assert.equal(fullPayload.no_hp, "081298765432");
assert.deepEqual(fullPayload.riwayat_keluarga_penyakit, [
  "DM (Diabetes Melitus)",
]);
assert.deepEqual(fullPayload.riwayat_diri_sendiri, ["Hipertensi"]);
assert.deepEqual(fullPayload.perilaku_berisiko_diri_sendiri, [
  "Konsumsi Tinggi Garam (YA/TIDAK)",
]);

console.log("✓ Test 5 Passed: Full Payload Identitas Form AKS tervalidasi");
console.log("\n=== ALL TESTS PASSED SUCCESSFULLY! ===");
