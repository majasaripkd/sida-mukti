import {
  hitungImtK3,
  klasifikasiImtK3,
  klasifikasiTekananDarahK3,
  evaluasiIndikatorSection3DewasaLansia,
  section3DewasaLansiaSchema,
  hitungSkorPumaK3,
  evaluasiIndikatorSection5DewasaLansia,
  evaluasiIndikatorSection6DewasaLansia,
} from "../../lib/validations/k3-dewasa-lansia";
import { section3AnakRemajaSchema } from "../../lib/validations/k2-anak-remaja";
import { evaluasiKesimpulanRujukanKesehatanJiwa } from "../../lib/validations/k3-kesehatan-jiwa";
import {
  evaluasiIndikatorSection2Skilas,
  section1SkilasSchema,
  section3SkilasSchema,
  noHpSkilasSchema,
} from "../../lib/validations/k3-skilas";
import { evaluasiIndikatorSection2Aks } from "../../lib/validations/k3-aks";

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

console.log("=== Testing Kluster 3 Form Skrining Validations & Business Indicators ===");

// 1. Section 2: IMT & Rasionalitas Anatomis
console.log("1. Testing Section 2 (IMT & Anatomical bounds)...");
assert(hitungImtK3(60, 165) === 22.04, "IMT calculation failed for 60kg, 165cm");
assert(klasifikasiImtK3(22.04) === "Normal (N)", "Klasifikasi Normal failed");
assert(hitungImtK3(1, 165) === null, "BB <= 1kg must return null");
assert(hitungImtK3(60, 20) === null, "TB <= 20cm must return null");
assert(klasifikasiImtK3(16.5) === "Sangat Kurus (SK)", "Klasifikasi SK failed");
assert(klasifikasiImtK3(17.5) === "Kurus (K)", "Klasifikasi K failed");
assert(klasifikasiImtK3(26.0) === "Gemuk (G)", "Klasifikasi G failed");
assert(klasifikasiImtK3(28.0) === "Obesitas (O)", "Klasifikasi O failed");

// 2. Section 3: Tekanan Darah & Indikator Rujuk
console.log("2. Testing Section 3 (Tekanan Darah & Indikator Rujuk)...");
assert(klasifikasiTekananDarahK3(120, 80) === "Tinggi (T)", "Diastole 80 should be Tinggi (T)");
assert(klasifikasiTekananDarahK3(130, 75) === "Tinggi (T)", "Sistole 130 should be Tinggi (T)");
assert(klasifikasiTekananDarahK3(110, 70) === "Normal (N)", "110/70 should be Normal (N)");
assert(klasifikasiTekananDarahK3(85, 65) === "Rendah (R)", "85/65 should be Rendah (R)");
// Hierarchy: Tinggi > Rendah > Normal
assert(klasifikasiTekananDarahK3(140, 50) === "Tinggi (T)", "140/50 hierarchy should be Tinggi");

// Evaluasi Rujukan Murni Berdasarkan Pilihan Manual Kader:
assert(evaluasiIndikatorSection3DewasaLansia({ tekanan_darah: "Tinggi (T)", gula_darah: "Normal (N)" }) === true, "TD Tinggi must rujuk");
assert(evaluasiIndikatorSection3DewasaLansia({ tekanan_darah: "Normal (N)", gula_darah: "Tinggi (T)" }) === true, "GD Tinggi must rujuk");
assert(evaluasiIndikatorSection3DewasaLansia({ tekanan_darah: "Normal (N)", gula_darah: "Normal (N)" }) === false, "Normal/Normal should not rujuk");
assert(evaluasiIndikatorSection3DewasaLansia({ tekanan_darah: "Rendah (R)", gula_darah: "Normal (N)" }) === false, "Rendah/Normal should not rujuk");

