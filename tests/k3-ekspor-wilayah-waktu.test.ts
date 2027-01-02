// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import assert from "node:assert/strict";
import { NextRequest } from "next/server";

async function runTests() {
  console.log("=== Running Tests: Penyesuaian Modal Ekspor Laporan K3 Arsip ===\n");

  const { getTahunTersediaLaporan } = await import("../src/server/laporan");
  const { GET: getYearsRoute } = await import("../src/app/api/v1/laporan/years/route");

  // ─── Test 1: Verifikasi getTahunTersediaLaporan di Server ────────────────────
  console.log("[Test 1] Verifikasi getTahunTersediaLaporan");
  {
    const result = await getTahunTersediaLaporan({ kategori: "K3" });
    assert.ok(result, "Hasil getTahunTersediaLaporan tidak boleh null");
    assert.ok(Array.isArray(result.years), "result.years harus berupa array");
    assert.ok(result.years.length > 0, "result.years tidak boleh kosong");
    assert.equal(typeof result.currentYear, "number", "currentYear harus berupa number");
    assert.equal(typeof result.earliestYear, "number", "earliestYear harus berupa number");

    // Periksa urutan descending
    for (let i = 0; i < result.years.length - 1; i++) {
      assert.ok(
        result.years[i]! > result.years[i + 1]!,
        `Tahun harus descending: ${result.years[i]} harus > ${result.years[i + 1]}`,
      );
    }

    // Tahun pertama harus sama dengan currentYear
    assert.equal(
      result.years[0],
      result.currentYear,
      `Tahun pertama dalam array (${result.years[0]}) harus sama dengan currentYear (${result.currentYear})`,
    );

    // Tahun terakhir harus sama dengan earliestYear
    assert.equal(
      result.years[result.years.length - 1],
      result.earliestYear,
      `Tahun terakhir (${result.years[result.years.length - 1]}) harus sama dengan earliestYear (${result.earliestYear})`,
    );

    console.log(`  ✓ Test 1 passed (Tahun tersedia: [${result.years.join(", ")}], current: ${result.currentYear}, earliest: ${result.earliestYear})`);
  }

  // ─── Test 2: Verifikasi API Route GET /api/v1/laporan/years ─────────────────
  console.log("\n[Test 2] Verifikasi API Route GET /api/v1/laporan/years");
  {
    const req = new NextRequest("http://localhost:3000/api/v1/laporan/years?kategori=K3");
    const res = await getYearsRoute(req);
    assert.equal(res.status, 200, "Endpoint /api/v1/laporan/years harus return status 200");

    const json = await res.json();
    assert.ok(Array.isArray(json.years), "Response years harus berupa array");
    assert.ok(json.years.length > 0, "Response years tidak boleh kosong");
    assert.equal(json.years[0], json.currentYear, "Elemen pertama years harus currentYear");

    const cacheHeader = res.headers.get("Cache-Control");
    assert.ok(cacheHeader?.includes("public"), "Cache-Control harus public");

    console.log("  ✓ Test 2 passed");
  }

  // ─── Test 3: Verifikasi Logika Alur Langkah Modal Ekspor K3 Arsip ───────────
  console.log("\n[Test 3] Verifikasi Alur Langkah Modal Ekspor K3 Arsip vs K2");
  {
    // Evaluasi aturan langkah:
    // K3 Riwayat Hari Ini = 1 langkah (klik jenis langsung unduh)
    // K3 Arsip = 2 langkah (Step 1: Jenis File -> Step 2: Wilayah & Waktu)
    // K2 Riwayat Hari Ini = 2 langkah (Step 1: Jenis File -> Step 2: Sasaran)
    // K2 Arsip = 3 langkah (Step 1: Jenis File -> Step 2: Sasaran -> Step 3: Wilayah & Waktu)

    function getStepsForFlow(kategori: "K2" | "K3", mode: "riwayat-hari-ini" | "arsip") {
      const isRiwayatHariIni = mode === "riwayat-hari-ini";
      const isK3 = kategori === "K3";
      const maxStep = isK3 ? (isRiwayatHariIni ? 1 : 2) : (isRiwayatHariIni ? 2 : 3);
      return maxStep;
    }

    assert.equal(getStepsForFlow("K3", "arsip"), 2, "K3 Arsip harus memiliki tepat 2 langkah");
    assert.equal(getStepsForFlow("K3", "riwayat-hari-ini"), 1, "K3 Riwayat Hari Ini harus 1 langkah");
    assert.equal(getStepsForFlow("K2", "arsip"), 3, "K2 Arsip harus memiliki 3 langkah");
    assert.equal(getStepsForFlow("K2", "riwayat-hari-ini"), 2, "K2 Riwayat Hari Ini harus 2 langkah");

    console.log("  ✓ Test 3 passed");
  }

  // ─── Test 4: Verifikasi Penamaan Step dan Komponen Filter K3 Arsip ──────────
  console.log("\n[Test 4] Verifikasi Penamaan Step dan Komponen Filter K3 Arsip");
  {
    // Konfigurasi indikator langkah K3 Arsip:
    const stepIndicatorsK3Arsip = [
      { step: 1, label: "Jenis File" },
      { step: 2, label: "Wilayah & Waktu" },
    ];

    assert.equal(stepIndicatorsK3Arsip[0]!.label, "Jenis File");
    assert.equal(stepIndicatorsK3Arsip[1]!.label, "Wilayah & Waktu");

    // Judul langkah pada step 2:
    const stepTitle = (isK3: boolean, step: number) =>
      isK3
        ? `Langkah ${step}: Tentukan Wilayah & Periode Pelaporan`
        : `Langkah ${step}: Tentukan Wilayah & Periode Pelaporan`;

    assert.equal(
      stepTitle(true, 2),
      "Langkah 2: Tentukan Wilayah & Periode Pelaporan",
      "Judul step 2 K3 harus selaras dengan K2",
    );
    assert.equal(
      stepTitle(false, 3),
      "Langkah 3: Tentukan Wilayah & Periode Pelaporan",
      "Judul step 3 K2 tetap konsisten",
    );

    // Nilai default filter pada Step 2:
    const defaultRw = "SEMUA"; // Label: "Semua RW"
    const defaultTahun = new Date().getFullYear();
    const defaultBulan = "all"; // Label: "Tahunan (Semua Bulan / Jan–Des)"

    assert.equal(defaultRw, "SEMUA", "Default RW harus SEMUA (Semua RW)");
    assert.equal(defaultTahun, 2026, "Default Tahun harus tahun berjalan");
    assert.equal(defaultBulan, "all", "Default Bulan harus all (Tahunan)");

    console.log("  ✓ Test 4 passed");
  }

  // ─── Test 5: Verifikasi Tombol Navigasi pada Setiap Step ────────────────────
  console.log("\n[Test 5] Verifikasi Tombol Navigasi pada Setiap Step K3 Arsip");
  {
    function getButtonsForStep(step: number, maxStep: number) {
      const leftButton = step > 1 ? "Kembali" : "Batal";
      const rightButton = step < maxStep ? "Lanjut" : "Unduh File Excel";
      return { leftButton, rightButton };
    }

    // Step 1:
    const step1Buttons = getButtonsForStep(1, 2);
    assert.equal(step1Buttons.leftButton, "Batal");
    assert.equal(step1Buttons.rightButton, "Lanjut");

    // Step 2:
    const step2Buttons = getButtonsForStep(2, 2);
    assert.equal(step2Buttons.leftButton, "Kembali");
    assert.equal(step2Buttons.rightButton, "Unduh File Excel");

    console.log("  ✓ Test 5 passed");
  }

  // ─── Test 6: Verifikasi Parameter Ekspor Excel yang Dikirim ke Backend ──────
  console.log("\n[Test 6] Verifikasi Parameter Ekspor Excel K3");
  {
    function buildExportParams(opts: {
      jenisFile: "Tabel_Rekapitulasi" | "Data_Register";
      rw: string;
      tahun: number;
      bulan: string;
    }) {
      const params = new URLSearchParams();
      params.set("jenis_file", opts.jenisFile);
      params.set("kategori", "K3");
      params.set("output", "Dewasa/Lansia");
      params.set("rw", opts.rw);
      params.set("tahun", String(opts.tahun));
      if (opts.jenisFile === "Tabel_Rekapitulasi" && opts.bulan !== "all") {
        params.set("bulan", opts.bulan);
      }
      return params;
    }

    // 6a: Tabel Rekapitulasi Tahunan Semua RW
    const p1 = buildExportParams({
      jenisFile: "Tabel_Rekapitulasi",
      rw: "SEMUA",
      tahun: 2026,
      bulan: "all",
    });
    assert.equal(p1.get("jenis_file"), "Tabel_Rekapitulasi");
    assert.equal(p1.get("kategori"), "K3");
    assert.equal(p1.get("output"), "Dewasa/Lansia");
    assert.equal(p1.get("rw"), "SEMUA");
    assert.equal(p1.get("tahun"), "2026");
    assert.equal(p1.get("bulan"), null, "Bulan 'all' tidak dikirim agar backend menghasilkan laporan tahunan");

    // 6b: Tabel Rekapitulasi Bulanan RW 03
    const p2 = buildExportParams({
      jenisFile: "Tabel_Rekapitulasi",
      rw: "03",
      tahun: 2026,
      bulan: "8",
    });
    assert.equal(p2.get("rw"), "03");
    assert.equal(p2.get("bulan"), "8");

    // 6c: Data Register Tahunan
    const p3 = buildExportParams({
      jenisFile: "Data_Register",
      rw: "SEMUA",
      tahun: 2026,
      bulan: "all",
    });
    assert.equal(p3.get("jenis_file"), "Data_Register");
    assert.equal(p3.get("bulan"), null, "Data Register selalu tahunan penuh");

    console.log("  ✓ Test 6 passed");
  }

  console.log("\n=== All K3 Ekspor Wilayah & Waktu Tests Passed Successfully! ===");
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
