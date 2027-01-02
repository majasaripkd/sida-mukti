/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  status_antrean,
  status_keaktifan_warga,
  jenis_kelamin,
  status_keluarga,
  status_pernikahan,
} from "@prisma/client";

test("Riwayat Pendaftaran - Pop-up Card Cetak Ulang Struk Antrean UI & Interaksi", async (t) => {
  const containerFilePath = path.resolve(
    process.cwd(),
    "src/components/pendaftaran/riwayat-pendaftaran-container.tsx"
  );
  const containerContent = fs.readFileSync(containerFilePath, "utf-8");

  const modalFilePath = path.resolve(
    process.cwd(),
    "src/components/pendaftaran/struk-antrean-modal.tsx"
  );
  const modalContent = fs.readFileSync(modalFilePath, "utf-8");

  await t.test("1. Kunci Penutupan Modal (Disable Outside Click): Riwayat Pendaftaran mengunci backdrop click pada StrukAntreanModal", () => {
    // Memastikan StrukAntreanModal pada riwayat pendaftaran dipanggil dengan closeOnBackdropClick={false}
    assert.ok(
      containerContent.includes("closeOnBackdropClick={false}"),
      "StrukAntreanModal pada riwayat-pendaftaran-container harus menyertakan closeOnBackdropClick={false}"
    );

    // Memastikan komentar penanda pop-up cetak ulang struk antrean tetap terjaga
    assert.ok(
      containerContent.includes("POP-UP CETAK ULANG STRUK ANTREAN (§13.3, §2.5.2)"),
      "Komentar arsitektur cetak ulang struk antrean harus tetap utuh"
    );
  });

  await t.test("2. Default Isolasi StrukAntreanModal: Mode 'cetak_ulang' secara internal menonaktifkan closeOnBackdropClick", () => {
    // Memastikan interface StrukAntreanModalProps mendukung prop closeOnBackdropClick
    assert.ok(
      modalContent.includes("closeOnBackdropClick?: boolean;"),
      "StrukAntreanModalProps wajib mendefinisikan prop opsional closeOnBackdropClick"
    );

    // Memastikan default value closeOnBackdropClick adalah false jika mode === 'cetak_ulang'
    assert.ok(
      modalContent.includes("closeOnBackdropClick = mode === \"cetak_ulang\" ? false : true"),
      "StrukAntreanModal wajib memiliki default value closeOnBackdropClick false untuk mode cetak_ulang"
    );

    // Memastikan prop closeOnBackdropClick diteruskan ke komponen Modal
    assert.ok(
      modalContent.includes("closeOnBackdropClick={closeOnBackdropClick}"),
      "Komponen Modal wajib menerima prop closeOnBackdropClick"
    );
  });

  await t.test("3. Tombol Penutupan Eksplisit & Aksi Cetak: Tombol 'Tutup' dan 'Cetak Ulang Struk' tetap berfungsi", () => {
    // Memastikan tombol Tutup dengan onClick={onClose} tersedia di mode cetak ulang
    assert.ok(
      modalContent.includes('id="btn-tutup-struk"'),
      "Tombol Tutup dengan ID btn-tutup-struk wajib tersedia"
    );
    assert.ok(
      modalContent.includes("onClick={onClose}"),
      "Tombol Tutup wajib memiliki handler onClick={onClose} untuk penutupan eksplisit"
    );

    // Memastikan tombol Cetak Ulang Struk dengan ID btn-cetak-ulang-struk tersedia
    assert.ok(
      modalContent.includes('id="btn-cetak-ulang-struk"'),
      "Tombol Cetak Ulang Struk dengan ID btn-cetak-ulang-struk wajib tersedia"
    );
    assert.ok(
      modalContent.includes("onClick={handleCetakStruk}"),
      "Tombol Cetak Ulang Struk wajib memiliki handler onClick={handleCetakStruk}"
    );
  });

  // Uji Integrasi Data Antrean Hari Ini menggunakan database sida_mukti_test
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getRegistrationQueues,
    allocateQueueReceipt,
    confirmQueueReceipt,
  } = await import("../src/server/queue");

  const timestamp = Date.now();
  const testNik = `3273${String(timestamp).slice(-12)}`;
  const testNoKk = `3273010101${String(timestamp).slice(-6)}`;
  let testWargaId: number;
  let testAllocationId: string;
  let testQueueId: string;

  await t.test("4. Integrasi Database Pengujian (sida_mukti_test): Buat & verifikasi data struk antrean hari ini", async () => {
    // Buat data warga pengujian
    const testWarga = await prisma.master_warga.create({
      data: {
        nama: `Warga Uji Cetak Ulang ${timestamp}`,
        nik: testNik,
        no_kk: testNoKk,
        jenis_kelamin: jenis_kelamin.LAKI_LAKI,
        tanggal_lahir: new Date("1990-01-01"),
        alamat: "Jl. Pengujian No. 1",
        rt_rw: "001/002",
        status_pernikahan: status_pernikahan.BELUM_KAWIN,
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    testWargaId = testWarga.id;

    // Alokasi dan konfirmasi antrean
    const idempotencyKey = `test-struk-modal-${timestamp}`;
    const alloc = await allocateQueueReceipt({
      wargaId: testWargaId,
      idempotencyKey,
    });
    testAllocationId = alloc.allocationId;

    const confirmed = await confirmQueueReceipt(testAllocationId);
    testQueueId = confirmed.queueId;

    // Ambil riwayat pendaftaran hari ini
    const queues = await getRegistrationQueues();
    const targetQueue = queues.find((q) => q.id === testQueueId);

    assert.ok(targetQueue, "Data antrean uji wajib ditemukan di Riwayat Pendaftaran");
    assert.equal(targetQueue.receiptNumber, alloc.receiptNumber);
    assert.equal(targetQueue.residentName, testWarga.nama);
    assert.equal(targetQueue.status, status_antrean.MENUNGGU);
  });

  await t.test("5. Pembersihan Data Pengujian (Cleanup sida_mukti_test): Pastikan seluruh data uji terhapus tuntas", async () => {
    if (testWargaId) {
      const riwayats = await prisma.riwayat_pendaftaran.findMany({
        where: { warga_id: testWargaId },
        select: { id: true },
      });
      const rIds = riwayats.map((r) => r.id);

      // Hapus hasil_skrining terkait
      await prisma.hasil_skrining.deleteMany({
        where: { riwayat_pendaftaran_id: { in: rIds } },
      });

      // Hapus antrean terkait
      await prisma.antrean.deleteMany({
        where: { riwayat_pendaftaran_id: { in: rIds } },
      });

      // Hapus alokasi nomor antrean terkait
      await prisma.alokasi_nomor_antrean.deleteMany({
        where: { warga_id: testWargaId },
      });

      // Hapus riwayat pendaftaran
      await prisma.riwayat_pendaftaran.deleteMany({
        where: { id: { in: rIds } },
      });

      // Hapus master warga
      await prisma.master_warga.deleteMany({
        where: { id: testWargaId },
      });

      // Verifikasi pembersihan
      const remainingWarga = await prisma.master_warga.findUnique({
        where: { id: testWargaId },
      });
      assert.equal(remainingWarga, null, "Data warga uji harus sudah bersih dari database pengujian");

      const remainingQueue = await prisma.antrean.findUnique({
        where: { id: testQueueId },
      });
      assert.equal(remainingQueue, null, "Data antrean uji harus sudah bersih dari database pengujian");
    }
  });
});