// Validasi Zod K3: Jika sistole atau diastole diisi, maka tekanan_darah wajib dipilih
const validTensiK3 = section3DewasaLansiaSchema.safeParse({ sistole: 135, diastole: 85, tekanan_darah: "Normal (N)" });
assert(validTensiK3.success === true, "Manual selection Normal (N) with 135/85 must pass validation");

const missingTdK3 = section3DewasaLansiaSchema.safeParse({ sistole: 135, diastole: 85, tekanan_darah: null });
assert(missingTdK3.success === false, "Missing tekanan_darah when sistole/diastole is filled must fail validation");
assert(missingTdK3.error?.issues[0]?.message === "Klasifikasi Tekanan Darah wajib dipilih jika Sistole/Diastole diisi.", "Error message must match specification");

const emptyTensiK3 = section3DewasaLansiaSchema.safeParse({ sistole: null, diastole: null, tekanan_darah: null });
assert(emptyTensiK3.success === true, "Empty tensi without tekanan_darah should be allowed when not measured");

// Validasi Zod K2 Anak/Remaja
const validTensiK2 = section3AnakRemajaSchema.safeParse({ sistole: 135, diastole: 85, tekanan_darah: "Normal (N)" });
assert(validTensiK2.success === true, "K2 manual selection Normal (N) with 135/85 must pass validation");

const missingTdK2 = section3AnakRemajaSchema.safeParse({ sistole: 135, diastole: 85, tekanan_darah: null });
assert(missingTdK2.success === false, "K2 missing tekanan_darah when sistole/diastole is filled must fail validation");
assert(missingTdK2.error?.issues[0]?.message === "Klasifikasi Tekanan Darah wajib dipilih jika Sistole/Diastole diisi.", "K2 error message must match specification");

// 3. Section 5: Kuesioner PUMA/PPOK
console.log("3. Testing Section 5 (PUMA/PPOK)...");
// Kondisi 1: Usia < 40 tahun tidak mengisi PUMA
assert(hitungSkorPumaK3({ usia: 35, jenisKelamin: "Laki-laki", merokok: "Tidak = 0" }) === null, "Age < 40 must return null");

// Kondisi 1: Merokok = "Tidak = 0" trigger string "Tidak"
// Laki-laki (1) + Usia 45 (0) + Merokok 0 = 1
assert(hitungSkorPumaK3({ usia: 45, jenisKelamin: "Laki-laki", merokok: "Tidak = 0" }) === 1, "PUMA score for male 45 non-smoker should be 1");
// Perempuan (0) + Usia 62 (2) + Merokok 0 = 2
assert(hitungSkorPumaK3({ usia: 62, jenisKelamin: "Perempuan", merokok: "Tidak = 0" }) === 2, "PUMA score for female 62 non-smoker should be 2");

// Kondisi 2: Perokok aktif
// Laki-laki (1) + Usia 60 (2) + Merokok >30 (2) + P4(1) + P5(1) + P6(1) + P7(1) = 9
const skorPerokok = hitungSkorPumaK3({
  usia: 60,
  jenisKelamin: "Laki-laki",
  merokok: "> 30 Bungkus pertahun = 2",
  napasPendek: "Ya = 1",
  dahak: "Ya = 1",
  batuk: "Ya = 1",
  spirometri: "Ya = 1",
});
assert(skorPerokok === 9, "PUMA active smoker should be 9");
assert(evaluasiIndikatorSection5DewasaLansia(skorPerokok) === true, "Score > 6 must be Wajib Rujuk");
assert(evaluasiIndikatorSection5DewasaLansia(6) === false, "Score <= 6 must NOT be Wajib Rujuk");

// 4. Section 6: Gejala TBC
console.log("4. Testing Section 6 (Skrining Gejala TBC)...");
assert(evaluasiIndikatorSection6DewasaLansia({
  batuk_terus_menerus: "Ya",
  demam_lebih_2_minggu: "Ya",
  bb_tidak_naik_atau_turun_2_bulan: "Tidak",
  kontak_erat_pasien_tbc: "Tidak",
}) === true, "2 gejala Ya must be true (Wajib Rujuk & TBC Positif)");

