// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import assert from "node:assert/strict";

async function run() {
  const {
    _buildLaporanPeriodeInTx,
    _buildDataRegisterInTx,
    NAMA_OUTPUT_LAPORAN,
    resolveNilaiNumerik,
  } = await import("../src/server/laporan");

  console.log("=== Running Test: Verifikasi Sinkronisasi Kehadiran Rekapitulasi vs Data Register ===");

  // =========================================================================
  // SKENARIO 1: Ibu Hamil/Nifas/Menyusui (Januari 2026)
  // =========================================================================
  {
    console.log("\n--- Skenario 1: Ibu Hamil/Nifas/Menyusui ---");
    const mockSnapshotBumil = [
      {
        warga_id: 1,
        bulan_tahun: new Date("2026-01-01"),
        status_keaktifan_snapshot: "AKTIF",
        sasaran_individu_snapshot: "Ibu Hamil",
        status_medis_snapshot: "Ibu Hamil",
        rt_rw_snapshot: "01",
        nama_snapshot: "Ibu Hamil A (Daftar + Skrining)",
        jenis_kelamin_snapshot: "Perempuan",
        tanggal_lahir_snapshot: new Date("1995-01-01"),
        no_kk_snapshot: "33030101",
        nama_pasangan_snapshot: "Suami A",
        nama_ayah_snapshot: null,
        nama_ibu_snapshot: null,
      },
      {
        warga_id: 2,
        bulan_tahun: new Date("2026-01-01"),
        status_keaktifan_snapshot: "AKTIF",
        sasaran_individu_snapshot: "Ibu Hamil",
        status_medis_snapshot: "Ibu Hamil",
        rt_rw_snapshot: "01",
        nama_snapshot: "Ibu Hamil B (Daftar Tanpa Skrining)",
        jenis_kelamin_snapshot: "Perempuan",
        tanggal_lahir_snapshot: new Date("1996-02-02"),
        no_kk_snapshot: "33030102",
        nama_pasangan_snapshot: "Suami B",
        nama_ayah_snapshot: null,
        nama_ibu_snapshot: null,
      },
      {
        warga_id: 3,
        bulan_tahun: new Date("2026-01-01"),
        status_keaktifan_snapshot: "AKTIF",
        sasaran_individu_snapshot: "Ibu Hamil",
        status_medis_snapshot: "Ibu Hamil",
        rt_rw_snapshot: "01",
        nama_snapshot: "Ibu Hamil C (Tidak Daftar)",
        jenis_kelamin_snapshot: "Perempuan",
        tanggal_lahir_snapshot: new Date("1997-03-03"),
        no_kk_snapshot: "33030103",
        nama_pasangan_snapshot: "Suami C",
        nama_ayah_snapshot: null,
        nama_ibu_snapshot: null,
      },
    ];

    const mockRiwayatPendaftaran = [
      { id: 101, warga_id: 1, tanggal_pendaftaran: new Date("2026-01-15T00:00:00.000Z") },
      { id: 102, warga_id: 2, tanggal_pendaftaran: new Date("2026-01-15T00:00:00.000Z") },
    ];

    const mockHasilSkrining = [
      {
        id: 1001,
        warga_id: 1,
        riwayat_pendaftaran_id: 101,
        tanggal_kunjungan: new Date("2026-01-15T00:00:00.000Z"),
        kategori_form_skrining: "Form Ibu Hamil",
        payload_jawaban: {
          sesuai_kurva_bb: "Ya",
          kek: "≥ 23.5 cm",
          sesuai_kurva_sistole_diastole: "Ya",
          edukasi: "Ya",
          rujuk: "Tidak",
        },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
      },
    ];

    const mockTx = {
      snapshot_sasaran_bulanan: {
        count: async () => 3,
        findMany: async () => mockSnapshotBumil,
      },
      riwayat_pendaftaran: {
        findMany: async () => mockRiwayatPendaftaran,
      },
      hasil_skrining: {
        findMany: async () => mockHasilSkrining,
      },
    } as unknown as Parameters<typeof _buildLaporanPeriodeInTx>[1];

    const laporanRekap = await _buildLaporanPeriodeInTx(
      {
        kategori: "K2",
        output: NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
        rw: "01",
        bulan: 1,
        tahun: 2026,
      },
      mockTx,
    );

    assert.equal(laporanRekap.snapshot_tersedia, true);
    if (laporanRekap.snapshot_tersedia && laporanRekap.rekapitulasi_ibu_hamil_nifas_menyusui) {
      const rekap = laporanRekap.rekapitulasi_ibu_hamil_nifas_menyusui;
      assert.equal(resolveNilaiNumerik(rekap.jumlah_sasaran.ibu_hamil), 3);
      assert.equal(resolveNilaiNumerik(rekap.datang.ibu_hamil), 1, "Hanya Warga 1 yang Datang");
      assert.equal(resolveNilaiNumerik(rekap.tidak_datang.ibu_hamil), 2, "Warga 2 & 3 Tidak Datang");
      assert.equal(
        resolveNilaiNumerik(rekap.jumlah_ibu_hamil_nifas_menyusui_yang_dirujuk.ibu_hamil),
        0,
        "Warga 1 rujuk 'Tidak' -> kolom rujuk bernilai 0",
      );
    }

    // Verifikasi penentuan kolom rujuk murni berbasis pilihan kader (rujuk === 'Ya')
    const mockHasilSkriningRujukYa = [
      {
        ...mockHasilSkrining[0]!,
        payload_jawaban: {
          ...mockHasilSkrining[0]!.payload_jawaban,
          rujuk: "Ya",
        },
      },
    ];
    const mockTxRujukYa = {
      ...mockTx,
      hasil_skrining: {
        findMany: async () => mockHasilSkriningRujukYa,
      },
    } as unknown as Parameters<typeof _buildLaporanPeriodeInTx>[1];
    const laporanRekapRujukYa = await _buildLaporanPeriodeInTx(
      {
        kategori: "K2",
        output: NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
        rw: "01",
        bulan: 1,
        tahun: 2026,
      },
      mockTxRujukYa,
    );
    if (laporanRekapRujukYa.snapshot_tersedia && laporanRekapRujukYa.rekapitulasi_ibu_hamil_nifas_menyusui) {
      assert.equal(
        resolveNilaiNumerik(
          laporanRekapRujukYa.rekapitulasi_ibu_hamil_nifas_menyusui.jumlah_ibu_hamil_nifas_menyusui_yang_dirujuk.ibu_hamil,
        ),
        1,
        "Warga 1 rujuk 'Ya' -> kolom rujuk bernilai 1",
      );
    }

    const laporanRegister = await _buildDataRegisterInTx(
      {
        kategori: "K2",
        output: NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
        rw: "01",
        tahun: 2026,
      },
      mockTx,
    );

    assert.ok(laporanRegister);
    const baris = (laporanRegister.data as { baris: { warga_id: number; kunjungan_bulanan: Record<string, number | null> }[] }).baris;
    assert.equal(baris.find((r) => r.warga_id === 1)!.kunjungan_bulanan["Jan"], 1);
    assert.equal(baris.find((r) => r.warga_id === 2)!.kunjungan_bulanan["Jan"], 0);
    assert.equal(baris.find((r) => r.warga_id === 3)!.kunjungan_bulanan["Jan"], 0);
    console.log("  ✓ Skenario 1 Passed: Bumil terverifikasi sinkron.");
  }

  // =========================================================================
  // SKENARIO 2: Bayi/Balita/Apras (Januari 2026)
  // =========================================================================
  {
    console.log("\n--- Skenario 2: Bayi/Balita/Apras ---");
    const mockSnapshotBayi = [
      {
        warga_id: 11,
        bulan_tahun: new Date("2026-01-01"),
        status_keaktifan_snapshot: "AKTIF",
        sasaran_individu_snapshot: "Bayi",
        status_medis_snapshot: null,
        rt_rw_snapshot: "01",
        nama_snapshot: "Bayi A (Daftar + Skrining)",
        jenis_kelamin_snapshot: "Laki-laki",
        tanggal_lahir_snapshot: new Date("2025-10-01"), // usia 3 bulan
        no_kk_snapshot: "33030201",
        nama_pasangan_snapshot: null,
        nama_ayah_snapshot: "Ayah A",
        nama_ibu_snapshot: "Ibu A",
      },
      {
        warga_id: 12,
        bulan_tahun: new Date("2026-01-01"),
        status_keaktifan_snapshot: "AKTIF",
        sasaran_individu_snapshot: "Bayi",
        status_medis_snapshot: null,
        rt_rw_snapshot: "01",
        nama_snapshot: "Bayi B (Daftar Tanpa Skrining)",
        jenis_kelamin_snapshot: "Perempuan",
        tanggal_lahir_snapshot: new Date("2025-11-01"), // usia 2 bulan
        no_kk_snapshot: "33030202",
        nama_pasangan_snapshot: null,
        nama_ayah_snapshot: "Ayah B",
        nama_ibu_snapshot: "Ibu B",
      },
    ];

    const mockRiwayatBayi = [
      { id: 201, warga_id: 11, tanggal_pendaftaran: new Date("2026-01-10T00:00:00.000Z") },
      { id: 202, warga_id: 12, tanggal_pendaftaran: new Date("2026-01-10T00:00:00.000Z") },
    ];

    const mockHasilBayi = [
      {
        id: 2001,
        warga_id: 11,
        riwayat_pendaftaran_id: 201,
        tanggal_kunjungan: new Date("2026-01-10T00:00:00.000Z"),
        kategori_form_skrining: "Form Bayi/Balita/Apras",
        payload_jawaban: {
          asi_eksklusif: "Ya",
          bb_u: "Normal",
          tb_u: "Normal",
          rujuk: "Tidak",
        },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
      },
    ];

    const mockTxBayi = {
      snapshot_sasaran_bulanan: {
        count: async () => 2,
        findMany: async () => mockSnapshotBayi,
      },
      riwayat_pendaftaran: {
        findMany: async () => mockRiwayatBayi,
      },
      hasil_skrining: {
        findMany: async () => mockHasilBayi,
      },
    } as unknown as Parameters<typeof _buildLaporanPeriodeInTx>[1];

    const laporanRekap = await _buildLaporanPeriodeInTx(
      {
        kategori: "K2",
        output: NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS,
        rw: "01",
        bulan: 1,
        tahun: 2026,
      },
      mockTxBayi,
    );

    assert.equal(laporanRekap.snapshot_tersedia, true);
    if (laporanRekap.snapshot_tersedia && laporanRekap.rekapitulasi_bayi_balita_apras) {
      const rekap = laporanRekap.rekapitulasi_bayi_balita_apras;
      assert.equal(resolveNilaiNumerik(rekap.datang.bayi_0_5_bulan), 1, "Hanya Bayi 11 yang Datang");
      assert.equal(resolveNilaiNumerik(rekap.tidak_datang.bayi_0_5_bulan), 1, "Bayi 12 Tidak Datang");
      assert.equal(
        resolveNilaiNumerik(rekap.jumlah_sasaran_dirujuk.bayi_0_5_bulan),
        0,
        "Bayi 11 rujuk 'Tidak' -> kolom rujuk bernilai 0",
      );
    }

    // Verifikasi penentuan kolom rujuk murni berbasis pilihan kader (rujuk === 'Ya')
    const mockHasilBayiRujukYa = [
      {
        ...mockHasilBayi[0]!,
        payload_jawaban: {
          ...mockHasilBayi[0]!.payload_jawaban,
          rujuk: "Ya",
        },
      },
    ];
    const laporanRekapBayiRujukYa = await _buildLaporanPeriodeInTx(
      {
        kategori: "K2",
        output: NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS,
        rw: "01",
        bulan: 1,
        tahun: 2026,
      },
      {
        ...mockTxBayi,
        hasil_skrining: {
          findMany: async () => mockHasilBayiRujukYa,
        },
      } as unknown as Parameters<typeof _buildLaporanPeriodeInTx>[1],
    );
    if (laporanRekapBayiRujukYa.snapshot_tersedia && laporanRekapBayiRujukYa.rekapitulasi_bayi_balita_apras) {
      assert.equal(
        resolveNilaiNumerik(
          laporanRekapBayiRujukYa.rekapitulasi_bayi_balita_apras.jumlah_sasaran_dirujuk.bayi_0_5_bulan,
        ),
        1,
        "Bayi 11 rujuk 'Ya' -> kolom rujuk bernilai 1",
      );
    }

    const laporanRegister = await _buildDataRegisterInTx(
      {
        kategori: "K2",
        output: NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS,
        rw: "01",
        tahun: 2026,
      },
      mockTxBayi,
    );

    assert.ok(laporanRegister);
    const baris = (laporanRegister.data as { baris: { warga_id: number; kunjungan_bulanan: Record<string, number | null> }[] }).baris;
    assert.equal(baris.find((r) => r.warga_id === 11)!.kunjungan_bulanan["Jan"], 1);
    assert.equal(baris.find((r) => r.warga_id === 12)!.kunjungan_bulanan["Jan"], 0);
    console.log("  ✓ Skenario 2 Passed: Bayi/Balita/Apras terverifikasi sinkron.");
  }

  // =========================================================================
  // SKENARIO 3: Anak/Remaja (Januari 2026)
  // =========================================================================
  {
    console.log("\n--- Skenario 3: Anak/Remaja ---");
    const mockSnapshotAnak = [
      {
        warga_id: 21,
        bulan_tahun: new Date("2026-01-01"),
        status_keaktifan_snapshot: "AKTIF",
        sasaran_individu_snapshot: "Anak",
        status_medis_snapshot: null,
        rt_rw_snapshot: "01",
        nama_snapshot: "Anak A (Daftar + Skrining)",
        jenis_kelamin_snapshot: "Laki-laki",
        tanggal_lahir_snapshot: new Date("2018-05-01"), // usia 7 tahun
        no_kk_snapshot: "33030301",
        nama_pasangan_snapshot: null,
        nama_ayah_snapshot: "Ayah C",
        nama_ibu_snapshot: "Ibu C",
      },
      {
        warga_id: 22,
        bulan_tahun: new Date("2026-01-01"),
        status_keaktifan_snapshot: "AKTIF",
        sasaran_individu_snapshot: "Anak",
        status_medis_snapshot: null,
        rt_rw_snapshot: "01",
        nama_snapshot: "Anak B (Daftar Tanpa Skrining)",
        jenis_kelamin_snapshot: "Perempuan",
        tanggal_lahir_snapshot: new Date("2018-06-01"), // usia 7 tahun
        no_kk_snapshot: "33030302",
        nama_pasangan_snapshot: null,
        nama_ayah_snapshot: "Ayah D",
        nama_ibu_snapshot: "Ibu D",
      },
    ];

    const mockRiwayatAnak = [
      { id: 301, warga_id: 21, tanggal_pendaftaran: new Date("2026-01-10T00:00:00.000Z") },
      { id: 302, warga_id: 22, tanggal_pendaftaran: new Date("2026-01-10T00:00:00.000Z") },
    ];

    const mockHasilAnak = [
      {
        id: 3001,
        warga_id: 21,
        riwayat_pendaftaran_id: 301,
        tanggal_kunjungan: new Date("2026-01-10T00:00:00.000Z"),
        kategori_form_skrining: "Form Anak/Remaja",
        payload_jawaban: {
          imt_status: "Normal",
          rujuk: "Tidak",
        },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
      },
    ];

    const mockTxAnak = {
      snapshot_sasaran_bulanan: {
        count: async () => 2,
        findMany: async () => mockSnapshotAnak,
      },
      riwayat_pendaftaran: {
        findMany: async () => mockRiwayatAnak,
      },
      hasil_skrining: {
        findMany: async () => mockHasilAnak,
      },
    } as unknown as Parameters<typeof _buildLaporanPeriodeInTx>[1];

    const laporanRekap = await _buildLaporanPeriodeInTx(
      {
        kategori: "K2",
        output: NAMA_OUTPUT_LAPORAN.ANAK_REMAJA,
        rw: "01",
        bulan: 1,
        tahun: 2026,
      },
      mockTxAnak,
    );

    assert.equal(laporanRekap.snapshot_tersedia, true);
    if (laporanRekap.snapshot_tersedia && laporanRekap.rekapitulasi_anak_remaja) {
      const rekap = laporanRekap.rekapitulasi_anak_remaja;
      assert.equal(resolveNilaiNumerik(rekap.jumlah_sasaran.datang.usia_6_9_tahun), 1, "Hanya Anak 21 yang Datang");
      assert.equal(resolveNilaiNumerik(rekap.jumlah_sasaran.tidak_datang.usia_6_9_tahun), 1, "Anak 22 Tidak Datang");
      assert.equal(
        resolveNilaiNumerik(rekap.jumlah_anak_remaja_dirujuk),
        0,
        "Anak 21 rujuk 'Tidak' -> kolom rujuk bernilai 0",
      );
    }

    // Verifikasi penentuan kolom rujuk murni berbasis pilihan kader (rujuk === 'Ya')
    const mockHasilAnakRujukYa = [
      {
        ...mockHasilAnak[0]!,
        payload_jawaban: {
          ...mockHasilAnak[0]!.payload_jawaban,
          rujuk: "Ya",
        },
      },
    ];
    const laporanRekapAnakRujukYa = await _buildLaporanPeriodeInTx(
      {
        kategori: "K2",
        output: NAMA_OUTPUT_LAPORAN.ANAK_REMAJA,
        rw: "01",
        bulan: 1,
        tahun: 2026,
      },
      {
        ...mockTxAnak,
        hasil_skrining: {
          findMany: async () => mockHasilAnakRujukYa,
        },
      } as unknown as Parameters<typeof _buildLaporanPeriodeInTx>[1],
    );
    if (laporanRekapAnakRujukYa.snapshot_tersedia && laporanRekapAnakRujukYa.rekapitulasi_anak_remaja) {
      assert.equal(
        resolveNilaiNumerik(
          laporanRekapAnakRujukYa.rekapitulasi_anak_remaja.jumlah_anak_remaja_dirujuk,
        ),
        1,
        "Anak 21 rujuk 'Ya' -> kolom rujuk bernilai 1",
      );
    }

    const laporanRegister = await _buildDataRegisterInTx(
      {
        kategori: "K2",
        output: NAMA_OUTPUT_LAPORAN.ANAK_REMAJA,
        rw: "01",
        tahun: 2026,
      },
      mockTxAnak,
    );

    assert.ok(laporanRegister);
    const baris = (laporanRegister.data as { baris: { warga_id: number; kunjungan_bulanan: Record<string, number | null> }[] }).baris;
    assert.equal(baris.find((r) => r.warga_id === 21)!.kunjungan_bulanan["Jan"], 1);
    assert.equal(baris.find((r) => r.warga_id === 22)!.kunjungan_bulanan["Jan"], 0);
    console.log("  ✓ Skenario 3 Passed: Anak/Remaja terverifikasi sinkron.");
  }

  console.log("\n=== Seluruh Skenario Sinkronisasi Rekapitulasi vs Data Register Sukses Terverifikasi! ===");
}

run().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
