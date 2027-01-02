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
  status_pernikahan,
} from "@prisma/client";

test("Kluster 3 Form Skrining Fase 4 — Kewajiban Tahunan, Alur Susulan, Pop-up, Tombol Lewati, & Riwayat Skrining (§8 s.d. §15)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    getOperationalDate,
  } = await import("../src/server/queue");
  const {
    cekKewajibanSkriningTahunanK3,
    simpanHasilSkriningK3,
    getRiwayatSkriningK3,
    validasiAksiSkriningK3,
    updateHasilSkriningK3,
  } = await import("../src/server/skrining");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // 0. Reset existing active queues for Kluster 3
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: "KLUSTER_3",
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  // 1. Setup Test Warga 1: Dewasa (35 tahun)
  const tglLahirDewasa = new Date();
  tglLahirDewasa.setFullYear(tglLahirDewasa.getFullYear() - 35);

  const wargaDewasa = await prisma.master_warga.create({
    data: {
      nik: `7301${String(timestamp).slice(-12)}`,
      nama: `Warga Dewasa Fase 4 ${timestamp}`,
      no_kk: `7301${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirDewasa,
      rt_rw: "01/02",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_medis: null,
    },
  });

  // 2. Setup Test Warga 2: Lansia (65 tahun)
  const tglLahirLansia = new Date();
  tglLahirLansia.setFullYear(tglLahirLansia.getFullYear() - 65);

  const wargaLansia = await prisma.master_warga.create({
    data: {
      nik: `7302${String(timestamp).slice(-12)}`,
      nama: `Warga Lansia Fase 4 ${timestamp}`,
      no_kk: `7302${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirLansia,
      rt_rw: "01/02",
      status_pernikahan: status_pernikahan.CERAI_MATI,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_medis: null,
    },
  });

  let queueDewasaId: string;
  let regDewasaId: number;
  let queueLansiaId: string;
  let regLansiaId: number;

  try {
    // ─── Subtest 1: Mapping Kewajiban Tahunan Dewasa vs Lansia (§8.1, §8.2) ───
    await t.test("§8.1 & §8.2: Mapping kewajiban tahunan (Dewasa = KJ; Lansia = KJ, SKILAS, AKS)", async () => {
      const kewajibanDewasa = await cekKewajibanSkriningTahunanK3(wargaDewasa.id);
      assert.strictEqual(kewajibanDewasa.hasPendingAnnualScreening, true);
      assert.deepStrictEqual(kewajibanDewasa.pendingForms, ["Form Kesehatan Jiwa"]);

      const kewajibanLansia = await cekKewajibanSkriningTahunanK3(wargaLansia.id);
      assert.strictEqual(kewajibanLansia.hasPendingAnnualScreening, true);
      assert.deepStrictEqual(kewajibanLansia.pendingForms, [
        "Form Kesehatan Jiwa",
        "Form SKILAS",
        "Form AKS",
      ]);
    });

    // ─── Subtest 2: Form Utama Dewasa disimpan & Deteksi Kewajiban Belum Terpenuhi (§9.2, §10.1, §12.1, §12.2) ───
    await t.test("§9.2 & §12.1: Simpan form utama Dewasa -> requiresAnnualFollowUp = true. Lewati susulan -> Antrean SELESAI, tapi kewajiban tahunan TETAP belum tuntas", async () => {
      const alloc = await allocateQueueReceipt({
        idempotencyKey: `init-dewasa-fase4-${timestamp}`,
        wargaId: wargaDewasa.id,
      });
      const conf = await confirmQueueReceipt(alloc.allocationId);
      queueDewasaId = conf.queueId;
      regDewasaId = conf.registrationId;

      await callOperationalQueue(queueDewasaId, "KLUSTER_3");
      await startQueueScreening(queueDewasaId, "KLUSTER_3");

      // Simpan form utama saja (tanpa form susulan)
      const resSimpan = await simpanHasilSkriningK3({
        payload_utama: {
          riwayat_pendaftaran_id: regDewasaId,
          warga_id: wargaDewasa.id,
          tanggal_kunjungan: operationalDate.toISOString().slice(0, 10),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: {
            berat_badan: 65,
            tinggi_badan: 170,
            lingkar_perut: 80,
            tekanan_darah: "NORMAL",
            gula_darah: "NORMAL",
            usia: 35,
          },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: null,
        },
        usia_frontend: 35,
      });

      assert.strictEqual(resSimpan.requiresAnnualFollowUp, true, "Wajib mendeteksi perlunya skrining susulan tahunan");
      assert.strictEqual(resSimpan.statusAntrean, "SEDANG_DIPERIKSA", "Status antrean belum boleh SELESAI jika susulan belum dikerjakan");
      assert.deepStrictEqual(resSimpan.pendingAnnualForms, ["Form Kesehatan Jiwa"]);

      // Uji Tombol "Lewati" (§12.1 & §12.2): Kader memilih Lewati pada pop-up skrining susulan
      const resLewati = await simpanHasilSkriningK3(
        {
          payload_utama: {
            riwayat_pendaftaran_id: regDewasaId,
            warga_id: wargaDewasa.id,
            tanggal_kunjungan: operationalDate.toISOString().slice(0, 10),
            kategori_form_skrining: "Form Dewasa/Lansia",
            payload_jawaban: {},
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
            sesi_kehamilan_id: null,
          },
          usia_frontend: 35,
        },
        { queueId: queueDewasaId, skipAnnualFollowUp: true }
      );

      assert.strictEqual(resLewati.statusAntrean, "SELESAI", "Status antrean harus menjadi SELESAI setelah Lewati");

      // Verifikasi antrean di DB sudah SELESAI
      const antreanDb = await prisma.antrean.findUniqueOrThrow({ where: { id: queueDewasaId } });
      assert.strictEqual(antreanDb.status, status_antrean.SELESAI);

      // Verifikasi kewajiban tahunan di DB TETAP BELUM TERPENUHI (§12.2)
      const kewajibanSetelahLewati = await cekKewajibanSkriningTahunanK3(wargaDewasa.id);
      assert.strictEqual(kewajibanSetelahLewati.hasPendingAnnualScreening, true, "Kewajiban tahunan tetap belum tuntas");
      assert.deepStrictEqual(kewajibanSetelahLewati.pendingForms, ["Form Kesehatan Jiwa"]);
    });

    // ─── Subtest 3: Tombol Dinamis "Skrining" pada Riwayat Skrining K3 (§13.1, §13.2, §13.3) ───
    await t.test("§13.1 & §13.2: Tombol Skrining muncul dinamis pada Riwayat Skrining untuk warga dengan kewajiban belum tuntas", async () => {
      const riwayat = await getRiwayatSkriningK3({
        tab: "riwayat-hari-ini",
        search: `Warga Dewasa Fase 4 ${timestamp}`,
      });

      assert.strictEqual(riwayat.items.length, 1);
      const item = riwayat.items[0]!;
      assert.strictEqual(item.hasPendingAnnualScreening, true, "Item harus memiliki hasPendingAnnualScreening = true");
      assert.strictEqual(item.pendingForm, "Form Kesehatan Jiwa");

      // Uji validasi aksi skrining saat antrean TIDAK aktif (sudah SELESAI) (§13.3)
      const validasi = await validasiAksiSkriningK3(wargaDewasa.id, regDewasaId);
      assert.strictEqual(validasi.hasPendingAnnualScreening, true);
      assert.strictEqual(validasi.canOpenForm, false, "Tidak boleh langsung buka form jika antrean tidak Dipanggil/Sedang Diperiksa");
      assert.deepStrictEqual(validasi.pendingForms, ["Form Kesehatan Jiwa"]);
    });

    // ─── Subtest 4: Alur Skrining Susulan Sekuensial Lansia (KJ -> SKILAS -> AKS) (§10.2, §10.4, §11.2) ───
    await t.test("§10.2, §10.4, §11.2: Alur susulan Lansia sekuensial (KJ -> SKILAS -> AKS) tersimpan bertahap hingga SELESAI", async () => {
      const allocLansia = await allocateQueueReceipt({
        idempotencyKey: `init-lansia-fase4-${timestamp}`,
        wargaId: wargaLansia.id,
      });
      const confLansia = await confirmQueueReceipt(allocLansia.allocationId);
      queueLansiaId = confLansia.queueId;
      regLansiaId = confLansia.registrationId;

      await callOperationalQueue(queueLansiaId, "KLUSTER_3");
      await startQueueScreening(queueLansiaId, "KLUSTER_3");

      // 1. Simpan form utama Dewasa/Lansia
      const resUtama = await simpanHasilSkriningK3({
        payload_utama: {
          riwayat_pendaftaran_id: regLansiaId,
          warga_id: wargaLansia.id,
          tanggal_kunjungan: operationalDate.toISOString().slice(0, 10),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: {
            berat_badan: 55,
            tinggi_badan: 155,
            lingkar_perut: 75,
            tekanan_darah: "NORMAL",
            gula_darah: "NORMAL",
            usia: 65,
          },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: null,
        },
        usia_frontend: 65,
      });

      assert.strictEqual(resUtama.requiresAnnualFollowUp, true);
      assert.deepStrictEqual(resUtama.pendingAnnualForms, [
        "Form Kesehatan Jiwa",
        "Form SKILAS",
        "Form AKS",
      ]);

      // 2. Simpan form susulan 1: Form Kesehatan Jiwa (§10.2 butir 1)
      const resSusulan1 = await simpanHasilSkriningK3({
        payload_utama: {
          riwayat_pendaftaran_id: regLansiaId,
          warga_id: wargaLansia.id,
          tanggal_kunjungan: operationalDate.toISOString().slice(0, 10),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: {},
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: null,
        },
        payload_kesehatan_jiwa: {
          payload_jawaban: { skor_srq: 2, rujukan_jiwa: false, usia: 65 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
        usia_frontend: 65,
      });

      assert.strictEqual(resSusulan1.requiresAnnualFollowUp, true, "Masih ada SKILAS dan AKS, antrean belum boleh selesai");
      assert.deepStrictEqual(resSusulan1.pendingAnnualForms, ["Form SKILAS", "Form AKS"]);

      // 3. Simpan form susulan 2: Form SKILAS (§10.2 butir 2)
      const resSusulan2 = await simpanHasilSkriningK3({
        payload_utama: {
          riwayat_pendaftaran_id: regLansiaId,
          warga_id: wargaLansia.id,
          tanggal_kunjungan: operationalDate.toISOString().slice(0, 10),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: {},
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: null,
        },
        payload_skilas: {
          payload_jawaban: {
            kemampuan_fungsional: "Normal",
            gejala_tbc: false,
            usia: 65,
          },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
        usia_frontend: 65,
      });

      assert.strictEqual(resSusulan2.requiresAnnualFollowUp, true, "Masih ada AKS, antrean belum boleh selesai");
      assert.deepStrictEqual(resSusulan2.pendingAnnualForms, ["Form AKS"]);

      // 4. Simpan form susulan 3 (Terakhir): Form AKS (§10.2 butir 3 & §11.2)
      const resSusulan3 = await simpanHasilSkriningK3(
        {
          payload_utama: {
            riwayat_pendaftaran_id: regLansiaId,
            warga_id: wargaLansia.id,
            tanggal_kunjungan: operationalDate.toISOString().slice(0, 10),
            kategori_form_skrining: "Form Dewasa/Lansia",
            payload_jawaban: {},
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
            sesi_kehamilan_id: null,
          },
          payload_aks: {
            payload_jawaban: {
              skor_adl: 20,
              kemandirian: "Mandiri",
              usia: 65,
            },
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
          usia_frontend: 65,
        },
        { queueId: queueLansiaId }
      );

      assert.strictEqual(resSusulan3.requiresAnnualFollowUp, false, "Seluruh kewajiban telah selesai");
      assert.strictEqual(resSusulan3.statusAntrean, "SELESAI", "Status antrean menjadi SELESAI");
      assert.strictEqual(resSusulan3.pendingAnnualForms?.length, 0);

      // Verifikasi kewajiban tahunan Lansia sekarang sudah terpenuhi sepenuhnya (§9.1, §15.1)
      const kewajibanLansiaSelesai = await cekKewajibanSkriningTahunanK3(wargaLansia.id);
      assert.strictEqual(kewajibanLansiaSelesai.hasPendingAnnualScreening, false);
      assert.strictEqual(kewajibanLansiaSelesai.pendingForms.length, 0);
      assert.strictEqual(kewajibanLansiaSelesai.completedForms.length, 3);
    });

    // ─── Subtest 5: Penghilangan Tombol "Skrining" saat seluruh kewajiban telah terpenuhi (§15.1, §15.2) ───
    await t.test("§15.1 & §15.2: Tombol Skrining dihilangkan dari Riwayat Skrining ketika seluruh kewajiban terpenuhi", async () => {
      const riwayat = await getRiwayatSkriningK3({
        tab: "riwayat-hari-ini",
        search: `Warga Lansia Fase 4 ${timestamp}`,
      });

      assert.strictEqual(riwayat.items.length, 1);
      const item = riwayat.items[0]!;
      assert.strictEqual(item.hasPendingAnnualScreening, false, "Kewajiban sudah tuntas, hasPendingAnnualScreening harus false");
      assert.strictEqual(item.pendingForms.length, 0);
    });

    // ─── Subtest 6: Aksi Edit & Update Hasil Skrining Kluster 3 (§2.2, §2.3) ───
    await t.test("§2.2 & §2.3: updateHasilSkriningK3 mempertahankan field locked dan memperbarui parameter klinis", async () => {
      const recordDewasa = await prisma.hasil_skrining.findFirstOrThrow({
        where: {
          warga_id: wargaDewasa.id,
          kategori_form_skrining: "Form Dewasa/Lansia",
        },
      });

      const resUpdate = await updateHasilSkriningK3(
        recordDewasa.id,
        {
          berat_badan: 70,
          nama: "NAMA_TIDAK_BOLEH_BERUBAH",
          nik: "NIK_TIDAK_BOLEH_BERUBAH",
          tekanan_darah: "Tinggi (T)",
        },
        "Kader Test",
        "Meja Kluster 3"
      );

      assert.strictEqual(resUpdate.success, true);
      assert.strictEqual(resUpdate.kesimpulanRujukan, true, "Tekanan darah Tinggi (T) memicu kesimpulan rujukan true");

      const recordSetelahUpdate = await prisma.hasil_skrining.findUniqueOrThrow({
        where: { id: recordDewasa.id },
      });
      const pj = recordSetelahUpdate.payload_jawaban as Record<string, unknown>;

      assert.strictEqual(pj.berat_badan, 70);
      assert.strictEqual(pj.nama, undefined, "Nama tidak boleh masuk ke payload jawaban locked key");
      assert.strictEqual(recordSetelahUpdate.kesimpulan_rujukan, true);
    });
  } finally {
    // Cleanup data pengujian
    if (queueDewasaId!) {
      await prisma.antrean.deleteMany({ where: { id: queueDewasaId } });
    }
    if (regDewasaId!) {
      await prisma.hasil_skrining.deleteMany({ where: { riwayat_pendaftaran_id: regDewasaId } });
      await prisma.riwayat_pendaftaran.deleteMany({ where: { id: regDewasaId } });
    }
    if (queueLansiaId!) {
      await prisma.antrean.deleteMany({ where: { id: queueLansiaId } });
    }
    if (regLansiaId!) {
      await prisma.hasil_skrining.deleteMany({ where: { riwayat_pendaftaran_id: regLansiaId } });
      await prisma.riwayat_pendaftaran.deleteMany({ where: { id: regLansiaId } });
    }
    await prisma.alokasi_nomor_antrean.deleteMany({
      where: { warga_id: { in: [wargaDewasa.id, wargaLansia.id] } },
    });
    await prisma.master_warga.deleteMany({
      where: { id: { in: [wargaDewasa.id, wargaLansia.id] } },
    });
  }
});
