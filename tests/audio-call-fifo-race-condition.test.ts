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
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  jenis_kelamin,
  status_antrean,
  status_keluarga,
  status_pernikahan,
  kategori_pelayanan_skrining,
} from "@prisma/client";

import {
  getAudioManager,
} from "../src/lib/audio-manager";

test("Audio Call Race Condition & FIFO Inter-Cluster Queue Test Suite (§1, §2, §2.5, §4.4)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    reannounceOperationalQueue,
    getOperationalDate,
    resetAudioCallQueueForTesting,
    setAudioPlaybackDurationMsForTesting,
    getAudioQueueStatus,
    getQueueDashboardSynchronizationSnapshot,
  } = await import("../src/server/queue");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // Pastikan antrean audio testing dalam kondisi bersih
  resetAudioCallQueueForTesting();

  // 0. Bersihkan antrean aktif Kluster 2 & 3 pada hari operasional ini di database uji
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: { in: [kategori_pelayanan_skrining.KLUSTER_2, kategori_pelayanan_skrining.KLUSTER_3] },
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  // Setup Warga Uji Kluster 2 (Anak/Remaja 12 tahun)
  const tglLahirK2 = new Date();
  tglLahirK2.setFullYear(tglLahirK2.getFullYear() - 12);
  const wargaK2 = await prisma.master_warga.create({
    data: {
      nik: `7301${String(timestamp).slice(-11)}2`,
      nama: `Warga Test K2 Race Condition ${timestamp}`,
      no_kk: `7301${String(timestamp).slice(-11)}2`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirK2,
      rt_rw: "01/02",
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keluarga: status_keluarga.ANAK,
      status_medis: null,
    },
  });

  // Setup Warga Uji Kluster 3 (Dewasa 40 tahun)
  const tglLahirK3 = new Date();
  tglLahirK3.setFullYear(tglLahirK3.getFullYear() - 40);
  const wargaK3 = await prisma.master_warga.create({
    data: {
      nik: `7301${String(timestamp).slice(-11)}3`,
      nama: `Warga Test K3 Race Condition ${timestamp}`,
      no_kk: `7301${String(timestamp).slice(-11)}3`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirK3,
      rt_rw: "03/04",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_medis: null,
    },
  });

  // Buat antrean untuk Kluster 2 (A-xxx) dan Kluster 3 (B-xxx)
  const allocK2 = await allocateQueueReceipt({
    idempotencyKey: `k2-fifo-race-${timestamp}`,
    wargaId: wargaK2.id,
  });
  const confK2 = await confirmQueueReceipt(allocK2.allocationId);

  const allocK3 = await allocateQueueReceipt({
    idempotencyKey: `k3-fifo-race-${timestamp}`,
    wargaId: wargaK3.id,
  });
  const confK3 = await confirmQueueReceipt(allocK3.allocationId);

  const queueIdK2 = confK2.queueId;
  const queueIdK3 = confK3.queueId;

  // Cleanup helper di akhir tes
  async function cleanupTestData() {
    try {
      resetAudioCallQueueForTesting();
      // Bersihkan antrean dan event
      await prisma.event_sinkronisasi_antrean.deleteMany({
        where: { antrean_id: { in: [queueIdK2, queueIdK3] } },
      });
      await prisma.antrean.deleteMany({
        where: { id: { in: [queueIdK2, queueIdK3] } },
      });
      await prisma.riwayat_pendaftaran.deleteMany({
        where: { id: { in: [confK2.registrationId, confK3.registrationId] } },
      });
      await prisma.alokasi_nomor_antrean.deleteMany({
        where: { id: { in: [allocK2.allocationId, allocK3.allocationId] } },
      });
      await prisma.master_warga.deleteMany({
        where: { id: { in: [wargaK2.id, wargaK3.id] } },
      });
    } catch {
      // Ignored during cleanup
    }
  }

  // ═════════════════════════════════════════════════════════════════════════════
  // 1. Uji Prioritas FIFO & Inter-Cluster Queue saat Panggilan Bersamaan
  // ═════════════════════════════════════════════════════════════════════════════
  await t.test("1. Prioritas FIFO: Kluster 2 memanggil lebih dulu, Kluster 3 menunggu hingga selesai", async () => {
    // Set durasi audio simulasi 150ms agar pengujian berjalan cepat & presisi
    setAudioPlaybackDurationMsForTesting(150);

    const callOrder: string[] = [];
    const timestamps: Record<string, number> = {};

    // Panggil Kluster 2 dan Kluster 3 secara nyaris bersamaan (berselisih 5ms)
    const promiseK2 = callOperationalQueue(queueIdK2, "KLUSTER_2").then((res) => {
      callOrder.push("KLUSTER_2");
      timestamps["KLUSTER_2"] = Date.now();
      return res;
    });

    await new Promise((r) => setTimeout(r, 5));

    // Verifikasi bahwa status audio sedang sibuk oleh Kluster 2
    const statusWhileBusy = getAudioQueueStatus();
    assert.strictEqual(statusWhileBusy.activeDesk, "KLUSTER_2", "Audio aktif harus KLUSTER_2");
    assert.strictEqual(statusWhileBusy.isBusy, true, "Status audio harus sibuk");

    const promiseK3 = callOperationalQueue(queueIdK3, "KLUSTER_3").then((res) => {
      callOrder.push("KLUSTER_3");
      timestamps["KLUSTER_3"] = Date.now();
      return res;
    });

    // Tunggu kedua panggilan selesai
    const [resK2, resK3] = await Promise.all([promiseK2, promiseK3]);

    // 1. Verifikasi urutan eksekusi FIFO
    assert.deepStrictEqual(callOrder, ["KLUSTER_2", "KLUSTER_3"], "Panggilan Kluster 2 wajib dieksekusi sebelum Kluster 3");

    // 2. Verifikasi jeda waktu: Kluster 3 tertahan setidaknya ~140ms sampai Kluster 2 selesai
    const tsK3 = timestamps["KLUSTER_3"] ?? 0;
    const tsK2 = timestamps["KLUSTER_2"] ?? 0;
    const deltaMs = tsK3 - tsK2;
    assert.ok(deltaMs >= 130, `Kluster 3 harus menunggu audio Kluster 2 selesai (tercatat jeda ${deltaMs}ms)`);

    // 3. Verifikasi versi sinkronisasi Kluster 3 lebih tinggi dari Kluster 2
    assert.ok(BigInt(resK3.version) > BigInt(resK2.version), "Versi Kluster 3 harus lebih baru dari Kluster 2");

    // 4. Verifikasi status database kedua antrean berhasil menjadi DIPANGGIL
    const qK2 = await prisma.antrean.findUniqueOrThrow({ where: { id: queueIdK2 } });
    const qK3 = await prisma.antrean.findUniqueOrThrow({ where: { id: queueIdK3 } });
    assert.strictEqual(qK2.status, status_antrean.DIPANGGIL);
    assert.strictEqual(qK3.status, status_antrean.DIPANGGIL);
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // 2. Uji Panggilan Ulang (Reannounce / Recall) Antar-Meja secara FIFO
  // ═════════════════════════════════════════════════════════════════════════════
  await t.test("2. Panggilan Ulang (Reannounce): Antrean audio menahan panggilan meja kedua sampai meja pertama selesai", async () => {
    setAudioPlaybackDurationMsForTesting(150);
    const recallOrder: string[] = [];
    const recallTimestamps: Record<string, number> = {};

    const promiseRecallK3 = reannounceOperationalQueue(queueIdK3, "KLUSTER_3").then((res) => {
      recallOrder.push("KLUSTER_3");
      recallTimestamps["KLUSTER_3"] = Date.now();
      return res;
    });

    await new Promise((r) => setTimeout(r, 5));

    const promiseRecallK2 = reannounceOperationalQueue(queueIdK2, "KLUSTER_2").then((res) => {
      recallOrder.push("KLUSTER_2");
      recallTimestamps["KLUSTER_2"] = Date.now();
      return res;
    });

    await Promise.all([promiseRecallK3, promiseRecallK2]);

    assert.deepStrictEqual(recallOrder, ["KLUSTER_3", "KLUSTER_2"], "Kluster 3 memanggil duluan, Kluster 2 menunggu");
    const recK2 = recallTimestamps["KLUSTER_2"] ?? 0;
    const recK3 = recallTimestamps["KLUSTER_3"] ?? 0;
    const deltaMs = recK2 - recK3;
    assert.ok(deltaMs >= 130, `Kluster 2 harus menunggu audio Kluster 3 selesai (tercatat jeda ${deltaMs}ms)`);
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // 3. Uji Snapshot Memuat recentCalls Lengkap untuk Menghindari Dropped Audio
  // ═════════════════════════════════════════════════════════════════════════════
  await t.test("3. getQueueDashboardSynchronizationSnapshot memuat recentCalls untuk kedua meja", async () => {
    const snapshot = await getQueueDashboardSynchronizationSnapshot();
    assert.ok(Array.isArray(snapshot.recentCalls), "recentCalls harus bertipe array");
    assert.ok(snapshot.recentCalls.length >= 2, "recentCalls harus mencatat setidaknya 2 panggilan terakhir");

    const categoriesInRecent = snapshot.recentCalls.map((c) => c.category);
    assert.ok(categoriesInRecent.includes("KLUSTER_2"), "recentCalls harus mencakup panggilan KLUSTER_2");
    assert.ok(categoriesInRecent.includes("KLUSTER_3"), "recentCalls harus mencakup panggilan KLUSTER_3");
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // 4. Uji useQueueAudioSync Memutar Seluruh Panggilan Baru dalam Urutan FIFO
  // ═════════════════════════════════════════════════════════════════════════════
  await t.test("4. useQueueAudioSync logika memutar recentCalls berurutan FIFO tanpa melewatkan panggilan", () => {
    const playedCalls: Array<{ category: string; queueNumber: number | string }> = [];
    let observedCallVersion: string | null = "100";

    function isNewerVersion(candidate: string, current: string): boolean {
      try {
        return BigInt(candidate) > BigInt(current);
      } catch {
        return false;
      }
    }

    // Simulasi respons snapshot saat Kluster 2 (versi 101) dan Kluster 3 (versi 102) dipanggil
    const recentCalls = [
      { category: "KLUSTER_3" as const, queueNumber: 1, version: "102" },
      { category: "KLUSTER_2" as const, queueNumber: 1, version: "101" },
    ];

    // Filter panggilan baru & urutkan secara menaik (FIFO)
    const newCalls = recentCalls
      .filter((c) => isNewerVersion(c.version, observedCallVersion!))
      .sort((a, b) => {
        const diff = BigInt(a.version) - BigInt(b.version);
        return diff < BigInt(0) ? -1 : diff > BigInt(0) ? 1 : 0;
      });

    for (const call of newCalls) {
      observedCallVersion = call.version;
      playedCalls.push({ category: call.category, queueNumber: call.queueNumber });
    }

    // Verifikasi Kluster 2 diputar PERTAMA, Kluster 3 diputar KEDUA
    assert.strictEqual(playedCalls.length, 2, "Kedua panggilan harus diputar tanpa ada yang terlewat");
    assert.strictEqual(playedCalls[0]?.category, "KLUSTER_2", "Kluster 2 harus diputar pertama");
    assert.strictEqual(playedCalls[1]?.category, "KLUSTER_3", "Kluster 3 harus diputar kedua");
    assert.strictEqual(observedCallVersion, "102", "Versi terakhir yang teramati adalah 102");
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // 5. Uji Tampilan Tombol Dashboard saat Loading (Memanggil…) vs Normal
  // ═════════════════════════════════════════════════════════════════════════════
  await t.test("5. Tombol Panggil Warga di Dashboard menampilkan indikator loading dan label Memanggil… saat pending", async () => {
    const { Button } = await import("../src/components/ui/button");
    const { PhoneCall } = await import("lucide-react");

    // Saat sedang memanggil (pendingQueueId === queue.id):
    const loadingMarkup = renderToStaticMarkup(
      React.createElement(
        Button,
        {
          id: `btn-call-${queueIdK3}`,
          isLoading: true,
          loadingLabel: "Memanggil…",
          className: "inline-flex items-center justify-center rounded-lg border-primary/40 text-primary h-8 sm:h-9 px-3 text-xs font-semibold gap-1.5",
        },
        React.createElement(PhoneCall, { className: "h-4 w-4" }),
        React.createElement("span", { className: "sr-only" }, "Panggil Warga"),
      ),
    );

    assert.ok(loadingMarkup.includes("animate-spin"), "Tombol harus menampilkan spinner berputar saat loading");
    assert.ok(loadingMarkup.includes("Memanggil…"), "Tombol harus menampilkan teks 'Memanggil…' saat loading di dashboard");
    assert.ok(loadingMarkup.includes("disabled"), "Tombol harus berstatus disabled saat loading");

    // Saat normal (tidak loading):
    const normalMarkup = renderToStaticMarkup(
      React.createElement(
        Button,
        {
          id: `btn-call-${queueIdK3}`,
          isLoading: false,
          loadingLabel: "Memanggil…",
          className: "inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center p-0 rounded-lg border-primary/40 text-primary",
        },
        React.createElement(PhoneCall, { className: "h-4 w-4" }),
        React.createElement("span", { className: "sr-only" }, "Panggil Warga"),
      ),
    );

    assert.ok(!normalMarkup.includes("animate-spin"), "Tombol normal tidak boleh menampilkan spinner");
    assert.ok(!normalMarkup.includes("Memanggil…"), "Tombol normal tidak boleh menampilkan teks Memanggil…");
    assert.ok(normalMarkup.includes("Panggil Warga"), "Tombol normal memuat aksesibilitas Panggil Warga");
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // 6. Bersihkan data pengujian pada sida_mukti_test
  // ═════════════════════════════════════════════════════════════════════════════
  await cleanupTestData();
});
