// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import assert from "node:assert/strict";

async function runTests() {
  const {
    formatJenisKelaminExcel,
    getTreeRegisterBayiBalitaApras,
    getTreeRegisterAnakRemaja,
    getTreeRegisterDewasaLansia,
    generateExcelWorkbook,
    ambilLeafColumns,
  } = await import("../src/server/excel");
  const { NAMA_OUTPUT_LAPORAN } = await import("../src/server/laporan");

  console.log("=== Test Pemformatan Jenis Kelamin Excel Data Register ===");

  // 1. Direct function test formatJenisKelaminExcel
  assert.equal(formatJenisKelaminExcel("LAKI_LAKI"), "Laki-Laki");
  assert.equal(formatJenisKelaminExcel("PEREMPUAN"), "Perempuan");
  assert.equal(formatJenisKelaminExcel("Laki-laki"), "Laki-Laki");
  assert.equal(formatJenisKelaminExcel("Laki-Laki"), "Laki-Laki");
  assert.equal(formatJenisKelaminExcel("Perempuan"), "Perempuan");
  assert.equal(formatJenisKelaminExcel("L"), "Laki-Laki");
  assert.equal(formatJenisKelaminExcel("P"), "Perempuan");
  assert.equal(formatJenisKelaminExcel(null), "-");
  assert.equal(formatJenisKelaminExcel(undefined), "-");
  assert.equal(formatJenisKelaminExcel(""), "-");
  assert.equal(formatJenisKelaminExcel("-"), "-");
  console.log("  ✓ Test 1 Passed: formatJenisKelaminExcel menghasilkan 'Laki-Laki' dan 'Perempuan'");

  // 2. Tree Bayi/Balita/Apras
  const treeBayi = getTreeRegisterBayiBalitaApras();
  const leafBayi = ambilLeafColumns(treeBayi);
  const jkColBayi = leafBayi.find((l) => l.header === "Jenis Kelamin");
  assert.ok(jkColBayi, "Kolom Jenis Kelamin harus ada pada Bayi/Balita/Apras");
  assert.equal(jkColBayi.getValue!({ jenis_kelamin: "LAKI_LAKI" } as unknown as Parameters<NonNullable<typeof jkColBayi.getValue>>[0], false), "Laki-Laki");
  assert.equal(jkColBayi.getValue!({ jenis_kelamin: "PEREMPUAN" } as unknown as Parameters<NonNullable<typeof jkColBayi.getValue>>[0], false), "Perempuan");
  console.log("  ✓ Test 2 Passed: Tree Bayi/Balita/Apras memetakan gender menjadi 'Laki-Laki' & 'Perempuan'");

  // 3. Tree Anak/Remaja
  const treeAnak = getTreeRegisterAnakRemaja();
  const leafAnak = ambilLeafColumns(treeAnak);
  const jkColAnak = leafAnak.find((l) => l.header === "Jenis Kelamin");
  assert.ok(jkColAnak, "Kolom Jenis Kelamin harus ada pada Anak/Remaja");
  assert.equal(jkColAnak.getValue!({ jenis_kelamin: "LAKI_LAKI" } as unknown as Parameters<NonNullable<typeof jkColAnak.getValue>>[0], false), "Laki-Laki");
  assert.equal(jkColAnak.getValue!({ jenis_kelamin: "PEREMPUAN" } as unknown as Parameters<NonNullable<typeof jkColAnak.getValue>>[0], false), "Perempuan");
  console.log("  ✓ Test 3 Passed: Tree Anak/Remaja memetakan gender menjadi 'Laki-Laki' & 'Perempuan'");

  // 4. Tree Dewasa/Lansia
  const treeDewasa = getTreeRegisterDewasaLansia();
  const leafDewasa = ambilLeafColumns(treeDewasa);
  const jkColDewasa = leafDewasa.find((l) => l.header === "Jenis Kelamin");
  assert.ok(jkColDewasa, "Kolom Jenis Kelamin harus ada pada Dewasa/Lansia");
  assert.equal(jkColDewasa.getValue!({ jenis_kelamin: "LAKI_LAKI" } as unknown as Parameters<NonNullable<typeof jkColDewasa.getValue>>[0], false), "Laki-Laki");
  assert.equal(jkColDewasa.getValue!({ jenis_kelamin: "PEREMPUAN" } as unknown as Parameters<NonNullable<typeof jkColDewasa.getValue>>[0], false), "Perempuan");
  console.log("  ✓ Test 4 Passed: Tree Dewasa/Lansia memetakan gender menjadi 'Laki-Laki' & 'Perempuan'");

  // 5. Full Workbook Generation for Dewasa/Lansia
  const mockDewasaRegister = {
    tahun: 2026,
    rw: "01",
    output: NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA,
    data_register: {
      tipe: "Dewasa/Lansia",
      data: {
        judul: "Data Register Dewasa/Lansia",
        output: NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA,
        rw: "01",
        tahun: 2026,
        baris: [
          {
            no: 1,
            warga_id: 1,
            nama_dewasa_lansia: "Warga Selesai",
            jenis_kelamin: "PEREMPUAN",
            tanggal_lahir: "1990-01-01",
            kunjungan_bulanan: { Jan: 0, Feb: 0, Maret: 0, April: 0, Mei: 0, Juni: 0, Juli: 0, Agust: 0, Sept: 0, Okt: 0, Nov: null, Des: null },
          },
          {
            no: 2,
            warga_id: 2,
            nama_dewasa_lansia: "Budi Santoso",
            jenis_kelamin: "LAKI_LAKI",
            tanggal_lahir: "1985-11-10",
            kunjungan_bulanan: { Jan: 0, Feb: 0, Maret: 0, April: 0, Mei: 0, Juni: 0, Juli: 0, Agust: 0, Sept: 0, Okt: 0, Nov: null, Des: null },
          },
        ],
        ringkasan: {
          jumlah_kunjungan: { Jan: 0, Feb: 0, Maret: 0, April: 0, Mei: 0, Juni: 0, Juli: 0, Agust: 0, Sept: 0, Okt: 0, Nov: null, Des: null },
          jumlah_sasaran: { Jan: 2, Feb: 2, Maret: 2, April: 2, Mei: 2, Juni: 2, Juli: 2, Agust: 2, Sept: 2, Okt: 2, Nov: null, Des: null },
        },
      },
    },
  };

  const wbDewasa = await generateExcelWorkbook(mockDewasaRegister as unknown as Parameters<typeof generateExcelWorkbook>[0], {
    jenis_file: "Data_Register",
    output: NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA,
    rw: "01",
    tahun: 2026,
  });

  const wsDewasa = wbDewasa.getWorksheet("Data Register");
  assert.ok(wsDewasa, "Worksheet Data Register harus ada");
  // Baris 1-5 adalah kop identitas; baris 6-7 adalah header tier; baris 8 mulai data
  const row1 = wsDewasa.getRow(8);
  assert.equal(row1.getCell(1).value, 1);
  assert.equal(row1.getCell(2).value, "Warga Selesai");
  assert.equal(row1.getCell(3).value, "Perempuan", "Nilai kolom jenis kelamin baris 1 harus 'Perempuan'");

  const row2 = wsDewasa.getRow(9);
  assert.equal(row2.getCell(1).value, 2);
  assert.equal(row2.getCell(2).value, "Budi Santoso");
  assert.equal(row2.getCell(3).value, "Laki-Laki", "Nilai kolom jenis kelamin baris 2 harus 'Laki-Laki'");

  console.log("  ✓ Test 5 Passed: Sel Excel workbook menghasilkan nilai 'Perempuan' dan 'Laki-Laki' secara presisi");

  console.log("\n=== Semua Verifikasi Pemformatan Jenis Kelamin Berhasil! ===");
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
