/* eslint-disable @typescript-eslint/no-explicit-any */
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
  IMPORT_WARGA_EXPECTED_HEADERS,
} from "../src/lib/validations/schema";

/**
 * Helper untuk membuat Buffer berkas Excel (.xlsx) dengan baris kustom.
 */
async function createTestExcelBuffer(
  rows: Record<string, any>[],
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

test("Otomatisasi Relasi Keluarga (Smart Auto-fill) Import Data Warga Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    parseAndValidateImportExcel,
    executeImportWarga,
  } = await import("../src/server/warga");

  const timestamp = Date.now();
  // Generator No KK & NIK unik tepat 16 digit untuk pengujian
  let counter = 1000;
  const generateKk = (prefix = "3201") => {
    const cleanPrefix = prefix.replace(/\D/g, "");
    const middleLen = Math.max(0, 16 - cleanPrefix.length - 4);
    return `${cleanPrefix}${String(timestamp).slice(-middleLen)}${String(counter++).padStart(4, "0")}`;
  };
  const generateNik = (prefix = "3201") => {
    const cleanPrefix = prefix.replace(/\D/g, "");
    const middleLen = Math.max(0, 16 - cleanPrefix.length - 4);
    return `${cleanPrefix}${String(timestamp).slice(-middleLen)}${String(counter++).padStart(4, "0")}`;
  };

  const createdWargaIds: number[] = [];

  // Helper untuk melacak ID warga yang dibuat agar dapat dibersihkan di akhir tes
  const trackCreatedWarga = async (niks: string[]) => {
    const found = await prisma.master_warga.findMany({
      where: { nik: { in: niks } },
      select: { id: true },
    });
    for (const item of found) {
      if (!createdWargaIds.includes(item.id)) {
        createdWargaIds.push(item.id);
      }
    }
  };

  // ─── 1. Skenario Keluarga Utuh dalam Berkas Excel yang Sama ────────────────
  await t.test("1. Keluarga Utuh dalam File Excel (Kepala Keluarga, Istri, Anak)", async () => {
    const testKk = generateKk("3201");
    const nikAyah = generateNik("320101");
    const nikIbu = generateNik("320102");
    const nikAnak = generateNik("320103");

    const excelRows = [
      {
        nama: "Budi Santoso",
        nik: nikAyah,
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: testKk,
        tanggal_lahir: "1980-05-10",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
        nama_ayah: "",
        nama_ibu: "",
        nama_pasangan: "",
      },
      {
        nama: "Siti Rahmah",
        nik: nikIbu,
        jenis_kelamin: "Perempuan",
        rt_rw: "01/01",
        no_kk: testKk,
        tanggal_lahir: "1983-08-20",
        status_keluarga: "Istri",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
        nama_ayah: "",
        nama_ibu: "",
        nama_pasangan: "",
      },
      {
        nama: "Doni Santoso",
        nik: nikAnak,
        jenis_kelamin: "Laki-Laki",
        rt_rw: "01/01",
        no_kk: testKk,
        tanggal_lahir: "2015-02-14",
        status_keluarga: "Anak",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
        nama_ayah: "",
        nama_ibu: "",
        nama_pasangan: "",
      },
    ];

    const buffer = await createTestExcelBuffer(excelRows);
    const preview = await parseAndValidateImportExcel(buffer);

    assert.equal(preview.isValid, true, "Validasi preview harus berhasil");
    assert.equal(preview.rows.length, 3, "Harus ada 3 baris preview");

    const rowAyah = preview.rows.find((r) => r.nik === nikAyah)!;
    const rowIbu = preview.rows.find((r) => r.nik === nikIbu)!;
    const rowAnak = preview.rows.find((r) => r.nik === nikAnak)!;

    // Verifikasi Kepala Keluarga (Laki-laki)
    assert.equal(rowAyah.nama_pasangan, "Siti Rahmah", "Pasangan Kepala Keluarga terisi nama Istri");
    assert.equal(rowAyah.nama_ayah, null, "Nama Ayah Kepala Keluarga harus null");
    assert.equal(rowAyah.nama_ibu, null, "Nama Ibu Kepala Keluarga harus null");

    // Verifikasi Istri (Perempuan)
    assert.equal(rowIbu.nama_pasangan, "Budi Santoso", "Pasangan Istri terisi nama Kepala Keluarga");
    assert.equal(rowIbu.nama_ayah, null, "Nama Ayah Istri harus null");
    assert.equal(rowIbu.nama_ibu, null, "Nama Ibu Istri harus null");

    // Verifikasi Anak
    assert.equal(rowAnak.nama_ayah, "Budi Santoso", "Nama Ayah Anak terisi nama Kepala Keluarga");
    assert.equal(rowAnak.nama_ibu, "Siti Rahmah", "Nama Ibu Anak terisi nama Istri");
    assert.equal(rowAnak.nama_pasangan, null, "Nama Pasangan Anak harus null");

    // Eksekusi penyimpanan ke database dan snapshot bulanan
    const execResult = await executeImportWarga(preview.rows as any);
    assert.equal(execResult.success, true);
    assert.equal(execResult.count, 3);
    await trackCreatedWarga([nikAyah, nikIbu, nikAnak]);

    // Verifikasi data permanen di master_warga
    const dbAnak = await prisma.master_warga.findUnique({ where: { nik: nikAnak } });
    assert.ok(dbAnak);
    assert.equal(dbAnak.nama_ayah, "Budi Santoso");
    assert.equal(dbAnak.nama_ibu, "Siti Rahmah");
    assert.equal(dbAnak.nama_pasangan, null);
    assert.notEqual(dbAnak.nama_ayah, "-");
    assert.notEqual(dbAnak.nama_ibu, "-");

    // Verifikasi snapshot_sasaran_bulanan
    const snapshotAnak = await prisma.snapshot_sasaran_bulanan.findFirst({
      where: { warga_id: dbAnak.id },
    });
    assert.ok(snapshotAnak, "Snapshot bulanan anak harus terbentuk");
    assert.equal(snapshotAnak.nama_ayah_snapshot, "Budi Santoso");
    assert.equal(snapshotAnak.nama_ibu_snapshot, "Siti Rahmah");
    assert.equal(snapshotAnak.nama_pasangan_snapshot, null);
  });

  // ─── 2. Skenario Relasi Silang Antar Berkas Excel dan Database ──────────────
  await t.test("2. Relasi Silang Antar Excel dan Warga yang Sudah Ada di Database", async () => {
    const testKk = generateKk("3202");
    const nikAyahDb = generateNik("320201");
    const nikIbuDb = generateNik("320202");
    const nikAnakExcel = generateNik("320203");

    // Daftarkan Kepala Keluarga dan Istri terlebih dahulu ke database
    const ayahDb = await prisma.master_warga.create({
      data: {
        nama: "Ahmad Dahlan",
        nik: nikAyahDb,
        jenis_kelamin: "LAKI_LAKI",
        rt_rw: "02/03",
        no_kk: testKk,
        tanggal_lahir: new Date("1978-03-12"),
        status_keluarga: "KEPALA_KELUARGA",
        status_keaktifan_warga: "AKTIF",
        status_pernikahan: "KAWIN",
        nama_pasangan: "Fatimah Zahra",
      },
    });
    createdWargaIds.push(ayahDb.id);

    const ibuDb = await prisma.master_warga.create({
      data: {
        nama: "Fatimah Zahra",
        nik: nikIbuDb,
        jenis_kelamin: "PEREMPUAN",
        rt_rw: "02/03",
        no_kk: testKk,
        tanggal_lahir: new Date("1982-07-25"),
        status_keluarga: "ISTRI",
        status_keaktifan_warga: "AKTIF",
        status_pernikahan: "KAWIN",
        nama_pasangan: "Ahmad Dahlan",
      },
    });
    createdWargaIds.push(ibuDb.id);

    // Di dalam file Excel, HANYA terdapat baris Anak dengan relasi kosong
    const excelRows = [
      {
        nama: "Bilal Dahlan",
        nik: nikAnakExcel,
        jenis_kelamin: "Laki-Laki",
        rt_rw: "02/03",
        no_kk: testKk,
        tanggal_lahir: "2018-09-09",
        status_keluarga: "Anak",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
        nama_ayah: "",
        nama_ibu: "",
        nama_pasangan: "",
      },
    ];

    const buffer = await createTestExcelBuffer(excelRows);
    const preview = await parseAndValidateImportExcel(buffer);

    assert.equal(preview.isValid, true);
    const rowAnak = preview.rows[0];
    assert.ok(rowAnak);
    assert.equal(rowAnak.nama_ayah, "Ahmad Dahlan", "Nama Ayah terdeteksi dari database");
    assert.equal(rowAnak.nama_ibu, "Fatimah Zahra", "Nama Ibu terdeteksi dari database");
    assert.equal(rowAnak.nama_pasangan, null);

    // Simpan ke database
    await executeImportWarga(preview.rows as any);
    await trackCreatedWarga([nikAnakExcel]);

    const dbAnak = await prisma.master_warga.findUnique({ where: { nik: nikAnakExcel } });
    assert.ok(dbAnak);
    assert.equal(dbAnak.nama_ayah, "Ahmad Dahlan");
    assert.equal(dbAnak.nama_ibu, "Fatimah Zahra");
  });

  // ─── 3. Skenario Prioritas Data Manual (Manual vs Otomatis) ─────────────────
  await t.test("3. Prioritas Data Manual vs Otomatis (Jangan Menimpa Input Pengguna)", async () => {
    const testKk = generateKk("3203");
    const nikAyah = generateNik("320301");
    const nikIbu = generateNik("320302");
    const nikAnak = generateNik("320303");

    // File Excel: Nama Ayah sengaja diisi manual "Ayah Angkat Hendra", Nama Ibu dikosongkan
    const excelRows = [
      {
        nama: "Bambang Sugeng",
        nik: nikAyah,
        jenis_kelamin: "Laki-Laki",
        rt_rw: "03/02",
        no_kk: testKk,
        tanggal_lahir: "1975-01-01",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
        nama_ayah: "",
        nama_ibu: "",
        nama_pasangan: "",
      },
      {
        nama: "Sri Wahyuni",
        nik: nikIbu,
        jenis_kelamin: "Perempuan",
        rt_rw: "03/02",
        no_kk: testKk,
        tanggal_lahir: "1979-04-10",
        status_keluarga: "Istri",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
        nama_ayah: "",
        nama_ibu: "",
        nama_pasangan: "",
      },
      {
        nama: "Rizky Sugeng",
        nik: nikAnak,
        jenis_kelamin: "Laki-Laki",
        rt_rw: "03/02",
        no_kk: testKk,
        tanggal_lahir: "2012-11-20",
        status_keluarga: "Anak",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
        nama_ayah: "Ayah Angkat Hendra", // Manual input
        nama_ibu: "", // Kosong, harus di-autofill
        nama_pasangan: "",
      },
    ];

    const buffer = await createTestExcelBuffer(excelRows);
    const preview = await parseAndValidateImportExcel(buffer);

    const rowAnak = preview.rows.find((r) => r.nik === nikAnak)!;
    assert.equal(
      rowAnak.nama_ayah,
      "Ayah Angkat Hendra",
      "Nilai manual 'Ayah Angkat Hendra' tidak boleh ditimpa",
    );
    assert.equal(
      rowAnak.nama_ibu,
      "Sri Wahyuni",
      "Nama Ibu yang kosong harus terisi otomatis nama Istri",
    );

    await executeImportWarga(preview.rows as any);
    await trackCreatedWarga([nikAyah, nikIbu, nikAnak]);

    const dbAnak = await prisma.master_warga.findUnique({ where: { nik: nikAnak } });
    assert.ok(dbAnak);
    assert.equal(dbAnak.nama_ayah, "Ayah Angkat Hendra");
    assert.equal(dbAnak.nama_ibu, "Sri Wahyuni");
  });

  // ─── 4. Skenario Edge Case: Kasus Poligami (> 1 Istri dalam 1 No KK) ────────
  await t.test("4. Edge Case: Poligami (> 1 Istri dalam 1 No KK)", async () => {
    // 4.A Poligami dalam file Excel yang sama
    const testKk = generateKk("3204");
    const nikSuami = generateNik("320401");
    const nikIstri1 = generateNik("320402");
    const nikIstri2 = generateNik("320403");
    const nikAnak = generateNik("320404");

    const excelRows = [
      {
        nama: "Herman Kartono",
        nik: nikSuami,
        jenis_kelamin: "Laki-Laki",
        rt_rw: "04/01",
        no_kk: testKk,
        tanggal_lahir: "1970-01-01",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      },
      {
        nama: "Dewi Lestari",
        nik: nikIstri1,
        jenis_kelamin: "Perempuan",
        rt_rw: "04/01",
        no_kk: testKk,
        tanggal_lahir: "1975-02-02",
        status_keluarga: "Istri",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      },
      {
        nama: "Ratna Sari",
        nik: nikIstri2,
        jenis_kelamin: "Perempuan",
        rt_rw: "04/01",
        no_kk: testKk,
        tanggal_lahir: "1980-03-03",
        status_keluarga: "Istri",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      },
      {
        nama: "Gita Kartono",
        nik: nikAnak,
        jenis_kelamin: "Perempuan",
        rt_rw: "04/01",
        no_kk: testKk,
        tanggal_lahir: "2010-04-04",
        status_keluarga: "Anak",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
      },
    ];

    const buffer = await createTestExcelBuffer(excelRows);
    const preview = await parseAndValidateImportExcel(buffer);

    const rSuami = preview.rows.find((r) => r.nik === nikSuami)!;
    const rIstri1 = preview.rows.find((r) => r.nik === nikIstri1)!;
    const rIstri2 = preview.rows.find((r) => r.nik === nikIstri2)!;
    const rAnak = preview.rows.find((r) => r.nik === nikAnak)!;

    // Poligami: Kepala Keluarga pasangan harus kosong
    assert.equal(rSuami.nama_pasangan, null, "Poligami: Pasangan Kepala Keluarga harus null/kosong");

    // Poligami: Masing-masing Istri tetap terisi nama Kepala Keluarga
    assert.equal(rIstri1.nama_pasangan, "Herman Kartono", "Istri 1 pasangan Kepala Keluarga");
    assert.equal(rIstri2.nama_pasangan, "Herman Kartono", "Istri 2 pasangan Kepala Keluarga");

    // Poligami: Nama Ayah terisi, Nama Ibu harus kosong demi ketepatan biologis
    assert.equal(rAnak.nama_ayah, "Herman Kartono", "Nama Ayah terisi Kepala Keluarga");
    assert.equal(rAnak.nama_ibu, null, "Poligami: Nama Ibu pada Anak harus null/kosong");

    await executeImportWarga(preview.rows as any);
    await trackCreatedWarga([nikSuami, nikIstri1, nikIstri2, nikAnak]);

    // 4.B Poligami gabungan Database + Excel (1 Istri di DB, 1 Istri di Excel)
    const testKkDb = generateKk("3205");
    const nikSuamiDb = generateNik("320501");
    const nikIstriDb = generateNik("320502");
    const nikIstriExcel = generateNik("320503");
    const nikAnakPoligamiDb = generateNik("320504");

    const sDb = await prisma.master_warga.create({
      data: {
        nama: "Raden Mas Suryo",
        nik: nikSuamiDb,
        jenis_kelamin: "LAKI_LAKI",
        rt_rw: "05/01",
        no_kk: testKkDb,
        tanggal_lahir: new Date("1972-01-01"),
        status_keluarga: "KEPALA_KELUARGA",
        status_keaktifan_warga: "AKTIF",
        status_pernikahan: "KAWIN",
      },
    });
    createdWargaIds.push(sDb.id);

    const iDb = await prisma.master_warga.create({
      data: {
        nama: "Raden Ajeng Kartini",
        nik: nikIstriDb,
        jenis_kelamin: "PEREMPUAN",
        rt_rw: "05/01",
        no_kk: testKkDb,
        tanggal_lahir: new Date("1976-02-02"),
        status_keluarga: "ISTRI",
        status_keaktifan_warga: "AKTIF",
        status_pernikahan: "KAWIN",
      },
    });
    createdWargaIds.push(iDb.id);

    // Di file Excel ada Istri ke-2 dan Anak
    const excelPoligamiDb = [
      {
        nama: "Nimas Ayu",
        nik: nikIstriExcel,
        jenis_kelamin: "Perempuan",
        rt_rw: "05/01",
        no_kk: testKkDb,
        tanggal_lahir: "1982-03-03",
        status_keluarga: "Istri",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      },
      {
        nama: "Bagus Suryo",
        nik: nikAnakPoligamiDb,
        jenis_kelamin: "Laki-Laki",
        rt_rw: "05/01",
        no_kk: testKkDb,
        tanggal_lahir: "2016-06-06",
        status_keluarga: "Anak",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
      },
    ];

    const bufPoligamiDb = await createTestExcelBuffer(excelPoligamiDb);
    const prevPoligamiDb = await parseAndValidateImportExcel(bufPoligamiDb);

    const rIstriBaru = prevPoligamiDb.rows.find((r) => r.nik === nikIstriExcel)!;
    const rAnakBaru = prevPoligamiDb.rows.find((r) => r.nik === nikAnakPoligamiDb)!;

    assert.equal(rIstriBaru.nama_pasangan, "Raden Mas Suryo", "Istri kedua tetap terpasang dengan Kepala Keluarga");
    assert.equal(rAnakBaru.nama_ayah, "Raden Mas Suryo", "Nama Ayah terisi Kepala Keluarga");
    assert.equal(rAnakBaru.nama_ibu, null, "Gabungan DB+Excel Poligami: Nama Ibu harus null/kosong");

    await executeImportWarga(prevPoligamiDb.rows as any);
    await trackCreatedWarga([nikIstriExcel, nikAnakPoligamiDb]);
  });

  // ─── 5. Skenario Edge Case: Single Parent (Duda & Janda) ─────────────────────
  await t.test("5. Edge Case: Single Parent (Duda & Janda)", async () => {
    // 5.A Duda (Kepala Keluarga Laki-laki tanpa Istri)
    const testKkDuda = generateKk("3206");
    const nikDuda = generateNik("320601");
    const nikAnakDuda = generateNik("320602");

    const excelDuda = [
      {
        nama: "Gunawan Duda",
        nik: nikDuda,
        jenis_kelamin: "Laki-Laki",
        rt_rw: "06/01",
        no_kk: testKkDuda,
        tanggal_lahir: "1977-01-01",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Cerai Mati",
      },
      {
        nama: "Fikri Gunawan",
        nik: nikAnakDuda,
        jenis_kelamin: "Laki-Laki",
        rt_rw: "06/01",
        no_kk: testKkDuda,
        tanggal_lahir: "2013-05-05",
        status_keluarga: "Anak",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
      },
    ];

    const bufDuda = await createTestExcelBuffer(excelDuda);
    const prevDuda = await parseAndValidateImportExcel(bufDuda);

    const rDuda = prevDuda.rows.find((r) => r.nik === nikDuda)!;
    const rAnakDuda = prevDuda.rows.find((r) => r.nik === nikAnakDuda)!;

    assert.equal(rDuda.nama_pasangan, null, "Duda: Nama Pasangan kosong");
    assert.equal(rAnakDuda.nama_ayah, "Gunawan Duda", "Duda: Nama Ayah terisi");
    assert.equal(rAnakDuda.nama_ibu, null, "Duda: Nama Ibu harus null/kosong");

    await executeImportWarga(prevDuda.rows as any);
    await trackCreatedWarga([nikDuda, nikAnakDuda]);

    // 5.B Janda (Kepala Keluarga Perempuan tanpa Suami)
    const testKkJanda = generateKk("3207");
    const nikJanda = generateNik("320701");
    const nikAnakJanda = generateNik("320702");

    const excelJanda = [
      {
        nama: "Maryam Janda",
        nik: nikJanda,
        jenis_kelamin: "Perempuan",
        rt_rw: "07/01",
        no_kk: testKkJanda,
        tanggal_lahir: "1980-01-01",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Cerai Mati",
      },
      {
        nama: "Alya Maryam",
        nik: nikAnakJanda,
        jenis_kelamin: "Perempuan",
        rt_rw: "07/01",
        no_kk: testKkJanda,
        tanggal_lahir: "2017-07-07",
        status_keluarga: "Anak",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
      },
    ];

    const bufJanda = await createTestExcelBuffer(excelJanda);
    const prevJanda = await parseAndValidateImportExcel(bufJanda);

    const rJanda = prevJanda.rows.find((r) => r.nik === nikJanda)!;
    const rAnakJanda = prevJanda.rows.find((r) => r.nik === nikAnakJanda)!;

    assert.equal(rJanda.nama_pasangan, null, "Janda: Nama Pasangan kosong");
    assert.equal(rAnakJanda.nama_ayah, null, "Janda: Nama Ayah harus null/kosong");
    assert.equal(
      rAnakJanda.nama_ibu,
      "Maryam Janda",
      "Janda: Nama Ibu terisi dari Kepala Keluarga Perempuan",
    );

    await executeImportWarga(prevJanda.rows as any);
    await trackCreatedWarga([nikJanda, nikAnakJanda]);
  });

  // ─── 6. Skenario Urutan Baris Acak di dalam Berkas Excel ─────────────────────
  await t.test("6. Urutan Baris Acak di File Excel (Anak sebelum Kepala Keluarga)", async () => {
    const testKk = generateKk("3208");
    const nikAnak = generateNik("320801");
    const nikIstri = generateNik("320802");
    const nikAyah = generateNik("320803");

    // Urutan acak: Baris 1 Anak, Baris 2 Istri, Baris 3 Kepala Keluarga
    const excelAcak = [
      {
        nama: "Kenzo Maulana",
        nik: nikAnak,
        jenis_kelamin: "Laki-Laki",
        rt_rw: "08/01",
        no_kk: testKk,
        tanggal_lahir: "2019-01-01",
        status_keluarga: "Anak",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
      },
      {
        nama: "Nadia Safitri",
        nik: nikIstri,
        jenis_kelamin: "Perempuan",
        rt_rw: "08/01",
        no_kk: testKk,
        tanggal_lahir: "1992-02-02",
        status_keluarga: "Istri",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      },
      {
        nama: "Maulana Malik",
        nik: nikAyah,
        jenis_kelamin: "Laki-Laki",
        rt_rw: "08/01",
        no_kk: testKk,
        tanggal_lahir: "1988-03-03",
        status_keluarga: "Kepala Keluarga",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Kawin",
      },
    ];

    const bufAcak = await createTestExcelBuffer(excelAcak);
    const prevAcak = await parseAndValidateImportExcel(bufAcak);

    const rAnak = prevAcak.rows.find((r) => r.nik === nikAnak)!;
    const rIstri = prevAcak.rows.find((r) => r.nik === nikIstri)!;
    const rAyah = prevAcak.rows.find((r) => r.nik === nikAyah)!;

    assert.equal(rAnak.nama_ayah, "Maulana Malik", "Urutan acak: Nama Ayah tetap terisi akurat");
    assert.equal(rAnak.nama_ibu, "Nadia Safitri", "Urutan acak: Nama Ibu tetap terisi akurat");
    assert.equal(rIstri.nama_pasangan, "Maulana Malik");
    assert.equal(rAyah.nama_pasangan, "Nadia Safitri");

    await executeImportWarga(prevAcak.rows as any);
    await trackCreatedWarga([nikAnak, nikIstri, nikAyah]);
  });

  // ─── 7. Skenario Status 'Lainnya' & Sanitasi Strip '-' ───────────────────────
  await t.test("7. Status 'Lainnya' dan Sanitasi Format (Dilarang tanda strip '-')", async () => {
    const testKk = generateKk("3209");
    const nikLainnya = generateNik("320901");
    const nikStrip = generateNik("320902");

    const excelRows = [
      {
        nama: "Mbah Somad",
        nik: nikLainnya,
        jenis_kelamin: "Laki-Laki",
        rt_rw: "09/01",
        no_kk: testKk,
        tanggal_lahir: "1945-08-17",
        status_keluarga: "Lainnya",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Cerai Mati",
        nama_ayah: "",
        nama_ibu: "",
        nama_pasangan: "",
      },
      {
        nama: "Warga Strip",
        nik: nikStrip,
        jenis_kelamin: "Laki-Laki",
        rt_rw: "09/01",
        no_kk: testKk,
        tanggal_lahir: "1995-10-10",
        status_keluarga: "Lainnya",
        status_keaktifan_warga: "Aktif",
        status_pernikahan: "Belum Kawin",
        nama_ayah: "-", // Pengguna mengetik tanda strip
        nama_ibu: " - ", // Pengguna mengetik strip dengan spasi
        nama_pasangan: "-",
      },
    ];

    const buf = await createTestExcelBuffer(excelRows);
    const prev = await parseAndValidateImportExcel(buf);

    const rLainnya = prev.rows.find((r) => r.nik === nikLainnya)!;
    const rStrip = prev.rows.find((r) => r.nik === nikStrip)!;

    // Status Lainnya: semua null
    assert.equal(rLainnya.nama_ayah, null);
    assert.equal(rLainnya.nama_ibu, null);
    assert.equal(rLainnya.nama_pasangan, null);

    // Sanitasi tanda strip: harus dikonversi menjadi null
    assert.equal(rStrip.nama_ayah, null, "Tanda strip '-' harus disanitasi menjadi null");
    assert.equal(rStrip.nama_ibu, null, "Tanda strip ' - ' harus disanitasi menjadi null");
    assert.equal(rStrip.nama_pasangan, null, "Tanda strip '-' harus disanitasi menjadi null");

    await executeImportWarga(prev.rows as any);
    await trackCreatedWarga([nikLainnya, nikStrip]);

    const dbStrip = await prisma.master_warga.findUnique({ where: { nik: nikStrip } });
    assert.ok(dbStrip);
    assert.equal(dbStrip.nama_ayah, null);
    assert.equal(dbStrip.nama_ibu, null);
    assert.equal(dbStrip.nama_pasangan, null);
  });

  // ─── 8. Cleanup Seluruh Data Dummy Pengujian ─────────────────────────────────
  await t.test("8. Pembersihan (Cleanup) data dummy pengujian dari laboratorium database", async () => {
    if (createdWargaIds.length > 0) {
      // 1. Hapus snapshot sasaran bulanan terkait
      await prisma.snapshot_sasaran_bulanan.deleteMany({
        where: { warga_id: { in: createdWargaIds } },
      });

      // 2. Hapus data master_warga
      const deleteResult = await prisma.master_warga.deleteMany({
        where: { id: { in: createdWargaIds } },
      });

      assert.equal(
        deleteResult.count,
        createdWargaIds.length,
        "Seluruh data dummy pengujian harus berhasil dihapus tanpa sisa",
      );
    }
  });
});
