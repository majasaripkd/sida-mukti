// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import assert from "node:assert/strict";
import type {
  SnapshotPeriodeRow,
  HasilEngineLaporan,
} from "../src/server/laporan";

async function run() {
  const {
    hitungRekapitulasiDewasaLansia,
    evaluasiSkilasKognitif,
    evaluasiSkilasGerak,
    evaluasiSkilasPenglihatan,
    evaluasiSkilasMalnutrisi,
    evaluasiSkilasPendengaran,
    evaluasiSkilasDepresi,
    evaluasiAksKategori,
    evaluasiPumaKategori,
    evaluasiKesehatanJiwa,
    resolveNilaiNumerik,
    _buildLaporanPeriodeInTx,
    NAMA_OUTPUT_LAPORAN,
  } = await import("../src/server/laporan");

  console.log("=== Running Tests: Engine Laporan Fase 3 K3 (§10.1–§10.3) ===");

  const refPast = { bulan: 5, tahun: 2026 }; // Mei 2026
  const refFuture = { bulan: 12, tahun: 2099 }; // Masa depan

  // ──────────────────────────────────────────────────────────────────────────
  // Test Suite 1: §10.3 Server-Side Mapping Form SKILAS (Unit Functions)
  // ──────────────────────────────────────────────────────────────────────────
  console.log("Test 1: §10.3 Mapping Server-Side Payload JSONB Form SKILAS");

  // 1. Kognitif:
  // - Ya jika owt = "Tidak" atau mkk = "Tidak"
  // - Tidak jika owt = "Ya" dan mkk = "Ya"
  // - Netral jika "Tidak Dapat Dilakukan"
  // - Null jika data tidak lengkap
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
    null,
  );
  assert.equal(
    evaluasiSkilasKognitif({
      orientasi_waktu_tempat: "Ya",
      // missing mengulang_ketiga_kata
    }),
    null,
  );

  // 2. Gerak:
  // - Ya jika tes_berdiri_kursi = "Tidak"
  // - Tidak jika tes_berdiri_kursi = "Ya"
  // - Null jika tidak lengkap
  assert.equal(evaluasiSkilasGerak({ tes_berdiri_kursi: "Tidak" }), "Ya");
  assert.equal(evaluasiSkilasGerak({ tes_berdiri_kursi: "Ya" }), "Tidak");
  assert.equal(evaluasiSkilasGerak({ tes_berdiri_kursi: null }), null);

  // 3. Penglihatan:
  // - Ya jika tes_melihat = "Tidak" atau masalah_pada_mata = "Ya"
  // - Tidak jika tes_melihat = "Ya" dan masalah_pada_mata = "Tidak"
  // - Null jika tidak lengkap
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
  assert.equal(evaluasiSkilasPenglihatan({ tes_melihat: "Ya" }), null);

  // 4. Malnutrisi:
  // - Ya jika bb_berkurang_3kg = "Ya" atau hilang_nafsu_makan = "Ya" atau lila_kurang_21cm = "Ya"
  // - Tidak jika semua "Tidak"
  // - Null jika tidak lengkap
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
  assert.equal(
    evaluasiSkilasMalnutrisi({
      bb_berkurang_3kg: "Tidak",
      hilang_nafsu_makan: "Tidak",
    }),
    null,
  );

  // 5. Pendengaran:
  // - Ya jika gangguan_pendengaran_tes_bisik = "Ya"
  // - Tidak jika gangguan_pendengaran_tes_bisik = "Tidak"
  // - Netral jika "Tidak Dapat Dilakukan"
  // - Null jika tidak lengkap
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
  assert.equal(evaluasiSkilasPendengaran({}), null);

  // 6. Depresi:
  // - Ya jika perasaan_sedih_tertekan = "Ya" atau sedikit_minat_kesenangan = "Ya"
  // - Tidak jika keduanya "Tidak"
  // - Null jika tidak lengkap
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
  assert.equal(evaluasiSkilasDepresi({ perasaan_sedih_tertekan: "Tidak" }), null);

  console.log("  ✓ Test 1 passed");

  // ──────────────────────────────────────────────────────────────────────────
  // Test Suite 2: §10.2 AKS, PUMA, Kesehatan Jiwa Helpers
  // ──────────────────────────────────────────────────────────────────────────
  console.log("Test 2: §10.2 AKS, PUMA, Kesehatan Jiwa Helpers");

  // AKS
  assert.equal(evaluasiAksKategori({ tingkat_ketergantungan: "Mandiri (M=20)" }), "M");
  assert.equal(evaluasiAksKategori({ tingkat_ketergantungan: "Ringan (R=12-19)" }), "R");
  assert.equal(evaluasiAksKategori({ tingkat_ketergantungan: "Sedang (S=9-11)" }), "S");
  assert.equal(evaluasiAksKategori({ tingkat_ketergantungan: "Berat (B=5-8)" }), "B");
  assert.equal(evaluasiAksKategori({ tingkat_ketergantungan: "Total (T=0-4)" }), "T");

  // PUMA (usia >= 40)
  assert.equal(evaluasiPumaKategori({ skor_puma: 5 }, 45), "<=6");
  assert.equal(evaluasiPumaKategori({ skor_puma: 6 }, 45), "<=6");
  assert.equal(evaluasiPumaKategori({ skor_puma: 7 }, 45), ">6");
  assert.equal(evaluasiPumaKategori({ skor_puma: 7 }, 35), null); // Usia < 40 diabaikan

  // Kesehatan Jiwa
  const jiwa1 = evaluasiKesehatanJiwa({ q1: 1, q2: 1, q3: 0, q15: 0 });
  assert.equal(jiwa1?.isLe5, true);
  assert.equal(jiwa1?.isGe6, false);
  assert.equal(jiwa1?.isPikiranMengakhiriHidup, false);

  const jiwaKritis = evaluasiKesehatanJiwa({ q1: 1, q2: 1, q15: 1 });
  assert.equal(jiwaKritis?.isLe5, true);
  assert.equal(jiwaKritis?.isGe6, false);
  assert.equal(jiwaKritis?.isPikiranMengakhiriHidup, true);

  const jiwaTinggi = evaluasiKesehatanJiwa({
    q1: 1,
    q2: 1,
    q3: 1,
    q4: 1,
    q5: 1,
    q6: 1,
    q15: 0,
  });
  assert.equal(jiwaTinggi?.isLe5, false);
  assert.equal(jiwaTinggi?.isGe6, true);
  assert.equal(jiwaTinggi?.isPikiranMengakhiriHidup, false);

  console.log("  ✓ Test 2 passed");

  // ──────────────────────────────────────────────────────────────────────────
  // Test Suite 3: §10.1 & §10.2 Agregasi Lengkap Rekapitulasi Dewasa/Lansia
  // ──────────────────────────────────────────────────────────────────────────
  console.log("Test 3: §10.1 & §10.2 Agregasi Rekapitulasi Dewasa/Lansia");

  const snapshotDewasaLansia: SnapshotPeriodeRow[] = [
    // Warga 1: Dewasa, Pria, Usia 45 (Lahir 1981-05-01), IMT Sangat Kurus, LP 95 (>90), TD Tinggi, GD Normal, PUMA Tinggi (>6), Jiwa <=5, Edukasi Ya, Rujuk Ya
    {
      warga_id: 201,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Dewasa",
      status_medis_snapshot: "Tidak Hamil",
      rt_rw_snapshot: "02",
      nama_snapshot: "Budi Dewasa Pria 45",
      jenis_kelamin_snapshot: "L",
      tanggal_lahir_snapshot: new Date("1981-05-01"),
      no_kk_snapshot: "33030201",
      nama_pasangan_snapshot: "Istri 1",
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: null,
    },
    // Warga 2: Dewasa, Wanita, Usia 35 (Lahir 1991-05-01), IMT Normal, LP 85 (>80), TD Normal, GD Tinggi, PUMA null (usia < 40), Jiwa >=6 + Pikiran Bunuh Diri, Edukasi Tidak, Rujuk Ya
    {
      warga_id: 202,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Dewasa",
      status_medis_snapshot: "Tidak Hamil",
      rt_rw_snapshot: "02",
      nama_snapshot: "Siti Dewasa Wanita 35",
      jenis_kelamin_snapshot: "P",
      tanggal_lahir_snapshot: new Date("1991-05-01"),
      no_kk_snapshot: "33030202",
      nama_pasangan_snapshot: "Suami 2",
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: null,
    },
    // Warga 3: Lansia, Pria, Usia 65 (Lahir 1961-05-01), IMT Obesitas, LP 88 (<=90), TD Rendah, GD Rendah, PUMA Normal (<=6), AKS Mandiri (M), SKILAS Bermasalah semua, Edukasi Ya, Rujuk Tidak
    {
      warga_id: 203,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Lansia",
      status_medis_snapshot: "Tidak Hamil",
      rt_rw_snapshot: "02",
      nama_snapshot: "Haji Ahmad Lansia 65",
      jenis_kelamin_snapshot: "L",
      tanggal_lahir_snapshot: new Date("1961-05-01"),
      no_kk_snapshot: "33030203",
      nama_pasangan_snapshot: "Istri 3",
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: null,
    },
    // Warga 4: Lansia, Wanita, Usia 70 (Lahir 1956-05-01), IMT Gemuk, LP 75 (<=80), TD Normal, GD Normal, PUMA Normal (<=6), AKS Kategori B (Sedang), SKILAS Normal semua, Edukasi Ya, Rujuk Tidak
    {
      warga_id: 204,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Lansia",
      status_medis_snapshot: "Tidak Hamil",
      rt_rw_snapshot: "02",
      nama_snapshot: "Mbah Minah Lansia 70",
      jenis_kelamin_snapshot: "P",
      tanggal_lahir_snapshot: new Date("1956-05-01"),
      no_kk_snapshot: "33030204",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: null,
    },
    // Warga 5: Lansia, Pria, Usia 80 (Lahir 1946-05-01), IMT Kurus, LP 70, TD Rendah, GD Rendah, AKS Total (T), SKILAS dengan Pendengaran Tidak Dapat Dilakukan (netral), Edukasi Tidak, Rujuk Ya
    {
      warga_id: 205,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Lansia",
      status_medis_snapshot: "Tidak Hamil",
      rt_rw_snapshot: "02",
      nama_snapshot: "Kakek Somad Lansia 80",
      jenis_kelamin_snapshot: "L",
      tanggal_lahir_snapshot: new Date("1946-05-01"),
      no_kk_snapshot: "33030205",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: null,
    },
  ];

  const hasilSkriningList = [
    // Warga 1 (Dewasa Pria 45): Form Dewasa/Lansia & Form KJ
    {
      id: 1,
      warga_id: 201,
      riwayat_pendaftaran_id: 10,
      tanggal_kunjungan: new Date("2026-05-10"),
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: {
        imt_klasifikasi: "Sangat Kurus (SK)",
        lingkar_perut: 95,
        tekanan_darah: "Tinggi (T)",
        gula_darah: "Normal (N)",
        skor_puma: 8,
        puma_kategori: ">6",
        edukasi: "Ya",
        rujuk: "Ya",
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: false,
    },
    {
      id: 2,
      warga_id: 201,
      riwayat_pendaftaran_id: 10,
      tanggal_kunjungan: new Date("2026-05-10"),
      kategori_form_skrining: "Form Kesehatan Jiwa",
      payload_jawaban: {
        q1: 1,
        q2: 1,
        q3: 1,
        q15: 0,
      }, // total 3 (<=5)
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },

    // Warga 2 (Dewasa Wanita 35): Form Dewasa/Lansia & Form KJ
    {
      id: 3,
      warga_id: 202,
      riwayat_pendaftaran_id: 11,
      tanggal_kunjungan: new Date("2026-05-12"),
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: {
        imt_klasifikasi: "Normal (N)",
        lingkar_perut: 85,
        tekanan_darah: "Normal (N)",
        gula_darah: "Tinggi (T)",
        // usia 35 -> PUMA disable
        edukasi: "Tidak",
        rujuk: "Ya",
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: false,
    },
    {
      id: 4,
      warga_id: 202,
      riwayat_pendaftaran_id: 11,
      tanggal_kunjungan: new Date("2026-05-12"),
      kategori_form_skrining: "Form Kesehatan Jiwa",
      payload_jawaban: {
        q1: 1,
        q2: 1,
        q3: 1,
        q4: 1,
        q5: 1,
        q6: 1,
        q15: 1,
      }, // total 7 (>=6) and q15=1
      kesimpulan_rujukan: true,
      indikator_tbc_positif: false,
    },

    // Warga 3 (Lansia Pria 65): Form Dewasa/Lansia, Form AKS, Form SKILAS
    {
      id: 5,
      warga_id: 203,
      riwayat_pendaftaran_id: 12,
      tanggal_kunjungan: new Date("2026-05-15"),
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: {
        imt_klasifikasi: "Obesitas (O)",
        lingkar_perut: 88,
        tekanan_darah: "Rendah (R)",
        gula_darah: "Rendah (R)",
        skor_puma: 4,
        puma_kategori: "<=6",
        edukasi: "Ya",
        rujuk: "Tidak",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
    {
      id: 6,
      warga_id: 203,
      riwayat_pendaftaran_id: 12,
      tanggal_kunjungan: new Date("2026-05-15"),
      kategori_form_skrining: "Form AKS",
      payload_jawaban: {
        tingkat_ketergantungan: "Mandiri (M=20)",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
    {
      id: 7,
      warga_id: 203,
      riwayat_pendaftaran_id: 12,
      tanggal_kunjungan: new Date("2026-05-15"),
      kategori_form_skrining: "Form SKILAS",
      payload_jawaban: {
        orientasi_waktu_tempat: "Tidak",
        mengulang_ketiga_kata: "Ya", // Kognitif -> Ya
        tes_berdiri_kursi: "Tidak", // Gerak -> Ya
        tes_melihat: "Tidak",
        masalah_pada_mata: "Tidak", // Penglihatan -> Ya
        bb_berkurang_3kg: "Ya",
        hilang_nafsu_makan: "Tidak",
        lila_kurang_21cm: "Tidak", // Malnutrisi -> Ya
        gangguan_pendengaran_tes_bisik: "Ya", // Pendengaran -> Ya
        perasaan_sedih_tertekan: "Ya",
        sedikit_minat_kesenangan: "Tidak", // Depresi -> Ya
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: false,
    },

    // Warga 4 (Lansia Wanita 70): Form Dewasa/Lansia, Form AKS, Form SKILAS
    {
      id: 8,
      warga_id: 204,
      riwayat_pendaftaran_id: 13,
      tanggal_kunjungan: new Date("2026-05-18"),
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: {
        imt_klasifikasi: "Gemuk (G)",
        lingkar_perut: 75,
        tekanan_darah: "Normal (N)",
        gula_darah: "Normal (N)",
        skor_puma: 5,
        puma_kategori: "<=6",
        edukasi: "Ya",
        rujuk: "Tidak",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
    {
      id: 9,
      warga_id: 204,
      riwayat_pendaftaran_id: 13,
      tanggal_kunjungan: new Date("2026-05-18"),
      kategori_form_skrining: "Form AKS",
      payload_jawaban: {
        tingkat_ketergantungan: "Sedang (S=9-11)",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
    {
      id: 10,
      warga_id: 204,
      riwayat_pendaftaran_id: 13,
      tanggal_kunjungan: new Date("2026-05-18"),
      kategori_form_skrining: "Form SKILAS",
      payload_jawaban: {
        orientasi_waktu_tempat: "Ya",
        mengulang_ketiga_kata: "Ya", // Kognitif -> Tidak
        tes_berdiri_kursi: "Ya", // Gerak -> Tidak
        tes_melihat: "Ya",
        masalah_pada_mata: "Tidak", // Penglihatan -> Tidak
        bb_berkurang_3kg: "Tidak",
        hilang_nafsu_makan: "Tidak",
        lila_kurang_21cm: "Tidak", // Malnutrisi -> Tidak
        gangguan_pendengaran_tes_bisik: "Tidak", // Pendengaran -> Tidak
        perasaan_sedih_tertekan: "Tidak",
        sedikit_minat_kesenangan: "Tidak", // Depresi -> Tidak
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },

    // Warga 5 (Lansia Pria 80): Form Dewasa/Lansia, Form AKS, Form SKILAS
    {
      id: 11,
      warga_id: 205,
      riwayat_pendaftaran_id: 14,
      tanggal_kunjungan: new Date("2026-05-20"),
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: {
        imt_klasifikasi: "Kurus (K)",
        lingkar_perut: 70,
        tekanan_darah: "Rendah (R)",
        gula_darah: "Rendah (R)",
        edukasi: "Tidak",
        rujuk: "Ya",
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: false,
    },
    {
      id: 12,
      warga_id: 205,
      riwayat_pendaftaran_id: 14,
      tanggal_kunjungan: new Date("2026-05-20"),
      kategori_form_skrining: "Form AKS",
      payload_jawaban: {
        tingkat_ketergantungan: "Total (T=0-4)",
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: false,
    },
    {
      id: 13,
      warga_id: 205,
      riwayat_pendaftaran_id: 14,
      tanggal_kunjungan: new Date("2026-05-20"),
      kategori_form_skrining: "Form SKILAS",
      payload_jawaban: {
        orientasi_waktu_tempat: "Ya",
        mengulang_ketiga_kata: "Ya", // Kognitif -> Tidak
        tes_berdiri_kursi: "Ya", // Gerak -> Tidak
        tes_melihat: "Ya",
        masalah_pada_mata: "Tidak", // Penglihatan -> Tidak
        bb_berkurang_3kg: "Tidak",
        hilang_nafsu_makan: "Tidak",
        lila_kurang_21cm: "Tidak", // Malnutrisi -> Tidak
        gangguan_pendengaran_tes_bisik: "Tidak Dapat Dilakukan", // Netral! (neither Ya nor Tidak)
        perasaan_sedih_tertekan: "Tidak",
        sedikit_minat_kesenangan: "Tidak", // Depresi -> Tidak
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  ];

  // Shared Component K2: Warga 301 (Ibu Hamil usia 25) mengisi Form KJ pada bulan Mei 2026
  const sharedKjHasilSkriningList = [
    {
      id: 101,
      warga_id: 301,
      riwayat_pendaftaran_id: 50,
      tanggal_kunjungan: new Date("2026-05-14"),
      kategori_form_skrining: "Form Kesehatan Jiwa",
      payload_jawaban: {
        q1: 1,
        q2: 1,
        q3: 0,
        q15: 1, // <=5 tapi pikiran mengakhiri hidup = 1
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: false,
    },
  ];

  const rekapK3 = hitungRekapitulasiDewasaLansia(
    snapshotDewasaLansia,
    hasilSkriningList,
    refPast.bulan,
    refPast.tahun,
    sharedKjHasilSkriningList,
  );

  // Assert Bulan dan Tahun
  assert.equal(rekapK3.bulan_tahun, "Mei 2026");

  // 1. IMT
  const imt = rekapK3.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.imt;
  assert.equal(resolveNilaiNumerik(imt.sangat_kurus), 1); // Warga 1
  assert.equal(resolveNilaiNumerik(imt.kurus), 1); // Warga 5
  assert.equal(resolveNilaiNumerik(imt.normal), 1); // Warga 2
  assert.equal(resolveNilaiNumerik(imt.gemuk), 1); // Warga 4
  assert.equal(resolveNilaiNumerik(imt.obesitas), 1); // Warga 3

  // 2. Lingkar Perut
  const lp =
    rekapK3.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.lingkar_perut;
  assert.equal(resolveNilaiNumerik(lp.laki_laki_gt_90_cm), 1); // Warga 1 (LP 95, Pria)
  assert.equal(resolveNilaiNumerik(lp.perempuan_gt_80_cm), 1); // Warga 2 (LP 85, Wanita)

  // 3. Tekanan Darah
  const td =
    rekapK3.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.tekanan_darah;
  assert.equal(resolveNilaiNumerik(td.rendah), 2); // Warga 3, Warga 5
  assert.equal(resolveNilaiNumerik(td.normal), 2); // Warga 2, Warga 4
  assert.equal(resolveNilaiNumerik(td.tinggi), 1); // Warga 1

  // 4. Gula Darah
  const gd =
    rekapK3.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.gula_darah;
  assert.equal(resolveNilaiNumerik(gd.rendah), 2); // Warga 3, Warga 5
  assert.equal(resolveNilaiNumerik(gd.normal), 2); // Warga 1, Warga 4
  assert.equal(resolveNilaiNumerik(gd.tinggi), 1); // Warga 2

  // 5. Skrining Kesehatan Jiwa (Termasuk shared component K2!)
  // Warga 1 (<=5), Warga 2 (>=6, q15=1), Shared Warga 301 (<=5, q15=1)
  const kj =
    rekapK3.hasil_penimbangan_pengukuran_pemeriksaan.skrining_kesehatan_jiwa;
  assert.equal(resolveNilaiNumerik(kj.le_5), 2); // Warga 1 + Warga 301
  assert.equal(resolveNilaiNumerik(kj.ge_6), 1); // Warga 2
  assert.equal(resolveNilaiNumerik(kj.pikiran_mengakhiri_hidup_ya), 2); // Warga 2 + Warga 301

  // 6. Skrining PUMA/PPOK (Dewasa >= 40 tahun)
  // Warga 1 (usia 45, >6), Warga 3 (usia 65, <=6), Warga 4 (usia 70, <=6). Warga 2 usia 35 diabaikan.
  const puma =
    rekapK3.hasil_penimbangan_pengukuran_pemeriksaan.skrining_puma_ppok;
  assert.equal(resolveNilaiNumerik(puma.normal_le_6), 2); // Warga 3 & 4
  assert.equal(resolveNilaiNumerik(puma.tinggi_gt_6), 1); // Warga 1

  // 7. Lansia (AKS & SKILAS)
  const aks =
    rekapK3.hasil_penimbangan_pengukuran_pemeriksaan.lansia
      .tingkat_ketergantungan_aks;
  assert.equal(resolveNilaiNumerik(aks.kategori_a.m), 1); // Warga 3
  assert.equal(resolveNilaiNumerik(aks.kategori_b.r), 0);
  assert.equal(resolveNilaiNumerik(aks.kategori_b.s), 1); // Warga 4
  assert.equal(resolveNilaiNumerik(aks.kategori_c.b), 0);
  assert.equal(resolveNilaiNumerik(aks.kategori_c.t), 1); // Warga 5

  const skilas =
    rekapK3.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas;
  // Kognitif
  assert.equal(resolveNilaiNumerik(skilas.kognitif.ya), 1); // Warga 3
  assert.equal(resolveNilaiNumerik(skilas.kognitif.tidak), 2); // Warga 4, 5
  // Gerak
  assert.equal(resolveNilaiNumerik(skilas.gerak.ya), 1); // Warga 3
  assert.equal(resolveNilaiNumerik(skilas.gerak.tidak), 2); // Warga 4, 5
  // Malnutrisi
  assert.equal(resolveNilaiNumerik(skilas.malnutrisi.ya), 1); // Warga 3
  assert.equal(resolveNilaiNumerik(skilas.malnutrisi.tidak), 2); // Warga 4, 5
  // Pendengaran: Warga 3 Ya, Warga 4 Tidak, Warga 5 Tidak Dapat Dilakukan (netral)
  assert.equal(resolveNilaiNumerik(skilas.pendengaran.ya), 1); // Warga 3
  assert.equal(resolveNilaiNumerik(skilas.pendengaran.tidak), 1); // Warga 4
  // Penglihatan
  assert.equal(resolveNilaiNumerik(skilas.penglihatan.ya), 1); // Warga 3
  assert.equal(resolveNilaiNumerik(skilas.penglihatan.tidak), 2); // Warga 4, 5
  // Depresi
  assert.equal(resolveNilaiNumerik(skilas.depresi.ya), 1); // Warga 3
  assert.equal(resolveNilaiNumerik(skilas.depresi.tidak), 2); // Warga 4, 5

  // 8. Edukasi dan Rujuk
  // Edukasi: Warga 1 (Ya), Warga 3 (Ya), Warga 4 (Ya) -> 3
  assert.equal(
    resolveNilaiNumerik(
      rekapK3.jumlah_dewasa_lansia_yang_mendapatkan_edukasi,
    ),
    3,
  );
  // Rujuk: murni berbasis pilihan chip kader (rujuk === "Ya")
  // Warga 1 (Ya), Warga 2 (Ya), Warga 3 (Tidak, meski SKILAS kesimpulan_rujukan=true), Warga 5 (Ya) -> 3
  assert.equal(
    resolveNilaiNumerik(rekapK3.jumlah_dewasa_lansia_yang_dirujuk),
    3,
  );

  console.log("  ✓ Test 3 passed");

  // ──────────────────────────────────────────────────────────────────────────
  // Test Suite 4: §16 & §6.2 Time-check Masa Depan (Nilai Blank)
  // ──────────────────────────────────────────────────────────────────────────
  console.log("Test 4: §16 & §6.2 Time-check Masa Depan (Nilai Blank)");

  const rekapMasaDepan = hitungRekapitulasiDewasaLansia(
    snapshotDewasaLansia,
    hasilSkriningList,
    refFuture.bulan,
    refFuture.tahun,
  );

  assert.equal(rekapMasaDepan.bulan_tahun, "Desember 2099");
  assert.equal(
    rekapMasaDepan.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.imt
      .normal.tipe,
    "blank",
  );
  assert.equal(
    rekapMasaDepan.hasil_penimbangan_pengukuran_pemeriksaan
      .skrining_kesehatan_jiwa.le_5.tipe,
    "blank",
  );
  assert.equal(
    rekapMasaDepan.hasil_penimbangan_pengukuran_pemeriksaan.skrining_puma_ppok
      .normal_le_6.tipe,
    "blank",
  );
  assert.equal(
    rekapMasaDepan.hasil_penimbangan_pengukuran_pemeriksaan.lansia
      .tingkat_ketergantungan_aks.kategori_a.m.tipe,
    "blank",
  );
  assert.equal(
    rekapMasaDepan.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas
      .kognitif.ya.tipe,
    "blank",
  );
  assert.equal(
    rekapMasaDepan.jumlah_dewasa_lansia_yang_mendapatkan_edukasi.tipe,
    "blank",
  );
  assert.equal(rekapMasaDepan.jumlah_dewasa_lansia_yang_dirujuk.tipe, "blank");

  console.log("  ✓ Test 4 passed");

  // ──────────────────────────────────────────────────────────────────────────
  // Test Suite 5: Integrasi Engine _buildLaporanPeriodeInTx (K3)
  // ──────────────────────────────────────────────────────────────────────────
  console.log("Test 5: Integrasi Engine _buildLaporanPeriodeInTx (K3)");

  const fakeTx = {
    snapshot_sasaran_bulanan: {
      count: async () => 2,
      findMany: async (args: { where?: { sasaran_individu_snapshot?: { in?: string[] } } }) => {
        // Shared component query
        if (
          args?.where?.sasaran_individu_snapshot?.in &&
          args.where.sasaran_individu_snapshot.in.includes("Ibu Hamil")
        ) {
          return [
            {
              warga_id: 301,
              tanggal_lahir_snapshot: new Date("2000-01-01"), // usia 26
            },
          ];
        }
        // Main query for Dewasa/Lansia
        return [
          {
            warga_id: 201,
            bulan_tahun: new Date("2026-05-01"),
            status_keaktifan_snapshot: "AKTIF",
            sasaran_individu_snapshot: "Dewasa",
            status_medis_snapshot: "Tidak Hamil",
            rt_rw_snapshot: "02",
            nama_snapshot: "Dewasa 1",
            jenis_kelamin_snapshot: "L",
            tanggal_lahir_snapshot: new Date("1981-05-01"),
            no_kk_snapshot: "33030201",
            nama_pasangan_snapshot: null,
            nama_ayah_snapshot: null,
            nama_ibu_snapshot: null,
          },
          {
            warga_id: 203,
            bulan_tahun: new Date("2026-05-01"),
            status_keaktifan_snapshot: "AKTIF",
            sasaran_individu_snapshot: "Lansia",
            status_medis_snapshot: "Tidak Hamil",
            rt_rw_snapshot: "02",
            nama_snapshot: "Lansia 1",
            jenis_kelamin_snapshot: "L",
            tanggal_lahir_snapshot: new Date("1961-05-01"),
            no_kk_snapshot: "33030203",
            nama_pasangan_snapshot: null,
            nama_ayah_snapshot: null,
            nama_ibu_snapshot: null,
          },
        ];
      },
    },
    riwayat_pendaftaran: {
      findMany: async () => [],
    },
    hasil_skrining: {
      findMany: async (args: { where: { kategori_form_skrining?: { in?: string[] } } }) => {
        if (args.where.kategori_form_skrining?.in?.includes("Form Kesehatan Jiwa")) {
          // shared KJ for 301
          return [
            {
              id: 101,
              warga_id: 301,
              riwayat_pendaftaran_id: 50,
              tanggal_kunjungan: new Date("2026-05-14"),
              kategori_form_skrining: "Form Kesehatan Jiwa",
              payload_jawaban: { q1: 1, q2: 1, q15: 1 },
              kesimpulan_rujukan: true,
              indikator_tbc_positif: false,
            },
          ];
        }
        return [
          {
            id: 1,
            warga_id: 201,
            riwayat_pendaftaran_id: 10,
            tanggal_kunjungan: new Date("2026-05-10"),
            kategori_form_skrining: "Form Dewasa/Lansia",
            payload_jawaban: {
              imt_klasifikasi: "Normal (N)",
              lingkar_perut: 85,
              tekanan_darah: "Normal (N)",
              gula_darah: "Normal (N)",
              edukasi: "Ya",
              rujuk: "Tidak",
            },
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
        ];
      },
    },
  };

  const res = await _buildLaporanPeriodeInTx(
    {
      kategori: "K3",
      output: NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA,
      rw: "02",
      bulan: 5,
      tahun: 2026,
    },
    fakeTx as unknown as Parameters<typeof _buildLaporanPeriodeInTx>[1],
  );

  assert.equal(res.snapshot_tersedia, true);
  if (res.snapshot_tersedia) {
    assert.ok(res.rekapitulasi_k3);
    assert.equal(res.rekapitulasi_k3.tipe, "Dewasa/Lansia");
    assert.ok(res.rekapitulasi_dewasa_lansia);

    // Total Sasaran pada agregasi hanya memuat Dewasa & Lansia (tidak memuat shared component K2)
    const totalSasaranCount = res.agregasi.reduce(
      (sum, a) => sum + a.total_sasaran,
      0,
    );
    assert.equal(totalSasaranCount, 2);

    // Datang/Tidak Datang tidak berlaku untuk Dewasa/Lansia (§5.1, §10.2)
    for (const a of res.agregasi) {
      assert.equal(a.jumlah_datang, null);
      assert.equal(a.tidak_datang, null);
    }

    // Namun hasil skrining jiwa memuat shared component K2 (warga 301 q15=1)
    const kj =
      res.rekapitulasi_dewasa_lansia.hasil_penimbangan_pengukuran_pemeriksaan
        .skrining_kesehatan_jiwa;
    assert.equal(resolveNilaiNumerik(kj.pikiran_mengakhiri_hidup_ya), 1);
    assert.equal(resolveNilaiNumerik(kj.le_5), 1);
  }

  console.log("  ✓ Test 5 passed");

  console.log("\n=== All Fase 3 K3 Tests Passed Successfully! ===");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
