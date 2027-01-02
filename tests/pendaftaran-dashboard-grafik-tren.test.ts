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
import { jenis_kelamin, status_keluarga, status_pernikahan, status_medis } from "@prisma/client";
import { ALL_SASARAN_K2, ALL_SASARAN_K3 } from "../src/lib/skrining";

test("Meja Pendaftaran Dashboard — 6. Grafik Tren Antrean Test Suite (§6.1, §6.2, §6.3, _Global/01.md §1.2, _Global/04.md §2.4, §8.1)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    getQueueDashboardSynchronizationSnapshot,
    getQueueTrendData,
  } = await import("../src/server/queue");

  const timestamp = Date.now();

  // Setup warga test K2 (Balita 2 tahun)
  const testNikBalita = `3201${String(timestamp).slice(-12)}`;
  const wargaBalita = await prisma.master_warga.create({
    data: {
      nik: testNikBalita,
      nama: `Warga Test Balita ${timestamp}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: new Date("2024-01-01"),
      no_kk: "3201010101010011",
      status_keluarga: status_keluarga.ANAK,
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      rt_rw: "01/01",
    },
  });

  // Setup warga test K2 (Ibu Hamil)
  const testNikBumil = `3202${String(timestamp).slice(-12)}`;
  const wargaBumil = await prisma.master_warga.create({
    data: {
      nik: testNikBumil,
      nama: `Warga Test Bumil ${timestamp}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date("1998-05-05"),
      no_kk: "3201010101010012",
      status_keluarga: status_keluarga.ISTRI,
      status_pernikahan: status_pernikahan.KAWIN,
      status_medis: status_medis.IBU_HAMIL,
      rt_rw: "01/02",
    },
  });

  // Setup warga test K3 (Lansia 65 tahun)
  const testNikLansia = `3203${String(timestamp).slice(-12)}`;
  const wargaLansia = await prisma.master_warga.create({
    data: {
      nik: testNikLansia,
      nama: `Warga Test Lansia ${timestamp}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date("1960-01-01"),
      no_kk: "3201010101010013",
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_pernikahan: status_pernikahan.KAWIN,
      rt_rw: "02/03",
    },
  });

  // Setup warga test K3 (Dewasa 35 tahun)
  const testNikDewasa = `3204${String(timestamp).slice(-12)}`;
  const wargaDewasa = await prisma.master_warga.create({
    data: {
      nik: testNikDewasa,
      nama: `Warga Test Dewasa ${timestamp}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: new Date("1991-03-10"),
      no_kk: "3201010101010014",
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_pernikahan: status_pernikahan.KAWIN,
      rt_rw: "02/04",
    },
  });

  const allWargaIds = [wargaBalita.id, wargaBumil.id, wargaLansia.id, wargaDewasa.id];

  t.after(async () => {
    // Cleanup
    await prisma.alokasi_nomor_antrean.deleteMany({
      where: { warga_id: { in: allWargaIds } },
    });
    const riwayatList = await prisma.riwayat_pendaftaran.findMany({
      where: { warga_id: { in: allWargaIds } },
      select: { id: true },
    });
    const rIds = riwayatList.map((r) => r.id);
    if (rIds.length > 0) {
      await prisma.antrean.deleteMany({
        where: { riwayat_pendaftaran_id: { in: rIds } },
      });
      await prisma.riwayat_pendaftaran.deleteMany({
        where: { id: { in: rIds } },
      });
    }
    await prisma.master_warga.deleteMany({
      where: { id: { in: allWargaIds } },
    });
  });

  await t.test("1. STRUKTUR DATA MULTI-LINE CHART DAN CAKUPAN KATEGORI (§6.1, §6.3)", async () => {
    const trendData = await getQueueTrendData();

    // Verifikasi 3 dimensi waktu
    assert.ok(Array.isArray(trendData.hourlyToday), "hourlyToday harus berupa array");
    assert.ok(Array.isArray(trendData.dailyLast7Days), "dailyLast7Days harus berupa array");
    assert.ok(Array.isArray(trendData.monthlyThisYear), "monthlyThisYear harus berupa array");

    // Verifikasi cakupan 12 bulan
    assert.equal(trendData.monthlyThisYear.length, 12, "monthlyThisYear harus memiliki 12 titik bulan");

    // Verifikasi cakupan 7 hari
    assert.equal(trendData.dailyLast7Days.length, 7, "dailyLast7Days harus memiliki 7 titik harian");

    // Verifikasi titik hourlyToday memiliki format jam kanonikal
    for (const point of trendData.hourlyToday) {
      assert.match(point.label, /^\d{2}:00$/, "Label jam harus berformat HH:00");
      assert.equal(typeof point.total, "number");
      assert.equal(typeof point.k2Total, "number");
      assert.equal(typeof point.k3Total, "number");

      // Verifikasi seluruh Sasaran K2 terdefinisi
      for (const s of ALL_SASARAN_K2) {
        assert.equal(typeof point.sasaranK2[s], "number", `sasaranK2.${s} harus berupa number`);
      }

      // Verifikasi seluruh Sasaran K3 terdefinisi
      for (const s of ALL_SASARAN_K3) {
        assert.equal(typeof point.sasaranK3[s], "number", `sasaranK3.${s} harus berupa number`);
      }
    }
  });

  await t.test("2. PENGELOMPOKAN DATA BERDASARKAN SASARAN INDIVIDU K2 & K3 (§6.2, §6.3, _Global/04.md §2.4)", async () => {
    // Catat data awal
    const initialTrend = await getQueueTrendData();
    const initialBalitaCount = initialTrend.hourlyToday.reduce((sum, p) => sum + (p.sasaranK2["Balita"] ?? 0), 0);
    const initialBumilCount = initialTrend.hourlyToday.reduce((sum, p) => sum + (p.sasaranK2["Ibu Hamil"] ?? 0), 0);
    const initialLansiaCount = initialTrend.hourlyToday.reduce((sum, p) => sum + (p.sasaranK3["Lansia"] ?? 0), 0);

    // 2.1 Alokasi dan konfirmasi Balita (K2)
    const allocBalita = await allocateQueueReceipt({
      idempotencyKey: `trend-balita-${Date.now()}`,
      wargaId: wargaBalita.id,
    });
    assert.ok(allocBalita.receiptNumber.startsWith("A-"), "Nomor antrean K2 wajib berawalan A-");
    await confirmQueueReceipt(allocBalita.allocationId);

    // 2.2 Alokasi dan konfirmasi Ibu Hamil (K2)
    const allocBumil = await allocateQueueReceipt({
      idempotencyKey: `trend-bumil-${Date.now()}`,
      wargaId: wargaBumil.id,
    });
    assert.ok(allocBumil.receiptNumber.startsWith("A-"), "Nomor antrean Bumil K2 wajib berawalan A-");
    await confirmQueueReceipt(allocBumil.allocationId);

    // 2.3 Alokasi dan konfirmasi Lansia (K3)
    const allocLansia = await allocateQueueReceipt({
      idempotencyKey: `trend-lansia-${Date.now()}`,
      wargaId: wargaLansia.id,
    });
    assert.ok(allocLansia.receiptNumber.startsWith("B-"), "Nomor antrean Lansia K3 wajib berawalan B-");
    await confirmQueueReceipt(allocLansia.allocationId);

    // 2.4 Ambil data tren terbaru
    const updatedTrend = await getQueueTrendData();
    const newBalitaCount = updatedTrend.hourlyToday.reduce((sum, p) => sum + (p.sasaranK2["Balita"] ?? 0), 0);
    const newBumilCount = updatedTrend.hourlyToday.reduce((sum, p) => sum + (p.sasaranK2["Ibu Hamil"] ?? 0), 0);
    const newLansiaCount = updatedTrend.hourlyToday.reduce((sum, p) => sum + (p.sasaranK3["Lansia"] ?? 0), 0);

    assert.equal(newBalitaCount, initialBalitaCount + 1, "Tren Sasaran Individu Balita (K2) harus bertambah 1");
    assert.equal(newBumilCount, initialBumilCount + 1, "Tren Sasaran Individu Ibu Hamil (K2) harus bertambah 1");
    assert.equal(newLansiaCount, initialLansiaCount + 1, "Tren Sasaran Individu Lansia (K3) harus bertambah 1");
  });

  await t.test("3. SINKRONISASI REAL-TIME MELALUI SNAPSHOT DASHBOARD (_Global/01.md §1.2)", async () => {
    // Ambil snapshot dashboard operasional
    const snapshot = await getQueueDashboardSynchronizationSnapshot();

    assert.ok(snapshot.trendAntrean, "Snapshot dashboard wajib menyertakan data trendAntrean");
    assert.ok(snapshot.trendAntrean.hourlyToday.length > 0, "Snapshot trendAntrean harus memuat hourlyToday");
    assert.ok(snapshot.trendAntrean.dailyLast7Days.length === 7, "Snapshot trendAntrean harus memuat 7 hari");
    assert.ok(snapshot.trendAntrean.monthlyThisYear.length === 12, "Snapshot trendAntrean harus memuat 12 bulan");

    // Alokasi Dewasa (K3)
    const allocDewasa = await allocateQueueReceipt({
      idempotencyKey: `trend-dewasa-${Date.now()}`,
      wargaId: wargaDewasa.id,
    });
    await confirmQueueReceipt(allocDewasa.allocationId);

    // Snapshot berikutnya harus langsung mencerminkan data Dewasa bertambah secara real-time
    const updatedSnapshot = await getQueueDashboardSynchronizationSnapshot();
    const prevDewasaCount = snapshot.trendAntrean.hourlyToday.reduce((s, p) => s + (p.sasaranK3["Dewasa"] ?? 0), 0);
    const currDewasaCount = updatedSnapshot.trendAntrean!.hourlyToday.reduce((s, p) => s + (p.sasaranK3["Dewasa"] ?? 0), 0);

    assert.equal(currDewasaCount, prevDewasaCount + 1, "Snapshot real-time wajib memperbarui tren Dewasa tanpa reload");
  });

  await t.test("4. INTEGRITAS INVARIANT SASARAN INDIVIDU DALAM RIWAYAT PENDAFTARAN (_Global/02.md §10.4)", async () => {
    const riwayatRecords = await prisma.riwayat_pendaftaran.findMany({
      where: { warga_id: { in: allWargaIds } },
      select: {
        nomor_antrean: true,
        sasaran_saat_daftar: true,
      },
    });

    for (const record of riwayatRecords) {
      if (record.nomor_antrean.startsWith("A-")) {
        assert.ok(
          (ALL_SASARAN_K2 as readonly string[]).includes(record.sasaran_saat_daftar),
          `Sasaran K2 ${record.sasaran_saat_daftar} harus termasuk dalam ALL_SASARAN_K2`
        );
      } else if (record.nomor_antrean.startsWith("B-")) {
        assert.ok(
          (ALL_SASARAN_K3 as readonly string[]).includes(record.sasaran_saat_daftar),
          `Sasaran K3 ${record.sasaran_saat_daftar} harus termasuk dalam ALL_SASARAN_K3`
        );
      }
    }
  });
});
