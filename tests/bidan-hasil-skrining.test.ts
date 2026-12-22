/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, ...args: any[]) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, ...args);
};

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { verifyDatabaseSafety } from "./safety-sensor";
import {
  ANNUAL_SCREENING_FORMS,
  HASIL_SKRINING_FORMS,
  MONTHLY_SCREENING_FORMS,
  extractScreeningFieldValue,
  getScreeningFormColumns,
} from "@/lib/screening-form-definitions";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
}

test("Submenu Hasil Skrining: metadata, keamanan, query 1 baris = 1 kunjungan, dan Excel Multi-Sheet (Opsi B)", async (t) => {
  verifyDatabaseSafety();
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    buildHasilSkriningExcelWorkbook,
    generateHasilSkriningFilename,
    listHasilSkrining,
  } = await import("../src/server/hasil-skrining");

  await t.test("1. Verifikasi metadata murni 8 form skrining & guard dependsOn", () => {
    assert.equal(HASIL_SKRINING_FORMS.length, 8);
    assert.equal(MONTHLY_SCREENING_FORMS.length, 5);
    assert.deepEqual([...ANNUAL_SCREENING_FORMS], [
      "Form AKS",
      "Form SKILAS",
      "Form Kesehatan Jiwa",
    ]);

    const kjCols = getScreeningFormColumns("Form Kesehatan Jiwa");
    const q1 = kjCols.find((c) => c.key === "q1");
    const q15 = kjCols.find((c) => c.key === "q15");
    assert.ok(q1 && q1.label.includes("Apakah Anda sering merasa sakit kepala?"));
    assert.ok(q15 && q15.label.includes("Pikiran Mengakhiri Hidup"));

    const edukasiYa = kjCols.find((c) => c.key === "edukasi_diberikan")!;
    const edukasiTidak = kjCols.find((c) => c.key === "alasan_edukasi_tidak_diberikan")!;
    const samplePayload = {
      edukasi: "Ya",
      keterangan_edukasi: "Istirahat cukup",
    };
    assert.equal(extractScreeningFieldValue(samplePayload, edukasiYa), "Istirahat cukup");
    assert.equal(extractScreeningFieldValue(samplePayload, edukasiTidak), undefined);
  });

  await t.test("2. Verifikasi pemutusan total dari kartu Data Warga, urutan sidebar, dan guard API", () => {
    const wargaCards = readRepoFile("src/components/bidan/master-warga/warga-cards-section.tsx");
    assert.ok(!wargaCards.includes("detail_skrining"), "Aksi detail_skrining harus dihapus dari Data Warga");
    assert.ok(!wargaCards.includes("edit_skrining"), "Aksi edit_skrining harus dihapus dari Data Warga");
    assert.ok(!wargaCards.includes("ModalDetailSkriningBidan"), "Import/render ModalDetailSkriningBidan harus dihapus dari Data Warga");
    assert.ok(!wargaCards.includes("ModalEditSkriningBidan"), "Import/render ModalEditSkriningBidan harus dihapus dari Data Warga");
    assert.ok(!wargaCards.includes("hasil-skrining"), "Data Warga tidak boleh memiliki tautan silang ke Hasil Skrining");

    const layout = readRepoFile("src/app/bidan/layout.tsx");
    const idxSasaran = layout.indexOf('label: "Sasaran"');
    const idxHasil = layout.indexOf('label: "Hasil Skrining"');
    const idxLaporan = layout.indexOf('label: "Laporan"');
    assert.ok(idxSasaran > 0 && idxHasil > idxSasaran && idxLaporan > idxHasil);

    const listApi = readRepoFile("src/app/api/bidan/master-warga/hasil-skrining/route.ts");
    const exportApi = readRepoFile("src/app/api/bidan/master-warga/hasil-skrining/export/route.ts");
    assert.ok(listApi.includes("requireBidanModule()"));
    assert.ok(exportApi.includes("requireBidanModule()"));
  });

  await t.test("3. Query 1 baris = 1 kunjungan, KPI, filter & ekspor Excel Multi-Sheet di sida_mukti_test", async () => {
    const suffix = String(Date.now()).slice(-6);
    const nik1 = `3303990101${suffix}`;
    const nik2 = `3303990202${suffix}`;
    const testNiks = [nik1, nik2];
    const createdWargaIds: number[] = [];
    const createdPendaftaranIds: number[] = [];
    const createdSkriningIds: number[] = [];

    try {
      const warga1 = await prisma.master_warga.create({
        data: {
          nik: nik1,
          nama: `ZZ_HS_TEST_BUDI_${suffix}`,
          jenis_kelamin: "LAKI_LAKI",
          tanggal_lahir: new Date(Date.UTC(1955, 4, 10)),
          no_kk: `3303880101${suffix}`,
          status_keluarga: "KEPALA_KELUARGA",
          status_pernikahan: "KAWIN",
          rt_rw: "01/05",
          domisili: "WARGA_ASLI",
          status_keaktifan_warga: "AKTIF",
        },
      });
      createdWargaIds.push(warga1.id);

      const warga2 = await prisma.master_warga.create({
        data: {
          nik: nik2,
          nama: `ZZ_HS_TEST_SITI_${suffix}`,
          jenis_kelamin: "PEREMPUAN",
          tanggal_lahir: new Date(Date.UTC(1960, 6, 20)),
          no_kk: `3303880202${suffix}`,
          status_keluarga: "ISTRI",
          status_pernikahan: "KAWIN",
          rt_rw: "02/03",
          domisili: "WARGA_LUAR",
          status_keaktifan_warga: "PINDAH", // pastikan riwayat warga pindah tetap tampil
        },
      });
      createdWargaIds.push(warga2.id);

      const regNov2026 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: warga1.id,
          rt_rw_saat_daftar: "01/05",
          nomor_antrean: "K3-91",
          sasaran_saat_daftar: "Lansia",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: new Date(Date.UTC(2026, 10, 15)),
        },
      });
      const regDec2026 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: warga1.id,
          rt_rw_saat_daftar: "01/05",
          nomor_antrean: "K3-92",
          sasaran_saat_daftar: "Lansia",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: new Date(Date.UTC(2026, 11, 18)),
        },
      });
      const reg2025 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: warga2.id,
          rt_rw_saat_daftar: "02/03",
          nomor_antrean: "K3-93",
          sasaran_saat_daftar: "Lansia",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: new Date(Date.UTC(2025, 9, 12)),
        },
      });
      createdPendaftaranIds.push(regNov2026.id, regDec2026.id, reg2025.id);

      // 2 kunjungan Dewasa/Lansia untuk warga yang sama (warga1) -> wajib tampil sebagai 2 baris!
      const hsDlNov = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: regNov2026.id,
          warga_id: warga1.id,
          tanggal_kunjungan: new Date(Date.UTC(2026, 10, 15)),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: {
            berat_badan: 70,
            tinggi_badan: 165,
            imt: 25.7,
            imt_klasifikasi: "Gemuk",
            rujuk: "Tidak",
          },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });
      const hsDlDec = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: regDec2026.id,
          warga_id: warga1.id,
          tanggal_kunjungan: new Date(Date.UTC(2026, 11, 18)),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: {
            berat_badan: 71,
            tinggi_badan: 165,
            imt: 26.1,
            imt_klasifikasi: "Gemuk",
            batuk_terus_menerus: "Ya",
            demam_lebih_2_minggu: "Ya",
            rujuk: "Ya",
            keterangan_rujuk: "Puskesmas",
          },
          kesimpulan_rujukan: true,
          indikator_tbc_positif: true,
        },
      });

      // Form Tahunan Kesehatan Jiwa lintas 2 tahun (2025 & 2026)
      const hsKj2025 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: reg2025.id,
          warga_id: warga2.id,
          tanggal_kunjungan: new Date(Date.UTC(2025, 9, 12)),
          kategori_form_skrining: "Form Kesehatan Jiwa",
          payload_jawaban: {
            q1: 1,
            q15: 0,
            skor: 1,
            label_skor: "<=5",
            edukasi: "Ya",
            edukasi_diberikan: "Edukasi tidur cukup",
            rujuk: "Tidak",
          },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });
      const hsKj2026 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: regDec2026.id,
          warga_id: warga1.id,
          tanggal_kunjungan: new Date(Date.UTC(2026, 11, 18)),
          kategori_form_skrining: "Form Kesehatan Jiwa",
          payload_jawaban: {
            q1: 1,
            q2: 1,
            q15: 0,
            skor: 2,
            label_skor: "<=5",
            rujuk: "Tidak",
          },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });
      createdSkriningIds.push(hsDlNov.id, hsDlDec.id, hsKj2025.id, hsKj2026.id);

      // Verifikasi 1 baris = 1 kunjungan & KPI
      const resDl = await listHasilSkrining({
        kategoriForm: "Form Dewasa/Lansia",
        tahun: 2026,
        bulan: "ALL",
        q: `ZZ_HS_TEST_BUDI_${suffix}`,
      });
      assert.equal(resDl.total, 2, "2 kunjungan berbeda warga yang sama harus tampil sebagai 2 baris");
      assert.equal(resDl.kpi.totalKunjungan, 2);
      assert.equal(resDl.kpi.wargaUnik, 1);
      assert.equal(resDl.kpi.perluRujukan, 1);
      assert.equal(resDl.kpi.gejalaTbcPositif, 1);

      // Verifikasi filter status RUJUK
      const resRujuk = await listHasilSkrining({
        kategoriForm: "Form Dewasa/Lansia",
        tahun: 2026,
        bulan: "ALL",
        status: "RUJUK",
        q: `ZZ_HS_TEST_BUDI_${suffix}`,
      });
      assert.equal(resRujuk.total, 1);

      // Verifikasi Excel Bulanan Opsi B (12 tab Januari–Desember)
      const dlExcel = await buildHasilSkriningExcelWorkbook({
        kategoriForm: "Form Dewasa/Lansia",
        tahun: 2026,
        bulan: "ALL",
        q: `ZZ_HS_TEST_BUDI_${suffix}`,
      });
      assert.equal(dlExcel.sheetCount, 12);
      assert.equal(dlExcel.workbook.worksheets[0]?.name, "Januari");
      assert.equal(dlExcel.workbook.worksheets[11]?.name, "Desember");

      const bufDl = await dlExcel.workbook.xlsx.writeBuffer();
      const loadedDl = new ExcelJS.Workbook();
      await loadedDl.xlsx.load(bufDl);
      const decSheet = loadedDl.getWorksheet("Desember")!;
      assert.equal(decSheet.getCell(6, 5).value, nik1);
      assert.equal(decSheet.getCell(6, 5).numFmt, "@");
      assert.equal(decSheet.views[0]?.state, "frozen");

      // Verifikasi Excel Tahunan Kesehatan Jiwa Opsi B (default semua tahun tersedia -> 2 tab: 2025 & 2026)
      const kjExcel = await buildHasilSkriningExcelWorkbook({
        kategoriForm: "Form Kesehatan Jiwa",
        q: `ZZ_HS_TEST_`,
      });
      const sheetNames = kjExcel.workbook.worksheets.map((ws) => ws.name);
      assert.ok(sheetNames.includes("2025") && sheetNames.includes("2026"));

      // Pastikan header baris ke-5 memakai TEKS PERTANYAAN PENUH (bukan kode singkat Q1/Q15)
      const sheet2025 = kjExcel.workbook.getWorksheet("2025")!;
      const headerRow5Values = sheet2025.getRow(5).values as Array<unknown>;
      const headerTexts = headerRow5Values.map((v) => String(v ?? ""));
      assert.ok(
        headerTexts.some((h) => h.includes("Apakah Anda sering merasa sakit kepala?")),
        "Header Excel wajib menggunakan teks pertanyaan penuh Q1",
      );
      assert.ok(
        headerTexts.some((h) => h.includes("Apakah Anda mempunyai Pikiran Mengakhiri Hidup?")),
        "Header Excel wajib menggunakan teks pertanyaan penuh Q15",
      );
      assert.ok(!headerTexts.includes("Q1") && !headerTexts.includes("Q15"));
      assert.ok((sheet2025.getRow(5).height ?? 0) >= 38);

      assert.equal(
        generateHasilSkriningFilename({
          kategoriForm: "Form AKS",
          rw: "01",
        }),
        "Hasil_Skrining_AKS_RW_01_Semua_Tahun.xlsx",
      );
    } finally {
      // Bersihkan seluruh data testing
      if (createdSkriningIds.length > 0) {
        await prisma.hasil_skrining.deleteMany({ where: { id: { in: createdSkriningIds } } });
      }
      if (createdPendaftaranIds.length > 0) {
        await prisma.riwayat_pendaftaran.deleteMany({ where: { id: { in: createdPendaftaranIds } } });
      }
      if (createdWargaIds.length > 0) {
        await prisma.master_warga.deleteMany({ where: { id: { in: createdWargaIds } } });
      }
      const leftover = await prisma.master_warga.count({
        where: { nik: { in: testNiks } },
      });
      assert.equal(leftover, 0, "Data testing wajib bersih total dari sida_mukti_test");
    }
  });
});