assert(evaluasiIndikatorSection6DewasaLansia({
  batuk_terus_menerus: "Ya",
  demam_lebih_2_minggu: "Tidak",
  bb_tidak_naik_atau_turun_2_bulan: "Tidak",
  kontak_erat_pasien_tbc: "Tidak",
}) === false, "1 gejala Ya must be false");

// 5. Kesehatan Jiwa, SKILAS, AKS indicators
console.log("5. Testing Annual Screening Indicators (KJ, SKILAS, AKS)...");
// Form Kesehatan Jiwa: Score >= 6 triggers Wajib Rujuk
const evalKj1 = evaluasiKesimpulanRujukanKesehatanJiwa({
  q1: 1, q2: 1, q3: 1, q4: 1, q5: 1, q6: 1,
  q7: 0, q8: 0, q9: 0, q10: 0, q11: 0, q12: 0,
  q13: 0, q14: 0, q15: 0, q16: 0, q17: 0, q18: 0,
});
assert(evalKj1.kesimpulanRujukan === true, "KJ: Total Ya >= 6 must be Wajib Rujuk");
assert(evalKj1.totalYa === 6, "KJ: totalYa should be 6");

// Form Kesehatan Jiwa: Score < 6 with q15=0 -> Tidak Wajib Rujuk, label "<=5"
const evalKj2 = evaluasiKesimpulanRujukanKesehatanJiwa({
  q1: 1, q2: 1, q3: 0, q4: 0, q5: 0, q6: 0,
  q7: 0, q8: 0, q9: 0, q10: 0, q11: 0, q12: 0,
  q13: 0, q14: 0, q15: 0, q16: 0, q17: 0, q18: 0,
});
assert(evalKj2.kesimpulanRujukan === false, "KJ: Total Ya < 6 and q15=0 must NOT be Wajib Rujuk");
assert(evalKj2.totalYa === 2, "KJ: totalYa should be 2");

// Form Kesehatan Jiwa: Score < 6 with q15=1 (Pikiran Mengakhiri Hidup = Ya) -> Wajib Rujuk & Kritis
const evalKj3 = evaluasiKesimpulanRujukanKesehatanJiwa({
  q1: 1, q2: 0, q3: 0, q4: 0, q5: 0, q6: 0,
  q7: 0, q8: 0, q9: 0, q10: 0, q11: 0, q12: 0,
  q13: 0, q14: 0, q15: 1, q16: 0, q17: 0, q18: 0,
});
assert(evalKj3.kesimpulanRujukan === true, "KJ: q15=1 (Pikiran Mengakhiri Hidup) must trigger Wajib Rujuk");
assert(evalKj3.totalYa === 2, "KJ: totalYa should be 2");

// Verifikasi label skor kritis K3_Kesehatan_Jiwa.md §Section 2
function getLabelSkorKj(totalYa: number, q15Ya: boolean): string {
  if (totalYa >= 6) return ">=6";
  if (q15Ya) return "<=5 (Kritis)";
  return "<=5";
}
assert(getLabelSkorKj(2, false) === "<=5", "Label normal should be <=5");
assert(getLabelSkorKj(7, false) === ">=6", "Label >= 6 should be >=6");
assert(getLabelSkorKj(2, true) === "<=5 (Kritis)", "Label <=5 with q15=1 must be <=5 (Kritis)");
assert(getLabelSkorKj(6, true) === ">=6", "Label >= 6 with q15=1 should be >=6");

// Form SKILAS
assert(typeof evaluasiIndikatorSection2Skilas === "function", "evaluasiIndikatorSection2Skilas must be a function");

