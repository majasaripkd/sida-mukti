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

test("Download Sasaran Excel — Visual Styling Parity dengan Template Master Warga", async (t) => {
  const { GET: getDownloadSasaran } = await import(
    "../src/app/api/bidan/master-warga/download-sasaran/route"
  );
  const { GET: getTemplate } = await import(
    "../src/app/api/bidan/master-warga/template/route"
  );
  await t.test("1. Verifikasi Response dan Pembentukan Excel Download Sasaran", async () => {
    const req = new NextRequest("http://localhost:3000/api/bidan/master-warga/download-sasaran?sasaran=SEMUA&rw=SEMUA&status=Semua&domisili=SEMUA&format=xlsx");
    const response = await getDownloadSasaran(req);

    assert.strictEqual(response.status, 200);
    assert.strictEqual(
      response.headers.get("Content-Type"),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    assert.ok(buffer.length > 0);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const ws = wb.getWorksheet("Data Sasaran Warga");
    assert.ok(ws, "Worksheet 'Data Sasaran Warga' harus ada");

    // Baris 1: Judul Dokumen
    const r1 = ws.getCell(1, 1);
    assert.strictEqual(r1.value, "Data Sasaran Warga Posyandu Sida Mukti");
    assert.strictEqual(r1.alignment?.horizontal, "center");
    assert.strictEqual(r1.alignment?.vertical, "middle");
    assert.strictEqual((r1.fill as any)?.fgColor?.argb, "FFFFFFFF");
    assert.strictEqual(r1.border?.top?.color?.argb, "FFD1D5DB");

    // Baris 2: Subheading
    const r2 = ws.getCell(2, 1);
    assert.ok(String(r2.value).includes("Wilayah: Semua RW"));
    assert.strictEqual(r2.alignment?.horizontal, "center");
    assert.strictEqual(r2.alignment?.vertical, "middle");
    assert.strictEqual((r2.fill as any)?.fgColor?.argb, "FFFFFFFF");
    assert.strictEqual(r2.border?.top?.color?.argb, "FFD1D5DB");

    // Baris 3: Header Kolom
    const EXPECTED_SASARAN_HEADERS = [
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

    const headerRow = ws.getRow(3);
    const actualHeaders: string[] = [];
    headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      actualHeaders.push(String(cell.value).trim());

      // Verifikasi Fill Color:
      // - Sasaran Individu: Kuning (FFFFFF00)
      // - No HP, Nama Ayah, Nama Ibu, Nama Pasangan, Alamat: Oranye (FFFFC000)
      // - Kolom lainnya: Putih (FFFFFFFF)
      const fill = cell.fill as { fgColor?: { argb?: string } } | undefined;
      const headerVal = String(cell.value).trim();
      let expectedFill = "FFFFFFFF";
      if (headerVal === "Sasaran Individu") {
        expectedFill = "FFFFFF00";
      } else if (["No HP", "Nama Ayah", "Nama Ibu", "Nama Pasangan", "Alamat"].includes(headerVal)) {
        expectedFill = "FFFFC000";
      }
      assert.strictEqual(
        fill?.fgColor?.argb,
        expectedFill,
        `Header kolom ${colNumber} (${cell.value}) harus memiliki fill color ${expectedFill}`
      );

      // Verifikasi Font Calibri Bold Hitam (FF000000)
      assert.strictEqual(
        cell.font?.color?.argb,
        "FF000000",
        `Header kolom ${colNumber} (${cell.value}) harus memiliki font color hitam FF000000`
      );
      assert.strictEqual(cell.font?.bold, true);
      assert.strictEqual(cell.font?.name, "Calibri");

      // Verifikasi Alignment Center & Middle
      assert.strictEqual(cell.alignment?.horizontal, "center");
      assert.strictEqual(cell.alignment?.vertical, "middle");

      // Verifikasi Border abu-abu FFD1D5DB (top, left, right)
      assert.strictEqual(
        cell.border?.top?.color?.argb,
        "FFD1D5DB",
        `Header kolom ${colNumber} border top harus abu-abu FFD1D5DB`
      );

      // Verifikasi Garis Horizontal Hitam di Bawah Judul Kolom (FF000000)
      assert.strictEqual(
        cell.border?.bottom?.color?.argb,
        "FF000000",
        `Header kolom ${colNumber} border bottom harus bergaris hitam FF000000`
      );
    });

    // Label judul kolom sesuai format Title Case ramah pengguna
    assert.deepStrictEqual(actualHeaders, EXPECTED_SASARAN_HEADERS);

    // Verifikasi Baris Data (Row 4+) jika ada data
    const rowCount = ws.rowCount;
    if (rowCount >= 4) {
      for (let r = 4; r <= rowCount; r++) {
        const dataRow = ws.getRow(r);
        dataRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          // Fill color harus putih FFFFFFFF (tidak ada warna hijau FFF1F8E9 pada sasaran_individu)
          const fill = cell.fill as { fgColor?: { argb?: string } } | undefined;
          assert.strictEqual(
            fill?.fgColor?.argb,
            "FFFFFFFF",
            `Baris data ${r} kolom ${colNumber} harus memiliki fill color putih FFFFFFFF`
          );

          // Font color harus hitam FF000000 (tidak ada warna hijau FF33691E pada sasaran_individu)
          assert.strictEqual(
            cell.font?.color?.argb,
            "FF000000",
            `Baris data ${r} kolom ${colNumber} harus memiliki font hitam FF000000`
          );

          // Alignment harus CENTER & MIDDLE untuk seluruh kolom
          assert.strictEqual(
            cell.alignment?.horizontal,
            "center",
            `Baris data ${r} kolom ${colNumber} harus horizontal center`
          );
          assert.strictEqual(
            cell.alignment?.vertical,
            "middle",
            `Baris data ${r} kolom ${colNumber} harus vertical middle`
          );

          // Border top: baris pertama tepat di bawah judul memiliki border top hitam (FF000000), baris berikutnya abu-abu (FFD1D5DB)
          const expectedTopBorderColor = r === 4 ? "FF000000" : "FFD1D5DB";
          assert.strictEqual(
            cell.border?.top?.color?.argb,
            expectedTopBorderColor,
            `Baris data ${r} kolom ${colNumber} border top harus ${expectedTopBorderColor}`
          );

          // Opsi dropdown (dataValidation) TIDAK boleh ada pada download sasaran
          assert.strictEqual(
            cell.dataValidation,
            undefined,
            `Baris data ${r} kolom ${colNumber} tidak boleh memiliki dropdown dataValidation`
          );
        });

        // Verifikasi number format
        // NIK (kolom 2), No KK (kolom 6), No HP (kolom 12), RT/RW (kolom 4), Domisili (kolom 5), Sasaran (kolom 9) -> @
        assert.strictEqual(ws.getCell(r, 2).numFmt, "@", `Sel (${r}, 2) NIK harus numFmt @`);
        assert.strictEqual(ws.getCell(r, 6).numFmt, "@", `Sel (${r}, 6) No KK harus numFmt @`);
        assert.strictEqual(ws.getCell(r, 7).numFmt, "yyyy-mm-dd", `Sel (${r}, 7) Tanggal Lahir harus numFmt yyyy-mm-dd`);
      }
    }
  });

  await t.test("2. Verifikasi Komparasi Langsung dengan Template Master Warga", async () => {
    const templateRes = await getTemplate();
    const templateBuffer = Buffer.from(await templateRes.arrayBuffer());
    const templateWb = new ExcelJS.Workbook();
    await templateWb.xlsx.load(templateBuffer as any);
    const templateWs = templateWb.getWorksheet("Template Import Warga");
    assert.ok(templateWs);

    // Bandingkan header template (row 1) dengan header download-sasaran (row 3)
    const tHeader = templateWs.getRow(1);
    const tCell = tHeader.getCell(1);

    const sasaranReq = new NextRequest("http://localhost:3000/api/bidan/master-warga/download-sasaran?format=xlsx");
    const sasaranRes = await getDownloadSasaran(sasaranReq);
    const sasaranBuffer = Buffer.from(await sasaranRes.arrayBuffer());
    const sasaranWb = new ExcelJS.Workbook();
    await sasaranWb.xlsx.load(sasaranBuffer as any);
    const sasaranWs = sasaranWb.getWorksheet("Data Sasaran Warga");
    assert.ok(sasaranWs);

    const sHeader = sasaranWs.getRow(3);
    const sCell = sHeader.getCell(1);

    // Fill color dan font color identik untuk seluruh 16 kolom
    for (let c = 1; c <= 16; c++) {
      const sC = sHeader.getCell(c);
      const tC = tHeader.getCell(c);
      assert.strictEqual(
        (sC.fill as any)?.fgColor?.argb,
        (tC.fill as any)?.fgColor?.argb,
        `Fill color header kolom ${c} harus persis sama dengan template`
      );
      assert.strictEqual(
        sC.font?.color?.argb,
        tC.font?.color?.argb,
        `Font color header kolom ${c} harus persis sama dengan template (FF000000)`
      );
    }

    // Border top color identik (FFD1D5DB)
    assert.strictEqual(
      sCell.border?.top?.color?.argb,
      tCell.border?.top?.color?.argb,
      "Border color header top harus persis sama dengan template (FFD1D5DB)"
    );

    // Border bottom color identik (Garis horizontal pemisah hitam FF000000)
    assert.strictEqual(
      sCell.border?.bottom?.color?.argb,
      "FF000000",
      "Garis horizontal bawah judul download-sasaran harus hitam FF000000"
    );
    assert.strictEqual(
      tCell.border?.bottom?.color?.argb,
      "FF000000",
      "Garis horizontal bawah judul template harus hitam FF000000"
    );

    // Row height header identik
    assert.strictEqual(sHeader.height, tHeader.height, "Height header harus persis sama (32)");

    // Label header kolom persis identik dengan template
    const tHeaderValues: string[] = [];
    tHeader.eachCell({ includeEmpty: false }, (cell) => {
      tHeaderValues.push(String(cell.value).trim());
    });
    const sHeaderValues: string[] = [];
    sHeader.eachCell({ includeEmpty: false }, (cell) => {
      sHeaderValues.push(String(cell.value).trim());
    });
    assert.deepStrictEqual(sHeaderValues, tHeaderValues, "Label header kolom harus persis sama dengan template");
  });
});
