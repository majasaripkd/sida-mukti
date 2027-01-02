import { execSync } from "child_process";
import { extractDatabaseName, TEST_DATABASE_NAME, PROD_DATABASE_KEYWORD } from "../tests/safety-sensor";

console.log("=== PENGUJIAN SENSOR PENGAMAN OTOMATIS ===");

// 1. Uji ekstraksi nama database
console.log("\n[TEST 1] Verifikasi Ekstraksi Nama Database:");
const sampleTestUrl = "postgresql://neondb_owner:secret@host.aws.neon.tech/sida_mukti_test?sslmode=require";
const sampleProdUrl = "postgresql://neondb_owner:secret@host.aws.neon.tech/neondb?sslmode=require";
console.log("  Target Test DB:", extractDatabaseName(sampleTestUrl));
console.log("  Target Prod DB:", extractDatabaseName(sampleProdUrl));

if (extractDatabaseName(sampleTestUrl) !== TEST_DATABASE_NAME) {
  throw new Error("Gagal mengekstrak nama test database!");
}
if (extractDatabaseName(sampleProdUrl) !== PROD_DATABASE_KEYWORD) {
  throw new Error("Gagal mengekstrak nama prod database!");
}
console.log("✓ TEST 1 BERHASIL: Ekstraksi nama database akurat 100%.");

// 2. Uji sensor pengaman: Simulasi eksekusi pada database operasional (neondb)
console.log("\n[TEST 2] Verifikasi Sensor Pengaman Mencegat Upaya Akses ke Database Operasional:");
try {
  // Jalankan subproses dengan DATABASE_URL sengaja diarahkan ke neondb
  execSync(
    'npx tsx -e "const { verifyDatabaseSafety } = require(\'./tests/safety-sensor\'); verifyDatabaseSafety(\'postgresql://neondb_owner:pass@host/neondb?sslmode=require\');"',
    {
      stdio: "pipe",
    }
  );
  console.error("✗ SENSOR GAGAL: Subproses tidak dihentikan!");
  process.exit(1);
} catch (err: unknown) {
  const execErr = err as { stderr?: Buffer; message?: string };
  const stderr = execErr.stderr ? execErr.stderr.toString() : (execErr.message ?? String(err));
  if (stderr.includes("SENSOR PENGAMAN OTOMATIS TERPICU") || stderr.includes("EMERGENCY ABORT")) {
    console.log("✓ TEST 2 BERHASIL: Sensor mencegat dan menghentikan seketika subproses yang mencoba mengakses neondb!");
  } else {
    console.error("✗ SENSOR TIDAK MENAMPILKAN BANNER:", stderr);
    process.exit(1);
  }
}

// 3. Uji subproses aman: Eksekusi normal pada sida_mukti_test
console.log("\n[TEST 3] Verifikasi Eksekusi Normal pada Database Laboratorium (sida_mukti_test):");
try {
  execSync(
    'npx tsx -e "const { verifyDatabaseSafety } = require(\'./tests/safety-sensor\'); verifyDatabaseSafety(\'postgresql://neondb_owner:pass@host/sida_mukti_test?sslmode=require\'); console.log(\'AMANKAN_SELESAI\');"',
    {
      stdio: "pipe",
    }
  );
  console.log("✓ TEST 3 BERHASIL: Subproses berjalan normal tanpa gangguan ketika menggunakan sida_mukti_test.");
} catch (err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  console.error("✗ Subproses aman gagal:", message);
  process.exit(1);
}

console.log("\n=======================================================");
console.log("KESIMPULAN: SELURUH SISTEM SENSOR PENGAMAN TERVERIFIKASI AMAN 100%!");
console.log("=======================================================");
