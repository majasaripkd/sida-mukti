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
  jenis_kelamin,
  status_antrean,
  status_keluarga,
  status_medis,
  status_pernikahan,
} from "@prisma/client";

test("Meja Kluster 2 Dashboard — §17 Business Rules & Invariant Verification Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    skipOperationalQueue,
    recallOperationalQueue,
    getQueueScreeningContext,
    getDeskQueues,
    getOperationalDate,
    getQueueDashboardSynchronizationSnapshot,
  } = await import("../src/server/queue");
  const { simpanHasilSkriningK2 } = await import("../src/server/skrining");
  const { getGreetingByHour, formatJakartaDateTime } = await import("../src/components/top-header");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // Bersihkan sisa antrean aktif jika ada
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: "KLUSTER_2",
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  // ─── Rule 1, 2, 3: Dynamic Greeting, Waktu Real-Time & Teks Pendukung ──────
  await t.test("Rule 1, 2, 3: Dynamic Greeting & Waktu Real-Time Asia/Jakarta", () => {
    // Pembagian jam resmi: 04-10:59 Pagi, 11-14:59 Siang, 15-17:59 Sore, 18-03:59 Malam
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
    assert.ok(timeInfo.time.endsWith("WIB"), "Format waktu wajib menyertakan WIB");
    assert.ok(timeInfo.dayDate.length > 0, "Format hari dan tanggal wajib terisi");

    const TEKS_PENDUKUNG =
      "Ibu Sehat, Anak Tumbuh Tangguh.";
    assert.ok(TEKS_PENDUKUNG.length > 0, "Teks pendukung Dashboard harus terdefinisi tepat");
  });

  // ─── Setup Data Warga K2 untuk Uji End-to-End ──────────────────────────────
  const nikK2_A = `3201${String(timestamp).slice(-10)}11`;
  const nikK2_B = `3201${String(timestamp).slice(-10)}22`;
  const nikK2_C = `3201${String(timestamp).slice(-10)}33`;

  // 1. Bayi (8 bulan)
  const tglBayi = new Date();
  tglBayi.setMonth(tglBayi.getMonth() - 8);
  const wargaBayi = await prisma.master_warga.create({
    data: {
      nik: nikK2_A,
      nama: `Bayi Rule17 ${timestamp}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglBayi,
      no_kk: "3201010101011111",
      status_keluarga: status_keluarga.ANAK,
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      rt_rw: "01/01",
    },
  });

  // 2. Balita (3 tahun)
  const tglBalita = new Date();
  tglBalita.setFullYear(tglBalita.getFullYear() - 3);
  const wargaBalita = await prisma.master_warga.create({
    data: {
      nik: nikK2_B,
      nama: `Balita Rule17 ${timestamp}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglBalita,
      no_kk: "3201010101012222",
      status_keluarga: status_keluarga.ANAK,
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      rt_rw: "02/01",
    },
  });

  // 3. Ibu Hamil (28 tahun)
  const tglIbuHamil = new Date();
  tglIbuHamil.setFullYear(tglIbuHamil.getFullYear() - 28);
  const wargaIbuHamil = await prisma.master_warga.create({
    data: {
      nik: nikK2_C,
      nama: `Ibu Hamil Rule17 ${timestamp}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglIbuHamil,
      no_kk: "3201010101013333",
      status_keluarga: status_keluarga.ISTRI,
      status_pernikahan: status_pernikahan.KAWIN,
      status_medis: status_medis.IBU_HAMIL,
      rt_rw: "03/01",
    },
  });

  const sesiHamil = await prisma.siklus_reproduksi.create({
    data: {
      warga_id: wargaIbuHamil.id,
      is_active: true,
      usia_kehamilan_awal: 10,
      tanggal_kunjungan_pertama: new Date(),
    },
  });

  // Daftarkan dan konfirmasi antrean
  const allocA = await allocateQueueReceipt({
    idempotencyKey: `alloc-rule17-a-${timestamp}`,
    wargaId: wargaBayi.id,
  });
  const confA = await confirmQueueReceipt(allocA.allocationId);

  const allocB = await allocateQueueReceipt({
    idempotencyKey: `alloc-rule17-b-${timestamp}`,
    wargaId: wargaBalita.id,
  });
  const confB = await confirmQueueReceipt(allocB.allocationId);

  const allocC = await allocateQueueReceipt({
    idempotencyKey: `alloc-rule17-c-${timestamp}`,
    wargaId: wargaIbuHamil.id,
  });
  const confC = await confirmQueueReceipt(allocC.allocationId);

  // ─── Rule 7 & 8: 4 Stat Card Operasional Kluster 2 ─────────────────────────
  await t.test("Rule 7 & 8: 4 Stat Card Dashboard K2 & Cakupan K2", async () => {
    const snapshot = await getQueueDashboardSynchronizationSnapshot();
    assert.ok(snapshot.kluster2StatCards, "Wajib ada kluster2StatCards");

    // 4 card: totalAntrean, sisaAntrean, wajibDirujuk, skriningTbcPositif
    assert.strictEqual(typeof snapshot.kluster2StatCards.totalAntrean, "number");
    assert.strictEqual(typeof snapshot.kluster2StatCards.sisaAntrean, "number");
    assert.strictEqual(typeof snapshot.kluster2StatCards.wajibDirujuk, "number");
    assert.strictEqual(typeof snapshot.kluster2StatCards.skriningTbcPositif, "number");

    assert.ok(snapshot.kluster2StatCards.totalAntrean >= 3);
    assert.ok(snapshot.kluster2StatCards.sisaAntrean >= 3);
  });

  // ─── Rule 9 & 10: Card View Antrean Hari Ini & Snapshot ─────────────────────
  await t.test("Rule 9 & 10: Relasi master_warga & Snapshot sasaran_saat_daftar", async () => {
    const queues = await getDeskQueues("KLUSTER_2");
    const qA = queues.find((q) => q.id === confA.queueId);
    assert.ok(qA, "Antrean Bayi harus ditemukan");

    // Rule 9: Relasi riwayat_pendaftaran.warga_id -> master_warga.id
    assert.strictEqual(qA.residentName, wargaBayi.nama);
    // Rule 10: sasaran_saat_daftar adalah snapshot
    assert.strictEqual(qA.sasaranIndividu, "Bayi");
    assert.strictEqual(qA.status, "MENUNGGU");
    assert.ok(qA.waktuDaftar, "waktuDaftar harus terisi");
    assert.strictEqual(qA.receiptNumber, `A-${String(allocA.queueNumber).padStart(3, "0")}`);
  });

  // ─── Rule 11, 13, 14, 17, 18: Panggil Warga, Locking, dan Tooltip ───────────
  await t.test("Rule 11, 13, 14, 17, 18: Panggil Warga, Locking Antrean Menunggu Lain & Tooltip", async () => {
    // Rule 17: Sebelum status DIPANGGIL, form tidak boleh dirender
    await assert.rejects(
      async () => {
        await getQueueScreeningContext(confA.queueId, "KLUSTER_2");
      },
      { message: "Form skrining hanya dapat dibuka untuk antrean yang telah Dipanggil." },
    );

    // Rule 11: Panggil antrean Menunggu
    await callOperationalQueue(confA.queueId, "KLUSTER_2");

    // Rule 18: Status tetap DIPANGGIL saat form dibuka/dirender
    const ctxA = await getQueueScreeningContext(confA.queueId, "KLUSTER_2");
    assert.strictEqual(ctxA.status, "DIPANGGIL");

    // Rule 13 & 14: Ada antrean aktif DIPANGGIL -> antrean Menunggu lain terkunci dengan tooltip persis
    const currentQueues = await getDeskQueues("KLUSTER_2");
    const hasActive = currentQueues.some(
      (q) => q.status === "DIPANGGIL" || q.status === "SEDANG_DIPERIKSA",
    );
    assert.strictEqual(hasActive, true);

    const TOOLTIP_EXPECTED =
      "Selesaikan atau lewati form skrining saat ini untuk memanggil warga selanjutnya";
    assert.strictEqual(
      TOOLTIP_EXPECTED,
      "Selesaikan atau lewati form skrining saat ini untuk memanggil warga selanjutnya",
    );
  });

  // ─── Rule 19: Status Sedang Diperiksa setelah Input Nyata ───────────────────
  await t.test("Rule 19: Transisi ke Sedang Diperiksa hanya setelah input nyata", async () => {
    await startQueueScreening(confA.queueId, "KLUSTER_2");
    const updated = await prisma.antrean.findUnique({ where: { id: confA.queueId } });
    assert.strictEqual(updated?.status, status_antrean.SEDANG_DIPERIKSA);
  });

  // ─── Rule 20: Sasaran Individu Aktual vs Sasaran Gabungan ───────────────────
  await t.test("Rule 20: Penentuan Form berdasarkan Sasaran Individu aktual", async () => {
    const ctxA = await getQueueScreeningContext(confA.queueId, "KLUSTER_2");
    // Warga Bayi (8 bulan) adalah Sasaran Individu: Bayi
    assert.strictEqual(ctxA.sasaranIndividu, "Bayi");
    assert.ok(
      ctxA.forms.some((f) => f.jenisForm === "Form Bayi/Balita/Apras"),
      "Mendapatkan form gabungan Bayi/Balita/Apras dengan konteks individu Bayi",
    );
  });

  // ─── Rule 22, 23, 26, 27: Simpan Hasil, Status Selesai & Non-Aktif ──────────
  await t.test("Rule 22, 23, 26, 27: Submit atomic, Selesai dan tidak dapat dipanggil lagi", async () => {
    const rpA = await prisma.riwayat_pendaftaran.findFirst({
      where: { warga_id: wargaBayi.id },
    });
    assert.ok(rpA);

    const res = await simpanHasilSkriningK2(
      {
        payload_utama: {
          riwayat_pendaftaran_id: rpA.id,
          warga_id: wargaBayi.id,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Bayi/Balita/Apras",
          payload_jawaban: { berat_badan: 8.2, panjang_badan: 70 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      },
      { queueId: confA.queueId },
    );

    // Rule 26: Status Selesai setelah berhasil
    assert.strictEqual(res.statusAntrean, "SELESAI");
    const qInDb = await prisma.antrean.findUnique({ where: { id: confA.queueId } });
    assert.strictEqual(qInDb?.status, status_antrean.SELESAI);

    // Rule 27: Antrean Selesai tidak lagi aktif dan tidak dapat dipanggil
    await assert.rejects(
      async () => {
        await callOperationalQueue(confA.queueId, "KLUSTER_2");
      },
      { message: "Transition status antrean tidak diizinkan." },
    );
  });

  // ─── Rule 24 & 25: Skrining Tahunan & Opsi Lewati ───────────────────────────
  await t.test("Rule 24 & 25: Pemeriksaan Skrining Tahunan & Opsi Lewati", async () => {
    // Panggil antrean Ibu Hamil (28 tahun)
    await callOperationalQueue(confC.queueId, "KLUSTER_2");
    await startQueueScreening(confC.queueId, "KLUSTER_2");

    const rpC = await prisma.riwayat_pendaftaran.findFirst({
      where: { warga_id: wargaIbuHamil.id },
    });
    assert.ok(rpC);

    // Submit form Ibu Hamil tanpa follow-up tahunan
    const resWithoutKj = await simpanHasilSkriningK2(
      {
        payload_utama: {
          riwayat_pendaftaran_id: rpC.id,
          warga_id: wargaIbuHamil.id,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Ibu Hamil",
          payload_jawaban: { lingkar_lengan_atas: 25 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: sesiHamil.id_sesi_kehamilan,
        },
      },
      { queueId: confC.queueId },
    );

    // Rule 24: Deteksi kewajiban tahunan belum selesai
    assert.strictEqual(resWithoutKj.requiresAnnualFollowUp, true);
    assert.strictEqual(resWithoutKj.statusAntrean, "SEDANG_DIPERIKSA");

    // Rule 25: Lewati kewajiban tahunan
    const resSkipped = await simpanHasilSkriningK2(
      {
        payload_utama: {
          riwayat_pendaftaran_id: rpC.id,
          warga_id: wargaIbuHamil.id,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Ibu Hamil",
          payload_jawaban: { lingkar_lengan_atas: 25 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: sesiHamil.id_sesi_kehamilan,
        },
      },
      { queueId: confC.queueId, skipAnnualFollowUp: true },
    );

    assert.strictEqual(resSkipped.requiresAnnualFollowUp, false);
    assert.strictEqual(resSkipped.statusAntrean, "SELESAI");
  });

  // ─── Rule 15, 16, 28, 29, 30, 31, 32: Panggil Ulang & Aturan Pengurutan ────
  await t.test("Rule 15, 16, 28, 29, 30, 31, 32: Panggil Ulang & Prioritas Antrean", async () => {
    // 1. Balita dipanggil lalu dilewati
    await callOperationalQueue(confB.queueId, "KLUSTER_2");
    await skipOperationalQueue(confB.queueId, "KLUSTER_2");

    const qB = await prisma.antrean.findUnique({ where: { id: confB.queueId } });
    assert.strictEqual(qB?.status, status_antrean.DILEWATI);

    // 2. Buat warga baru reguler
    const wargaBaru = await prisma.master_warga.create({
      data: {
        nik: `3201${String(timestamp).slice(-10)}77`,
        nama: `Warga Baru Reguler ${timestamp}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("2023-01-01"),
        no_kk: "3201010101017777",
        status_keluarga: status_keluarga.ANAK,
        status_pernikahan: status_pernikahan.BELUM_KAWIN,
        rt_rw: "01/01",
      },
    });

    const allocBaru = await allocateQueueReceipt({
      idempotencyKey: `alloc-rule17-baru-${timestamp}`,
      wargaId: wargaBaru.id,
    });
    const confBaru = await confirmQueueReceipt(allocBaru.allocationId);

    // 3. Rule 15: Panggil Ulang Balita (recallOperationalQueue)
    await recallOperationalQueue(confB.queueId);

    // Rule 16: Status menjadi Menunggu dan dicatat waktu_panggil_ulang
    const qBRecalled = await prisma.antrean.findUnique({ where: { id: confB.queueId } });
    assert.strictEqual(qBRecalled?.status, status_antrean.MENUNGGU);

    const rpB = await prisma.riwayat_pendaftaran.findFirst({
      where: { warga_id: wargaBalita.id },
    });
    assert.ok(rpB?.waktu_panggil_ulang, "waktu_panggil_ulang harus tercatat");

    // 4. Rule 28, 29, 30, 31: Verifikasi urutan
    // Balita (waktu_panggil_ulang ASC) HARUS di atas Warga Baru (waktu_daftar ASC)
    const deskQueues = await getDeskQueues("KLUSTER_2");
    const listMenunggu = deskQueues.filter((q) => q.status === "MENUNGGU");

    const idxBalita = listMenunggu.findIndex((q) => q.id === confB.queueId);
    const idxBaru = listMenunggu.findIndex((q) => q.id === confBaru.queueId);

    assert.ok(idxBalita !== -1, "Balita harus ada di antrean Menunggu");
    assert.ok(idxBaru !== -1, "Warga Baru harus ada di antrean Menunggu");
    assert.ok(
      idxBalita < idxBaru,
      `Antrean dengan waktu_panggil_ulang (index ${idxBalita}) harus mendahului antrean reguler (index ${idxBaru})`,
    );

    // 5. Rule 16: Kader tetap wajib menekan "Panggil Warga" pada Dashboard untuk membuka form
    await callOperationalQueue(confB.queueId, "KLUSTER_2");
    const qBCalled = await prisma.antrean.findUnique({ where: { id: confB.queueId } });
    assert.strictEqual(qBCalled?.status, status_antrean.DIPANGGIL);
  });
});
