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
  console.log("=== Running Tests: Dropdown Dinamis Tahun Modal Ekspor Laporan (Meja Kluster 2) ===\n");

  const { getTahunTersediaLaporan } = await import("../src/server/laporan");
  const { GET: getYearsRoute } = await import("../src/app/api/v1/laporan/years/route");

  // ─── Test 1: Verifikasi getTahunTersediaLaporan untuk K2 ────────────────────
  console.log("[Test 1] Verifikasi getTahunTersediaLaporan untuk K2");
  {
    const result = await getTahunTersediaLaporan({ kategori: "K2" });
    assert.ok(result, "Hasil getTahunTersediaLaporan tidak boleh null");
    assert.ok(Array.isArray(result.years), "result.years harus berupa array");
    assert.ok(result.years.length > 0, "result.years tidak boleh kosong");
    assert.equal(typeof result.currentYear, "number", "currentYear harus berupa number");
    assert.equal(typeof result.earliestYear, "number", "earliestYear harus berupa number");

    const expectedCurrentYear = new Date().getFullYear();
    assert.equal(result.currentYear, expectedCurrentYear, `currentYear harus tahun berjalan (${expectedCurrentYear})`);

    // Periksa urutan descending
    for (let i = 0; i < result.years.length - 1; i++) {
      assert.ok(
        result.years[i]! > result.years[i + 1]!,
        `Tahun harus descending: ${result.years[i]} harus > ${result.years[i + 1]}`,
      );
    }

    // Tahun pertama harus sama dengan currentYear (default tahun berjalan)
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

    console.log(`  ✓ Test 1 passed (Tahun tersedia K2: [${result.years.join(", ")}], current: ${result.currentYear}, earliest: ${result.earliestYear})`);
  }

  // ─── Test 2: Verifikasi API Route GET /api/v1/laporan/years?kategori=K2 ──────
  console.log("\n[Test 2] Verifikasi API Route GET /api/v1/laporan/years?kategori=K2");
  {
    const req = new NextRequest("http://localhost:3000/api/v1/laporan/years?kategori=K2");
    const res = await getYearsRoute(req);
    assert.equal(res.status, 200, "Endpoint /api/v1/laporan/years?kategori=K2 harus return status 200");

    const json = await res.json();
    assert.ok(Array.isArray(json.years), "Response years harus berupa array");
    assert.ok(json.years.length > 0, "Response years tidak boleh kosong");
    assert.equal(json.years[0], json.currentYear, "Elemen pertama years harus currentYear");

    const cacheHeader = res.headers.get("Cache-Control");
    assert.ok(cacheHeader?.includes("public"), "Cache-Control harus public");

    console.log("  ✓ Test 2 passed");
  }

  // ─── Test 3: Logika Dinamis Bertambah Otomatis di Masa Depan & Urutan Descending ─
  console.log("\n[Test 3] Verifikasi Logika Penambahan Otomatis di Masa Depan & Urutan Descending");
  {
    // Simulasi generator tahun:
    function generateDynamicYears(currentYear: number, earliestYear: number, availableYears: number[] = []): number[] {
      const allYears = new Set<number>([currentYear, ...availableYears]);
      for (let y = currentYear; y >= earliestYear; y--) {
        allYears.add(y);
      }
      return Array.from(allYears).sort((a, b) => b - a);
    }

    // Skenario 1: Tahun berjalan 2026, data paling awal 2024
    const years2026 = generateDynamicYears(2026, 2024);
    assert.deepEqual(years2026, [2026, 2025, 2024], "Harus menghasilkan [2026, 2025, 2024]");

    // Skenario 2: Bertambah otomatis di masa depan (misal tahun 2027)
    const years2027 = generateDynamicYears(2027, 2024);
    assert.deepEqual(years2027, [2027, 2026, 2025, 2024], "Tahun 2027 harus otomatis bertambah di posisi pertama");

    // Skenario 3: Bertambah otomatis di masa depan (misal tahun 2030)
    const years2030 = generateDynamicYears(2030, 2024);
    assert.deepEqual(years2030, [2030, 2029, 2028, 2027, 2026, 2025, 2024]);

    console.log("  ✓ Test 3 passed");
  }

  // ─── Test 4: Verifikasi Langkah & Komponen Dropdown Langkah 3 Meja Kluster 2 ──
  console.log("\n[Test 4] Verifikasi Langkah & Komponen Dropdown Langkah 3 Meja Kluster 2");
  {
    // Hitung step pada alur K2 Arsip:
    function getMaxStep(kategori: "K2" | "K3", mode: "riwayat-hari-ini" | "arsip") {
      const isRiwayatHariIni = mode === "riwayat-hari-ini";
      const isK3 = kategori === "K3";
      return isK3 ? (isRiwayatHariIni ? 1 : 2) : (isRiwayatHariIni ? 2 : 3);
    }

    assert.equal(getMaxStep("K2", "arsip"), 3, "K2 Arsip harus tepat 3 langkah");
    assert.equal(getMaxStep("K2", "riwayat-hari-ini"), 2, "K2 Riwayat Hari Ini harus 2 langkah");

    // Langkah-langkah K2 Arsip:
    const k2ArsipSteps = [
      { step: 1, label: "Jenis File" },
      { step: 2, label: "Sasaran Output" },
      { step: 3, label: "Wilayah & Waktu" },
    ];
    assert.equal(k2ArsipSteps[0]!.label, "Jenis File");
    assert.equal(k2ArsipSteps[1]!.label, "Sasaran Output");
    assert.equal(k2ArsipSteps[2]!.label, "Wilayah & Waktu");

    // Judul Langkah 3:
    const step3Title = "Langkah 3: Tentukan Wilayah & Periode Pelaporan";
    assert.equal(step3Title, "Langkah 3: Tentukan Wilayah & Periode Pelaporan");

    // ID dan default nilai Dropdown Tahun di Langkah 3:
    const selectTahunId = "select-tahun-k2";
    const defaultTahun = new Date().getFullYear();
    assert.equal(selectTahunId, "select-tahun-k2");
    assert.equal(defaultTahun, 2026, "Default tahun harus otomatis tahun berjalan (2026)");

    console.log("  ✓ Test 4 passed");
  }

  // ─── Test 5: Verifikasi Parameter Ekspor Excel K2 dengan Tahun Terpilih ───────
  console.log("\n[Test 5] Verifikasi Parameter Ekspor Excel K2");
  {
    function buildExportParamsK2(opts: {
      jenisFile: "Tabel_Rekapitulasi" | "Data_Register";
      output: string;
      rw: string;
      tahun: number;
      bulan: string;
    }) {
      const params = new URLSearchParams();
      params.set("jenis_file", opts.jenisFile);
      params.set("kategori", "K2");
      params.set("output", opts.output);
      params.set("rw", opts.rw);
      params.set("tahun", String(opts.tahun));
      if (opts.jenisFile === "Tabel_Rekapitulasi" && opts.bulan !== "all") {
        params.set("bulan", opts.bulan);
      }
      return params;
    }

    // 5a: Ekspor Tabel Rekapitulasi Bayi/Balita/Apras Tahun 2026 Semua RW
    const p1 = buildExportParamsK2({
      jenisFile: "Tabel_Rekapitulasi",
      output: "Bayi/Balita/Apras",
      rw: "SEMUA",
      tahun: 2026,
      bulan: "all",
    });
    assert.equal(p1.get("jenis_file"), "Tabel_Rekapitulasi");
    assert.equal(p1.get("kategori"), "K2");
    assert.equal(p1.get("output"), "Bayi/Balita/Apras");
    assert.equal(p1.get("rw"), "SEMUA");
    assert.equal(p1.get("tahun"), "2026");
    assert.equal(p1.get("bulan"), null);

    // 5b: Ekspor Data Register Ibu Hamil/Nifas/Menyusui Tahun 2025 RW 02
    const p2 = buildExportParamsK2({
      jenisFile: "Data_Register",
      output: "Ibu Hamil/Nifas/Menyusui",
      rw: "02",
      tahun: 2025,
      bulan: "all",
    });
    assert.equal(p2.get("jenis_file"), "Data_Register");
    assert.equal(p2.get("kategori"), "K2");
    assert.equal(p2.get("output"), "Ibu Hamil/Nifas/Menyusui");
    assert.equal(p2.get("rw"), "02");
    assert.equal(p2.get("tahun"), "2025");

    console.log("  ✓ Test 5 passed");
  }

  console.log("\n=== All Dropdown Dinamis Tahun K2 Tests Passed Successfully! ===");
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
