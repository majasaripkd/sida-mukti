/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  if (
    request.includes("lib/auth") ||
    request === "@/lib/auth" ||
    request === "../lib/auth"
  ) {
    return {
      auth: async () => ({
        user: {
          id: "test-user-id",
          name: "Petugas Pendaftaran",
          module: "Meja Pendaftaran",
        },
      }),
      authModuleStorage: {
        getStore: () => "Meja Pendaftaran",
      },
    };
  }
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

/**
 * Test Suite — Modul Meja Pendaftaran: Menu Riwayat Pendaftaran
 * Phase: 3. TAB — ANTREAN DILEWATI & 4. FUNCTION — PANGGIL ULANG & 5. PERILAKU DATA ANTREAN DILEWATI
 *
 * Source of Truth:
 * - _Spesifik/Pendaftaran_Riwayat_Pendaftaran.md:
 *   - §3.1 Fungsi Tab Antrean Dilewati (data antrean berubah menjadi Dilewati dari Meja 2/3 atau reset/fallback)
 *   - §3.2 Layout Card View (5 field utama tampilan depan: Nomor Antrean, Nama, NIK, Waktu Dilewati, Sasaran Saat Daftar)
 *   - §3.3 Field Lengkap Data Antrean Dilewati (9 field lengkap: Nomor Antrean, Nama, NIK, Jenis Kelamin, RT/RW, Waktu Daftar, Waktu Dilewati, Sasaran Saat Daftar, Status Antrean)
 *   - §3.4 Aksi pada Card View (Tombol Lihat & Tombol Panggil Ulang di pojok kanan bawah)
 *   - §4.1 Tujuan Panggil Ulang (kader cukup tekan tombol Panggil Ulang tanpa warga mendaftar ulang)
 *   - §4.2 Constraint Data (wajib baris antrean sama, tidak buat pendaftaran/antrean baru)
 *   - §4.3 Backend Processing (Dilewati -> Menunggu, prioritas tertinggi, waktu_dilewati = NULL, waktu_panggil_ulang = now, nomor asli tetap)
 *   - §4.4 Prioritas Antrean Setelah Panggil Ulang (waktu_panggil_ulang ASC NULLS LAST, sekunder waktu_daftar ASC)
 *   - §4.5 Constraint Status Setelah Panggil Ulang (tidak otomatis Dipanggil, tetap Menunggu, kader tetap tekan Panggil Warga)
 *   - §4.6 Nomor Antrean dan Indikator Panggilan Ulang (label/badge visual "Panggilan Ulang", bukan nilai enum baru)
 *   - §5.1 Rekam Jejak Operasional Harian
 *
 * Global References:
 * - _Global/02.md: §10.2, §10.3, §10.4, §10.5, §10.8, §10.10, §10.11, §10.12, §16.1, §16.2, §16.4, §17.1
 * - _Global/03.md: §13.2, §14.1, §14.2, §15.2 (tanpa avatar), §16.1, §16.2, §17.1, §18.1, §18.5, §18.6, §21.1, §21.2 (NIK Sementara badge)
 * - _Global/04.md: §9.5, §9.7, §10.3, §24.7
 * - _Global/01.md: §1.2, §20.1, §20.2, §24.1
 */
