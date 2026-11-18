import assert from "node:assert/strict";
import {
  section1Schema,
  section2Schema,
  SESUAI_KURVA_OPTIONS,
  KEK_OPTIONS,
  evaluasiIndikatorSection2IbuNifasMenyusui,
} from "../src/lib/validations/k2-ibu-nifas-menyusui";

console.log("=== Running Tests: K2 Ibu Nifas/Menyusui Section 1 & Section 2 ===");

// ─── Test 1: Section 2 Constants ─────────────────────────────────────────────
console.log("Test 1: Constants");
assert.deepEqual(SESUAI_KURVA_OPTIONS, ["Ya", "Tidak"]);
assert.deepEqual(KEK_OPTIONS, ["< 23.5 cm", "≥ 23.5 cm"]);
console.log("✓ Test 1 Passed");

// ─── Test 2: Section 1 Schema Validation (Waktu ke Posyandu) ─────────────────
console.log("Test 2: Section 1 Schema Validation");

// 2a. Tanggal hari ini valid
const todayStr = new Date().toISOString().slice(0, 10);
const validToday = section1Schema.parse({
  waktu_ke_posyandu: todayStr,
});
assert.ok(validToday.waktu_ke_posyandu instanceof Date);

// 2b. Tanggal di masa lalu valid
const pastDateStr = "2024-01-15";
const validPast = section1Schema.parse({
  waktu_ke_posyandu: pastDateStr,
});
assert.ok(validPast.waktu_ke_posyandu instanceof Date);

// 2c. Tanggal di masa depan DILARANG (wajib error)
const tomorrow = new Date();
tomorrow.setDate(tomorrow.getDate() + 2);
const futureStr = tomorrow.toISOString().slice(0, 10);
assert.throws(
  () => {
    section1Schema.parse({
      waktu_ke_posyandu: futureStr,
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

// 2d. Tanggal tidak valid
assert.throws(() => {
  section1Schema.parse({
    waktu_ke_posyandu: "invalid-date",
  });
});
console.log("✓ Test 2 Passed");

// ─── Test 3: Section 2 Schema Validation ─────────────────────────────────────
console.log("Test 3: Section 2 Schema Validation");

// 3a. Payload lengkap valid
const validS2Full = section2Schema.parse({
  berat_badan: 55.4,
  sesuai_kurva_bb: "Ya",
  lila: 24.0,
  kek: "≥ 23.5 cm",
  sistole: 120,
  diastole: 80,
  sesuai_kurva_sistole_diastole: "Ya",
});
assert.equal(validS2Full.berat_badan, 55.4);
assert.equal(validS2Full.sesuai_kurva_bb, "Ya");
assert.equal(validS2Full.lila, 24.0);
assert.equal(validS2Full.kek, "≥ 23.5 cm");
assert.equal(validS2Full.sistole, 120);
assert.equal(validS2Full.diastole, 80);
assert.equal(validS2Full.sesuai_kurva_sistole_diastole, "Ya");

// 3b. Payload kosong (seluruh field optional)
const validS2Empty = section2Schema.parse({});
assert.equal(validS2Empty.berat_badan, undefined);
assert.equal(validS2Empty.kek, undefined);

// 3c. Nilai negatif ditolak untuk berat badan, sistole, diastole, lila
assert.throws(() => {
  section2Schema.parse({ berat_badan: -5 });
});
assert.throws(() => {
  section2Schema.parse({ lila: -1 });
});
assert.throws(() => {
  section2Schema.parse({ sistole: -10 });
});
assert.throws(() => {
  section2Schema.parse({ diastole: -20 });
});

// 3d. Opsi enum tidak valid ditolak
assert.throws(() => {
  section2Schema.parse({ sesuai_kurva_bb: "Mungkin" });
});
assert.throws(() => {
  section2Schema.parse({ kek: "Normal" });
});
assert.throws(() => {
  section2Schema.parse({ sesuai_kurva_sistole_diastole: "Ragu" });
});
console.log("✓ Test 3 Passed");

// ─── Test 4: Section 2 Evaluasi Indikator Otomatis (Multi-parameter) ─────────
console.log("Test 4: Section 2 Indikator Rujukan Otomatis");

// 4a. Seluruh kondisi false -> Hijau Daun Segar (Tidak Wajib Rujuk / false)
assert.equal(
  evaluasiIndikatorSection2IbuNifasMenyusui({
    sesuai_kurva_bb: "Ya",
    sesuai_kurva_sistole_diastole: "Ya",
    kek: "≥ 23.5 cm",
  }),
  false,
);

// 4b. Field belum terisi / undefined -> false
assert.equal(
  evaluasiIndikatorSection2IbuNifasMenyusui({}),
  false,
);

// 4c. Sesuai Kurva BB == "Tidak" -> Merah (Wajib Rujuk / true)
assert.equal(
  evaluasiIndikatorSection2IbuNifasMenyusui({
    sesuai_kurva_bb: "Tidak",
    sesuai_kurva_sistole_diastole: "Ya",
    kek: "≥ 23.5 cm",
  }),
  true,
);

// 4d. Sesuai Kurva Sistole/Diastole == "Tidak" -> Merah (Wajib Rujuk / true)
assert.equal(
  evaluasiIndikatorSection2IbuNifasMenyusui({
    sesuai_kurva_bb: "Ya",
    sesuai_kurva_sistole_diastole: "Tidak",
    kek: "≥ 23.5 cm",
  }),
  true,
);

// 4e. KEK == "< 23.5 cm" -> Merah (Wajib Rujuk / true)
assert.equal(
  evaluasiIndikatorSection2IbuNifasMenyusui({
    sesuai_kurva_bb: "Ya",
    sesuai_kurva_sistole_diastole: "Ya",
    kek: "< 23.5 cm",
  }),
  true,
);

// 4f. Kombinasi beberapa kriteria terpenuhi -> Merah (true)
assert.equal(
  evaluasiIndikatorSection2IbuNifasMenyusui({
    sesuai_kurva_bb: "Tidak",
    sesuai_kurva_sistole_diastole: "Tidak",
    kek: "< 23.5 cm",
  }),
  true,
);
console.log("✓ Test 4 Passed");

// ─── Test 5: Logika Auto-Seleksi KEK dari LiLA ─────────────────────────────────
console.log("Test 5: Logika Auto-Seleksi KEK");

function getAutoKek(lilaInput: string): string | null {
  const lilaNum = parseFloat(lilaInput);
  if (lilaInput === "" || isNaN(lilaNum)) return null;
  return lilaNum < 23.5 ? "< 23.5 cm" : "≥ 23.5 cm";
}

assert.equal(getAutoKek(""), null);
assert.equal(getAutoKek("abc"), null);
assert.equal(getAutoKek("23.4"), "< 23.5 cm");
assert.equal(getAutoKek("23.49"), "< 23.5 cm");
assert.equal(getAutoKek("20"), "< 23.5 cm");
assert.equal(getAutoKek("23.5"), "≥ 23.5 cm");
assert.equal(getAutoKek("23.51"), "≥ 23.5 cm");
assert.equal(getAutoKek("26"), "≥ 23.5 cm");
console.log("✓ Test 5 Passed");

console.log("=== All Tests Passed Successfully ===");
