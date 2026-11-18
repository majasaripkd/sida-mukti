import assert from "node:assert/strict";
import {
  PUMA_JENIS_KELAMIN_OPTIONS,
  PUMA_USIA_OPTIONS,
  PUMA_MEROKOK_OPTIONS,
  PUMA_YA_TIDAK_OPTIONS,
  getBobotPumaJenisKelamin,
  getChipPumaJenisKelamin,
  getBobotPumaUsia,
  getChipPumaUsia,
  getBobotPumaMerokok,
  getBobotPumaPertanyaanBiner,
  hitungSkorPumaK3,
  getKategoriPumaK3,
  evaluasiIndikatorSection5DewasaLansia,
  section5DewasaLansiaSchema,
  GEJALA_TBC_K3_OPTIONS,
  evaluasiIndikatorSection6DewasaLansia,
  section6DewasaLansiaSchema,
  KONTRASEPSI_K3_OPTIONS,
  section7DewasaLansiaSchema,
  EDUKASI_RUJUK_K3_OPTIONS,
  section8DewasaLansiaSchema,
  formDewasaLansiaFullSchema,
} from "../src/lib/validations/k3-dewasa-lansia";

console.log("=== Running Tests: K3 Dewasa/Lansia Section 5, 6, 7, 8 ===");

// ─── Test 1: Konstanta Opsi Choice Chips Section 5, 6, 7, 8 ──────────────────
console.log("Test 1: Konstanta Opsi Choice Chips Section 5, 6, 7, 8");

assert.deepEqual(PUMA_JENIS_KELAMIN_OPTIONS, [
  "Perempuan = 0",
  "Laki-Laki = 1",
]);

assert.deepEqual(PUMA_USIA_OPTIONS, [
  "40-49 = 0",
  "50-59 = 1",
  ">= 60 = 2",
]);

assert.deepEqual(PUMA_MEROKOK_OPTIONS, [
  "Tidak = 0",
  "< 20 Bungkus pertahun = 0",
  "20-30 Bungkus pertahun = 1",
  "> 30 Bungkus pertahun = 2",
]);

assert.deepEqual(PUMA_YA_TIDAK_OPTIONS, [
  "Tidak = 0",
  "Ya = 1",
]);

assert.deepEqual(GEJALA_TBC_K3_OPTIONS, [
  "Ya",
  "Tidak",
]);

assert.deepEqual(KONTRASEPSI_K3_OPTIONS, [
  "Ya",
  "Tidak",
]);

assert.deepEqual(EDUKASI_RUJUK_K3_OPTIONS, [
  "Ya",
  "Tidak",
]);

console.log("✓ Test 1 Passed: Seluruh konstanta opsi Choice Chips sesuai dokumen sumber");

// ─── Test 2: Auto-Mapping & Bobot Jenis Kelamin PUMA (Master Warga) ────────────
console.log("Test 2: Auto-Mapping & Bobot Jenis Kelamin PUMA");

assert.equal(getBobotPumaJenisKelamin("Laki-laki"), 1);
assert.equal(getBobotPumaJenisKelamin("Laki-Laki"), 1);
assert.equal(getBobotPumaJenisKelamin("Laki–Laki"), 1);
assert.equal(getBobotPumaJenisKelamin("Perempuan"), 0);
assert.equal(getBobotPumaJenisKelamin(null), 0);
assert.equal(getBobotPumaJenisKelamin(undefined), 0);

assert.equal(getChipPumaJenisKelamin("Laki-laki"), "Laki-Laki = 1");
assert.equal(getChipPumaJenisKelamin("Perempuan"), "Perempuan = 0");

console.log("✓ Test 2 Passed: Auto-mapping Jenis Kelamin dan bobot PUMA terverifikasi");

// ─── Test 3: Auto-Mapping & Bobot Usia PUMA ──────────────────────────────────
console.log("Test 3: Auto-Mapping & Bobot Usia PUMA");

// Usia < 40 tahun tidak eligible (returns null)
assert.equal(getBobotPumaUsia(18), null);
assert.equal(getBobotPumaUsia(39), null);
assert.equal(getChipPumaUsia(25), null);

// 40–49 tahun = 0
assert.equal(getBobotPumaUsia(40), 0);
assert.equal(getBobotPumaUsia(45), 0);
assert.equal(getBobotPumaUsia(49), 0);
assert.equal(getChipPumaUsia(45), "40-49 = 0");

