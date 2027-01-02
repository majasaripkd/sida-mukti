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
 * Phase: Reset Harian, Arsip Pendaftaran, dan Rekam Jejak Operasional Harian
 *
 * Source of Truth:
 * - _Spesifik/Pendaftaran_Riwayat_Pendaftaran.md:
 *   - §2.2 Reset Harian dan Perpindahan Status (00.00: Menunggu -> Dilewati, 02.00: Fallback)
 *   - §5.1 Rekam Jejak Operasional Harian
 *   - §6.1 Tab Arsip Pendaftaran (data hari-hari sebelumnya: tanggal_pendaftaran < operationalDate)
 *   - §7.1.1 Reset 00.00: Menunggu -> Dilewati, waktu_dilewati terisi
 *   - §7.1.2 Reset 00.00: Dipanggil/Sedang Diperiksa dikecualikan dari force-reset
 *   - §7.2 Fallback 02.00: Dipanggil/Sedang Diperiksa -> Dilewati jika melewati batas waktu
 *   - §8.1 Pencarian Arsip (nomor antrean, nama, NIK)
 *   - §8.2 Filter Interaktif Arsip (rentang tanggal, sasaran individu, status akhir: Selesai / Dilewati)
 *   - §8.3 Dependency Filter Sasaran: wajib menggunakan snapshot riwayat_pendaftaran.sasaran_saat_daftar
 *   - §9.1 Card View Arsip: 5 field utama (Tanggal, NIK, Nama, Sasaran Saat Daftar, Waktu Selesai/Dilewati)
 *   - §9.2 Field Lengkap Arsip (Tanggal, Nomor Antrean, NIK, Nama, Sasaran, Status Akhir, Waktu)
 *   - §9.3 Logika Field Waktu (Selesai -> waktu_selesai, Dilewati -> waktu_dilewati)
 *   - §9.4 Tombol Lihat (pojok kanan bawah, tanpa tombol cetak/panggil ulang)
 *
 * Global References:
 * - _Global/02.md: §10.5, §10.6, §10.8, §10.9, §16.2, §17.1, §17.2
 * - _Global/04.md: §9.5, §9.7, §24.7
 */
