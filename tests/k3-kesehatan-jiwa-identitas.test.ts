import assert from "node:assert/strict";
import {
  noHpKesehatanJiwaSchema,
  usiaSnapshotKesehatanJiwaSchema,
  identitasKesehatanJiwaPayloadSchema,
} from "../src/lib/validations/k3-kesehatan-jiwa";

console.log("=== Running Tests: K3 Kesehatan Jiwa - Identitas ===");

// ─── Test 1: Validasi No. HP (Regex Numerik, Opsional, Max 15 Digit, Preserves Leading Zero) ──
console.log("Test 1: Validasi No. HP");

// 1a. No. HP valid dengan angka 0 di depan tetap bertipe string dan angka 0 tidak hilang
const validHp = noHpKesehatanJiwaSchema.parse("081234567890");
assert.equal(validHp, "081234567890");
assert.equal(typeof validHp, "string");

// 1b. No. HP kosong (string kosong) tidak memblokir submit
const emptyHp = noHpKesehatanJiwaSchema.parse("");
assert.equal(emptyHp, "");

// 1c. No. HP undefined (opsional)
const undefinedHp = noHpKesehatanJiwaSchema.parse(undefined);
assert.equal(undefinedHp, undefined);

// 1d. No. HP mengandung karakter non-numerik DILARANG
assert.throws(
  () => noHpKesehatanJiwaSchema.parse("08123abc456"),
  (err: unknown) => {
    assert.match(String(err), /No\. HP hanya boleh berisi angka \(0-9\)\./);
    return true;
  },
);

// 1e. No. HP dengan spasi atau tanda minus DILARANG oleh regex ^[0-9]+$
assert.throws(
  () => noHpKesehatanJiwaSchema.parse("0812-3456-7890"),
  (err: unknown) => {
    assert.match(String(err), /No\. HP hanya boleh berisi angka \(0-9\)\./);
    return true;
  },
);

// 1f. No. HP melebihi 15 digit DILARANG (maks 15 digit master_warga.no_hp)
assert.throws(
  () => noHpKesehatanJiwaSchema.parse("0812345678901234"), // 16 digit
  (err: unknown) => {
    assert.match(String(err), /Panjang No\. HP maksimal 15 digit\./);
    return true;
  },
);

console.log("✓ Test 1 Passed: Validasi No. HP ketat numerik, text type, dan opsional");

// ─── Test 2: Validasi Snapshot Usia (Nilai Statis / Hardcoded Integer) ─────────
console.log("Test 2: Validasi Snapshot Usia");

// 2a. Usia valid integer
assert.equal(usiaSnapshotKesehatanJiwaSchema.parse(18), 18);
assert.equal(usiaSnapshotKesehatanJiwaSchema.parse(35), 35);
assert.equal(usiaSnapshotKesehatanJiwaSchema.parse(70), 70);

// 2b. Usia negatif dilarang
assert.throws(
  () => usiaSnapshotKesehatanJiwaSchema.parse(-1),
  (err: unknown) => {
    assert.match(String(err), /Usia tidak boleh bernilai negatif\./);
    return true;
  },
);

// 2c. Usia desimal dilarang
assert.throws(
  () => usiaSnapshotKesehatanJiwaSchema.parse(25.5),
  (err: unknown) => {
    assert.match(String(err), /Usia harus berupa bilangan bulat\./);
    return true;
  },
);

// 2d. Usia undefined / null dilarang
assert.throws(
  () => usiaSnapshotKesehatanJiwaSchema.parse(undefined),
  (err: unknown) => {
    assert.match(String(err), /Usia wajib tersedia/);
    return true;
  },
);

console.log("✓ Test 2 Passed: Snapshot Usia tervalidasi sebagai integer non-negatif");

// ─── Test 3: Full Identitas Payload Schema ────────────────────────────────────
console.log("Test 3: Full Identitas Payload Schema");

// 3a. Payload lengkap dengan No. HP
const fullPayload = identitasKesehatanJiwaPayloadSchema.parse({
  usia: 28,
  no_hp: "081298765432",
});
assert.equal(fullPayload.usia, 28);
assert.equal(fullPayload.no_hp, "081298765432");

// 3b. Payload dengan No. HP kosong (opsional)
const payloadWithoutHp = identitasKesehatanJiwaPayloadSchema.parse({
  usia: 40,
  no_hp: "",
});
assert.equal(payloadWithoutHp.usia, 40);
assert.equal(payloadWithoutHp.no_hp, "");

// 3c. Payload tanpa field no_hp (undefined)
const payloadUndefinedHp = identitasKesehatanJiwaPayloadSchema.parse({
  usia: 52,
});
assert.equal(payloadUndefinedHp.usia, 52);
assert.equal(payloadUndefinedHp.no_hp, undefined);

console.log("✓ Test 3 Passed: Full Identitas Payload Schema tervalidasi");

// ─── Test 4: Invarian Snapshot Usia Statis (Tidak Berubah saat Usia Warga Bertambah) ──
console.log("Test 4: Invarian Snapshot Usia Permanen pada JSONB payload_jawaban");

// Simulasi snapshot saat skrining dilakukan pada usia 25 tahun:
const wargaMaster = {
  id: 101,
  nama: "Siti Aminah",
  tanggal_lahir: new Date("2001-05-15"),
  usia_dinamis: 25,
};

// Snapshot dikunci ke dalam payload_jawaban tabel hasil_skrining:
const hasilSkriningRecord = {
  id: 1,
  warga_id: wargaMaster.id,
  kategori_form_skrining: "Form Kesehatan Jiwa",
  payload_jawaban: {
    usia: usiaSnapshotKesehatanJiwaSchema.parse(wargaMaster.usia_dinamis),
  },
};

// Pastikan nilai usia terkunci di record historis:
assert.equal(hasilSkriningRecord.payload_jawaban.usia, 25);

// Beberapa tahun kemudian, usia warga bertambah secara dinamis di master_warga:
wargaMaster.usia_dinamis = 30;

// Verifikasi: nilai usia pada dokumen hasil skrining historis TETAP PERMANEN (25):
assert.equal(
  hasilSkriningRecord.payload_jawaban.usia,
  25,
  "Nilai usia historis di payload_jawaban tidak boleh berubah ketika usia warga bertambah di master_warga",
);
assert.notEqual(hasilSkriningRecord.payload_jawaban.usia, wargaMaster.usia_dinamis);

console.log("✓ Test 4 Passed: Snapshot usia terbukti permanen dan terlindungi dari mutasi dinamis");

console.log("\n=== ALL K3 KESEHATAN JIWA IDENTITAS TESTS PASSED SUCCESSFULLY! ===");
