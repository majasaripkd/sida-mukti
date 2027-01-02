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

import {
  getTargetKbmGram,
  hitungKesimpulanBbKbm,
  FormBayiBalitaApras,
} from "../src/components/forms/k2/form-bayi-balita-apras";
import { evaluasiIndikatorSection2BayiBalitaApras } from "../src/lib/validations/k2-bayi-balita-apras";

test("KBM KMS & Status O — Penimbangan BB Bayi/Balita/Apras Sesuai Standar Buku KIA / KMS", async (t) => {
  await t.test("1. Target KBM Minimal Sesuai Usia Bulan (Standar KMS / Buku KIA)", () => {
    // Usia 0 bulan: tidak ada target KBM (0)
    assert.strictEqual(getTargetKbmGram(0), 0);
    // Usia 1 bulan: minimal 800 gram (0,8 kg)
    assert.strictEqual(getTargetKbmGram(1), 800);
    // Usia 2 bulan: minimal 900 gram (0,9 kg)
    assert.strictEqual(getTargetKbmGram(2), 900);
    // Usia 3 bulan: minimal 800 gram (0,8 kg)
    assert.strictEqual(getTargetKbmGram(3), 800);
    // Usia 4 bulan: minimal 600 gram (0,6 kg)
    assert.strictEqual(getTargetKbmGram(4), 600);
    // Usia 5 bulan: minimal 500 gram (0,5 kg)
    assert.strictEqual(getTargetKbmGram(5), 500);
    // Usia 6 bulan: minimal 400 gram (0,4 kg)
    assert.strictEqual(getTargetKbmGram(6), 400);
    // Usia 7–11 bulan: minimal 300 gram (0,3 kg)
    for (let u = 7; u <= 11; u++) {
      assert.strictEqual(getTargetKbmGram(u), 300, `Target KBM usia ${u} bulan harus 300g`);
    }
    // Usia 12–71 bulan: minimal 200 gram (0,2 kg)
    for (const u of [12, 18, 24, 36, 48, 60, 71]) {
      assert.strictEqual(getTargetKbmGram(u), 200, `Target KBM usia ${u} bulan harus 200g`);
    }
  });

  await t.test("2. Evaluasi Formula KBM & Presisi Desimal (Koma vs Titik & Floating Point Guard)", () => {
    // Kasus 1: Usia 2 bulan, KBM 900g
    // Floating-point pitfall test: 5.0 - 4.1 = 0.8999999999999999 dalam JS float biasa
    // Dengan pembulatan gram Math.round(bb * 1000): 5000 - 4100 = 900 gram -> N
    const resFloat = hitungKesimpulanBbKbm(5.0, 4.1, 2);
    assert.strictEqual(resFloat, "Berat badan naik (N)", "5.0 - 4.1 harus dihitung tepat 900g -> N");

    // Input koma: "5,0" vs 4.1
    const resKoma = hitungKesimpulanBbKbm("5,0", 4.1, 2);
    assert.strictEqual(resKoma, "Berat badan naik (N)", "Input desimal koma '5,0' harus terbaca valid sebagai 5.0");

    // Kenaikan kurang dari KBM (4.9 vs 4.1 = 800g < 900g) -> T
    const resKurang = hitungKesimpulanBbKbm(4.9, 4.1, 2);
    assert.strictEqual(resKurang, "Berat badan tidak naik (T)");

    // Kasus 2: Usia 1 bulan, KBM 800g
    // BB sekarang 4.0, lalu 3.2 -> delta 800g -> N
    assert.strictEqual(hitungKesimpulanBbKbm("4.0", 3.2, 1), "Berat badan naik (N)");
    // BB sekarang 3.9, lalu 3.2 -> delta 700g < 800g -> T
    assert.strictEqual(hitungKesimpulanBbKbm("3.9", 3.2, 1), "Berat badan tidak naik (T)");

    // Kasus 3: Usia 15 bulan, KBM 200g
    // BB sekarang 10.2, lalu 10.0 -> delta 200g -> N
    assert.strictEqual(hitungKesimpulanBbKbm(10.2, 10.0, 15), "Berat badan naik (N)");
    // BB sekarang 10.15, lalu 10.0 -> delta 150g < 200g -> T
    assert.strictEqual(hitungKesimpulanBbKbm(10.15, 10.0, 15), "Berat badan tidak naik (T)");

    // Kasus 4: BB turun atau tetap
    assert.strictEqual(hitungKesimpulanBbKbm(9.0, 9.5, 15), "Berat badan tidak naik (T)");
    assert.strictEqual(hitungKesimpulanBbKbm(9.5, 9.5, 15), "Berat badan tidak naik (T)");

    // Kasus 5: Nilai kosong atau tanpa riwayat
    assert.strictEqual(hitungKesimpulanBbKbm("", 4.0, 2), null);
    assert.strictEqual(hitungKesimpulanBbKbm(null, 4.0, 2), null);
    assert.strictEqual(hitungKesimpulanBbKbm(5.0, null, 2), null);
  });

  await t.test("3. UI FormBayiBalitaApras — Kondisi 1: Usia 0 Bulan / Belum Ada Riwayat (Manual Kader)", () => {
    // Usia 0 bulan: tombol N/T harus enabled (tidak disabled)
    const markupUsia0 = renderToStaticMarkup(
      React.createElement(FormBayiBalitaApras, {
        usiaBulan: 0,
        bbLahir: null,
        tbLahir: null,
        bbBulanSebelumnya: null,
        statusPenimbanganSebelumnya: "BELUM_ADA_RIWAYAT",
      }),
    );
    // Tombol Naik (N) dan Tidak Naik (T) tidak boleh memiliki atribut disabled
    assert.ok(markupUsia0.includes("Berat badan naik (N)"));
    assert.ok(markupUsia0.includes("Berat badan tidak naik (T)"));
    assert.ok(!markupUsia0.includes("Dihitung otomatis: Target KBM"));
    assert.ok(!markupUsia0.includes("O atau Tidak Ditimbang Bulan Lalu"));

    // Usia 3 bulan belum ada riwayat (kunjungan pertama)
    const markupBaru = renderToStaticMarkup(
      React.createElement(FormBayiBalitaApras, {
        usiaBulan: 3,
        bbLahir: null,
        tbLahir: null,
        bbBulanSebelumnya: null,
        statusPenimbanganSebelumnya: "BELUM_ADA_RIWAYAT",
      }),
    );
    assert.ok(markupBaru.includes("Berat badan naik (N)"));
    assert.ok(!markupBaru.includes("Dihitung otomatis: Target KBM"));
    assert.ok(!markupBaru.includes("O atau Tidak Ditimbang Bulan Lalu"));
  });

  await t.test("4. UI FormBayiBalitaApras — Kondisi 2: Hadir Rutin (KBM Otomatis & Teks Bantuan Transparan)", () => {
    const markupRutin = renderToStaticMarkup(
      React.createElement(FormBayiBalitaApras, {
        usiaBulan: 2,
        bbLahir: 3.1,
        tbLahir: 49,
        bbBulanSebelumnya: 4.1,
        statusPenimbanganSebelumnya: "HADIR_RUTIN",
        draftAnswers: { berat_badan: 5.0 },
      }),
    );

    // Teks dinamis transparan target KBM
    assert.ok(
      markupRutin.includes("Dihitung otomatis: Target KBM usia 2 bulan minimal +900 gram dari bulan lalu."),
      "Harus menampilkan teks dinamis target KBM usia 2 bulan (+900 gram)",
    );
    // Pilihan N/T harus disabled
    assert.ok(markupRutin.includes("disabled"));
  });

  await t.test("5. UI FormBayiBalitaApras — Kondisi 3: Sasaran Lewat Bulan / Absen (Status O)", () => {
    const markupStatusO = renderToStaticMarkup(
      React.createElement(FormBayiBalitaApras, {
        usiaBulan: 5,
        bbLahir: 3.2,
        tbLahir: 50,
        bbBulanSebelumnya: null,
        statusPenimbanganSebelumnya: "ABSEN_LEWAT_BULAN",
      }),
    );

    // Menampilkan teks dinamis: "O atau Tidak Ditimbang Bulan Lalu"
    assert.ok(
      markupStatusO.includes("O atau Tidak Ditimbang Bulan Lalu"),
      "Harus menampilkan teks bantuan 'O atau Tidak Ditimbang Bulan Lalu'",
    );
    // Pilihan N/T harus disabled
    assert.ok(markupStatusO.includes("disabled"));
    // Tidak boleh menampilkan teks KBM
    assert.ok(!markupStatusO.includes("Dihitung otomatis: Target KBM"));

    // Status O: kesimpulan_penimbangan_bb adalah null, tidak boleh memicu rujukan
    const rujukanStatusO = evaluasiIndikatorSection2BayiBalitaApras({
      kesimpulan_penimbangan_bb: null,
      kesimpulan_bb_usia: "Berat badan normal",
      kesimpulan_pb_tb: "Normal",
      kesimpulan_bb_pb_tb: "Gizi Baik",
      kesimpulan_lingkar_kepala: "Normal",
      hasil_lila: "Normal",
    });
    assert.strictEqual(rujukanStatusO, false, "Status O (null) tidak boleh memicu rujukan dari indikator penimbangan");
  });

  await t.test("6. Integrasi Database (sida_mukti_test): Verifikasi Riwayat Hadir Rutin vs Status O vs Baru", async () => {
    const { default: prisma } = await import("../src/lib/prisma");
    const {
      allocateQueueReceipt,
      confirmQueueReceipt,
      callOperationalQueue,
      getQueueScreeningContext,
      getOperationalDate,
    } = await import("../src/server/queue");

    const timestamp = Date.now();
    const createdWargaIds: number[] = [];

    try {
      const operationalDate = getOperationalDate();

      // Buat Warga 1: Hadir Rutin (Skrining 1 bulan lalu)
      const tglLahir1 = new Date(operationalDate);
      tglLahir1.setMonth(tglLahir1.getMonth() - 4);

      const wargaRutin = await prisma.master_warga.create({
        data: {
          nama: `Bayi Rutin ${timestamp}`,
          nik: `320101${String(timestamp).slice(-10)}`,
          no_kk: `320101${String(timestamp).slice(-10)}`,
          tanggal_lahir: tglLahir1,
          jenis_kelamin: jenis_kelamin.LAKI_LAKI,
          status_keluarga: status_keluarga.ANAK,
          status_pernikahan: status_pernikahan.BELUM_KAWIN,
          rt_rw: "01/01",
        },
      });
      createdWargaIds.push(wargaRutin.id);

      // Kunjungan tepat 1 bulan lalu
      const tgl1BulanLalu = new Date(Date.UTC(operationalDate.getUTCFullYear(), operationalDate.getUTCMonth() - 1, 15));
      const pendaftaranLalu1 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaRutin.id,
          nomor_antrean: `A-901`,
          status_antrean: "SELESAI",
          rt_rw_saat_daftar: "01/01",
          sasaran_saat_daftar: "Bayi",
          tanggal_pendaftaran: tgl1BulanLalu,
          waktu_daftar: tgl1BulanLalu,
        },
      });
      await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: pendaftaranLalu1.id,
          warga_id: wargaRutin.id,
          tanggal_kunjungan: tgl1BulanLalu,
          kategori_form_skrining: "Form Bayi/Balita/Apras",
          payload_jawaban: { berat_badan: 6.5 },
          kesimpulan_rujukan: false,
        },
      });

      // Antrean hari ini untuk Warga Rutin
      const alloc1 = await allocateQueueReceipt({
        idempotencyKey: `alloc-rutin-${timestamp}`,
        wargaId: wargaRutin.id,
      });
      const conf1 = await confirmQueueReceipt(alloc1.allocationId);
      await callOperationalQueue(conf1.queueId, "KLUSTER_2");
      const ctx1 = await getQueueScreeningContext(conf1.queueId, "KLUSTER_2");

      assert.strictEqual(ctx1.statusPenimbanganSebelumnya, "HADIR_RUTIN");
      assert.strictEqual(ctx1.bbBulanSebelumnya, 6.5);

      // Selesaikan antrean 1 agar meja bebas untuk antrean berikutnya
      await prisma.antrean.update({
        where: { id: conf1.queueId },
        data: { status: "SELESAI" },
      });

      // Buat Warga 2: Absen Lewat Bulan (Skrining 3 bulan lalu -> Status O)
      const tglLahir2 = new Date(operationalDate);
      tglLahir2.setMonth(tglLahir2.getMonth() - 8);

      const wargaAbsen = await prisma.master_warga.create({
        data: {
          nama: `Bayi Absen ${timestamp}`,
          nik: `320102${String(timestamp).slice(-10)}`,
          no_kk: `320102${String(timestamp).slice(-10)}`,
          tanggal_lahir: tglLahir2,
          jenis_kelamin: jenis_kelamin.PEREMPUAN,
          status_keluarga: status_keluarga.ANAK,
          status_pernikahan: status_pernikahan.BELUM_KAWIN,
          rt_rw: "01/01",
        },
      });
      createdWargaIds.push(wargaAbsen.id);

      // Kunjungan 3 bulan lalu
      const tgl3BulanLalu = new Date(Date.UTC(operationalDate.getUTCFullYear(), operationalDate.getUTCMonth() - 3, 10));
      const pendaftaranLalu2 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaAbsen.id,
          nomor_antrean: `A-902`,
          status_antrean: "SELESAI",
          rt_rw_saat_daftar: "01/01",
          sasaran_saat_daftar: "Bayi",
          tanggal_pendaftaran: tgl3BulanLalu,
          waktu_daftar: tgl3BulanLalu,
        },
      });
      await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: pendaftaranLalu2.id,
          warga_id: wargaAbsen.id,
          tanggal_kunjungan: tgl3BulanLalu,
          kategori_form_skrining: "Form Bayi/Balita/Apras",
          payload_jawaban: { berat_badan: 7.0 },
          kesimpulan_rujukan: false,
        },
      });

      // Antrean hari ini untuk Warga Absen
      const alloc2 = await allocateQueueReceipt({
        idempotencyKey: `alloc-absen-${timestamp}`,
        wargaId: wargaAbsen.id,
      });
      const conf2 = await confirmQueueReceipt(alloc2.allocationId);
      await callOperationalQueue(conf2.queueId, "KLUSTER_2");
      const ctx2 = await getQueueScreeningContext(conf2.queueId, "KLUSTER_2");

      assert.strictEqual(ctx2.statusPenimbanganSebelumnya, "ABSEN_LEWAT_BULAN");
      assert.strictEqual(ctx2.bbBulanSebelumnya, null);

      // Selesaikan antrean 2 agar meja bebas untuk antrean berikutnya
      await prisma.antrean.update({
        where: { id: conf2.queueId },
        data: { status: "SELESAI" },
      });

      // Buat Warga 3: Belum Pernah Ditimbang (Kunjungan Pertama)
      const tglLahir3 = new Date(operationalDate);
      tglLahir3.setMonth(tglLahir3.getMonth() - 2);

      const wargaBaru = await prisma.master_warga.create({
        data: {
          nama: `Bayi Baru ${timestamp}`,
          nik: `320103${String(timestamp).slice(-10)}`,
          no_kk: `320103${String(timestamp).slice(-10)}`,
          tanggal_lahir: tglLahir3,
          jenis_kelamin: jenis_kelamin.LAKI_LAKI,
          status_keluarga: status_keluarga.ANAK,
          status_pernikahan: status_pernikahan.BELUM_KAWIN,
          rt_rw: "01/01",
        },
      });
      createdWargaIds.push(wargaBaru.id);

      const alloc3 = await allocateQueueReceipt({
        idempotencyKey: `alloc-baru-${timestamp}`,
        wargaId: wargaBaru.id,
      });
      const conf3 = await confirmQueueReceipt(alloc3.allocationId);
      await callOperationalQueue(conf3.queueId, "KLUSTER_2");
      const ctx3 = await getQueueScreeningContext(conf3.queueId, "KLUSTER_2");

      assert.strictEqual(ctx3.statusPenimbanganSebelumnya, "BELUM_ADA_RIWAYAT");
      assert.strictEqual(ctx3.bbBulanSebelumnya, null);

    } finally {
      // Pembersihan data uji secara tuntas
      for (const id of createdWargaIds) {
        await prisma.hasil_skrining.deleteMany({ where: { warga_id: id } });
        await prisma.antrean.deleteMany({
          where: { riwayat_pendaftaran: { warga_id: id } },
        });
        await prisma.riwayat_pendaftaran.deleteMany({ where: { warga_id: id } });
        await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: id } });
        await prisma.master_warga.deleteMany({ where: { id } });
      }
    }
  });
});
