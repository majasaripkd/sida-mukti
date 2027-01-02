// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import assert from "node:assert/strict";
import type { SnapshotPeriodeRow, DataDatang } from "../src/server/laporan";

async function run() {
  const {
    RELASI_FK_WARGA,
    SUMBER_UTAMA_ENGINE,
    INVARIANT_IMMUTABILITY_PERIODE,
    NAMA_OUTPUT_LAPORAN,
    SASARAN_INDIVIDU_PER_OUTPUT,
    OUTPUT_DENGAN_DATANG_TIDAK_DATANG,
    hasDatangTidakDatang,
    isBulanMasaDepan,
    formatNilaiNumerik,
    formatNilaiTeks,
    resolveNilaiNumerik,
    resolveNilaiTeks,
    resolveRentangBulan,
    resolveRentangTahun,
    hitungTidakDatang,
    assertKonsistensiSnapshotDatang,
    buildLaporanPeriode,
    buildLaporanTahunan,
  } = await import("../src/server/laporan");

console.log("=== Running Tests: Engine Laporan Fase 2 (§13–§16) ===");

// ─── Test 1: §13.1 — Relasi FK Warga & Larangan NIK sebagai Kunci Relasional ───
console.log("Test 1: §13.1 — Relasi FK Warga & Larangan NIK sebagai Kunci Relasional");
assert.equal(RELASI_FK_WARGA.FIELD_FK, "warga_id");
assert.equal(RELASI_FK_WARGA.FIELD_DILARANG_SEBAGAI_FK, "nik");
assert.ok(SUMBER_UTAMA_ENGINE.includes("master_warga"));
assert.ok(SUMBER_UTAMA_ENGINE.includes("hasil_skrining"));
assert.ok(SUMBER_UTAMA_ENGINE.includes("payload_jawaban"));
assert.ok(SUMBER_UTAMA_ENGINE.includes("riwayat_pendaftaran"));
assert.ok(SUMBER_UTAMA_ENGINE.includes("snapshot_sasaran_bulanan"));
console.log("  ✓ §13.1 passed");

// ─── Test 2: §13.2 — Kesatuan Engine untuk K2 dan K3 ─────────────────────────
console.log("Test 2: §13.2 — Kesatuan Engine untuk K2 dan K3");
assert.equal(typeof buildLaporanPeriode, "function");
assert.equal(typeof buildLaporanTahunan, "function");

// Verifikasi output K2 dan K3 terdaftar
assert.equal(NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI, "Ibu Hamil/Nifas/Menyusui");
assert.equal(NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS, "Bayi/Balita/Apras");
assert.equal(NAMA_OUTPUT_LAPORAN.ANAK_REMAJA, "Anak/Remaja");
assert.equal(NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA, "Dewasa/Lansia");

// Sasaran individu snapshot per output
assert.deepEqual(SASARAN_INDIVIDU_PER_OUTPUT["Ibu Hamil/Nifas/Menyusui"], ["Ibu Hamil", "Ibu Nifas", "Ibu Menyusui"]);
assert.deepEqual(SASARAN_INDIVIDU_PER_OUTPUT["Bayi/Balita/Apras"], ["Bayi", "Balita", "Apras"]);
assert.deepEqual(SASARAN_INDIVIDU_PER_OUTPUT["Anak/Remaja"], ["Anak", "Remaja"]);
assert.deepEqual(SASARAN_INDIVIDU_PER_OUTPUT["Dewasa/Lansia"], ["Dewasa", "Lansia"]);
console.log("  ✓ §13.2 passed");

// ─── Test 3: §14 — Aturan Histori dan Immutability Periode ───────────────────
console.log("Test 3: §14 — Aturan Histori dan Immutability Periode");
assert.equal(INVARIANT_IMMUTABILITY_PERIODE.SNAPSHOT_IMMUTABLE, true);
const requiredFields = [
  "nama_snapshot",
  "jenis_kelamin_snapshot",
  "tanggal_lahir_snapshot",
  "no_kk_snapshot",
  "nama_pasangan_snapshot",
  "nama_ayah_snapshot",
  "nama_ibu_snapshot",
  "sasaran_individu_snapshot",
  "status_medis_snapshot",
  "status_keaktifan_snapshot",
  "rt_rw_snapshot",
];
for (const field of requiredFields) {
  assert.ok(
    (INVARIANT_IMMUTABILITY_PERIODE.FIELD_IDENTITAS_HISTORIS as readonly string[]).includes(field),
    `Field ${field} harus terdaftar sebagai identitas historis snapshot`,
  );
}
console.log("  ✓ §14 passed");

// ─── Test 4: §15 — Konsistensi Agregasi & Deduplikasi ─────────────────────────
console.log("Test 4: §15 — Konsistensi Agregasi & Deduplikasi");

// 4a. hitungTidakDatang selalu >= 0
assert.equal(hitungTidakDatang(10, 6), 4);
assert.equal(hitungTidakDatang(10, 10), 0);
assert.equal(hitungTidakDatang(10, 15), 0, "Tidak Datang tidak boleh bernilai negatif");

// 4b. assertKonsistensiSnapshotDatang
const dummySnapshotRows: SnapshotPeriodeRow[] = [
  {
    warga_id: 1,
    bulan_tahun: new Date("2026-05-01"),
    status_keaktifan_snapshot: "AKTIF",
    sasaran_individu_snapshot: "Ibu Hamil",
    status_medis_snapshot: "Hamil",
    rt_rw_snapshot: "01",
    nama_snapshot: "Ibu A",
    jenis_kelamin_snapshot: "P",
    tanggal_lahir_snapshot: new Date("1995-01-01"),
    no_kk_snapshot: "3303001",
    nama_pasangan_snapshot: "Pak A",
    nama_ayah_snapshot: null,
    nama_ibu_snapshot: null,
  },
  {
    warga_id: 2,
    bulan_tahun: new Date("2026-05-01"),
    status_keaktifan_snapshot: "AKTIF",
    sasaran_individu_snapshot: "Ibu Nifas",
    status_medis_snapshot: "Nifas",
    rt_rw_snapshot: "01",
    nama_snapshot: "Ibu B",
    jenis_kelamin_snapshot: "P",
    tanggal_lahir_snapshot: new Date("1996-02-02"),
    no_kk_snapshot: "3303002",
    nama_pasangan_snapshot: "Pak B",
    nama_ayah_snapshot: null,
    nama_ibu_snapshot: null,
  },
];

// Valid case: Datang hanya berisi warga yang ada di snapshot
const validDatangMap = new Map<number, DataDatang>([
  [1, { warga_id: 1, jumlah_kunjungan: 2 }], // 2 kunjungan, tetap 1 sasaran
]);
assert.doesNotThrow(() => {
  assertKonsistensiSnapshotDatang(dummySnapshotRows, validDatangMap);
});

// Invalid case: Ada warga di Datang yang TIDAK ada di snapshot
const invalidDatangMap = new Map<number, DataDatang>([
  [1, { warga_id: 1, jumlah_kunjungan: 1 }],
  [999, { warga_id: 999, jumlah_kunjungan: 1 }], // tidak ada di snapshot!
]);
assert.throws(
  () => {
    assertKonsistensiSnapshotDatang(dummySnapshotRows, invalidDatangMap);
  },
  {
    name: "Error",
    message: /Pelanggaran §15: warga_id 999 ditemukan dalam data Datang tetapi tidak ada dalam snapshot periode/,
  },
);
console.log("  ✓ §15 passed");

// ─── Test 5: §16 — Time-Check dan Laporan Januari–Desember ────────────────────
console.log("Test 5: §16 — Time-Check dan Laporan Januari–Desember");

// 5a. isBulanMasaDepan
assert.equal(isBulanMasaDepan(1, 2020), false, "Bulan di tahun lalu bukan masa depan");
assert.equal(isBulanMasaDepan(12, 2099), true, "Tahun 2099 pasti masa depan");

// 5b. formatNilaiNumerik
// Bulan masa lalu (mis. Jan 2020) dengan data
const numData = formatNilaiNumerik(15, 1, 2020);
assert.equal(numData.tipe, "data");
assert.equal(resolveNilaiNumerik(numData), 15);

// Bulan masa lalu (mis. Jan 2020) nihil -> nihil_aktif (0)
const numNihil = formatNilaiNumerik(null, 1, 2020);
assert.equal(numNihil.tipe, "nihil_aktif");
assert.equal(resolveNilaiNumerik(numNihil), 0, "Numerik nihil pada periode aktif harus 0");

// Bulan masa depan (mis. Des 2099) -> blank (null)
const numFuture = formatNilaiNumerik(10, 12, 2099);
assert.equal(numFuture.tipe, "blank");
assert.equal(resolveNilaiNumerik(numFuture), null, "Masa depan harus blank (null)");

// 5c. formatNilaiTeks
// Bulan masa lalu dengan data
const teksData = formatNilaiTeks("Normal", 1, 2020);
assert.equal(teksData.tipe, "data");
assert.equal(resolveNilaiTeks(teksData), "Normal");

// Bulan masa lalu nihil -> nihil_aktif ("-")
const teksNihil = formatNilaiTeks(null, 1, 2020);
assert.equal(teksNihil.tipe, "nihil_aktif");
assert.equal(resolveNilaiTeks(teksNihil), "-", "Teks nihil pada periode aktif harus '-'");

// Bulan masa depan -> blank (null)
const teksFuture = formatNilaiTeks("Normal", 12, 2099);
assert.equal(teksFuture.tipe, "blank");
assert.equal(resolveNilaiTeks(teksFuture), null, "Masa depan teks harus blank (null)");

// 5d. Rentang tanggal periode
const rentangJan = resolveRentangBulan(1, 2026);
assert.equal(rentangJan.gte.toISOString(), "2026-01-01T00:00:00.000Z");
assert.equal(rentangJan.lt.toISOString(), "2026-02-01T00:00:00.000Z");

const rentangDes = resolveRentangBulan(12, 2026);
assert.equal(rentangDes.gte.toISOString(), "2026-12-01T00:00:00.000Z");
assert.equal(rentangDes.lt.toISOString(), "2027-01-01T00:00:00.000Z");

const rentangThn = resolveRentangTahun(2026);
assert.equal(rentangThn.gte.toISOString(), "2026-01-01T00:00:00.000Z");
assert.equal(rentangThn.lt.toISOString(), "2027-01-01T00:00:00.000Z");

// 5e. Ruang berlaku Datang/Tidak Datang (§5.1, §18 poin 22)
assert.equal(hasDatangTidakDatang("Ibu Hamil/Nifas/Menyusui"), true);
assert.equal(hasDatangTidakDatang("Bayi/Balita/Apras"), true);
assert.equal(hasDatangTidakDatang("Anak/Remaja"), true);
assert.equal(hasDatangTidakDatang("Dewasa/Lansia"), false, "Dewasa/Lansia TIDAK menampilkan kolom Datang/Tidak Datang");

console.log("  ✓ §16 passed");
console.log("\n=== All Tests Passed Successfully! ===");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
