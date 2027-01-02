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
import { NextRequest } from "next/server";

test("Alamat Warga Flow — Master Warga, Pendaftaran, Template, Download Sasaran & Clean DB", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { createWarga, updateWarga, getWargaById } = await import("../src/server/warga");
  const { GET: getDownloadSasaran } = await import(
    "../src/app/api/bidan/master-warga/download-sasaran/route"
  );

  const timestamp = Date.now();
  const testNik1 = `3303${String(timestamp).slice(-12)}`;
  const testNik2 = `3303${String(timestamp + 1).slice(-12)}`;
  const testNoKk = `3303010101${String(timestamp).slice(-6)}`;
  const namaWarga1 = `Warga Alamat Test 1 ${timestamp}`;
  const namaWarga2 = `Warga Alamat Test 2 ${timestamp}`;
  const alamatTest1 = "Jl. Melati No. 12, RT 01 / RW 05";
  const alamatUpdated1 = "Jl. Anggrek No. 88, RT 01 / RW 05";

  const createdWargaIds: number[] = [];

  // 1. Tambah Warga Baru DENGAN Alamat (Validasi Field Tersimpan)
  await t.test("1. createWarga berhasil menyimpan data dengan kolom 'alamat'", async () => {
    const created = await createWarga({
      nik: testNik1,
      nama: namaWarga1,
      jenis_kelamin: "Laki-laki",
      tanggal_lahir: "1992-03-15",
      no_kk: testNoKk,
      status_keluarga: "Kepala Keluarga",
      status_pernikahan: "Kawin",
      rt_rw: "01/05",
      domisili: "Warga Asli",
      alamat: alamatTest1,
      no_hp: "081234567891",
      status_keaktifan_warga: "Aktif",
      sumber: "BIDAN",
    });

    assert.ok(created.id, "ID warga terbuat");
    createdWargaIds.push(created.id);
    assert.strictEqual(created.alamat, alamatTest1, "Alamat tersimpan sesuai input");

    // Verifikasi langsung ke database
    const dbRecord = await prisma.master_warga.findUnique({
      where: { id: created.id },
    });
    assert.ok(dbRecord, "Record warga ditemukan di database sida_mukti_test");
    assert.strictEqual(dbRecord.alamat, alamatTest1, "Kolom alamat di tabel master_warga cocok");
  });

  // 2. Tambah Warga Baru TANPA Alamat (Opsionalitas Terpenuhi)
  await t.test("2. createWarga berhasil tanpa alamat (opsional / null)", async () => {
    const created = await createWarga({
      nik: testNik2,
      nama: namaWarga2,
      jenis_kelamin: "Perempuan",
      tanggal_lahir: "1994-07-20",
      no_kk: testNoKk,
      status_keluarga: "Istri",
      status_pernikahan: "Kawin",
      rt_rw: "01/05",
      domisili: "Warga Asli",
      alamat: null, // Kosong / opsional
      no_hp: null,
      status_keaktifan_warga: "Aktif",
      sumber: "BIDAN",
    });

    assert.ok(created.id, "ID warga ke-2 terbuat");
    createdWargaIds.push(created.id);
    assert.strictEqual(created.alamat, null, "Alamat bernilai null saat dikosongkan");

    const dbRecord = await prisma.master_warga.findUnique({
      where: { id: created.id },
    });
    assert.strictEqual(dbRecord?.alamat, null, "Kolom alamat di database null");
  });

  // 3. Edit Data Warga (Update Alamat)
  await t.test("3. updateWarga berhasil memperbarui alamat", async () => {
    const wargaId = createdWargaIds[0];
    if (!wargaId) throw new Error("wargaId missing");
    const updated = await updateWarga(wargaId, {
      alamat: alamatUpdated1,
    });

    assert.strictEqual(updated.alamat, alamatUpdated1, "Alamat berhasil diperbarui di memori/return");

    const fetched = await getWargaById(wargaId);
    assert.strictEqual(fetched?.alamat, alamatUpdated1, "getWargaById mengembalikan alamat yang diperbarui");

    const dbRecord = await prisma.master_warga.findUnique({
      where: { id: wargaId },
    });
    assert.strictEqual(dbRecord?.alamat, alamatUpdated1, "Alamat di tabel master_warga ter-update");
  });

  // 4. Download Sasaran Excel Memuat Kolom Alamat
  await t.test("4. Download sasaran Excel memuat header dan data kolom 'Alamat'", async () => {
    const req = new NextRequest("http://localhost:3000/api/bidan/master-warga/download-sasaran?rw=05&format=xlsx");
    const res = await getDownloadSasaran(req);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(
      res.headers.get("Content-Type"),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

    const worksheet = workbook.getWorksheet("Data Sasaran Warga");
    assert.ok(worksheet, "Worksheet 'Data Sasaran Warga' ada");

    // Header berada di Baris ke-3
    const headerRow = worksheet.getRow(3);
    const headers: string[] = [];
    headerRow.eachCell({ includeEmpty: false }, (cell) => {
      headers.push(String(cell.value).trim());
    });

    assert.strictEqual(headers.length, 16, "Harus ada tepat 16 kolom pada baris header");
    assert.strictEqual(headers[15], "Alamat", "Kolom ke-16 adalah 'Alamat'");

    // Cek warna header Alamat (Oranye FFFFC000)
    const alamatHeaderCell = headerRow.getCell(16);
    const fill = alamatHeaderCell.fill as { fgColor?: { argb?: string } } | undefined;
    assert.strictEqual(
      fill?.fgColor?.argb,
      "FFFFC000",
      "Warna header kolom Alamat harus oranye (FFFFC000)"
    );

    // Cari baris warga dummy yang dibuat
    let foundRow = false;
    for (let r = 4; r <= worksheet.rowCount; r++) {
      const row = worksheet.getRow(r);
      const nikCell = String(row.getCell(2).value || "").trim();
      if (nikCell === testNik1) {
        foundRow = true;
        const alamatCell = String(row.getCell(16).value || "").trim();
        assert.strictEqual(alamatCell, alamatUpdated1, "Data alamat pada file excel sesuai yang tersimpan");
      }
    }
    assert.ok(foundRow, "Baris data warga dummy ditemukan di dalam berkas Excel");
  });

  // 5. Cleanup Data Dummy Pengujian (Jaminan Database Bersih)
  await t.test("5. Pembersihan data testing dummy dari sida_mukti_test", async () => {
    if (createdWargaIds.length > 0) {
      await prisma.siklus_reproduksi.deleteMany({
        where: { warga_id: { in: createdWargaIds } },
      });
      await prisma.snapshot_sasaran_bulanan.deleteMany({
        where: { warga_id: { in: createdWargaIds } },
      });
      await prisma.master_warga.deleteMany({
        where: { id: { in: createdWargaIds } },
      });
    }

    // Verifikasi bahwa seluruh data dummy terhapus sempurna
    const remaining = await prisma.master_warga.count({
      where: { id: { in: createdWargaIds } },
    });
    assert.strictEqual(remaining, 0, "Semua data dummy berhasil dibersihkan dari database");
  });
});
