import assert from "node:assert/strict";
import {
  section1AksSchema,
  section2AksSchema,
  section3AksSchema,
  formAksFullSchema,
  AKS_BAB_OPTIONS,
  AKS_BAK_OPTIONS,
  AKS_MEMBERSIHKAN_DIRI_OPTIONS,
  AKS_PENGGUNAAN_WC_OPTIONS,
  AKS_MAKAN_MINUM_OPTIONS,
  AKS_BERGERAK_OPTIONS,
  AKS_BERJALAN_OPTIONS,
  AKS_BERPAKAIAN_OPTIONS,
  AKS_NAIK_TURUN_TANGGA_OPTIONS,
  AKS_MANDI_OPTIONS,
  TINGKAT_KETERGANTUNGAN_AKS_OPTIONS,
  EDUKASI_RUJUK_AKS_OPTIONS,
  extractSkorAks,
  hitungTotalSkorAks,
  hitungTingkatKetergantunganAks,
  evaluasiIndikatorSection2Aks,
} from "../src/lib/validations/k3-aks";

console.log("=== Running Tests: K3 AKS Section 1, Section 2, Section 3 ===");

// ─── Test 1: Section 1 — Waktu ke Posyandu ───────────────────────────────────
console.log("Test 1: Section 1 — Waktu ke Posyandu (Datepicker & Validasi Tanggal)");

// 1a. Tanggal hari ini (today) diterima
const today = new Date();
const validToday = section1AksSchema.parse({
  waktu_ke_posyandu: today.toISOString().slice(0, 10),
});
assert.ok(validToday.waktu_ke_posyandu instanceof Date);

// 1b. Tanggal lampau diterima
const pastDate = "2024-06-15";
const validPast = section1AksSchema.parse({
  waktu_ke_posyandu: pastDate,
});
assert.ok(validPast.waktu_ke_posyandu instanceof Date);

// 1c. Tanggal di masa depan DILARANG (maksimum hari ini)
const tomorrow = new Date();
tomorrow.setDate(tomorrow.getDate() + 2);
const futureDateStr = tomorrow.toISOString().slice(0, 10);

