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

test("Kluster 2 Form Skrining — Pemanggilan Warga dan Inisialisasi Form Skrining (§1.1, §1.2, §1.3, §1.4)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    getQueueScreeningContext,
    getOperationalDate,
  } = await import("../src/server/queue");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // 0. Cleanup active queues for Kluster 2 to allow callOperationalQueue
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: "KLUSTER_2",
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  // 1. Setup Test Warga: Bayi (Sasaran K2)
  const tglLahirBayi = new Date();
  tglLahirBayi.setMonth(tglLahirBayi.getMonth() - 6);

  const wargaBayi = await prisma.master_warga.create({
    data: {
      nik: `7101${String(timestamp).slice(-12)}`,
      nama: `Bayi Test Inisialisasi ${timestamp}`,
      no_kk: `7101${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirBayi,
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keluarga: status_keluarga.ANAK,
      status_medis: null,
    },
  });

  // 2. Setup Test Warga: Ibu Hamil (Sasaran K2)
  const tglLahirIbuHamil = new Date();
  tglLahirIbuHamil.setFullYear(tglLahirIbuHamil.getFullYear() - 25);

  const wargaIbuHamil = await prisma.master_warga.create({
    data: {
      nik: `7102${String(timestamp).slice(-12)}`,
      nama: `Ibu Hamil Test Inisialisasi ${timestamp}`,
      no_kk: `7102${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirIbuHamil,
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
      status_medis: status_medis.IBU_HAMIL,
    },
  });

  let queueBayiId: string;
  let queueIbuHamilId: string;

  try {
    // 3. Register queue for Bayi
    const allocBayi = await allocateQueueReceipt({
      idempotencyKey: `init-test-bayi-${timestamp}`,
      wargaId: wargaBayi.id,
    });
    const confBayi = await confirmQueueReceipt(allocBayi.allocationId);
    queueBayiId = confBayi.queueId;

    // Register queue for Ibu Hamil
    const allocIbu = await allocateQueueReceipt({
      idempotencyKey: `init-test-ibu-${timestamp}`,
      wargaId: wargaIbuHamil.id,
    });
    const confIbu = await confirmQueueReceipt(allocIbu.allocationId);
    queueIbuHamilId = confIbu.queueId;

    // Subtest 1: Before "Panggil Warga", status is MENUNGGU and opening form throws
    await t.test("Status antrean sebelum dipanggil adalah MENUNGGU dan tidak dapat membuka form", async () => {
      const q = await prisma.antrean.findUnique({ where: { id: queueBayiId } });
      assert.equal(q?.status, status_antrean.MENUNGGU);

      await assert.rejects(
        () => getQueueScreeningContext(queueBayiId, "KLUSTER_2"),
        /Form skrining hanya dapat dibuka untuk antrean yang telah Dipanggil\./,
      );
    });

    // Subtest 2 (§1.1): Panggil Warga triggers status -> DIPANGGIL and sets waktu_dipanggil
    await t.test("§1.1 Trigger Panggil Warga mengubah status menjadi DIPANGGIL & mengisi waktu_dipanggil", async () => {
      await callOperationalQueue(queueBayiId, "KLUSTER_2");

      const q = await prisma.antrean.findUnique({ where: { id: queueBayiId } });
      assert.equal(q?.status, status_antrean.DIPANGGIL);

      const reg = await prisma.riwayat_pendaftaran.findUnique({
        where: { id: q!.riwayat_pendaftaran_id! },
      });
      assert.equal(reg?.status_antrean, status_antrean.DIPANGGIL);
      assert.ok(reg?.waktu_dipanggil instanceof Date, "waktu_dipanggil wajib terisi");
    });

    // Subtest 3 (§1.1 & §1.3): Opening form retrieves screening context with eligible form and integrated nomorAntrean
    await t.test("§1.1 & §1.3 Inisialisasi context form menyertakan nomorAntrean dan Jenis Form eligible", async () => {
      const context = await getQueueScreeningContext(queueBayiId, "KLUSTER_2");

      // §1.3: nomorAntrean harus terisi secara terintegrasi
      assert.ok(context.nomorAntrean, "nomorAntrean wajib ada pada context");
      assert.match(context.nomorAntrean, /^A-\d{3}$/, "nomorAntrean harus berformat A-001");

      // §1.1: Jenis Form eligible sesuai Sasaran Individu Bayi
      assert.equal(context.sasaranIndividu, "Bayi");
      assert.ok(
        context.forms.some((f) => f.jenisForm === "Form Bayi/Balita/Apras"),
        "Sasaran Bayi wajib membuka Form Bayi/Balita/Apras",
      );

      // §1.2: Membuka form tidak mengubah status antrean (tetap DIPANGGIL)
      const qAfterContext = await prisma.antrean.findUnique({ where: { id: queueBayiId } });
      assert.equal(qAfterContext?.status, status_antrean.DIPANGGIL);
    });

    // Subtest 4 (§1.2): Status antrean baru berubah menjadi SEDANG_DIPERIKSA saat input nyata
    await t.test("§1.2 Input nyata memicu startQueueScreening -> SEDANG_DIPERIKSA & waktu_diperiksa", async () => {
      await startQueueScreening(queueBayiId, "KLUSTER_2");

      const q = await prisma.antrean.findUnique({ where: { id: queueBayiId } });
      assert.equal(q?.status, status_antrean.SEDANG_DIPERIKSA);

      const reg = await prisma.riwayat_pendaftaran.findUnique({
        where: { id: q!.riwayat_pendaftaran_id! },
      });
      assert.equal(reg?.status_antrean, status_antrean.SEDANG_DIPERIKSA);
      assert.ok(reg?.waktu_diperiksa instanceof Date, "waktu_diperiksa wajib terisi");

      // Setelah SEDANG_DIPERIKSA, getQueueScreeningContext tetap dapat dibuka
      const contextDiperiksa = await getQueueScreeningContext(queueBayiId, "KLUSTER_2");
      assert.equal(contextDiperiksa.status, "SEDANG_DIPERIKSA");
    });

    // Subtest 5 (§1.1): Otoritas Meja Kluster 2 & Eligibility Ibu Hamil
    await t.test("§1.1 Sasaran Ibu Hamil membuka Form Ibu Hamil dengan nomorAntrean yang valid", async () => {
      // Selesaikan atau lewati antrean bayi agar antrean aktif tidak bentrok
      await prisma.antrean.update({
        where: { id: queueBayiId },
        data: { status: status_antrean.SELESAI },
      });
      await prisma.riwayat_pendaftaran.update({
        where: {
          id: (await prisma.antrean.findUnique({ where: { id: queueBayiId } }))!.riwayat_pendaftaran_id!,
        },
        data: { status_antrean: status_antrean.SELESAI, waktu_selesai: new Date() },
      });

      // Panggil antrean Ibu Hamil
      await callOperationalQueue(queueIbuHamilId, "KLUSTER_2");
      const contextIbu = await getQueueScreeningContext(queueIbuHamilId, "KLUSTER_2");

      assert.equal(contextIbu.sasaranIndividu, "Ibu Hamil");
      assert.ok(contextIbu.nomorAntrean.startsWith("A-"));
      assert.ok(
        contextIbu.forms.some((f) => f.jenisForm === "Form Ibu Hamil"),
        "Sasaran Ibu Hamil wajib membuka Form Ibu Hamil",
      );
    });
  } finally {
    // Cleanup
    if (queueBayiId!) {
      await prisma.antrean.deleteMany({ where: { id: queueBayiId } });
    }
    if (queueIbuHamilId!) {
      await prisma.antrean.deleteMany({ where: { id: queueIbuHamilId } });
    }
    await prisma.alokasi_nomor_antrean.deleteMany({
      where: { warga_id: { in: [wargaBayi.id, wargaIbuHamil.id] } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { warga_id: { in: [wargaBayi.id, wargaIbuHamil.id] } },
    });
    await prisma.master_warga.deleteMany({
      where: { id: { in: [wargaBayi.id, wargaIbuHamil.id] } },
    });
  }
});
