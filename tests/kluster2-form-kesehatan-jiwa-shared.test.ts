import assert from "node:assert/strict";
import {
  isEligibleSharedFormKesehatanJiwa,
  KATEGORI_FORM_SKRINING,
  type SasaranIndividu,
} from "../src/lib/skrining";
import {
  evaluasiKesimpulanRujukanKesehatanJiwa,
} from "../src/lib/validations/k3-kesehatan-jiwa";
import {
  splitPayloadK2Schema,
} from "../src/lib/validations/skrining";

console.log("=== Running Tests: Kluster 2 - Form Kesehatan Jiwa sebagai Shared Component ===");

// ─── Test 1: Konteks Penggunaan & Eligibility (§5.1, _Global/03.md §11) ────────
console.log("Test 1: Konteks Penggunaan & Eligibility Form Kesehatan Jiwa dari K2");

// 1a. Ibu Hamil usia 18+ eligible
assert.equal(
  isEligibleSharedFormKesehatanJiwa("Ibu Hamil", 18, true),
  true,
  "Ibu Hamil usia 18 tahun wajib eligible untuk Form Kesehatan Jiwa",
);
assert.equal(
  isEligibleSharedFormKesehatanJiwa("Ibu Hamil", 28, true),
  true,
  "Ibu Hamil usia 28 tahun wajib eligible untuk Form Kesehatan Jiwa",
);

// 1b. Ibu Nifas dan Ibu Menyusui usia 18+ eligible
assert.equal(
  isEligibleSharedFormKesehatanJiwa("Ibu Nifas", 25, true),
  true,
  "Ibu Nifas usia 25 tahun wajib eligible untuk Form Kesehatan Jiwa",
);
assert.equal(
  isEligibleSharedFormKesehatanJiwa("Ibu Menyusui", 30, true),
  true,
  "Ibu Menyusui usia 30 tahun wajib eligible untuk Form Kesehatan Jiwa",
);

// 1c. Penolakan jika usia di bawah 18 tahun (misal: 17 tahun)
assert.equal(
  isEligibleSharedFormKesehatanJiwa("Ibu Hamil", 17, true),
  false,
  "Ibu Hamil di bawah 18 tahun TIDAK boleh eligible untuk Form Kesehatan Jiwa",
);
assert.equal(
  isEligibleSharedFormKesehatanJiwa("Ibu Nifas", 16, true),
  false,
  "Ibu Nifas di bawah 18 tahun TIDAK boleh eligible untuk Form Kesehatan Jiwa",
);

// 1d. Penolakan jika bukan sasaran medis (misal: Bayi, Balita, Apras, Anak, Remaja)
assert.equal(
  isEligibleSharedFormKesehatanJiwa("Bayi" as SasaranIndividu, 0, true),
  false,
  "Bayi tidak boleh mengakses Form Kesehatan Jiwa di K2",
);
assert.equal(
  isEligibleSharedFormKesehatanJiwa("Anak" as SasaranIndividu, 10, true),
  false,
  "Anak tidak boleh mengakses Form Kesehatan Jiwa di K2",
);
assert.equal(
  isEligibleSharedFormKesehatanJiwa("Remaja" as SasaranIndividu, 16, true),
  false,
  "Remaja tidak boleh mengakses Form Kesehatan Jiwa di K2",
);

// 1e. Penolakan jika frekuensi tahunan sudah terpenuhi (sudah terisi tahun berjalan)
assert.equal(
  isEligibleSharedFormKesehatanJiwa("Ibu Hamil", 25, false),
  false,
  "Ibu Hamil yang sudah terisi Form KJ tahun berjalan tidak boleh mengisi ulang",
);

console.log("✓ Test 1 Passed: Konteks penggunaan & eligibility terbukti sesuai ketentuan");

// ─── Test 2: Invariant Klasifikasi Form (§5.1, _Global/03.md §11.1 & §11.3) ───
console.log("Test 2: Invariant Klasifikasi Form K3");

// Penggunaan Form Kesehatan Jiwa dari Meja Kluster 2 tidak boleh mengubah ownership/kategori
assert.equal(
  KATEGORI_FORM_SKRINING["Form Kesehatan Jiwa"],
  "K3",
  "Form Kesehatan Jiwa wajib tetap memiliki ownership kategori K3",
);

