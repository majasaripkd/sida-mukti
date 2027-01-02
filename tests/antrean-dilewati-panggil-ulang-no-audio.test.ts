/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import {
  status_antrean,
  jenis_kelamin,
  status_keluarga,
  status_pernikahan,
  kategori_pelayanan_skrining,
  jenis_event_antrean,
} from "@prisma/client";

test("Verifikasi Aksi 'Panggil Ulang' pada Tab 'Antrean Dilewati' Tidak Mengeluarkan Audio Pemanggilan", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    skipOperationalQueue,
    callOperationalQueue,
    recallOperationalQueue,
    getOperationalDate,
    getQueueDashboardSynchronizationSnapshot,
  } = await import("../src/server/queue");
  const { getLatestCallSignalForScope } = await import("../src/server/public-display");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();
  const testNik = `3273${String(timestamp).slice(-12)}`;

  let testWargaId: number | null = null;
  let testQueueId: string | null = null;
  let testRegId: number | null = null;

  try {
    await t.test("1. Setup data pengujian antrean di sida_mukti_test", async () => {
      // Bersihkan antrean aktif Kluster 3 pada hari operasional ini di database uji
      await prisma.antrean.updateMany({
        where: {
          tanggal_operasional: operationalDate,
          kategori: kategori_pelayanan_skrining.KLUSTER_3,
          status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
        },
        data: { status: status_antrean.DILEWATI },
      });

      const tglLahir = new Date();
      tglLahir.setFullYear(tglLahir.getFullYear() - 25);

      const warga = await prisma.master_warga.create({
        data: {
          nik: testNik,
          nama: `Warga Uji Audio Dilewati ${timestamp}`,
          no_kk: testNik,
          jenis_kelamin: jenis_kelamin.PEREMPUAN,
          tanggal_lahir: tglLahir,
          rt_rw: "02/05",
          status_keluarga: status_keluarga.ISTRI,
          status_pernikahan: status_pernikahan.KAWIN,
          status_medis: null,
        },
      });
      testWargaId = warga.id;

      const alloc = await allocateQueueReceipt({
        idempotencyKey: `alloc-test-audio-${timestamp}`,
        wargaId: warga.id,
      });
      const conf = await confirmQueueReceipt(alloc.allocationId);
      testQueueId = conf.queueId;
      testRegId = conf.registrationId;

      assert.ok(testQueueId, "Queue ID pengujian harus terbuat");
      assert.ok(testRegId, "Registration ID pengujian harus terbuat");
    });

    await t.test("2. Alur: Panggil Awal (menghasilkan audio) -> Dilewati -> Panggil Ulang dari Antrean Dilewati", async () => {
      // 2a. Panggil awal dari Meja Kluster 3
      const callRes = await callOperationalQueue(testQueueId!, "KLUSTER_3");
      assert.ok(callRes.version, "Panggilan operasional harus menghasilkan versi baru");

      // Verifikasi panggilan awal memicu sinyal audio
      const snapshotAfterCall = await getQueueDashboardSynchronizationSnapshot();
      assert.strictEqual(
        snapshotAfterCall.latestCall?.version,
        callRes.version,
        "Panggilan operasional awal WAJIB menghasilkan latestCall audio signal",
      );

      // 2b. Kader melewati antrean (misal warga belum datang)
      const skipRes = await skipOperationalQueue(testQueueId!, "KLUSTER_3");
      assert.ok(skipRes.version, "Lewati antrean harus menghasilkan versi baru");

      const qDilewati = await prisma.antrean.findUniqueOrThrow({ where: { id: testQueueId! } });
      assert.strictEqual(qDilewati.status, status_antrean.DILEWATI, "Status harus menjadi DILEWATI");

      // 2c. Kader menekan 'Panggil Ulang' dari Tab 'Antrean Dilewati'
      const recallRes = await recallOperationalQueue(testQueueId!);
      assert.ok(recallRes.version, "Panggil ulang wajib menghasilkan versi sinkronisasi");

      // 2d. Verifikasi State di Database
      const qRecalled = await prisma.antrean.findUniqueOrThrow({ where: { id: testQueueId! } });
      const regRecalled = await prisma.riwayat_pendaftaran.findUniqueOrThrow({ where: { id: testRegId! } });

      // Status kembali ke MENUNGGU
      assert.strictEqual(qRecalled.status, status_antrean.MENUNGGU, "Status antrean wajib MENUNGGU");
      assert.strictEqual(regRecalled.status_antrean, status_antrean.MENUNGGU, "Status riwayat pendaftaran wajib MENUNGGU");
      assert.strictEqual(regRecalled.waktu_dilewati, null, "waktu_dilewati wajib di-reset menjadi NULL");
      assert.ok(regRecalled.waktu_panggil_ulang instanceof Date, "waktu_panggil_ulang wajib terisi timestamp");

      // Verifikasi event sinkronisasi adalah STATUS_BERUBAH dan BUKAN DIPANGGIL_ULANG
      const latestSyncEvent = await prisma.event_sinkronisasi_antrean.findFirst({
        where: { antrean_id: testQueueId! },
        orderBy: { versi: "desc" },
      });
      assert.ok(latestSyncEvent, "Event sinkronisasi harus tercatat");
      assert.strictEqual(
        latestSyncEvent.jenis,
        jenis_event_antrean.STATUS_BERUBAH,
        "Event sinkronisasi untuk aksi Panggil Ulang wajib STATUS_BERUBAH, BUKAN DIPANGGIL_ULANG",
      );

      // 2e. Verifikasi TIDAK ADA sinyal audio yang dipancarkan ke Layar Publik maupun Meja Pendaftaran
      const snapshotAfterRecall = await getQueueDashboardSynchronizationSnapshot();
      assert.notStrictEqual(
        snapshotAfterRecall.latestCall?.version,
        recallRes.version,
        "latestCall di Meja Pendaftaran TIDAK BOLEH memuat versi panggil ulang (TIDAK ADA AUDIO)",
      );

      const publicDisplayCallSignal = await getLatestCallSignalForScope(
        prisma,
        "KLUSTER_3",
        operationalDate,
      );
      assert.notStrictEqual(
        publicDisplayCallSignal?.version,
        recallRes.version,
        "latestCall di Layar Publik TIDAK BOLEH memuat versi panggil ulang (TIDAK ADA AUDIO)",
      );
    });

    await t.test("3. Verifikasi Audio Pemanggilan Tetap Berfungsi Normal Saat Kader Menekan 'Panggil Warga'", async () => {
      // Saat kader di Meja Kluster 3 memanggil warga yang berstatus MENUNGGU (hasil panggil ulang)
      const callAfterRecall = await callOperationalQueue(testQueueId!, "KLUSTER_3");
      assert.ok(callAfterRecall.version);

      const qCalled = await prisma.antrean.findUniqueOrThrow({ where: { id: testQueueId! } });
      assert.strictEqual(qCalled.status, status_antrean.DIPANGGIL, "Status antrean menjadi DIPANGGIL");

      // Sinyal audio panggilan WAJIB terpicu kembali secara normal
      const snapshotAfterFinalCall = await getQueueDashboardSynchronizationSnapshot();
      assert.strictEqual(
        snapshotAfterFinalCall.latestCall?.version,
        callAfterRecall.version,
        "latestCall di Meja Pendaftaran WAJIB memuat versi panggilan kader",
      );

      const publicDisplayCallSignal = await getLatestCallSignalForScope(
        prisma,
        "KLUSTER_3",
        operationalDate,
      );
      assert.strictEqual(
        publicDisplayCallSignal?.version,
        callAfterRecall.version,
        "latestCall di Layar Publik WAJIB memuat versi panggilan kader",
      );
    });

    await t.test("4. Pembersihan Data Pengujian dan Konfirmasi Status Bersih", async () => {
      if (testQueueId) {
        await prisma.event_sinkronisasi_antrean.deleteMany({
          where: { antrean_id: testQueueId },
        });
        await prisma.antrean.deleteMany({
          where: { id: testQueueId },
        });
      }
      if (testRegId) {
        await prisma.riwayat_pendaftaran.deleteMany({
          where: { id: testRegId },
        });
      }
      if (testWargaId) {
        await prisma.alokasi_nomor_antrean.deleteMany({
          where: { warga_id: testWargaId },
        });
        await prisma.master_warga.deleteMany({
          where: { id: testWargaId },
        });
      }

      // Verifikasi status bersih
      const remainingWarga = await prisma.master_warga.count({
        where: { nik: testNik },
      });
      assert.strictEqual(remainingWarga, 0, "Data warga uji berhasil dibersihkan total (0 tersisa)");

      const remainingQueue = testQueueId
        ? await prisma.antrean.count({ where: { id: testQueueId } })
        : 0;
      assert.strictEqual(remainingQueue, 0, "Data antrean uji berhasil dibersihkan total (0 tersisa)");
    });
  } finally {
    // Fallback safety cleanup if subtest 4 failed
    if (testQueueId) {
      await prisma.event_sinkronisasi_antrean.deleteMany({
        where: { antrean_id: testQueueId },
      });
      await prisma.antrean.deleteMany({
        where: { id: testQueueId },
      });
    }
    if (testRegId) {
      await prisma.riwayat_pendaftaran.deleteMany({
        where: { id: testRegId },
      });
    }
    if (testWargaId) {
      await prisma.alokasi_nomor_antrean.deleteMany({
        where: { warga_id: testWargaId },
      });
      await prisma.master_warga.deleteMany({
        where: { id: testWargaId },
      });
    }
  }
});