// 50–59 tahun = 1
assert.equal(getBobotPumaUsia(50), 1);
assert.equal(getBobotPumaUsia(55), 1);
assert.equal(getBobotPumaUsia(59), 1);
assert.equal(getChipPumaUsia(55), "50-59 = 1");

// >= 60 tahun = 2
assert.equal(getBobotPumaUsia(60), 2);
assert.equal(getBobotPumaUsia(70), 2);
assert.equal(getBobotPumaUsia(90), 2);
assert.equal(getChipPumaUsia(65), ">= 60 = 2");

console.log("✓ Test 3 Passed: Auto-mapping Usia dan bobot PUMA terverifikasi");

// ─── Test 4: Bobot Merokok & Pertanyaan Biner ─────────────────────────────────
console.log("Test 4: Bobot Merokok & Pertanyaan Biner");

assert.equal(getBobotPumaMerokok("Tidak = 0"), 0);
assert.equal(getBobotPumaMerokok("< 20 Bungkus pertahun = 0"), 0);
assert.equal(getBobotPumaMerokok("20-30 Bungkus pertahun = 1"), 1);
assert.equal(getBobotPumaMerokok("> 30 Bungkus pertahun = 2"), 2);

assert.equal(getBobotPumaPertanyaanBiner("Ya = 1"), 1);
assert.equal(getBobotPumaPertanyaanBiner("Tidak = 0"), 0);

console.log("✓ Test 4 Passed: Bobot opsi Merokok dan Pertanyaan biner terverifikasi");

// ─── Test 5: Kalkulasi Skor PUMA — Kondisi 1 (Merokok = "Tidak = 0") ──────────
console.log("Test 5: Kalkulasi Skor PUMA — Kondisi 1 (Merokok = Tidak)");

// Kondisi 1: Dihitung seketika saat "Tidak = 0" dipilih.
// Sisa pertanyaan bobot 0.
// Identifikasi wajib berdasarkan teks "Tidak", BUKAN skor "0".

// 5a. Laki-laki (1), Usia 45 (0), Merokok Tidak (0) -> Total = 1
assert.equal(
  hitungSkorPumaK3({
    jenisKelamin: "Laki-laki",
    usia: 45,
    merokok: "Tidak = 0",
  }),
  1,
);

// 5b. Perempuan (0), Usia 65 (2), Merokok Tidak (0) -> Total = 2
assert.equal(
  hitungSkorPumaK3({
    jenisKelamin: "Perempuan",
    usia: 65,
    merokok: "Tidak = 0",
  }),
  2,
);

// 5c. Laki-laki (1), Usia 55 (1), Merokok Tidak (0) -> Total = 2
assert.equal(
  hitungSkorPumaK3({
    jenisKelamin: "Laki-laki",
    usia: 55,
    merokok: "Tidak = 0",
  }),
  2,
);

console.log("✓ Test 5 Passed: Kondisi 1 (Merokok = Tidak) langsung mengalkulasi skor dengan bobot sisa pertanyaan 0");

// ─── Test 6: Kalkulasi Skor PUMA — Kondisi 2 (Sasaran Perokok) ───────────────
console.log("Test 6: Kalkulasi Skor PUMA — Kondisi 2 (Sasaran Perokok)");

// 6a. Kasus penting: "< 20 Bungkus pertahun = 0" memiliki bobot 0,
// TETAPI teks bukan "Tidak"!
// Sistem TIDAK boleh memicu Kondisi 1 karena aturan dokumen menyatakan:
// "trigger tidak boleh menggunakan akumulasi skor 0 sebagai dasar identifikasi".
// Sistem wajib menunggu sampai seluruh pertanyaan kuesioner 4–7 diisi lengkap!
assert.equal(
  hitungSkorPumaK3({
    jenisKelamin: "Laki-laki",
    usia: 45,
    merokok: "< 20 Bungkus pertahun = 0",
    napasPendek: null, // belum lengkap
    dahak: null,
    batuk: null,
    spirometri: null,
  }),
  null, // Menunggu pertanyaan 4–7
);

// 6b. Setelah pertanyaan 4–7 terisi lengkap untuk perokok < 20 bungkus:
// Laki-laki (1) + Usia 45 (0) + Merokok <20 (0) + Napas Ya (1) + Dahak Ya (1) + Batuk Ya (1) + Spirometri Ya (1) = 5
assert.equal(
  hitungSkorPumaK3({
    jenisKelamin: "Laki-laki",
    usia: 45,
    merokok: "< 20 Bungkus pertahun = 0",
    napasPendek: "Ya = 1",
    dahak: "Ya = 1",
    batuk: "Ya = 1",
    spirometri: "Ya = 1",
  }),
  5,
);