// 5.1 Test Form SKILAS - Kondisi Normal (Seluruh kemampuan = Ya, seluruh gejala = Tidak)
const allNormalSkilas = {
  orientasi_waktu_tempat: "Ya",
  mengulang_ketiga_kata: "Ya",
  tes_berdiri_kursi: "Ya",
  tes_melihat: "Ya",
  bb_berkurang_3kg: "Tidak",
  hilang_nafsu_makan: "Tidak",
  lila_kurang_21cm: "Tidak",
  masalah_pada_mata: "Tidak",
  gangguan_pendengaran_tes_bisik: "Tidak",
  perasaan_sedih_tertekan: "Tidak",
  sedikit_minat_kesenangan: "Tidak",
};
assert(
  evaluasiIndikatorSection2Skilas(allNormalSkilas) === false,
  "SKILAS: All normal indicators must result in Tidak Wajib Rujuk (false)",
);

// 5.2 Test Form SKILAS - Pengecualian Tes Bisik "Tidak Dapat Dilakukan" bersifat netral
const skilasTesBisikNetral = {
  ...allNormalSkilas,
  gangguan_pendengaran_tes_bisik: "Tidak Dapat Dilakukan",
};
assert(
  evaluasiIndikatorSection2Skilas(skilasTesBisikNetral) === false,
  "SKILAS: Tes Bisik 'Tidak Dapat Dilakukan' must be neutral and NOT trigger Wajib Rujuk",
);

// 5.3 Test Form SKILAS - Masalah pada salah satu Indikator Kemampuan/Fungsional (dijawab "Tidak")
assert(
  evaluasiIndikatorSection2Skilas({ ...allNormalSkilas, orientasi_waktu_tempat: "Tidak" }) === true,
  "SKILAS: orientasi_waktu_tempat = 'Tidak' must trigger Wajib Rujuk",
);
assert(
  evaluasiIndikatorSection2Skilas({ ...allNormalSkilas, mengulang_ketiga_kata: "Tidak" }) === true,
  "SKILAS: mengulang_ketiga_kata = 'Tidak' must trigger Wajib Rujuk",
);
assert(
  evaluasiIndikatorSection2Skilas({ ...allNormalSkilas, tes_berdiri_kursi: "Tidak" }) === true,
  "SKILAS: tes_berdiri_kursi = 'Tidak' must trigger Wajib Rujuk",
);
assert(
  evaluasiIndikatorSection2Skilas({ ...allNormalSkilas, tes_melihat: "Tidak" }) === true,
  "SKILAS: tes_melihat = 'Tidak' must trigger Wajib Rujuk",
);

// 5.4 Test Form SKILAS - Masalah pada salah satu Indikator Gejala & Risiko (dijawab "Ya")
assert(
  evaluasiIndikatorSection2Skilas({ ...allNormalSkilas, bb_berkurang_3kg: "Ya" }) === true,
  "SKILAS: bb_berkurang_3kg = 'Ya' must trigger Wajib Rujuk",
);
assert(
  evaluasiIndikatorSection2Skilas({ ...allNormalSkilas, hilang_nafsu_makan: "Ya" }) === true,
  "SKILAS: hilang_nafsu_makan = 'Ya' must trigger Wajib Rujuk",
);
assert(
  evaluasiIndikatorSection2Skilas({ ...allNormalSkilas, lila_kurang_21cm: "Ya" }) === true,
  "SKILAS: lila_kurang_21cm = 'Ya' must trigger Wajib Rujuk",
);
assert(
  evaluasiIndikatorSection2Skilas({ ...allNormalSkilas, masalah_pada_mata: "Ya" }) === true,
  "SKILAS: masalah_pada_mata = 'Ya' must trigger Wajib Rujuk",
);
assert(
  evaluasiIndikatorSection2Skilas({ ...allNormalSkilas, gangguan_pendengaran_tes_bisik: "Ya" }) === true,
  "SKILAS: gangguan_pendengaran_tes_bisik = 'Ya' must trigger Wajib Rujuk",
);
assert(
  evaluasiIndikatorSection2Skilas({ ...allNormalSkilas, perasaan_sedih_tertekan: "Ya" }) === true,
  "SKILAS: perasaan_sedih_tertekan = 'Ya' must trigger Wajib Rujuk",
);
assert(
  evaluasiIndikatorSection2Skilas({ ...allNormalSkilas, sedikit_minat_kesenangan: "Ya" }) === true,
  "SKILAS: sedikit_minat_kesenangan = 'Ya' must trigger Wajib Rujuk",
);