assert.throws(
  () => {
    section1AksSchema.parse({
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
  section1AksSchema.parse({});
});

console.log("✓ Test 1 Passed: Validasi Section 1 Waktu ke Posyandu ketat dan melarang masa depan");

// ─── Test 2: Section 2 — Konstanta Opsi Barthel Index & Tingkat Ketergantungan ──
console.log("Test 2: Section 2 — Konstanta Opsi Barthel Index & Tingkat Ketergantungan");

// 2.1 BAB
assert.deepEqual(AKS_BAB_OPTIONS, [
  "Skor 0: Tidak terkendali / tak teratur (perlu pencahar)",
  "Skor 1: Kadang-kadang tak terkendali (1x/minggu)",
  "Skor 2: Terkendali teratur",
]);

// 2.2 BAK
assert.deepEqual(AKS_BAK_OPTIONS, [
  "Skor 0: Tidak terkendali / pakai kateter",
  "Skor 1: Kadang-kadang tak terkendali (hanya 1x/24 jam)",
  "Skor 2: Mandiri",
]);

// 2.3 Membersihkan diri
assert.deepEqual(AKS_MEMBERSIHKAN_DIRI_OPTIONS, [
  "Skor 0: Butuh pertolongan orang lain",
  "Skor 1: Mandiri",
]);

// 2.4 Penggunaan WC
assert.deepEqual(AKS_PENGGUNAAN_WC_OPTIONS, [
  "Skor 0: Tergantung pertolongan orang lain",
  "Skor 1: Perlu pertolongan pada beberapa kegiatan tetapi dapat mengerjakan sendiri beberapa kegiatan yang lain",
  "Skor 2: Mandiri",
]);

// 2.5 Makan minum
assert.deepEqual(AKS_MAKAN_MINUM_OPTIONS, [
  "Skor 0: Tidak mampu",
  "Skor 1: Perlu ditolong memotong makanan",
  "Skor 2: Mandiri",
]);

// 2.6 Bergerak
assert.deepEqual(AKS_BERGERAK_OPTIONS, [
  "Skor 0: Tidak mampu",
  "Skor 1: Perlu banyak bantuan untuk bisa duduk (2 orang)",
  "Skor 2: Bantuan minimal 1 orang",
  "Skor 3: Mandiri",
]);

// 2.7 Berjalan
assert.deepEqual(AKS_BERJALAN_OPTIONS, [
  "Skor 0: Tidak mampu",
  "Skor 1: Bisa (pindah) dengan kursi roda",
  "Skor 2: Berjalan dengan bantuan 1 orang",
  "Skor 3: Mandiri",
]);

// 2.8 Berpakaian
assert.deepEqual(AKS_BERPAKAIAN_OPTIONS, [
  "Skor 0: Tergantung orang lain",
  "Skor 1: Sebagian dibantu (misal mengancing baju)",
  "Skor 2: Mandiri",
]);

// 2.9 Naik turun tangga
assert.deepEqual(AKS_NAIK_TURUN_TANGGA_OPTIONS, [
  "Skor 0: Tidak mampu",
  "Skor 1: Butuh pertolongan",
  "Skor 2: Mandiri",
]);

// 2.10 Mandi
assert.deepEqual(AKS_MANDI_OPTIONS, [
  "Skor 0: Tergantung orang lain",
  "Skor 1: Mandiri",
]);

// 2.11 Tingkat Ketergantungan
assert.deepEqual(TINGKAT_KETERGANTUNGAN_AKS_OPTIONS, [
  "Mandiri (M=20)",
  "Ringan (R=12-19)",
  "Sedang (S=9-11)",
  "Berat (B=5-8)",
  "Total (T=0-4)",
]);

// Section 3 Edukasi & Rujuk
assert.deepEqual(EDUKASI_RUJUK_AKS_OPTIONS, ["Ya", "Tidak"]);

console.log("✓ Test 2 Passed: Seluruh opsi Choice Chips sesuai dokumen sumber K3_Aks.md");

// ─── Test 3: Ekstraksi Skor & Kalkulasi Total Barthel Index ────────────────────
console.log("Test 3: Ekstraksi Skor & Kalkulasi Total Barthel Index (0-20)");

// 3a. extractSkorAks
assert.equal(extractSkorAks("Skor 0: Tidak mampu"), 0);
assert.equal(extractSkorAks("Skor 1: Kadang-kadang tak terkendali (1x/minggu)"), 1);
assert.equal(extractSkorAks("Skor 2: Terkendali teratur"), 2);
assert.equal(extractSkorAks("Skor 3: Mandiri"), 3);
assert.equal(extractSkorAks(2), 2);
assert.equal(extractSkorAks(null), null);

// 3b. Data lengkap nilai minimum (seluruh skor 0)
const minJawaban = {
  bab: AKS_BAB_OPTIONS[0], // 0
  bak: AKS_BAK_OPTIONS[0], // 0
  membersihkan_diri: AKS_MEMBERSIHKAN_DIRI_OPTIONS[0], // 0
  penggunaan_wc: AKS_PENGGUNAAN_WC_OPTIONS[0], // 0
  makan_minum: AKS_MAKAN_MINUM_OPTIONS[0], // 0
  bergerak: AKS_BERGERAK_OPTIONS[0], // 0
  berjalan: AKS_BERJALAN_OPTIONS[0], // 0
  berpakaian: AKS_BERPAKAIAN_OPTIONS[0], // 0
  naik_turun_tangga: AKS_NAIK_TURUN_TANGGA_OPTIONS[0], // 0
  mandi: AKS_MANDI_OPTIONS[0], // 0
};
assert.equal(hitungTotalSkorAks(minJawaban), 0);

// 3c. Data lengkap nilai maksimum (seluruh skor tertinggi: 2+2+1+2+2+3+3+2+2+1 = 20)
const maxJawaban = {
  bab: AKS_BAB_OPTIONS[2], // 2
  bak: AKS_BAK_OPTIONS[2], // 2
  membersihkan_diri: AKS_MEMBERSIHKAN_DIRI_OPTIONS[1], // 1
  penggunaan_wc: AKS_PENGGUNAAN_WC_OPTIONS[2], // 2
  makan_minum: AKS_MAKAN_MINUM_OPTIONS[2], // 2
  bergerak: AKS_BERGERAK_OPTIONS[3], // 3
  berjalan: AKS_BERJALAN_OPTIONS[3], // 3
  berpakaian: AKS_BERPAKAIAN_OPTIONS[2], // 2
  naik_turun_tangga: AKS_NAIK_TURUN_TANGGA_OPTIONS[2], // 2
  mandi: AKS_MANDI_OPTIONS[1], // 1
};
assert.equal(hitungTotalSkorAks(maxJawaban), 20);

// 3d. Data belum lengkap (ada pertanyaan bernilai null)
const partialJawaban = {
  ...maxJawaban,
  mandi: null,
};
assert.equal(hitungTotalSkorAks(partialJawaban), null);

console.log("✓ Test 3 Passed: Kalkulasi total skor Barthel Index akurat (0 - 20)");

// ─── Test 4: Penentuan Tingkat Ketergantungan (M/R/S/B/T) ──────────────────────
console.log("Test 4: Penentuan Tingkat Ketergantungan (M/R/S/B/T)");

// Mandiri (M=20)
assert.equal(hitungTingkatKetergantunganAks(20), "Mandiri (M=20)");

// Ringan (R=12-19)
assert.equal(hitungTingkatKetergantunganAks(19), "Ringan (R=12-19)");
assert.equal(hitungTingkatKetergantunganAks(15), "Ringan (R=12-19)");
assert.equal(hitungTingkatKetergantunganAks(12), "Ringan (R=12-19)");

// Sedang (S=9-11)
assert.equal(hitungTingkatKetergantunganAks(11), "Sedang (S=9-11)");
assert.equal(hitungTingkatKetergantunganAks(10), "Sedang (S=9-11)");
assert.equal(hitungTingkatKetergantunganAks(9), "Sedang (S=9-11)");

// Berat (B=5-8)
assert.equal(hitungTingkatKetergantunganAks(8), "Berat (B=5-8)");
assert.equal(hitungTingkatKetergantunganAks(6), "Berat (B=5-8)");
assert.equal(hitungTingkatKetergantunganAks(5), "Berat (B=5-8)");

// Total (T=0-4)
assert.equal(hitungTingkatKetergantunganAks(4), "Total (T=0-4)");
assert.equal(hitungTingkatKetergantunganAks(2), "Total (T=0-4)");
assert.equal(hitungTingkatKetergantunganAks(0), "Total (T=0-4)");

// Nilai null atau di luar rentang
assert.equal(hitungTingkatKetergantunganAks(null), null);
assert.equal(hitungTingkatKetergantunganAks(-1), null);
assert.equal(hitungTingkatKetergantunganAks(21), null);

console.log("✓ Test 4 Passed: Tingkat Ketergantungan sesuai batas skor resmi K3_Aks.md");

// ─── Test 5: Evaluasi Indikator Rujukan (Skor < 20 Wajib Rujuk) ────────────────
console.log("Test 5: Evaluasi Indikator Rujukan Section 2 (Skor < 20)");

// 5a. Skor < 20 -> Wajib Rujuk (true / Merah)
assert.equal(evaluasiIndikatorSection2Aks(minJawaban), true); // skor 0 < 20
assert.equal(evaluasiIndikatorSection2Aks({ total_skor: 0 }), true); // skor 0 < 20
assert.equal(evaluasiIndikatorSection2Aks({ total_skor: 5 }), true); // skor 5 < 20
assert.equal(evaluasiIndikatorSection2Aks({ total_skor: 10 }), true); // skor 10 < 20
assert.equal(evaluasiIndikatorSection2Aks({ total_skor: 11 }), true); // skor 11 < 20
assert.equal(evaluasiIndikatorSection2Aks({ total_skor: 12 }), true); // skor 12 < 20
assert.equal(evaluasiIndikatorSection2Aks({ total_skor: 19 }), true); // skor 19 < 20

// 5b. Skor >= 20 -> Tidak Wajib Rujuk (false / Hijau Daun Segar)
assert.equal(evaluasiIndikatorSection2Aks(maxJawaban), false); // skor 20 >= 20 (Mandiri)
assert.equal(evaluasiIndikatorSection2Aks({ total_skor: 20 }), false); // skor 20 >= 20

// 5c. Validasi section2AksSchema
const parsedS2 = section2AksSchema.parse({
  ...maxJawaban,
  total_skor: 20,
  tingkat_ketergantungan: "Mandiri (M=20)",
});
assert.equal(parsedS2.total_skor, 20);
assert.equal(parsedS2.tingkat_ketergantungan, "Mandiri (M=20)");

console.log("✓ Test 5 Passed: Aturan Wajib Rujuk skor < 20 dan section2AksSchema tervalidasi");

// ─── Test 6: Section 3 — Edukasi dan Rujuk ─────────────────────────────────────
console.log("Test 6: Section 3 — Edukasi dan Rujuk");

// 6a. Edukasi "Ya" dengan keterangan edukasi
const s3Ya = section3AksSchema.parse({
  edukasi: "Ya",
  keterangan_edukasi: "Edukasi latihan mobilitas mandiri di rumah",
  rujuk: "Ya",
  keterangan_rujuk: "Rujuk ke poli geriatri puskesmas untuk fisioterapi",
});
assert.equal(s3Ya.edukasi, "Ya");
assert.equal(s3Ya.keterangan_edukasi, "Edukasi latihan mobilitas mandiri di rumah");
assert.equal(s3Ya.rujuk, "Ya");
assert.equal(
  s3Ya.keterangan_rujuk,
  "Rujuk ke poli geriatri puskesmas untuk fisioterapi",
);

// 6b. Edukasi "Tidak" dan Rujuk "Tidak"
const s3Tidak = section3AksSchema.parse({
  edukasi: "Tidak",
  keterangan_edukasi: "Sasaran menolak edukasi",
  rujuk: "Tidak",
  keterangan_rujuk: "Sasaran masih dalam kondisi mandiri",
});
assert.equal(s3Tidak.edukasi, "Tidak");
assert.equal(s3Tidak.keterangan_edukasi, "Sasaran menolak edukasi");
assert.equal(s3Tidak.rujuk, "Tidak");
assert.equal(s3Tidak.keterangan_rujuk, "Sasaran masih dalam kondisi mandiri");

console.log("✓ Test 6 Passed: Section 3 Edukasi dan Rujuk tervalidasi");

// ─── Test 7: Full Form AKS Schema Combined Payload ────────────────────────────
console.log("Test 7: Full Form AKS Schema Combined Payload");

const fullPayload = formAksFullSchema.parse({
  usia: 67,
  no_hp: "081299988877",
  riwayat_keluarga_penyakit: ["Hipertensi"],
  riwayat_diri_sendiri: ["Kolesterol Tinggi"],
  perilaku_berisiko_diri_sendiri: ["Konsumsi Tinggi Garam (YA/TIDAK)"],
  waktu_ke_posyandu: "2024-11-20",
  ...maxJawaban,
  total_skor: 20,
  tingkat_ketergantungan: "Mandiri (M=20)",
  edukasi: "Ya",
  keterangan_edukasi: "Edukasi pola hidup sehat lansia",
  rujuk: "Tidak",
  keterangan_rujuk: null,
});

assert.equal(fullPayload.usia, 67);
assert.equal(fullPayload.no_hp, "081299988877");
assert.equal(fullPayload.total_skor, 20);
assert.equal(fullPayload.tingkat_ketergantungan, "Mandiri (M=20)");
assert.equal(evaluasiIndikatorSection2Aks(fullPayload), false);

console.log("✓ Test 7 Passed: Full combined Form AKS payload tervalidasi");
console.log("\n=== ALL K3 AKS TESTS PASSED SUCCESSFULLY! ===");
