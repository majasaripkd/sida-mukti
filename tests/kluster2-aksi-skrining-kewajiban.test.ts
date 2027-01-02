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
  kategori_pelayanan_skrining,
} from "@prisma/client";

test("Kluster 2: Aksi Skrining dan Aturan Kewajiban Skrining (_Spesifik/Kluster2_Riwayat_Skrining.md §2.8 & §7)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    cekKewajibanSkriningTahunanK2,
    validasiAksiSkriningK2,
    getRiwayatSkriningK2,
  } = await import("../src/server/skrining");
  const { getOperationalDate, getQueueScreeningContext } = await import("../src/server/queue");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();
  const currentYear = operationalDate.getFullYear();

  // 1. Setup Test Data:
  // a. Warga Ibu Hamil Usia 24 (Eligible)
  const tglLahirIbuEligible = new Date();
  tglLahirIbuEligible.setFullYear(tglLahirIbuEligible.getFullYear() - 24);

  const wargaIbuEligible = await prisma.master_warga.create({
    data: {
      nik: `7211${String(timestamp).slice(-12)}`,
      nama: `Ibu Eligible Test ${timestamp}`,
      no_kk: `7211${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirIbuEligible,
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
      status_medis: status_medis.IBU_HAMIL,
    },
  });

  // b. Warga Ibu Hamil Usia < 18 (Misal 16 tahun -> Tidak Eligible Form KJ karena usia < 18)
  const tglLahirIbuMuda = new Date();
  tglLahirIbuMuda.setFullYear(tglLahirIbuMuda.getFullYear() - 16);

  const wargaIbuMuda = await prisma.master_warga.create({
    data: {
      nik: `7212${String(timestamp).slice(-12)}`,
      nama: `Ibu Remaja Test ${timestamp}`,
      no_kk: `7212${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirIbuMuda,
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
      status_medis: status_medis.IBU_HAMIL,
    },
  });

  // c. Warga Lansia Perempuan Usia 65 (Batas Atas Status Medis 59 tahun -> Tidak Eligible di K2)
  const tglLahirLansia = new Date();
  tglLahirLansia.setFullYear(tglLahirLansia.getFullYear() - 65);

  const wargaLansia = await prisma.master_warga.create({
    data: {
      nik: `7213${String(timestamp).slice(-12)}`,
      nama: `Lansia Perempuan Test ${timestamp}`,
      no_kk: `7213${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirLansia,
      rt_rw: "02/01",
      status_pernikahan: status_pernikahan.CERAI_MATI,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_medis: status_medis.IBU_MENYUSUI, // stale medis
    },
  });

  // d. Warga Anak Laki-Laki (Tidak Eligible di K2 untuk Form KJ)
  const tglLahirAnak = new Date();
  tglLahirAnak.setFullYear(tglLahirAnak.getFullYear() - 8);

  const wargaAnak = await prisma.master_warga.create({
    data: {
      nik: `7214${String(timestamp).slice(-12)}`,
      nama: `Anak Laki-Laki Test ${timestamp}`,
      no_kk: `7214${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirAnak,
      rt_rw: "03/01",
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keluarga: status_keluarga.ANAK,
      status_medis: null,
    },
  });

  // Sesi kehamilan untuk Ibu Eligible
  const sesiKehamilan = await prisma.siklus_reproduksi.create({
    data: {
      warga_id: wargaIbuEligible.id,
      is_active: true,
      tanggal_kunjungan_pertama: operationalDate,
      usia_kehamilan_awal: 10,
    },
  });

  // Riwayat pendaftaran & hasil skrining Form Ibu Hamil hari ini
  const pendaftaranHariIni = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaIbuEligible.id,
      nomor_antrean: "A-050",
      sasaran_saat_daftar: "Ibu Hamil",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: operationalDate,
      waktu_daftar: new Date(),
      waktu_selesai: new Date(),
      rt_rw_saat_daftar: "01/01",
    },
  });

  const hasilSkriningUtama = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaranHariIni.id,
      warga_id: wargaIbuEligible.id,
      tanggal_kunjungan: operationalDate,
      sesi_kehamilan_id: sesiKehamilan.id_sesi_kehamilan,
      kategori_form_skrining: "Form Ibu Hamil",
      payload_jawaban: { usia: 24, berat_badan: 54, tinggi_badan: 158 },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  try {
    // ── Test 1: Source of Truth Kewajiban Skrining Backend (§7.1, §7.2, _Global/04.md §4, §11.2, §14.1) ──
    await t.test("Status kewajiban skrining ditentukan secara murni dari hasil_skrining dan aturan eligibility backend", async () => {
      // 1. Ibu Eligible usia 24 belum skrining Form KJ -> Kewajiban = TRUE
      const checkEligible = await cekKewajibanSkriningTahunanK2(wargaIbuEligible.id);
      assert.equal(checkEligible.hasPendingAnnualScreening, true);
      assert.deepEqual(checkEligible.pendingForms, ["Form Kesehatan Jiwa"]);

      // 2. Ibu di bawah 18 tahun (16 tahun) -> Kewajiban = FALSE (§14.1 Batas usia minimal 18 tahun)
      const checkMuda = await cekKewajibanSkriningTahunanK2(wargaIbuMuda.id);
      assert.equal(checkMuda.hasPendingAnnualScreening, false);
      assert.equal(checkMuda.pendingForms.length, 0);

      // 3. Lansia usia 65 tahun -> Kewajiban K2 = FALSE (§4.6 Batas atas status medis 59 tahun, §11.2.2 Larangan mutlak meja K2)
      const checkLansia = await cekKewajibanSkriningTahunanK2(wargaLansia.id);
      assert.equal(checkLansia.hasPendingAnnualScreening, false);
      assert.equal(checkLansia.pendingForms.length, 0);

      // 4. Anak Laki-Laki -> Kewajiban K2 = FALSE
      const checkAnak = await cekKewajibanSkriningTahunanK2(wargaAnak.id);
      assert.equal(checkAnak.hasPendingAnnualScreening, false);
      assert.equal(checkAnak.pendingForms.length, 0);
    });

    // ── Test 2: Larangan Carry-Over Kewajiban Tahunan (_Global/04.md §14.4 & _Global/05.md §3.1, §7.2) ──
    await t.test("Skrining tahun lalu TIDAK menggugurkan kewajiban tahun berjalan (Larangan Carry-Over)", async () => {
      const tanggalTahunLalu = new Date(Date.UTC(currentYear - 1, 6, 20));
      const pendaftaranLalu = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaIbuEligible.id,
          nomor_antrean: "A-001",
          sasaran_saat_daftar: "Ibu Hamil",
          status_antrean: status_antrean.SELESAI,
          tanggal_pendaftaran: tanggalTahunLalu,
          waktu_daftar: tanggalTahunLalu,
          rt_rw_saat_daftar: "01/01",
        },
      });

      await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: pendaftaranLalu.id,
          warga_id: wargaIbuEligible.id,
          tanggal_kunjungan: tanggalTahunLalu,
          kategori_form_skrining: "Form Kesehatan Jiwa",
          payload_jawaban: { usia: 23, skor_srq: 0 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });

      // Pengecekan riwayat tahun berjalan: tetap wajib!
      const checkCarryOver = await cekKewajibanSkriningTahunanK2(wargaIbuEligible.id);
      assert.equal(checkCarryOver.hasPendingAnnualScreening, true);
    });

    // ── Test 3: Visibilitas Tombol Skrining pada Riwayat Skrining (§2.8 & §7.1) ──
    await t.test("Tombol Skrining hanya muncul pada riwayat warga dengan kewajiban tahunan belum tuntas", async () => {
      const res = await getRiwayatSkriningK2({
        tab: "riwayat-hari-ini",
        search: wargaIbuEligible.nik,
      });

      assert.equal(res.items.length, 1);
      const item = res.items[0];
      assert.ok(item);
      assert.equal(
        item.hasPendingAnnualScreening,
        true,
        "hasPendingAnnualScreening harus true sehingga tombol Skrining ditampilkan"
      );
      assert.equal(item.pendingForm, "Form Kesehatan Jiwa");
    });

    // ── Test 4: Validasi Aksi Skrining saat Antrean TIDAK Dipanggil/Sedang Diperiksa (§2.8) ──
    await t.test("validasiAksiSkriningK2 menolak pembukaan form (canOpenForm = false) jika antrean Menunggu / Selesai / Tidak Ada", async () => {
      // Skenario A: Tanpa antrean aktif hari ini
      const checkTanpaAntrean = await validasiAksiSkriningK2(wargaIbuEligible.id, pendaftaranHariIni.id);
      assert.equal(checkTanpaAntrean.hasPendingAnnualScreening, true);
      assert.equal(
        checkTanpaAntrean.canOpenForm,
        false,
        "canOpenForm wajib false jika tidak ada antrean berstatus Dipanggil/Sedang Diperiksa"
      );
      assert.equal(checkTanpaAntrean.antreanId, null);

      // Skenario B: Antrean aktif hari ini berstatus MENUNGGU
      const antreanMenunggu = await prisma.antrean.create({
        data: {
          nomor_antrean: 51,
          kategori: kategori_pelayanan_skrining.KLUSTER_2,
          tanggal_operasional: operationalDate,
          status: status_antrean.MENUNGGU,
          riwayat_pendaftaran_id: pendaftaranHariIni.id,
        },
      });

      const checkMenunggu = await validasiAksiSkriningK2(wargaIbuEligible.id, pendaftaranHariIni.id);
      assert.equal(
        checkMenunggu.canOpenForm,
        false,
        "Antrean Menunggu tidak boleh membuka form skrining"
      );

      // Skenario C: Antrean aktif hari ini berstatus DILEWATI
      await prisma.antrean.update({
        where: { id: antreanMenunggu.id },
        data: { status: status_antrean.DILEWATI },
      });

      const checkDilewati = await validasiAksiSkriningK2(wargaIbuEligible.id, pendaftaranHariIni.id);
      assert.equal(
        checkDilewati.canOpenForm,
        false,
        "Antrean Dilewati tidak boleh membuka form skrining"
      );

      // Skenario D: Antrean aktif hari ini berstatus SELESAI
      await prisma.antrean.update({
        where: { id: antreanMenunggu.id },
        data: { status: status_antrean.SELESAI },
      });

      const checkSelesai = await validasiAksiSkriningK2(wargaIbuEligible.id, pendaftaranHariIni.id);
      assert.equal(
        checkSelesai.canOpenForm,
        false,
        "Antrean Selesai tidak boleh membuka form skrining"
      );

      // Cleanup antrean sementara
      await prisma.antrean.delete({ where: { id: antreanMenunggu.id } });
    });

    // ── Test 5: Validasi Aksi Skrining saat Antrean Dipanggil atau Sedang Diperiksa (§2.8) ──
    await t.test("validasiAksiSkriningK2 mengizinkan pembukaan form (canOpenForm = true) jika antrean Dipanggil atau Sedang Diperiksa", async () => {
      // Skenario A: Status DIPANGGIL
      const antreanDipanggil = await prisma.antrean.create({
        data: {
          nomor_antrean: 52,
          kategori: kategori_pelayanan_skrining.KLUSTER_2,
          tanggal_operasional: operationalDate,
          status: status_antrean.DIPANGGIL,
          riwayat_pendaftaran_id: pendaftaranHariIni.id,
        },
      });

      const checkDipanggil = await validasiAksiSkriningK2(wargaIbuEligible.id, pendaftaranHariIni.id);
      assert.equal(checkDipanggil.hasPendingAnnualScreening, true);
      assert.equal(checkDipanggil.canOpenForm, true, "canOpenForm harus true saat status DIPANGGIL");
      assert.equal(checkDipanggil.antreanId, antreanDipanggil.id);
      assert.equal(checkDipanggil.statusAntrean, status_antrean.DIPANGGIL);

      // Skenario B: Status SEDANG_DIPERIKSA
      await prisma.antrean.update({
        where: { id: antreanDipanggil.id },
        data: { status: status_antrean.SEDANG_DIPERIKSA },
      });

      const checkDiperiksa = await validasiAksiSkriningK2(wargaIbuEligible.id, pendaftaranHariIni.id);
      assert.equal(checkDiperiksa.hasPendingAnnualScreening, true);
      assert.equal(checkDiperiksa.canOpenForm, true, "canOpenForm harus true saat status SEDANG_DIPERIKSA");
      assert.equal(checkDiperiksa.antreanId, antreanDipanggil.id);
      assert.equal(checkDiperiksa.statusAntrean, status_antrean.SEDANG_DIPERIKSA);

      // Skenario C: Verifikasi getQueueScreeningContext mengizinkan form dirender (§23.3)
      const context = await getQueueScreeningContext(antreanDipanggil.id, "KLUSTER_2");
      assert.ok(context);
      assert.equal(context.queueId, antreanDipanggil.id);

      // Cleanup antrean
      await prisma.antrean.delete({ where: { id: antreanDipanggil.id } });
    });

    // ── Test 6: Invariant Security Backend (§23.3) ──
    await t.test("getQueueScreeningContext menolak antrean yang belum Dipanggil (Menunggu/Dilewati/Selesai)", async () => {
      const pendaftaranBlocked = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaIbuEligible.id,
          nomor_antrean: "A-053",
          sasaran_saat_daftar: "Ibu Hamil",
          status_antrean: status_antrean.MENUNGGU,
          tanggal_pendaftaran: operationalDate,
          waktu_daftar: new Date(),
          rt_rw_saat_daftar: "01/01",
        },
      });

      const antreanBlocked = await prisma.antrean.create({
        data: {
          nomor_antrean: 53,
          kategori: kategori_pelayanan_skrining.KLUSTER_2,
          tanggal_operasional: operationalDate,
          status: status_antrean.MENUNGGU,
          riwayat_pendaftaran_id: pendaftaranBlocked.id,
        },
      });

      await assert.rejects(
        async () => {
          await getQueueScreeningContext(antreanBlocked.id, "KLUSTER_2");
        },
        /Form skrining hanya dapat dibuka untuk antrean yang telah Dipanggil/,
        "Backend wajib memblokir form skrining bagi antrean Menunggu"
      );

      await prisma.antrean.delete({ where: { id: antreanBlocked.id } });
      await prisma.riwayat_pendaftaran.delete({ where: { id: pendaftaranBlocked.id } });
    });

    // ── Test 7: Penyelesaian Form KJ Menuntaskan Kewajiban (§7.1, §14.2) ──
    await t.test("Menyimpan Form Kesehatan Jiwa pada tahun berjalan menuntaskan kewajiban skrining", async () => {
      await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: pendaftaranHariIni.id,
          warga_id: wargaIbuEligible.id,
          tanggal_kunjungan: operationalDate,
          sesi_kehamilan_id: sesiKehamilan.id_sesi_kehamilan,
          kategori_form_skrining: "Form Kesehatan Jiwa",
          payload_jawaban: { usia: 24, skor_srq: 0 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });

      const checkTuntas = await cekKewajibanSkriningTahunanK2(wargaIbuEligible.id);
      assert.equal(checkTuntas.hasPendingAnnualScreening, false);
      assert.deepEqual(checkTuntas.completedForms, ["Form Kesehatan Jiwa"]);

      const checkAksiTuntas = await validasiAksiSkriningK2(wargaIbuEligible.id, pendaftaranHariIni.id);
      assert.equal(checkAksiTuntas.hasPendingAnnualScreening, false);
      assert.equal(checkAksiTuntas.canOpenForm, false);

      // Pada Card View Riwayat Skrining: hasPendingAnnualScreening bernilai false
      const res = await getRiwayatSkriningK2({
        tab: "riwayat-hari-ini",
        search: wargaIbuEligible.nik,
      });
      const item = res.items.find((i) => i.hasilSkriningId === hasilSkriningUtama.id);
      assert.ok(item);
      assert.equal(item.hasPendingAnnualScreening, false, "Tombol skrining tidak boleh tampil setelah tuntas");
    });
  } finally {
    // Cleanup seluruh test data
    await prisma.hasil_skrining.deleteMany({
      where: {
        warga_id: {
          in: [wargaIbuEligible.id, wargaIbuMuda.id, wargaLansia.id, wargaAnak.id],
        },
      },
    });
    await prisma.antrean.deleteMany({
      where: {
        riwayat_pendaftaran: {
          warga_id: {
            in: [wargaIbuEligible.id, wargaIbuMuda.id, wargaLansia.id, wargaAnak.id],
          },
        },
      },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: {
        warga_id: {
          in: [wargaIbuEligible.id, wargaIbuMuda.id, wargaLansia.id, wargaAnak.id],
        },
      },
    });
    await prisma.siklus_reproduksi.deleteMany({
      where: { warga_id: wargaIbuEligible.id },
    });
    await prisma.master_warga.deleteMany({
      where: {
        id: {
          in: [wargaIbuEligible.id, wargaIbuMuda.id, wargaLansia.id, wargaAnak.id],
        },
      },
    });
  }
});
