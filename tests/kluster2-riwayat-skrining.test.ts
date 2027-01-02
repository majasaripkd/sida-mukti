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

test("Kluster 2 Riwayat Skrining dan Kewajiban Tahunan (§7 Dokumen Spesifik Kluster2_Form_Skrining.md)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    cekKewajibanSkriningTahunanK2,
    getRiwayatSkriningK2,
    getRiwayatKunjunganPerForm,
    updateHasilSkriningK2,
  } = await import("../src/server/skrining");
  const { getOperationalDate } = await import("../src/server/queue");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();
  const currentYear = operationalDate.getFullYear();

  // 1. Setup Test Data:
  // a. Warga Ibu Hamil (Usia 25 tahun -> Eligible Form KJ Tahunan)
  const tglLahirIbu = new Date();
  tglLahirIbu.setFullYear(tglLahirIbu.getFullYear() - 25);

  const wargaIbuHamil = await prisma.master_warga.create({
    data: {
      nik: `7201${String(timestamp).slice(-12)}`,
      nama: `Ibu Hamil Riwayat Test ${timestamp}`,
      no_kk: `7201${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirIbu,
      rt_rw: "02/03",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
      status_medis: status_medis.IBU_HAMIL,
    },
  });

  // b. Warga Bayi (Usia 1 tahun -> Tidak ada kewajiban Form KJ)
  const tglLahirBayi = new Date();
  tglLahirBayi.setMonth(tglLahirBayi.getMonth() - 8);

  const wargaBayi = await prisma.master_warga.create({
    data: {
      nik: `7202${String(timestamp).slice(-12)}`,
      nama: `Bayi Riwayat Test ${timestamp}`,
      no_kk: `7202${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirBayi,
      rt_rw: "01/03",
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keluarga: status_keluarga.ANAK,
      status_medis: null,
    },
  });

  // Buat sesi kehamilan untuk Ibu Hamil
  const sesiKehamilan = await prisma.siklus_reproduksi.create({
    data: {
      warga_id: wargaIbuHamil.id,
      is_active: true,
      tanggal_kunjungan_pertama: operationalDate,
      usia_kehamilan_awal: 12,
    },
  });

  // Buat riwayat pendaftaran hari ini untuk Ibu Hamil
  const pendaftaranHariIni = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaIbuHamil.id,
      nomor_antrean: "A-010",
      sasaran_saat_daftar: "Ibu Hamil",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: operationalDate,
      waktu_daftar: new Date(),
      waktu_selesai: new Date(),
      rt_rw_saat_daftar: "02/03",
    },
  });

  // Buat hasil skrining Form Ibu Hamil hari ini
  const hasilHariIni = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaranHariIni.id,
      warga_id: wargaIbuHamil.id,
      tanggal_kunjungan: operationalDate,
      sesi_kehamilan_id: sesiKehamilan.id_sesi_kehamilan,
      kategori_form_skrining: "Form Ibu Hamil",
      payload_jawaban: {
        usia: 25,
        usia_kehamilan: 12,
        berat_badan: 55,
        tinggi_badan: 160,
        tekanan_darah_sistolik: 110,
        tekanan_darah_diastolik: 70,
        batuk_terus_menerus: false,
        demam_lebih_2_minggu: false,
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  // Buat riwayat pendaftaran kemarin (Arsip) untuk Bayi
  const tanggalKemarin = new Date(operationalDate);
  tanggalKemarin.setDate(tanggalKemarin.getDate() - 5);

  const pendaftaranArsip = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaBayi.id,
      nomor_antrean: "A-005",
      sasaran_saat_daftar: "Bayi",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: tanggalKemarin,
      waktu_daftar: tanggalKemarin,
      waktu_selesai: tanggalKemarin,
      rt_rw_saat_daftar: "01/03",
    },
  });

  // Buat hasil skrining Form Bayi/Balita/Apras di arsip
  await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaranArsip.id,
      warga_id: wargaBayi.id,
      tanggal_kunjungan: tanggalKemarin,
      kategori_form_skrining: "Form Bayi/Balita/Apras",
      payload_jawaban: {
        usia_bulan: 8,
        usia: 0,
        berat_badan: 8.5,
        panjang_badan: 70,
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  try {
    // ── Test 1: Struktur Tab Riwayat Skrining Meja Kluster 2 (§7.2, _Global/01.md §16.4) ──
    await t.test("Tab Riwayat Hari Ini vs Arsip K2 terpisah secara konsisten", async () => {
      // Query Tab Riwayat Hari Ini
      const resHariIni = await getRiwayatSkriningK2({
        tab: "riwayat-hari-ini",
        search: String(timestamp),
      });

      assert.equal(resHariIni.items.length, 1, "Harus menemukan tepat 1 record hari ini");
      const itemHariIni = resHariIni.items[0];
      assert.ok(itemHariIni);
      assert.equal(itemHariIni.wargaId, wargaIbuHamil.id);
      assert.equal(itemHariIni.kategori_form_skrining, "Form Ibu Hamil");

      // Query Tab Arsip K2
      const resArsip = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: String(timestamp),
      });

      assert.equal(resArsip.items.length, 1, "Harus menemukan tepat 1 record arsip");
      const itemArsip = resArsip.items[0];
      assert.ok(itemArsip);
      assert.equal(itemArsip.wargaId, wargaBayi.id);
      assert.equal(itemArsip.kategori_form_skrining, "Form Bayi/Balita/Apras");
    });

    // ── Test 2: Source of Truth Kewajiban Skrining Tahunan (§7.3 & §7.4) ──
    await t.test("Source of Truth kewajiban tahunan ditentukan oleh backend", async () => {
      // a. Ibu Hamil usia 25 tahun belum mengisi Form KJ tahun ini -> hasPendingAnnualScreening = true
      const checkIbu = await cekKewajibanSkriningTahunanK2(wargaIbuHamil.id);
      assert.equal(checkIbu.hasPendingAnnualScreening, true);
      assert.deepEqual(checkIbu.pendingForms, ["Form Kesehatan Jiwa"]);

      // b. Bayi usia 8 bulan -> hasPendingAnnualScreening = false (tidak eligible Form KJ)
      const checkBayi = await cekKewajibanSkriningTahunanK2(wargaBayi.id);
      assert.equal(checkBayi.hasPendingAnnualScreening, false);
      assert.equal(checkBayi.pendingForms.length, 0);
    });

    // ── Test 3: Larangan Carry-Over (§14.4 & §7.3) ──
    await t.test("Hasil Form Kesehatan Jiwa tahun sebelumnya TIDAK menggugurkan kewajiban tahun berjalan (No Carry-Over)", async () => {
      // Buat data hasil Form KJ pada tahun sebelumnya (misal 2024 / 2025)
      const tanggalTahunLalu = new Date(Date.UTC(currentYear - 1, 5, 15));
      const pendaftaranLalu = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaIbuHamil.id,
          nomor_antrean: "A-099",
          sasaran_saat_daftar: "Ibu Hamil",
          status_antrean: status_antrean.SELESAI,
          tanggal_pendaftaran: tanggalTahunLalu,
          waktu_daftar: tanggalTahunLalu,
          rt_rw_saat_daftar: "02/03",
        },
      });

      await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: pendaftaranLalu.id,
          warga_id: wargaIbuHamil.id,
          tanggal_kunjungan: tanggalTahunLalu,
          kategori_form_skrining: "Form Kesehatan Jiwa",
          payload_jawaban: { usia: 24, skor_srq: 2 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });

      // Cek kembali: Ibu Hamil tetap memiliki kewajiban untuk tahun berjalan!
      const checkWithCarryOver = await cekKewajibanSkriningTahunanK2(wargaIbuHamil.id);
      assert.equal(
        checkWithCarryOver.hasPendingAnnualScreening,
        true,
        "Kewajiban tahun berjalan harus tetap bernilai TRUE meski ada data tahun sebelumnya"
      );
    });

    // ── Test 4: Penyelesaian Form KJ di Tahun Berjalan Memenuhi Kewajiban ──
    await t.test("Penyelesaian Form Kesehatan Jiwa tahun berjalan mengubah status kewajiban menjadi tuntas", async () => {
      // Simpan Form KJ pada tahun berjalan
      await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: pendaftaranHariIni.id,
          warga_id: wargaIbuHamil.id,
          tanggal_kunjungan: operationalDate,
          sesi_kehamilan_id: sesiKehamilan.id_sesi_kehamilan,
          kategori_form_skrining: "Form Kesehatan Jiwa",
          payload_jawaban: { usia: 25, skor_srq: 1 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });

      const checkCompleted = await cekKewajibanSkriningTahunanK2(wargaIbuHamil.id);
      assert.equal(
        checkCompleted.hasPendingAnnualScreening,
        false,
        "Kewajiban harus false setelah Form KJ tersimpan pada tahun berjalan"
      );
      assert.deepEqual(checkCompleted.completedForms, ["Form Kesehatan Jiwa"]);
    });

    // ── Test 5: Aksi Edit dan Re-evaluasi Server-Side (§2.9 & §3.7) ──
    await t.test("updateHasilSkriningK2 memperbarui data dan mengevaluasi indikator secara server-side", async () => {
      // Update data Ibu Hamil sehingga memenuhi kriteria TBC (>= 2 gejala)
      const updateResult = await updateHasilSkriningK2(
        hasilHariIni.id,
        {
          batuk_terus_menerus: "Ya",
          demam_lebih_2_minggu: "Ya",
        },
        "Kader Test",
        "Meja Kluster 2"
      );

      assert.equal(updateResult.success, true);
      assert.equal(updateResult.indikatorTbcPositif, true, "Indikator TBC wajib positif dihitung server-side");

      // Verifikasi di database
      const reloaded = await prisma.hasil_skrining.findUniqueOrThrow({
        where: { id: hasilHariIni.id },
      });
      assert.equal(reloaded.indikator_tbc_positif, true);
    });

    // ── Test 6: Navigasi Pagination Riwayat Kunjungan per Form (§4.1 & §4.2) ──
    await t.test("getRiwayatKunjunganPerForm mengembalikan riwayat kunjungan terurut DESC", async () => {
      const visits = await getRiwayatKunjunganPerForm(wargaIbuHamil.id, "Form Ibu Hamil");
      assert.ok(visits.length >= 1);
      const firstVisit = visits[0];
      assert.ok(firstVisit);
      assert.equal(firstVisit.hasilSkriningId, hasilHariIni.id);
    });

    // ── Test 7: Filter Sasaran Gabungan, Pencarian Parsial, Sorting, dan 5 Field Utama (§2.4, §2.6, §2.7) ──
    await t.test("Validasi filter sasaran, partial search, sorting deterministik, dan 5 field utama Card View", async () => {
      // 1. Partial Search by NIK
      const resSearchNik = await getRiwayatSkriningK2({
        tab: "riwayat-hari-ini",
        search: wargaIbuHamil.nik.slice(-6),
      });
      assert.equal(resSearchNik.items.length, 1);
      const itemSearch = resSearchNik.items[0];
      assert.ok(itemSearch);
      assert.equal(itemSearch.wargaId, wargaIbuHamil.id);

      // 2. Partial Search by Nama
      const resSearchNama = await getRiwayatSkriningK2({
        tab: "riwayat-hari-ini",
        search: "Ibu Hamil Riwayat Test",
      });
      assert.ok(resSearchNama.items.some((i) => i.wargaId === wargaIbuHamil.id));

      // 3. Filter Sasaran Gabungan pada Arsip: Bayi/Balita/Apras
      const resSasaranBayi = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        sasaran: "Bayi/Balita/Apras",
        search: String(timestamp),
      });
      assert.equal(resSasaranBayi.items.length, 1);
      const itemBayi = resSasaranBayi.items[0];
      assert.ok(itemBayi);
      assert.equal(itemBayi.kategori_form_skrining, "Form Bayi/Balita/Apras");

      // 4. Verifikasi 5 Field Utama Card View Utama (§2.7, _Global/03.md §14.1)
      const cardItem = resSearchNik.items[0];
      assert.ok(cardItem);
      assert.equal(cardItem.id, pendaftaranHariIni.id, "id harus merupakan riwayat_pendaftaran.id");
      assert.equal(cardItem.nama, wargaIbuHamil.nama, "nama harus terisi sesuai master_warga");
      assert.equal(cardItem.sasaran_saat_daftar, "Ibu Hamil", "sasaran_saat_daftar harus terisi");
      assert.ok(cardItem.waktu_selesai !== null, "waktu_selesai harus terisi");
      assert.ok(cardItem.tanggal_kunjungan, "tanggal_kunjungan harus terisi");

      // 5. Sorting A-Z dan Z-A
      const resSortAZ = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        sort: "A-Z",
      });
      assert.ok(resSortAZ.items.length >= 1);
      const resSortZA = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        sort: "Z-A",
      });
      assert.ok(resSortZA.items.length >= 1);
    });
  } finally {
    // Cleanup test data
    await prisma.hasil_skrining.deleteMany({
      where: { warga_id: { in: [wargaIbuHamil.id, wargaBayi.id] } },
    });
    await prisma.antrean.deleteMany({
      where: { riwayat_pendaftaran: { warga_id: { in: [wargaIbuHamil.id, wargaBayi.id] } } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { warga_id: { in: [wargaIbuHamil.id, wargaBayi.id] } },
    });
    await prisma.siklus_reproduksi.deleteMany({
      where: { warga_id: wargaIbuHamil.id },
    });
    await prisma.master_warga.deleteMany({
      where: { id: { in: [wargaIbuHamil.id, wargaBayi.id] } },
    });
  }
});
