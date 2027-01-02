// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { GET } from "../src/app/api/bidan/master-warga/template/route";
import { IMPORT_WARGA_EXPECTED_HEADERS } from "../src/lib/validations/schema";

test("Template Import Warga — Unduh Template Excel & Kompatibilitas Import", async (t) => {
  // 1. Eksekusi GET endpoint template
  const response = await GET();
  assert.strictEqual(response.status, 200);
  assert.strictEqual(
    response.headers.get("Content-Type"),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
  assert.ok(
    response.headers.get("Content-Disposition")?.includes("Template_Import_Warga.xlsx")
  );

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  // 2. Baca isi workbook Excel
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);

  const worksheet = workbook.getWorksheet("Template Import Warga");
  assert.ok(worksheet, "Worksheet 'Template Import Warga' harus ada.");

  // 3. Verifikasi Baris 1: Header Tampilan Excel (Title Case & Ramah Pengguna)
  const EXPECTED_EXCEL_HEADERS = [
    "Nama",
    "NIK",
    "Jenis Kelamin",
    "RT/RW",
    "Domisili",
    "No KK",
    "Tanggal Lahir",
    "Status Keluarga",
    "Sasaran Individu",
    "Status Keaktifan Warga",
    "Status Pernikahan",
    "No HP",
    "Nama Ayah",
    "Nama Ibu",
    "Nama Pasangan",
    "Alamat",
  ];

  const headerRow = worksheet.getRow(1);
  const headerValues: string[] = [];
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const val = String(cell.value).trim();
    headerValues.push(val);

    // 3.1 Verifikasi warna fill header:
    // - Sasaran Individu: Kuning (FFFFFF00)
    // - No HP, Nama Ayah, Nama Ibu, Nama Pasangan, Alamat: Oranye (FFFFC000)
    // - Kolom lainnya: Putih (FFFFFFFF)
    const fill = cell.fill as { fgColor?: { argb?: string } } | undefined;
    let expectedFill = "FFFFFFFF";
    if (val === "Sasaran Individu") {
      expectedFill = "FFFFFF00";
    } else if (["No HP", "Nama Ayah", "Nama Ibu", "Nama Pasangan", "Alamat"].includes(val)) {
      expectedFill = "FFFFC000";
    }

    assert.strictEqual(
      fill?.fgColor?.argb,
      expectedFill,
      `Fill color kolom '${val}' (${colNumber}) harus ${expectedFill}`
    );
    assert.strictEqual(cell.font?.color?.argb, "FF000000", "Warna teks harus hitam (FF000000)");
  });

  assert.deepStrictEqual(
    headerValues,
    EXPECTED_EXCEL_HEADERS,
    "Header baris 1 harus sesuai format ramah pengguna (Title Case)"
  );

  // 4. Verifikasi Baris 2: Tidak Boleh Ada Data Contoh (Kosong)
  const row2 = worksheet.getRow(2);
  let hasRow2Value = false;
  row2.eachCell({ includeEmpty: true }, (cell) => {
    if (cell.value !== null && cell.value !== undefined && cell.value !== "") {
      hasRow2Value = true;
    }
  });
  assert.strictEqual(
    hasRow2Value,
    false,
    "Baris ke-2 (baris data) di bawah judul harus benar-benar kosong tanpa data contoh"
  );

  // 5. Verifikasi Catatan / Komentar Sel (cell.note) Ditiadakan pada Baris Header (ke-1)
  for (let colIdx = 1; colIdx <= 16; colIdx++) {
    const colName = IMPORT_WARGA_EXPECTED_HEADERS[colIdx - 1];
    const cell = worksheet.getCell(1, colIdx);

    assert.strictEqual(
      cell.note,
      undefined,
      `Kolom ${colName} (kolom ${colIdx}) tidak boleh memiliki cell.note (catatan/komentar header).`
    );
  }

  // 6. Verifikasi Dropdown ENUM dan Format Text / Date
  // jenis_kelamin ada di kolom ke-3 (C)
  const cellC2 = worksheet.getCell(2, 3);
  assert.strictEqual(cellC2.dataValidation?.type, "list");
  assert.deepStrictEqual(cellC2.dataValidation?.formulae, ['"Laki-laki,Perempuan"']);

  // domisili ada di kolom ke-5 (E)
  const cellE2 = worksheet.getCell(2, 5);
  assert.strictEqual(cellE2.dataValidation?.type, "list");
  assert.deepStrictEqual(cellE2.dataValidation?.formulae, ['"Warga Asli,Warga Luar"']);

  // nik ada di kolom ke-2 (B)
  assert.strictEqual(worksheet.getCell(2, 2).numFmt, "@");

  // tanggal_lahir ada di kolom ke-7 (G)
  assert.strictEqual(worksheet.getCell(2, 7).numFmt, "yyyy-mm-dd");

  // 6.1 Verifikasi Alignment Kolom dan Sel Data (Center & Middle)
  for (let colIdx = 1; colIdx <= 16; colIdx++) {
    const col: ExcelJS.Column = worksheet.getColumn(colIdx);
    assert.strictEqual(col.alignment?.horizontal, "center", `Kolom ke-${colIdx} harus horizontal center`);
    assert.strictEqual(col.alignment?.vertical, "middle", `Kolom ke-${colIdx} harus vertical middle`);

    const cellRow2: ExcelJS.Cell = worksheet.getCell(2, colIdx);
    assert.strictEqual(cellRow2.alignment?.horizontal, "center", `Sel (2, ${colIdx}) harus horizontal center`);
    assert.strictEqual(cellRow2.alignment?.vertical, "middle", `Sel (2, ${colIdx}) harus vertical middle`);
  }

  // 7. Verifikasi Integrasi dengan Import Engine
  const { parseAndValidateImportExcel } = await import("../src/server/warga");
  const mockDbClient = {
    master_warga: {
      findMany: async () => [],
    },
  };

  // 7.1 Import template kosong langsung -> harus ditolak rapi sebagai 'baris data kosong' tanpa error kolom
  const emptyImportResult = await parseAndValidateImportExcel(
    buffer,
    "Template_Import_Warga.xlsx",
    mockDbClient as unknown as Parameters<typeof parseAndValidateImportExcel>[2]
  );
  assert.strictEqual(emptyImportResult.isValid, false);
  assert.strictEqual(emptyImportResult.totalRows, 0);
  assert.ok(
    emptyImportResult.errors.some((e) =>
      e.message.includes("File Excel tidak berisi data warga untuk diimport")
    ),
    "Import template kosong harus menampilkan pesan bahwa file tidak berisi data warga"
  );
  assert.strictEqual(
    emptyImportResult.errors.some((e) => e.message.includes("tidak ditemukan pada baris header")),
    false,
    "Tidak boleh ada error header hilang"
  );

  // 7.2 Mengisi 1 baris data warga pada template -> harus berhasil di-parse dan valid
  const testWargaData: Record<string, string> = {
    nama: "Siti Rahayu",
    nik: "3303145502900001",
    jenis_kelamin: "Perempuan",
    rt_rw: "02/03",
    domisili: "Warga Asli",
    no_kk: "3303140001900001",
    tanggal_lahir: "1990-05-20",
    status_keluarga: "Istri",
    sasaran_individu: "",
    status_keaktifan_warga: "Aktif",
    status_pernikahan: "Kawin",
    no_hp: "081298765432",
    nama_ayah: "Sugeng",
    nama_ibu: "Wartini",
    nama_pasangan: "Budi",
    alamat: "Jl. Kenanga No. 5",
  };
  const rowValues = IMPORT_WARGA_EXPECTED_HEADERS.map((h) => testWargaData[h] ?? "");
  worksheet.addRow(rowValues);

  const filledBuffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const filledImportResult = await parseAndValidateImportExcel(
    filledBuffer,
    "Template_Import_Warga_Terisi.xlsx",
    mockDbClient as unknown as Parameters<typeof parseAndValidateImportExcel>[2]
  );

  assert.strictEqual(filledImportResult.isValid, true);
  assert.strictEqual(filledImportResult.totalRows, 1);
  assert.strictEqual(filledImportResult.validCount, 1);
  assert.strictEqual(filledImportResult.errorCount, 0);
  const row0 = filledImportResult.rows[0];
  assert.ok(row0, "row0 harus ada");
  assert.strictEqual(row0.nama, "Siti Rahayu");
  assert.strictEqual(row0.nik, "3303145502900001");
  assert.strictEqual(row0.domisili, "Warga Asli");
  assert.strictEqual(row0.alamat, "Jl. Kenanga No. 5");
});
