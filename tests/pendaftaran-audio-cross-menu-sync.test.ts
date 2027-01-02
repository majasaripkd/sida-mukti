/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before importing server modules in Node test runner
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  jenis_kelamin,
  status_antrean,
  status_keluarga,
  status_pernikahan,
  kategori_pelayanan_skrining,
} from "@prisma/client";

test("Meja Pendaftaran — Audio Pemanggilan Antrean Lintas Menu & Efisiensi Sinkronisasi Dashboard Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    reannounceOperationalQueue,
    getOperationalDate,
    getQueueDashboardSynchronizationSnapshot,
  } = await import("../src/server/queue");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  let testWargaIdK2: number | null = null;
  let testQueueIdK2: string | null = null;
  let testRegIdK2: number | null = null;

  let testWargaIdK3: number | null = null;
  let testQueueIdK3: string | null = null;
  let testRegIdK3: number | null = null;

  try {
    // ═════════════════════════════════════════════════════════════════════════
    // 1. Verifikasi Struktur Kode & Integrasi Arsitektur Provider Lintas Menu
    // ═════════════════════════════════════════════════════════════════════════
    await t.test("1. Verifikasi MejaPendaftaranLayout membungkus seluruh menu dalam PendaftaranSyncProvider", () => {
      const layoutCode = fs.readFileSync(
        path.resolve(process.cwd(), "src/app/meja-pendaftaran/layout.tsx"),
        "utf-8"
      );
      assert.ok(
        layoutCode.includes("PendaftaranSyncProvider"),
        "MejaPendaftaranLayout wajib membungkus konten dalam PendaftaranSyncProvider",
      );
      assert.ok(
        layoutCode.includes("<SidebarLayout"),
        "SidebarLayout wajib berada di dalam PendaftaranSyncProvider",
      );

      const providerCode = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/pendaftaran/pendaftaran-sync-provider.tsx"),
        "utf-8"
      );
      assert.ok(
        providerCode.includes("useQueueAudioSync"),
        "PendaftaranSyncProvider wajib mengaktifkan useQueueAudioSync secara persisten di level layout",
      );
      assert.ok(
        providerCode.includes("useVersionedPolling"),
        "PendaftaranSyncProvider wajib menjalankan sinkronisasi useVersionedPolling secara terpusat",
      );

      const dashboardCode = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/queue/queue-dashboard-sync.tsx"),
        "utf-8"
      );
      assert.ok(
        dashboardCode.includes("usePendaftaranSync"),
        "QueueDashboardSync wajib mengonsumsi context usePendaftaranSync saat tersedia",
      );
    });

    // ═════════════════════════════════════════════════════════════════════════
    // 2. Setup Data Pengujian di Database Uji (sida_mukti_test)
    // ═════════════════════════════════════════════════════════════════════════
    await t.test("2. Setup antrean pengujian untuk Kluster 2 dan Kluster 3", async () => {
      // Setup Warga Kluster 2
      const wargaK2 = await prisma.master_warga.create({
        data: {
          nik: `3273${String(timestamp).slice(-11)}2`,
          nama: `Warga Test Audio K2 ${timestamp}`,
          no_kk: `3273${String(timestamp).slice(-11)}2`,
          jenis_kelamin: jenis_kelamin.PEREMPUAN,
          tanggal_lahir: new Date("2018-05-10"),
          rt_rw: "01/01",
          status_keluarga: status_keluarga.ANAK,
          status_pernikahan: status_pernikahan.BELUM_KAWIN,
          status_medis: null,
        },
      });
      testWargaIdK2 = wargaK2.id;

      const allocK2 = await allocateQueueReceipt({
        idempotencyKey: `alloc-k2-${timestamp}`,
        wargaId: wargaK2.id,
      });
      const confK2 = await confirmQueueReceipt(allocK2.allocationId);
      testQueueIdK2 = confK2.queueId;
      testRegIdK2 = confK2.registrationId;

      // Setup Warga Kluster 3
      const wargaK3 = await prisma.master_warga.create({
        data: {
          nik: `3273${String(timestamp).slice(-11)}3`,
          nama: `Warga Test Audio K3 ${timestamp}`,
          no_kk: `3273${String(timestamp).slice(-11)}3`,
          jenis_kelamin: jenis_kelamin.LAKI_LAKI,
          tanggal_lahir: new Date("1985-02-15"),
          rt_rw: "02/03",
          status_keluarga: status_keluarga.KEPALA_KELUARGA,
          status_pernikahan: status_pernikahan.KAWIN,
          status_medis: null,
        },
      });
      testWargaIdK3 = wargaK3.id;

      const allocK3 = await allocateQueueReceipt({
        idempotencyKey: `alloc-k3-${timestamp}`,
        wargaId: wargaK3.id,
      });
      const confK3 = await confirmQueueReceipt(allocK3.allocationId);
      testQueueIdK3 = confK3.queueId;
      testRegIdK3 = confK3.registrationId;

      assert.ok(testQueueIdK2);
      assert.ok(testQueueIdK3);
    });

    // ═════════════════════════════════════════════════════════════════════════
    // 3. Verifikasi Kecepatan & Ketahanan Snapshot Tanpa Kendala Lock
    // ═════════════════════════════════════════════════════════════════════════
    await t.test("3. Snapshot Dashboard berjalan cepat tanpa konflik transaksi Serializable", async () => {
      const startTime = Date.now();
      const snapshot = await getQueueDashboardSynchronizationSnapshot();
      const durationMs = Date.now() - startTime;

      assert.ok(durationMs < 3000, `Snapshot harus selesai di bawah 3000ms (tercatat ${durationMs}ms)`);
      assert.ok(snapshot.version, "Snapshot harus memuat versi sinkronisasi");
      assert.ok(snapshot.statCards, "Snapshot harus memuat statCards operasional");
      assert.ok(Array.isArray(snapshot.recentCalls), "recentCalls harus tersedia");
    });

    // ═════════════════════════════════════════════════════════════════════════
    // 4. Simulasi Pemanggilan Kluster 2 & Kluster 3 Lintas Menu
    // ═════════════════════════════════════════════════════════════════════════
    await t.test("4. Pemanggilan dari Meja Kluster 2 dan Kluster 3 menghasilkan sinyal audio yang konsisten", async () => {
      // Panggilan dari Meja Kluster 2 (dari menu Dashboard)
      const callResK2 = await callOperationalQueue(testQueueIdK2!, "KLUSTER_2");
      assert.ok(callResK2.version, "Panggilan Kluster 2 harus menghasilkan versi baru");

      const snapshotAfterK2 = await getQueueDashboardSynchronizationSnapshot();
      assert.strictEqual(
        snapshotAfterK2.latestCall?.version,
        callResK2.version,
        "Snapshot wajib memuat sinyal panggilan Kluster 2 sebagai latestCall",
      );
      assert.strictEqual(snapshotAfterK2.latestCall?.category, "KLUSTER_2");

      // Panggilan dari Meja Kluster 3 (dari form skrining / reannounce)
      // Pertama set status DIPANGGIL untuk K3
      await callOperationalQueue(testQueueIdK3!, "KLUSTER_3");
      const reannounceResK3 = await reannounceOperationalQueue(testQueueIdK3!, "KLUSTER_3");
      assert.ok(reannounceResK3.version, "Panggilan form skrining Kluster 3 harus menghasilkan versi baru");

      const snapshotAfterK3 = await getQueueDashboardSynchronizationSnapshot();
      assert.strictEqual(
        snapshotAfterK3.latestCall?.version,
        reannounceResK3.version,
        "Snapshot wajib memuat sinyal panggilan Kluster 3 sebagai latestCall",
      );
      assert.strictEqual(snapshotAfterK3.latestCall?.category, "KLUSTER_3");

      // Verifikasi recentCalls memuat kedua panggilan secara urut
      assert.ok(snapshotAfterK3.recentCalls, "recentCalls harus ada");
      const recentVersions = (snapshotAfterK3.recentCalls || []).map((c) => c.version);
      assert.ok(recentVersions.includes(callResK2.version), "recentCalls harus mencatat versi panggilan K2");
      assert.ok(recentVersions.includes(reannounceResK3.version), "recentCalls harus mencatat versi panggilan K3");
    });

    // ═════════════════════════════════════════════════════════════════════════
    // 5. Pembersihan Data Pengujian dari sida_mukti_test
    // ═════════════════════════════════════════════════════════════════════════
    await t.test("5. Pembersihan seluruh data pengujian dari sida_mukti_test", async () => {
      const queueIds: string[] = [testQueueIdK2, testQueueIdK3].filter((id): id is string => Boolean(id));
      const regIds: number[] = [testRegIdK2, testRegIdK3].filter((id): id is number => typeof id === "number");
      const wargaIds: number[] = [testWargaIdK2, testWargaIdK3].filter((id): id is number => typeof id === "number");

      if (queueIds.length > 0) {
        await prisma.event_sinkronisasi_antrean.deleteMany({
          where: { antrean_id: { in: queueIds } },
        });
        await prisma.antrean.deleteMany({
          where: { id: { in: queueIds } },
        });
      }
      if (regIds.length > 0) {
        await prisma.riwayat_pendaftaran.deleteMany({
          where: { id: { in: regIds } },
        });
      }
      if (wargaIds.length > 0) {
        await prisma.alokasi_nomor_antrean.deleteMany({
          where: { warga_id: { in: wargaIds } },
        });
        await prisma.master_warga.deleteMany({
          where: { id: { in: wargaIds } },
        });
      }

      // Verifikasi status bersih (0 tersisa)
      const remainingQueues = await prisma.antrean.count({
        where: { id: { in: queueIds } },
      });
      assert.strictEqual(remainingQueues, 0, "Data antrean pengujian harus 0 (bersih)");

      const remainingWarga = await prisma.master_warga.count({
        where: { id: { in: wargaIds } },
      });
      assert.strictEqual(remainingWarga, 0, "Data warga pengujian harus 0 (bersih)");
    });
  } finally {
    // Fallback safety cleanup
    const queueArr: Array<string | null> = [testQueueIdK2, testQueueIdK3];
    const queueIds: string[] = queueArr.filter((id): id is string => typeof id === "string");
    const regArr: Array<number | null> = [testRegIdK2, testRegIdK3];
    const regIds: number[] = regArr.filter((id): id is number => typeof id === "number");
    const wargaArr: Array<number | null> = [testWargaIdK2, testWargaIdK3];
    const wargaIds: number[] = wargaArr.filter((id): id is number => typeof id === "number");

    if (queueIds.length > 0) {
      await prisma.event_sinkronisasi_antrean.deleteMany({
        where: { antrean_id: { in: queueIds } },
      }).catch(() => {});
      await prisma.antrean.deleteMany({
        where: { id: { in: queueIds } },
      }).catch(() => {});
    }
    if (regIds.length > 0) {
      await prisma.riwayat_pendaftaran.deleteMany({
        where: { id: { in: regIds } },
      }).catch(() => {});
    }
    if (wargaIds.length > 0) {
      await prisma.alokasi_nomor_antrean.deleteMany({
        where: { warga_id: { in: wargaIds } },
      }).catch(() => {});
      await prisma.master_warga.deleteMany({
        where: { id: { in: wargaIds } },
      }).catch(() => {});
    }
  }
});