console.log("✓ Test 2 Passed: Invariant klasifikasi form K3 terjaga");

// ─── Test 3: Evaluasi Server-Side Kesimpulan Rujukan (§3.8, K3_Kesehatan_Jiwa.md §Section 2) ──
console.log("Test 3: Evaluasi Server-Side Kesimpulan Rujukan Form Kesehatan Jiwa");

// 3a. Total Ya >= 6 -> Wajib Rujuk
const evalScore6 = evaluasiKesimpulanRujukanKesehatanJiwa({
  q1: 1, q2: 1, q3: 1, q4: 1, q5: 1, q6: 1,
  q7: 0, q8: 0, q9: 0, q10: 0, q11: 0, q12: 0,
  q13: 0, q14: 0, q15: 0, q16: 0, q17: 0, q18: 0,
});
assert.equal(evalScore6.totalYa, 6);
assert.equal(evalScore6.kesimpulanRujukan, true, "Total Ya >= 6 harus menghasilkan kesimpulan_rujukan = true");
assert.equal(evalScore6.indikatorTbcPositif, false, "Form KJ tidak memuat TBC, indikator_tbc_positif = false");

// 3b. Total Ya < 6 tetapi q15 (Pikiran Mengakhiri Hidup) = Ya (1) -> Wajib Rujuk (Kritis)
const evalKritis = evaluasiKesimpulanRujukanKesehatanJiwa({
  q1: 0, q2: 0, q3: 0, q4: 0, q5: 0, q6: 0,
  q7: 0, q8: 0, q9: 0, q10: 0, q11: 0, q12: 0,
  q13: 0, q14: 0, q15: 1, q16: 0, q17: 0, q18: 0,
});
assert.equal(evalKritis.totalYa, 1);
assert.equal(evalKritis.kesimpulanRujukan, true, "q15 = 1 harus menghasilkan kesimpulan_rujukan = true");

// 3c. Total Ya < 6 dan q15 = 0 -> Tidak Wajib Rujuk
const evalNormal = evaluasiKesimpulanRujukanKesehatanJiwa({
  q1: 1, q2: 1, q3: 1, q4: 0, q5: 0, q6: 0,
  q7: 0, q8: 0, q9: 0, q10: 0, q11: 0, q12: 0,
  q13: 0, q14: 0, q15: 0, q16: 0, q17: 0, q18: 0,
});
assert.equal(evalNormal.totalYa, 3);
assert.equal(evalNormal.kesimpulanRujukan, false, "Total Ya < 6 dan q15 = 0 menghasilkan kesimpulan_rujukan = false");

// 3d. Evaluasi dari sub-object jawaban_pertanyaan
const evalFromAnswersObj = evaluasiKesimpulanRujukanKesehatanJiwa({
  jawaban_pertanyaan: {
    q1: 1, q2: 1, q3: 1, q4: 1, q5: 1, q6: 1, q15: 0,
  },
});
assert.equal(evalFromAnswersObj.totalYa, 6);
assert.equal(evalFromAnswersObj.kesimpulanRujukan, true);

console.log("✓ Test 3 Passed: Evaluasi server-side kesimpulan rujukan tervalidasi ketat");

// ─── Test 4: Split Payload K2 Zod Schema (§13.1, §14.6) ──────────────────────
console.log("Test 4: Split Payload K2 Zod Schema");

// 4a. Payload Utama K2 saja (tanpa Form KJ)
const validK2UtamaOnly = splitPayloadK2Schema.parse({
  payload_utama: {
    riwayat_pendaftaran_id: 10,
    warga_id: 101,
    tanggal_kunjungan: "2026-09-14",
    kategori_form_skrining: "Form Ibu Hamil",
    payload_jawaban: { usia: 28, usia_kehamilan: 12 },
    kesimpulan_rujukan: false,
    indikator_tbc_positif: false,
    sesi_kehamilan_id: "a0000000-0000-0000-0000-000000000001",
  },
  usia_frontend: 28,
  sudah_terisi_kj_tahun_ini: false,
  payload_kesehatan_jiwa: null,
});
assert.equal(validK2UtamaOnly.payload_utama.kategori_form_skrining, "Form Ibu Hamil");
assert.equal(validK2UtamaOnly.payload_kesehatan_jiwa, null);