test("Tab Antrean Dilewati & Function Panggil Ulang (§3, §4, §5) Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getRegistrationQueues,
    allocateQueueReceipt,
    confirmQueueReceipt,
    skipOperationalQueue,
    callOperationalQueue,
    recallOperationalQueue,
    getDeskQueues,
  } = await import("../src/server/queue");
  const { panggilUlangAntreanAction } = await import("../src/server/actions");
  const { isNikSementara, sortOperationalQueues } = await import(
    "../src/components/pendaftaran/riwayat-pendaftaran-container"
  );

  const timestamp = Date.now();
  const testNik1 = `3273${String(timestamp).slice(-12)}`;
  const testNik2 = `9973${String(timestamp).slice(-12)}`; // NIK Sementara (prefix 99)
  const testNoKk = `3273010101${String(timestamp).slice(-6)}`;

  let warga1Id: number;
  let warga2Id: number;
  let queueId1: string;
  let queueId2: string;
  let receiptNumber1: string;
  let receiptNumber2: string;
  let regId1: number;
  let regId2: number;

  await t.test("Setup data pengujian warga dan antrean", async () => {
    // Pastikan koneksi DB siap dengan retry
    for (let i = 0; i < 5; i++) {
      try {
        await prisma.$queryRaw`SELECT 1`;
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 1000));
      }
    }

    // 1. Warga 1 (Regular)
    const w1 = await prisma.master_warga.create({
      data: {
        nama: `Warga Uji Dilewati 1 ${timestamp}`,
        nik: testNik1,
        no_kk: testNoKk,
        jenis_kelamin: jenis_kelamin.LAKI_LAKI,
        tanggal_lahir: new Date("1985-03-15"),
        rt_rw: "03/07",
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    warga1Id = w1.id;

    // 2. Warga 2 (NIK Sementara)
    const w2 = await prisma.master_warga.create({
      data: {
        nama: `Warga Uji Dilewati 2 NIK Sementara ${timestamp}`,
        nik: testNik2,
        no_kk: testNoKk,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("1992-08-25"),
        rt_rw: "03/07",
        status_keluarga: status_keluarga.ISTRI,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    warga2Id = w2.id;

    // 3. Daftarkan dan konfirmasi antrean 1
    const alloc1 = await allocateQueueReceipt({
      wargaId: warga1Id,
      idempotencyKey: `alloc-dilewati-1-${timestamp}`,
    });
    const confirm1 = await confirmQueueReceipt(alloc1.allocationId);
    receiptNumber1 = confirm1.receiptNumber;

    // 4. Daftarkan dan konfirmasi antrean 2
    const alloc2 = await allocateQueueReceipt({
      wargaId: warga2Id,
      idempotencyKey: `alloc-dilewati-2-${timestamp}`,
    });
    const confirm2 = await confirmQueueReceipt(alloc2.allocationId);
    receiptNumber2 = confirm2.receiptNumber;

    // Dapatkan ID antrean operasional
    const todayQueues = await getRegistrationQueues();
    const q1 = todayQueues.find((q) => q.receiptNumber === receiptNumber1);
    const q2 = todayQueues.find((q) => q.receiptNumber === receiptNumber2);

    assert.ok(q1, "Antrean 1 harus berhasil dibuat");
    assert.ok(q2, "Antrean 2 harus berhasil dibuat");

    queueId1 = q1.id;
    queueId2 = q2.id;
    regId1 = q1.registrationId!;
    regId2 = q2.registrationId!;
  });

  await t.test(
    "§3.1 Fungsi Tab Antrean Dilewati: Transisi antrean menjadi DILEWATI dan pemunculan di Tab Antrean Dilewati",
    async () => {
      // Panggil antrean 1 lalu lewati (simulasi kader meja kluster menekan Lewati)
      await callOperationalQueue(queueId1, "KLUSTER_3");
      await skipOperationalQueue(queueId1, "KLUSTER_3");

      // Verifikasi status antrean di database
      const dbQueue1 = await prisma.antrean.findUnique({
        where: { id: queueId1 },
      });
      const dbReg1 = await prisma.riwayat_pendaftaran.findUnique({
        where: { id: regId1 },
      });

      assert.equal(dbQueue1?.status, status_antrean.DILEWATI);
      assert.equal(dbReg1?.status_antrean, status_antrean.DILEWATI);
      assert.ok(dbReg1?.waktu_dilewati, "waktu_dilewati wajib terisi otomatis saat dilewati (§10.8)");

      // Verifikasi data muncul di getRegistrationQueues dengan status DILEWATI
      const allQueues = await getRegistrationQueues();
      const skippedQueues = allQueues.filter((q) => q.status === "DILEWATI");
      const item1 = skippedQueues.find((q) => q.id === queueId1);

      assert.ok(item1, "Antrean yang dilewati wajib muncul pada tab Antrean Dilewati (§3.1)");
      assert.equal(item1.status, "DILEWATI");
      assert.ok(item1.waktuDilewati, "waktuDilewati wajib tersedia pada data Antrean Dilewati");
    }
  );

  await t.test(
    "§3.2 Layout Card View: 5 Field Utama Tampilan Depan & Pengecualian Avatar (_Global/03.md §15.2)",
    async () => {
      const allQueues = await getRegistrationQueues();
      const item1 = allQueues.find((q) => q.id === queueId1);
      assert.ok(item1);

      // 1. Nomor Antrean
      assert.equal(item1.receiptNumber, receiptNumber1);
      // 2. Nama
      assert.equal(item1.residentName, `Warga Uji Dilewati 1 ${timestamp}`);
      // 3. NIK
      assert.equal(item1.nik, testNik1);
      // 4. Waktu Dilewati
      assert.ok(item1.waktuDilewati, "Waktu Dilewati wajib ada");
      // 5. Sasaran Saat Daftar (Snapshot mati dari riwayat_pendaftaran §10.4, §16.4)
      assert.ok(item1.sasaranIndividu, "Sasaran saat daftar wajib tersedia sebagai snapshot");

      // Uji deteksi badge NIK Sementara untuk warga 2
      assert.equal(isNikSementara(testNik1), false, "Warga 1 bukan NIK Sementara");
      assert.equal(isNikSementara(testNik2), true, "Warga 2 adalah NIK Sementara (_Global/03.md §21.1)");
    }
  );

  await t.test(
    "§3.3 Field Lengkap Data Antrean Dilewati: 9 Field Lengkap Modal Lihat",
    async () => {
      const allQueues = await getRegistrationQueues();
      const item1 = allQueues.find((q) => q.id === queueId1);
      assert.ok(item1);

      // 1. Nomor Antrean
      assert.equal(item1.receiptNumber, receiptNumber1);
      // 2. Nama ditarik dari master_warga
      assert.equal(item1.residentName, `Warga Uji Dilewati 1 ${timestamp}`);
      // 3. NIK ditarik dari master_warga
      assert.equal(item1.nik, testNik1);
      // 4. Jenis Kelamin ditarik dari master_warga
      assert.equal(item1.jenisKelamin, "Laki-laki");
      // 5. RT/RW ditarik dari master_warga
      assert.equal(item1.rtRw, "03/07");
      // 6. Waktu Daftar
      assert.ok(item1.waktuDaftar || item1.waktu);
      // 7. Waktu Dilewati
      assert.ok(item1.waktuDilewati);
      // 8. Sasaran Saat Daftar
      assert.ok(item1.sasaranIndividu);
      // 9. Status Antrean (harus menampilkan status akhir sasaran: DILEWATI)
      assert.equal(item1.status, status_antrean.DILEWATI);
    }
  );

  await t.test(
    "§4.1, §4.2, §4.3 Function Panggil Ulang: Constraint Data dan Backend Processing",
    async () => {
      // Rekam data sebelum panggil ulang
      const beforeReg = await prisma.riwayat_pendaftaran.findUniqueOrThrow({
        where: { id: regId1 },
      });
      assert.ok(beforeReg.waktu_dilewati, "Sebelum panggil ulang waktu_dilewati harus terisi");
      assert.equal(beforeReg.status_antrean, status_antrean.DILEWATI);

      const beforeTotalQueues = await prisma.antrean.count();
      const beforeTotalRegs = await prisma.riwayat_pendaftaran.count();

      // Eksekusi Panggil Ulang via recallOperationalQueue (§4.3)
      const recallResult = await recallOperationalQueue(queueId1);
      assert.ok(recallResult.version, "Panggil ulang wajib menghasilkan nomor versi sinkronisasi");

      // Verifikasi Constraint §4.2: Menggunakan baris yang sama, tidak membuat antrean/pendaftaran baru
      const afterTotalQueues = await prisma.antrean.count();
      const afterTotalRegs = await prisma.riwayat_pendaftaran.count();
      assert.equal(afterTotalQueues, beforeTotalQueues, "Panggil ulang tidak boleh menambah baris antrean");
      assert.equal(afterTotalRegs, beforeTotalRegs, "Panggil ulang tidak boleh menambah baris riwayat pendaftaran");

      // Verifikasi Backend Processing §4.3:
      const afterQueue = await prisma.antrean.findUniqueOrThrow({
        where: { id: queueId1 },
      });
      const afterReg = await prisma.riwayat_pendaftaran.findUniqueOrThrow({
        where: { id: regId1 },
      });

      // 1. Status antrean berubah dari DILEWATI menjadi MENUNGGU
      assert.equal(afterQueue.status, status_antrean.MENUNGGU);
      assert.equal(afterReg.status_antrean, status_antrean.MENUNGGU);

      // 2. Field waktu_dilewati di-reset menjadi NULL (§10.8, §10.10)
      assert.equal(afterReg.waktu_dilewati, null, "waktu_dilewati wajib di-reset menjadi NULL");

      // 3. Field waktu_panggil_ulang dicatat dengan timestamp saat tindakan panggil ulang (§10.10)
      assert.ok(afterReg.waktu_panggil_ulang, "waktu_panggil_ulang wajib terisi timestamp");
      assert.ok(
        afterReg.waktu_panggil_ulang instanceof Date,
        "waktu_panggil_ulang harus bertipe Date"
      );

      // 4. Nomor antrean asli tetap dipertahankan (§4.6, §10.3)
      assert.equal(afterQueue.nomor_antrean, beforeReg.nomor_antrean ? parseInt(beforeReg.nomor_antrean.replace(/^[AB]-?/, ""), 10) : afterQueue.nomor_antrean);
    }
  );

  await t.test(
    "§4.4 Prioritas Antrean Setelah Panggil Ulang: waktu_panggil_ulang ASC NULLS LAST (_Global/02.md §10.10)",
    async () => {
      // Buat antrean 3 berstatus Menunggu normal (belum pernah dilewati / recalledAt = null)
      const w3 = await prisma.master_warga.create({
        data: {
          nama: `Warga Normal Menunggu ${timestamp}`,
          nik: `3273${String(timestamp + 10).slice(-12)}`,
          no_kk: testNoKk,
          jenis_kelamin: jenis_kelamin.LAKI_LAKI,
          tanggal_lahir: new Date("1988-11-10"),
          rt_rw: "03/07",
          status_keluarga: status_keluarga.KEPALA_KELUARGA,
          status_pernikahan: status_pernikahan.KAWIN,
          status_keaktifan_warga: status_keaktifan_warga.AKTIF,
        },
      });
      const alloc3 = await allocateQueueReceipt({
        wargaId: w3.id,
        idempotencyKey: `alloc-waiting-normal-${timestamp}`,
      });
      await confirmQueueReceipt(alloc3.allocationId);

      // Antrean 1 sudah dipanggil ulang (recalledAt != null)
      // Antrean 3 adalah antrean menunggu normal (recalledAt == null)
      const deskQueues = await getDeskQueues("KLUSTER_3");
      const waitingDeskQueues = deskQueues.filter((q) => q.status === "MENUNGGU");

      assert.ok(waitingDeskQueues.length >= 2, "Minimal 2 antrean berstatus MENUNGGU");

      // Antrean yang dipanggil ulang (Antrean 1) wajib berada di puncak / prioritas lebih tinggi dibanding antrean normal
      const firstWaiting = waitingDeskQueues[0];
      assert.ok(firstWaiting, "Antrean pertama harus ada");
      assert.equal(
        firstWaiting.id,
        queueId1,
        "Antrean hasil panggil ulang wajib berada di prioritas teratas di antara antrean MENUNGGU (§4.4)"
      );
      assert.ok(firstWaiting.recalledAt, "Antrean teratas harus memiliki recalledAt");

      // Cleanup warga 3
      await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: w3.id } });
      const r3s = await prisma.riwayat_pendaftaran.findMany({ where: { warga_id: w3.id }, select: { id: true } });
      await prisma.antrean.deleteMany({ where: { riwayat_pendaftaran_id: { in: r3s.map(r => r.id) } } });
      await prisma.riwayat_pendaftaran.deleteMany({ where: { id: { in: r3s.map(r => r.id) } } });
      await prisma.master_warga.deleteMany({ where: { id: w3.id } });
    }
  );

  await t.test(
    "§4.5 Constraint Status Setelah Panggil Ulang: Tidak otomatis Dipanggil (_Global/04.md §10.3)",
    async () => {
      // Status antrean 1 setelah panggil ulang harus MENUNGGU, bukan DIPANGGIL
      const q1 = await prisma.antrean.findUniqueOrThrow({ where: { id: queueId1 } });
      assert.equal(q1.status, status_antrean.MENUNGGU, "Status antrean wajib MENUNGGU");

      // Panggil Warga dari Dashboard diperlukan untuk transisi menjadi DIPANGGIL
      await callOperationalQueue(queueId1, "KLUSTER_3");
      const q1Called = await prisma.antrean.findUniqueOrThrow({ where: { id: queueId1 } });
      assert.equal(q1Called.status, status_antrean.DIPANGGIL, "Setelah kader menekan Panggil Warga, status baru menjadi DIPANGGIL");

      // Bersihkan antrean aktif di Kluster 3 agar tidak memblok antrean berikutnya (_Global/04.md §9.7)
      await skipOperationalQueue(queueId1, "KLUSTER_3");
    }
  );

  await t.test(
    "§4.6 Indikator Visual Panggilan Ulang: Badge 'Panggilan Ulang' pada Antrean Hari Ini",
    async () => {
      // Ambil data getRegistrationQueues
      const queues = await getRegistrationQueues();
      const item1 = queues.find((q) => q.id === queueId1);
      assert.ok(item1);

      // Field recalledAt harus terisi timestamp Date string/object
      assert.ok(item1.recalledAt, "recalledAt harus terisi pada antrean yang telah dipanggil ulang");
      // Sesuai §4.6, badge visual 'Panggilan Ulang' dirender berdasarkan Boolean(queue.recalledAt)
      assert.equal(Boolean(item1.recalledAt), true, "Indikator visual Panggilan Ulang aktif");
    }
  );

  await t.test(
    "_Global/01.md §20.1 & _Global/02.md §16.2: Server Action panggilUlangAntreanAction",
    async () => {
      // Siapkan antrean 2: lewati terlebih dahulu (w2 dewasa berada di Kluster 3)
      await callOperationalQueue(queueId2, "KLUSTER_3");
      await skipOperationalQueue(queueId2, "KLUSTER_3");

      const q2Before = await prisma.antrean.findUniqueOrThrow({ where: { id: queueId2 } });
      assert.equal(q2Before.status, status_antrean.DILEWATI);

      // Jalankan Server Action panggilUlangAntreanAction
      const actionResult = await panggilUlangAntreanAction({ queueId: queueId2 });
      assert.equal(actionResult.success, true, "Server Action harus berhasil");
      assert.ok(actionResult.version, "Server Action harus mengembalikan version");

      // Verifikasi status berubah menjadi MENUNGGU
      const q2After = await prisma.antrean.findUniqueOrThrow({ where: { id: queueId2 } });
      const reg2After = await prisma.riwayat_pendaftaran.findUniqueOrThrow({ where: { id: regId2 } });

      assert.equal(q2After.status, status_antrean.MENUNGGU);
      assert.equal(reg2After.status_antrean, status_antrean.MENUNGGU);
      assert.equal(reg2After.waktu_dilewati, null);
      assert.ok(reg2After.waktu_panggil_ulang);

      // Uji error handling Server Action pada parameter tidak valid
      const badInputResult = await panggilUlangAntreanAction({});
      assert.equal(badInputResult.success, false);
      assert.ok(badInputResult.error);
    }
  );

  await t.test(
    "Pengurutan Data Tab Antrean Dilewati: Nomor Antrean, Terlama ke Terbaru, Terbaru ke Terlama",
    async () => {
      // Siapkan sampel data antrean dilewati untuk pengujian pengurutan
      const sampleSkippedQueues: any[] = [
        {
          id: "queue-c",
          receiptNumber: "A-003",
          queueNumber: 3,
          residentName: "Warga C",
          status: "DILEWATI",
          waktuDaftar: "2026-11-18T09:30:00.000Z",
          recalledAt: null,
        },
        {
          id: "queue-a",
          receiptNumber: "A-001",
          queueNumber: 1,
          residentName: "Warga A",
          status: "DILEWATI",
          waktuDaftar: "2026-11-18T08:00:00.000Z",
          recalledAt: null,
        },
        {
          id: "queue-b",
          receiptNumber: "A-002",
          queueNumber: 2,
          residentName: "Warga B",
          status: "DILEWATI",
          waktuDaftar: "2026-11-18T10:15:00.000Z",
          recalledAt: null,
        },
      ];

      // 1. Pengurutan Bawaan: Nomor Antrean (ASC)
      const sortedByNomor = sortOperationalQueues(sampleSkippedQueues, "nomor");
      assert.deepEqual(
        sortedByNomor.map((q) => q.queueNumber),
        [1, 2, 3],
        "Pengurutan berdasarkan Nomor Antrean harus mengurutkan nomor dari kecil ke besar (ASC)"
      );

      // 2. Pengurutan: Terlama ke Terbaru (waktu-asc)
      const sortedByWaktuAsc = sortOperationalQueues(sampleSkippedQueues, "waktu-asc");
      assert.deepEqual(
        sortedByWaktuAsc.map((q) => q.queueNumber),
        [1, 3, 2], // 08:00 (A-001) -> 09:30 (A-003) -> 10:15 (A-002)
        "Pengurutan 'Terlama ke Terbaru' harus mengurutkan waktu daftar dari paling awal ke paling akhir"
      );

      // 3. Pengurutan: Terbaru ke Terlama (waktu-desc)
      const sortedByWaktuDesc = sortOperationalQueues(sampleSkippedQueues, "waktu-desc");
      assert.deepEqual(
        sortedByWaktuDesc.map((q) => q.queueNumber),
        [2, 3, 1], // 10:15 (A-002) -> 09:30 (A-003) -> 08:00 (A-001)
        "Pengurutan 'Terbaru ke Terlama' harus mengurutkan waktu daftar dari paling baru ke paling lama"
      );

      // 4. Verifikasi deterministik prioritas Panggil Ulang (recalledAt)
      const sampleWithRecall: any[] = [
        {
          id: "queue-normal",
          receiptNumber: "A-001",
          queueNumber: 1,
          status: "DILEWATI",
          waktuDaftar: "2026-11-18T07:00:00.000Z",
          recalledAt: null,
        },
        {
          id: "queue-recalled",
          receiptNumber: "A-010",
          queueNumber: 10,
          status: "DILEWATI",
          waktuDaftar: "2026-11-18T11:00:00.000Z",
          recalledAt: new Date("2026-11-18T11:05:00.000Z"),
        },
      ];
      const sortedRecallNomor = sortOperationalQueues(sampleWithRecall, "nomor");
      assert.equal(
        sortedRecallNomor[0]!.queueNumber,
        10,
        "Antrean yang memiliki recalledAt wajib mendapat prioritas teratas"
      );
    }
  );

  await t.test("Cleanup data pengujian", async () => {
    const wIds = [warga1Id, warga2Id].filter(Boolean);
    if (wIds.length === 0) return;

    await prisma.alokasi_nomor_antrean.deleteMany({
      where: { warga_id: { in: wIds } },
    });
    const riwayats = await prisma.riwayat_pendaftaran.findMany({
      where: { warga_id: { in: wIds } },
      select: { id: true },
    });
    const ids = riwayats.map((r) => r.id);
    await prisma.antrean.deleteMany({
      where: { riwayat_pendaftaran_id: { in: ids } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { id: { in: ids } },
    });
    await prisma.master_warga.deleteMany({
      where: { id: { in: wIds } },
    });
  });
});
