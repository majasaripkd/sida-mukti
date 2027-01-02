/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import React from "react";
(global as any).React = React;

import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import {
  jenis_kelamin,
  status_keluarga,
  status_pernikahan,
} from "@prisma/client";

import { QueueScreeningGate } from "../src/components/forms/queue-screening-gate";
import { hitungDerivedWarga } from "../src/lib/usia";

test("Form Skrining — Label Usia Tahun dan Usia Bulan Sinkron Master Warga (Kluster 2 & Kluster 3)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    getQueueScreeningContext,
  } = await import("../src/server/queue");

  const timestamp = Date.now();

  // IDs to clean up after test
  const createdWargaIds: number[] = [];

  t.after(async () => {
    // Bersihkan seluruh data testing yang dibuat
    for (const id of createdWargaIds) {
      await prisma.hasil_skrining.deleteMany({ where: { warga_id: id } });
      await prisma.antrean.deleteMany({
        where: { riwayat_pendaftaran: { warga_id: id } },
      });
      await prisma.riwayat_pendaftaran.deleteMany({ where: { warga_id: id } });
      await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: id } });
      await prisma.master_warga.deleteMany({ where: { id } });
    }
  });

  await t.test("1. UI Render Verification: Kluster 2 Header menampilkan Usia Tahun dan Usia Bulan", () => {
    const mockContextK2: any = {
      forms: [{ jenisForm: "Form Bayi/Balita/Apras", ownerCategory: "K2" }],
      identity: {
        jenisKelamin: "Laki-laki",
        nama: "UJI APRAS",
        nik: "3201010101010001",
        tanggalLahir: "2022-10-26T00:00:00.000Z",
        rtRw: "01/01",
        namaAyah: null,
        namaIbu: null,
        namaPasangan: null,
        noHp: null,
        statusPernikahan: null,
      },
      nomorAntrean: "A-004",
      queueId: "queue-k2-test-01",
      residentName: "UJI APRAS",
      sasaranIndividu: "Apras",
      status: "DIPANGGIL",
      usia: 4,
      usiaBulan: 48,
      bbLahir: null,
      tbLahir: null,
      bbBulanSebelumnya: null,
      riwayatKeluargaPenyakit: null,
      riwayatDiriSendiri: null,
      perilakuBerisikoDiriSendiri: null,
      riwayatEvaluasiTahunan: false,
      catatanEvaluasiSebelumnya: null,
      data1xIbuHamil: null,
      kehamilanSiklus: null,
      data1xNifasMenyusui: null,
    };

    const html = renderToStaticMarkup(
      React.createElement(QueueScreeningGate, {
        category: "KLUSTER_2",
        context: mockContextK2,
      }),
    );

    assert.ok(html.includes("UJI APRAS"), "Nama warga harus ada di header");
    assert.ok(html.includes("Sasaran Individu:"), "Label Sasaran Individu harus ada");
    assert.ok(html.includes("Apras"), "Nilai Sasaran Individu harus ada");
    assert.ok(html.includes("Usia Tahun:"), "Label Usia Tahun harus ada tepat di bawah Sasaran Individu");
    assert.ok(html.includes("4 tahun"), "Nilai Usia Tahun harus valid");
    assert.ok(html.includes("Usia Bulan:"), "Label Usia Bulan harus ada");
    assert.ok(html.includes("48 bulan"), "Nilai Usia Bulan harus valid");

    // Pastikan urutan teks: Sasaran Individu muncul sebelum Usia Tahun, dan Usia Tahun sebelum Usia Bulan
    const posSasaran = html.indexOf("Sasaran Individu:");
    const posUsiaTahun = html.indexOf("Usia Tahun:");
    const posUsiaBulan = html.indexOf("Usia Bulan:");
    assert.ok(posSasaran < posUsiaTahun, "Sasaran Individu harus berada di atas Usia Tahun");
    assert.ok(posUsiaTahun < posUsiaBulan, "Usia Tahun harus berada di atas Usia Bulan");
  });

  await t.test("2. UI Render Verification: Kluster 3 Header menampilkan Usia Tahun dan Usia Bulan", () => {
    const mockContextK3: any = {
      forms: [{ jenisForm: "Form Dewasa/Lansia", ownerCategory: "K3" }],
      identity: {
        jenisKelamin: "Laki-laki",
        nama: "ARIF HIDAYAT",
        nik: "3201010101010002",
        tanggalLahir: "1991-10-26T00:00:00.000Z",
        rtRw: "02/02",
        namaAyah: null,
        namaIbu: null,
        namaPasangan: null,
        noHp: null,
        statusPernikahan: null,
      },
      nomorAntrean: "B-002",
      queueId: "queue-k3-test-01",
      residentName: "ARIF HIDAYAT",
      sasaranIndividu: "Dewasa",
      status: "SEDANG_DIPERIKSA",
      usia: 35,
      usiaBulan: 420,
      bbLahir: null,
      tbLahir: null,
      bbBulanSebelumnya: null,
      riwayatKeluargaPenyakit: null,
      riwayatDiriSendiri: null,
      perilakuBerisikoDiriSendiri: null,
      riwayatEvaluasiTahunan: false,
      catatanEvaluasiSebelumnya: null,
      data1xIbuHamil: null,
      kehamilanSiklus: null,
      data1xNifasMenyusui: null,
    };

    const html = renderToStaticMarkup(
      React.createElement(QueueScreeningGate, {
        category: "KLUSTER_3",
        context: mockContextK3,
      }),
    );

    assert.ok(html.includes("ARIF HIDAYAT"), "Nama warga harus ada di header");
    assert.ok(html.includes("Sasaran Individu:"), "Label Sasaran Individu harus ada");
    assert.ok(html.includes("Dewasa"), "Nilai Sasaran Individu harus ada");
    assert.ok(html.includes("Usia Tahun:"), "Label Usia Tahun harus ada tepat di bawah Sasaran Individu");
    assert.ok(html.includes("35 tahun"), "Nilai Usia Tahun harus valid");
    assert.ok(html.includes("Usia Bulan:"), "Label Usia Bulan harus ada");
    assert.ok(html.includes("420 bulan"), "Nilai Usia Bulan harus valid");

    const posSasaran = html.indexOf("Sasaran Individu:");
    const posUsiaTahun = html.indexOf("Usia Tahun:");
    const posUsiaBulan = html.indexOf("Usia Bulan:");
    assert.ok(posSasaran < posUsiaTahun, "Sasaran Individu harus berada di atas Usia Tahun");
    assert.ok(posUsiaTahun < posUsiaBulan, "Usia Tahun harus berada di atas Usia Bulan");
  });

  await t.test("3. Data Consistency: Nilai context.usia dan context.usiaBulan sinkron dengan Master Warga di Database Pengujian", async () => {
    // Buat warga pengujian di laboratorium (sida_mukti_test)
    const tglLahir = new Date();
    tglLahir.setFullYear(tglLahir.getFullYear() - 25); // Usia 25 tahun = 300 bulan

    const wargaTest = await prisma.master_warga.create({
      data: {
        nik: `7309${String(timestamp).slice(-12)}`,
        nama: `Warga Sinkron Test ${timestamp}`,
        no_kk: `7309${String(timestamp).slice(-12)}`,
        jenis_kelamin: jenis_kelamin.LAKI_LAKI,
        tanggal_lahir: tglLahir,
        rt_rw: "01/01",
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_pernikahan: status_pernikahan.BELUM_KAWIN,
        status_medis: null,
      },
    });
    createdWargaIds.push(wargaTest.id);

    // Hitung usia derived kanonikal Master Warga
    const derived = hitungDerivedWarga(
      wargaTest.tanggal_lahir,
      wargaTest.tanggal_meninggal,
      wargaTest.status_medis,
      wargaTest.jenis_kelamin,
    );

    // Daftarkan dan panggil antrean untuk Kluster 3
    const alloc = await allocateQueueReceipt({
      idempotencyKey: `sinkron-test-${timestamp}`,
      wargaId: wargaTest.id,
    });
    const conf = await confirmQueueReceipt(alloc.allocationId);
    await callOperationalQueue(conf.queueId, "KLUSTER_3");

    // Ambil context form skrining
    const screeningContext = await getQueueScreeningContext(conf.queueId, "KLUSTER_3");

    // Validasi sinkronisasi
    assert.strictEqual(
      screeningContext.usia,
      derived.usia,
      "Usia tahun di Form Skrining wajib sama persis dengan perhitungan Master Warga",
    );
    assert.strictEqual(
      screeningContext.usiaBulan,
      derived.usia_bulan,
      "Usia bulan di Form Skrining wajib sama persis dengan perhitungan Master Warga",
    );
    assert.strictEqual(
      screeningContext.sasaranIndividu,
      derived.sasaran_individu,
      "Sasaran Individu di Form Skrining wajib sama persis dengan perhitungan Master Warga",
    );

    // Render komponen dengan context nyata dan pastikan teks muncul
    const html = renderToStaticMarkup(
      React.createElement(QueueScreeningGate, {
        category: "KLUSTER_3",
        context: screeningContext,
      }),
    );

    assert.ok(html.includes(`Usia Tahun:`), "Label Usia Tahun harus ada");
    assert.ok(html.includes(`${derived.usia} tahun`), "Nilai Usia Tahun sesuai dengan Master Warga");
    assert.ok(html.includes(`Usia Bulan:`), "Label Usia Bulan harus ada");
    assert.ok(html.includes(`${derived.usia_bulan} bulan`), "Nilai Usia Bulan sesuai dengan Master Warga");
  });
});
