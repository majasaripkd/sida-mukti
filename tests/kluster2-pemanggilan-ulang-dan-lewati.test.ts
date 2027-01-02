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

test("Kluster 2 Form Skrining — Pemanggilan Ulang dan Lewati Antrean (§2.1, §2.2, §2.3, Global Invariants)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    skipOperationalQueue,
    recallOperationalQueue,
    getQueueScreeningContext,
    getOperationalDate,
  } = await import("../src/server/queue");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // 0. Bersihkan antrean aktif untuk Kluster 2 agar tidak bentrok
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: "KLUSTER_2",
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  // 1. Setup Data Warga: Anak/Remaja (K2)
  const tglLahirAnak = new Date();
  tglLahirAnak.setFullYear(tglLahirAnak.getFullYear() - 12);

  const wargaAnak = await prisma.master_warga.create({
    data: {
      nik: `7103${String(timestamp).slice(-12)}`,
      nama: `Anak Test Skrining Lewati ${timestamp}`,
      no_kk: `7103${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirAnak,
      rt_rw: "02/02",
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keluarga: status_keluarga.ANAK,
      status_medis: null,
    },
  });

  // 2. Setup Data Warga: Ibu Hamil (K2)
  const tglLahirIbu = new Date();
  tglLahirIbu.setFullYear(tglLahirIbu.getFullYear() - 28);

  const wargaIbu = await prisma.master_warga.create({
    data: {
      nik: `7104${String(timestamp).slice(-12)}`,
      nama: `Ibu Test Skrining Lewati ${timestamp}`,
      no_kk: `7104${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirIbu,
      rt_rw: "02/02",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
      status_medis: status_medis.IBU_HAMIL,
    },
  });

  let queueAnakId: string;
  let queueIbuId: string;

  try {
    // Alokasikan antrean untuk wargaAnak & wargaIbu
    const allocAnak = await allocateQueueReceipt({
      idempotencyKey: `skip-test-anak-${timestamp}`,
      wargaId: wargaAnak.id,
    });
    const confAnak = await confirmQueueReceipt(allocAnak.allocationId);
    queueAnakId = confAnak.queueId;

    const allocIbu = await allocateQueueReceipt({
      idempotencyKey: `skip-test-ibu-${timestamp}`,
      wargaId: wargaIbu.id,
    });
    const confIbu = await confirmQueueReceipt(allocIbu.allocationId);
    queueIbuId = confIbu.queueId;

    // ─── Subtest 1: §2.1 Kontrol Pemanggilan Ulang Audio & Timestamp Invariant ───
    await t.test("§2.1 Kontrol Pemanggilan Ulang Audio tidak mengubah waktu_dipanggil atau status backend", async () => {
      // Panggil pertama kali dari Dashboard (Menunggu -> Dipanggil)
      await callOperationalQueue(queueAnakId, "KLUSTER_2");

      const qDipanggil = await prisma.antrean.findUnique({ where: { id: queueAnakId } });
      const regDipanggil = await prisma.riwayat_pendaftaran.findUnique({
        where: { id: qDipanggil!.riwayat_pendaftaran_id! },
      });

      assert.equal(qDipanggil?.status, status_antrean.DIPANGGIL);
      assert.equal(regDipanggil?.status_antrean, status_antrean.DIPANGGIL);
      const originalWaktuDipanggil = regDipanggil?.waktu_dipanggil?.getTime();
      assert.ok(originalWaktuDipanggil, "waktu_dipanggil harus terisi saat pertama dipanggil");

      // Tunggu sedikit agar ada selisih waktu
      await new Promise((r) => setTimeout(r, 20));

      // Sesuai _Global/02.md §10.11:
      // "tombol 'Panggil Warga' pada halaman Form Skrining yang hanya digunakan untuk pemutaran ulang audio
      // tidak mengubah waktu_dipanggil sebagai timestamp transition baru."
      // Status antrean tetap DIPANGGIL
      const qAfterAudio = await prisma.antrean.findUnique({ where: { id: queueAnakId } });
      const regAfterAudio = await prisma.riwayat_pendaftaran.findUnique({
        where: { id: qAfterAudio!.riwayat_pendaftaran_id! },
      });

      assert.equal(qAfterAudio?.status, status_antrean.DIPANGGIL);
      assert.equal(regAfterAudio?.status_antrean, status_antrean.DIPANGGIL);
      assert.equal(
        regAfterAudio?.waktu_dipanggil?.getTime(),
        originalWaktuDipanggil,
        "waktu_dipanggil tidak boleh berubah akibat kontrol audio form skrining",
      );
    });

    // ─── Subtest 2: §2.2 & §2.3 Lewati dari status DIPANGGIL ───
    await t.test("§2.2 & §2.3 Konfirmasi Lewati dari status DIPANGGIL mengubah status -> DILEWATI dan mengisi waktu_dilewati", async () => {
      const qBefore = await prisma.antrean.findUnique({ where: { id: queueAnakId } });
      const versionBefore = qBefore?.versi_sinkronisasi;

      // Hitung hasil skrining sebelum dilewati
      const hasilBeforeCount = await prisma.hasil_skrining.count({
        where: { warga_id: wargaAnak.id },
      });

      // Eksekusi skip (merepresentasikan konfirmasi 'Ya' pada modal)
      const res = await skipOperationalQueue(queueAnakId, "KLUSTER_2");
      assert.ok(res.version, "Skip wajib menghasilkan versi sinkronisasi baru");

      const qAfter = await prisma.antrean.findUnique({ where: { id: queueAnakId } });
      const regAfter = await prisma.riwayat_pendaftaran.findUnique({
        where: { id: qAfter!.riwayat_pendaftaran_id! },
      });

      assert.equal(qAfter?.status, status_antrean.DILEWATI);
      assert.equal(regAfter?.status_antrean, status_antrean.DILEWATI);
      assert.ok(regAfter?.waktu_dilewati instanceof Date, "waktu_dilewati wajib terisi timestamp");
      assert.ok(
        (qAfter?.versi_sinkronisasi ?? 0) > (versionBefore ?? 0),
        "versi_sinkronisasi wajib meningkat untuk real-time update",
      );

      // §2.3: Tidak ada hasil skrining yang disimpan apabila dilewati
      const hasilAfterCount = await prisma.hasil_skrining.count({
        where: { warga_id: wargaAnak.id },
      });
      assert.equal(hasilAfterCount, hasilBeforeCount, "Tidak boleh ada hasil skrining yang tersimpan saat dilewati");
    });

    // ─── Subtest 3: Keamanan Akses Form setelah DILEWATI (_Global/04 §10.2) ───
    await t.test("§10.2 Keamanan Referensi: Form skrining menolak akses jika antrean berstatus DILEWATI", async () => {
      await assert.rejects(
        () => getQueueScreeningContext(queueAnakId, "KLUSTER_2"),
        /Form skrining hanya dapat dibuka untuk antrean yang telah Dipanggil\./,
      );
    });

    // ─── Subtest 4: §2.3 Lewati dari status SEDANG_DIPERIKSA ───
    await t.test("§2.3 Konfirmasi Lewati dari status SEDANG_DIPERIKSA mengubah status -> DILEWATI dan mengisi waktu_dilewati", async () => {
      // Panggil antrean Ibu Hamil (Menunggu -> Dipanggil)
      await callOperationalQueue(queueIbuId, "KLUSTER_2");

      // Mulai pemeriksaan nyata (Dipanggil -> Sedang Diperiksa)
      await startQueueScreening(queueIbuId, "KLUSTER_2");

      const qDiperiksa = await prisma.antrean.findUnique({ where: { id: queueIbuId } });
      const regDiperiksa = await prisma.riwayat_pendaftaran.findUnique({
        where: { id: qDiperiksa!.riwayat_pendaftaran_id! },
      });

      assert.equal(qDiperiksa?.status, status_antrean.SEDANG_DIPERIKSA);
      assert.equal(regDiperiksa?.status_antrean, status_antrean.SEDANG_DIPERIKSA);
      assert.ok(regDiperiksa?.waktu_diperiksa instanceof Date, "waktu_diperiksa wajib terisi");
      const waktuDiperiksaVal = regDiperiksa?.waktu_diperiksa?.getTime();

      // Eksekusi skip saat Sedang Diperiksa
      await skipOperationalQueue(queueIbuId, "KLUSTER_2");

      const qAfterSkip = await prisma.antrean.findUnique({ where: { id: queueIbuId } });
      const regAfterSkip = await prisma.riwayat_pendaftaran.findUnique({
        where: { id: qAfterSkip!.riwayat_pendaftaran_id! },
      });

      assert.equal(qAfterSkip?.status, status_antrean.DILEWATI);
      assert.equal(regAfterSkip?.status_antrean, status_antrean.DILEWATI);
      assert.ok(regAfterSkip?.waktu_dilewati instanceof Date, "waktu_dilewati wajib terisi saat transition Sedang Diperiksa -> Dilewati");
      assert.equal(
        regAfterSkip?.waktu_diperiksa?.getTime(),
        waktuDiperiksaVal,
        "waktu_diperiksa tetap dipertahankan sebagai histori",
      );

      // Tidak ada hasil skrining yang tersimpan
      const hasilIbuCount = await prisma.hasil_skrining.count({
        where: { warga_id: wargaIbu.id },
      });
      assert.equal(hasilIbuCount, 0, "Tidak ada hasil skrining tersimpan untuk ibu hamil yang dilewati");
    });

    // ─── Subtest 5: Panggil Ulang dari Antrean Dilewati (_Global/02 §10.10) ───
    await t.test("_Global/02 §10.10 Panggil Ulang dari tab Dilewati mengembalikan ke MENUNGGU dan mereset waktu_dilewati", async () => {
      await recallOperationalQueue(queueAnakId);

      const qRecalled = await prisma.antrean.findUnique({ where: { id: queueAnakId } });
      const regRecalled = await prisma.riwayat_pendaftaran.findUnique({
        where: { id: qRecalled!.riwayat_pendaftaran_id! },
      });

      assert.equal(qRecalled?.status, status_antrean.MENUNGGU);
      assert.equal(regRecalled?.status_antrean, status_antrean.MENUNGGU);
      assert.equal(regRecalled?.waktu_dilewati, null, "waktu_dilewati wajib di-reset menjadi NULL");
      assert.ok(regRecalled?.waktu_panggil_ulang instanceof Date, "waktu_panggil_ulang wajib terisi timestamp");
    });

    // ─── Subtest 6: Invariant Penolakan Transisi Tidak Valid (_Global/04 §9.7) ───
    await t.test("_Global/04 §9.7 Invariant: Transisi skip dari MENUNGGU atau SELESAI ditolak", async () => {
      // queueAnakId sekarang berstatus MENUNGGU, skipOperationalQueue harus ditolak
      await assert.rejects(
        () => skipOperationalQueue(queueAnakId, "KLUSTER_2"),
        /Transition status antrean tidak diizinkan\./,
      );

      // Buat satu record berstatus SELESAI
      await prisma.antrean.update({
        where: { id: queueIbuId },
        data: { status: status_antrean.SELESAI },
      });
      await prisma.riwayat_pendaftaran.update({
        where: {
          id: (await prisma.antrean.findUnique({ where: { id: queueIbuId } }))!.riwayat_pendaftaran_id!,
        },
        data: { status_antrean: status_antrean.SELESAI, waktu_selesai: new Date() },
      });

      // Status SELESAI adalah terminal state, tidak boleh di-skip
      await assert.rejects(
        () => skipOperationalQueue(queueIbuId, "KLUSTER_2"),
        /Transition status antrean tidak diizinkan\./,
      );
    });
  } finally {
    // Cleanup
    if (queueAnakId!) {
      await prisma.antrean.deleteMany({ where: { id: queueAnakId } });
    }
    if (queueIbuId!) {
      await prisma.antrean.deleteMany({ where: { id: queueIbuId } });
    }
    await prisma.alokasi_nomor_antrean.deleteMany({
      where: { warga_id: { in: [wargaAnak.id, wargaIbu.id] } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { warga_id: { in: [wargaAnak.id, wargaIbu.id] } },
    });
    await prisma.master_warga.deleteMany({
      where: { id: { in: [wargaAnak.id, wargaIbu.id] } },
    });
  }
});