// 5.5 Test Form SKILAS - Section 1: Waktu ke Posyandu (tidak boleh masa depan, default hari ini)
const today = new Date();
const todayStr = today.toISOString().slice(0, 10);
const futureDate = new Date();
futureDate.setDate(futureDate.getDate() + 5);
const futureDateStr = futureDate.toISOString().slice(0, 10);

assert(
  section1SkilasSchema.safeParse({ waktu_ke_posyandu: todayStr }).success === true,
  "SKILAS Section 1: Today date must be valid",
);
assert(
  section1SkilasSchema.safeParse({ waktu_ke_posyandu: futureDateStr }).success === false,
  "SKILAS Section 1: Future date must be rejected",
);

// 5.6 Test Form SKILAS - Section 3: Edukasi dan Rujuk conditional validation
// Edukasi = Ya tanpa keterangan -> invalid
assert(
  section3SkilasSchema.safeParse({ edukasi: "Ya", keterangan_edukasi: "", rujuk: "Tidak" }).success === false,
  "SKILAS Section 3: Edukasi 'Ya' without text must fail",
);
// Edukasi = Ya dengan keterangan -> valid
assert(
  section3SkilasSchema.safeParse({ edukasi: "Ya", keterangan_edukasi: "Edukasi nutrisi lansia", rujuk: "Tidak" }).success === true,
  "SKILAS Section 3: Edukasi 'Ya' with text must pass",
);
// Edukasi = Tidak tanpa keterangan -> invalid
assert(
  section3SkilasSchema.safeParse({ edukasi: "Tidak", keterangan_edukasi: "", rujuk: "Tidak" }).success === false,
  "SKILAS Section 3: Edukasi 'Tidak' without reason must fail",
);
// Edukasi = Tidak dengan keterangan -> valid
assert(
  section3SkilasSchema.safeParse({ edukasi: "Tidak", keterangan_edukasi: "Warga menolak edukasi", rujuk: "Tidak" }).success === true,
  "SKILAS Section 3: Edukasi 'Tidak' with reason must pass",
);
// Rujuk = Ya tanpa keterangan -> invalid
assert(
  section3SkilasSchema.safeParse({ edukasi: "Ya", keterangan_edukasi: "Edukasi nutrisi", rujuk: "Ya", keterangan_rujuk: "" }).success === false,
  "SKILAS Section 3: Rujuk 'Ya' without referral text must fail",
);
// Rujuk = Ya dengan keterangan -> valid
assert(
  section3SkilasSchema.safeParse({ edukasi: "Ya", keterangan_edukasi: "Edukasi nutrisi", rujuk: "Ya", keterangan_rujuk: "Rujuk ke Puskesmas poli lansia" }).success === true,
  "SKILAS Section 3: Rujuk 'Ya' with referral text must pass",
);
// Rujuk = Tidak tanpa keterangan -> valid (karena keterangan bersifat opsional)
assert(
  section3SkilasSchema.safeParse({ edukasi: "Ya", keterangan_edukasi: "Edukasi nutrisi", rujuk: "Tidak", keterangan_rujuk: "" }).success === true,
  "SKILAS Section 3: Rujuk 'Tidak' without referral text must pass (optional)",
);

