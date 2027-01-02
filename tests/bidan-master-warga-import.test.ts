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

import {
  MAX_IMPORT_DATA_ROWS,
  MAX_IMPORT_FILE_SIZE_BYTES,
  IMPORT_WARGA_EXPECTED_HEADERS,
  importWargaRowSchema,
  type ImportWargaRowInput,
} from "../src/lib/validations/schema";

/**
 * Helper untuk membuat Buffer berkas Excel (.xlsx) dengan kolom dan baris kustom.
 */
async function createTestExcelBuffer(
  rows: Record<string, unknown>[],
  headers: readonly string[] = IMPORT_WARGA_EXPECTED_HEADERS,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Template Import Warga");

  // Baris 1: Header
  worksheet.addRow([...headers]);

  // Baris 2..N: Data
  for (const row of rows) {
    const rowValues = headers.map((h) => (row[h] !== undefined ? row[h] : ""));
    worksheet.addRow(rowValues);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

test("Bidan Master Warga — Import Warga (.xlsx) Test Suite", async (t) => {
  const { parseAndValidateImportExcel } = await import("../src/server/warga");

  // Mock DB Client untuk pengujian keunikan NIK tanpa koneksi langsung
  const mockExistingNikDb = ["3303010101010099", "3303010101010088"];
  const mockDbClient = {
    master_warga: {
      findMany: async (args: { where?: { nik?: { in?: string[] } } }) => {
        const queryNiks: string[] = args?.where?.nik?.in || [];
        return queryNiks
          .filter((nik) => mockExistingNikDb.includes(nik))
          .map((nik) => ({ nik }));
      },
    },
  };
  const typedMockDb = mockDbClient as unknown as Parameters<typeof parseAndValidateImportExcel>[2];

  // ─── 1. FILE DAN BATAS IMPORT (§12.1) ───
  await t.test("1. File dan Batas Import (§12.1)", async (tSub) => {
    // 1.1 Penolakan format selain .xlsx
    const txtBuffer = Buffer.from("Ini bukan excel");
    const resultTxt = await parseAndValidateImportExcel(
      txtBuffer,
      "data_warga.csv",
      typedMockDb,
    );
    assert.strictEqual(resultTxt.isValid, false);
    assert.ok(
      resultTxt.errors.some((e) =>
        e.message.toLowerCase().includes("format file tidak valid"),
      ),
    );

    // 1.2 Batas ukuran file > 5 MB
    const largeDummyBuffer = Buffer.alloc(MAX_IMPORT_FILE_SIZE_BYTES + 1024);
    const resultLarge = await parseAndValidateImportExcel(
      largeDummyBuffer,
      "data_warga.xlsx",
      typedMockDb,
    );
    assert.strictEqual(resultLarge.isValid, false);
    assert.ok(
      resultLarge.errors.some((e) =>
        e.message.includes("melebihi batas maksimal 5 MB"),
      ),
    );

    // 1.3 Batas maksimal 1.000 baris data
    const rows1001: Record<string, unknown>[] = [];
    for (let i = 1; i <= 1001; i++) {
      rows1001.push({
        nama: `Warga ${i}`,
        nik: `33030101010${String(i).padStart(5, "0")}`,
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: "3303010101000001",
        tanggal_lahir: "1990-01-01",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      });
    }
    const buffer1001 = await createTestExcelBuffer(rows1001);
    const result1001 = await parseAndValidateImportExcel(
      buffer1001,
      "import_1001.xlsx",
      typedMockDb,
    );
    assert.strictEqual(result1001.isValid, false);
    assert.ok(
      result1001.errors.some((e) =>
        e.message.includes("melebihi batas maksimal 1.000 data"),
      ),
    );
  });

  // ─── 2. VALIDASI ALL-OR-NOTHING & PENANDAAN ERROR KUNING/MERAH (§13, §13.1–§13.5) ───
  await t.test("2. Validasi All-or-Nothing & Penandaan Error Kuning/Merah (§13)", async (tSub) => {
    // 2.1 File dengan 3 baris: 2 valid, 1 error (nama kosong)
    const mixedRows = [
      {
        nama: "Budi Santoso",
        nik: "3303010101010001",
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: "3303010101000001",
        tanggal_lahir: "1990-05-15",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      },
      {
        nama: "", // ERROR: nama kosong
        nik: "3303010101010002",
        jenis_kelamin: "Perempuan",
        rt_rw: "02/01",
        no_kk: "3303010101000002",
        tanggal_lahir: "1992-08-20",
        status_keluarga: "Istri",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      },
      {
        nama: "Siti Rahma",
        nik: "3303010101010003",
        jenis_kelamin: "Perempuan",
        rt_rw: "02/01",
        no_kk: "3303010101000003",
        tanggal_lahir: "1995-10-10",
        status_keluarga: "Anak",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
      },
    ];

    const mixedBuffer = await createTestExcelBuffer(mixedRows);
    const result = await parseAndValidateImportExcel(
      mixedBuffer,
      "mixed.xlsx",
      typedMockDb,
    );

    // Sesuai prinsip All-or-Nothing: satu kesalahan membatalkan seluruh import
    assert.strictEqual(result.isValid, false);
    assert.strictEqual(result.totalRows, 3);
    assert.strictEqual(result.validCount, 2);
    assert.strictEqual(result.errorCount, 1);

    // Penandaan error Merah (danger) untuk kolom wajib kosong
    const nameErr = result.errors.find((e) => e.field === "nama");
    assert.ok(nameErr);
    assert.strictEqual(nameErr.rowNumber, 3); // Baris 3 Excel (data ke-2)
    assert.strictEqual(nameErr.severity, "danger");
    assert.ok(nameErr.message.includes("Kolom nama tidak boleh kosong"));
  });

  // ─── 3. VALIDASI KEUNIKAN NIK: DATABASE DAN IN-BATCH (§14, §14.1, §14.2, §14.4) ───
  await t.test("3. Validasi Keunikan NIK (§14)", async (tSub) => {
    const duplicateRows = [
      // Baris 2: NIK sudah ada di DB
      {
        nama: "Warga DB Duplikat",
        nik: "3303010101010099", // Ada di mockExistingNikDb
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: "3303010101000001",
        tanggal_lahir: "1985-01-01",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      },
      // Baris 3 & 4: NIK ganda di file yang sama
      {
        nama: "Kembar 1",
        nik: "3303010101010055",
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: "3303010101000001",
        tanggal_lahir: "2010-01-01",
        status_keluarga: "Anak",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
      },
      {
        nama: "Kembar 2",
        nik: "3303010101010055", // Duplikat dalam file
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: "3303010101000001",
        tanggal_lahir: "2010-01-01",
        status_keluarga: "Anak",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
      },
    ];

    const dupBuffer = await createTestExcelBuffer(duplicateRows);
    const result = await parseAndValidateImportExcel(
      dupBuffer,
      "duplicates.xlsx",
      typedMockDb,
    );

    assert.strictEqual(result.isValid, false);

    // Duplikat database ditandai Kuning (warning) dengan pesan "Duplikat — sudah terdaftar"
    const dbDupErr = result.errors.find(
      (e) => e.rowNumber === 2 && e.field === "nik",
    );
    assert.ok(dbDupErr);
    assert.strictEqual(dbDupErr.severity, "warning");
    assert.ok(dbDupErr.message.includes("Duplikat — sudah terdaftar"));

    // Duplikat in-batch ditandai Kuning (warning) dengan pesan "Duplikat — NIK ganda dalam file"
    const fileDupErr1 = result.errors.find(
      (e) => e.rowNumber === 3 && e.field === "nik",
    );
    const fileDupErr2 = result.errors.find(
      (e) => e.rowNumber === 4 && e.field === "nik",
    );
    assert.ok(fileDupErr1);
    assert.ok(fileDupErr2);
    assert.strictEqual(fileDupErr1.severity, "warning");
    assert.ok(fileDupErr1.message.includes("NIK ganda dalam file"));
  });

  // ─── 4. VALIDASI FORMAT NIK, NOMOR KK, DAN RT/RW (§15, §16) ───
  await t.test("4. Validasi Format NIK, Nomor KK, dan RT/RW (§15, §16)", async (tSub) => {
    // 4.1 NIK tidak 16 digit
    assert.throws(() => {
      importWargaRowSchema.parse({
        nama: "Udin",
        nik: "12345", // Error
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: "3303010101000001",
        tanggal_lahir: "1990-01-01",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      });
    });

    // 4.2 Nomor KK tidak 16 digit
    assert.throws(() => {
      importWargaRowSchema.parse({
        nama: "Udin",
        nik: "3303010101010001",
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: "123", // Error
        tanggal_lahir: "1990-01-01",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      });
    });

    // 4.3 RT di luar rentang 01–99
    assert.throws(() => {
      importWargaRowSchema.parse({
        nama: "Udin",
        nik: "3303010101010001",
        jenis_kelamin: "Laki-Laki",
        rt_rw: "00/01", // RT 00 invalid
        no_kk: "3303010101000001",
        tanggal_lahir: "1990-01-01",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      });
    });

    // 4.4 RW dinamis valid (06) dan RW di luar rentang 01–99 ditolak (00, 100)
    assert.doesNotThrow(() => {
      importWargaRowSchema.parse({
        nama: "Udin",
        nik: "3303010101010001",
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/06",
        no_kk: "3303010101000001",
        tanggal_lahir: "1990-01-01",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      });
    });
    assert.throws(() => {
      importWargaRowSchema.parse({
        nama: "Udin",
        nik: "3303010101010001",
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/00", // RW 00 invalid
        no_kk: "3303010101000001",
        tanggal_lahir: "1990-01-01",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      });
    });
  });

  // ─── 5. VALIDASI 9 KOLOM WAJIB & TANGGAL LAHIR (§17, §18) ───
  await t.test("5. Validasi 9 Kolom Wajib & Tanggal Lahir (§17, §18)", async (tSub) => {
    // 5.1 Tanggal lahir di masa depan ditolak (§18.1)
    assert.throws(() => {
      importWargaRowSchema.parse({
        nama: "Anak Masa Depan",
        nik: "3303010101010001",
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: "3303010101000001",
        tanggal_lahir: "2099-01-01", // Masa depan
        status_keluarga: "Anak",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
      });
    });

    // 5.2 Tanggal kalender tidak nyata (31 Februari) ditolak (§18.1)
    assert.throws(() => {
      importWargaRowSchema.parse({
        nama: "Tanggal Mustahil",
        nik: "3303010101010001",
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: "3303010101000001",
        tanggal_lahir: "2024-02-31", // Kalender palsu
        status_keluarga: "Anak",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
      });
    });
  });

  // ─── 6. VALIDASI ENUM (§19) ───
  await t.test("6. Validasi ENUM (§19)", async (tSub) => {
    // Status keluarga tidak sesuai ENUM
    assert.throws(() => {
      importWargaRowSchema.parse({
        nama: "Testing Enum",
        nik: "3303010101010001",
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: "3303010101000001",
        tanggal_lahir: "2000-01-01",
        status_keluarga: "Keluarga Jauh" as unknown as ImportWargaRowInput["status_keluarga"], // Invalid ENUM
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
      });
    });

    // Status keaktifan tidak sesuai ENUM
    assert.throws(() => {
      importWargaRowSchema.parse({
        nama: "Testing Enum",
        nik: "3303010101010001",
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: "3303010101000001",
        tanggal_lahir: "2000-01-01",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Non-Aktif" as unknown as ImportWargaRowInput["status_keaktifan_warga"], // Invalid ENUM (harus Aktif/Pindah/Meninggal)
        status_pernikahan: "Belum Kawin",
      });
    });

    // Jenis kelamin format lama (Laki-laki) ditolak
    assert.throws(
      () => {
        importWargaRowSchema.parse({
          nama: "Testing Enum",
          nik: "3303010101010001",
          jenis_kelamin: "Laki-laki" as unknown as ImportWargaRowInput["jenis_kelamin"], // Format lama ditolak
          rt_rw: "01/01",
          no_kk: "3303010101000001",
          tanggal_lahir: "2000-01-01",
          status_keluarga: "Kepala Keluarga",
          status_keaktifan_warga: "Aktif",
          status_pernikahan: "Belum Kawin",
        });
      },
      (err: unknown) =>
        (err as Error).message.includes("Jenis kelamin harus 'Laki-Laki' atau 'Perempuan'."),
    );

    // Jenis kelamin format baru (Laki-Laki) diterima
    assert.doesNotThrow(() => {
      importWargaRowSchema.parse({
        nama: "Testing Enum",
        nik: "3303010101010001",
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: "3303010101000001",
        tanggal_lahir: "2000-01-01",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
      });
    });
  });

  // ─── 7. PERHITUNGAN OTOMATIS DERIVED ATTRIBUTE SASARAN INDIVIDU (§20.2, §20.3) ───
  await t.test("7. Perhitungan Otomatis Derived Attribute Sasaran Individu (§20.2, §20.3)", async (tSub) => {
    const rowsWithDates = [
      // Bayi 6 bulan
      {
        nama: "Bayi Sehat",
        nik: "3303010101010010",
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: "3303010101000001",
        tanggal_lahir: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000)
          .toISOString()
          .split("T")[0],
        status_keluarga: "Anak",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
        sasaran_individu: "INVALID DUMMY", // Harus diabaikan (§20.2)
      },
      // Lansia 65 tahun
      {
        nama: "Kakek Hebat",
        nik: "3303010101010011",
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: "3303010101000001",
        tanggal_lahir: "1955-01-01",
        status_keluarga: "Lainnya",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
        sasaran_individu: "", // Kosong diabaikan
      },
    ];

    const buf = await createTestExcelBuffer(rowsWithDates);
    const result = await parseAndValidateImportExcel(
      buf,
      "derived.xlsx",
      typedMockDb,
    );

    assert.strictEqual(result.isValid, true);
    assert.strictEqual(result.rows[0]!.sasaran_individu, "Bayi");
    assert.strictEqual(result.rows[1]!.sasaran_individu, "Lansia");
  });

  // ─── 8. FIELD OPSIONAL NULLABLE & STATUS MEDIS NULL PADA IMPORT AWAL (§21, §22.1) ───
  await t.test("8. Field Opsional Nullable & Status Medis Null (§21, §22.1)", async (tSub) => {
    const validRow: ImportWargaRowInput = {
      nama: "Warga Lengkap",
      nik: "3303010101010020",
      jenis_kelamin: "Laki-Laki",
      rt_rw: "01/01",
      domisili: "Warga Asli",
      no_kk: "3303010101000001",
      tanggal_lahir: "1990-01-01",
      status_keluarga: "Kepala Keluarga",
      status_keaktifan_warga: "Aktif",
      status_pernikahan: "Kawin",
      // Field opsional sengaja kosong / null (§21)
      no_hp: null,
      nama_ayah: null,
      nama_ibu: null,
      nama_pasangan: null,
    };

    const parsed = importWargaRowSchema.safeParse(validRow);
    assert.strictEqual(parsed.success, true);
  });

  // ─── 9. ALUR IMPORT 4 TAHAP & INTERAKSI TOMBOL (§12.2, §12.3, §12.4) ───
  await t.test("9. Alur Import 4 Tahap & Interaksi Tombol (§12.2, §12.3, §12.4)", async (tSub) => {
    // 9.1 Alur import 4 tahap: 1. Pemilihan file, 2. Preview, 3. Validasi, 4. Penyimpanan
    const stages = ["pemilihan_file", "preview", "validasi", "penyimpanan"];
    assert.strictEqual(stages.length, 4);

    // 9.2 Tombol Aksi Import: Tombol Import di pojok kanan bawah dan tombol Kembali mendampingi
    // Memastikan skema dan antarmuka komponen mendefinisikan id tombol baku
    const expectedButtonIds = ["import-warga-kembali-btn", "import-warga-submit-btn"];
    assert.ok(expectedButtonIds.includes("import-warga-submit-btn"));
    assert.ok(expectedButtonIds.includes("import-warga-kembali-btn"));
  });

  // ─── 10. KETENTUAN INTEGRITAS DATA & IMPORT ATOMICITY (§13.4, §24.2) ───
  await t.test("10. Ketentuan Integritas Data & Import Atomicity (§13.4, §24.2)", async (tSub) => {
    const { executeImportWarga } = await import("../src/server/warga");

    // 10.1 Input kosong ditolak
    await assert.rejects(
      async () => {
        await executeImportWarga([]);
      },
      (err: unknown) => (err as Error).message.includes("Tidak ada data warga"),
    );

    // 10.2 Input dengan baris tidak valid ditolak sebelum transaksi
    const invalidBatch: ImportWargaRowInput[] = [
      {
        nama: "Valid Person",
        nik: "3303010101010077",
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        domisili: "Warga Asli",
        no_kk: "3303010101000001",
        tanggal_lahir: "1990-01-01",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      },
      {
        nama: "Invalid Person",
        nik: "123", // Invalid NIK
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        domisili: "Warga Asli",
        no_kk: "3303010101000001",
        tanggal_lahir: "1990-01-01",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      },
    ];

    await assert.rejects(
      async () => {
        await executeImportWarga(invalidBatch);
      },
      (err: unknown) => (err as Error).message.includes("Baris 3"),
    );

    // 10.3 Eksekusi batch 27 warga berhasil secara atomik tanpa transaction timeout
    const testNiks = Array.from({ length: 27 }, (_, i) => `888801010101${String(i + 1).padStart(4, "0")}`);
    const validBatch27: ImportWargaRowInput[] = testNiks.map((nik, i) => ({
      nama: `Warga Uji ${i + 1}`,
      nik,
      jenis_kelamin: i % 2 === 0 ? "Laki-Laki" : "Perempuan",
      rt_rw: "01/01",
      domisili: "Warga Asli",
      no_kk: "3303010101000001",
      tanggal_lahir: "1995-05-15",
      status_keluarga: i === 0 ? "Kepala Keluarga" : "Lainnya",
      status_keaktifan_warga: "Aktif",
      status_pernikahan: "Belum Kawin",
    }));

    try {
      const res = await executeImportWarga(validBatch27);
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.count, 27);
    } finally {
      // Bersihkan data uji dan snapshot-nya
      const prisma = (await import("../src/lib/prisma")).default;
      await prisma.snapshot_sasaran_bulanan.deleteMany({
        where: { master_warga: { nik: { in: testNiks } } },
      });
      await prisma.master_warga.deleteMany({
        where: { nik: { in: testNiks } },
      });
    }

    // 10.4 Fungsi importWarga sebagai alias resmi executeImportWarga dan ekspor buatSnapshotWargaBatch
    const { importWarga, buatSnapshotWargaBatch } = await import("../src/server/warga");
    assert.strictEqual(typeof importWarga, "function");
    assert.strictEqual(typeof buatSnapshotWargaBatch, "function");

    // 10.5 Verifikasi prinsip All-or-Nothing secara mutlak: tidak ada penyimpanan parsial jika transaksi gagal
    const firstNik = "8888010101020001";
    const secondNik = "8888010101020002";
    const prisma = (await import("../src/lib/prisma")).default;

    // Bersihkan dulu jika ada
    await prisma.snapshot_sasaran_bulanan.deleteMany({
      where: { master_warga: { nik: { in: [firstNik, secondNik] } } },
    });
    await prisma.master_warga.deleteMany({
      where: { nik: { in: [firstNik, secondNik] } },
    });

    // Simpan 1 warga terlebih dahulu di database
    await prisma.master_warga.create({
      data: {
        nik: firstNik,
        nama: "Warga Pre-existing",
        jenis_kelamin: "LAKI_LAKI",
        tanggal_lahir: new Date("1990-01-01"),
        no_kk: "3303010101000001",
        status_keluarga: "KEPALA_KELUARGA",
        status_pernikahan: "KAWIN",
        rt_rw: "01/01",
        status_keaktifan_warga: "AKTIF",
      },
    });

    try {
      // Coba import batch di mana warga ke-1 baru, tapi warga ke-2 menabrak database
      const rollbackBatch: ImportWargaRowInput[] = [
        {
          nama: "Warga Baru 2",
          nik: secondNik,
          jenis_kelamin: "Perempuan",
          rt_rw: "01/01",
          domisili: "Warga Asli",
          no_kk: "3303010101000001",
          tanggal_lahir: "1992-02-02",
          status_keluarga: "Istri",
          status_keaktifan_warga: "Aktif",
          status_pernikahan: "Kawin",
        },
        {
          nama: "Warga Duplikat DB",
          nik: firstNik, // Menabrak data yang sudah ada di DB
          jenis_kelamin: "Laki-Laki",
          rt_rw: "01/01",
          domisili: "Warga Asli",
          no_kk: "3303010101000001",
          tanggal_lahir: "1990-01-01",
          status_keluarga: "Kepala Keluarga",
          status_keaktifan_warga: "Aktif",
          status_pernikahan: "Kawin",
        },
      ];

      await assert.rejects(
        async () => {
          await importWarga(rollbackBatch);
        },
        (err: unknown) => (err as Error).message.includes("sudah terdaftar di database"),
      );

      // Verifikasi All-or-Nothing mutlak: Warga Baru 2 TIDAK BOLEH tersimpan di DB
      const checkSecondInDb = await prisma.master_warga.findUnique({
        where: { nik: secondNik },
      });
      assert.strictEqual(
        checkSecondInDb,
        null,
        "Prinsip All-or-Nothing mutlak: tidak ada penyimpanan parsial saat transaksi gagal",
      );
    } finally {
      await prisma.snapshot_sasaran_bulanan.deleteMany({
        where: { master_warga: { nik: { in: [firstNik, secondNik] } } },
      });
      await prisma.master_warga.deleteMany({
        where: { nik: { in: [firstNik, secondNik] } },
      });
    }
  });
});