// 6c. Perokok 20–30 Bungkus pertahun = 1:
// Laki-laki (1) + Usia 60 (2) + Merokok 20–30 (1) + Napas (1) + Dahak (1) + Batuk (1) + Spirometri (1) = 8
assert.equal(
  hitungSkorPumaK3({
    jenisKelamin: "Laki-laki",
    usia: 60,
    merokok: "20-30 Bungkus pertahun = 1",
    napasPendek: "Ya = 1",
    dahak: "Ya = 1",
    batuk: "Ya = 1",
    spirometri: "Ya = 1",
  }),
  8,
);

// 6d. Perokok > 30 Bungkus pertahun = 2:
// Perempuan (0) + Usia 50 (1) + Merokok >30 (2) + Napas (0) + Dahak (1) + Batuk (0) + Spirometri (1) = 5
assert.equal(
  hitungSkorPumaK3({
    jenisKelamin: "Perempuan",
    usia: 50,
    merokok: "> 30 Bungkus pertahun = 2",
    napasPendek: "Tidak = 0",
    dahak: "Ya = 1",
    batuk: "Tidak = 0",
    spirometri: "Ya = 1",
  }),
  5,
);

// 6e. Jika ada salah satu pertanyaan 4–7 yang belum terisi pada perokok -> null
assert.equal(
  hitungSkorPumaK3({
    jenisKelamin: "Laki-laki",
    usia: 60,
    merokok: "> 30 Bungkus pertahun = 2",
    napasPendek: "Ya = 1",
    dahak: "Ya = 1",
    batuk: null, // belum terisi
    spirometri: "Ya = 1",
  }),
  null,
);

console.log("✓ Test 6 Passed: Kondisi 2 (Sasaran Perokok) menunggu pengisian lengkap dan mengalkulasi dengan benar");

// ─── Test 7: Batas Usia 18–39 Tahun (Section 5 Dikunci Penuh) ────────────────
console.log("Test 7: Batas Usia 18–39 Tahun");

assert.equal(
  hitungSkorPumaK3({
    jenisKelamin: "Laki-laki",
    usia: 35,
    merokok: "Tidak = 0",
  }),
  null,
);

assert.equal(
  hitungSkorPumaK3({
    jenisKelamin: "Perempuan",
    usia: 25,
    merokok: "20-30 Bungkus pertahun = 1",
    napasPendek: "Ya = 1",
    dahak: "Ya = 1",
    batuk: "Ya = 1",
    spirometri: "Ya = 1",
  }),
  null,
);

console.log("✓ Test 7 Passed: Usia < 40 tahun menghasilkan null (Section 5 dikunci)");

// ─── Test 8: Evaluasi Indikator Rujuk Section 5 ──────────────────────────────
console.log("Test 8: Evaluasi Indikator Rujuk Section 5");

// Helper text: "Jika sasaran menjawab dengan score >6, maka sasaran wajib dirujuk"
// Skor > 6 -> Merah ("Wajib Rujuk!")
assert.equal(evaluasiIndikatorSection5DewasaLansia(7), true);
assert.equal(evaluasiIndikatorSection5DewasaLansia(8), true);
assert.equal(evaluasiIndikatorSection5DewasaLansia(10), true);

// Skor <= 6 -> Hijau Daun Segar ("Tidak Wajib Rujuk")
assert.equal(evaluasiIndikatorSection5DewasaLansia(6), false);
assert.equal(evaluasiIndikatorSection5DewasaLansia(5), false);
assert.equal(evaluasiIndikatorSection5DewasaLansia(0), false);
assert.equal(evaluasiIndikatorSection5DewasaLansia(null), false);

// Kategori skor PUMA
assert.equal(getKategoriPumaK3(7), ">6");
assert.equal(getKategoriPumaK3(6), "<=6");
assert.equal(getKategoriPumaK3(0), "<=6");
assert.equal(getKategoriPumaK3(null), null);

console.log("✓ Test 8 Passed: Indikator rujuk Section 5 dan kategori skor tervalidasi");

// ─── Test 9: Evaluasi Indikator Rujuk Section 6 (Skrining Gejala TBC) ─────────
console.log("Test 9: Evaluasi Indikator Rujuk Section 6 (TBC)");

// Helper text: "Jika 2 gejala terpenuhi, maka sasaran wajib rujuk"

