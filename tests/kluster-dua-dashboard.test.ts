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
  kategori_pelayanan_skrining,
  status_antrean,
  status_keluarga,
  status_pernikahan,
  jenis_kelamin,
} from "@prisma/client";

test("Meja Kluster 2 Dashboard — Stat Cards, Card View, Prioritas & Real-Time Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    getDeskQueues,
    getOperationalDate,
    getQueueDashboardSynchronizationSnapshot,
  } = await import("../src/server/queue");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // 1. Setup dummy warga K2
  const nikK2_1 = `3201${String(timestamp).slice(-12)}`;
  const nikK2_2 = `3202${String(timestamp).slice(-12)}`;
  const nikK2_3 = `3203${String(timestamp).slice(-12)}`;

  const warga1 = await prisma.master_warga.create({
    data: {
      nik: nikK2_1,
      nama: `Warga K2 Pertama ${timestamp}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date("2020-01-01"),
      no_kk: "3201010101010001",
      status_keluarga: status_keluarga.ANAK,
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      rt_rw: "01/02",
    },
  });

  const warga2 = await prisma.master_warga.create({
    data: {
      nik: nikK2_2,
      nama: `Warga K2 Kedua ${timestamp}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date("2021-06-15"),
      no_kk: "3201010101010002",
      status_keluarga: status_keluarga.ANAK,
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      rt_rw: "02/02",
    },
  });

  const warga3 = await prisma.master_warga.create({
    data: {
      nik: nikK2_3,
      nama: `Warga K2 Ketiga ${timestamp}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: new Date("2019-03-10"),
      no_kk: "3201010101010003",
      status_keluarga: status_keluarga.ANAK,
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      rt_rw: "03/02",
    },
  });

  // Alokasikan dan konfirmasi antrean K2
  const alloc1 = await allocateQueueReceipt({
    idempotencyKey: `alloc-k2-test-${timestamp}-1`,
    wargaId: warga1.id,
  });
  const conf1 = await confirmQueueReceipt(alloc1.allocationId);

  const alloc2 = await allocateQueueReceipt({
    idempotencyKey: `alloc-k2-test-${timestamp}-2`,
    wargaId: warga2.id,
  });
  const conf2 = await confirmQueueReceipt(alloc2.allocationId);

  const alloc3 = await allocateQueueReceipt({
    idempotencyKey: `alloc-k2-test-${timestamp}-3`,
    wargaId: warga3.id,
  });
  const conf3 = await confirmQueueReceipt(alloc3.allocationId);

  await t.test("§3.1 - §3.3: Stat Card Dashboard K2 memuat 4 statistik dan terisi real-time", async () => {
    const snapshot = await getQueueDashboardSynchronizationSnapshot();

    assert.ok(snapshot.kluster2StatCards, "Snapshot wajib menyertakan kluster2StatCards");
    assert.strictEqual(typeof snapshot.kluster2StatCards.totalAntrean, "number");
    assert.strictEqual(typeof snapshot.kluster2StatCards.sisaAntrean, "number");
    assert.strictEqual(typeof snapshot.kluster2StatCards.wajibDirujuk, "number");
    assert.strictEqual(typeof snapshot.kluster2StatCards.skriningTbcPositif, "number");

    // Total antrean K2 minimal 3 yang baru dibuat
    assert.ok(snapshot.kluster2StatCards.totalAntrean >= 3);
    assert.ok(snapshot.kluster2StatCards.sisaAntrean >= 3);
  });

  await t.test("§3.2 & §3.3: Perhitungan Wajib Dirujuk dan Skrining TBC Positif berbasis hasil_skrining K2", async () => {
    // Simulasikan hasil_skrining untuk warga1: kesimpulan_rujukan = true, indikator_tbc_positif = false
    await prisma.hasil_skrining.create({
      data: {
        warga_id: warga1.id,
        riwayat_pendaftaran_id: conf1.registrationId,
        tanggal_kunjungan: operationalDate,
        kategori_form_skrining: "BAYI_BALITA_APRAS",
        payload_jawaban: { rujuk: "Ya" },
        kesimpulan_rujukan: true,
        indikator_tbc_positif: false,
      },
    });

    // Simulasikan hasil_skrining untuk warga2: kesimpulan_rujukan = false, indikator_tbc_positif = true
    await prisma.hasil_skrining.create({
      data: {
        warga_id: warga2.id,
        riwayat_pendaftaran_id: conf2.registrationId,
        tanggal_kunjungan: operationalDate,
        kategori_form_skrining: "BAYI_BALITA_APRAS",
        payload_jawaban: { tbc: "Positif" },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: true,
      },
    });

    const snapshot = await getQueueDashboardSynchronizationSnapshot();
    assert.ok(snapshot.kluster2StatCards!.wajibDirujuk >= 1, "Wajib dirujuk minimal 1");
    assert.ok(snapshot.kluster2StatCards!.skriningTbcPositif >= 1, "Skrining TBC positif minimal 1");
  });

  await t.test("§4.2 & §4.3: Card View Antrean Hari Ini memuat 5 field dan relasi warga", async () => {
    const queues = await getDeskQueues("KLUSTER_2");
    assert.ok(queues.length >= 3, "Harus mengembalikan seluruh antrean K2 hari ini");

    const entry1 = queues.find((q) => q.id === conf1.queueId);
    assert.ok(entry1, "Antrean warga 1 harus ditemukan");

    // 1. nomor_antrean (receiptNumber)
    assert.strictEqual(entry1.receiptNumber, `A-${String(alloc1.queueNumber).padStart(3, "0")}`);
    // 2. Nama (residentName) dari master_warga
    assert.strictEqual(entry1.residentName, warga1.nama);
    // 3. waktu_daftar (waktuDaftar)
    assert.ok(entry1.waktuDaftar, "waktuDaftar harus ada");
    assert.ok(!isNaN(new Date(entry1.waktuDaftar!).getTime()), "waktuDaftar harus berupa ISO string yang valid");
    // 4. sasaran_saat_daftar (sasaranIndividu)
    assert.ok(entry1.sasaranIndividu, "sasaranIndividu harus ada");
    // 5. status_antrean (status)
    assert.strictEqual(entry1.status, "MENUNGGU");
  });

  await t.test("§13.1 - §13.4: Prioritas & Pengurutan antrean: waktu_panggil_ulang ASC > waktu_daftar ASC", async () => {
    // Ubah waktu_daftar secara eksplisit agar urutan terbukti bukan nomor antrean
    // Warga 2 (nomor antrean lebih besar) didaftarkan lebih awal dari Warga 3
    const t0 = new Date(Date.now() - 60000); // 1 menit lalu
    const t1 = new Date(Date.now() - 30000); // 30 detik lalu

    await prisma.riwayat_pendaftaran.update({
      where: { id: conf3.registrationId },
      data: { waktu_daftar: t0 },
    });

    await prisma.riwayat_pendaftaran.update({
      where: { id: conf1.registrationId },
      data: { waktu_daftar: t1 },
    });

    // Beri Warga 1 waktu_panggil_ulang (antrean dilewati dipanggil ulang)
    const tRecalled = new Date(Date.now() - 10000);
    await prisma.riwayat_pendaftaran.update({
      where: { id: conf1.registrationId },
      data: { waktu_panggil_ulang: tRecalled },
    });

    const queues = await getDeskQueues("KLUSTER_2");

    // Warga 1 yang memiliki waktu_panggil_ulang HARUS berada di urutan teratas (§13.1, §13.3)
    const idx1 = queues.findIndex((q) => q.id === conf1.queueId);
    const idx3 = queues.findIndex((q) => q.id === conf3.queueId);

    assert.ok(idx1 < idx3, "Antrean dengan waktu_panggil_ulang harus di atas antrean tanpa waktu_panggil_ulang");

    // Hilangkan waktu_panggil_ulang pada Warga 1 untuk menguji secondary sort waktu_daftar ASC
    await prisma.riwayat_pendaftaran.update({
      where: { id: conf1.registrationId },
      data: { waktu_panggil_ulang: null },
    });

    const queuesNoRecall = await getDeskQueues("KLUSTER_2");
    const idx1NoRecall = queuesNoRecall.findIndex((q) => q.id === conf1.queueId);
    const idx3NoRecall = queuesNoRecall.findIndex((q) => q.id === conf3.queueId);

    // Warga 3 didaftarkan pada t0 (lebih awal dari t1), jadi Warga 3 harus muncul sebelum Warga 1
    // meskipun nomor antrean Warga 3 lebih besar (§13.2, §13.4)
    assert.ok(
      idx3NoRecall < idx1NoRecall,
      "Antrean dengan waktu_daftar lebih awal harus di depan, mengabaikan nomor antrean (§13.2 & §13.4)"
    );
  });
});