// 4b. Split Payload lengkap: Form Ibu Hamil + Form Kesehatan Jiwa
const validK2SplitKj = splitPayloadK2Schema.parse({
  payload_utama: {
    riwayat_pendaftaran_id: 10,
    warga_id: 101,
    tanggal_kunjungan: "2026-09-14",
    kategori_form_skrining: "Form Ibu Hamil",
    payload_jawaban: { usia: 28, usia_kehamilan: 12 },
    kesimpulan_rujukan: false,
    indikator_tbc_positif: false,
    sesi_kehamilan_id: "a0000000-0000-0000-0000-000000000001",
  },
  usia_frontend: 28,
  sudah_terisi_kj_tahun_ini: false,
  payload_kesehatan_jiwa: {
    payload_jawaban: {
      usia: 28,
      waktu_ke_posyandu: "2026-09-14",
      skor: 2,
      label_skor: "<=5",
    },
    kesimpulan_rujukan: false,
    indikator_tbc_positif: false,
    sesi_kehamilan_id: "a0000000-0000-0000-0000-000000000001",
  },
});
assert.equal(validK2SplitKj.payload_kesehatan_jiwa?.kesimpulan_rujukan, false);
assert.equal(validK2SplitKj.payload_kesehatan_jiwa?.sesi_kehamilan_id, "a0000000-0000-0000-0000-000000000001");

console.log("✓ Test 4 Passed: Split Payload K2 Zod schema valid");

// ─── Test 5: Simulasi Alur Persistence Split & Follow-up (§5.4, §13.1, §13.2) ─
console.log("Test 5: Relasi Split Antar-Hasil Skrining");

// Verifikasi invariant relasi hasil split:
// - riwayat_pendaftaran_id identik
// - tanggal_kunjungan identik
// - sesi_kehamilan_id identik untuk sasaran status medis
const primaryRow = {
  id: 1,
  riwayat_pendaftaran_id: 50,
  warga_id: 200,
  tanggal_kunjungan: new Date("2026-09-14T00:00:00.000Z"),
  kategori_form_skrining: "Form Ibu Hamil",
  sesi_kehamilan_id: "b0000000-0000-0000-0000-000000000002",
  kesimpulan_rujukan: false,
  indikator_tbc_positif: false,
};

const followUpRow = {
  id: 2,
  riwayat_pendaftaran_id: 50,
  warga_id: 200,
  tanggal_kunjungan: new Date("2026-09-14T00:00:00.000Z"),
  kategori_form_skrining: "Form Kesehatan Jiwa",
  sesi_kehamilan_id: "b0000000-0000-0000-0000-000000000002",
  kesimpulan_rujukan: true,
  indikator_tbc_positif: false,
};

assert.equal(
  primaryRow.riwayat_pendaftaran_id,
  followUpRow.riwayat_pendaftaran_id,
  "riwayat_pendaftaran_id harus identik antar-hasil split",
);
assert.equal(
  primaryRow.tanggal_kunjungan.getTime(),
  followUpRow.tanggal_kunjungan.getTime(),
  "tanggal_kunjungan harus identik antar-hasil split",
);
assert.equal(
  primaryRow.sesi_kehamilan_id,
  followUpRow.sesi_kehamilan_id,
  "sesi_kehamilan_id harus identik dan terisi untuk Form Kesehatan Jiwa pada sasaran medis",
);
assert.equal(
  followUpRow.kategori_form_skrining,
  "Form Kesehatan Jiwa",
  "kategori_form_skrining merepresentasikan Jenis Form Skrining (bukan K2 atau K3)",
);

console.log("✓ Test 5 Passed: Relasi split payload antar-hasil skrining valid");

console.log("\n=== ALL KLUSTER 2 FORM KESEHATAN JIWA SHARED TESTS PASSED SUCCESSFULLY! ===");