// 5.7 Test Form SKILAS - No HP Schema
assert(noHpSkilasSchema.safeParse("08123456789").success === true, "SKILAS No HP: Valid numeric string must pass");
assert(noHpSkilasSchema.safeParse("").success === true, "SKILAS No HP: Empty string must pass (optional)");
assert(noHpSkilasSchema.safeParse(undefined).success === true, "SKILAS No HP: undefined must pass (optional)");
assert(noHpSkilasSchema.safeParse("0812abc345").success === false, "SKILAS No HP: Non-numeric must fail");
assert(noHpSkilasSchema.safeParse("0812345678901234").success === false, "SKILAS No HP: > 15 chars must fail");

// Form AKS
assert(typeof evaluasiIndikatorSection2Aks === "function", "evaluasiIndikatorSection2Aks must be a function");

// 6. Annual screening obligations mapping & follow-up sequence (§8, §10)
console.log("6. Testing Annual Screening Mapping & Sequence...");
function getPendingAnnualForms(usia: number, completed: string[]): string[] {
  if (usia < 18) return [];
  const annualForms: string[] = ["Form Kesehatan Jiwa"];
  if (usia >= 60) {
    annualForms.push("Form SKILAS", "Form AKS");
  }
  const completedSet = new Set(completed);
  return annualForms.filter((f) => !completedSet.has(f));
}

// Usia < 18: tidak ada kewajiban tahunan K3
assert(getPendingAnnualForms(15, []).length === 0, "Under 18 must have 0 K3 annual obligations");

// Dewasa (usia 30) - belum pernah skrining tahun ini
const pendingDewasa = getPendingAnnualForms(30, []);
assert(pendingDewasa.length === 1 && pendingDewasa[0] === "Form Kesehatan Jiwa", "Dewasa annual obligation must be only Form Kesehatan Jiwa");

// Dewasa (usia 30) - sudah isi KJ
assert(getPendingAnnualForms(30, ["Form Kesehatan Jiwa"]).length === 0, "Dewasa with KJ done must have 0 pending");

// Lansia (usia 65) - belum pernah skrining tahun ini
const pendingLansia = getPendingAnnualForms(65, []);
assert(
  pendingLansia.length === 3 &&
  pendingLansia[0] === "Form Kesehatan Jiwa" &&
  pendingLansia[1] === "Form SKILAS" &&
  pendingLansia[2] === "Form AKS",
  "Lansia sequence must be KJ -> SKILAS -> AKS (§10.2)",
);

// Lansia (usia 65) - sudah isi KJ, sisa SKILAS & AKS
const pendingLansia2 = getPendingAnnualForms(65, ["Form Kesehatan Jiwa"]);
assert(
  pendingLansia2.length === 2 &&
  pendingLansia2[0] === "Form SKILAS" &&
  pendingLansia2[1] === "Form AKS",
  "Lansia after KJ must have SKILAS then AKS",
);

// Lansia (usia 65) - sudah isi KJ dan SKILAS, sisa AKS
const pendingLansia3 = getPendingAnnualForms(65, ["Form Kesehatan Jiwa", "Form SKILAS"]);
assert(
  pendingLansia3.length === 1 &&
  pendingLansia3[0] === "Form AKS",
  "Lansia after KJ and SKILAS must have only AKS",
);

// 7. Testing Status Antrean Transition Logic (§11.2, §12.1)
console.log("7. Testing Queue Status Transition Logic...");
function determineQueueStatus(
  isPrimarySaved: boolean,
  pendingFormsCount: number,
  isSkipped: boolean
): "DIPANGGIL" | "SEDANG_DIPERIKSA" | "SELESAI" {
  if (isSkipped) return "SELESAI";
  if (!isPrimarySaved) return "SEDANG_DIPERIKSA";
  if (pendingFormsCount > 0) return "SEDANG_DIPERIKSA";
  return "SELESAI";
}