test("Tab Arsip Pendaftaran, Reset Harian & Fallback (§2.2, §5.1, §6, §7, §8, §9) Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getOperationalDate,
    resetExpiredWaitingQueues,
    fallbackExpiredActiveQueues,
    getRegistrationArchiveQueues,
  } = await import("../src/server/queue");

  const timestamp = Date.now();
  const testNik1 = `3273${String(timestamp).slice(-12)}`;
  const testNik2 = `9973${String(timestamp).slice(-12)}`; // NIK Sementara
  const testNoKk = `3273010101${String(timestamp).slice(-6)}`;

  let warga1Id: number;
  let warga2Id: number;
  let oldRegId1: number;
  let oldRegId2: number;
  let oldRegId3: number;

  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const yesterdayDateOnly = new Date(yesterday.toISOString().split("T")[0] + "T00:00:00.000Z");
  const twoDaysAgoDateOnly = new Date(twoDaysAgo.toISOString().split("T")[0] + "T00:00:00.000Z");

  await t.test("Setup data pengujian warga dan riwayat pendaftaran lampau", async () => {
    // 1. Buat master warga untuk pengujian
    const w1 = await prisma.master_warga.create({
      data: {
        nama: `Warga Arsip Regular ${timestamp}`,
        nik: testNik1,
        no_kk: testNoKk,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("1995-05-10"),
        rt_rw: "01/04",
        status_keluarga: status_keluarga.ISTRI,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    warga1Id = w1.id;

    const w2 = await prisma.master_warga.create({
      data: {
        nama: `Warga Arsip Sementara ${timestamp}`,
        nik: testNik2,
        no_kk: testNoKk,
        jenis_kelamin: jenis_kelamin.LAKI_LAKI,
        tanggal_lahir: new Date("1970-08-20"),
        rt_rw: "01/04",
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    warga2Id = w2.id;

    // 2. Buat record riwayat_pendaftaran kemarin dengan status SELESAI
    const r1 = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: warga1Id,
        rt_rw_saat_daftar: "01/04",
        nomor_antrean: "A-801",
        sasaran_saat_daftar: "Ibu Hamil",
        status_antrean: status_antrean.SELESAI,
        tanggal_pendaftaran: yesterdayDateOnly,
        waktu_daftar: new Date(yesterday.getTime() - 2 * 60 * 60 * 1000),
        waktu_selesai: yesterday,
      },
    });
    oldRegId1 = r1.id;

    // 3. Buat record riwayat_pendaftaran kemarin dengan status DILEWATI
    const r2 = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: warga2Id,
        rt_rw_saat_daftar: "01/04",
        nomor_antrean: "B-802",
        sasaran_saat_daftar: "Dewasa",
        status_antrean: status_antrean.DILEWATI,
        tanggal_pendaftaran: yesterdayDateOnly,
        waktu_daftar: new Date(yesterday.getTime() - 3 * 60 * 60 * 1000),
        waktu_dilewati: yesterday,
      },
    });
    oldRegId2 = r2.id;

    // 4. Buat record riwayat_pendaftaran 2 hari lalu dengan status SELESAI dan sasaran Lansia
    const r3 = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: warga2Id,
        rt_rw_saat_daftar: "01/04",
        nomor_antrean: "B-803",
        sasaran_saat_daftar: "Lansia",
        status_antrean: status_antrean.SELESAI,
        tanggal_pendaftaran: twoDaysAgoDateOnly,
        waktu_daftar: new Date(twoDaysAgo.getTime() - 2 * 60 * 60 * 1000),
        waktu_selesai: twoDaysAgo,
      },
    });
    oldRegId3 = r3.id;

    assert.ok(oldRegId1);
    assert.ok(oldRegId2);
    assert.ok(oldRegId3);
  });

  await t.test("§6.1 & §8.2: getRegistrationArchiveQueues hanya memuat data hari-hari sebelumnya dan status SELESAI/DILEWATI", async () => {
    const operationalDate = getOperationalDate();
    const archives = await getRegistrationArchiveQueues({
      search: String(timestamp),
      periode: "SEMUA",
    });

    assert.ok(archives.length >= 3, "Harus menemukan minimal 3 record arsip yang dibuat");
    for (const item of archives) {
      assert.ok(
        item.status === "SELESAI" || item.status === "DILEWATI",
        `Status arsip harus SELESAI atau DILEWATI, dapat: ${item.status}`
      );
      assert.ok(item.tanggalDaftar, "Harus memiliki tanggalDaftar");
      const itemDate = new Date(`${item.tanggalDaftar}T00:00:00.000Z`);
      assert.ok(
        itemDate < operationalDate,
        `tanggal_pendaftaran (${item.tanggalDaftar}) harus sebelum hari operasional (${operationalDate.toISOString().split("T")[0]})`
      );
    }
  });

  await t.test("§8.2: Filter rentang tanggal pada getRegistrationArchiveQueues", async () => {
    // Filter hanya dua hari lalu
    const archivesTwoDaysAgo = await getRegistrationArchiveQueues({
      search: String(timestamp),
      tanggalDari: twoDaysAgoDateOnly,
      tanggalSampai: twoDaysAgoDateOnly,
    });

    assert.equal(archivesTwoDaysAgo.length, 1, "Harus menemukan tepat 1 record pada tanggal 2 hari lalu");
    assert.equal(archivesTwoDaysAgo[0]?.receiptNumber, "B-803");

    // Filter kemarin
    const archivesYesterday = await getRegistrationArchiveQueues({
      search: String(timestamp),
      tanggalDari: yesterdayDateOnly,
      tanggalSampai: yesterdayDateOnly,
    });

    assert.equal(archivesYesterday.length, 2, "Harus menemukan 2 record kemarin");
  });

  await t.test("§8.3: Filter Sasaran Individu menggunakan snapshot sasaran_saat_daftar", async () => {
    const archivesIbuHamil = await getRegistrationArchiveQueues({
      search: String(timestamp),
      sasaran: "Ibu Hamil",
      periode: "SEMUA",
    });

    assert.equal(archivesIbuHamil.length, 1, "Harus menemukan 1 record dengan sasaran Ibu Hamil");
    assert.equal(archivesIbuHamil[0]?.receiptNumber, "A-801");
    assert.equal(archivesIbuHamil[0]?.sasaranIndividu, "Ibu Hamil");

    const archivesLansia = await getRegistrationArchiveQueues({
      search: String(timestamp),
      sasaran: "Lansia",
      periode: "SEMUA",
    });

    assert.equal(archivesLansia.length, 1, "Harus menemukan 1 record dengan sasaran Lansia");
    assert.equal(archivesLansia[0]?.receiptNumber, "B-803");
    assert.equal(archivesLansia[0]?.sasaranIndividu, "Lansia");
  });

  await t.test("§8.2: Filter Status Akhir (Selesai vs Dilewati)", async () => {
    const archivesSelesai = await getRegistrationArchiveQueues({
      search: String(timestamp),
      status: status_antrean.SELESAI,
      periode: "SEMUA",
    });

    assert.equal(archivesSelesai.length, 2, "Harus menemukan 2 record status SELESAI");
    for (const item of archivesSelesai) {
      assert.equal(item.status, "SELESAI");
    }

    const archivesDilewati = await getRegistrationArchiveQueues({
      search: String(timestamp),
      status: status_antrean.DILEWATI,
      periode: "SEMUA",
    });

    assert.equal(archivesDilewati.length, 1, "Harus menemukan 1 record status DILEWATI");
    assert.equal(archivesDilewati[0]?.receiptNumber, "B-802");
    assert.equal(archivesDilewati[0]?.status, "DILEWATI");
  });

  await t.test("§9.1, §9.2, §9.3: Kelengkapan 5 Field Utama Card View & Field Lengkap Rincian Arsip", async () => {
    const archives = await getRegistrationArchiveQueues({
      search: String(timestamp),
      periode: "SEMUA",
    });

    const itemSelesai = archives.find((a) => a.receiptNumber === "A-801");
    assert.ok(itemSelesai, "Harus menemukan item A-801");
    // 5 Field Utama Tampilan Depan (§9.1):
    // 1. Tanggal Pendaftaran
    assert.ok(itemSelesai.tanggalDaftar, "Field 1: Tanggal pendaftaran harus ada");
    // 2. NIK
    assert.equal(itemSelesai.nik, testNik1, "Field 2: NIK harus sesuai");
    // 3. Nama
    assert.ok(itemSelesai.residentName?.includes("Warga Arsip Regular"), "Field 3: Nama harus sesuai");
    // 4. Sasaran Saat Daftar (Snapshot)
    assert.equal(itemSelesai.sasaranIndividu, "Ibu Hamil", "Field 4: Sasaran saat daftar harus snapshot");
    // 5. Waktu Selesai/Dilewati (§9.3)
    assert.ok(itemSelesai.waktuSelesai, "Field 5: Waktu selesai harus ada untuk status SELESAI");

    const itemDilewati = archives.find((a) => a.receiptNumber === "B-802");
    assert.ok(itemDilewati, "Harus menemukan item B-802");
    assert.ok(itemDilewati.waktuDilewati, "Field 5: Waktu dilewati harus ada untuk status DILEWATI");
  });

  await t.test("§8.1 & _Global/03.md §6.1: Partial search berdasarkan no_kk dan ketersediaan field noKk", async () => {
    // Partial search menggunakan 6 digit akhir no_kk unik
    const partialKk = testNoKk.slice(-6);
    const archivesByKk = await getRegistrationArchiveQueues({
      search: partialKk,
      periode: "SEMUA",
    });

    assert.ok(archivesByKk.length >= 3, "Harus menemukan minimal 3 record arsip berdasarkan partial search no_kk");
    for (const item of archivesByKk) {
      assert.equal(item.noKk, testNoKk, "Field noKk harus terisi sesuai data master_warga");
    }
  });

  await t.test("§2.2 & §7.1.1: Reset Harian pada 00.00 mereset MENUNGGU -> DILEWATI dan mengisi waktu_dilewati", async () => {
    // Buat antrean MENUNGGU kemarin (seolah hari berganti)
    const oldQueueAllocation = await prisma.antrean.create({
      data: {
        nomor_antrean: 890,
        kategori: "KLUSTER_2",
        status: status_antrean.MENUNGGU,
        tanggal_operasional: yesterdayDateOnly,
      },
    });

    const oldWaitingReg = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: warga1Id,
        rt_rw_saat_daftar: "01/04",
        nomor_antrean: "A-890",
        sasaran_saat_daftar: "Ibu Hamil",
        status_antrean: status_antrean.MENUNGGU,
        tanggal_pendaftaran: yesterdayDateOnly,
        waktu_daftar: yesterday,
      },
    });

    await prisma.antrean.update({
      where: { id: oldQueueAllocation.id },
      data: { riwayat_pendaftaran_id: oldWaitingReg.id },
    });

    // Jalankan reset harian
    const updatedCount = await resetExpiredWaitingQueues();
    assert.ok(updatedCount >= 1, "Reset harian harus memperbarui minimal 1 antrean yang kedaluwarsa");

    // Verifikasi status antrean di antrean dan riwayat_pendaftaran berubah jadi DILEWATI
    const checkedQueue = await prisma.antrean.findUnique({
      where: { id: oldQueueAllocation.id },
    });
    assert.equal(checkedQueue?.status, status_antrean.DILEWATI, "Status antrean harus menjadi DILEWATI");

    const checkedReg = await prisma.riwayat_pendaftaran.findUnique({
      where: { id: oldWaitingReg.id },
    });
    assert.equal(checkedReg?.status_antrean, status_antrean.DILEWATI, "Status riwayat pendaftaran harus menjadi DILEWATI");
    assert.ok(checkedReg?.waktu_dilewati, "waktu_dilewati harus terisi saat reset");
  });

  await t.test("§7.1.2: Antrean berstatus DIPANGGIL atau SEDANG_DIPERIKSA tidak di-force reset pada 00.00", async () => {
    // Buat antrean DIPANGGIL kemarin
    const activeQueueAllocation = await prisma.antrean.create({
      data: {
        nomor_antrean: 891,
        kategori: "KLUSTER_2",
        status: status_antrean.DIPANGGIL,
        tanggal_operasional: yesterdayDateOnly,
        dipanggil_pada: yesterday,
      },
    });

    // Jalankan reset harian (00.00)
    await resetExpiredWaitingQueues();

    // Antrean DIPANGGIL TIDAK boleh berubah pada reset 00.00
    const checkedActive = await prisma.antrean.findUnique({
      where: { id: activeQueueAllocation.id },
    });
    assert.equal(
      checkedActive?.status,
      status_antrean.DIPANGGIL,
      "Antrean DIPANGGIL tidak boleh di-reset pada 00.00"
    );

    // Sekarang uji fallback 02.00 (§7.2):
    const fallbackCount = await fallbackExpiredActiveQueues();
    assert.ok(fallbackCount >= 1, "Fallback 02.00 harus memproses antrean aktif yang menggantung");

    const checkedAfterFallback = await prisma.antrean.findUnique({
      where: { id: activeQueueAllocation.id },
    });
    assert.equal(
      checkedAfterFallback?.status,
      status_antrean.DILEWATI,
      "Antrean DIPANGGIL harus diubah menjadi DILEWATI oleh fallback 02.00"
    );

    // Cleanup data pengujian
    await prisma.antrean.deleteMany({
      where: { id: { in: [activeQueueAllocation.id] } },
    });
  });

  await t.test("Cleanup data pengujian", async () => {
    await prisma.antrean.deleteMany({
      where: { nomor_antrean: { in: [890, 891] } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { id: { in: [oldRegId1, oldRegId2, oldRegId3] } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { nomor_antrean: { in: ["A-890", "A-801", "B-802", "B-803"] } },
    });
    await prisma.master_warga.deleteMany({
      where: { id: { in: [warga1Id, warga2Id] } },
    });
  });
});
