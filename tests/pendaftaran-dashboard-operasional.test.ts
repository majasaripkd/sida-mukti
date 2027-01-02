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
import { kategori_pelayanan_skrining, status_antrean, status_keluarga, status_pernikahan, jenis_kelamin } from "@prisma/client";

test("Meja Pendaftaran Dashboard — Reset Harian, Stat Card, & Kartu Rincian Operasional Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    fallbackExpiredActiveQueues,
    getQueueDashboardSynchronizationSnapshot,
    recoverMissedScheduledTransitions,
    resetExpiredWaitingQueues,
  } = await import("../src/server/queue");
  const {
    fallbackAntreanHarian,
    recoverAntreanHarian,
    resetAntreanHarian,
  } = await import("../src/server/cron");
  // Setup data warga dummy unik untuk pengujian
  const timestamp = Date.now();
  const testNikK2 = `3201${String(timestamp).slice(-12)}`;
  const testNikK3 = `3202${String(timestamp).slice(-12)}`;

  // Warga K2: Anak 10 tahun
  const wargaK2 = await prisma.master_warga.create({
    data: {
      nik: testNikK2,
      nama: `Warga Test K2 ${timestamp}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date("2016-01-01"),
      no_kk: "3201010101010001",
      status_keluarga: status_keluarga.ANAK,
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      rt_rw: "01/02",
    },
  });

  // Warga K3: Dewasa 30 tahun
  const wargaK3 = await prisma.master_warga.create({
    data: {
      nik: testNikK3,
      nama: `Warga Test K3 ${timestamp}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: new Date("1996-01-01"),
      no_kk: "3201010101010002",
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_pernikahan: status_pernikahan.KAWIN,
      rt_rw: "02/03",
    },
  });

  t.after(async () => {
    // Cleanup data test
    await prisma.alokasi_nomor_antrean.deleteMany({
      where: { warga_id: { in: [wargaK2.id, wargaK3.id] } },
    });
    const riwayatList = await prisma.riwayat_pendaftaran.findMany({
      where: { warga_id: { in: [wargaK2.id, wargaK3.id] } },
      select: { id: true },
    });
    const riwayatIds = riwayatList.map((r) => r.id);
    if (riwayatIds.length > 0) {
      await prisma.antrean.deleteMany({
        where: { riwayat_pendaftaran_id: { in: riwayatIds } },
      });
      await prisma.riwayat_pendaftaran.deleteMany({
        where: { id: { in: riwayatIds } },
      });
    }
    await prisma.master_warga.deleteMany({
      where: { id: { in: [wargaK2.id, wargaK3.id] } },
    });
  });

  await t.test("1. RESET HARIAN NOMOR ANTREAN (00.00) & FALLBACK (02.00) (§3.1, §3.2, _Global/02.md §10.8, §17.2)", async () => {
    const pastDate = new Date("2026-08-01T00:00:00.000Z");

    // Buat antrean masa lalu dengan status MENUNGGU
    const regPastWaiting = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaK2.id,
        rt_rw_saat_daftar: "01/02",
        nomor_antrean: "A-901",
        sasaran_saat_daftar: "Anak",
        status_antrean: status_antrean.MENUNGGU,
        tanggal_pendaftaran: pastDate,
      },
    });
    const antreanPastWaiting = await prisma.antrean.create({
      data: {
        riwayat_pendaftaran_id: regPastWaiting.id,
        kategori: kategori_pelayanan_skrining.KLUSTER_2,
        nomor_antrean: 901,
        tanggal_operasional: pastDate,
        status: status_antrean.MENUNGGU,
      },
    });

    // Buat antrean masa lalu dengan status DIPANGGIL (menggantung)
    const regPastCalled = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaK3.id,
        rt_rw_saat_daftar: "02/03",
        nomor_antrean: "B-902",
        sasaran_saat_daftar: "Dewasa",
        status_antrean: status_antrean.DIPANGGIL,
        tanggal_pendaftaran: pastDate,
        waktu_dipanggil: new Date(),
      },
    });
    const antreanPastCalled = await prisma.antrean.create({
      data: {
        riwayat_pendaftaran_id: regPastCalled.id,
        kategori: kategori_pelayanan_skrining.KLUSTER_3,
        nomor_antrean: 902,
        tanggal_operasional: pastDate,
        status: status_antrean.DIPANGGIL,
      },
    });

    // Buat antrean masa lalu dengan status SELESAI (terminal state — TIDAK BOLEH BERUBAH)
    const regPastDone = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaK2.id,
        rt_rw_saat_daftar: "01/02",
        nomor_antrean: "A-903",
        sasaran_saat_daftar: "Anak",
        status_antrean: status_antrean.SELESAI,
        tanggal_pendaftaran: pastDate,
        waktu_selesai: new Date(),
      },
    });
    const antreanPastDone = await prisma.antrean.create({
      data: {
        riwayat_pendaftaran_id: regPastDone.id,
        kategori: kategori_pelayanan_skrining.KLUSTER_2,
        nomor_antrean: 903,
        tanggal_operasional: pastDate,
        status: status_antrean.SELESAI,
      },
    });

    // 1.1 Uji Reset 00.00: Antrean MENUNGGU masa lalu harus ditransisikan menjadi DILEWATI
    const resetCount = await resetExpiredWaitingQueues();
    assert.ok(resetCount >= 1, "Reset 00.00 harus memproses minimal 1 antrean menunggu");

    const updatedWaitingQueue = await prisma.antrean.findUnique({
      where: { id: antreanPastWaiting.id },
    });
    const updatedWaitingReg = await prisma.riwayat_pendaftaran.findUnique({
      where: { id: regPastWaiting.id },
    });
    assert.equal(updatedWaitingQueue?.status, status_antrean.DILEWATI);
    assert.equal(updatedWaitingReg?.status_antrean, status_antrean.DILEWATI);
    assert.ok(updatedWaitingReg?.waktu_dilewati, "waktu_dilewati harus terisi otomatis");

    // 1.2 Uji Fallback 02.00: Antrean DIPANGGIL masa lalu harus ditransisikan menjadi DILEWATI
    const fallbackCount = await fallbackExpiredActiveQueues();
    assert.ok(fallbackCount >= 1, "Fallback 02.00 harus memproses minimal 1 antrean menggantung");

    const updatedCalledQueue = await prisma.antrean.findUnique({
      where: { id: antreanPastCalled.id },
    });
    const updatedCalledReg = await prisma.riwayat_pendaftaran.findUnique({
      where: { id: regPastCalled.id },
    });
    assert.equal(updatedCalledQueue?.status, status_antrean.DILEWATI);
    assert.equal(updatedCalledReg?.status_antrean, status_antrean.DILEWATI);
    assert.ok(updatedCalledReg?.waktu_dilewati, "waktu_dilewati harus terisi otomatis pada fallback");

    // 1.3 Invariant: Terminal State SELESAI tidak boleh berubah
    const checkDoneQueue = await prisma.antrean.findUnique({
      where: { id: antreanPastDone.id },
    });
    const checkDoneReg = await prisma.riwayat_pendaftaran.findUnique({
      where: { id: regPastDone.id },
    });
    assert.equal(checkDoneQueue?.status, status_antrean.SELESAI);
    assert.equal(checkDoneReg?.status_antrean, status_antrean.SELESAI);

    // Cleanup record tes khusus bagian ini
    await prisma.antrean.deleteMany({
      where: { id: { in: [antreanPastWaiting.id, antreanPastCalled.id, antreanPastDone.id] } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { id: { in: [regPastWaiting.id, regPastCalled.id, regPastDone.id] } },
    });
  });

  await t.test("2. MEKANISME PEMULIHAN (RECOVERY) TRANSISI TERLEWAT (§17.2)", async () => {
    const pastDate = new Date("2026-07-15T00:00:00.000Z");

    // Buat antrean yang belum sempat di-reset (terlewat)
    const regMissed = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaK2.id,
        rt_rw_saat_daftar: "01/02",
        nomor_antrean: "A-850",
        sasaran_saat_daftar: "Anak",
        status_antrean: status_antrean.MENUNGGU,
        tanggal_pendaftaran: pastDate,
      },
    });
    const antMissed = await prisma.antrean.create({
      data: {
        riwayat_pendaftaran_id: regMissed.id,
        kategori: kategori_pelayanan_skrining.KLUSTER_2,
        nomor_antrean: 850,
        tanggal_operasional: pastDate,
        status: status_antrean.MENUNGGU,
      },
    });

    // Panggil recovery transisi
    const recoveryResult = await recoverMissedScheduledTransitions();
    assert.ok(recoveryResult.waitingReset >= 1, "Recovery harus memulihkan antrean yang terlewat");

    const recoveredQueue = await prisma.antrean.findUnique({ where: { id: antMissed.id } });
    const recoveredReg = await prisma.riwayat_pendaftaran.findUnique({ where: { id: regMissed.id } });
    assert.equal(recoveredQueue?.status, status_antrean.DILEWATI);
    assert.equal(recoveredReg?.status_antrean, status_antrean.DILEWATI);
    assert.ok(recoveredReg?.waktu_dilewati, "waktu_dilewati harus terisi oleh pemulihan");

    // Idempotensi: Panggilan ulang tidak boleh mengubah apa pun
    const repeatRecovery = await recoverMissedScheduledTransitions();
    assert.equal(repeatRecovery.waitingReset, 0, "Pemulihan ulang harus bernilai 0 (idempoten)");

    // Cleanup
    await prisma.antrean.delete({ where: { id: antMissed.id } });
    await prisma.riwayat_pendaftaran.delete({ where: { id: regMissed.id } });
  });

  await t.test("3. STAT CARD 1: ANTREAN TERAKHIR DIALOKASIKAN TETAP TAMPIL MESKIPUN TIDAK DIKONFIRMASI (§4.1 & §4.2)", async () => {
    const idempotency1 = `test-alloc-cancel-${Date.now()}`;

    // 3.1 Alokasi nomor antrean K2
    const allocK2 = await allocateQueueReceipt({
      idempotencyKey: idempotency1,
      wargaId: wargaK2.id,
    });
    assert.ok(allocK2.receiptNumber.startsWith("A-"));
    assert.equal(allocK2.confirmed, false);

    // 3.2 Ambil snapshot dashboard operasional
    const snapshot1 = await getQueueDashboardSynchronizationSnapshot();
    assert.ok(snapshot1.statCards, "Snapshot harus memuat data statCards");
    assert.equal(
      snapshot1.statCards.antreanTerakhirDialokasikan.nomorAntrean,
      allocK2.receiptNumber,
      "Stat card wajib menampilkan nomor antrean terakhir yang berhasil dialokasikan",
    );
    assert.equal(
      snapshot1.statCards.antreanTerakhirDialokasikan.kluster2,
      allocK2.receiptNumber,
    );

    // 3.3 Alokasi nomor antrean K3 tanpa konfirmasi
    const idempotency2 = `test-alloc-k3-${Date.now()}`;
    const allocK3 = await allocateQueueReceipt({
      idempotencyKey: idempotency2,
      wargaId: wargaK3.id,
    });
    assert.ok(allocK3.receiptNumber.startsWith("B-"));

    const snapshot2 = await getQueueDashboardSynchronizationSnapshot();
    assert.equal(
      snapshot2.statCards?.antreanTerakhirDialokasikan.nomorAntrean,
      allocK3.receiptNumber,
      "Stat card harus mencerminkan alokasi terbaru secara global",
    );
    assert.equal(
      snapshot2.statCards?.antreanTerakhirDialokasikan.kluster3,
      allocK3.receiptNumber,
    );

    // 3.4 Sesuai §4.2: nomor teralokasi tidak boleh digunakan kembali. Alokasi berikutnya harus nomor baru
    const idempotency3 = `test-alloc-k2-next-${Date.now()}`;
    const allocK2Next = await allocateQueueReceipt({
      idempotencyKey: idempotency3,
      wargaId: wargaK2.id,
    });
    assert.equal(allocK2Next.queueNumber, allocK2.queueNumber + 1);
  });

  await t.test("4. STAT CARD 2, 3, 4: TOTAL PENDAFTARAN, SISA ANTREAN, ANTREAN SELESAI (§4.2)", async () => {
    // Alokasi dan konfirmasi 1 warga K2
    const idempConfirm = `test-confirm-${Date.now()}`;
    const alloc = await allocateQueueReceipt({
      idempotencyKey: idempConfirm,
      wargaId: wargaK2.id,
    });
    const confirmed = await confirmQueueReceipt(alloc.allocationId);

    const snapshotBefore = await getQueueDashboardSynchronizationSnapshot();
    const totalAwal = snapshotBefore.statCards?.totalPendaftaranHariIni.total ?? 0;
    const sisaAwal = snapshotBefore.statCards?.sisaAntrean.total ?? 0;
    const selesaiAwal = snapshotBefore.statCards?.antreanSelesai.total ?? 0;

    assert.ok(totalAwal >= 1, "Total pendaftaran hari ini harus minimal 1");
    assert.ok(sisaAwal >= 1, "Sisa antrean berstatus Menunggu harus minimal 1");

    // Selesaikan antrean tersebut
    await prisma.antrean.update({
      where: { id: confirmed.queueId },
      data: { status: status_antrean.SELESAI },
    });
    await prisma.riwayat_pendaftaran.update({
      where: { id: confirmed.registrationId },
      data: { status_antrean: status_antrean.SELESAI, waktu_selesai: new Date() },
    });

    const snapshotAfter = await getQueueDashboardSynchronizationSnapshot();
    const sisaAkhir = snapshotAfter.statCards?.sisaAntrean.total ?? 0;
    const selesaiAkhir = snapshotAfter.statCards?.antreanSelesai.total ?? 0;

    assert.equal(sisaAkhir, sisaAwal - 1, "Sisa antrean harus berkurang 1 setelah selesai");
    assert.equal(selesaiAkhir, selesaiAwal + 1, "Antrean selesai harus bertambah 1");
  });

  await t.test("5. KARTU RINCIAN ANTREAN KLUSTER 2 & KLUSTER 3 (§5.1, §5.2, §5.3)", async () => {
    const snapshot = await getQueueDashboardSynchronizationSnapshot();

    // 5.1 Cakupan Kluster 2 dan Kluster 3
    const k2 = snapshot.categories.find((c) => c.category === "KLUSTER_2");
    const k3 = snapshot.categories.find((c) => c.category === "KLUSTER_3");

    assert.ok(k2, "Kartu Rincian Kluster 2 harus tersedia");
    assert.ok(k3, "Kartu Rincian Kluster 3 harus tersedia");

    // 5.2 Informasi: Sedang dipanggil, Total antrean, Jumlah antrean Menunggu
    assert.equal(typeof k2.totalQueue, "number");
    assert.equal(typeof k2.waitingQueue, "number");
    assert.equal(typeof k3.totalQueue, "number");
    assert.equal(typeof k3.waitingQueue, "number");

    // 5.3 Format kanonikal panggilan atau status kosong eksplisit
    if (k2.activeQueueNumber !== null) {
      assert.ok(k2.formattedActiveQueueNumber?.startsWith("A-"));
    } else {
      assert.equal(k2.formattedActiveQueueNumber, null);
    }

    if (k3.activeQueueNumber !== null) {
      assert.ok(k3.formattedActiveQueueNumber?.startsWith("B-"));
    } else {
      assert.equal(k3.formattedActiveQueueNumber, null);
    }
  });

  await t.test("6. CRON SCHEDULER FUNCTIONS & CRON API ENDPOINTS (§3.1, §3.2, §17.2)", async () => {
    // Uji eksekusi fungsi cron
    const resetResult = await resetAntreanHarian();
    assert.ok(resetResult.waktuEksekusi instanceof Date);
    assert.equal(typeof resetResult.diupdate, "number");

    const fallbackResult = await fallbackAntreanHarian();
    assert.ok(fallbackResult.waktuEksekusi instanceof Date);
    assert.equal(typeof fallbackResult.diupdate, "number");

    const recoveryResult = await recoverAntreanHarian();
    assert.ok(recoveryResult.waktuEksekusi instanceof Date);
    assert.equal(typeof recoveryResult.waitingReset, "number");
    assert.equal(typeof recoveryResult.fallbackActive, "number");
  });
});