// 0 gejala Ya -> false
assert.equal(
  evaluasiIndikatorSection6DewasaLansia({
    batuk_terus_menerus: "Tidak",
    demam_lebih_2_minggu: "Tidak",
    bb_tidak_naik_atau_turun_2_bulan: "Tidak",
    kontak_erat_pasien_tbc: "Tidak",
  }),
  false,
);

// 1 gejala Ya -> false
assert.equal(
  evaluasiIndikatorSection6DewasaLansia({
    batuk_terus_menerus: "Ya",
    demam_lebih_2_minggu: "Tidak",
    bb_tidak_naik_atau_turun_2_bulan: "Tidak",
    kontak_erat_pasien_tbc: "Tidak",
  }),
  false,
);

// 2 gejala Ya -> true ("Wajib Rujuk!")
assert.equal(
  evaluasiIndikatorSection6DewasaLansia({
    batuk_terus_menerus: "Ya",
    demam_lebih_2_minggu: "Ya",
    bb_tidak_naik_atau_turun_2_bulan: "Tidak",
    kontak_erat_pasien_tbc: "Tidak",
  }),
  true,
);

// 3 gejala Ya -> true ("Wajib Rujuk!")
assert.equal(
  evaluasiIndikatorSection6DewasaLansia({
    batuk_terus_menerus: "Ya",
    demam_lebih_2_minggu: "Ya",
    bb_tidak_naik_atau_turun_2_bulan: "Ya",
    kontak_erat_pasien_tbc: "Tidak",
  }),
  true,
);

// 4 gejala Ya -> true ("Wajib Rujuk!")
assert.equal(
  evaluasiIndikatorSection6DewasaLansia({
    batuk_terus_menerus: "Ya",
    demam_lebih_2_minggu: "Ya",
    bb_tidak_naik_atau_turun_2_bulan: "Ya",
    kontak_erat_pasien_tbc: "Ya",
  }),
  true,
);

console.log("✓ Test 9 Passed: Indikator rujuk Section 6 (TBC: 2 gejala terpenuhi) terverifikasi");

// ─── Test 10: Zod Schema Section 5 — Nullable / Opsional ─────────────────────
console.log("Test 10: Zod Schema Section 5");

// Sasaran usia 18–39 tahun (Section 5 kosong): simpan tidak terblokir
const s5Empty = section5DewasaLansiaSchema.parse({});
assert.equal(s5Empty.skor_puma, undefined);

// Sasaran usia >= 40 tahun dengan data lengkap
const s5Full = section5DewasaLansiaSchema.parse({
  puma_jenis_kelamin: "Laki-Laki = 1",
  puma_usia: "50-59 = 1",
  puma_merokok: "20-30 Bungkus pertahun = 1",
  puma_napas_pendek: "Ya = 1",
  puma_dahak: "Ya = 1",
  puma_batuk: "Ya = 1",
  puma_spirometri: "Ya = 1",
  skor_puma: 8,
  puma_kategori: ">6",
});
assert.equal(s5Full.skor_puma, 8);
assert.equal(s5Full.puma_kategori, ">6");

// Sasaran memilih Tidak = 0 (pertanyaan 4–7 null): simpan tidak terblokir
const s5Tidak = section5DewasaLansiaSchema.parse({
  puma_jenis_kelamin: "Laki-Laki = 1",
  puma_usia: "40-49 = 0",
  puma_merokok: "Tidak = 0",
  puma_napas_pendek: null,
  puma_dahak: null,
  puma_batuk: null,
  puma_spirometri: null,
  skor_puma: 1,
  puma_kategori: "<=6",
});
assert.equal(s5Tidak.skor_puma, 1);

console.log("✓ Test 10 Passed: Zod Schema Section 5 tervalidasi");

// ─── Test 11: Zod Schema Section 6 ───────────────────────────────────────────
console.log("Test 11: Zod Schema Section 6");

const s6Parsed = section6DewasaLansiaSchema.parse({
  batuk_terus_menerus: "Ya",
  demam_lebih_2_minggu: "Tidak",
  bb_tidak_naik_atau_turun_2_bulan: "Ya",
  kontak_erat_pasien_tbc: "Tidak",
});
assert.equal(s6Parsed.batuk_terus_menerus, "Ya");
assert.equal(s6Parsed.demam_lebih_2_minggu, "Tidak");

// Kosong juga valid (opsional/nullable)
const s6Empty = section6DewasaLansiaSchema.parse({});
assert.equal(s6Empty.batuk_terus_menerus, undefined);

