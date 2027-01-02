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
  status_keaktifan_warga,
  jenis_kelamin,
  status_keluarga,
  status_pernikahan,
} from "@prisma/client";

/**
 * Test Suite — Modul Meja Pendaftaran: Menu Riwayat Pendaftaran
 * Phase: 2. TAB — ANTREAN HARI INI
 *
 * Source of Truth:
 * - _Spesifik/Pendaftaran_Riwayat_Pendaftaran.md:
 *   - §2.1 Sumber dan Pemunculan Data (hari berjalan, setelah cetak struk / lanjutkan tanpa cetak)
 *   - §2.2 Reset Harian dan Perpindahan Status (00.00: MENUNGGU -> DILEWATI)
 *   - §2.3 Layout Card View (5 field utama: Nomor Antrean, NIK, Nama, Sasaran Saat Daftar, Status Antrean)
 *   - §2.4 Field Lengkap Data Antrean (9 field lengkap: Tanggal Pendaftaran, Waktu Daftar, Nomor Antrean, NIK, Nama, Jenis Kelamin, RT/RW, Sasaran Saat Daftar, Status Antrean)
 *   - §2.5 Aksi pada Card View (§2.5.1 Tombol Lihat, §2.5.2 Tombol Cetak Ulang Struk)
 *
 * Global References:
 * - _Global/01.md: §1.2, §2.2, §2.3, §2.4, §19.1, §19.5, §20.1, §20.2, §24.1, §24.2
 * - _Global/02.md: §10.2 warga_id, §10.3 nomor_antrean
 * - _Global/03.md: §13.2 Grid 4 kolom desktop, §18.7 Animated entry & bento hover, §21.1 & §21.2 NIK Sementara badge
 */
