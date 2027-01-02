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
import type { QueueDeskEntry } from "../src/server/data";

/**
 * Test Suite — Modul Meja Pendaftaran: Menu Riwayat Pendaftaran
 * Verifikasi Presisi Filter Tab Arsip Pendaftaran (Backend & Client-Side Safeguard)
 *
 * Sesuai Dokumen Spesifik Menu Riwayat Pendaftaran:
 * - §6.1 Tab Arsip Pendaftaran (data hari-hari sebelumnya: tanggal_pendaftaran < operationalDate)
 * - §8.2 Filter Rentang Tanggal & Status Akhir (SELESAI / DILEWATI)
 * - §8.3 Filter Sasaran Individu menggunakan snapshot riwayat_pendaftaran.sasaran_saat_daftar
 * - Client-side safeguard filtering untuk mencegah kebocoran data mentah
 */
test("Presisi Filter Tab Arsip Pendaftaran (Backend & Safeguard Client)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getOperationalDate,
    getRegistrationArchiveQueues,
  } = await import("../src/server/queue");
  const { filterArsipClientSafeguard } = await import(
    "../src/components/pendaftaran/riwayat-pendaftaran-container"
  );

  // ===========================================================================
  // BAGIAN 1: PENGUJIAN LOGIKA PENYARINGAN SISI KLIEN (filterArsipClientSafeguard)
  // ===========================================================================
  await t.test("Penyaringan Safeguard Client-Side di Memori Browser", async (st) => {
    // Dataset simulasi berisi data campuran (79 data arsip tiruan)
    const mockArchiveDataset: QueueDeskEntry[] = [
      {
        id: "rp-1",
        category: "KLUSTER_2",
        registrationId: 1,
        queueNumber: 1,
        receiptNumber: "A-001",
        residentName: "Bayi Siti",
        sasaranIndividu: "Bayi",
        status: "SELESAI",
        tanggalDaftar: "2026-11-01",
        waktuDaftar: "2026-11-01T08:00:00.000Z",
        waktuSelesai: "2026-11-01T08:30:00.000Z",
        nik: "3273010101010001",
        noKk: "3273010101990001",
      },
      {
        id: "rp-2",
        category: "KLUSTER_2",
        registrationId: 2,
        queueNumber: 2,
        receiptNumber: "A-002",
        residentName: "Bayi Budi",
        sasaranIndividu: "Bayi",
        status: "DILEWATI",
        tanggalDaftar: "2026-11-01",
        waktuDaftar: "2026-11-01T08:15:00.000Z",
        waktuDilewati: "2026-11-01T09:00:00.000Z",
        nik: "3273010101010002",
        noKk: "3273010101990002",
      },
      {
        id: "rp-3",
        category: "KLUSTER_2",
        registrationId: 3,
        queueNumber: 3,
        receiptNumber: "A-003",
        residentName: "Apras Andi",
        sasaranIndividu: "Apras",
        status: "SELESAI",
        tanggalDaftar: "2026-11-02",
        waktuDaftar: "2026-11-02T08:30:00.000Z",
        waktuSelesai: "2026-11-02T09:00:00.000Z",
        nik: "3273010101010003",
        noKk: "3273010101990003",
      },
      {
        id: "rp-4",
        category: "KLUSTER_3",
        registrationId: 4,
        queueNumber: 1,
        receiptNumber: "B-001",
        residentName: "Dewasa Joko",
        sasaranIndividu: "Dewasa",
        status: "SELESAI",
        tanggalDaftar: "2026-11-02",
        waktuDaftar: "2026-11-02T08:45:00.000Z",
        waktuSelesai: "2026-11-02T09:15:00.000Z",
        nik: "3273010101010004",
        noKk: "3273010101990004",
      },
      {
        id: "rp-5",
        category: "KLUSTER_3",
        registrationId: 5,
        queueNumber: 2,
        receiptNumber: "B-002",
        residentName: "Lansia Slamet",
        sasaranIndividu: "Lansia",
        status: "DILEWATI",
        tanggalDaftar: "2026-11-03",
        waktuDaftar: "2026-11-03T09:00:00.000Z",
        waktuDilewati: "2026-11-03T09:45:00.000Z",
        nik: "3273010101010005",
        noKk: "3273010101990005",
      },
      {
        id: "rp-6",
        category: "KLUSTER_2",
        registrationId: 6,
        queueNumber: 4,
        receiptNumber: "A-004",
        residentName: "Anak Rani",
        sasaranIndividu: "Anak",
        status: "SELESAI",
        tanggalDaftar: "2026-11-03",
        waktuDaftar: "2026-11-03T09:30:00.000Z",
        waktuSelesai: "2026-11-03T10:00:00.000Z",
        nik: "3273010101010006",
        noKk: "3273010101990006",
      },
    ];

    await st.test("Filter Sasaran 'Bayi' hanya meloloskan sasaran Bayi tanpa sasaran lain / antrean B", () => {
      const result = filterArsipClientSafeguard(mockArchiveDataset, {
        sasaran: "Bayi",
      });

      assert.equal(result.length, 2, "Harus meloloskan tepat 2 data sasaran Bayi");
      for (const item of result) {
        assert.equal(item.sasaranIndividu, "Bayi");
        assert.ok(!item.receiptNumber.startsWith("B-"), "Antrean berkode B tidak boleh lolos saat filter Bayi");
        assert.notEqual(item.sasaranIndividu, "Dewasa");
        assert.notEqual(item.sasaranIndividu, "Lansia");
        assert.notEqual(item.sasaranIndividu, "Apras");
        assert.notEqual(item.sasaranIndividu, "Anak");
      }
    });

    await st.test("Filter Status 'SELESAI' hanya meloloskan status SELESAI", () => {
      const result = filterArsipClientSafeguard(mockArchiveDataset, {
        status: "SELESAI",
      });

      assert.equal(result.length, 4, "Harus meloloskan tepat 4 data status SELESAI");
      for (const item of result) {
        assert.equal(item.status, "SELESAI");
        assert.notEqual(item.status, "DILEWATI");
      }
    });

    await st.test("Filter Status 'DILEWATI' hanya meloloskan status DILEWATI", () => {
      const result = filterArsipClientSafeguard(mockArchiveDataset, {
        status: "DILEWATI",
      });

      assert.equal(result.length, 2, "Harus meloloskan tepat 2 data status DILEWATI");
      for (const item of result) {
        assert.equal(item.status, "DILEWATI");
        assert.notEqual(item.status, "SELESAI");
      }
    });

    await st.test("Kombinasi Filter Sasaran 'Bayi' dan Status 'SELESAI' menghasilkan data yang presisi absolut", () => {
      const result = filterArsipClientSafeguard(mockArchiveDataset, {
        sasaran: "Bayi",
        status: "SELESAI",
      });

      assert.equal(result.length, 1, "Hanya 1 data (Bayi Siti / A-001) yang harus lolos");
      assert.equal(result[0]!.id, "rp-1");
      assert.equal(result[0]!.sasaranIndividu, "Bayi");
      assert.equal(result[0]!.status, "SELESAI");
      assert.equal(result[0]!.receiptNumber, "A-001");
    });

    await st.test("Filter Rentang Tanggal pendaftaran berjalan secara akurat", () => {
      const result = filterArsipClientSafeguard(mockArchiveDataset, {
        tanggalDari: "2026-11-02",
        tanggalSampai: "2026-11-02",
      });

      assert.equal(result.length, 2, "Harus meloloskan 2 data tanggal 2026-11-02");
      for (const item of result) {
        assert.equal(item.tanggalDaftar, "2026-11-02");
      }
    });
  });

  // ===========================================================================
  // BAGIAN 2: PENGUJIAN QUERY BACKEND (getRegistrationArchiveQueues di Database)
  // ===========================================================================
  const uniqueTestTag = `filter-presisi-${Date.now()}`;
  let wargaBayiId: number;
  let wargaDewasaId: number;
  let wargaLansiaId: number;
  let wargaAprasId: number;

  const testRegistrationIds: number[] = [];

  const operationalDate = getOperationalDate();
  const pastDate1 = new Date(operationalDate.getTime() - 24 * 60 * 60 * 1000);
  const pastDate2 = new Date(operationalDate.getTime() - 48 * 60 * 60 * 1000);

  const pastDate1Only = new Date(pastDate1.toISOString().split("T")[0] + "T00:00:00.000Z");
  const pastDate2Only = new Date(pastDate2.toISOString().split("T")[0] + "T00:00:00.000Z");

  try {
    await t.test("Setup data pengujian di database laboratorium (sida_mukti_test)", async () => {
      // 1. Warga Bayi
      const w1 = await prisma.master_warga.create({
        data: {
          nama: `Bayi Test ${uniqueTestTag}`,
          nik: `3273${String(Date.now()).slice(-12)}`,
          no_kk: `327301${String(Date.now()).slice(-10)}`,
          jenis_kelamin: jenis_kelamin.PEREMPUAN,
          tanggal_lahir: new Date("2026-01-01"),
          rt_rw: "01/01",
          status_keluarga: status_keluarga.ANAK,
          status_pernikahan: status_pernikahan.BELUM_KAWIN,
          status_keaktifan_warga: status_keaktifan_warga.AKTIF,
        },
      });
      wargaBayiId = w1.id;

      // 2. Warga Apras
      const w2 = await prisma.master_warga.create({
        data: {
          nama: `Apras Test ${uniqueTestTag}`,
          nik: `3273${String(Date.now() + 1).slice(-12)}`,
          no_kk: `327301${String(Date.now()).slice(-10)}`,
          jenis_kelamin: jenis_kelamin.LAKI_LAKI,
          tanggal_lahir: new Date("2021-05-01"),
          rt_rw: "01/01",
          status_keluarga: status_keluarga.ANAK,
          status_pernikahan: status_pernikahan.BELUM_KAWIN,
          status_keaktifan_warga: status_keaktifan_warga.AKTIF,
        },
      });
      wargaAprasId = w2.id;

      // 3. Warga Dewasa
      const w3 = await prisma.master_warga.create({
        data: {
          nama: `Dewasa Test ${uniqueTestTag}`,
          nik: `3273${String(Date.now() + 2).slice(-12)}`,
          no_kk: `327301${String(Date.now()).slice(-10)}`,
          jenis_kelamin: jenis_kelamin.LAKI_LAKI,
          tanggal_lahir: new Date("1990-01-01"),
          rt_rw: "01/01",
          status_keluarga: status_keluarga.KEPALA_KELUARGA,
          status_pernikahan: status_pernikahan.KAWIN,
          status_keaktifan_warga: status_keaktifan_warga.AKTIF,
        },
      });
      wargaDewasaId = w3.id;

      // 4. Warga Lansia
      const w4 = await prisma.master_warga.create({
        data: {
          nama: `Lansia Test ${uniqueTestTag}`,
          nik: `3273${String(Date.now() + 3).slice(-12)}`,
          no_kk: `327301${String(Date.now()).slice(-10)}`,
          jenis_kelamin: jenis_kelamin.PEREMPUAN,
          tanggal_lahir: new Date("1955-01-01"),
          rt_rw: "01/01",
          status_keluarga: status_keluarga.ISTRI,
          status_pernikahan: status_pernikahan.KAWIN,
          status_keaktifan_warga: status_keaktifan_warga.AKTIF,
        },
      });
      wargaLansiaId = w4.id;

      // Buat record lampau:
      // Record 1: Bayi, SELESAI, A-971
      const r1 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaBayiId,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: "A-971",
          sasaran_saat_daftar: "Bayi",
          status_antrean: status_antrean.SELESAI,
          tanggal_pendaftaran: pastDate1Only,
          waktu_daftar: new Date(pastDate1.getTime() - 2 * 60 * 60 * 1000),
          waktu_selesai: pastDate1,
        },
      });
      testRegistrationIds.push(r1.id);

      // Record 2: Bayi, DILEWATI, A-972
      const r2 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaBayiId,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: "A-972",
          sasaran_saat_daftar: "Bayi",
          status_antrean: status_antrean.DILEWATI,
          tanggal_pendaftaran: pastDate1Only,
          waktu_daftar: new Date(pastDate1.getTime() - 1 * 60 * 60 * 1000),
          waktu_dilewati: pastDate1,
        },
      });
      testRegistrationIds.push(r2.id);

      // Record 3: Apras, SELESAI, A-973
      const r3 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaAprasId,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: "A-973",
          sasaran_saat_daftar: "Apras",
          status_antrean: status_antrean.SELESAI,
          tanggal_pendaftaran: pastDate1Only,
          waktu_daftar: new Date(pastDate1.getTime() - 3 * 60 * 60 * 1000),
          waktu_selesai: pastDate1,
        },
      });
      testRegistrationIds.push(r3.id);

      // Record 4: Dewasa, SELESAI, B-974
      const r4 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaDewasaId,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: "B-974",
          sasaran_saat_daftar: "Dewasa",
          status_antrean: status_antrean.SELESAI,
          tanggal_pendaftaran: pastDate2Only,
          waktu_daftar: new Date(pastDate2.getTime() - 2 * 60 * 60 * 1000),
          waktu_selesai: pastDate2,
        },
      });
      testRegistrationIds.push(r4.id);

      // Record 5: Lansia, DILEWATI, B-975
      const r5 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaLansiaId,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: "B-975",
          sasaran_saat_daftar: "Lansia",
          status_antrean: status_antrean.DILEWATI,
          tanggal_pendaftaran: pastDate2Only,
          waktu_daftar: new Date(pastDate2.getTime() - 1 * 60 * 60 * 1000),
          waktu_dilewati: pastDate2,
        },
      });
      testRegistrationIds.push(r5.id);

      assert.equal(testRegistrationIds.length, 5);
    });

    await t.test("Backend: Filter Sasaran 'Bayi' pada database hanya mengambil data Bayi", async () => {
      const archives = await getRegistrationArchiveQueues({
        sasaran: "Bayi",
        periode: "SEMUA",
      });

      const testItems = archives.filter((item) =>
        item.registrationId && testRegistrationIds.includes(item.registrationId)
      );

      assert.equal(testItems.length, 2, "Harus menemukan tepat 2 item pengujian untuk sasaran Bayi");
      for (const item of testItems) {
        assert.equal(item.sasaranIndividu, "Bayi");
        assert.ok(
          item.receiptNumber === "A-971" || item.receiptNumber === "A-972",
          `Nomor antrean harus A-971 atau A-972, dapat: ${item.receiptNumber}`
        );
      }
    });

    await t.test("Backend: Filter Status 'SELESAI' pada database hanya mengambil data SELESAI", async () => {
      const archives = await getRegistrationArchiveQueues({
        status: status_antrean.SELESAI,
        periode: "SEMUA",
      });

      const testItems = archives.filter((item) =>
        item.registrationId && testRegistrationIds.includes(item.registrationId)
      );

      assert.equal(testItems.length, 3, "Harus menemukan tepat 3 item pengujian berstatus SELESAI");
      for (const item of testItems) {
        assert.equal(item.status, "SELESAI");
        assert.notEqual(item.status, "DILEWATI");
      }
    });

    await t.test("Backend: Kombinasi Filter Sasaran 'Bayi' + Status 'SELESAI' presisi absolut", async () => {
      const archives = await getRegistrationArchiveQueues({
        sasaran: "Bayi",
        status: status_antrean.SELESAI,
        periode: "SEMUA",
      });

      const testItems = archives.filter((item) =>
        item.registrationId && testRegistrationIds.includes(item.registrationId)
      );

      assert.equal(testItems.length, 1, "Harus menemukan tepat 1 item pengujian (A-971)");
      assert.equal(testItems[0]!.receiptNumber, "A-971");
      assert.equal(testItems[0]!.sasaranIndividu, "Bayi");
      assert.equal(testItems[0]!.status, "SELESAI");
    });

    await t.test("Backend: Kombinasi Filter Sasaran 'Bayi' + Status 'DILEWATI' presisi absolut", async () => {
      const archives = await getRegistrationArchiveQueues({
        sasaran: "Bayi",
        status: status_antrean.DILEWATI,
        periode: "SEMUA",
      });

      const testItems = archives.filter((item) =>
        item.registrationId && testRegistrationIds.includes(item.registrationId)
      );

      assert.equal(testItems.length, 1, "Harus menemukan tepat 1 item pengujian (A-972)");
      assert.equal(testItems[0]!.receiptNumber, "A-972");
      assert.equal(testItems[0]!.sasaranIndividu, "Bayi");
      assert.equal(testItems[0]!.status, "DILEWATI");
    });
  } finally {
    // Cleanup data pengujian dari database laboratorium secara bersih
    await t.test("Pembersihan (Cleanup) Data Pengujian di Database", async () => {
      if (testRegistrationIds.length > 0) {
        await prisma.riwayat_pendaftaran.deleteMany({
          where: { id: { in: testRegistrationIds } },
        });
      }

      const wargaIds = [wargaBayiId, wargaAprasId, wargaDewasaId, wargaLansiaId].filter(Boolean);
      if (wargaIds.length > 0) {
        await prisma.master_warga.deleteMany({
          where: { id: { in: wargaIds } },
        });
      }
    });
  }
});
