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

test("Aturan Antrean Meja Kluster Berurutan Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getOperationalDate,
    allocateQueueReceipt,
    confirmQueueReceipt,
    getDeskQueues,
    callOperationalQueue,
    skipOperationalQueue,
    recallOperationalQueue,
  } = await import("../src/server/queue");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // Reset sesi aktif sebelumnya untuk Kluster 2
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: "KLUSTER_2",
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  // Buat 3 warga uji K2
  const warga1 = await prisma.master_warga.create({
    data: {
      nama: `Warga Urut 1 ${timestamp}`,
      nik: `998101${timestamp.toString().slice(-10)}`,
      no_kk: `320101${timestamp.toString().slice(-10)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date("2023-01-01"),
      rt_rw: "01/01",
      status_keluarga: status_keluarga.ANAK,
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keaktifan_warga: status_keaktifan_warga.AKTIF,
    },
  });

  const warga2 = await prisma.master_warga.create({
    data: {
      nama: `Warga Urut 2 ${timestamp}`,
      nik: `998102${timestamp.toString().slice(-10)}`,
      no_kk: `320102${timestamp.toString().slice(-10)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date("2023-02-02"),
      rt_rw: "01/01",
      status_keluarga: status_keluarga.ANAK,
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keaktifan_warga: status_keaktifan_warga.AKTIF,
    },
  });

  const warga3 = await prisma.master_warga.create({
    data: {
      nama: `Warga Urut 3 ${timestamp}`,
      nik: `998103${timestamp.toString().slice(-10)}`,
      no_kk: `320103${timestamp.toString().slice(-10)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date("2023-03-03"),
      rt_rw: "01/01",
      status_keluarga: status_keluarga.ANAK,
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keaktifan_warga: status_keaktifan_warga.AKTIF,
    },
  });

  // Daftarkan dan konfirmasi ketiga antrean secara berurutan
  const alloc1 = await allocateQueueReceipt({
    wargaId: warga1.id,
    idempotencyKey: `urut-1-${timestamp}`,
  });
  const conf1 = await confirmQueueReceipt(alloc1.allocationId);

  const alloc2 = await allocateQueueReceipt({
    wargaId: warga2.id,
    idempotencyKey: `urut-2-${timestamp}`,
  });
  const conf2 = await confirmQueueReceipt(alloc2.allocationId);

  const alloc3 = await allocateQueueReceipt({
    wargaId: warga3.id,
    idempotencyKey: `urut-3-${timestamp}`,
  });
  const conf3 = await confirmQueueReceipt(alloc3.allocationId);

  await t.test("1. Hanya antrean teratas yang memiliki status aktivasi pemanggilan pertama", async () => {
    const deskQueues = await getDeskQueues("KLUSTER_2");
    const testQueues = deskQueues.filter((q) => [conf1.queueId, conf2.queueId, conf3.queueId].includes(q.id));
    const waitingQueues = testQueues.filter((q) => q.status === "MENUNGGU");
    const firstWaiting = waitingQueues[0];

    assert.ok(firstWaiting, "Harus ada antrean Menunggu");
    assert.equal(
      firstWaiting.id,
      conf1.queueId,
      "Antrean nomor pertama (warga 1) harus menjadi antrean Menunggu teratas di antara antrean uji",
    );

    // Cek logika seleksi aktivasi kartu
    const isWarga1Active = conf1.queueId === firstWaiting.id;
    const isWarga2Active = conf2.queueId === firstWaiting.id;
    const isWarga3Active = conf3.queueId === firstWaiting.id;

    assert.equal(isWarga1Active, true, "Warga 1 (teratas) harus aktif");
    assert.equal(isWarga2Active, false, "Warga 2 harus disabled");
    assert.equal(isWarga3Active, false, "Warga 3 harus disabled");
  });

  await t.test("2. Saat warga pertama dilewati, antrean kedua otomatis menjadi kartu aktif teratas", async () => {
    // Panggil warga 1 lalu lewati
    await callOperationalQueue(conf1.queueId, "KLUSTER_2");
    await skipOperationalQueue(conf1.queueId, "KLUSTER_2");

    const deskQueues = await getDeskQueues("KLUSTER_2");
    const testQueues = deskQueues.filter((q) => [conf1.queueId, conf2.queueId, conf3.queueId].includes(q.id));
    const waitingQueues = testQueues.filter((q) => q.status === "MENUNGGU");
    const firstWaiting = waitingQueues[0];

    assert.ok(firstWaiting, "Harus ada antrean Menunggu berikutnya");
    assert.equal(
      firstWaiting.id,
      conf2.queueId,
      "Setelah warga 1 dilewati, warga 2 otomatis menjadi antrean teratas",
    );

    const isWarga2Active = conf2.queueId === firstWaiting.id;
    const isWarga3Active = conf3.queueId === firstWaiting.id;

    assert.equal(isWarga2Active, true, "Warga 2 sekarang harus aktif (bisa dipanggil)");
    assert.equal(isWarga3Active, false, "Warga 3 harus tetap disabled");
  });

  await t.test("3. Saat warga pertama dipanggil ulang, prioritas kembali ke teratas", async () => {
    // Panggil ulang warga 1 dari tab Dilewati
    await recallOperationalQueue(conf1.queueId);

    const deskQueues = await getDeskQueues("KLUSTER_2");
    const testQueues = deskQueues.filter((q) => [conf1.queueId, conf2.queueId, conf3.queueId].includes(q.id));
    const waitingQueues = testQueues.filter((q) => q.status === "MENUNGGU");
    const firstWaiting = waitingQueues[0];

    assert.ok(firstWaiting);
    assert.equal(
      firstWaiting.id,
      conf1.queueId,
      "Warga 1 yang dipanggil ulang harus kembali menjadi prioritas teratas",
    );

    const isWarga1Active = conf1.queueId === firstWaiting.id;
    const isWarga2Active = conf2.queueId === firstWaiting.id;

    assert.equal(isWarga1Active, true, "Warga 1 yang dipanggil ulang harus aktif");
    assert.equal(isWarga2Active, false, "Warga 2 kembali disabled sampai warga 1 selesai/dilewati");
  });
});
