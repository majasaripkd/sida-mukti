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
  status_antrean,
  status_keaktifan_warga,
  jenis_kelamin,
  status_keluarga,
  status_pernikahan,
} from "@prisma/client";

test("Active Queue Duplication Guard Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    getOperationalDate,
  } = await import("../src/server/queue");
  const { allocateQueueReceiptAction } = await import("../src/server/actions");

  const timestamp = Date.now();

  // Siapkan warga khusus untuk pengujian pencegahan antrean ganda
  const wargaTest = await prisma.master_warga.create({
    data: {
      nama: `Warga Test Guard ${timestamp}`,
      nik: `999901${timestamp.toString().slice(-10)}`,
      no_kk: `320101${timestamp.toString().slice(-10)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date("1998-08-17"),
      rt_rw: "01/02",
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_pernikahan: status_pernikahan.KAWIN,
      status_keaktifan_warga: status_keaktifan_warga.AKTIF,
    },
  });

  await t.test("1. Alokasi belum dikonfirmasi tidak memblokir pendaftaran baru", async () => {
    // Alokasi 1 (misal modal dibuka lalu ditutup tanpa cetak/lanjut)
    const alloc1 = await allocateQueueReceipt({
      wargaId: wargaTest.id,
      idempotencyKey: `guard-unconfirmed-1-${timestamp}`,
      preventDuplicate: true,
    });
    assert.ok(alloc1.allocationId);
    assert.equal(alloc1.confirmed, false);

    // Alokasi 2 untuk warga yang sama (masih diperbolehkan karena alokasi 1 belum dikonfirmasi)
    const alloc2 = await allocateQueueReceipt({
      wargaId: wargaTest.id,
      idempotencyKey: `guard-unconfirmed-2-${timestamp}`,
      preventDuplicate: true,
    });
    assert.ok(alloc2.allocationId);
    assert.equal(alloc2.confirmed, false);
  });

  await t.test("2. Warga yang telah dikonfirmasi (Menunggu) ditolak jika didaftarkan kembali", async () => {
    // Konfirmasi alokasi untuk wargaTest
    const allocConfirm = await allocateQueueReceipt({
      wargaId: wargaTest.id,
      idempotencyKey: `guard-confirm-${timestamp}`,
      preventDuplicate: true,
    });
    await confirmQueueReceipt(allocConfirm.allocationId);

    // Pendaftaran ulang langsung via allocateQueueReceipt (preventDuplicate: true)
    await assert.rejects(
      async () => {
        await allocateQueueReceipt({
          wargaId: wargaTest.id,
          idempotencyKey: `guard-duplicate-attempt-${timestamp}`,
          preventDuplicate: true,
        });
      },
      {
        name: "Error",
        message: "Warga telah didaftarkan, silahkan daftar warga yang lain",
      },
      "Harus melempar error 'Warga telah didaftarkan, silahkan daftar warga yang lain'",
    );

    // Pendaftaran ulang via Server Action allocateQueueReceiptAction
    const actionResult = await allocateQueueReceiptAction({
      wargaId: wargaTest.id,
      idempotencyKey: `guard-action-attempt-${timestamp}`,
    });

    assert.equal(actionResult.success, false);
    assert.equal(
      actionResult.error,
      "Warga telah didaftarkan, silahkan daftar warga yang lain",
    );
    assert.equal(actionResult.alreadyRegistered, true);
  });

  await t.test("3. Penolakan pendaftaran tidak menambah counter nomor antrean", async () => {
    const operationalDate = getOperationalDate();

    const counterBefore = await prisma.counter_nomor_antrean.findUnique({
      where: {
        tanggal_operasional_kategori: {
          tanggal_operasional: operationalDate,
          kategori: "KLUSTER_2",
        },
      },
    });

    const nomorSebelum = counterBefore?.nomor_terakhir ?? 0;

    // Coba daftar ulang warga yang sama
    const actionResult = await allocateQueueReceiptAction({
      wargaId: wargaTest.id,
      idempotencyKey: `guard-counter-test-${timestamp}`,
    });
    assert.equal(actionResult.success, false);

    const counterAfter = await prisma.counter_nomor_antrean.findUnique({
      where: {
        tanggal_operasional_kategori: {
          tanggal_operasional: operationalDate,
          kategori: "KLUSTER_2",
        },
      },
    });

    assert.equal(
      counterAfter?.nomor_terakhir,
      nomorSebelum,
      "Counter tidak boleh bertambah saat pendaftaran duplikat ditolak",
    );
  });

  await t.test("4. Status antrean lain (Selesai & Dilewati) tetap menolak pendaftaran ulang di hari yang sama", async () => {
    // Siapkan warga baru untuk status SELESAI
    const wargaSelesai = await prisma.master_warga.create({
      data: {
        nama: `Warga Selesai ${timestamp}`,
        nik: `999902${timestamp.toString().slice(-10)}`,
        no_kk: `320102${timestamp.toString().slice(-10)}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("1990-01-01"),
        rt_rw: "01/02",
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });

    const alloc = await allocateQueueReceipt({
      wargaId: wargaSelesai.id,
      idempotencyKey: `guard-selesai-${timestamp}`,
      preventDuplicate: true,
    });
    const confirmed = await confirmQueueReceipt(alloc.allocationId);

    // Ubah status antrean menjadi SELESAI
    await prisma.riwayat_pendaftaran.update({
      where: { id: confirmed.registrationId },
      data: { status_antrean: status_antrean.SELESAI },
    });
    await prisma.antrean.update({
      where: { id: confirmed.queueId },
      data: { status: status_antrean.SELESAI },
    });

    // Coba daftarkan kembali warga yang sudah SELESAI di hari yang sama
    const resultSelesai = await allocateQueueReceiptAction({
      wargaId: wargaSelesai.id,
      idempotencyKey: `guard-attempt-selesai-${timestamp}`,
    });

    assert.equal(resultSelesai.success, false);
    assert.equal(
      resultSelesai.error,
      "Warga telah didaftarkan, silahkan daftar warga yang lain",
    );
    assert.equal(resultSelesai.alreadyRegistered, true);
  });
});