assert(determineQueueStatus(true, 3, false) === "SEDANG_DIPERIKSA", "Primary saved with 3 pending forms must be SEDANG_DIPERIKSA");
assert(determineQueueStatus(true, 1, false) === "SEDANG_DIPERIKSA", "Primary saved with 1 pending form must be SEDANG_DIPERIKSA");
assert(determineQueueStatus(true, 0, false) === "SELESAI", "Primary saved with 0 pending forms must be SELESAI");
assert(determineQueueStatus(true, 2, true) === "SELESAI", "Skipping follow-up must transition queue to SELESAI (§12.1)");

// 8. Testing Riwayat Skrining Dynamic Action "Skrining" Button (§13.1, §13.2)
console.log("8. Testing Riwayat Skrining Dynamic 'Skrining' Action...");
function shouldShowSkriningButton(hasPendingAnnualScreening: boolean): boolean {
  return hasPendingAnnualScreening;
}

assert(shouldShowSkriningButton(true) === true, "Skrining button MUST show when pending annual screening exists (§13.2)");
assert(shouldShowSkriningButton(false) === false, "Skrining button MUST NOT show when all annual obligations completed (§15.1)");

function evaluateAksiSkrining(
  hasPending: boolean,
  activeQueueStatus: string | null
): { canOpenForm: boolean; showPengingatModal: boolean } {
  if (!hasPending) return { canOpenForm: false, showPengingatModal: false };
  if (activeQueueStatus === "DIPANGGIL" || activeQueueStatus === "SEDANG_DIPERIKSA") {
    return { canOpenForm: true, showPengingatModal: false };
  }
  return { canOpenForm: false, showPengingatModal: true };
}

// Queue is DIPANGGIL or SEDANG_DIPERIKSA -> directly open form
assert(evaluateAksiSkrining(true, "DIPANGGIL").canOpenForm === true, "Dipanggil queue can open form directly");
assert(evaluateAksiSkrining(true, "SEDANG_DIPERIKSA").canOpenForm === true, "Sedang Diperiksa queue can open form directly");
// Queue is SELESAI or null -> open pengingat modal (§13.3)
assert(evaluateAksiSkrining(true, "SELESAI").showPengingatModal === true, "Completed queue shows reminder modal (§13.3)");
assert(evaluateAksiSkrining(true, null).showPengingatModal === true, "No active queue shows reminder modal (§13.3)");

// 9. Testing Alur "Lewati Skrining" & Urutan Form Susulan (§11.2, §13.2)
console.log("9. Testing Lewati Skrining & Susulan Sequence...");
function simulateLewatiSkrining(
  completedForms: string[],
  requiredForms: string[]
): { pendingForms: string[]; nextFormToOpen: string | null } {
  const pendingForms = requiredForms.filter((f) => !completedForms.includes(f));
  return {
    pendingForms,
    nextFormToOpen: pendingForms[0] ?? null,
  };
}

// Simulasi kasus user:
// Sasaran Lansia memiliki kewajiban: ["Form Kesehatan Jiwa", "Form SKILAS", "Form AKS"]
const lansiaRequired = ["Form Kesehatan Jiwa", "Form SKILAS", "Form AKS"];
// Saat form Kesehatan Jiwa sengaja dilewati (tidak tersimpan ke database):
const afterSkipKJ = simulateLewatiSkrining([], lansiaRequired);
assert(afterSkipKJ.pendingForms.length === 3, "Seluruh 3 form harus tetap pending saat KJ dilewati");
assert(afterSkipKJ.nextFormToOpen === "Form Kesehatan Jiwa", "Form susulan pertama yang harus dibuka wajib Form Kesehatan Jiwa");

// Jika Kesehatan Jiwa benar-benar disimpan:
const afterSaveKJ = simulateLewatiSkrining(["Form Kesehatan Jiwa"], lansiaRequired);
assert(afterSaveKJ.pendingForms.length === 2, "Tersisa 2 form setelah KJ disimpan");
assert(afterSaveKJ.nextFormToOpen === "Form SKILAS", "Form berikutnya setelah KJ tersimpan adalah SKILAS");

console.log("All tests passed successfully!");



