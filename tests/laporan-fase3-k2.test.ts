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
  DataDatang,
  HasilEngineLaporan,
} from "../src/server/laporan";

async function run() {
  const {
    hitungRekapitulasiIbuHamilNifasMenyusui,
    hitungRekapitulasiBayiBalitaApras,
    hitungRekapitulasiAnakRemaja,
    resolveNilaiNumerik,
    resolveNilaiTeks,
    _buildLaporanPeriodeInTx,
    NAMA_OUTPUT_LAPORAN,
  } = await import("../src/server/laporan");

  console.log("=== Running Tests: Engine Laporan Fase 3 K2 (§9.1–§9.4) ===");

  // Helper date generators
  const refPast = { bulan: 5, tahun: 2026 }; // Mei 2026 (past relative to September 2026)
  const refFuture = { bulan: 12, tahun: 2099 }; // Future

  // ──────────────────────────────────────────────────────────────────────────
  // Test Suite 1: §9.2 Rekapitulasi Ibu Hamil/Nifas/Menyusui
  // ──────────────────────────────────────────────────────────────────────────
  console.log("Test 1: §9.2 Rekapitulasi Ibu Hamil/Nifas/Menyusui");

  const snapshotBumil: SnapshotPeriodeRow[] = [
    // Ibu Hamil 1 (Datang, BB hijau, LiLA merah KEK, TD hijau, TTD dapat & konsumsi tiap hari, PMT dapat & konsumsi tiap hari, kelas ibu Ya, edukasi Ya, tidak rujuk)
    {
      warga_id: 101,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Ibu Hamil",
      status_medis_snapshot: "Hamil",
      rt_rw_snapshot: "01",
      nama_snapshot: "Siti Bumil 1",
      jenis_kelamin_snapshot: "P",
      tanggal_lahir_snapshot: new Date("1998-04-12"),
      no_kk_snapshot: "33030101",
      nama_pasangan_snapshot: "Suami 1",
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: null,
    },
    // Ibu Hamil 2 (Datang, BB merah, LiLA hijau, TD merah, TBC 2 gejala, TTD dapat tapi konsumsi tidak, kelas ibu Tidak, rujuk Ya)
    {
      warga_id: 102,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Ibu Hamil",
      status_medis_snapshot: "Hamil",
      rt_rw_snapshot: "01",
      nama_snapshot: "Ani Bumil 2",
      jenis_kelamin_snapshot: "P",
      tanggal_lahir_snapshot: new Date("1995-08-20"),
      no_kk_snapshot: "33030102",
      nama_pasangan_snapshot: "Suami 2",
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: null,
    },
    // Ibu Hamil 3 (Tidak Datang)
    {
      warga_id: 103,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Ibu Hamil",
      status_medis_snapshot: "Hamil",
      rt_rw_snapshot: "01",
      nama_snapshot: "Dewi Bumil 3",
      jenis_kelamin_snapshot: "P",
      tanggal_lahir_snapshot: new Date("2000-01-15"),
      no_kk_snapshot: "33030103",
      nama_pasangan_snapshot: "Suami 3",
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: null,
    },
    // Ibu Nifas 1 (Datang, dapat Vit A Ya, KB Ya, BB hijau, LiLA hijau, TD hijau, edukasi Ya, tidak rujuk)
    {
      warga_id: 104,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Ibu Nifas",
      status_medis_snapshot: "Nifas",
      rt_rw_snapshot: "01",
      nama_snapshot: "Rina Nifas",
      jenis_kelamin_snapshot: "P",
      tanggal_lahir_snapshot: new Date("1996-03-10"),
      no_kk_snapshot: "33030104",
      nama_pasangan_snapshot: "Suami 4",
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: null,
    },
    // Ibu Menyusui 1 (Datang, KB Tidak, rujuk Ya)
    {
      warga_id: 105,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Ibu Menyusui",
      status_medis_snapshot: "Menyusui",
      rt_rw_snapshot: "01",
      nama_snapshot: "Maya Menyusui",
      jenis_kelamin_snapshot: "P",
      tanggal_lahir_snapshot: new Date("1997-11-25"),
      no_kk_snapshot: "33030105",
      nama_pasangan_snapshot: "Suami 5",
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: null,
    },
  ];

  const datangMapBumil = new Map<number, DataDatang>([
    [101, { warga_id: 101, jumlah_kunjungan: 2 }], // 2 kunjungan (deduplikasi check)
    [102, { warga_id: 102, jumlah_kunjungan: 1 }],
    [104, { warga_id: 104, jumlah_kunjungan: 1 }],
    [105, { warga_id: 105, jumlah_kunjungan: 1 }],
  ]);

  const hasilSkriningBumil = [
    // Warga 101 - kunjungan 1
    {
      id: 1,
      warga_id: 101,
      riwayat_pendaftaran_id: 1,
      tanggal_kunjungan: new Date("2026-05-10"),
      kategori_form_skrining: "Form Ibu Hamil",
      payload_jawaban: {
        sesuai_kurva_bb: "Ya",
        kek: "< 23.5 cm",
        sesuai_kurva_sistole_diastole: "Ya",
        ibu_hamil_mendapatkan_ttd: "Ya",
        ibu_hamil_konsumsi_ttd: "Setiap Hari",
        ibu_hamil_mendapatkan_pmt: "Ya",
        ibu_hamil_konsumsi_pmt: "Setiap Hari",
        mengikuti_kelas_ibu: "Ya",
        edukasi: "Ya",
        rujuk: "Tidak",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
    // Warga 101 - kunjungan 2 (multiple visit dalam 1 bulan, tidak boleh menduplikasi hitungan)
    {
      id: 2,
      warga_id: 101,
      riwayat_pendaftaran_id: 2,
      tanggal_kunjungan: new Date("2026-05-24"),
      kategori_form_skrining: "Form Ibu Hamil",
      payload_jawaban: {
        sesuai_kurva_bb: "Ya",
        kek: "< 23.5 cm",
        sesuai_kurva_sistole_diastole: "Ya",
        ibu_hamil_mendapatkan_ttd: "Ya",
        ibu_hamil_konsumsi_ttd: "Setiap Hari",
        ibu_hamil_mendapatkan_pmt: "Ya",
        ibu_hamil_konsumsi_pmt: "Setiap Hari",
        mengikuti_kelas_ibu: "Ya",
        edukasi: "Ya",
        rujuk: "Tidak",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
    // Warga 102
    {
      id: 3,
      warga_id: 102,
      riwayat_pendaftaran_id: 3,
      tanggal_kunjungan: new Date("2026-05-12"),
      kategori_form_skrining: "Form Ibu Hamil",
      payload_jawaban: {
        sesuai_kurva_bb: "Tidak",
        kek: "≥ 23.5 cm",
        sesuai_kurva_sistole_diastole: "Tidak",
        batuk_terus_menerus: "Ya",
        demam_lebih_2_minggu: "Ya", // >= 2 gejala TBC
        ibu_hamil_mendapatkan_ttd: "Ya",
        ibu_hamil_konsumsi_ttd: "Tidak",
        ibu_hamil_mendapatkan_pmt: "Tidak",
        mengikuti_kelas_ibu: "Tidak",
        edukasi: "Ya",
        rujuk: "Ya",
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: true,
    },
    // Warga 104 (Nifas)
    {
      id: 4,
      warga_id: 104,
      riwayat_pendaftaran_id: 4,
      tanggal_kunjungan: new Date("2026-05-15"),
      kategori_form_skrining: "Form Ibu Nifas/Menyusui",
      payload_jawaban: {
        sesuai_kurva_bb: "Ya",
        kek: "≥ 23.5 cm",
        sesuai_kurva_sistole_diastole: "Ya",
        ibu_nifas_dapat_vit_a: "Ya",
        kb_pasca_persalinan: "Ya",
        edukasi: "Ya",
        rujuk: "Tidak",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
    // Warga 105 (Menyusui)
    {
      id: 5,
      warga_id: 105,
      riwayat_pendaftaran_id: 5,
      tanggal_kunjungan: new Date("2026-05-16"),
      kategori_form_skrining: "Form Ibu Nifas/Menyusui",
      payload_jawaban: {
        sesuai_kurva_bb: "Ya",
        kek: "≥ 23.5 cm",
        sesuai_kurva_sistole_diastole: "Ya",
        kb_pasca_persalinan: "Tidak",
        edukasi: "Tidak",
        rujuk: "Ya",
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: false,
    },
  ];

  const rekapBumil = hitungRekapitulasiIbuHamilNifasMenyusui(
    snapshotBumil,
    datangMapBumil,
    hasilSkriningBumil,
    refPast.bulan,
    refPast.tahun,
  );

  // Verifikasi Sasaran, Datang, Tidak Datang
  assert.equal(resolveNilaiNumerik(rekapBumil.jumlah_sasaran.ibu_hamil), 3);
  assert.equal(resolveNilaiNumerik(rekapBumil.jumlah_sasaran.ibu_nifas_menyusui), 2);
  assert.equal(resolveNilaiNumerik(rekapBumil.datang.ibu_hamil), 2);
  assert.equal(resolveNilaiNumerik(rekapBumil.datang.ibu_nifas_menyusui), 2);
  assert.equal(resolveNilaiNumerik(rekapBumil.tidak_datang.ibu_hamil), 1);
  assert.equal(resolveNilaiNumerik(rekapBumil.tidak_datang.ibu_nifas_menyusui), 0);

  // Hasil Pemeriksaan Fisik
  assert.equal(resolveNilaiNumerik(rekapBumil.hasil_penimbangan_pengukuran_pemeriksaan.berat_badan.hijau), 3); // 101, 104, 105
  assert.equal(resolveNilaiNumerik(rekapBumil.hasil_penimbangan_pengukuran_pemeriksaan.berat_badan.merah), 1); // 102
  assert.equal(resolveNilaiNumerik(rekapBumil.hasil_penimbangan_pengukuran_pemeriksaan.lingkar_lengan_atas.hijau), 3); // 102, 104, 105
  assert.equal(resolveNilaiNumerik(rekapBumil.hasil_penimbangan_pengukuran_pemeriksaan.lingkar_lengan_atas.merah_kek), 1); // 101
  assert.equal(resolveNilaiNumerik(rekapBumil.hasil_penimbangan_pengukuran_pemeriksaan.tekanan_darah.hijau), 3); // 101, 104, 105
  assert.equal(resolveNilaiNumerik(rekapBumil.hasil_penimbangan_pengukuran_pemeriksaan.tekanan_darah.merah), 1); // 102
  assert.equal(resolveNilaiNumerik(rekapBumil.hasil_penimbangan_pengukuran_pemeriksaan.bergejala_tbc.memenuhi_2_gejala), 1); // 102

  // TTD & PMT (Khusus Ibu Hamil)
  assert.equal(resolveNilaiNumerik(rekapBumil.ttd.jumlah_ibu_hamil_mendapatkan_ttd), 2); // 101, 102
  assert.equal(resolveNilaiNumerik(rekapBumil.ttd.ibu_hamil_konsumsi_ttd.setiap_hari), 1); // 101
  assert.equal(resolveNilaiNumerik(rekapBumil.ttd.ibu_hamil_konsumsi_ttd.tidak), 1); // 102
  assert.equal(resolveNilaiNumerik(rekapBumil.pmt_bumil_kek.jumlah_ibu_hamil_mendapatkan_pmt), 1); // 101
  assert.equal(resolveNilaiNumerik(rekapBumil.pmt_bumil_kek.ibu_hamil_konsumsi_pmt.setiap_hari), 1); // 101

  // Kelas Ibu Hamil (Khusus Ibu Hamil)
  assert.equal(resolveNilaiNumerik(rekapBumil.jumlah_ibu_hamil_mengikuti_kelas_ibu_hamil.ya), 1); // 101
  assert.equal(resolveNilaiNumerik(rekapBumil.jumlah_ibu_hamil_mengikuti_kelas_ibu_hamil.tidak), 1); // 102

  // Vitamin A (Khusus Nifas)
  assert.equal(resolveNilaiNumerik(rekapBumil.jumlah_ibu_nifas_mendapatkan_vitamin_a.ya), 1); // 104

  // KB Pasca Persalinan (Nifas/Menyusui)
  assert.equal(resolveNilaiNumerik(rekapBumil.jumlah_ibu_nifas_menyusui_mengikuti_kb_pasca_persalinan.ya), 1); // 104
  assert.equal(resolveNilaiNumerik(rekapBumil.jumlah_ibu_nifas_menyusui_mengikuti_kb_pasca_persalinan.tidak), 1); // 105

  // Edukasi & Rujukan
  assert.equal(resolveNilaiNumerik(rekapBumil.jumlah_ibu_hamil_nifas_menyusui_mendapatkan_edukasi), 3); // 101, 102, 104
  assert.equal(resolveNilaiNumerik(rekapBumil.jumlah_ibu_hamil_nifas_menyusui_yang_dirujuk.ibu_hamil), 1); // 102
  assert.equal(resolveNilaiNumerik(rekapBumil.jumlah_ibu_hamil_nifas_menyusui_yang_dirujuk.ibu_nifas_menyusui), 1); // 105

  console.log("  ✓ §9.2 passed");

  // ──────────────────────────────────────────────────────────────────────────
  // Test Suite 2: §9.3 Rekapitulasi Bayi/Balita/Apras
  // ──────────────────────────────────────────────────────────────────────────
  console.log("Test 2: §9.3 Rekapitulasi Bayi/Balita/Apras");

  const snapshotBayi: SnapshotPeriodeRow[] = [
    // Bayi 1: lahir 2026-02-15 -> per 2026-05-01 usia = 2 bulan (bucket 0-5 bulan)
    // ASI Eksklusif Ya, naik N, KPSP Sesuai, LK Normal, tidak sakit, tidak rujuk
    {
      warga_id: 201,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Bayi",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Bayi 2 Bulan",
      jenis_kelamin_snapshot: "L",
      tanggal_lahir_snapshot: new Date("2026-02-15"),
      no_kk_snapshot: "33030201",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Ayah 1",
      nama_ibu_snapshot: "Ibu 1",
    },
    // Bayi 2: lahir 2025-12-10 -> per 2026-05-01 usia = 4 bulan (bucket 0-5 bulan)
    // BB tidak naik (T) -> trigger OR kondisi 1
    // Dirujuk Ya
    {
      warga_id: 202,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Bayi",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Bayi 4 Bulan",
      jenis_kelamin_snapshot: "P",
      tanggal_lahir_snapshot: new Date("2025-12-10"),
      no_kk_snapshot: "33030202",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Ayah 2",
      nama_ibu_snapshot: "Ibu 2",
    },
    // Balita 1: lahir 2024-05-10 -> per 2026-05-01 usia = 23 bulan (bucket 6-71 bulan)
    // BB sangat kurang (Bawah Garis Merah) -> trigger OR kondisi 2
    // MP-ASI Ya, LiLA Gizi Kurang, Balita Sakit Ya, Dirujuk Ya
    {
      warga_id: 203,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Balita",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Balita 23 Bulan",
      jenis_kelamin_snapshot: "L",
      tanggal_lahir_snapshot: new Date("2024-05-10"),
      no_kk_snapshot: "33030203",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Ayah 3",
      nama_ibu_snapshot: "Ibu 3",
    },
    // Balita 2: lahir 2023-01-01 -> per 2026-05-01 usia = 40 bulan (bucket 6-71 bulan)
    // Risiko berat badan lebih (Atas Garis Oranye) -> trigger OR kondisi 2
    // Imunisasi Ya, Vitamin A Ya, Obat Cacing Ya, MT Pangan Lokal Ya
    {
      warga_id: 204,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Balita",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Balita 40 Bulan",
      jenis_kelamin_snapshot: "P",
      tanggal_lahir_snapshot: new Date("2023-01-01"),
      no_kk_snapshot: "33030204",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Ayah 4",
      nama_ibu_snapshot: "Ibu 4",
    },
    // Apras: lahir 2020-10-01 -> per 2026-05-01 usia = 67 bulan (bucket 6-71 bulan) - Tidak Datang
    {
      warga_id: 205,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Apras",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Apras 67 Bulan",
      jenis_kelamin_snapshot: "L",
      tanggal_lahir_snapshot: new Date("2020-10-01"),
      no_kk_snapshot: "33030205",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Ayah 5",
      nama_ibu_snapshot: "Ibu 5",
    },
  ];

  const datangMapBayi = new Map<number, DataDatang>([
    [201, { warga_id: 201, jumlah_kunjungan: 1 }],
    [202, { warga_id: 202, jumlah_kunjungan: 1 }],
    [203, { warga_id: 203, jumlah_kunjungan: 1 }],
    [204, { warga_id: 204, jumlah_kunjungan: 1 }],
  ]);

  const hasilSkriningBayi = [
    // Bayi 201 (usia 2 bulan: eligible ASI Eksklusif)
    {
      id: 11,
      warga_id: 201,
      riwayat_pendaftaran_id: 11,
      tanggal_kunjungan: new Date("2026-05-10"),
      kategori_form_skrining: "Form Bayi/Balita/Apras",
      payload_jawaban: {
        checklist_perkembangan: "Lengkap",
        kesimpulan_penimbangan_bb: "Berat badan naik (N)",
        kesimpulan_bb_usia: "Berat badan normal",
        kesimpulan_pb_tb: "Normal",
        kesimpulan_lingkar_kepala: "Normal",
        asi_eksklusif: "Ya",
        edukasi: "Ya",
        rujuk: "Tidak",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
    // Bayi 202 (usia 4 bulan: BB tidak naik T, rujuk Ya)
    {
      id: 12,
      warga_id: 202,
      riwayat_pendaftaran_id: 12,
      tanggal_kunjungan: new Date("2026-05-10"),
      kategori_form_skrining: "Form Bayi/Balita/Apras",
      payload_jawaban: {
        checklist_perkembangan: "Tidak Lengkap",
        kesimpulan_penimbangan_bb: "Berat badan tidak naik (T)", // Condition 1
        kesimpulan_bb_usia: "Berat badan normal",
        kesimpulan_lingkar_kepala: "Melebihi normal",
        rujuk: "Ya",
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: false,
    },
    // Balita 203 (usia 23 bulan: BB sangat kurang / BGM, MP-ASI Ya, LiLA gizi kurang, balita sakit Ya, rujuk Ya)
    {
      id: 13,
      warga_id: 203,
      riwayat_pendaftaran_id: 13,
      tanggal_kunjungan: new Date("2026-05-10"),
      kategori_form_skrining: "Form Bayi/Balita/Apras",
      payload_jawaban: {
        checklist_perkembangan: "Lengkap",
        kesimpulan_penimbangan_bb: "Berat badan naik (N)",
        kesimpulan_bb_usia: "Berat badan sangat kurang", // Condition 2 (BGM)
        kesimpulan_pb_tb: "Sangat Pendek dan Pendek",
        hasil_lila: "Gizi Kurang",
        mp_asi: "Ya",
        gejala_sakit: "Ya",
        deskripsi_gejala_sakit: "Batuk pilek",
        edukasi: "Ya",
        rujuk: "Ya",
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: false,
    },
    // Balita 204 (usia 40 bulan: Risiko BB lebih / Garis Oranye, Imunisasi, Vit A, MT pangan lokal)
    {
      id: 14,
      warga_id: 204,
      riwayat_pendaftaran_id: 14,
      tanggal_kunjungan: new Date("2026-05-10"),
      kategori_form_skrining: "Form Bayi/Balita/Apras",
      payload_jawaban: {
        checklist_perkembangan: "Lengkap",
        kesimpulan_bb_usia: "Risiko berat badan lebih", // Condition 2 (Garis Oranye)
        imunisasi: "Ya",
        vitamin_a: "Ya",
        obat_cacing: "Ya",
        mt_pangan_lokal: "Ya",
        edukasi: "Ya",
        rujuk: "Tidak",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  ];

  const rekapBayi = hitungRekapitulasiBayiBalitaApras(
    snapshotBayi,
    datangMapBayi,
    hasilSkriningBayi,
    refPast.bulan,
    refPast.tahun,
  );

  // Verifikasi Sasaran, Datang, Tidak Datang
  assert.equal(resolveNilaiNumerik(rekapBayi.jumlah_sasaran.bayi_0_5_bulan), 2); // 201, 202 (usia <= 11 bulan)
  assert.equal(resolveNilaiNumerik(rekapBayi.jumlah_sasaran.balita_apras_6_71_bulan), 3); // 203, 204, 205 (usia 12-71 bulan)
  assert.equal(resolveNilaiNumerik(rekapBayi.datang.bayi_0_5_bulan), 2);
  assert.equal(resolveNilaiNumerik(rekapBayi.datang.balita_apras_6_71_bulan), 2);
  assert.equal(resolveNilaiNumerik(rekapBayi.tidak_datang.bayi_0_5_bulan), 0);
  assert.equal(resolveNilaiNumerik(rekapBayi.tidak_datang.balita_apras_6_71_bulan), 1); // 205

  // Verifikasi Logika Agregasi "Tidak Naik (T)" (§9.3 Point 10)
  // Hanya menangkap kasus dengan kesimpulan penimbangan BB = "Berat badan tidak naik (T)":
  // - 202 (kesimpulan_penimbangan_bb = "Berat badan tidak naik (T)")
  // Total = 1
  assert.equal(
    resolveNilaiNumerik(
      rekapBayi.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan
        .bb_usia_0_5_tahun.tidak_naik_bgm_atas_oranye,
    ),
    1,
    "Logika agregasi Tidak Naik (T) harus menangkap 1 kasus (hanya kesimpulan penimbangan T)",
  );

  // Verifikasi Sasaran Mendapat ASI Eksklusif dan MP-ASI (0-71 bulan tanpa batasan usia)
  assert.equal(
    resolveNilaiNumerik(rekapBayi.jumlah_bayi_balita_mendapat.asi_eksklusif_0_5_bulan),
    1,
    "ASI Eksklusif dihitung untuk seluruh sasaran 0-71 bulan",
  );
  assert.equal(
    resolveNilaiNumerik(rekapBayi.jumlah_bayi_balita_mendapat.mp_asi_6_71_bulan_sesuai),
    1,
    "MP-ASI dihitung untuk seluruh sasaran 0-71 bulan",
  );

  // Intervensi lainnya
  assert.equal(resolveNilaiNumerik(rekapBayi.jumlah_bayi_balita_mendapat.imunisasi), 1);
  assert.equal(resolveNilaiNumerik(rekapBayi.jumlah_bayi_balita_mendapat.vitamin_a), 1);
  assert.equal(resolveNilaiNumerik(rekapBayi.jumlah_bayi_balita_mendapat.obat_cacing), 1);
  assert.equal(resolveNilaiNumerik(rekapBayi.jumlah_bayi_balita_mendapat.mt_pangan_lokal), 1);
  assert.equal(resolveNilaiNumerik(rekapBayi.jumlah_bayi_balita_mendapat.jumlah_sasaran_mendapatkan_edukasi), 3);

  // Balita Sakit & Dirujuk per bucket
  assert.equal(resolveNilaiNumerik(rekapBayi.jumlah_balita_sakit), 1); // 203
  assert.equal(resolveNilaiNumerik(rekapBayi.jumlah_sasaran_dirujuk.bayi_0_5_bulan), 1); // 202 (usia 4 bln <= 11 bln)
  assert.equal(resolveNilaiNumerik(rekapBayi.jumlah_sasaran_dirujuk.balita_apras_6_bulan_6_tahun), 1); // 203 (usia 23 bln >= 12 bln)

  // ─── Verifikasi Boundary & 26 Penyesuaian Rekapitulasi Bayi/Balita/Apras ───
  console.log("  Verifikasi Rentang Usia Baru (0-11 bln vs 12-71 bln) & Aturan Bebas Batasan Usia...");
  const snapshotBoundaryBayi: SnapshotPeriodeRow[] = [
    // 210: lahir 2025-09-01 -> per 2026-05-01 usia = 8 bulan (Bayi 0-11 bulan)
    // ASI Eksklusif Ya (> 5 bln), Dirujuk Ya
    {
      warga_id: 210,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Bayi",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Bayi 8 Bulan",
      jenis_kelamin_snapshot: "L",
      tanggal_lahir_snapshot: new Date("2025-09-01"),
      no_kk_snapshot: "33030210",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Ayah 210",
      nama_ibu_snapshot: "Ibu 210",
    },
    // 211: lahir 2025-06-01 -> per 2026-05-01 usia = 11 bulan (Bayi 0-11 bulan, batas atas)
    // Tidak Datang
    {
      warga_id: 211,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Bayi",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Bayi 11 Bulan",
      jenis_kelamin_snapshot: "P",
      tanggal_lahir_snapshot: new Date("2025-06-01"),
      no_kk_snapshot: "33030211",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Ayah 211",
      nama_ibu_snapshot: "Ibu 211",
    },
    // 212: lahir 2025-05-01 -> per 2026-05-01 usia = 12 bulan (Balita & Apras 12-71 bulan, batas bawah)
    // MP ASI Ya, Dirujuk Ya
    {
      warga_id: 212,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Balita",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Balita 12 Bulan",
      jenis_kelamin_snapshot: "L",
      tanggal_lahir_snapshot: new Date("2025-05-01"),
      no_kk_snapshot: "33030212",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Ayah 212",
      nama_ibu_snapshot: "Ibu 212",
    },
    // 213: lahir 2026-02-01 -> per 2026-05-01 usia = 3 bulan (Bayi 0-11 bulan)
    // MP ASI Ya (< 6 bln), BB Naik (N), tapi kesimpulan BB/Usia = BGM (Bawah Garis Merah)
    {
      warga_id: 213,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Bayi",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Bayi 3 Bulan",
      jenis_kelamin_snapshot: "P",
      tanggal_lahir_snapshot: new Date("2026-02-01"),
      no_kk_snapshot: "33030213",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Ayah 213",
      nama_ibu_snapshot: "Ibu 213",
    },
    // 214: lahir 2024-09-01 -> per 2026-05-01 usia = 20 bulan (Balita & Apras 12-71 bulan)
    // BB Tidak Naik (T)
    {
      warga_id: 214,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Balita",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Balita 20 Bulan",
      jenis_kelamin_snapshot: "L",
      tanggal_lahir_snapshot: new Date("2024-09-01"),
      no_kk_snapshot: "33030214",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Ayah 214",
      nama_ibu_snapshot: "Ibu 214",
    },
  ];

  const datangMapBoundary = new Map<number, DataDatang>([
    [210, { warga_id: 210, jumlah_kunjungan: 1 }],
    [212, { warga_id: 212, jumlah_kunjungan: 1 }],
    [213, { warga_id: 213, jumlah_kunjungan: 1 }],
    [214, { warga_id: 214, jumlah_kunjungan: 1 }],
  ]);

  const hasilSkriningBoundary = [
    {
      id: 21,
      warga_id: 210,
      riwayat_pendaftaran_id: 21,
      tanggal_kunjungan: new Date("2026-05-10"),
      kategori_form_skrining: "Form Bayi/Balita/Apras",
      payload_jawaban: {
        asi_eksklusif: "Ya", // Usia 8 bulan (> 5 bulan)
        rujuk: "Ya",
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: false,
    },
    {
      id: 22,
      warga_id: 212,
      riwayat_pendaftaran_id: 22,
      tanggal_kunjungan: new Date("2026-05-10"),
      kategori_form_skrining: "Form Bayi/Balita/Apras",
      payload_jawaban: {
        mp_asi: "Ya",
        rujuk: "Ya",
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: false,
    },
    {
      id: 23,
      warga_id: 213,
      riwayat_pendaftaran_id: 23,
      tanggal_kunjungan: new Date("2026-05-10"),
      kategori_form_skrining: "Form Bayi/Balita/Apras",
      payload_jawaban: {
        mp_asi: "Ya", // Usia 3 bulan (< 6 bulan)
        kesimpulan_penimbangan_bb: "Berat badan naik (N)",
        kesimpulan_bb_usia: "Berat badan sangat kurang", // BGM, tetapi penimbangan bukan T
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
    {
      id: 24,
      warga_id: 214,
      riwayat_pendaftaran_id: 24,
      tanggal_kunjungan: new Date("2026-05-10"),
      kategori_form_skrining: "Form Bayi/Balita/Apras",
      payload_jawaban: {
        kesimpulan_penimbangan_bb: "Berat badan tidak naik (T)",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  ];

  const rekapBoundary = hitungRekapitulasiBayiBalitaApras(
    snapshotBoundaryBayi,
    datangMapBoundary,
    hasilSkriningBoundary,
    refPast.bulan,
    refPast.tahun,
  );

  // Verifikasi Sasaran Usia Baru:
  // Bayi (0-11 bulan): 210 (8 bln), 211 (11 bln), 213 (3 bln) -> Total = 3
  // Balita & Apras (12-71 bulan): 212 (12 bln), 214 (20 bln) -> Total = 2
  assert.equal(resolveNilaiNumerik(rekapBoundary.jumlah_sasaran.bayi_0_5_bulan), 3);
  assert.equal(resolveNilaiNumerik(rekapBoundary.jumlah_sasaran.balita_apras_6_71_bulan), 2);
  // Datang:
  // Bayi: 210, 213 -> 2 datang
  // Balita: 212, 214 -> 2 datang
  assert.equal(resolveNilaiNumerik(rekapBoundary.datang.bayi_0_5_bulan), 2);
  assert.equal(resolveNilaiNumerik(rekapBoundary.datang.balita_apras_6_71_bulan), 2);
  // Tidak Datang:
  // Bayi: 211 -> 1 tidak datang
  // Balita: 0 tidak datang
  assert.equal(resolveNilaiNumerik(rekapBoundary.tidak_datang.bayi_0_5_bulan), 1);
  assert.equal(resolveNilaiNumerik(rekapBoundary.tidak_datang.balita_apras_6_71_bulan), 0);

  // Kolom Tidak Naik (T): hanya 214 (T). 213 memiliki BGM tetapi penimbangan N, jadi TIDAK dihitung
  assert.equal(
    resolveNilaiNumerik(
      rekapBoundary.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan
        .bb_usia_0_5_tahun.tidak_naik_bgm_atas_oranye,
    ),
    1,
    "Kolom Tidak Naik (T) murni hanya menghitung kesimpulan penimbangan T (kasus 214)",
  );

  // ASI Eksklusif: 210 (usia 8 bulan > 5 bulan) terhitung
  assert.equal(
    resolveNilaiNumerik(rekapBoundary.jumlah_bayi_balita_mendapat.asi_eksklusif_0_5_bulan),
    1,
    "ASI Eksklusif terhitung untuk sasaran usia 8 bulan tanpa dibatasi usia <= 5 bulan",
  );

  // MP-ASI: 212 (12 bulan) dan 213 (3 bulan < 6 bulan) terhitung
  assert.equal(
    resolveNilaiNumerik(rekapBoundary.jumlah_bayi_balita_mendapat.mp_asi_6_71_bulan_sesuai),
    2,
    "MP-ASI terhitung untuk sasaran usia 3 bulan dan 12 bulan tanpa dibatasi usia >= 6 bulan",
  );

  // Dirujuk per rentang usia baru:
  // Bayi (0-11 bulan): 210 (usia 8 bulan) -> 1
  assert.equal(
    resolveNilaiNumerik(rekapBoundary.jumlah_sasaran_dirujuk.bayi_0_5_bulan),
    1,
    "Dirujuk Bayi (0-11 bulan) mencakup sasaran usia 8 bulan",
  );
  // Balita & Apras (12-71 bulan): 212 (usia 12 bulan) -> 1
  assert.equal(
    resolveNilaiNumerik(rekapBoundary.jumlah_sasaran_dirujuk.balita_apras_6_bulan_6_tahun),
    1,
    "Dirujuk Balita & Apras (12-71 bulan) mencakup sasaran usia 12 bulan",
  );

  // ─── Verifikasi Penamaan Header Excel getTreeRekapitulasiBayiBalitaApras ───
  const { getTreeRekapitulasiBayiBalitaApras, ambilLeafColumns } = await import("../src/server/excel");
  const treeBayiExcel = getTreeRekapitulasiBayiBalitaApras();
  const leafExcel = ambilLeafColumns(treeBayiExcel);
  const leafHeaderNames = leafExcel.map((c) => c.header);

  // Pastikan header baru ada
  assert.ok(leafHeaderNames.includes("Bayi (0-11 bulan)"), "Harus ada header leaf 'Bayi (0-11 bulan)'");
  assert.ok(leafHeaderNames.includes("Balita & Apras (12-71 bulan)"), "Harus ada header leaf 'Balita & Apras (12-71 bulan)'");
  assert.ok(leafHeaderNames.includes("Tidak Naik (T)"), "Harus ada header leaf 'Tidak Naik (T)'");
  assert.ok(leafHeaderNames.includes("ASI Ekslusif (0–71 bulan)"), "Harus ada header leaf 'ASI Ekslusif (0–71 bulan)'");
  assert.ok(leafHeaderNames.includes("MP ASI (0-71 bulan)"), "Harus ada header leaf 'MP ASI (0-71 bulan)'");
  assert.ok(leafHeaderNames.includes("Imunisasi"), "Harus ada header leaf 'Imunisasi'");
  assert.ok(leafHeaderNames.includes("Jumlah Sasaran Sakit"), "Harus ada header leaf 'Jumlah Sasaran Sakit'");
  assert.ok(!leafHeaderNames.includes("Jumlah Balita sakit"), "Header lama 'Jumlah Balita sakit' tidak boleh muncul");
  assert.ok(!leafHeaderNames.includes("Bayi (0–5 bulan)"), "Header lama 'Bayi (0–5 bulan)' tidak boleh muncul");
  assert.ok(!leafHeaderNames.includes("Balita & Apras (6-71 bulan)"), "Header lama 'Balita & Apras (6-71 bulan)' tidak boleh muncul");

  // Periksa header grup induk di tree
  const groupHeaders = treeBayiExcel.map((t) => t.header);
  assert.ok(groupHeaders.includes("Sasaran mendapat"), "Header induk harus 'Sasaran mendapat'");
  assert.ok(!groupHeaders.includes("Jumlah Bayi/Balita mendapat"), "Header lama 'Jumlah Bayi/Balita mendapat' tidak boleh muncul");

  // Periksa sub-grup di dalam penimbangan
  const penimbanganGroup = treeBayiExcel.find((t) => t.header.includes("Penimbangan dan Pengukuran"));
  assert.ok(penimbanganGroup && penimbanganGroup.children, "Grup penimbangan harus ada");
  const subGroupHeaders = penimbanganGroup!.children!.map((c) => c.header);
  assert.ok(subGroupHeaders.includes("Sasaran dengan ceklis perkembangan"), "Harus ada subgrup 'Sasaran dengan ceklis perkembangan'");
  assert.ok(subGroupHeaders.includes("BB/Usia (0–71 bulan)"), "Harus ada subgrup 'BB/Usia (0–71 bulan)'");
  assert.ok(subGroupHeaders.includes("Hasil Pengukuran PB/TB/Usia 0–71 bulan"), "Harus ada subgrup 'Hasil Pengukuran PB/TB/Usia 0–71 bulan'");

  console.log("  ✓ §9.3 passed");

  // ──────────────────────────────────────────────────────────────────────────
  // Test Suite 3: §9.4 Rekapitulasi Anak/Remaja
  // ──────────────────────────────────────────────────────────────────────────
  console.log("Test 3: §9.4 Rekapitulasi Anak/Remaja");

  const snapshotAnak: SnapshotPeriodeRow[] = [
    // Anak 1: lahir 2018-05-01 -> usia 8 tahun (bucket 6-9 tahun)
    // IMT Kurus
    {
      warga_id: 301,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Anak",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Anak 8 Tahun",
      jenis_kelamin_snapshot: "L",
      tanggal_lahir_snapshot: new Date("2018-05-01"),
      no_kk_snapshot: "33030301",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Ayah A",
      nama_ibu_snapshot: "Ibu A",
    },
    // Remaja 1: lahir 2014-05-01 -> usia 12 tahun (bucket 10-17 tahun, <15 tahun)
    // Perempuan, Hb 10.5 (Anemia Ya), HEEADSSS Home Tidak (Bermasalah Ya)
    {
      warga_id: 302,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Remaja",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Remaja 12 Tahun (P)",
      jenis_kelamin_snapshot: "P",
      tanggal_lahir_snapshot: new Date("2014-05-01"),
      no_kk_snapshot: "33030302",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Ayah B",
      nama_ibu_snapshot: "Ibu B",
    },
    // Remaja 2: lahir 2010-05-01 -> usia 16 tahun (bucket 10-17 tahun, >=15 tahun)
    // Perempuan, LP 75 cm, TD Tinggi (Sistole 135), GD Normal, Hb 13.0 (Tidak Anemia),
    // HEEADSSS Drugs Ya (Bermasalah Ya), TBC >= 2 gejala, Rujuk Ya
    {
      warga_id: 303,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Remaja",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Remaja 16 Tahun (P)",
      jenis_kelamin_snapshot: "P",
      tanggal_lahir_snapshot: new Date("2010-05-01"),
      no_kk_snapshot: "33030303",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Ayah C",
      nama_ibu_snapshot: "Ibu C",
    },
    // Remaja 3: lahir 2011-01-01 -> usia 15 tahun (bucket 10-17 tahun, >=15 tahun) - Tidak Datang
    {
      warga_id: 304,
      bulan_tahun: new Date("2026-05-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Remaja",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Remaja 15 Tahun (L)",
      jenis_kelamin_snapshot: "L",
      tanggal_lahir_snapshot: new Date("2011-01-01"),
      no_kk_snapshot: "33030304",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Ayah D",
      nama_ibu_snapshot: "Ibu D",
    },
  ];

  const datangMapAnak = new Map<number, DataDatang>([
    [301, { warga_id: 301, jumlah_kunjungan: 1 }],
    [302, { warga_id: 302, jumlah_kunjungan: 1 }],
    [303, { warga_id: 303, jumlah_kunjungan: 1 }],
  ]);

  const hasilSkriningAnak = [
    // 301: Usia 8 th, IMT Kurus
    {
      id: 21,
      warga_id: 301,
      riwayat_pendaftaran_id: 21,
      tanggal_kunjungan: new Date("2026-05-10"),
      kategori_form_skrining: "Form Anak/Remaja",
      payload_jawaban: {
        imt_klasifikasi: "Kurus (K)",
        edukasi: "Ya",
        rujuk: "Tidak",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
    // 302: Usia 12 th, IMT Normal, Hb 10.5 (Anemia Ya), HEEADSSS Home Tidak (Bermasalah Ya)
    {
      id: 22,
      warga_id: 302,
      riwayat_pendaftaran_id: 22,
      tanggal_kunjungan: new Date("2026-05-10"),
      kategori_form_skrining: "Form Anak/Remaja",
      payload_jawaban: {
        imt_klasifikasi: "Normal (N)",
        kadar_hb: 10.5,
        anemia: "Ya",
        home: "Tidak", // HEEADSSS Wajib Rujuk trigger
        activity: "Ya",
        edukasi: "Ya",
        rujuk: "Ya",
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: false,
    },
    // 303: Usia 16 th, IMT Gemuk, LP 75 cm, TD Tinggi, GD Normal, Hb 13.0 (Tidak Anemia),
    // HEEADSSS Drugs Ya (Bermasalah Ya), TBC batuk & demam Ya (>= 2 gejala), Rujuk Ya
    {
      id: 23,
      warga_id: 303,
      riwayat_pendaftaran_id: 23,
      tanggal_kunjungan: new Date("2026-05-10"),
      kategori_form_skrining: "Form Anak/Remaja",
      payload_jawaban: {
        imt_klasifikasi: "Gemuk (G)",
        lingkar_perut: 75,
        sistole: 135,
        diastole: 85, // TD Tinggi
        gula_darah: "Normal (N)",
        kadar_hb: 13.0,
        anemia: "Tidak",
        home: "Ya",
        activity: "Ya",
        drugs: "Ya", // HEEADSSS Wajib Rujuk trigger
        batuk_terus_menerus: "Ya",
        demam_lebih_2_minggu: "Ya", // TBC >= 2
        edukasi: "Ya",
        rujuk: "Ya",
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: true,
    },
  ];

  const rekapAnak = hitungRekapitulasiAnakRemaja(
    snapshotAnak,
    datangMapAnak,
    hasilSkriningAnak,
    refPast.bulan,
    refPast.tahun,
  );

  // Sasaran, Datang, Tidak Datang
  assert.equal(resolveNilaiNumerik(rekapAnak.jumlah_sasaran.usia_6_9_tahun), 1);
  assert.equal(resolveNilaiNumerik(rekapAnak.jumlah_sasaran.usia_10_17_tahun), 3);
  assert.equal(resolveNilaiNumerik(rekapAnak.jumlah_sasaran.datang.usia_6_9_tahun), 1);
  assert.equal(resolveNilaiNumerik(rekapAnak.jumlah_sasaran.datang.usia_10_17_tahun), 2);
  assert.equal(resolveNilaiNumerik(rekapAnak.jumlah_sasaran.tidak_datang.usia_6_9_tahun), 0);
  assert.equal(resolveNilaiNumerik(rekapAnak.jumlah_sasaran.tidak_datang.usia_10_17_tahun), 1); // 304

  // IMT 5 tiers
  assert.equal(resolveNilaiNumerik(rekapAnak.hasil_penimbangan_pengukuran_pemeriksaan.imt.kurus), 1); // 301
  assert.equal(resolveNilaiNumerik(rekapAnak.hasil_penimbangan_pengukuran_pemeriksaan.imt.normal), 1); // 302
  assert.equal(resolveNilaiNumerik(rekapAnak.hasil_penimbangan_pengukuran_pemeriksaan.imt.gemuk), 1); // 303
  assert.equal(resolveNilaiNumerik(rekapAnak.hasil_penimbangan_pengukuran_pemeriksaan.imt.sangat_kurus), 0);
  assert.equal(resolveNilaiNumerik(rekapAnak.hasil_penimbangan_pengukuran_pemeriksaan.imt.obesitas), 0);

  // Remaja Berusia >= 15 tahun (303, 304; hanya 303 yang datang & diskrining)
  assert.equal(
    resolveNilaiNumerik(
      rekapAnak.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.lingkar_perut_cm,
    ),
    1,
  );
  assert.equal(
    resolveNilaiNumerik(
      rekapAnak.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.tekanan_darah.tinggi,
    ),
    1,
  );
  assert.equal(
    resolveNilaiNumerik(
      rekapAnak.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.gula_darah.normal,
    ),
    1,
  );

  // Remaja Perempuan (Anemia & Tidak Anemia)
  assert.equal(
    resolveNilaiNumerik(
      rekapAnak.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.remaja_perempuan.anemia,
    ),
    1, // 302
  );
  assert.equal(
    resolveNilaiNumerik(
      rekapAnak.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.remaja_perempuan.tidak_anemia,
    ),
    1, // 303
  );

  // TBC Memenuhi >= 2 gejala
  assert.equal(
    resolveNilaiNumerik(rekapAnak.bergejala_tbc.memenuhi_gejala_ge_2),
    1, // 303
  );

  // HEEADSSS Wajib Rujuk / Bermasalah:
  // - 302 bermasalah karena Home === "Tidak"
  // - 303 bermasalah karena Drugs === "Ya"
  assert.equal(
    resolveNilaiNumerik(rekapAnak.skrining_masalah_kesehatan_heeadsss.bermasalah),
    2,
    "HEEADSSS bermasalah harus menghitung 2 kasus (Home Tidak & Drugs Ya)",
  );

  // Edukasi & Rujuk
  assert.equal(resolveNilaiNumerik(rekapAnak.jumlah_anak_remaja_mendapatkan_edukasi), 3);
  assert.equal(resolveNilaiNumerik(rekapAnak.jumlah_anak_remaja_dirujuk), 2); // 302, 303

  console.log("  ✓ §9.4 passed");

  // ──────────────────────────────────────────────────────────────────────────
  // Test Suite 4: Time-check and Future Period Compliance (§16, §6.2)
  // ──────────────────────────────────────────────────────────────────────────
  console.log("Test 4: Time-check and Future Period Compliance (§16, §6.2)");

  const rekapFuture = hitungRekapitulasiIbuHamilNifasMenyusui(
    snapshotBumil,
    datangMapBumil,
    hasilSkriningBumil,
    refFuture.bulan,
    refFuture.tahun,
  );

  // Seluruh nilai numerik pada periode masa depan wajib blank (resolveNilaiNumerik returns null)
  assert.equal(rekapFuture.jumlah_sasaran.ibu_hamil.tipe, "blank");
  assert.equal(resolveNilaiNumerik(rekapFuture.jumlah_sasaran.ibu_hamil), null);
  assert.equal(rekapFuture.datang.ibu_hamil.tipe, "blank");
  assert.equal(resolveNilaiNumerik(rekapFuture.datang.ibu_hamil), null);
  assert.equal(rekapFuture.hasil_penimbangan_pengukuran_pemeriksaan.berat_badan.hijau.tipe, "blank");
  assert.equal(
    resolveNilaiNumerik(rekapFuture.hasil_penimbangan_pengukuran_pemeriksaan.berat_badan.hijau),
    null,
  );

  console.log("  ✓ Test 4 passed");

  // ──────────────────────────────────────────────────────────────────────────
  // Test Suite 5: Engine Integration (_buildLaporanPeriodeInTx for K2)
  // ──────────────────────────────────────────────────────────────────────────
  console.log("Test 5: Engine Integration (_buildLaporanPeriodeInTx for K2)");

  const mockTx = {
    snapshot_sasaran_bulanan: {
      count: async () => 1,
      findMany: async () => [
        {
          warga_id: 101,
          bulan_tahun: new Date("2026-05-01"),
          status_keaktifan_snapshot: "AKTIF",
          sasaran_individu_snapshot: "Ibu Hamil",
          status_medis_snapshot: "Hamil",
          rt_rw_snapshot: "01",
          nama_snapshot: "Siti Bumil 1",
          jenis_kelamin_snapshot: "P",
          tanggal_lahir_snapshot: new Date("1998-04-12"),
          no_kk_snapshot: "33030101",
          nama_pasangan_snapshot: "Suami 1",
          nama_ayah_snapshot: null,
          nama_ibu_snapshot: null,
        },
      ],
    },
    riwayat_pendaftaran: {
      findMany: async () => [
        {
          warga_id: 101,
          tanggal_pendaftaran: new Date("2026-05-10"),
        },
      ],
    },
    hasil_skrining: {
      findMany: async () => [
        {
          id: 1,
          warga_id: 101,
          riwayat_pendaftaran_id: 1,
          tanggal_kunjungan: new Date("2026-05-10"),
          kategori_form_skrining: "Form Ibu Hamil",
          payload_jawaban: {
            sesuai_kurva_bb: "Ya",
            kek: "≥ 23.5 cm",
            sesuai_kurva_sistole_diastole: "Ya",
          },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      ],
    },
  } as unknown as Parameters<typeof _buildLaporanPeriodeInTx>[1];

  const resBumil = await _buildLaporanPeriodeInTx(
    {
      kategori: "K2",
      output: NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
      rw: "01",
      bulan: 5,
      tahun: 2026,
    },
    mockTx,
  );

  assert.equal(resBumil.snapshot_tersedia, true);
  if (resBumil.snapshot_tersedia) {
    assert.ok(resBumil.rekapitulasi_k2);
    assert.equal(resBumil.rekapitulasi_k2.tipe, "Ibu Hamil/Nifas/Menyusui");
    assert.equal(
      resolveNilaiNumerik(
        resBumil.rekapitulasi_k2.data.hasil_penimbangan_pengukuran_pemeriksaan.berat_badan.hijau,
      ),
      1,
    );
  }
  console.log("  ✓ Test 5 passed");

  console.log("\n=== All Fase 3 K2 Tests Passed Successfully! ===");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
