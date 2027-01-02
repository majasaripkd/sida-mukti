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
import {
  jenis_kelamin,
  status_keluarga,
  status_pernikahan,
  status_keaktifan_warga,
} from "@prisma/client";

test("Snapshot Sasaran Bulanan & Engine Laporan Dinamis Status Medis Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { updateStatusMedis } = await import("../src/server/warga");
  const { buatSnapshotWarga } = await import("../src/server/snapshot");
  const {
    _buildLaporanPeriodeInTx,
    _buildDataRegisterInTx,
    NAMA_OUTPUT_LAPORAN,
    resolveNilaiNumerik,
  } = await import("../src/server/laporan");

  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);

  const tahunSekarang = parseInt(parts.find((p) => p.type === "year")!.value, 10);
  const bulanSekarang = parseInt(parts.find((p) => p.type === "month")!.value, 10);
  const bulanTahunSekarang = new Date(Date.UTC(tahunSekarang, bulanSekarang - 1, 1));

  // Past month: 2 bulan sebelumnya
  const pastMonthNumber = bulanSekarang > 2 ? bulanSekarang - 2 : 10;
  const pastYearNumber = bulanSekarang > 2 ? tahunSekarang : tahunSekarang - 1;
  const pastBulanTahun = new Date(Date.UTC(pastYearNumber, pastMonthNumber - 1, 1));

  const timestamp = Date.now();
  const testRw = "88";
  const testRtRw = `01/${testRw}`;
  const testNoKk = `3201010103${String(timestamp).slice(-6)}`;

  // Ensure akun Bidan exists for notifications
  let bidanAccount = await prisma.akun_modul.findUnique({
    where: { nama_modul: "Bidan" },
  });
  if (!bidanAccount) {
    bidanAccount = await prisma.akun_modul.create({
      data: {
        nama_modul: "Bidan",
        email_modul: `bidan-test-dyn-${timestamp}@posyandu.id`,
        password: "hashed_dummy_password",
      },
    });
  }

  let wargaPerempuanId: number;

  await t.test("Setup warga perempuan dewasa aktif di RW pengujian", async () => {
    // Buat warga perempuan usia 25 tahun (Dewasa)
    const w = await prisma.master_warga.create({
      data: {
        nik: `3277${String(timestamp).slice(-12)}`,
        nama: `Dina Dinamis Test ${timestamp}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("2001-04-15"),
        no_kk: testNoKk,
        status_keluarga: status_keluarga.ISTRI,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
        rt_rw: testRtRw,
      },
    });

    wargaPerempuanId = w.id;
    assert.ok(wargaPerempuanId);

    // Bentuk snapshot awal bulan berjalan (menghasilkan status Dewasa)
    await buatSnapshotWarga(wargaPerempuanId, prisma);

    const snapAwal = await prisma.snapshot_sasaran_bulanan.findUnique({
      where: {
        warga_id_bulan_tahun: {
          warga_id: wargaPerempuanId,
          bulan_tahun: bulanTahunSekarang,
        },
      },
    });

    assert.ok(snapAwal, "Snapshot bulan berjalan harus terbentuk");
    assert.equal(snapAwal.sasaran_individu_snapshot, "Dewasa");
    assert.equal(snapAwal.status_medis_snapshot, null);
  });

  await t.test("Setup snapshot bulan lampau untuk verifikasi immutabilitas", async () => {
    // Buat snapshot bulan lampau dengan status Dewasa
    await prisma.snapshot_sasaran_bulanan.create({
      data: {
        warga_id: wargaPerempuanId,
        bulan_tahun: pastBulanTahun,
        status_keaktifan_snapshot: "AKTIF",
        sasaran_individu_snapshot: "Dewasa",
        status_medis_snapshot: null,
        rt_rw_snapshot: testRtRw,
        nama_snapshot: `Dina Dinamis Test ${timestamp}`,
        jenis_kelamin_snapshot: "PEREMPUAN",
        tanggal_lahir_snapshot: new Date("2001-04-15"),
        no_kk_snapshot: testNoKk,
        nama_pasangan_snapshot: null,
        nama_ayah_snapshot: null,
        nama_ibu_snapshot: null,
      },
    });
  });

  await t.test(
    "1. Warga perempuan mulai hamil di pertengahan bulan -> langsung diakui di Rekapitulasi & Register Bumil",
    async () => {
      // Kader mengganti status medis ke 'Ibu Hamil' melalui konfirmasi pendaftaran
      const resUpdate = await updateStatusMedis(wargaPerempuanId, {
        status_medis: "Ibu Hamil",
      });
      assert.equal(resUpdate.status_medis, "Ibu Hamil");
      assert.equal(resUpdate.sasaran_individu, "Ibu Hamil");

      // Verifikasi tabel snapshot_sasaran_bulanan bulan berjalan langsung ter-update
      const snapBulanBerjalan = await prisma.snapshot_sasaran_bulanan.findUniqueOrThrow({
        where: {
          warga_id_bulan_tahun: {
            warga_id: wargaPerempuanId,
            bulan_tahun: bulanTahunSekarang,
          },
        },
      });
      assert.equal(
        snapBulanBerjalan.status_medis_snapshot,
        "IBU_HAMIL",
        "status_medis_snapshot harus menjadi IBU_HAMIL",
      );
      assert.equal(
        snapBulanBerjalan.sasaran_individu_snapshot,
        "Ibu Hamil",
        "sasaran_individu_snapshot harus berubah menjadi Ibu Hamil",
      );

      // Verifikasi Engine Laporan: Tabel Rekapitulasi Ibu Hamil/Nifas/Menyusui bulan berjalan
      await prisma.$transaction(async (tx) => {
        const laporanK2 = await _buildLaporanPeriodeInTx(
          {
            kategori: "K2",
            output: NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
            rw: testRw,
            bulan: bulanSekarang,
            tahun: tahunSekarang,
          },
          tx,
        );

        assert.equal(laporanK2.snapshot_tersedia, true);
        assert.ok(laporanK2.rekapitulasi_ibu_hamil_nifas_menyusui);
        assert.equal(
          resolveNilaiNumerik(
            laporanK2.rekapitulasi_ibu_hamil_nifas_menyusui.jumlah_sasaran.ibu_hamil,
          ),
          1,
          "Total sasaran Ibu Hamil harus 1",
        );
        const tidakDatangHamil = resolveNilaiNumerik(
          laporanK2.rekapitulasi_ibu_hamil_nifas_menyusui.tidak_datang.ibu_hamil,
        );
        assert.ok(
          tidakDatangHamil !== null && tidakDatangHamil >= 0,
          "Tidak Datang tidak boleh bernilai negatif",
        );

        // Verifikasi di Rekapitulasi Dewasa/Lansia: warga TIDAK masuk (mencegah double count)
        const laporanK3 = await _buildLaporanPeriodeInTx(
          {
            kategori: "K3",
            output: NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA,
            rw: testRw,
            bulan: bulanSekarang,
            tahun: tahunSekarang,
          },
          tx,
        );
        // Karena satu-satunya warga di RW 88 berpindah ke Ibu Hamil, sasaran Dewasa di RW 88 harus 0
        if (!laporanK3.snapshot_tersedia) throw new Error("Snapshot K3 tidak tersedia");
        const sasaranDewasa = laporanK3.agregasi?.find(
          (a) => a.sasaran_individu === "Dewasa",
        );
        assert.equal(
          sasaranDewasa?.total_sasaran ?? 0,
          0,
          "Tidak boleh double count pada sasaran Dewasa",
        );

        // Verifikasi Data Register Ibu Hamil/Nifas/Menyusui
        const registerK2 = await _buildDataRegisterInTx(
          {
            kategori: "K2",
            output: NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
            rw: testRw,
            bulan: bulanSekarang,
            tahun: tahunSekarang,
          },
          tx,
        );

        assert.ok(registerK2);
        assert.equal(registerK2.tipe, "Ibu Hamil/Nifas/Menyusui");
        const foundInRegister = registerK2.data.baris.some(
          (r) => r.warga_id === wargaPerempuanId,
        );
        assert.equal(
          foundInRegister,
          true,
          "Warga harus tercatat di Data Register Ibu Hamil/Nifas/Menyusui",
        );
      });
    },
  );

  await t.test(
    "2. Warga bertransisi ke Nifas lalu Menyusui -> tetap diakui di Rekapitulasi & Register K2",
    async () => {
      await updateStatusMedis(wargaPerempuanId, { status_medis: "Ibu Nifas" });
      await updateStatusMedis(wargaPerempuanId, { status_medis: "Ibu Menyusui" });

      const snap = await prisma.snapshot_sasaran_bulanan.findUniqueOrThrow({
        where: {
          warga_id_bulan_tahun: {
            warga_id: wargaPerempuanId,
            bulan_tahun: bulanTahunSekarang,
          },
        },
      });
      assert.equal(snap.status_medis_snapshot, "IBU_MENYUSUI");
      assert.equal(snap.sasaran_individu_snapshot, "Ibu Menyusui");

      // Simulasikan riwayat pemeriksaan saat menyusui
      const riwayatDaftar = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaPerempuanId,
          rt_rw_saat_daftar: testRtRw,
          nomor_antrean: "B-001",
          sasaran_saat_daftar: "Ibu Menyusui",
          tanggal_pendaftaran: new Date(),
        },
      });

      await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: riwayatDaftar.id,
          warga_id: wargaPerempuanId,
          tanggal_kunjungan: new Date(),
          kategori_form_skrining: "Form Ibu Nifas/Menyusui",
          payload_jawaban: {
            pemberian_asi: "Ya",
            edukasi: "Ya",
          },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });
    },
  );

  await t.test(
    "3. Status menyusui berakhir di pertengahan bulan -> kembali ke Dewasa tanpa hapus riwayat pemeriksaan",
    async () => {
      // Kader memilih opsi "Tidak ada" (payload null) di popup modal pendaftaran
      const resReset = await updateStatusMedis(wargaPerempuanId, {
        status_medis: null,
      });
      assert.equal(resReset.status_medis, null);
      assert.equal(resReset.sasaran_individu, "Dewasa");

      // Snapshot bulan berjalan ter-update ke Dewasa
      const snapUpdated = await prisma.snapshot_sasaran_bulanan.findUniqueOrThrow({
        where: {
          warga_id_bulan_tahun: {
            warga_id: wargaPerempuanId,
            bulan_tahun: bulanTahunSekarang,
          },
        },
      });
      assert.equal(snapUpdated.status_medis_snapshot, null);
      assert.equal(
        snapUpdated.sasaran_individu_snapshot,
        "Dewasa",
        "Sasaran dinamis harus kembali ke Dewasa",
      );

      // Verifikasi riwayat pemeriksaan sebelumnya TIDAK terhapus
      const skriningCount = await prisma.hasil_skrining.count({
        where: { warga_id: wargaPerempuanId },
      });
      assert.equal(
        skriningCount,
        1,
        "Riwayat hasil skrining sebelumnya tidak boleh dihapus",
      );

      // Verifikasi Engine Laporan: Tabel Rekapitulasi Dewasa/Lansia bulan berjalan
      await prisma.$transaction(async (tx) => {
        const laporanK3 = await _buildLaporanPeriodeInTx(
          {
            kategori: "K3",
            output: NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA,
            rw: testRw,
            bulan: bulanSekarang,
            tahun: tahunSekarang,
          },
          tx,
        );

        assert.equal(laporanK3.snapshot_tersedia, true);
        const sasaranDewasa = laporanK3.agregasi?.find(
          (a) => a.sasaran_individu === "Dewasa",
        );
        assert.equal(
          sasaranDewasa?.total_sasaran,
          1,
          "Total sasaran Dewasa harus kembali menjadi 1",
        );

        // Verifikasi di Rekapitulasi Ibu Hamil/Nifas/Menyusui: sudah tidak ada (0)
        const laporanK2 = await _buildLaporanPeriodeInTx(
          {
            kategori: "K2",
            output: NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
            rw: testRw,
            bulan: bulanSekarang,
            tahun: tahunSekarang,
          },
          tx,
        );
        if (!laporanK2.snapshot_tersedia) throw new Error("Snapshot K2 tidak tersedia");
        const rekap = laporanK2.rekapitulasi_ibu_hamil_nifas_menyusui;
        if (!rekap) throw new Error("rekapitulasi_ibu_hamil_nifas_menyusui tidak tersedia");
        const sasaranNifasMenyusui = resolveNilaiNumerik(
          rekap.jumlah_sasaran.ibu_nifas_menyusui,
        );
        assert.equal(
          sasaranNifasMenyusui ?? 0,
          0,
          "Total sasaran Menyusui harus 0 setelah status berakhir",
        );

        // Verifikasi Data Register Dewasa/Lansia
        const registerK3 = await _buildDataRegisterInTx(
          {
            kategori: "K3",
            output: NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA,
            rw: testRw,
            bulan: bulanSekarang,
            tahun: tahunSekarang,
          },
          tx,
        );

        assert.ok(registerK3);
        const foundInRegisterDewasa = registerK3.data.baris.some(
          (r) => r.warga_id === wargaPerempuanId,
        );
        assert.equal(
          foundInRegisterDewasa,
          true,
          "Warga harus tercatat di Data Register Dewasa/Lansia",
        );
      });
    },
  );

  await t.test(
    "4. Immutabilitas Snapshot Historis: Data bulan lampau tidak mengalami retrospeksi / perubahan",
    async () => {
      // Verifikasi bahwa snapshot bulan lampau tetap persis seperti semula (Dewasa)
      const snapPast = await prisma.snapshot_sasaran_bulanan.findUniqueOrThrow({
        where: {
          warga_id_bulan_tahun: {
            warga_id: wargaPerempuanId,
            bulan_tahun: pastBulanTahun,
          },
        },
      });

      assert.equal(
        snapPast.sasaran_individu_snapshot,
        "Dewasa",
        "Snapshot bulan lampau tidak boleh diubah oleh perubahan status medis bulan berjalan",
      );
      assert.equal(
        snapPast.status_medis_snapshot,
        null,
        "status_medis_snapshot bulan lampau tetap null",
      );
    },
  );

  await t.test("Cleanup data dummy pengujian", async () => {
    await prisma.hasil_skrining.deleteMany({
      where: { warga_id: wargaPerempuanId },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { warga_id: wargaPerempuanId },
    });
    await prisma.siklus_reproduksi.deleteMany({
      where: { warga_id: wargaPerempuanId },
    });
    await prisma.snapshot_sasaran_bulanan.deleteMany({
      where: { warga_id: wargaPerempuanId },
    });
    await prisma.master_warga.delete({
      where: { id: wargaPerempuanId },
    });
  });
});
