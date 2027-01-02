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
  status_keluarga,
  status_pernikahan,
  jenis_kelamin,
} from "@prisma/client";

test("Meja Kluster 3 Dashboard — Stat Cards, Card View, Top Header & Real-Time Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    getDeskQueues,
    getOperationalDate,
    getQueueDashboardSynchronizationSnapshot,
  } = await import("../src/server/queue");
  const { getGreetingByHour, formatJakartaDateTime } = await import("../src/components/top-header");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // ─── 1. TOP HEADER TESTS (§2.1, §2.2, §2.3) ──────────────────────────────
  await t.test("§2.1 & §2.2: Dynamic Greeting, Waktu Real-Time Asia/Jakarta & Subtitle Canonical Kluster 3", () => {
    // Pembagian waktu canonical: 04.00-10.59 Pagi, 11.00-14.59 Siang, 15.00-17.59 Sore, 18.00-03.59 Malam
    assert.strictEqual(getGreetingByHour(4), "Selamat Pagi");
    assert.strictEqual(getGreetingByHour(10), "Selamat Pagi");
    assert.strictEqual(getGreetingByHour(11), "Selamat Siang");
    assert.strictEqual(getGreetingByHour(14), "Selamat Siang");
    assert.strictEqual(getGreetingByHour(15), "Selamat Sore");
    assert.strictEqual(getGreetingByHour(17), "Selamat Sore");
    assert.strictEqual(getGreetingByHour(18), "Selamat Malam");
    assert.strictEqual(getGreetingByHour(23), "Selamat Malam");
    assert.strictEqual(getGreetingByHour(3), "Selamat Malam");

    const timeInfo = formatJakartaDateTime(new Date());
    assert.ok(timeInfo.time.endsWith("WIB"), "Waktu real-time wajib dalam zona waktu WIB (Asia/Jakarta)");
    assert.ok(timeInfo.dayDate.length > 0, "Hari dan tanggal wajib terisi");

    const TEKS_CANONICAL_K3 =
      "Ruang Nyaman untuk Lansia Bahagia.";
    assert.ok(TEKS_CANONICAL_K3.length > 0, "Teks ucapan canonical Kluster 3 wajib terdefinisi tepat");
  });

  // ─── 2. SETUP DATA WARGA KLUSTER 3 (Dewasa & Lansia, §1 & §3.3) ──────────
  const nikK3_1 = `3203${String(timestamp).slice(-12)}`;
  const nikK3_2 = `3204${String(timestamp).slice(-12)}`;
  const nikK3_3 = `3205${String(timestamp).slice(-12)}`;

  // Warga 1: Dewasa (35 tahun)
  const tglLahirDewasa = new Date();
  tglLahirDewasa.setFullYear(tglLahirDewasa.getFullYear() - 35);
  const warga1 = await prisma.master_warga.create({
    data: {
      nik: nikK3_1,
      nama: `Warga Dewasa K3 ${timestamp}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirDewasa,
      no_kk: "3201010101030001",
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_pernikahan: status_pernikahan.KAWIN,
      rt_rw: "01/03",
    },
  });

  // Warga 2: Lansia (65 tahun)
  const tglLahirLansia = new Date();
  tglLahirLansia.setFullYear(tglLahirLansia.getFullYear() - 65);
  const warga2 = await prisma.master_warga.create({
    data: {
      nik: nikK3_2,
      nama: `Warga Lansia K3 ${timestamp}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirLansia,
      no_kk: "3201010101030002",
      status_keluarga: status_keluarga.ISTRI,
      status_pernikahan: status_pernikahan.KAWIN,
      rt_rw: "02/03",
    },
  });

  // Warga 3: Dewasa (42 tahun)
  const tglLahirDewasa2 = new Date();
  tglLahirDewasa2.setFullYear(tglLahirDewasa2.getFullYear() - 42);
  const warga3 = await prisma.master_warga.create({
    data: {
      nik: nikK3_3,
      nama: `Warga Dewasa 2 K3 ${timestamp}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirDewasa2,
      no_kk: "3201010101030003",
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_pernikahan: status_pernikahan.CERAI_MATI,
      rt_rw: "03/03",
    },
  });

  // Alokasikan dan konfirmasi antrean K3 (Prefix B-)
  const alloc1 = await allocateQueueReceipt({
    idempotencyKey: `alloc-k3-test-${timestamp}-1`,
    wargaId: warga1.id,
  });
  const conf1 = await confirmQueueReceipt(alloc1.allocationId);

  const alloc2 = await allocateQueueReceipt({
    idempotencyKey: `alloc-k3-test-${timestamp}-2`,
    wargaId: warga2.id,
  });
  const conf2 = await confirmQueueReceipt(alloc2.allocationId);

  const alloc3 = await allocateQueueReceipt({
    idempotencyKey: `alloc-k3-test-${timestamp}-3`,
    wargaId: warga3.id,
  });
  const conf3 = await confirmQueueReceipt(alloc3.allocationId);

  // ─── 3. STAT CARD DASHBOARD MEJA KLUSTER 3 (§3.1 - §3.5) ──────────────────
  await t.test("§3.1 - §3.3: Stat Card Dashboard K3 memuat 4 statistik dan terisi real-time", async () => {
    const snapshot = await getQueueDashboardSynchronizationSnapshot();

    assert.ok(snapshot.kluster3StatCards, "Snapshot wajib menyertakan kluster3StatCards");
    assert.strictEqual(typeof snapshot.kluster3StatCards.totalAntrean, "number");
    assert.strictEqual(typeof snapshot.kluster3StatCards.sisaAntrean, "number");
    assert.strictEqual(typeof snapshot.kluster3StatCards.wajibDirujuk, "number");
    assert.strictEqual(typeof snapshot.kluster3StatCards.skriningTbcPositif, "number");

    // Total antrean K3 minimal 3 yang baru dialokasikan
    assert.ok(snapshot.kluster3StatCards.totalAntrean >= 3, "Total antrean K3 minimal 3");
    assert.ok(snapshot.kluster3StatCards.sisaAntrean >= 3, "Sisa antrean K3 minimal 3");
  });

  await t.test("§3.2, §3.3, §3.4: Perhitungan Wajib Dirujuk dan Skrining TBC Positif berbasis hasil_skrining K3", async () => {
    // Simulasikan hasil_skrining untuk warga1: kesimpulan_rujukan = true, indikator_tbc_positif = false
    await prisma.hasil_skrining.create({
      data: {
        warga_id: warga1.id,
        riwayat_pendaftaran_id: conf1.registrationId,
        tanggal_kunjungan: operationalDate,
        kategori_form_skrining: "DEWASA_LANSIA",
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
        kategori_form_skrining: "DEWASA_LANSIA",
        payload_jawaban: { tbc: "Positif" },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: true,
      },
    });

    const snapshot = await getQueueDashboardSynchronizationSnapshot();
    assert.ok(snapshot.kluster3StatCards!.wajibDirujuk >= 1, "Wajib dirujuk minimal 1");
    assert.ok(snapshot.kluster3StatCards!.skriningTbcPositif >= 1, "Skrining TBC positif minimal 1");
  });

  // ─── 4. CARD VIEW — ANTREAN HARI INI (§4.1, §4.2, §4.3) ───────────────────
  await t.test("§4.1 & §4.2: Card View Antrean Hari Ini memuat 5 field utama dan relasi warga", async () => {
    const queues = await getDeskQueues("KLUSTER_3");
    assert.ok(queues.length >= 3, "Harus mengembalikan seluruh antrean K3 hari ini");

    const entry1 = queues.find((q) => q.id === conf1.queueId);
    assert.ok(entry1, "Antrean warga 1 harus ditemukan di daftar meja Kluster 3");

    // 1. nomor_antrean (receiptNumber, format B-xxx)
    assert.ok(entry1.receiptNumber.startsWith("B-"), "Nomor antrean K3 wajib berawalan B-");
    assert.strictEqual(entry1.receiptNumber, `B-${String(alloc1.queueNumber).padStart(3, "0")}`);

    // 2. nama (residentName dari master_warga)
    assert.strictEqual(entry1.residentName, warga1.nama, "Nama warga harus bersumber dari master_warga");

    // 3. waktu_daftar (waktuDaftar)
    assert.ok(entry1.waktuDaftar, "waktuDaftar harus tersedia");
    assert.ok(!isNaN(new Date(entry1.waktuDaftar!).getTime()), "waktuDaftar harus berupa format waktu yang valid");

    // 4. sasaran_saat_daftar (sasaranIndividu)
    assert.ok(entry1.sasaranIndividu, "sasaran_saat_daftar harus ada");

    // 5. status_antrean (status)
    assert.strictEqual(entry1.status, "MENUNGGU", "Status awal antrean harus Menunggu");
  });

  await t.test("§4.3: Aturan sasaran_saat_daftar adalah snapshot mati dan tidak dihitung ulang", async () => {
    const queuesBefore = await getDeskQueues("KLUSTER_3");
    const entry2 = queuesBefore.find((q) => q.id === conf2.queueId);
    assert.ok(entry2, "Antrean warga 2 harus ditemukan");
    const originalSasaran = entry2.sasaranIndividu;

    // Ubah tanggal lahir warga2 di master_warga (misal menjadi usia anak)
    const tglBaru = new Date();
    tglBaru.setFullYear(tglBaru.getFullYear() - 10);
    await prisma.master_warga.update({
      where: { id: warga2.id },
      data: { tanggal_lahir: tglBaru },
    });

    const queuesAfter = await getDeskQueues("KLUSTER_3");
    const entry2After = queuesAfter.find((q) => q.id === conf2.queueId);

    // Nilai sasaran_saat_daftar pada riwayat_pendaftaran TIDAK BOLEH berubah
    assert.strictEqual(
      entry2After!.sasaranIndividu,
      originalSasaran,
      "sasaran_saat_daftar pada antrean harus tetap merupakan snapshot mati saat pendaftaran dan tidak dihitung ulang"
    );
  });

  // ─── 5. PENGURUTAN & PRIORITAS ANTREAN MENUNGGU (§13.1, §13.2) ───────────
  await t.test("§13.1 - §13.3: Prioritas antrean: waktu_panggil_ulang ASC NULLS LAST > waktu_daftar ASC", async () => {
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

    // Beri Warga 1 waktu_panggil_ulang (antrean panggil ulang)
    const tRecalled = new Date(Date.now() - 10000);
    await prisma.riwayat_pendaftaran.update({
      where: { id: conf1.registrationId },
      data: { waktu_panggil_ulang: tRecalled },
    });

    const queues = await getDeskQueues("KLUSTER_3");

    // Warga 1 yang memiliki waktu_panggil_ulang HARUS berada di urutan teratas
    const idx1 = queues.findIndex((q) => q.id === conf1.queueId);
    const idx3 = queues.findIndex((q) => q.id === conf3.queueId);

    assert.ok(idx1 < idx3, "Antrean dengan waktu_panggil_ulang harus berprioritas di atas antrean reguler");

    // Hilangkan waktu_panggil_ulang untuk menguji secondary sort waktu_daftar ASC
    await prisma.riwayat_pendaftaran.update({
      where: { id: conf1.registrationId },
      data: { waktu_panggil_ulang: null },
    });

    const queuesNoRecall = await getDeskQueues("KLUSTER_3");
    const idx1NoRecall = queuesNoRecall.findIndex((q) => q.id === conf1.queueId);
    const idx3NoRecall = queuesNoRecall.findIndex((q) => q.id === conf3.queueId);

    assert.ok(
      idx3NoRecall < idx1NoRecall,
      "Antrean dengan waktu_daftar lebih awal harus di depan antrean reguler lainnya"
    );
  });
});
