import assert from "node:assert/strict";
import {
  section1DewasaLansiaSchema,
  section2DewasaLansiaSchema,
  IMT_KLASIFIKASI_K3_OPTIONS,
  hitungImtK3,
  klasifikasiImtK3,
} from "../src/lib/validations/k3-dewasa-lansia";

console.log("=== Running Tests: K3 Dewasa/Lansia Section 1 & Section 2 ===");

// ─── Test 1: Section 1 — Waktu ke Posyandu ───────────────────────────────────
console.log("Test 1: Section 1 — Waktu ke Posyandu (Date picker & Validasi Tanggal)");

// 1a. Tanggal hari ini (today) diterima
const today = new Date();
const validToday = section1DewasaLansiaSchema.parse({
  waktu_ke_posyandu: today.toISOString().slice(0, 10),
});
assert.ok(validToday.waktu_ke_posyandu instanceof Date);

// 1b. Tanggal di masa lalu diterima
const pastDate = "2024-01-15";
const validPast = section1DewasaLansiaSchema.parse({
  waktu_ke_posyandu: pastDate,
});
assert.ok(validPast.waktu_ke_posyandu instanceof Date);

// 1c. Tanggal di masa depan DILARANG (pengisian tanggal masa depan dilarang)
const tomorrow = new Date();
tomorrow.setDate(tomorrow.getDate() + 2);
const futureDateStr = tomorrow.toISOString().slice(0, 10);

