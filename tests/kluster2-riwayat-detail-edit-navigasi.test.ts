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
  status_antrean,
  status_keluarga,
  status_medis,
  status_pernikahan,
} from "@prisma/client";

test("Kluster 2 Riwayat Skrining Detail, Edit, Navigasi, dan Proteksi Data (_Spesifik/Kluster2_Riwayat_Skrining.md §2.9, §2.10, §3.7, §4, §5, §6)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getRiwayatKunjunganPerForm,
    updateHasilSkriningK2,
  } = await import("../src/server/skrining");

  const timestamp = Date.now();
  const today = new Date();
  today.setHours(10, 0, 0, 0);

  // Tanggal 3 hari lalu (masih bulan berjalan)
  const tglTigaHariLalu = new Date(today);
  tglTigaHariLalu.setDate(tglTigaHariLalu.getDate() - 3);

  // Tanggal 60 hari lalu (bulan lampau / periode laporan ditutup)
  const tglBulanLampau = new Date(today);
  tglBulanLampau.setDate(tglBulanLampau.getDate() - 60);

  // 1. Setup Test Data: Warga Balita
  const tglLahir = new Date(today);
  tglLahir.setMonth(tglLahir.getMonth() - 24);

  const warga = await prisma.master_warga.create({
    data: {
      nik: `7301${String(timestamp).slice(-12)}`,
      nama: `Balita Navigasi Test ${timestamp}`,
      no_kk: `7301${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahir,
      rt_rw: "03/05",
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keluarga: status_keluarga.ANAK,
      status_medis: null,
    },
  });

  // Pendaftaran 1 (Hari ini)
  const pendaftaran1 = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: warga.id,
      nomor_antrean: "A-021",
      sasaran_saat_daftar: "Bayi/Balita/Apras",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: today,
      waktu_daftar: today,
      waktu_selesai: today,
      rt_rw_saat_daftar: "03/05",
    },
  });

  // Hasil Skrining 1 (Form Bayi/Balita/Apras hari ini)
  const hasil1 = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaran1.id,
      warga_id: warga.id,
      tanggal_kunjungan: today,
      kategori_form_skrining: "Form Bayi/Balita/Apras",
      payload_jawaban: {
        nama: warga.nama,
        nik: warga.nik,
        usia: 2,
        usia_bulan: 24,
        berat_badan: 12.5,
        tinggi_badan: 88,
        tbc_batuk_lama: false,
        tbc_berat_badan_turun: false,
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  // Pendaftaran 2 (3 hari lalu)
  const pendaftaran2 = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: warga.id,
      nomor_antrean: "A-022",
      sasaran_saat_daftar: "Bayi/Balita/Apras",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: tglTigaHariLalu,
      waktu_daftar: tglTigaHariLalu,
      waktu_selesai: tglTigaHariLalu,
      rt_rw_saat_daftar: "03/05",
    },
  });

  // Hasil Skrining 2 (Form Bayi/Balita/Apras 3 hari lalu)
  const hasil2 = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaran2.id,
      warga_id: warga.id,
      tanggal_kunjungan: tglTigaHariLalu,
      kategori_form_skrining: "Form Bayi/Balita/Apras",
      payload_jawaban: {
        nama: warga.nama,
        nik: warga.nik,
        usia: 2,
        usia_bulan: 24,
        berat_badan: 12.2,
        tinggi_badan: 87.5,
        tbc_batuk_lama: false,
        tbc_berat_badan_turun: false,
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  // Pendaftaran 3 & Hasil Skrining 3 (Periode Lampau / Closed Reporting Period)
  const pendaftaran3 = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: warga.id,
      nomor_antrean: "A-023",
      sasaran_saat_daftar: "Bayi/Balita/Apras",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: tglBulanLampau,
      waktu_daftar: tglBulanLampau,
      waktu_selesai: tglBulanLampau,
      rt_rw_saat_daftar: "03/05",
    },
  });

  const hasil3 = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaran3.id,
      warga_id: warga.id,
      tanggal_kunjungan: tglBulanLampau,
      kategori_form_skrining: "Form Bayi/Balita/Apras",
      payload_jawaban: {
        nama: warga.nama,
        nik: warga.nik,
        usia: 2,
        usia_bulan: 22,
        berat_badan: 11.5,
        tinggi_badan: 85,
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  try {
    // Test 1: Navigasi Riwayat per Form & Pagination Kunjungan (§4.1, §4.2)
    await t.test("§4.1 & §4.2 Pagination riwayat kunjungan berdasarkan tanggal_kunjungan terurut DESC tanpa duplikasi", async () => {
      const visits = await getRiwayatKunjunganPerForm(warga.id, "Form Bayi/Balita/Apras");

      // Terdapat 3 kunjungan tersimpan
      assert.equal(visits.length, 3);

      // Kunjungan paling baru berada di index 0 (DESC)
      assert.equal(visits[0]!.hasilSkriningId, hasil1.id);
      assert.equal(visits[0]!.tanggalKunjungan, today.toISOString().slice(0, 10));
      assert.equal(visits[0]!.sasaranSaatDaftar, "Bayi/Balita/Apras");

      // Kunjungan berikutnya
      assert.equal(visits[1]!.hasilSkriningId, hasil2.id);
      assert.equal(visits[1]!.tanggalKunjungan, tglTigaHariLalu.toISOString().slice(0, 10));

      assert.equal(visits[2]!.hasilSkriningId, hasil3.id);
      assert.equal(visits[2]!.tanggalKunjungan, tglBulanLampau.toISOString().slice(0, 10));
    });

    // Test 2: Empty State pada Dropdown Jenis Form Skrining (§4.6)
    await t.test("§4.6 Empty State 'No Data' ketika warga tidak memiliki riwayat form yang dipilih", async () => {
      // Warga Balita tidak memiliki riwayat Form Ibu Hamil
      const visitsIbuHamil = await getRiwayatKunjunganPerForm(warga.id, "Form Ibu Hamil");
      assert.equal(visitsIbuHamil.length, 0, "Harus menghasilkan array kosong (No Data)");

      // Juga tidak memiliki riwayat Form Anak/Remaja
      const visitsAnakRemaja = await getRiwayatKunjunganPerForm(warga.id, "Form Anak/Remaja");
      assert.equal(visitsAnakRemaja.length, 0, "Harus menghasilkan array kosong (No Data)");
    });

    // Test 3: Pengeditan Riwayat pada Record Periode Aktif (§5.1, §5.4)
    await t.test("§5.1 & §5.4 Pengeditan record riwayat periode aktif memperbarui record yang sama tanpa membuat record baru", async () => {
      const updateResult = await updateHasilSkriningK2(
        hasil1.id,
        {
          berat_badan: 13.0,
          tinggi_badan: 89,
          // Nyalakan gejala TBC
          batuk_terus_menerus: "Ya",
          demam_lebih_2_minggu: "Ya",
        },
        "Kader Test",
        "Meja Kluster 2"
      );

      assert.equal(updateResult.success, true);
      assert.equal(updateResult.kesimpulanRujukan, true, "Wajib rujuk karena TBC positif");
      assert.equal(updateResult.indikatorTbcPositif, true, "TBC positif karena >= 2 gejala");

      // Verifikasi record di database diperbarui
      const reloaded = await prisma.hasil_skrining.findUniqueOrThrow({
        where: { id: hasil1.id },
      });
      const payload = reloaded.payload_jawaban as Record<string, unknown>;
      assert.equal(payload.berat_badan, 13.0);
      assert.equal(payload.tinggi_badan, 89);
      assert.equal(reloaded.kesimpulan_rujukan, true);
      assert.equal(reloaded.indikator_tbc_positif, true);

      // Verifikasi total record tidak bertambah (§5.1: tidak membuat record history baru)
      const count = await prisma.hasil_skrining.count({
        where: { warga_id: warga.id, kategori_form_skrining: "Form Bayi/Balita/Apras" },
      });
      assert.equal(count, 3);
    });

    // Test 4: Field Identitas Absolut & Locked Tidak Boleh Ditimpa (§2.9, _Global/04.md §18)
    await t.test("§2.9 Field identitas absolut & snapshot usia tetap terkunci (locked) dan tidak dapat dimanipulasi", async () => {
      await updateHasilSkriningK2(
        hasil1.id,
        {
          nama: "Nama Diretas",
          nik: "9999999999999999",
          usia: 99,
          usia_bulan: 999,
          berat_badan: 13.5,
        },
        "Kader Test",
        "Meja Kluster 2"
      );

      const reloaded = await prisma.hasil_skrining.findUniqueOrThrow({
        where: { id: hasil1.id },
      });
      const payload = reloaded.payload_jawaban as Record<string, unknown>;

      // Field yang diizinkan berubah
      assert.equal(payload.berat_badan, 13.5);
      // Field identitas absolut & locked TETAP nilai asli (tidak tertimpa)
      assert.equal(payload.nama, warga.nama);
      assert.equal(payload.nik, warga.nik);
      assert.equal(payload.usia, 2);
      assert.equal(payload.usia_bulan, 24);
    });

    // Test 5: Aturan Immutability Record Periode Lampau (§3.7, _Global/03.md §17.2)
    await t.test("§3.7 & _Global/03.md §17.2 Backend menolak perubahan pada record arsip periode laporan yang telah berlalu (immutable)", async () => {
      await assert.rejects(
        async () => {
          await updateHasilSkriningK2(
            hasil3.id,
            { berat_badan: 15.0 },
            "Kader Test",
            "Meja Kluster 2"
          );
        },
        {
          name: "Error",
          message: /Record hasil skrining pada periode laporan yang telah berlalu bersifat tetap \(immutable\)/,
        }
      );
    });
  } finally {
    // Cleanup test data
    await prisma.log_aktivitas.deleteMany({
      where: { deskripsi_aktivitas: { contains: warga.nama } },
    });
    await prisma.hasil_skrining.deleteMany({
      where: { id: { in: [hasil1.id, hasil2.id, hasil3.id] } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { id: { in: [pendaftaran1.id, pendaftaran2.id, pendaftaran3.id] } },
    });
    await prisma.master_warga.deleteMany({
      where: { id: warga.id },
    });
  }
});
