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

test("Uji coba simpan form utama K3 dengan draf belum lengkap — status tetap SEDANG_DIPERIKSA & requiresAnnualFollowUp bernilai true", async () => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    getOperationalDate,
  } = await import("../src/server/queue");
  const { simpanHasilSkriningK3 } = await import("../src/server/skrining");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // Bersihkan antrean aktif Kluster 3
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: "KLUSTER_3",
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  // Buat warga dewasa uji (usia 35 tahun, belum pernah skrining tahunan)
  const tglLahir = new Date();
  tglLahir.setFullYear(tglLahir.getFullYear() - 35);

  const wargaUji = await prisma.master_warga.create({
    data: {
      nik: `7103${String(timestamp).slice(-12)}`,
      nama: `Warga Uji K3 ${timestamp}`,
      no_kk: `7103${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahir,
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_medis: null,
    },
  });

  try {
    const receipt = await allocateQueueReceipt({
      idempotencyKey: `test-k3-draft-${timestamp}`,
      wargaId: wargaUji.id,
    });
    const confirmed = await confirmQueueReceipt(receipt.allocationId);
    await callOperationalQueue(confirmed.queueId, "KLUSTER_3");
    await startQueueScreening(confirmed.queueId, "KLUSTER_3");

    // Draf form utama Dewasa/Lansia belum lengkap (beberapa field null)
    const payload = {
      payload_utama: {
        riwayat_pendaftaran_id: confirmed.registrationId,
        warga_id: wargaUji.id,
        tanggal_kunjungan: new Date().toISOString().slice(0, 10),
        kategori_form_skrining: "Form Dewasa/Lansia" as const,
        payload_jawaban: {
          usia: 35,
          no_hp: "08123456789",
          waktu_ke_posyandu: new Date().toISOString().slice(0, 10),
          berat_badan: 65,
          tinggi_badan: 170,
          imt: 22.5,
          imt_klasifikasi: "Normal",
          imt_is_overridden: false,
          lingkar_perut: 80,
          sistole: 120,
          diastole: 80,
          tekanan_darah: "Normal",
          gula_darah: "Normal",
          tes_hitungan_jari_mata_kanan: null,
          tes_hitungan_jari_mata_kiri: null,
          tes_berbisik_telinga_kanan: null,
          tes_berbisik_telinga_kiri: null,
          skor_puma: 2,
          batuk_terus_menerus: null,
          demam_lebih_2_minggu: null,
          bb_tidak_naik_atau_turun_2_bulan: null,
          kontak_erat_pasien_tbc: null,
          alat_kontrasepsi: null,
          edukasi: null,
          keterangan_edukasi: "",
          rujuk: null,
          keterangan_rujuk: "",
        },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
        sesi_kehamilan_id: null,
      },
      usia_frontend: 35,
      sudah_terisi_kj_tahun_ini: false,
      sudah_terisi_skilas_tahun_ini: false,
      sudah_terisi_aks_tahun_ini: false,
      payload_kesehatan_jiwa: null,
      payload_skilas: null,
      payload_aks: null,
    };

    // Simpan draf tidak lengkap: TIDAK mengirimkan skipAnnualFollowUp (skipAnnualFollowUp: false)
    const result = await simpanHasilSkriningK3(payload, {
      queueId: confirmed.queueId,
      skipAnnualFollowUp: false,
    });

    assert.ok(result);
    assert.equal(
      result.statusAntrean,
      "SEDANG_DIPERIKSA",
      "Status antrean harus tetap SEDANG_DIPERIKSA saat draf disimpan dan ada kewajiban tahunan",
    );
    assert.equal(
      result.requiresAnnualFollowUp,
      true,
      "Kewajiban follow-up tahunan harus bernilai true jika warga belum skrining tahunan",
    );
    assert.deepEqual(result.pendingAnnualForms, ["Form Kesehatan Jiwa"]);

    // Verifikasi di database: status antrean tetap SEDANG_DIPERIKSA
    const queueInDb = await prisma.antrean.findUnique({ where: { id: confirmed.queueId } });
    assert.equal(queueInDb?.status, status_antrean.SEDANG_DIPERIKSA, "Database antrean status harus SEDANG_DIPERIKSA");

    // Verifikasi data draf hasil skrining tersimpan
    const savedRecord = await prisma.hasil_skrining.findFirst({
      where: {
        riwayat_pendaftaran_id: confirmed.registrationId,
        warga_id: wargaUji.id,
      },
    });
    assert.ok(savedRecord, "Data draf hasil skrining harus tersimpan di database");
  } finally {
    await prisma.hasil_skrining.deleteMany({ where: { warga_id: wargaUji.id } });
    await prisma.antrean.deleteMany({ where: { riwayat_pendaftaran: { warga_id: wargaUji.id } } });
    await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: wargaUji.id } });
    await prisma.riwayat_pendaftaran.deleteMany({ where: { warga_id: wargaUji.id } });
    await prisma.master_warga.deleteMany({ where: { id: wargaUji.id } });
  }
});

test("Uji coba rantai skrining susulan tahunan Lansia (AKS -> SKILAS -> Kesehatan Jiwa) dengan draf parsial & selesai di form terakhir", async () => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    getOperationalDate,
  } = await import("../src/server/queue");
  const { simpanHasilSkriningK3 } = await import("../src/server/skrining");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // Bersihkan antrean aktif Kluster 3
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: "KLUSTER_3",
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  // Buat warga Lansia uji (usia 65 tahun)
  const tglLahir = new Date();
  tglLahir.setFullYear(tglLahir.getFullYear() - 65);

  const wargaLansia = await prisma.master_warga.create({
    data: {
      nik: `7103${String(timestamp).slice(-12)}`,
      nama: `Lansia Rantai ${timestamp}`,
      no_kk: `7103${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahir,
      rt_rw: "02/01",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
      status_medis: null,
    },
  });

  try {
    const receipt = await allocateQueueReceipt({
      idempotencyKey: `test-lansia-chain-${timestamp}`,
      wargaId: wargaLansia.id,
    });
    const confirmed = await confirmQueueReceipt(receipt.allocationId);
    await callOperationalQueue(confirmed.queueId, "KLUSTER_3");
    await startQueueScreening(confirmed.queueId, "KLUSTER_3");

    // 1. Simpan Form Utama Dewasa/Lansia (Draf Tidak Lengkap)
    const resUtama = await simpanHasilSkriningK3(
      {
        payload_utama: {
          riwayat_pendaftaran_id: confirmed.registrationId,
          warga_id: wargaLansia.id,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: {
            usia: 65,
            berat_badan: 55,
            tinggi_badan: 155,
            tekanan_darah: "Normal",
          },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: null,
        },
      },
      { queueId: confirmed.queueId, skipAnnualFollowUp: false },
    );

    assert.equal(resUtama.statusAntrean, "SEDANG_DIPERIKSA", "Status antrean harus tetap SEDANG_DIPERIKSA");
    assert.equal(resUtama.requiresAnnualFollowUp, true);
    // Urutan tahunan Lansia K3: Form Kesehatan Jiwa -> Form SKILAS -> Form AKS
    assert.deepEqual(resUtama.pendingAnnualForms, ["Form Kesehatan Jiwa", "Form SKILAS", "Form AKS"]);

    // 2. Simpan Form Kesehatan Jiwa (Isian Lengkap)
    const resKj = await simpanHasilSkriningK3(
      {
        payload_utama: {
          riwayat_pendaftaran_id: confirmed.registrationId,
          warga_id: wargaLansia.id,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: { usia: 65 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: null,
        },
        payload_kesehatan_jiwa: {
          payload_jawaban: {
            usia: 65,
            perasaan_sedih: "Tidak",
            hilang_minat: "Tidak",
          },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      },
      { queueId: confirmed.queueId, skipAnnualFollowUp: false, isLastAnnualForm: false },
    );

    assert.equal(resKj.statusAntrean, "SEDANG_DIPERIKSA", "Status tetap SEDANG_DIPERIKSA setelah Form Kesehatan Jiwa");
    assert.equal(resKj.requiresAnnualFollowUp, true);
    assert.deepEqual(resKj.pendingAnnualForms, ["Form SKILAS", "Form AKS"]);

    // 3. Simpan Form SKILAS (Isian Draf Parsial)
    const resSkilas = await simpanHasilSkriningK3(
      {
        payload_utama: {
          riwayat_pendaftaran_id: confirmed.registrationId,
          warga_id: wargaLansia.id,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: { usia: 65 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: null,
        },
        payload_skilas: {
          payload_jawaban: {
            usia: 65,
            orientasi_waktu_tempat: "Ya",
            mengulang_ketiga_kata: null, // belum lengkap
          },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      },
      { queueId: confirmed.queueId, skipAnnualFollowUp: false, isLastAnnualForm: false },
    );

    assert.equal(resSkilas.statusAntrean, "SEDANG_DIPERIKSA", "Status tetap SEDANG_DIPERIKSA setelah Form SKILAS");
    assert.equal(resSkilas.requiresAnnualFollowUp, true);
    assert.deepEqual(resSkilas.pendingAnnualForms, ["Form AKS"]);

    // 4. Simpan Form AKS (Form Terakhir pada Rantai Skrining)
    const resAks = await simpanHasilSkriningK3(
      {
        payload_utama: {
          riwayat_pendaftaran_id: confirmed.registrationId,
          warga_id: wargaLansia.id,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: { usia: 65 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: null,
        },
        payload_aks: {
          payload_jawaban: {
            usia: 65,
            bab: "Mandiri",
            bak: "Mandiri",
            membersihkan_diri: "Mandiri",
            total_skor: 18,
          },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      },
      { queueId: confirmed.queueId, skipAnnualFollowUp: false, isLastAnnualForm: true },
    );

    assert.equal(
      resAks.statusAntrean,
      "SELESAI",
      "Status antrean baru boleh berubah menjadi SELESAI setelah form tahunan terakhir selesai",
    );
    assert.equal(resAks.requiresAnnualFollowUp, false);
    assert.deepEqual(resAks.pendingAnnualForms, []);

    // Verifikasi database antrean telah berstatus SELESAI
    const queueFinal = await prisma.antrean.findUnique({ where: { id: confirmed.queueId } });
    assert.equal(queueFinal?.status, status_antrean.SELESAI, "Database antrean status harus SELESAI");

    // Verifikasi bahwa ketiga form susulan tersimpan di tabel hasil_skrining
    const allRecords = await prisma.hasil_skrining.findMany({
      where: {
        riwayat_pendaftaran_id: confirmed.registrationId,
        warga_id: wargaLansia.id,
      },
      select: { kategori_form_skrining: true },
    });
    const savedCategories = allRecords.map((r) => r.kategori_form_skrining);
    assert.ok(savedCategories.includes("Form Dewasa/Lansia"), "Form utama harus tersimpan");
    assert.ok(savedCategories.includes("Form AKS"), "Form AKS harus tersimpan");
    assert.ok(savedCategories.includes("Form SKILAS"), "Form SKILAS harus tersimpan");
    assert.ok(savedCategories.includes("Form Kesehatan Jiwa"), "Form Kesehatan Jiwa harus tersimpan");
  } finally {
    await prisma.hasil_skrining.deleteMany({ where: { warga_id: wargaLansia.id } });
    await prisma.antrean.deleteMany({ where: { riwayat_pendaftaran: { warga_id: wargaLansia.id } } });
    await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: wargaLansia.id } });
    await prisma.riwayat_pendaftaran.deleteMany({ where: { warga_id: wargaLansia.id } });
    await prisma.master_warga.deleteMany({ where: { id: wargaLansia.id } });
  }
});

test("Uji coba rantai skrining dengan aksi Lewati bertahap (Melewati Form AKS -> Lanjut SKILAS -> Lewati Terakhir)", async () => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    getOperationalDate,
  } = await import("../src/server/queue");
  const { simpanHasilSkriningK3 } = await import("../src/server/skrining");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // Bersihkan antrean aktif Kluster 3
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: "KLUSTER_3",
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  const tglLahir = new Date();
  tglLahir.setFullYear(tglLahir.getFullYear() - 67);

  const wargaLansia = await prisma.master_warga.create({
    data: {
      nik: `7103${String(timestamp).slice(-12)}`,
      nama: `Lansia Skip Step ${timestamp}`,
      no_kk: `7103${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahir,
      rt_rw: "03/02",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_medis: null,
    },
  });

  try {
    const receipt = await allocateQueueReceipt({
      idempotencyKey: `test-lansia-skip-${timestamp}`,
      wargaId: wargaLansia.id,
    });
    const confirmed = await confirmQueueReceipt(receipt.allocationId);
    await callOperationalQueue(confirmed.queueId, "KLUSTER_3");
    await startQueueScreening(confirmed.queueId, "KLUSTER_3");

    // 1. Simpan Form Utama
    await simpanHasilSkriningK3(
      {
        payload_utama: {
          riwayat_pendaftaran_id: confirmed.registrationId,
          warga_id: wargaLansia.id,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: { usia: 67, berat_badan: 60, tinggi_badan: 162 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: null,
        },
      },
      { queueId: confirmed.queueId, skipAnnualFollowUp: false },
    );

    // 2. Kader melewati Form AKS: sisa SKILAS dan Kesehatan Jiwa
    // Antrean tetap SEDANG_DIPERIKSA di database
    const qAfterSkipAks = await prisma.antrean.findUnique({ where: { id: confirmed.queueId } });
    assert.equal(qAfterSkipAks?.status, status_antrean.SEDANG_DIPERIKSA);

    // 3. Kader mengisi dan menyimpan Form SKILAS (dengan skippedAnnualForms memuat 'Form AKS')
    const resSkilas = await simpanHasilSkriningK3(
      {
        payload_utama: {
          riwayat_pendaftaran_id: confirmed.registrationId,
          warga_id: wargaLansia.id,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: { usia: 67 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: null,
        },
        payload_skilas: {
          payload_jawaban: { usia: 67, orientasi_waktu_tempat: "Ya" },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      },
      {
        queueId: confirmed.queueId,
        skipAnnualFollowUp: false,
        skippedAnnualForms: ["Form AKS"],
        isLastAnnualForm: false,
      },
    );

    assert.equal(resSkilas.statusAntrean, "SEDANG_DIPERIKSA");
    assert.equal(resSkilas.requiresAnnualFollowUp, true);
    assert.deepEqual(resSkilas.pendingAnnualForms, ["Form Kesehatan Jiwa"]);

    // 4. Kader melewati Form Kesehatan Jiwa (form terakhir): skipAnnualFollowUp = true
    const resFinalSkip = await simpanHasilSkriningK3(
      {
        payload_utama: {
          riwayat_pendaftaran_id: confirmed.registrationId,
          warga_id: wargaLansia.id,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: { usia: 67 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: null,
        },
      },
      { queueId: confirmed.queueId, skipAnnualFollowUp: true },
    );

    assert.equal(resFinalSkip.statusAntrean, "SELESAI");
    assert.equal(resFinalSkip.requiresAnnualFollowUp, false);

    const qFinal = await prisma.antrean.findUnique({ where: { id: confirmed.queueId } });
    assert.equal(qFinal?.status, status_antrean.SELESAI, "Database antrean status harus SELESAI setelah form terakhir dilewati");
  } finally {
    await prisma.hasil_skrining.deleteMany({ where: { warga_id: wargaLansia.id } });
    await prisma.antrean.deleteMany({ where: { riwayat_pendaftaran: { warga_id: wargaLansia.id } } });
    await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: wargaLansia.id } });
    await prisma.riwayat_pendaftaran.deleteMany({ where: { warga_id: wargaLansia.id } });
    await prisma.master_warga.deleteMany({ where: { id: wargaLansia.id } });
  }
});