assert.throws(
  () => {
    section1DewasaLansiaSchema.parse({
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
  section1DewasaLansiaSchema.parse({});
});

console.log("✓ Test 1 Passed: Validasi Waktu ke Posyandu ketat dan melarang tanggal masa depan");

// ─── Test 2: Section 2 — Konstanta Opsi Klasifikasi IMT ───────────────────────
console.log("Test 2: Section 2 — Konstanta Opsi Klasifikasi IMT");
assert.deepEqual(IMT_KLASIFIKASI_K3_OPTIONS, [
  "Sangat Kurus (SK)",
  "Kurus (K)",
  "Normal (N)",
  "Gemuk (G)",
  "Obesitas (O)",
]);
console.log("✓ Test 2 Passed: 5 Opsi Klasifikasi IMT terdaftar sesuai dokumen sumber");

// ─── Test 3: Section 2 — Rasionalitas Anatomis Manusia ────────────────────────
console.log("Test 3: Section 2 — Rasionalitas Anatomis Manusia (BB > 1 kg & TB > 20 cm)");

// 3a. Berat Badan <= 1 kg menghasilkan null (validasi anatomis wajib dilewati sebelum kalkulasi)
assert.equal(hitungImtK3(1, 160), null);
assert.equal(hitungImtK3(0.5, 160), null);
assert.equal(hitungImtK3(0, 160), null);
assert.equal(hitungImtK3(-5, 160), null);

// 3b. Tinggi Badan <= 20 cm menghasilkan null (mencegah division by zero & nilai non-anatomis)
assert.equal(hitungImtK3(60, 20), null);
assert.equal(hitungImtK3(60, 15), null);
assert.equal(hitungImtK3(60, 0), null);
assert.equal(hitungImtK3(60, -10), null);

console.log("✓ Test 3 Passed: Batas anatomis BB > 1 kg dan TB > 20 cm melindungi kalkulasi");

// ─── Test 4: Section 2 — Sanitasi Input Desimal & Akurasi Rumus IMT ───────────
console.log("Test 4: Section 2 — Sanitasi Input Desimal & Rumus IMT");

// 4a. Sanitasi pemisah koma "," menjadi titik "."
const imtKoma = hitungImtK3("65,5", "170,2");
assert.ok(imtKoma !== null);
// 65.5 / (1.702 * 1.702) = 22.6111... -> dibulatkan ke 22.61
assert.equal(imtKoma, 22.61);

// 4b. Sanitasi spasi / whitespace
const imtSpasi = hitungImtK3(" 70 ", " 175 ");
assert.equal(imtSpasi, 22.86);

// 4c. Input number langsung
const imtNumber = hitungImtK3(70, 175);
assert.equal(imtNumber, 22.86);

console.log("✓ Test 4 Passed: Sanitasi desimal koma dan presisi desimal berfungsi sempurna");

// ─── Test 5: Section 2 — Logika Klasifikasi IMT (5 Kategori) ───────────────────
console.log("Test 5: Section 2 — Klasifikasi IMT Lengkap");

// 5a. Sangat Kurus (SK): < 17.0
assert.equal(klasifikasiImtK3(15.5), "Sangat Kurus (SK)");
assert.equal(klasifikasiImtK3(16.99), "Sangat Kurus (SK)");

// 5b. Kurus (K): 17.0 <= IMT < 18.5
assert.equal(klasifikasiImtK3(17.0), "Kurus (K)");
assert.equal(klasifikasiImtK3(18.0), "Kurus (K)");
assert.equal(klasifikasiImtK3(18.49), "Kurus (K)");

// 5c. Normal (N): 18.5 <= IMT < 25.0
assert.equal(klasifikasiImtK3(18.5), "Normal (N)");
assert.equal(klasifikasiImtK3(22.86), "Normal (N)");
assert.equal(klasifikasiImtK3(24.99), "Normal (N)");

// 5d. Gemuk (G): 25.0 <= IMT < 27.0
assert.equal(klasifikasiImtK3(25.0), "Gemuk (G)");
assert.equal(klasifikasiImtK3(26.18), "Gemuk (G)");
assert.equal(klasifikasiImtK3(26.99), "Gemuk (G)");

// 5e. Obesitas (O): >= 27.0
assert.equal(klasifikasiImtK3(27.0), "Obesitas (O)");
assert.equal(klasifikasiImtK3(31.25), "Obesitas (O)");

console.log("✓ Test 5 Passed: Seluruh rentang klasifikasi IMT tervalidasi");

// ─── Test 6: Section 2 — Mekanisme Backspace / Pengosongan Input ───────────────
console.log("Test 6: Section 2 — Mekanisme Pengosongan Input (Backspace)");

// Ketika BB dikosongkan (string kosong atau null/undefined):
assert.equal(hitungImtK3("", "170"), null);
assert.equal(hitungImtK3(null, "170"), null);
assert.equal(hitungImtK3(undefined, "170"), null);

// Ketika TB dikosongkan:
assert.equal(hitungImtK3("60", ""), null);
assert.equal(hitungImtK3("60", null), null);
assert.equal(hitungImtK3("60", undefined), null);

// Ketika keduanya kosong:
assert.equal(hitungImtK3("", ""), null);

console.log("✓ Test 6 Passed: Pengosongan field seketika mengembalikan hitungan IMT null");

// ─── Test 7: Section 2 — Zod Schema Validation ─────────────────────────────────
console.log("Test 7: Section 2 — Zod Schema Validation");

// 7a. Valid payload Section 2
const validS2 = section2DewasaLansiaSchema.parse({
  berat_badan: 65.5,
  tinggi_badan: 170,
  imt: 22.66,
  imt_klasifikasi: "Normal (N)",
  is_imt_overridden: false,
});
assert.equal(validS2.berat_badan, 65.5);
assert.equal(validS2.tinggi_badan, 170);
assert.equal(validS2.imt, 22.66);
assert.equal(validS2.imt_klasifikasi, "Normal (N)");
assert.equal(validS2.is_imt_overridden, false);

// 7b. Berat Badan <= 1 kg ditolak Zod
assert.throws(
  () => {
    section2DewasaLansiaSchema.parse({
      berat_badan: 1,
      tinggi_badan: 170,
    });
  },
  (err: unknown) => {
    assert.match(String(err), /Berat Badan harus lebih dari 1 kg/);
    return true;
  },
);

// 7c. Tinggi Badan <= 20 cm ditolak Zod
assert.throws(
  () => {
    section2DewasaLansiaSchema.parse({
      berat_badan: 60,
      tinggi_badan: 20,
    });
  },
  (err: unknown) => {
    assert.match(String(err), /Tinggi Badan harus lebih dari 20 cm/);
    return true;
  },
);

// 7d. Pilihan klasifikasi IMT yang tidak dikenal ditolak Zod
assert.throws(() => {
  section2DewasaLansiaSchema.parse({
    berat_badan: 60,
    tinggi_badan: 170,
    imt_klasifikasi: "Kategori Tidak Dikenal" as never,
  });
});

console.log("✓ Test 7 Passed: Skema Zod Section 2 tervalidasi");
console.log("\n=== ALL TESTS PASSED SUCCESSFULLY! ===");
