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
import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { NextRequest } from "next/server";
import { importWargaRowSchema } from "../src/lib/validations/schema";

test("Standarisasi Penulisan Jenis Kelamin: Laki-Laki Suite", async (t) => {
  // ─── 1. BUKU PANDUAN IMPORT WARGA ──────────────────────────────────────────
  await t.test("1. Verifikasi Teks Buku Panduan Format Excel", () => {
    const filePath = path.resolve(
      process.cwd(),
      "src/components/bidan/master-warga/panduan-import-warga.tsx"
    );
    const content = fs.readFileSync(filePath, "utf-8");

    // Pastikan Contoh SALAH memuat "Laki-laki (l kedua kecil)" dan bukan "Laki-Laki (L kapital)"
    assert.ok(
      content.includes("Laki-laki (l kedua kecil)"),
      "Contoh SALAH harus memuat keterangan Laki-laki (l kedua kecil)"
    );
    assert.ok(
      !content.includes("Laki-Laki (L kapital)"),
      "Contoh SALAH tidak boleh lagi memuat Laki-Laki (L kapital)"
    );

    // Pastikan Contoh BENAR memuat "Laki-Laki, Perempuan"
    assert.ok(
      content.includes("Laki-Laki, Perempuan"),
      "Contoh BENAR harus memuat 'Laki-Laki, Perempuan'"
    );

    // Pastikan aturan kolom 3 menggunakan 'Laki-Laki'
    assert.ok(
      content.includes("Pilihan hanya <strong>&apos;Laki-Laki&apos;</strong> atau <strong>&apos;Perempuan&apos;</strong>"),
      "Aturan nomor 3 harus menyatakan pilihan hanya 'Laki-Laki' atau 'Perempuan'"
    );
    assert.ok(
      content.includes("✅ Contoh: Laki-Laki | Perempuan"),
      "Contoh nomor 3 harus menampilkan 'Laki-Laki | Perempuan'"
    );
  });

  // ─── 2. BERKAS TEMPLATE EXCEL (DATA VALIDATION DROPDOWN) ───────────────────
  await t.test("2. Verifikasi Data Validation Dropdown Template Excel", async () => {
    const { GET: getTemplate } = await import(
      "../src/app/api/bidan/master-warga/template/route"
    );
    const response = await getTemplate();
    assert.strictEqual(response.status, 200);

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);

    const ws = wb.getWorksheet("Template Import Warga");
    assert.ok(ws, "Worksheet Template Import Warga harus ada");

    // Kolom C adalah jenis_kelamin (kolom ke-3)
    const colC = ws.getColumn(3);
    const cellC2 = ws.getCell("C2");
    assert.ok(cellC2.dataValidation, "Cell C2 harus memiliki data validation");
    assert.strictEqual(cellC2.dataValidation?.type, "list");

    const formula = cellC2.dataValidation?.formulae?.[0];
    assert.strictEqual(
      formula,
      '"Laki-Laki,Perempuan"',
      "Dropdown data validation kolom jenis kelamin harus 'Laki-Laki,Perempuan'"
    );
  });

  // ─── 3. LOGIKA VALIDASI IMPORT ─────────────────────────────────────────────
  await t.test("3. Verifikasi Logika Validasi Import (Tolak Laki-laki, Terima Laki-Laki)", () => {
    // Penolakan format lama Laki-laki
    const invalidResult = importWargaRowSchema.safeParse({
      nama: "Warga Uji Format Lama",
      nik: "3303010101010001",
      jenis_kelamin: "Laki-laki",
      rt_rw: "01/01",
      no_kk: "3303010101000001",
      tanggal_lahir: "1990-01-01",
      status_keluarga: "Kepala Keluarga",
      status_keaktifan_warga: "Aktif",
      status_pernikahan: "Belum Kawin",
    });
    assert.strictEqual(invalidResult.success, false);
    assert.ok(
      invalidResult.error?.errors.some((e) =>
        e.message.includes("Jenis kelamin harus 'Laki-Laki' atau 'Perempuan'.")
      ),
      "Validasi harus menghasilkan pesan 'Jenis kelamin harus 'Laki-Laki' atau 'Perempuan'.'"
    );

    // Penerimaan format baru Laki-Laki
    const validResult = importWargaRowSchema.safeParse({
      nama: "Warga Uji Format Baru",
      nik: "3303010101010001",
      jenis_kelamin: "Laki-Laki",
      rt_rw: "01/01",
      no_kk: "3303010101000001",
      tanggal_lahir: "1990-01-01",
      status_keluarga: "Kepala Keluarga",
      status_keaktifan_warga: "Aktif",
      status_pernikahan: "Belum Kawin",
    });
    assert.strictEqual(validResult.success, true);
    if (validResult.success) {
      assert.strictEqual(validResult.data.jenis_kelamin, "Laki-Laki");
    }
  });

  // ─── 4. EKSPOR SASARAN (EXCEL & JSON/PDF) ──────────────────────────────────
  await t.test("4. Verifikasi Output Ekspor Sasaran Menggunakan 'Laki-Laki' pada sida_mukti_test", async () => {
    const prisma = (await import("../src/lib/prisma")).default;
    const testNik = "9903010101999991";
    // Bersihkan dulu jika ada sisa uji sebelumnya
    await prisma.master_warga.deleteMany({ where: { nik: testNik } });

    // Tambah 1 data warga uji pria ke database testing
    await prisma.master_warga.create({
      data: {
        nik: testNik,
        nama: "Warga Uji Standarisasi JK",
        jenis_kelamin: "LAKI_LAKI",
        tanggal_lahir: new Date("1988-08-08"),
        no_kk: "3303010101000001",
        status_keluarga: "KEPALA_KELUARGA",
        status_pernikahan: "KAWIN",
        rt_rw: "05/05",
        domisili: "WARGA_ASLI",
        status_keaktifan_warga: "AKTIF",
      },
    });

    try {
      const { GET: getDownloadSasaran } = await import(
        "../src/app/api/bidan/master-warga/download-sasaran/route"
      );

      // 4.1 Format JSON (yang dipakai klien untuk merender PDF)
      const jsonReq = new NextRequest(
        "http://localhost:3000/api/bidan/master-warga/download-sasaran?rw=05&format=json"
      );
      const jsonRes = await getDownloadSasaran(jsonReq);
      assert.strictEqual(jsonRes.status, 200);
      const jsonBody = await jsonRes.json();
      assert.strictEqual(jsonBody.success, true);

      const targetWargaJson = jsonBody.data.find((w: any) => w.nik === testNik);
      assert.ok(targetWargaJson, "Warga uji harus ditemukan di hasil json");
      assert.strictEqual(
        targetWargaJson.jenis_kelamin,
        "Laki-Laki",
        "Field jenis_kelamin pada json download-sasaran harus 'Laki-Laki'"
      );

      // 4.2 Format XLSX (berkas unduhan Excel langsung)
      const xlsxReq = new NextRequest(
        "http://localhost:3000/api/bidan/master-warga/download-sasaran?rw=05&format=xlsx"
      );
      const xlsxRes = await getDownloadSasaran(xlsxReq);
      assert.strictEqual(xlsxRes.status, 200);

      const arrayBuffer = await xlsxRes.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer as any);

      const ws = wb.getWorksheet("Data Sasaran Warga");
      assert.ok(ws, "Worksheet Data Sasaran Warga harus ada");

      // Cari baris dengan testNik
      let foundJk: string | null = null;
      ws.eachRow((row, rowNumber) => {
        if (rowNumber > 3) {
          const nikCell = row.getCell(2).value;
          if (String(nikCell).trim() === testNik) {
            foundJk = String(row.getCell(3).value).trim();
          }
        }
      });

      assert.strictEqual(
        foundJk,
        "Laki-Laki",
        "Nilai sel kolom jenis kelamin pada file Excel download-sasaran harus 'Laki-Laki'"
      );
    } finally {
      // Pembersihan data uji secara mutlak
      await prisma.master_warga.deleteMany({ where: { nik: testNik } });
      const verifyClean = await prisma.master_warga.findUnique({
        where: { nik: testNik },
      });
      assert.strictEqual(
        verifyClean,
        null,
        "Data uji harus dipastikan terhapus bersih dari sida_mukti_test"
      );
    }
  });
});