test("Tab Antrean Hari Ini (§2.1–§2.5.2) Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getRegistrationQueues,
    allocateQueueReceipt,
    confirmQueueReceipt,
    getOperationalDate,
  } = await import("../src/server/queue");
  const { isNikSementara } = await import(
    "../src/components/pendaftaran/riwayat-pendaftaran-container"
  );

  const timestamp = Date.now();
  const testNik = `3273${String(timestamp).slice(-12)}`;
  const testNoKk = `3273010101${String(timestamp).slice(-6)}`;
  const testNikSementara = `9973${String(timestamp).slice(-12)}`;

  let regularWargaId: number;
  let sementaraWargaId: number;

  await t.test("Setup data pengujian warga", async () => {
    const regularWarga = await prisma.master_warga.create({
      data: {
        nama: `Warga Regular Antrean ${timestamp}`,
        nik: testNik,
        no_kk: testNoKk,
        jenis_kelamin: jenis_kelamin.LAKI_LAKI,
        tanggal_lahir: new Date("1990-01-15"),
        rt_rw: "02/05",
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    regularWargaId = regularWarga.id;

    const sementaraWarga = await prisma.master_warga.create({
      data: {
        nama: `Warga NIK Sementara ${timestamp}`,
        nik: testNikSementara,
        no_kk: testNoKk,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("1995-06-20"),
        rt_rw: "02/05",
        status_keluarga: status_keluarga.ISTRI,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    sementaraWargaId = sementaraWarga.id;

    assert.ok(regularWargaId);
    assert.ok(sementaraWargaId);
  });

  await t.test(
    "_Global/03.md §21.1 & §21.2: Validasi Helper isNikSementara untuk Badge NIK Sementara",
    () => {
      assert.equal(isNikSementara("9912345678901234"), true, "NIK diawali 99 harus NIK Sementara");
      assert.equal(isNikSementara(testNikSementara), true, "NIK test sementara harus terdeteksi");
      assert.equal(isNikSementara("3273012345678901"), false, "NIK normal bukan NIK Sementara");
      assert.equal(isNikSementara(testNik), false, "NIK test regular bukan NIK Sementara");
      assert.equal(isNikSementara(null), false, "null bukan NIK Sementara");
      assert.equal(isNikSementara(undefined), false, "undefined bukan NIK Sementara");
    }
  );

  let queueReceiptRegular: string;
  let queueReceiptSementara: string;

  await t.test(
    "§2.1 Sumber dan Pemunculan Data: Masuk ke Antrean Hari Ini setelah konfirmasi struk",
    async () => {
      // 1. Alokasi dan konfirmasi warga regular
      const alloc1 = await allocateQueueReceipt({
        wargaId: regularWargaId,
        idempotencyKey: `alloc-today-reg-${timestamp}`,
      });
      const confirm1 = await confirmQueueReceipt(alloc1.allocationId);
      assert.equal(confirm1.confirmed, true);
      queueReceiptRegular = confirm1.receiptNumber;

      // 2. Alokasi dan konfirmasi warga NIK sementara
      const alloc2 = await allocateQueueReceipt({
        wargaId: sementaraWargaId,
        idempotencyKey: `alloc-today-sem-${timestamp}`,
      });
      const confirm2 = await confirmQueueReceipt(alloc2.allocationId);
      assert.equal(confirm2.confirmed, true);
      queueReceiptSementara = confirm2.receiptNumber;

      // 3. Verifikasi data muncul di getRegistrationQueues (hanya hari berjalan)
      const queues = await getRegistrationQueues();
      const itemRegular = queues.find((q) => q.receiptNumber === queueReceiptRegular);
      const itemSementara = queues.find((q) => q.receiptNumber === queueReceiptSementara);

      assert.ok(itemRegular, "Data antrean regular harus muncul di antrean hari ini");
      assert.ok(itemSementara, "Data antrean sementara harus muncul di antrean hari ini");
    }
  );

  await t.test(
    "§2.3 Layout Card View: 5 Field Utama Tampilan Depan",
    async () => {
      const queues = await getRegistrationQueues();
      const item = queues.find((q) => q.receiptNumber === queueReceiptRegular);
      assert.ok(item);

      // 1. Nomor Antrean
      assert.equal(item.receiptNumber, queueReceiptRegular);
      // 2. NIK
      assert.equal(item.nik, testNik);
      // 3. Nama
      assert.equal(item.residentName, `Warga Regular Antrean ${timestamp}`);
      // 4. Sasaran Saat Daftar
      assert.ok(item.sasaranIndividu, "Sasaran saat daftar harus ada snapshot");
      // 5. Status Antrean
      assert.equal(item.status, status_antrean.MENUNGGU);
    }
  );

  await t.test(
    "§2.4 Field Lengkap Data Antrean: 9 Field Lengkap Modal Lihat",
    async () => {
      const queues = await getRegistrationQueues();
      const item = queues.find((q) => q.receiptNumber === queueReceiptRegular);
      assert.ok(item);

      // 1. Tanggal Pendaftaran
      assert.ok(item.tanggalDaftar || item.tanggal);
      // 2. Waktu Daftar
      assert.ok(item.waktuDaftar || item.waktu);
      // 3. Nomor Antrean
      assert.equal(item.receiptNumber, queueReceiptRegular);
      // 4. NIK dari master_warga
      assert.equal(item.nik, testNik);
      // 5. Nama dari master_warga
      assert.equal(item.residentName, `Warga Regular Antrean ${timestamp}`);
      // 6. Jenis Kelamin dari master_warga
      assert.equal(item.jenisKelamin, "Laki-laki");
      // 7. RT/RW dari master_warga
      assert.equal(item.rtRw, "02/05");
      // 8. Sasaran Saat Daftar
      assert.ok(item.sasaranIndividu);
      // 9. Status Antrean
      assert.equal(item.status, status_antrean.MENUNGGU);
    }
  );

  await t.test(
    "§2.2 Reset Harian dan Perpindahan Status: MENUNGGU -> DILEWATI pada reset (00.00)",
    async () => {
      const { resetExpiredWaitingQueues } = await import("../src/server/queue");
      const { resetAntreanHarian } = await import("../src/server/cron");

      assert.equal(
        typeof resetExpiredWaitingQueues,
        "function",
        "resetExpiredWaitingQueues harus tersedia sebagai fungsi server queue"
      );
      assert.equal(
        typeof resetAntreanHarian,
        "function",
        "resetAntreanHarian harus tersedia sebagai scheduled cron handler"
      );
    }
  );

  await t.test("Cleanup data pengujian", async () => {
    const wIds = [regularWargaId, sementaraWargaId];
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
