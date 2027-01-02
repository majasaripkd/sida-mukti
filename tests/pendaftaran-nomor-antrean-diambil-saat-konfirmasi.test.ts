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

test("Nomor Antrean Diambil Saat Tombol Konfirmasi Diklik Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { getOperationalDate } = await import("../src/server/queue");
  const {
    allocateQueueReceiptAction,
    confirmQueueReceiptAction,
  } = await import("../src/server/actions");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // Buat dua warga uji
  const warga1 = await prisma.master_warga.create({
    data: {
      nama: `Warga Test Alokasi 1 ${timestamp}`,
      nik: `999101${timestamp.toString().slice(-10)}`,
      no_kk: `320101${timestamp.toString().slice(-10)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date("1995-01-01"),
      rt_rw: "01/01",
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_pernikahan: status_pernikahan.KAWIN,
      status_keaktifan_warga: status_keaktifan_warga.AKTIF,
    },
  });

  const warga2 = await prisma.master_warga.create({
    data: {
      nama: `Warga Test Alokasi 2 ${timestamp}`,
      nik: `999102${timestamp.toString().slice(-10)}`,
      no_kk: `320102${timestamp.toString().slice(-10)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date("1996-02-02"),
      rt_rw: "01/01",
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_pernikahan: status_pernikahan.KAWIN,
      status_keaktifan_warga: status_keaktifan_warga.AKTIF,
    },
  });

  await t.test("1. Membuka pop-up (allocateQueueReceiptAction) TIDAK menambah counter antrean di database", async () => {
    const counterBefore = await prisma.counter_nomor_antrean.findUnique({
      where: {
        tanggal_operasional_kategori: {
          tanggal_operasional: operationalDate,
          kategori: "KLUSTER_3",
        },
      },
    });
    const nomorSebelum = counterBefore?.nomor_terakhir ?? 0;

    // Buka pop-up untuk Warga 1 (preview)
    const previewResult = await allocateQueueReceiptAction({
      wargaId: warga1.id,
      idempotencyKey: `preview-warga1-${timestamp}`,
    });

    assert.equal(previewResult.success, true);
    assert.ok(previewResult.data);
    assert.equal(previewResult.data.confirmed, false);

    // Cek bahwa counter di database sama sekali tidak bertambah
    const counterAfter = await prisma.counter_nomor_antrean.findUnique({
      where: {
        tanggal_operasional_kategori: {
          tanggal_operasional: operationalDate,
          kategori: "KLUSTER_3",
        },
      },
    });

    assert.equal(
      counterAfter?.nomor_terakhir ?? 0,
      nomorSebelum,
      "Counter nomor antrean TIDAK boleh bertambah hanya karena pop-up dibuka",
    );

    // Pastikan tidak ada antrean atau riwayat pendaftaran yang dibuat
    const antreanWarga1 = await prisma.antrean.findFirst({
      where: {
        tanggal_operasional: operationalDate,
        riwayat_pendaftaran: { warga_id: warga1.id },
      },
    });
    assert.equal(antreanWarga1, null, "Antrean tidak boleh dibuat saat pop-up dibuka");
  });

  await t.test("2. Mengklik tombol konfirmasi (confirmQueueReceiptAction) BARU mengambil nomor antrean dari counter", async () => {
    const counterBefore = await prisma.counter_nomor_antrean.findUnique({
      where: {
        tanggal_operasional_kategori: {
          tanggal_operasional: operationalDate,
          kategori: "KLUSTER_3",
        },
      },
    });
    const nomorSebelum = counterBefore?.nomor_terakhir ?? 0;

    // Klik tombol konfirmasi (misal 'Cetak Struk' atau 'Lanjutkan Tanpa Cetak Struk')
    const confirmResult = await confirmQueueReceiptAction({
      wargaId: warga1.id,
      idempotencyKey: `confirm-warga1-${timestamp}`,
    });

    assert.equal(confirmResult.success, true);
    assert.ok(confirmResult.data);
    assert.equal(confirmResult.data.confirmed, true);
    assert.equal(confirmResult.data.queueNumber, nomorSebelum + 1);

    // Cek bahwa counter di database sekarang resmi bertambah 1
    const counterAfter = await prisma.counter_nomor_antrean.findUnique({
      where: {
        tanggal_operasional_kategori: {
          tanggal_operasional: operationalDate,
          kategori: "KLUSTER_3",
        },
      },
    });
    assert.equal(
      counterAfter?.nomor_terakhir,
      nomorSebelum + 1,
      "Counter nomor antrean harus bertambah 1 saat tombol konfirmasi diklik",
    );

    // Pastikan antrean di database sudah berstatus MENUNGGU
    const antreanWarga1 = await prisma.antrean.findFirst({
      where: {
        tanggal_operasional: operationalDate,
        riwayat_pendaftaran: { warga_id: warga1.id },
      },
    });
    assert.ok(antreanWarga1);
    assert.equal(antreanWarga1.status, status_antrean.MENUNGGU);
    assert.equal(antreanWarga1.nomor_antrean, nomorSebelum + 1);
  });

  await t.test("3. Pop-up yang dibuka lalu dibatalkan tidak menyebabkan nomor antrean melompat", async () => {
    const counterSebelumWarga2 = await prisma.counter_nomor_antrean.findUnique({
      where: {
        tanggal_operasional_kategori: {
          tanggal_operasional: operationalDate,
          kategori: "KLUSTER_3",
        },
      },
    });
    const nomorSebelumnya = counterSebelumWarga2?.nomor_terakhir ?? 0;

    // Simulasikan kader membuka pop-up untuk warga lain lalu batal / tutup modal tanpa klik tombol
    const dummyWarga = await prisma.master_warga.create({
      data: {
        nama: `Warga Batal ${timestamp}`,
        nik: `999103${timestamp.toString().slice(-10)}`,
        no_kk: `320103${timestamp.toString().slice(-10)}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("1992-03-03"),
        rt_rw: "01/01",
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });

    // Pop-up dibuka untuk dummyWarga
    await allocateQueueReceiptAction({
      wargaId: dummyWarga.id,
      idempotencyKey: `preview-batal-${timestamp}`,
    });

    // Pop-up ditutup / dibatalkan (tidak ada panggilan confirmQueueReceiptAction)

    // Sekarang kader mendaftarkan Warga 2 dan mengklik 'Lanjutkan Tanpa Cetak Struk'
    const confirmWarga2 = await confirmQueueReceiptAction({
      wargaId: warga2.id,
      idempotencyKey: `confirm-warga2-${timestamp}`,
    });

    assert.equal(confirmWarga2.success, true);
    assert.ok(confirmWarga2.data);

    // Nomor antrean Warga 2 HARUS tepat melanjutkan nomor sebelumnya (tanpa melompat!)
    assert.equal(
      confirmWarga2.data.queueNumber,
      nomorSebelumnya + 1,
      "Nomor antrean Warga 2 tidak boleh melompat meskipun ada pop-up lain yang sempat dibuka lalu ditutup",
    );
  });
});
