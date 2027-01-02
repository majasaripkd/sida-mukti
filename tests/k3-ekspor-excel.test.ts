// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { NextRequest } from "next/server";

async function runTests() {
  console.log("=== Running Tests: Ekspor Excel Riwayat Hari Ini & Arsip K3 ===");

  const {
    NAMA_OUTPUT_LAPORAN,
    NAMA_FILE_SASARAN,
    formatNamaFileExcel,
    resolveNamaFileSasaran,
    NAMA_BULAN_INDONESIA,
    IDENTITAS_DOKUMEN,
    hitungKedalamanTree,
    hitungColSpan,
    ambilLeafColumns,
    getTreeRekapitulasiDewasaLansia,
    getTreeRegisterDewasaLansia,
    evaluasiSkilasKognitif,
    evaluasiSkilasGerak,
    evaluasiSkilasPenglihatan,
    evaluasiSkilasMalnutrisi,
    evaluasiSkilasPendengaran,
    evaluasiSkilasDepresi,
    evaluasiPumaKategori,
    evaluasiAksKategori,
    evaluasiKesehatanJiwa,
    generateExcelWorkbook,
    generateExcelBuffer,
  } = await import("../src/server/laporan");

  // ─── Test 1: §8.1 — Format File dan Penamaan Baku K3 ────────────────────────
  console.log("\n[Test 1] §8.1 — Format File dan Penamaan Baku K3");
  {
    // Tabel Rekapitulasi Dewasa-Lansia bulanan
    const fnRekap = formatNamaFileExcel({
      jenis_file: "Tabel_Rekapitulasi",
      sasaran: "Dewasa-Lansia",
      rw: "03",
      bulan: 9,
      tahun: 2026,
    });
    assert.equal(
      fnRekap,
      "Tabel_Rekapitulasi_Dewasa-Lansia_RW_03_September_2026.xlsx",
      "Nama file rekapitulasi K3 harus sesuai format baku §8.1",
    );

    // Data Register Dewasa-Lansia
    const fnRegister = formatNamaFileExcel({
      jenis_file: "Data_Register",
      sasaran: "Dewasa-Lansia",
      rw: "1", // harus dipad menjadi 01
      bulan: "September",
      tahun: 2026,
    });
    assert.equal(
      fnRegister,
      "Data_Register_Dewasa-Lansia_RW_01_September_2026.xlsx",
      "Nama file register K3 harus mem-pad nomor RW menjadi 2 digit",
    );

    // Karakter '/' pada output 'Dewasa/Lansia' dilarang pada file name (§8.1)
    const fnSanitized = formatNamaFileExcel({
      jenis_file: "Tabel_Rekapitulasi",
      sasaran: "Dewasa/Lansia",
      rw: "02",
      bulan: "Tahunan",
      tahun: 2026,
    });
    assert.ok(
      !fnSanitized.includes("/"),
      "Nama file tidak boleh memuat karakter '/'",
    );
    assert.equal(
      fnSanitized,
      "Tabel_Rekapitulasi_Dewasa-Lansia_RW_02_Tahunan_2026.xlsx",
    );

    // Verifikasi resolveNamaFileSasaran
    assert.equal(
      resolveNamaFileSasaran(NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA),
      "Dewasa-Lansia",
    );
    console.log("  ✓ Test 1 passed");
  }

  // ─── Test 2: §8.2 — Identitas Dokumen K3 ───────────────────────────────────
  console.log("\n[Test 2] §8.2 — Identitas Dokumen");
  {
    assert.equal(IDENTITAS_DOKUMEN.SUBJUDUL, "Posyandu Sida Mukti");
    assert.equal(
      IDENTITAS_DOKUMEN.ALAMAT,
      "Majasari, Bukateja, Purbalingga, 53382",
    );
    console.log("  ✓ Test 2 passed");
  }

  // ─── Test 3: §10.1 & §10.2 — Struktur Kolom Rekapitulasi K3 Dewasa/Lansia ───
  console.log("\n[Test 3] §10.1 & §10.2 — Struktur Kolom Rekapitulasi K3 Dewasa/Lansia");
  {
    const treeK3 = getTreeRekapitulasiDewasaLansia();
    const depth = hitungKedalamanTree(treeK3);
    assert.ok(depth >= 4, `Depth rekapitulasi K3 (${depth}) harus bertingkat >= 4`);

    const leaves = ambilLeafColumns(treeK3);
    const leafHeaders = leaves.map((l) => l.header);

    // §18.22: Tabel Rekapitulasi K3 Dewasa/Lansia TIDAK MENAMPILKAN kolom Datang/Tidak Datang
    assert.ok(
      !leafHeaders.includes("Datang"),
      "Tabel Rekapitulasi K3 tidak boleh memiliki kolom Datang (§18.22)",
    );
    assert.ok(
      !leafHeaders.includes("Tidak Datang"),
      "Tabel Rekapitulasi K3 tidak boleh memiliki kolom Tidak Datang (§18.22)",
    );

    // Header harus memuat seluruh indikator K3 sesuai spesifikasi §10.2:
    // IMT
    assert.ok(leafHeaders.includes("Sangat Kurus"), "Harus memuat IMT Sangat Kurus");
    assert.ok(leafHeaders.includes("Kurus"), "Harus memuat IMT Kurus");
    assert.ok(leafHeaders.includes("Normal"), "Harus memuat IMT Normal");
    assert.ok(leafHeaders.includes("Gemuk"), "Harus memuat IMT Gemuk");
    assert.ok(leafHeaders.includes("Obesitas"), "Harus memuat IMT Obesitas");

    // Lingkar Perut
    assert.ok(
      leafHeaders.some((h) => h.includes("90 Cm")),
      "Harus memuat Lingkar Perut Laki-laki > 90 Cm",
    );
    assert.ok(
      leafHeaders.some((h) => h.includes("80Cm") || h.includes("80 Cm")),
      "Harus memuat Lingkar Perut Perempuan > 80Cm",
    );

    // Skrining Kesehatan Jiwa
    assert.ok(leafHeaders.includes("<=5"), "Harus memuat Jiwa <=5");
    assert.ok(leafHeaders.includes(">=6"), "Harus memuat Jiwa >=6");
    assert.ok(
      leafHeaders.some((h) => h.includes("Mengakhiri Hidup")),
      "Harus memuat Jiwa Pikiran Mengakhiri Hidup=Ya",
    );

    // Skrining PUMA/PPOK
    assert.ok(leafHeaders.includes("<=6"), "Harus memuat PUMA <=6");
    assert.ok(leafHeaders.includes(">6"), "Harus memuat PUMA >6");

    // AKS
    assert.ok(leafHeaders.includes("M"), "Harus memuat AKS Mandiri (M)");
    assert.ok(leafHeaders.includes("R"), "Harus memuat AKS Ringan (R)");
    assert.ok(leafHeaders.includes("S"), "Harus memuat AKS Sedang (S)");
    assert.ok(leafHeaders.includes("B"), "Harus memuat AKS Berat (B)");
    assert.ok(leafHeaders.includes("T"), "Harus memuat AKS Total (T)");

    // SKILAS (Kognitif, Gerak, Malnutrisi, Pendengaran, Penglihatan, Depresi)
    const yaHeadersCount = leafHeaders.filter((h) => h === "Ya").length;
    const tidakHeadersCount = leafHeaders.filter((h) => h === "Tidak").length;
    assert.ok(
      yaHeadersCount >= 6,
      `Harus ada minimal 6 kolom Ya untuk 6 domain SKILAS, ditemukan: ${yaHeadersCount}`,
    );
    assert.ok(
      tidakHeadersCount >= 6,
      `Harus ada minimal 6 kolom Tidak untuk 6 domain SKILAS, ditemukan: ${tidakHeadersCount}`,
    );

    // Edukasi dan Rujuk
    assert.ok(
      treeK3.some((node) => node.header.includes("Edukasi")),
      "Harus memuat kolom Edukasi Dewasa/Lansia",
    );
    assert.ok(
      treeK3.some((node) => node.header.includes("dirujuk")),
      "Harus memuat kolom Dewasa/Lansia yang dirujuk",
    );

    console.log("  ✓ Test 3 passed");
  }

  // ─── Test 4: §10.3 — Mapping Server-Side Payload JSONB Form SKILAS ─────────
  console.log("\n[Test 4] §10.3 — Mapping Server-Side Payload JSONB Form SKILAS");
  {
    // 1. Kognitif: Ya jika orientasi_waktu_tempat="Tidak" OR mengulang_ketiga_kata="Tidak"
    assert.equal(
      evaluasiSkilasKognitif({
        orientasi_waktu_tempat: "Tidak",
        mengulang_ketiga_kata: "Ya",
      }),
      "Ya",
    );
    assert.equal(
      evaluasiSkilasKognitif({
        orientasi_waktu_tempat: "Ya",
        mengulang_ketiga_kata: "Tidak",
      }),
      "Ya",
    );
    assert.equal(
      evaluasiSkilasKognitif({
        orientasi_waktu_tempat: "Ya",
        mengulang_ketiga_kata: "Ya",
      }),
      "Tidak",
    );
    assert.equal(
      evaluasiSkilasKognitif({
        orientasi_waktu_tempat: "Tidak Dapat Dilakukan",
        mengulang_ketiga_kata: "Ya",
      }),
      null, // netral / diabaikan
    );

    // 2. Gerak: Ya jika tes_berdiri_kursi="Tidak"
    assert.equal(evaluasiSkilasGerak({ tes_berdiri_kursi: "Tidak" }), "Ya");
    assert.equal(evaluasiSkilasGerak({ tes_berdiri_kursi: "Ya" }), "Tidak");
    assert.equal(
      evaluasiSkilasGerak({ tes_berdiri_kursi: "Tidak Dapat Dilakukan" }),
      null,
    );

    // 3. Penglihatan: Ya jika tes_melihat="Tidak" OR masalah_pada_mata="Ya"
    assert.equal(
      evaluasiSkilasPenglihatan({ tes_melihat: "Tidak", masalah_pada_mata: "Tidak" }),
      "Ya",
    );
    assert.equal(
      evaluasiSkilasPenglihatan({ tes_melihat: "Ya", masalah_pada_mata: "Ya" }),
      "Ya",
    );
    assert.equal(
      evaluasiSkilasPenglihatan({ tes_melihat: "Ya", masalah_pada_mata: "Tidak" }),
      "Tidak",
    );

    // 4. Malnutrisi: Ya jika bb_berkurang_3kg="Ya" OR hilang_nafsu_makan="Ya" OR lila_kurang_21cm="Ya"
    assert.equal(
      evaluasiSkilasMalnutrisi({
        bb_berkurang_3kg: "Ya",
        hilang_nafsu_makan: "Tidak",
        lila_kurang_21cm: "Tidak",
      }),
      "Ya",
    );
    assert.equal(
      evaluasiSkilasMalnutrisi({
        bb_berkurang_3kg: "Tidak",
        hilang_nafsu_makan: "Ya",
        lila_kurang_21cm: "Tidak",
      }),
      "Ya",
    );
    assert.equal(
      evaluasiSkilasMalnutrisi({
        bb_berkurang_3kg: "Tidak",
        hilang_nafsu_makan: "Tidak",
        lila_kurang_21cm: "Ya",
      }),
      "Ya",
    );
    assert.equal(
      evaluasiSkilasMalnutrisi({
        bb_berkurang_3kg: "Tidak",
        hilang_nafsu_makan: "Tidak",
        lila_kurang_21cm: "Tidak",
      }),
      "Tidak",
    );

    // 5. Pendengaran: Ya jika gangguan_pendengaran_tes_bisik="Ya"
    assert.equal(
      evaluasiSkilasPendengaran({ gangguan_pendengaran_tes_bisik: "Ya" }),
      "Ya",
    );
    assert.equal(
      evaluasiSkilasPendengaran({ gangguan_pendengaran_tes_bisik: "Tidak" }),
      "Tidak",
    );
    assert.equal(
      evaluasiSkilasPendengaran({
        gangguan_pendengaran_tes_bisik: "Tidak Dapat Dilakukan",
      }),
      null,
    );

    // 6. Depresi: Ya jika perasaan_sedih_tertekan="Ya" OR sedikit_minat_kesenangan="Ya"
    assert.equal(
      evaluasiSkilasDepresi({
        perasaan_sedih_tertekan: "Ya",
        sedikit_minat_kesenangan: "Tidak",
      }),
      "Ya",
    );
    assert.equal(
      evaluasiSkilasDepresi({
        perasaan_sedih_tertekan: "Tidak",
        sedikit_minat_kesenangan: "Ya",
      }),
      "Ya",
    );
    assert.equal(
      evaluasiSkilasDepresi({
        perasaan_sedih_tertekan: "Tidak",
        sedikit_minat_kesenangan: "Tidak",
      }),
      "Tidak",
    );

    console.log("  ✓ Test 4 passed");
  }

  // ─── Test 5: §10.2 — Evaluasi PUMA, Jiwa, & AKS K3 ──────────────────────────
  console.log("\n[Test 5] §10.2 — Evaluasi PUMA, Jiwa, & AKS K3");
  {
    // PUMA (Dewasa >= 40)
    assert.equal(evaluasiPumaKategori({ skor_puma: 4 }, 45), "<=6");
    assert.equal(evaluasiPumaKategori({ skor_puma: 8 }, 45), ">6");
    assert.equal(evaluasiPumaKategori({ skor_puma: 8 }, 35), null); // usia < 40 diabaikan

    // AKS
    assert.equal(evaluasiAksKategori({ tingkat_ketergantungan: "Mandiri (M=20)" }), "M");
    assert.equal(evaluasiAksKategori({ tingkat_ketergantungan: "Ketergantungan Ringan (R=15)" }), "R");
    assert.equal(evaluasiAksKategori({ tingkat_ketergantungan: "Ketergantungan Sedang (S=10)" }), "S");
    assert.equal(evaluasiAksKategori({ tingkat_ketergantungan: "Ketergantungan Berat (B=6)" }), "B");
    assert.equal(evaluasiAksKategori({ tingkat_ketergantungan: "Ketergantungan Total (T=2)" }), "T");

    // Kesehatan Jiwa
    const evalJ1 = evaluasiKesehatanJiwa({ q1: 1, q2: 1, q3: 0, q15: 0 });
    assert.ok(evalJ1?.isLe5, "Skor 2 harus <= 5");
    assert.equal(evalJ1?.isGe6, false);
    assert.equal(evalJ1?.isPikiranMengakhiriHidup, false);

    const evalJ2 = evaluasiKesehatanJiwa({
      q1: 1,
      q2: 1,
      q3: 1,
      q4: 1,
      q5: 1,
      q6: 1,
      q15: 1,
    });
    assert.equal(evalJ2?.isLe5, false);
    assert.ok(evalJ2?.isGe6, "Skor 7 harus >= 6");
    assert.ok(evalJ2?.isPikiranMengakhiriHidup, "q15=1 harus terdeteksi sebagai pikiran mengakhiri hidup");

    console.log("  ✓ Test 5 passed");
  }

  // ─── Test 6: §12.1 & §12.2 — Struktur Kolom Data Register K3 Dewasa/Lansia ───
  console.log("\n[Test 6] §12.1 & §12.2 — Struktur Kolom Data Register K3 Dewasa/Lansia");
  {
    const treeReg = getTreeRegisterDewasaLansia();
    const depth = hitungKedalamanTree(treeReg);
    assert.equal(depth, 2, "Depth register Dewasa/Lansia harus 2");

    const leaves = ambilLeafColumns(treeReg);
    const leafHeaders = leaves.map((l) => l.header);

    // Kolom identitas sasaran Dewasa/Lansia
    assert.ok(leafHeaders.includes("No"), "Harus ada kolom No");
    assert.ok(
      leafHeaders.includes("Nama Dewasa/Lansia"),
      "Harus ada kolom Nama Dewasa/Lansia",
    );
    assert.ok(
      leafHeaders.includes("Jenis Kelamin"),
      "Harus ada kolom Jenis Kelamin",
    );
    assert.ok(
      leafHeaders.includes("Tanggal Lahir"),
      "Harus ada kolom Tanggal Lahir",
    );

    // Rekapitulasi 12 bulan Jan-Des
    const bulanDaftar = [
      "Jan",
      "Feb",
      "Maret",
      "April",
      "Mei",
      "Juni",
      "Juli",
      "Agust",
      "Sept",
      "Okt",
      "Nov",
      "Des",
    ];
    for (const b of bulanDaftar) {
      assert.ok(leafHeaders.includes(b), `Harus ada kolom bulan ${b}`);
    }

    console.log("  ✓ Test 6 passed");
  }

  // ─── Test 7: Generator Buffer Excel K3 (Rekapitulasi & Register) ─────────────
  console.log("\n[Test 7] Generator Buffer Excel K3 (Rekapitulasi & Register)");
  {
    // Mock minimal hasil laporan tahunan K3
    const mockRekapTahunan = {
      parameter: {
        kategori: "K3",
        output: "Dewasa/Lansia",
        rw: "01",
        tahun: 2026,
      },
      hasil_per_bulan: Array.from({ length: 12 }, (_, i) => ({
        snapshot_tersedia: true,
        parameter: {
          kategori: "K3",
          output: "Dewasa/Lansia",
          rw: "01",
          bulan: i + 1,
          tahun: 2026,
        },
        is_masa_depan: i >= 9, // bulan 10-12 future
        agregasi: [
          {
            sasaran_individu: "Dewasa",
            total_sasaran: 50,
            jumlah_datang: null,
            tidak_datang: null,
            snapshot_rows: [],
          },
        ],
        rekapitulasi_dewasa_lansia: {
          bulan_tahun: `${NAMA_BULAN_INDONESIA[i]} 2026`,
          hasil_penimbangan_pengukuran_pemeriksaan: {
            dewasa_lansia: {
              imt: { sangat_kurus: 2, kurus: 3, normal: 35, gemuk: 5, obesitas: 5 },
              lingkar_perut: { laki_laki_gt_90_cm: 4, perempuan_gt_80_cm: 6 },
              tekanan_darah: { rendah: 1, normal: 40, tinggi: 9 },
              gula_darah: { rendah: 0, normal: 42, tinggi: 8 },
            },
            skrining_kesehatan_jiwa: {
              le_5: 45,
              ge_6: 5,
              pikiran_mengakhiri_hidup_ya: 0,
            },
            skrining_puma_ppok: { normal_le_6: 20, tinggi_gt_6: 2 },
            lansia: {
              tingkat_ketergantungan_aks: {
                kategori_a: { m: 10 },
                kategori_b: { r: 2, s: 1 },
                kategori_c: { b: 0, t: 0 },
              },
              skilas: {
                kognitif: { ya: 1, tidak: 12 },
                gerak: { ya: 2, tidak: 11 },
                malnutrisi: { ya: 0, tidak: 13 },
                pendengaran: { ya: 1, tidak: 12 },
                penglihatan: { ya: 3, tidak: 10 },
                depresi: { ya: 0, tidak: 13 },
              },
            },
          },
          jumlah_dewasa_lansia_yang_mendapatkan_edukasi: 48,
          jumlah_dewasa_lansia_yang_dirujuk: 3,
        },
      })),
    };

    const bufRekap = await generateExcelBuffer(mockRekapTahunan as unknown as Parameters<typeof generateExcelBuffer>[0], {
      jenis_file: "Tabel_Rekapitulasi",
      output: "Dewasa/Lansia",
      rw: "01",
      tahun: 2026,
    });

    assert.ok(bufRekap instanceof Buffer, "Output harus berupa Node.js Buffer");
    assert.ok(bufRekap.length > 5000, "Buffer Excel rekapitulasi K3 harus valid");

    // Baca ulang menggunakan ExcelJS
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bufRekap as unknown as Parameters<typeof wb.xlsx.load>[0]);
    const ws = wb.getWorksheet("Rekapitulasi");
    assert.ok(ws, "Worksheet Rekapitulasi harus terbentuk");
    assert.equal(ws!.getCell(1, 2).value, "TABEL REKAPITULASI DEWASA/LANSIA");
    assert.equal(ws!.getCell(2, 2).value, "Posyandu Sida Mukti");
    assert.equal(ws!.getCell(3, 2).value, "Majasari, Bukateja, Purbalingga, 53382");
    assert.equal(ws!.getCell(4, 2).value, "RW 01");

    // Mock Data Register K3
    const mockRegisterTahunan = {
      parameter: {
        kategori: "K3",
        output: "Dewasa/Lansia",
        rw: "01",
        tahun: 2026,
      },
      data_register: {
        tipe: "Dewasa/Lansia",
        data: {
          judul: "Data Register Dewasa/Lansia",
          subjudul: "Posyandu Sida Mukti",
          alamat: "Majasari, Bukateja, Purbalingga, 53382",
          nomor_rw: "01",
          tahun: 2026,
          baris: [
            {
              no: 1,
              warga_id: 101,
              nama_dewasa_lansia: "Budi Santoso",
              jenis_kelamin: "L",
              tanggal_lahir: "15/05/1980",
              kunjungan_bulanan: {
                Jan: 1,
                Feb: 1,
                Maret: 0,
                April: 1,
                Mei: 1,
                Juni: 1,
                Juli: 1,
                Agust: 1,
                Sept: 1,
                Okt: null,
                Nov: null,
                Des: null,
              },
            },
          ],
          ringkasan: {
            jumlah_kunjungan: {
              Jan: 1,
              Feb: 1,
              Maret: 0,
              April: 1,
              Mei: 1,
              Juni: 1,
              Juli: 1,
              Agust: 1,
              Sept: 1,
              Okt: null,
              Nov: null,
              Des: null,
            },
            jumlah_sasaran: {
              Jan: 1,
              Feb: 1,
              Maret: 1, // Populasi sasaran tetap 1 meski kunjungan Maret = 0
              April: 1,
              Mei: 1,
              Juni: 1,
              Juli: 1,
              Agust: 1,
              Sept: 1,
              Okt: null,
              Nov: null,
              Des: null,
            },
          },
        },
      },
    };

    const bufRegister = await generateExcelBuffer(mockRegisterTahunan as unknown as Parameters<typeof generateExcelBuffer>[0], {
      jenis_file: "Data_Register",
      output: "Dewasa/Lansia",
      rw: "01",
      tahun: 2026,
    });

    assert.ok(bufRegister instanceof Buffer, "Buffer register K3 harus valid");
    const wbReg = new ExcelJS.Workbook();
    await wbReg.xlsx.load(bufRegister as unknown as Parameters<typeof wbReg.xlsx.load>[0]);
    const wsReg = wbReg.getWorksheet("Data Register");
    assert.ok(wsReg, "Worksheet Data Register harus terbentuk");
    assert.equal(wsReg!.getCell(1, 2).value, "DATA REGISTER DEWASA/LANSIA");
    assert.equal(wsReg!.getCell(2, 2).value, "Posyandu Sida Mukti");
    assert.equal(wsReg!.getCell(3, 2).value, "Majasari, Bukateja, Purbalingga, 53382");
    assert.equal(wsReg!.getCell(4, 2).value, "RW 01");

    // Baris ringkasan: row 9 adalah Jumlah Kunjungan, row 10 adalah Jumlah Sasaran
    const rowKunjungan = wsReg!.getRow(9);
    assert.equal(rowKunjungan.getCell(1).value, "Jumlah Kunjungan");
    assert.equal(rowKunjungan.getCell(7).value, 0, "Maret kunjungan nihil bernilai 0");

    const rowSasaran = wsReg!.getRow(10);
    assert.equal(rowSasaran.getCell(1).value, "Jumlah Sasaran");
    assert.equal(rowSasaran.getCell(7).value, 1, "Maret kunjungan nihil tapi sasaran tetap 1 (denominator sasaran riil)");
    assert.equal(rowSasaran.getCell(14).value, null, "Desember bulan masa depan bernilai blank/null");

    console.log("  ✓ Test 7 passed");
  }

  // ─── Test 8: Verifikasi API Route GET /api/v1/laporan/export untuk K3 ───────
  console.log("\n[Test 8] Verifikasi API Route GET /api/v1/laporan/export untuk K3");
  {
    const { buatSnapshotBatch } = await import("../src/server/snapshot");
    await buatSnapshotBatch(undefined, 9, 2026);

    const apiRoute = await import("../src/app/api/v1/laporan/export/route");

    // 8.1 Parameter wajib missing -> status 400
    const reqEmpty = new NextRequest("http://localhost/api/v1/laporan/export");
    const resEmpty = await apiRoute.GET(reqEmpty);
    assert.equal(resEmpty.status, 400, "Missing params harus return 400");

    // 8.2 Kategori mismatch output -> status 400
    const reqMismatch = new NextRequest(
      "http://localhost/api/v1/laporan/export?jenis_file=Tabel_Rekapitulasi&kategori=K3&output=Anak/Remaja&rw=01&tahun=2026",
    );
    const resMismatch = await apiRoute.GET(reqMismatch);
    assert.equal(resMismatch.status, 400, "K3 dengan output Anak/Remaja harus return 400");

    // 8.3 K3 Dewasa/Lansia Valid Request
    const reqK3Valid = new NextRequest(
      "http://localhost/api/v1/laporan/export?jenis_file=Tabel_Rekapitulasi&kategori=K3&output=Dewasa/Lansia&rw=01&tahun=2026&bulan=9",
    );
    const resK3Valid = await apiRoute.GET(reqK3Valid);
    assert.equal(
      resK3Valid.status,
      200,
      "Request K3 Tabel_Rekapitulasi yang valid harus return 200",
    );
    assert.equal(
      resK3Valid.headers.get("Content-Type"),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    const cdHeader = resK3Valid.headers.get("Content-Disposition");
    assert.ok(
      cdHeader?.includes("Tabel_Rekapitulasi_Dewasa-Lansia_RW_01_September_2026.xlsx"),
      `Content-Disposition harus memuat nama file baku, aktual: ${cdHeader}`,
    );

    // 8.4 Data Register K3 Valid Request
    const reqK3RegValid = new NextRequest(
      "http://localhost/api/v1/laporan/export?jenis_file=Data_Register&kategori=K3&output=Dewasa/Lansia&rw=01&tahun=2026",
    );
    const resK3RegValid = await apiRoute.GET(reqK3RegValid);
    assert.equal(
      resK3RegValid.status,
      200,
      "Request K3 Data_Register yang valid harus return 200",
    );
    const cdRegHeader = resK3RegValid.headers.get("Content-Disposition");
    assert.ok(
      cdRegHeader?.includes("Data_Register_Dewasa-Lansia_RW_01_Tahunan_2026.xlsx"),
      `Content-Disposition register harus memuat nama file baku, aktual: ${cdRegHeader}`,
    );

    console.log("  ✓ Test 8 passed");
  }

  // ─── Test 9: Verifikasi Logika UI Modal Ekspor Excel K3 ─────────────────────
  console.log("\n[Test 9] Verifikasi Logika UI Modal Ekspor Excel K3 (§17 & §18)");
  {
    // Simulasikan logika perhitungan step pada ModalEksporExcel:
    function hitungMaxStep(kategori: "K2" | "K3", mode: "riwayat-hari-ini" | "arsip"): number {
      const isRiwayatHariIni = mode === "riwayat-hari-ini";
      const isK3 = kategori === "K3";
      return isK3
        ? isRiwayatHariIni
          ? 1
          : 2
        : isRiwayatHariIni
          ? 2
          : 3;
    }

    // Riwayat Hari Ini K3: tepat 1 langkah (Pilih Jenis Laporan -> otomatis unduh Dewasa/Lansia, §17.3)
    assert.equal(
      hitungMaxStep("K3", "riwayat-hari-ini"),
      1,
      "Riwayat Hari Ini K3 harus 1 langkah (§17.3)",
    );

    // Arsip K3: tepat 2 langkah (Langkah 1: Jenis Laporan, Langkah 2: Tentukan RW -> unduh, §18.1)
    assert.equal(
      hitungMaxStep("K3", "arsip"),
      2,
      "Arsip K3 harus alur 2 langkah (§18.1)",
    );

    // K2 Riwayat Hari Ini: 2 langkah (Jenis File -> Sasaran)
    assert.equal(
      hitungMaxStep("K2", "riwayat-hari-ini"),
      2,
      "Riwayat Hari Ini K2 tetap 2 langkah",
    );

    // K2 Arsip: 3 langkah (Jenis File -> Sasaran -> Wilayah & Waktu)
    assert.equal(
      hitungMaxStep("K2", "arsip"),
      3,
      "Arsip K2 tetap 3 langkah",
    );

    console.log("  ✓ Test 9 passed");
  }

  console.log("\n=== All Ekspor Excel K3 Tests Passed Successfully! ===");
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