console.log("✓ Test 11 Passed: Zod Schema Section 6 tervalidasi");

// ─── Test 12: Zod Schema Section 7 ───────────────────────────────────────────
console.log("Test 12: Zod Schema Section 7");

const s7Ya = section7DewasaLansiaSchema.parse({
  usia_dewasa_alat_kontrasepsi: "Ya",
});
assert.equal(s7Ya.usia_dewasa_alat_kontrasepsi, "Ya");

// Usia >= 60 tahun (dikunci / dibiarkan kosong): simpan tidak terblokir
const s7Empty = section7DewasaLansiaSchema.parse({});
assert.equal(s7Empty.usia_dewasa_alat_kontrasepsi, undefined);

const s7Null = section7DewasaLansiaSchema.parse({
  usia_dewasa_alat_kontrasepsi: null,
});
assert.equal(s7Null.usia_dewasa_alat_kontrasepsi, null);

console.log("✓ Test 12 Passed: Zod Schema Section 7 tervalidasi");

// ─── Test 13: Zod Schema Section 8 ───────────────────────────────────────────
console.log("Test 13: Zod Schema Section 8");

const s8Parsed = section8DewasaLansiaSchema.parse({
  edukasi: "Ya",
  keterangan_edukasi: "Edukasi pola hidup sehat dan kurangi konsumsi garam",
  rujuk: "Ya",
  keterangan_rujuk: "Dirujuk ke Poli Penyakit Dalam untuk pemeriksaan PPOK lanjut",
});
assert.equal(s8Parsed.edukasi, "Ya");
assert.equal(s8Parsed.rujuk, "Ya");

const s8Tidak = section8DewasaLansiaSchema.parse({
  edukasi: "Tidak",
  keterangan_edukasi: "Pasien menolak karena sedang terburu-buru",
  rujuk: "Tidak",
  keterangan_rujuk: null,
});
assert.equal(s8Tidak.edukasi, "Tidak");

console.log("✓ Test 13 Passed: Zod Schema Section 8 tervalidasi");

// ─── Test 14: Combined Full Schema Form Dewasa/Lansia ────────────────────────
console.log("Test 14: Combined Full Schema Form Dewasa/Lansia");

const fullPayload = formDewasaLansiaFullSchema.parse({
  usia: 48,
  nama_ayah: "Bapak Ahmad",
  nama_ibu: "Ibu Siti",
  no_hp: "081234567890",
  riwayat_keluarga_penyakit: ["Hipertensi"],
  riwayat_diri_sendiri: ["Kolesterol Tinggi"],
  perilaku_berisiko_diri_sendiri: ["Merokok (YA/TIDAK)"],
  waktu_ke_posyandu: new Date(),
  berat_badan: 65,
  tinggi_badan: 168,
  imt: 23.03,
  imt_klasifikasi: "Normal (N)",
  is_imt_overridden: false,
  lingkar_perut: 82,
  sistole: 120,
  diastole: 78,
  tekanan_darah: "Normal (N)",
  gula_darah: "Normal (N)",
  tes_hitungan_jari_mata_kanan: "Normal",
  tes_hitungan_jari_mata_kiri: "Normal",
  tes_berbisik_telinga_kanan: "Normal",
  tes_berbisik_telinga_kiri: "Normal",
  puma_jenis_kelamin: "Laki-Laki = 1",
  puma_usia: "40-49 = 0",
  puma_merokok: "Tidak = 0",
  puma_napas_pendek: null,
  puma_dahak: null,
  puma_batuk: null,
  puma_spirometri: null,
  skor_puma: 1,
  puma_kategori: "<=6",
  batuk_terus_menerus: "Tidak",
  demam_lebih_2_minggu: "Tidak",
  bb_tidak_naik_atau_turun_2_bulan: "Tidak",
  kontak_erat_pasien_tbc: "Tidak",
  usia_dewasa_alat_kontrasepsi: "Ya",
  edukasi: "Ya",
  keterangan_edukasi: "Konsultasi nutrisi seimbang",
  rujuk: "Tidak",
  keterangan_rujuk: "",
});

assert.equal(fullPayload.usia, 48);
assert.equal(fullPayload.skor_puma, 1);
assert.equal(fullPayload.edukasi, "Ya");
assert.equal(fullPayload.rujuk, "Tidak");

console.log("✓ Test 14 Passed: Full Schema Form Dewasa/Lansia berhasil memvalidasi payload lengkap");

console.log("\n=== ALL TESTS PASSED SUCCESSFULLY! ===");
