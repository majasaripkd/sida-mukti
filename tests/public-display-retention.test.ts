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
} from "@prisma/client";

test("Verifikasi Retensi Tampilan Layar Publik (Sedang Diperiksa, Selesai, Dilewati & Trigger Pergantian)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    skipOperationalQueue,
    getOperationalDate,
    getQueueSynchronizationSnapshot,
    getQueueDashboardSynchronizationSnapshot,
  } = await import("../src/server/queue");
  const { createPublicDisplayPairing, getPublicDisplayQueueSnapshot } = await import(
    "../src/server/public-display"
  );

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();
  const testNik1 = `3273${String(timestamp).slice(-12)}`;
  const testNik2 = `3274${String(timestamp + 1).slice(-12)}`;

  let testWargaId1: number | null = null;
  let testQueueId1: string | null = null;
  let testRegId1: number | null = null;

  let testWargaId2: number | null = null;
  let testQueueId2: string | null = null;
  let testRegId2: number | null = null;

  let displayCredential = "";
  let displayId = "";

  try {
    await t.test("1. Setup Pairing Layar Publik dan Pendaftaran 2 Warga Kluster 3", async () => {
      // Setup sesi display pairing untuk scope KLUSTER_3
      const pairing = await createPublicDisplayPairing("KLUSTER_3", "TV Uji Retensi");
      displayCredential = pairing.credential;
      displayId = pairing.displayId;

      const tglLahir = new Date();
      tglLahir.setFullYear(tglLahir.getFullYear() - 30);

      // Warga 1 (Dewasa - Kluster 3)
      const warga1 = await prisma.master_warga.create({
        data: {
          nik: testNik1,
          nama: `Warga Uji Retensi 1 ${timestamp}`,
          no_kk: testNik1,
          jenis_kelamin: jenis_kelamin.LAKI_LAKI,
          tanggal_lahir: tglLahir,
          rt_rw: "01/01",
          status_keluarga: status_keluarga.KEPALA_KELUARGA,
          status_pernikahan: status_pernikahan.KAWIN,
        },
      });
      testWargaId1 = warga1.id;

      const alloc1 = await allocateQueueReceipt({
        wargaId: warga1.id,
        idempotencyKey: `retention-test-1-${timestamp}`,
      });
      const confirm1 = await confirmQueueReceipt(alloc1.allocationId);
      testQueueId1 = confirm1.queueId;
      testRegId1 = confirm1.registrationId;

      // Warga 2 (Dewasa - Kluster 3)
      const warga2 = await prisma.master_warga.create({
        data: {
          nik: testNik2,
          nama: `Warga Uji Retensi 2 ${timestamp}`,
          no_kk: testNik2,
          jenis_kelamin: jenis_kelamin.PEREMPUAN,
          tanggal_lahir: tglLahir,
          rt_rw: "01/01",
          status_keluarga: status_keluarga.ISTRI,
          status_pernikahan: status_pernikahan.KAWIN,
        },
      });
      testWargaId2 = warga2.id;

      const alloc2 = await allocateQueueReceipt({
        wargaId: warga2.id,
        idempotencyKey: `retention-test-2-${timestamp}`,
      });
      const confirm2 = await confirmQueueReceipt(alloc2.allocationId);
      testQueueId2 = confirm2.queueId;
      testRegId2 = confirm2.registrationId;

      assert.ok(testQueueId1, "Antrean 1 berhasil dibuat");
      assert.ok(testQueueId2, "Antrean 2 berhasil dibuat");
    });

    await t.test("2. Status 'Sedang Diperiksa' aktif dan ditampilkan di Layar Publik", async () => {
      // Kader memanggil Warga 1
      await callOperationalQueue(testQueueId1!, "KLUSTER_3");

      // Kader mulai mengisi form skrining (pemeriksaan dimulai)
      await startQueueScreening(testQueueId1!, "KLUSTER_3");

      const queue1 = await prisma.antrean.findUniqueOrThrow({ where: { id: testQueueId1! } });
      assert.strictEqual(queue1.status, status_antrean.SEDANG_DIPERIKSA);

      // Verifikasi snapshot Layar Publik
      const snapshot = await getPublicDisplayQueueSnapshot({
        credential: displayCredential,
        displayId,
      });

      const k3 = snapshot.categories.find((c) => c.category === "KLUSTER_3");
      assert.ok(k3, "Kategori KLUSTER_3 ditemukan pada snapshot Layar Publik");
      assert.strictEqual(k3.activeQueueNumber, queue1.nomor_antrean);
      assert.strictEqual(k3.status, "SEDANG_DIPERIKSA");
    });

    await t.test("3. Status 'Selesai' tetap tertahan di Layar Publik setelah form disimpan", async () => {
      // Simulasikan form skrining selesai (status antrean beralih ke SELESAI)
      await prisma.antrean.update({
        where: { id: testQueueId1! },
        data: {
          status: status_antrean.SELESAI,
          diperbarui_pada: new Date(),
        },
      });

      // Verifikasi snapshot Layar Publik: Nomor antrean dan status SELESAI WAJIB TETAP TERTAHAN
      const snapshotDisplay = await getPublicDisplayQueueSnapshot({
        credential: displayCredential,
        displayId,
      });

      const k3Display = snapshotDisplay.categories.find((c) => c.category === "KLUSTER_3");
      const q1 = await prisma.antrean.findUniqueOrThrow({ where: { id: testQueueId1! } });

      assert.ok(k3Display, "Kategori KLUSTER_3 ditemukan pada snapshot Layar Publik");
      assert.strictEqual(
        k3Display.activeQueueNumber,
        q1.nomor_antrean,
        "Nomor antrean pada Layar Publik WAJIB tetap tertahan menampilkan warga yang selesai",
      );
      assert.strictEqual(
        k3Display.status,
        "SELESAI",
        "Status pada Layar Publik WAJIB menampilkan 'SELESAI'",
      );

      // Verifikasi terisolasi: Dashboard operasional standar (tanpa retainLastCalledForDisplay) tidak terpengaruh
      const snapshotDashboard = await getQueueDashboardSynchronizationSnapshot();
      const k3Dashboard = snapshotDashboard.categories.find((c) => c.category === "KLUSTER_3");
      assert.strictEqual(
        k3Dashboard?.activeQueueNumber,
        null,
        "Dashboard pendaftaran tetap bernilai null saat tidak ada antrean yang sedang aktif dipanggil",
      );
    });

    await t.test("4. Trigger Pergantian: Layar Publik berganti saat kader memanggil antrean berikutnya", async () => {
      // Kader menekan tombol 'Panggil Warga' untuk Warga 2 (B-002)
      await callOperationalQueue(testQueueId2!, "KLUSTER_3");

      const q2 = await prisma.antrean.findUniqueOrThrow({ where: { id: testQueueId2! } });
      assert.strictEqual(q2.status, status_antrean.DIPANGGIL);

      // Layar Publik seketika berganti ke Warga 2 dengan status DIPANGGIL
      const snapshotDisplay = await getPublicDisplayQueueSnapshot({
        credential: displayCredential,
        displayId,
      });

      const k3Display = snapshotDisplay.categories.find((c) => c.category === "KLUSTER_3");
      assert.strictEqual(
        k3Display?.activeQueueNumber,
        q2.nomor_antrean,
        "Layar Publik seketika berganti ke nomor antrean warga yang baru dipanggil",
      );
      assert.strictEqual(
        k3Display?.status,
        "DIPANGGIL",
        "Status pada Layar Publik menjadi 'DIPANGGIL'",
      );
    });

    await t.test("5. Status 'Dilewati' tetap tertahan di Layar Publik setelah kader menekan Lewati", async () => {
      // Kader menekan tombol 'Lewati' untuk Warga 2
      await skipOperationalQueue(testQueueId2!, "KLUSTER_3");

      const q2 = await prisma.antrean.findUniqueOrThrow({ where: { id: testQueueId2! } });
      assert.strictEqual(q2.status, status_antrean.DILEWATI);

      // Verifikasi snapshot Layar Publik: Nomor antrean dan status DILEWATI WAJIB TETAP TERTAHAN
      const snapshotDisplay = await getPublicDisplayQueueSnapshot({
        credential: displayCredential,
        displayId,
      });

      const k3Display = snapshotDisplay.categories.find((c) => c.category === "KLUSTER_3");
      assert.strictEqual(
        k3Display?.activeQueueNumber,
        q2.nomor_antrean,
        "Nomor antrean pada Layar Publik WAJIB tetap tertahan menampilkan warga yang dilewati",
      );
      assert.strictEqual(
        k3Display?.status,
        "DILEWATI",
        "Status pada Layar Publik WAJIB menampilkan 'DILEWATI'",
      );
    });

    await t.test("6. Pembersihan Data Pengujian Laboratorium", async () => {
      // Bersihkan pairing display
      if (displayId) {
        await prisma.public_display.deleteMany({ where: { display_id: displayId } });
        await prisma.sesi_public_display.deleteMany({ where: { id: displayId } });
      }

      // Bersihkan data antrean & pendaftaran
      for (const qId of [testQueueId1, testQueueId2]) {
        if (qId) {
          await prisma.event_sinkronisasi_antrean.deleteMany({ where: { antrean_id: qId } });
          await prisma.antrean.deleteMany({ where: { id: qId } });
        }
      }
      for (const rId of [testRegId1, testRegId2]) {
        if (rId) {
          await prisma.riwayat_pendaftaran.deleteMany({ where: { id: rId } });
        }
      }
      for (const wId of [testWargaId1, testWargaId2]) {
        if (wId) {
          await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: wId } });
          await prisma.master_warga.deleteMany({ where: { id: wId } });
        }
      }

      const remainingWarga = await prisma.master_warga.count({
        where: { nik: { in: [testNik1, testNik2] } },
      });
      assert.strictEqual(remainingWarga, 0, "Data warga uji berhasil dibersihkan total (0 tersisa)");
    });
  } finally {
    // Cleanup cadangan jika terjadi kegagalan tak terduga
    if (displayId) {
      await prisma.public_display.deleteMany({ where: { display_id: displayId } }).catch(() => {});
      await prisma.sesi_public_display.deleteMany({ where: { id: displayId } }).catch(() => {});
    }
    for (const qId of [testQueueId1, testQueueId2]) {
      if (qId) {
        await prisma.event_sinkronisasi_antrean.deleteMany({ where: { antrean_id: qId } }).catch(() => {});
        await prisma.antrean.deleteMany({ where: { id: qId } }).catch(() => {});
      }
    }
    for (const rId of [testRegId1, testRegId2]) {
      if (rId) {
        await prisma.riwayat_pendaftaran.deleteMany({ where: { id: rId } }).catch(() => {});
      }
    }
    for (const wId of [testWargaId1, testWargaId2]) {
      if (wId) {
        await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: wId } }).catch(() => {});
        await prisma.master_warga.deleteMany({ where: { id: wId } }).catch(() => {});
      }
    }
  }
});

