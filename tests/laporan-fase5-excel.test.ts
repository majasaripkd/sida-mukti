// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  if (
    request.includes("_authorization") ||
    request === "@/app/api/_authorization" ||
    request === "../../_authorization"
  ) {
    return {
      requireAuthenticatedModule: async () => ({ module: "Bidan" }),
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import type {
  HasilEngineLaporan,
  HasilEngineLaporanTahunan,
} from "../src/server/laporan";

async function run() {
  const {
    NAMA_OUTPUT_LAPORAN,
    NAMA_FILE_SASARAN,
    formatNamaFileExcel,
    resolveNamaFileSasaran,
    NAMA_BULAN_INDONESIA,
    IDENTITAS_DOKUMEN,
    STYLES_EXCEL,
    hitungKedalamanTree,
    hitungColSpan,
    ambilLeafColumns,
    resolveCellValue,
    getTreeRekapitulasiIbuHamilNifasMenyusui,
    getTreeRekapitulasiBayiBalitaApras,
    getTreeRekapitulasiAnakRemaja,
    getTreeRekapitulasiDewasaLansia,
    getTreeRegisterIbuHamilNifasMenyusui,
    getTreeRegisterBayiBalitaApras,
    getTreeRegisterAnakRemaja,
    getTreeRegisterDewasaLansia,
    generateExcelWorkbook,
    generateExcelBuffer,
  } = await import("../src/server/laporan");

  console.log("=== Running Tests: Engine Ekspor Excel Fase 5 (§8 & §17) ===");

  // ─── Test 1: §8.1 — Format File dan Penamaan Baku ─────────────────────────
  console.log("Test 1: §8.1 — Format File dan Penamaan Baku");
  
  // Contoh persis Dokumen Sumber §8.1:
  // Tabel_Rekapitulasi_Ibu-Hamil-Nifas-Menyusui_RW_03_Agustus_2026.xlsx
  const fn1 = formatNamaFileExcel({
    jenis_file: "Tabel_Rekapitulasi",
    sasaran: "Ibu-Hamil-Nifas-Menyusui",
    rw: "03",
    bulan: 8,
    tahun: 2026,
  });
  assert.equal(
    fn1,
    "Tabel_Rekapitulasi_Ibu-Hamil-Nifas-Menyusui_RW_03_Agustus_2026.xlsx",
  );

  // Normalisasi nomor RW (mis. "3" -> "03")
  const fn2 = formatNamaFileExcel({
    jenis_file: "Data_Register",
    sasaran: "Dewasa-Lansia",
    rw: "3",
    bulan: "Januari",
    tahun: 2026,
  });
  assert.equal(fn2, "Data_Register_Dewasa-Lansia_RW_03_Januari_2026.xlsx");

  // Karakter '/' dilarang pada nama file (§8.1), diganti '-'
  const fn3 = formatNamaFileExcel({
    jenis_file: "Tabel_Rekapitulasi",
    sasaran: "Bayi/Balita/Apras",
    rw: "01",
    bulan: 1,
    tahun: 2026,
  });
  assert.ok(!fn3.includes("/"), "Nama file tidak boleh memuat karakter '/'");
  assert.equal(
    fn3,
    "Tabel_Rekapitulasi_Bayi-Balita-Apras_RW_01_Januari_2026.xlsx",
  );

  // Verifikasi resolveNamaFileSasaran
  assert.equal(
    resolveNamaFileSasaran(NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI),
    "Ibu-Hamil-Nifas-Menyusui",
  );
  assert.equal(
    resolveNamaFileSasaran(NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS),
    "Bayi-Balita-Apras",
  );
  assert.equal(
    resolveNamaFileSasaran(NAMA_OUTPUT_LAPORAN.ANAK_REMAJA),
    "Anak-Remaja",
  );
  assert.equal(
    resolveNamaFileSasaran(NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA),
    "Dewasa-Lansia",
  );

  // Verifikasi nama bulan bahasa Indonesia
  assert.equal(NAMA_BULAN_INDONESIA[1], "Januari");
  assert.equal(NAMA_BULAN_INDONESIA[8], "Agustus");
  assert.equal(NAMA_BULAN_INDONESIA[12], "Desember");

  console.log("  ✓ Test 1 passed");

  // ─── Test 2: §8.2 — Identitas Dokumen ─────────────────────────────────────
  console.log("Test 2: §8.2 — Identitas Dokumen");
  assert.equal(IDENTITAS_DOKUMEN.SUBJUDUL, "Posyandu Sida Mukti");
  assert.equal(
    IDENTITAS_DOKUMEN.ALAMAT,
    "Majasari, Bukateja, Purbalingga, 53382",
  );
  console.log("  ✓ Test 2 passed");

  // ─── Test 3: §8.3 & §17 — Struktur Header Bertingkat (Tier) & Auto-Merge ──
  console.log("Test 3: §8.3 & §17 — Struktur Header Bertingkat (Tier) & Auto-Merge");
  
  // Hitung depth dinamis untuk setiap jenis tabel (bukan statis, §17.2)
  const treeBumil = getTreeRekapitulasiIbuHamilNifasMenyusui();
  const depthBumil = hitungKedalamanTree(treeBumil);
  assert.ok(depthBumil >= 3, `Depth rekapitulasi bumil (${depthBumil}) harus >= 3`);

  const treeBalita = getTreeRekapitulasiBayiBalitaApras();
  const depthBalita = hitungKedalamanTree(treeBalita);
  assert.ok(depthBalita >= 3, `Depth rekapitulasi balita (${depthBalita}) harus >= 3`);

  const treeAnak = getTreeRekapitulasiAnakRemaja();
  const depthAnak = hitungKedalamanTree(treeAnak);
  assert.ok(depthAnak >= 3, `Depth rekapitulasi anak/remaja (${depthAnak}) harus >= 3`);

  // Verifikasi penyesuaian penamaan teks label header Rekapitulasi Anak/Remaja
  assert.equal(treeAnak[1]!.header, "Jumlah Sasaran");
  assert.equal(treeAnak[1]!.children?.[0]!.header, "Anak (6 - 9 Tahun)");
  assert.equal(treeAnak[1]!.children?.[1]!.header, "Remaja (10 - 17 Tahun)");
  assert.equal(treeAnak[1]!.children?.[2]!.header, "Datang");
  assert.equal(treeAnak[1]!.children?.[2]!.children?.[0]!.header, "Anak (6 - 9 Tahun)");
  assert.equal(treeAnak[1]!.children?.[2]!.children?.[1]!.header, "Remaja (10 - 17 Tahun)");
  assert.equal(treeAnak[1]!.children?.[3]!.header, "Tidak Datang");
  assert.equal(treeAnak[1]!.children?.[3]!.children?.[0]!.header, "Anak (6 - 9 Tahun)");
  assert.equal(treeAnak[1]!.children?.[3]!.children?.[1]!.header, "Remaja (10 - 17 Tahun)");
  assert.equal(
    treeAnak[2]!.header,
    "Jumlah sasaran dengan Hasil Penimbangan/Pengukuran/Pemeriksaan",
  );
  assert.equal(treeAnak[5]!.header, "Jumlah sasaran");
  assert.equal(treeAnak[6]!.header, "Jumlah sasaran");

  const treeLansia = getTreeRekapitulasiDewasaLansia();
  const depthLansia = hitungKedalamanTree(treeLansia);
  assert.ok(depthLansia >= 4, `Depth rekapitulasi lansia (${depthLansia}) harus >= 4`);

  const treeRegBumil = getTreeRegisterIbuHamilNifasMenyusui();
  const depthRegBumil = hitungKedalamanTree(treeRegBumil);
  assert.equal(depthRegBumil, 2, "Depth register bumil harus 2");

  // Verifikasi colSpan kalkulasi leaf
  const colSpanBumilTotal = hitungColSpan({ header: "root", children: treeBumil });
  const leavesBumil = ambilLeafColumns(treeBumil);
  assert.equal(colSpanBumilTotal, leavesBumil.length);

  // Verifikasi pohon rekapitulasi K3 Dewasa/Lansia TIDAK memiliki kolom Datang/Tidak Datang (§18.22)
  const leafHeadersLansia = leavesBumil.map((l) => l.header);
  const leavesLansia = ambilLeafColumns(treeLansia);
  const leafHeadersLansiaOnly = leavesLansia.map((l) => l.header);
  assert.ok(!leafHeadersLansiaOnly.includes("Datang"));
  assert.ok(!leafHeadersLansiaOnly.includes("Tidak Datang"));

  console.log("  ✓ Test 3 passed");

  // ─── Test 4: §8.3 poin 5 & §17.1 — Styling Header & Penanganan Nilai Cell ─
  console.log("Test 4: §8.3 poin 5 & §17.1 — Styling Header & Penanganan Nilai Cell");

  // Verifikasi styling header
  const headerFill = STYLES_EXCEL.headerFill as { type?: string; pattern?: string; fgColor?: { argb?: string } };
  assert.equal(headerFill.type, "pattern");
  assert.equal(headerFill.pattern, "solid");
  assert.equal(headerFill.fgColor?.argb, "FFEFEFEF");
  assert.equal(STYLES_EXCEL.headerFont.bold, true);
  assert.equal(STYLES_EXCEL.headerAlignment.horizontal, "center");
  assert.equal(STYLES_EXCEL.headerAlignment.wrapText, true);

  // Verifikasi aturan penanganan nilai cell (§17.1):
  // 1. Periode future -> blank (null)
  assert.equal(resolveCellValue(10, true, "numerik"), null);
  assert.equal(resolveCellValue("Ada", true, "teks"), null);
  assert.equal(
    resolveCellValue({ status: "ada", nilai: 5 } as unknown as Parameters<typeof resolveCellValue>[0], true, "numerik"),
    null,
  );

  // 2. Periode aktif/terlewati:
  //    - numerik nihil -> 0
  assert.equal(resolveCellValue(null, false, "numerik"), 0);
  assert.equal(resolveCellValue(undefined, false, "numerik"), 0);
  assert.equal(
    resolveCellValue({ status: "nihil", nilai: 0 } as unknown as Parameters<typeof resolveCellValue>[0], false, "numerik"),
    0,
  );
  assert.equal(
    resolveCellValue({ status: "ada", nilai: 15 } as unknown as Parameters<typeof resolveCellValue>[0], false, "numerik"),
    15,
  );

  //    - teks belum terisi -> "-"
  assert.equal(resolveCellValue(null, false, "teks"), "-");
  assert.equal(resolveCellValue(undefined, false, "teks"), "-");
  assert.equal(
    resolveCellValue({ status: "kosong", nilai: "-" } as unknown as Parameters<typeof resolveCellValue>[0], false, "teks"),
    "-",
  );
  assert.equal(resolveCellValue("Laki-laki", false, "teks"), "Laki-laki");

  console.log("  ✓ Test 4 passed");

  // ─── Test 5: Generator Workbook Rekapitulasi Tahunan (§9 & §10) ───────────
  console.log("Test 5: Generator Workbook Rekapitulasi Tahunan (§9 & §10)");

  // Siapkan dummy data tahunan (12 bulan)
  const dummyTahunanBumil = {
    parameter: {
      kategori: "K2",
      output: NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
      rw: "03",
      tahun: 2026,
    },
    hasil_per_bulan: Array.from({ length: 12 }, (_, i) => {
      const bulan = i + 1;
      const isMasaDepan = bulan > 8; // Bulan > 8 adalah future
      return {
        snapshot_tersedia: true,
        parameter: {
          kategori: "K2",
          output: NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
          rw: "03",
          bulan,
          tahun: 2026,
        },
        is_masa_depan: isMasaDepan,
        agregasi: [],
        rekapitulasi_ibu_hamil_nifas_menyusui: {
          bulan_tahun: `${NAMA_BULAN_INDONESIA[bulan]} 2026`,
          jumlah_sasaran: {
            ibu_hamil: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "ada", nilai: 10 },
            ibu_nifas_menyusui: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "ada", nilai: 15 },
          },
          datang: {
            ibu_hamil: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "ada", nilai: 8 },
            ibu_nifas_menyusui: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "ada", nilai: 12 },
          },
          tidak_datang: {
            ibu_hamil: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "ada", nilai: 2 },
            ibu_nifas_menyusui: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "ada", nilai: 3 },
          },
          hasil_penimbangan_pengukuran_pemeriksaan: {
            berat_badan: {
              hijau: isMasaDepan
                ? { status: "blank", nilai: null }
                : { status: "ada", nilai: 7 },
              merah: isMasaDepan
                ? { status: "blank", nilai: null }
                : { status: "nihil", nilai: 0 },
            },
            lingkar_lengan_atas: {
              hijau: isMasaDepan
                ? { status: "blank", nilai: null }
                : { status: "ada", nilai: 8 },
              merah_kek: isMasaDepan
                ? { status: "blank", nilai: null }
                : { status: "nihil", nilai: 0 },
            },
            tekanan_darah: {
              hijau: isMasaDepan
                ? { status: "blank", nilai: null }
                : { status: "ada", nilai: 8 },
              merah: isMasaDepan
                ? { status: "blank", nilai: null }
                : { status: "nihil", nilai: 0 },
            },
            bergejala_tbc: {
              memenuhi_2_gejala: isMasaDepan
                ? { status: "blank", nilai: null }
                : { status: "nihil", nilai: 0 },
            },
          },
          ttd: {
            jumlah_ibu_hamil_mendapatkan_ttd: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "ada", nilai: 8 },
            ibu_hamil_konsumsi_ttd: {
              setiap_hari: isMasaDepan
                ? { status: "blank", nilai: null }
                : { status: "ada", nilai: 6 },
              tidak: isMasaDepan
                ? { status: "blank", nilai: null }
                : { status: "ada", nilai: 2 },
            },
          },
          pmt_bumil_kek: {
            jumlah_ibu_hamil_mendapatkan_pmt: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "nihil", nilai: 0 },
            ibu_hamil_konsumsi_pmt: {
              setiap_hari: isMasaDepan
                ? { status: "blank", nilai: null }
                : { status: "nihil", nilai: 0 },
              tidak: isMasaDepan
                ? { status: "blank", nilai: null }
                : { status: "nihil", nilai: 0 },
            },
          },
          jumlah_ibu_hamil_mengikuti_kelas_ibu_hamil: {
            ya: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "ada", nilai: 5 },
            tidak: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "ada", nilai: 3 },
          },
          jumlah_ibu_nifas_mendapatkan_vitamin_a: {
            ya: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "ada", nilai: 10 },
            tidak: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "ada", nilai: 2 },
          },
          jumlah_ibu_nifas_menyusui_mengikuti_kb_pasca_persalinan: {
            ya: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "ada", nilai: 8 },
            tidak: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "ada", nilai: 4 },
          },
          jumlah_ibu_hamil_nifas_menyusui_mendapatkan_edukasi: isMasaDepan
            ? { status: "blank", nilai: null }
            : { status: "ada", nilai: 20 },
          jumlah_ibu_hamil_nifas_menyusui_yang_dirujuk: {
            ibu_hamil: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "nihil", nilai: 0 },
            ibu_nifas_menyusui: isMasaDepan
              ? { status: "blank", nilai: null }
              : { status: "nihil", nilai: 0 },
          },
        },
      };
    }) as unknown as HasilEngineLaporanTahunan["hasil_per_bulan"],
  } as unknown as HasilEngineLaporanTahunan;

  const wbBumil = await generateExcelWorkbook(dummyTahunanBumil, {
    jenis_file: "Tabel_Rekapitulasi",
    output: NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
    rw: "03",
    tahun: 2026,
  });

  const wsBumil = wbBumil.getWorksheet("Rekapitulasi");
  assert.ok(wsBumil, "Worksheet Rekapitulasi harus ada");

  // Cek row 1 judul utama dinamis: TABEL REKAPITULASI IBU HAMIL/NIFAS/MENYUSUI
  const cellJudul = wsBumil.getCell(1, 2);
  assert.equal(
    cellJudul.value,
    "TABEL REKAPITULASI IBU HAMIL/NIFAS/MENYUSUI",
  );

  // Cek row 2 subjudul: Posyandu Sida Mukti
  const cellSubjudul = wsBumil.getCell(2, 2);
  assert.equal(cellSubjudul.value, "Posyandu Sida Mukti");

  // Cek row 3 alamat: Majasari, Bukateja, Purbalingga, 53382
  const cellAlamat = wsBumil.getCell(3, 2);
  assert.equal(cellAlamat.value, "Majasari, Bukateja, Purbalingga, 53382");

  // Cek row 4 RW: RW 03
  const cellRw = wsBumil.getCell(4, 2);
  assert.equal(cellRw.value, "RW 03");

  // Cek header styling & merge
  // Row 6 adalah headerStartRow
  const cellHdr1 = wsBumil.getCell(6, 1);
  assert.equal(cellHdr1.value, "Bulan dan Tahun");
  assert.equal((cellHdr1.fill as { fgColor?: { argb?: string } }).fgColor?.argb, "FFEFEFEF");
  assert.equal(cellHdr1.font?.bold, true);

  // Baris data pertama (Januari 2026) -> dataStartRow = 6 + depthBumil
  const dataStartRow = 6 + depthBumil;
  const rowJan = wsBumil.getRow(dataStartRow);
  assert.equal(rowJan.getCell(1).value, "Januari 2026");
  assert.equal(rowJan.getCell(2).value, 10); // Ibu hamil sasaran
  assert.equal(rowJan.getCell(3).value, 15); // Ibu nifas sasaran

  // Baris bulan September 2026 (bulan 9, future) -> seluruh cell numerik harus blank (null) (§17.1 & §6.2)
  const rowSept = wsBumil.getRow(dataStartRow + 8);
  assert.equal(rowSept.getCell(2).value, null, "Bulan future sasaran harus blank");
  assert.equal(rowSept.getCell(3).value, null, "Bulan future sasaran harus blank");

  // Cek generate buffer .xlsx
  const buffer = await generateExcelBuffer(dummyTahunanBumil, {
    jenis_file: "Tabel_Rekapitulasi",
    output: NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
    rw: "03",
    tahun: 2026,
  });
  assert.ok(buffer instanceof Buffer);
  assert.ok(buffer.length > 1000, "Buffer excel harus berisi binary data yang valid");

  // Verifikasi Workbook Rekapitulasi Anak/Remaja
  const dummyTahunanAnak = {
    parameter: {
      kategori: "K2",
      output: NAMA_OUTPUT_LAPORAN.ANAK_REMAJA,
      rw: "03",
      tahun: 2026,
    },
    hasil_per_bulan: Array.from({ length: 12 }, (_, i) => {
      const bulan = i + 1;
      return {
        snapshot_tersedia: true,
        parameter: {
          kategori: "K2",
          output: NAMA_OUTPUT_LAPORAN.ANAK_REMAJA,
          rw: "03",
          bulan,
          tahun: 2026,
        },
        is_masa_depan: false,
        agregasi: [],
        rekapitulasi_anak_remaja: {
          bulan_tahun: `${NAMA_BULAN_INDONESIA[bulan]} 2026`,
          jumlah_sasaran: {
            usia_6_9_tahun: { status: "ada", nilai: 12 },
            usia_10_17_tahun: { status: "ada", nilai: 18 },
            datang: {
              usia_6_9_tahun: { status: "ada", nilai: 10 },
              usia_10_17_tahun: { status: "ada", nilai: 15 },
            },
            tidak_datang: {
              usia_6_9_tahun: { status: "ada", nilai: 2 },
              usia_10_17_tahun: { status: "ada", nilai: 3 },
            },
          },
          hasil_penimbangan_pengukuran_pemeriksaan: {
            imt: {
              sangat_kurus: { status: "nihil", nilai: 0 },
              kurus: { status: "ada", nilai: 1 },
              normal: { status: "ada", nilai: 20 },
              gemuk: { status: "ada", nilai: 3 },
              obesitas: { status: "ada", nilai: 1 },
            },
            remaja_berusia_ge_15_tahun: {
              lingkar_perut_cm: { status: "ada", nilai: 5 },
              tekanan_darah: {
                rendah: { status: "nihil", nilai: 0 },
                normal: { status: "ada", nilai: 12 },
                tinggi: { status: "nihil", nilai: 0 },
              },
              gula_darah: {
                rendah: { status: "nihil", nilai: 0 },
                normal: { status: "ada", nilai: 8 },
                tinggi: { status: "nihil", nilai: 0 },
              },
              remaja_perempuan: {
                anemia: { status: "ada", nilai: 1 },
                tidak_anemia: { status: "ada", nilai: 7 },
              },
            },
          },
          bergejala_tbc: {
            memenuhi_gejala_ge_2: { status: "nihil", nilai: 0 },
          },
          skrining_masalah_kesehatan_heeadsss: {
            bermasalah: { status: "nihil", nilai: 0 },
          },
          jumlah_anak_remaja_mendapatkan_edukasi: { status: "ada", nilai: 25 },
          jumlah_anak_remaja_dirujuk: { status: "ada", nilai: 1 },
        },
      };
    }) as unknown as HasilEngineLaporanTahunan["hasil_per_bulan"],
  } as unknown as HasilEngineLaporanTahunan;

  const wbAnak = await generateExcelWorkbook(dummyTahunanAnak, {
    jenis_file: "Tabel_Rekapitulasi",
    output: NAMA_OUTPUT_LAPORAN.ANAK_REMAJA,
    rw: "03",
    tahun: 2026,
  });

  const wsAnak = wbAnak.getWorksheet("Rekapitulasi");
  assert.ok(wsAnak, "Worksheet Rekapitulasi Anak/Remaja harus ada");

  // Baris 6: Header induk
  assert.equal(wsAnak.getCell(6, 1).value, "Bulan dan Tahun");
  assert.equal(wsAnak.getCell(6, 2).value, "Jumlah Sasaran");
  assert.equal(
    wsAnak.getCell(6, 8).value,
    "Jumlah sasaran dengan Hasil Penimbangan/Pengukuran/Pemeriksaan",
  );
  assert.equal(wsAnak.getCell(6, 22).value, "Bergejala TBC (Memenuhi >=2 gejala)");
  assert.equal(wsAnak.getCell(6, 23).value, "Skrining Masalah Kesehatan HEEADSSS");
  assert.equal(wsAnak.getCell(6, 24).value, "Jumlah sasaran");
  assert.equal(wsAnak.getCell(6, 25).value, "Jumlah sasaran");

  // Baris 7: Sub-header usia, kehadiran, edukasi, rujukan
  assert.equal(wsAnak.getCell(7, 2).value, "Anak (6 - 9 Tahun)");
  assert.equal(wsAnak.getCell(7, 3).value, "Remaja (10 - 17 Tahun)");
  assert.equal(wsAnak.getCell(7, 4).value, "Datang");
  assert.equal(wsAnak.getCell(7, 6).value, "Tidak Datang");
  assert.equal(wsAnak.getCell(7, 24).value, "yang mendapatkan edukasi");
  assert.equal(wsAnak.getCell(7, 25).value, "yang dirujuk");

  // Baris 8: Sub-header di bawah Datang dan Tidak Datang
  assert.equal(wsAnak.getCell(8, 4).value, "Anak (6 - 9 Tahun)");
  assert.equal(wsAnak.getCell(8, 5).value, "Remaja (10 - 17 Tahun)");
  assert.equal(wsAnak.getCell(8, 6).value, "Anak (6 - 9 Tahun)");
  assert.equal(wsAnak.getCell(8, 7).value, "Remaja (10 - 17 Tahun)");

  console.log("  ✓ Test 5 passed");

  // ─── Test 6: Generator Workbook Data Register (§11 & §12) ─────────────────
  console.log("Test 6: Generator Workbook Data Register (§11 & §12)");

  const dummyRegisterBumil: HasilEngineLaporanTahunan = {
    parameter: {
      kategori: "K2",
      output: NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
      rw: "01",
      tahun: 2026,
    },
    hasil_per_bulan: [],
    data_register: ({
      judul: "Data Register Ibu Hamil/Nifas/Menyusui",
      kategori: "K2",
      output: "Ibu Hamil/Nifas/Menyusui",
      rw: "01",
      tahun: 2026,
      baris: [
        {
          no: 1,
          warga_id: 101,
          nama_ibu: "Siti Aminah",
          nama_suami: "Budi Santoso",
          nama_bayi: "Bayi Andi",
          status_relasi_bayi: "TERHUBUNG",
          kunjungan_bulanan: {
            Jan: 1,
            Feb: 2,
            Maret: 0,
            April: 1,
            Mei: 0,
            Juni: 1,
            Juli: 0,
            Agust: 1,
            Sept: null, // future
            Okt: null,
            Nov: null,
            Des: null,
          },
        },
        {
          no: 2,
          warga_id: 102,
          nama_ibu: "Dewi Lestari",
          nama_suami: "-",
          nama_bayi: "-",
          status_relasi_bayi: "AMBIGU",
          kondisi_ambigu: true,
          kunjungan_bulanan: {
            Jan: 1,
            Feb: 0,
            Maret: 0,
            April: 0,
            Mei: 0,
            Juni: 0,
            Juli: 0,
            Agust: 0,
            Sept: null,
            Okt: null,
            Nov: null,
            Des: null,
          },
        },
      ],
      ringkasan: {
        jumlah_kunjungan: {
          Jan: 2,
          Feb: 2,
          Maret: 0,
          April: 1,
          Mei: 0,
          Juni: 1,
          Juli: 0,
          Agust: 1,
          Sept: null,
          Okt: null,
          Nov: null,
          Des: null,
        },
        jumlah_sasaran: {
          Jan: 2,
          Feb: 2,
          Maret: 2,
          April: 2,
          Mei: 2,
          Juni: 2,
          Juli: 2,
          Agust: 2,
          Sept: null,
          Okt: null,
          Nov: null,
          Des: null,
        },
      },
    } as unknown as NonNullable<HasilEngineLaporanTahunan["data_register"]>),
  };

  const wbReg = await generateExcelWorkbook(dummyRegisterBumil, {
    jenis_file: "Data_Register",
    output: NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
    rw: "01",
    tahun: 2026,
  });

  const wsReg = wbReg.getWorksheet("Data Register");
  assert.ok(wsReg, "Worksheet Data Register harus ada");

  // Judul: DATA REGISTER IBU HAMIL/NIFAS/MENYUSUI
  const cellJudulReg = wsReg.getCell(1, 2);
  assert.equal(cellJudulReg.value, "DATA REGISTER IBU HAMIL/NIFAS/MENYUSUI");

  // Header Start = 6, depth = 2, dataStartRow = 8
  const regDataStart = 6 + 2;
  const rowBumil1 = wsReg.getRow(regDataStart);
  assert.equal(rowBumil1.getCell(1).value, 1);
  assert.equal(rowBumil1.getCell(2).value, "Siti Aminah");
  assert.equal(rowBumil1.getCell(3).value, "Budi Santoso");
  assert.equal(rowBumil1.getCell(4).value, "Bayi Andi");
  assert.equal(rowBumil1.getCell(5).value, 1); // Jan
  assert.equal(rowBumil1.getCell(6).value, 2); // Feb
  assert.equal(rowBumil1.getCell(7).value, 0); // Maret (nihil di bulan aktif -> 0)
  assert.equal(rowBumil1.getCell(13).value, null); // Sept (future -> blank)

  // Cek ringkasan di baris bawah (§11.2)
  const rowRingkasanKunjungan = wsReg.getRow(regDataStart + 2);
  assert.equal(rowRingkasanKunjungan.getCell(1).value, "Jumlah Kunjungan");
  assert.equal(rowRingkasanKunjungan.getCell(5).value, 2); // Jan
  assert.equal(rowRingkasanKunjungan.getCell(6).value, 2); // Feb
  assert.equal(rowRingkasanKunjungan.getCell(7).value, 0); // Maret (kunjungan nihil -> 0)
  assert.equal(rowRingkasanKunjungan.getCell(13).value, null); // Sept (future)

  const rowRingkasanSasaran = wsReg.getRow(regDataStart + 3);
  assert.equal(rowRingkasanSasaran.getCell(1).value, "Jumlah Sasaran");
  assert.equal(rowRingkasanSasaran.getCell(5).value, 2); // Jan
  assert.equal(rowRingkasanSasaran.getCell(6).value, 2); // Feb (populasi sasaran tetap 2)
  assert.equal(rowRingkasanSasaran.getCell(7).value, 2); // Maret (kunjungan 0, sasaran tetap 2)
  assert.equal(rowRingkasanSasaran.getCell(13).value, null); // Sept (future)

  console.log("  ✓ Test 6 passed");

  // ─── Test 7: Dukungan Seluruh 8 Jenis Laporan (§9, §10, §11, §12) ──────────
  console.log("Test 7: Dukungan Seluruh 8 Jenis Laporan (§9, §10, §11, §12)");

  const semuaOutput = [
    NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
    NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS,
    NAMA_OUTPUT_LAPORAN.ANAK_REMAJA,
    NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA,
  ];

  for (const out of semuaOutput) {
    // 1. Rekapitulasi bulanan tunggal
    const singleBulan: HasilEngineLaporan = {
      snapshot_tersedia: true,
      parameter: {
        kategori: out === NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA ? "K3" : "K2",
        output: out,
        rw: "02",
        bulan: 5,
        tahun: 2026,
      },
      is_masa_depan: false,
      agregasi: [],
    };
    const bufRekap = await generateExcelBuffer(singleBulan, {
      jenis_file: "Tabel_Rekapitulasi",
      output: out,
      rw: "02",
      bulan: 5,
      tahun: 2026,
    });
    assert.ok(bufRekap.length > 500, `Buffer Rekapitulasi ${out} harus terbentuk`);

    // 2. Data Register tahunan
    const annualReg: HasilEngineLaporanTahunan = {
      parameter: {
        kategori: out === NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA ? "K3" : "K2",
        output: out,
        rw: "02",
        tahun: 2026,
      },
      hasil_per_bulan: [],
    };
    const bufReg = await generateExcelBuffer(annualReg, {
      jenis_file: "Data_Register",
      output: out,
      rw: "02",
      tahun: 2026,
    });
    assert.ok(bufReg.length > 500, `Buffer Data Register ${out} harus terbentuk`);
  }

  console.log("  ✓ Test 7 passed");

  // ─── Test 8: Verifikasi Endpoint Ekspor API Route ──────────────────────────
  console.log("Test 8: Verifikasi Endpoint Ekspor API Route");
  const apiRoute = await import("../src/app/api/v1/laporan/export/route");
  assert.ok(typeof apiRoute.GET === "function", "Handler GET API Route harus tersedia");

  // Panggilan tanpa parameter wajib -> 400 Bad Request
  const reqInvalid = new Request("http://localhost/api/v1/laporan/export");
  const resInvalid = await apiRoute.GET(reqInvalid as unknown as Parameters<typeof apiRoute.GET>[0]);
  assert.equal(resInvalid.status, 400);

  // Panggilan dengan jenis_file tidak valid -> 400
  const reqBadKind = new Request(
    "http://localhost/api/v1/laporan/export?jenis_file=Sembarang&kategori=K2&output=Ibu%20Hamil%2FNifas%2FMenyusui&rw=01&tahun=2026",
  );
  const resBadKind = await apiRoute.GET(reqBadKind as unknown as Parameters<typeof apiRoute.GET>[0]);
  assert.equal(resBadKind.status, 400);

  console.log("  ✓ Test 8 passed");

  console.log("\n=== All Fase 5 Excel Export Tests Passed Successfully! ===");
}

run().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
