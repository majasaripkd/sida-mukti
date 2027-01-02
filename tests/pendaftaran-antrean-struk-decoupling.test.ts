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
import { status_antrean, status_keaktifan_warga, jenis_kelamin, status_keluarga, status_pernikahan } from "@prisma/client";

test("Pendaftaran Antrean, Pop-up Struk, Routing Kluster, dan Decoupling Pencetakan Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    getRegistrationQueues,
    formatStrukDateTime,
    formatQueueNumber,
  } = await import("../src/server/queue");

  // Siapkan warga aktif untuk pengujian
  let wargaAktif = await prisma.master_warga.findFirst({
    where: { status_keaktifan_warga: status_keaktifan_warga.AKTIF },
  });

  if (!wargaAktif) {
    wargaAktif = await prisma.master_warga.create({
      data: {
        nama: "Warga Uji Pendaftaran Antrean",
        nik: "9912019900012345",
        no_kk: "3201010101990001",
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("1995-05-15"),
        rt_rw: "02/03",
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
  }

  await t.test("§11.1 & §11.2: Alokasi Struk Antrean memuat 7 Field Wajib", async () => {
    const idempotencyKey = `test-struk-7fields-${Date.now()}`;
    const allocation = await allocateQueueReceipt({
      wargaId: wargaAktif.id,
      idempotencyKey,
    });

    // 1. Nama
    assert.ok(allocation.residentName, "Wajib memuat Nama warga");
    assert.equal(allocation.residentName, wargaAktif.nama);

    // 2. Tempat Posyandu
    assert.equal(
      allocation.tempatPosyandu,
      "Posyandu Prima Sida Mukti",
      "Tempat Posyandu wajib 'Posyandu Prima Sida Mukti'",
    );

    // 3. Hari
    assert.ok(allocation.hari, "Wajib memuat Hari");

    // 4. Tanggal
    assert.ok(allocation.tanggal, "Wajib memuat Tanggal");

    // 5. Waktu
    assert.ok(allocation.waktu, "Wajib memuat Waktu");

    // 6. Nomor Antrean (§11.3 Prefix A/B)
    assert.ok(allocation.receiptNumber, "Wajib memuat Nomor Antrean");
    assert.match(
      allocation.receiptNumber,
      /^[AB]-\d{3}$/,
      "Format nomor antrean wajib A-xxx atau B-xxx",
    );

    // 7. Status Usia dan/atau Status Medis
    assert.ok(
      allocation.statusUsia !== undefined,
      "Wajib memuat Status Usia",
    );
    assert.ok(
      allocation.statusMedis !== undefined,
      "Wajib memuat Status Medis (bisa null)",
    );
  });

  await t.test("§11.3: Idempotency alokasi nomor antrean", async () => {
    const idempotencyKey = `test-idempotency-${Date.now()}`;
    const alloc1 = await allocateQueueReceipt({
      wargaId: wargaAktif.id,
      idempotencyKey,
    });

    const alloc2 = await allocateQueueReceipt({
      wargaId: wargaAktif.id,
      idempotencyKey,
    });

    assert.equal(
      alloc1.allocationId,
      alloc2.allocationId,
      "Alokasi dengan idempotencyKey sama harus menghasilkan allocationId yang sama",
    );
    assert.equal(
      alloc1.receiptNumber,
      alloc2.receiptNumber,
      "Nomor antrean harus identik untuk request yang sama",
    );
  });

  await t.test("§12.1 & §12.2: Persistence Antrean status Menunggu dan Routing Kluster", async () => {
    const idempotencyKey = `test-persist-routing-${Date.now()}`;
    const alloc = await allocateQueueReceipt({
      wargaId: wargaAktif.id,
      idempotencyKey,
    });

    assert.equal(alloc.confirmed, false, "Alokasi belum confirmed sebelum commit");

    // Eksekusi konfirmasi antrean (baik jalur Cetak Struk maupun Lanjut Tanpa Cetak)
    const confirmed = await confirmQueueReceipt(alloc.allocationId);
    assert.equal(confirmed.confirmed, true, "Antrean wajib berstatus confirmed");
    assert.ok(confirmed.registrationId, "RegistrationId wajib terisi");
    assert.ok(confirmed.queueId, "QueueId wajib terisi");

    // Periksa tabel riwayat_pendaftaran
    const reg = await prisma.riwayat_pendaftaran.findUnique({
      where: { id: confirmed.registrationId },
    });
    assert.ok(reg, "Record riwayat_pendaftaran wajib tersimpan");
    assert.equal(
      reg.status_antrean,
      status_antrean.MENUNGGU,
      "Status antrean awal di riwayat_pendaftaran wajib 'Menunggu'",
    );
    assert.equal(reg.nomor_antrean, alloc.receiptNumber);

    // Periksa tabel antrean
    const queue = await prisma.antrean.findUnique({
      where: { id: confirmed.queueId },
    });
    assert.ok(queue, "Record antrean wajib tersimpan");
    assert.equal(
      queue.status,
      status_antrean.MENUNGGU,
      "Status antrean awal di tabel antrean wajib 'Menunggu'",
    );
    assert.equal(
      queue.kategori,
      alloc.category,
      "Routing kluster wajib sesuai Kategori Pelayanan Skrining",
    );
  });

  await t.test("§13.3: Cetak Ulang data struk tersedia pada Riwayat Pendaftaran Antrean Hari Ini", async () => {
    const idempotencyKey = `test-cetak-ulang-${Date.now()}`;
    const alloc = await allocateQueueReceipt({
      wargaId: wargaAktif.id,
      idempotencyKey,
    });
    const confirmed = await confirmQueueReceipt(alloc.allocationId);

    const history = await getRegistrationQueues();
    const entry = history.find((q) => q.id === confirmed.queueId);
    assert.ok(entry, "Antrean yang baru dibuat harus ditemukan di Riwayat Pendaftaran");

    // Periksa field struk yang tersedia untuk cetak ulang
    assert.equal(entry.receiptNumber, alloc.receiptNumber);
    assert.equal(entry.residentName, wargaAktif.nama);
    assert.equal(entry.tempatPosyandu, "Posyandu Prima Sida Mukti");
    assert.ok(entry.hari, "Hari wajib tersedia pada entry riwayat");
    assert.ok(entry.tanggal, "Tanggal wajib tersedia pada entry riwayat");
    assert.ok(entry.waktu, "Waktu wajib tersedia pada entry riwayat");
    assert.ok(entry.statusUsia, "Status Usia wajib tersedia pada entry riwayat");
  });

  await t.test("§7.1: Penolakan Pendaftaran Warga Non-Aktif (Meninggal / Pindah)", async () => {
    let nonAktif = await prisma.master_warga.findFirst({
      where: { status_keaktifan_warga: status_keaktifan_warga.MENINGGAL },
    });

    if (!nonAktif) {
      nonAktif = await prisma.master_warga.create({
        data: {
          nama: "Warga Nonaktif Test",
          nik: "9912019900099887",
          no_kk: "3201010101990002",
          jenis_kelamin: jenis_kelamin.LAKI_LAKI,
          tanggal_lahir: new Date("1980-01-01"),
          rt_rw: "01/01",
          status_keluarga: status_keluarga.KEPALA_KELUARGA,
          status_pernikahan: status_pernikahan.KAWIN,
          status_keaktifan_warga: status_keaktifan_warga.MENINGGAL,
          tanggal_meninggal: new Date(),
        },
      });
    }

    await assert.rejects(
      async () => {
        await allocateQueueReceipt({
          wargaId: nonAktif.id,
          idempotencyKey: `test-reject-inactive-${Date.now()}`,
        });
      },
      /tidak dapat didaftarkan ke antrean/,
      "Backend wajib menolak pendaftaran warga Meninggal/Pindah",
    );
  });
});
