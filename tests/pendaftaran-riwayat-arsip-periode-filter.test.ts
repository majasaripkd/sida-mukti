/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, ...args: any[]) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, ...args);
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

test("Filter Periode MTD, YTD, dan Semua pada Arsip Pendaftaran (Backend & Client Safeguard)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getOperationalDate,
    getRegistrationArchiveQueues,
  } = await import("../src/server/queue");
  const {
    filterArsipClientSafeguard,
    PERIODE_PENDAFTARAN_OPTIONS,
  } = await import("../src/components/pendaftaran/riwayat-pendaftaran-container");

  // ===========================================================================
  // BAGIAN 1: PENGUJIAN LOGIKA SISI KLIEN (filterArsipClientSafeguard)
  // ===========================================================================
  await t.test("Penyaringan Safeguard Client-Side untuk Periode MTD, YTD, SEMUA", async (st) => {
    const operationalDate = getOperationalDate();
    const opYear = operationalDate.getUTCFullYear();
    const opMonth = String(operationalDate.getUTCMonth() + 1).padStart(2, "0");

    const todayStr = operationalDate.toISOString().split("T")[0];
    const inMonthDate = `${opYear}-${opMonth}-02`;
    const prevMonthDate = `${opYear}-01-15`;
    const prevYearDate = `${opYear - 1}-06-20`;

    const mockDataset: QueueDeskEntry[] = [
      {
        id: "rp-mtd",
        category: "KLUSTER_2",
        registrationId: 101,
        queueNumber: 1,
        receiptNumber: "A-101",
        residentName: "Warga MTD",
        sasaranIndividu: "Bayi",
        status: "SELESAI",
        tanggalDaftar: inMonthDate,
        waktuDaftar: `${inMonthDate}T08:00:00.000Z`,
        waktuSelesai: `${inMonthDate}T08:30:00.000Z`,
        nik: "3273010101010101",
        noKk: "3273010101990101",
      },
      {
        id: "rp-ytd",
        category: "KLUSTER_3",
        registrationId: 102,
        queueNumber: 2,
        receiptNumber: "B-102",
        residentName: "Warga YTD",
        sasaranIndividu: "Dewasa",
        status: "SELESAI",
        tanggalDaftar: prevMonthDate,
        waktuDaftar: `${prevMonthDate}T08:00:00.000Z`,
        waktuSelesai: `${prevMonthDate}T08:30:00.000Z`,
        nik: "3273010101010102",
        noKk: "3273010101990102",
      },
      {
        id: "rp-semua",
        category: "KLUSTER_3",
        registrationId: 103,
        queueNumber: 3,
        receiptNumber: "B-103",
        residentName: "Warga Semua",
        sasaranIndividu: "Lansia",
        status: "DILEWATI",
        tanggalDaftar: prevYearDate,
        waktuDaftar: `${prevYearDate}T08:00:00.000Z`,
        waktuDilewati: `${prevYearDate}T09:00:00.000Z`,
        nik: "3273010101010103",
        noKk: "3273010101990103",
      },
      {
        id: "rp-today",
        category: "KLUSTER_2",
        registrationId: 104,
        queueNumber: 4,
        receiptNumber: "A-104",
        residentName: "Warga Hari Ini",
        sasaranIndividu: "Balita",
        status: "SELESAI",
        tanggalDaftar: todayStr,
        waktuDaftar: `${todayStr}T08:00:00.000Z`,
        waktuSelesai: `${todayStr}T08:30:00.000Z`,
        nik: "3273010101010104",
        noKk: "3273010101990104",
      },
    ];

    await st.test("Opsi PERIODE_PENDAFTARAN_OPTIONS tersedia lengkap (MTD, YTD, Semua)", () => {
      assert.equal(PERIODE_PENDAFTARAN_OPTIONS.length, 3);
      assert.equal(PERIODE_PENDAFTARAN_OPTIONS[0].value, "MTD");
      assert.equal(PERIODE_PENDAFTARAN_OPTIONS[1].value, "YTD");
      assert.equal(PERIODE_PENDAFTARAN_OPTIONS[2].value, "SEMUA");
    });

    await st.test("Safeguard Periode MTD: Hanya meloloskan data bulan berjalan dan < hari operasional", () => {
      const result = filterArsipClientSafeguard(mockDataset, {
        periode: "MTD",
      });
      assert.equal(result.length, 1);
      assert.equal(result[0]?.id, "rp-mtd");
    });

    await st.test("Safeguard Periode YTD: Meloloskan data tahun berjalan dan < hari operasional", () => {
      const result = filterArsipClientSafeguard(mockDataset, {
        periode: "YTD",
      });
      assert.equal(result.length, 2);
      const ids = result.map((r) => r.id);
      assert.ok(ids.includes("rp-mtd"));
      assert.ok(ids.includes("rp-ytd"));
      assert.ok(!ids.includes("rp-semua"));
      assert.ok(!ids.includes("rp-today"));
    });

    await st.test("Safeguard Periode SEMUA: Meloloskan seluruh data historis (< hari operasional)", () => {
      const result = filterArsipClientSafeguard(mockDataset, {
        periode: "SEMUA",
      });
      assert.equal(result.length, 3);
      const ids = result.map((r) => r.id);
      assert.ok(ids.includes("rp-mtd"));
      assert.ok(ids.includes("rp-ytd"));
      assert.ok(ids.includes("rp-semua"));
      assert.ok(!ids.includes("rp-today"));
    });

    await st.test("Interaksi: Kotak tanggal manual memprioritaskan rentang kustom mengabaikan MTD/YTD", () => {
      const result = filterArsipClientSafeguard(mockDataset, {
        periode: "MTD",
        tanggalDari: prevYearDate,
        tanggalSampai: prevYearDate,
      });
      assert.equal(result.length, 1);
      assert.equal(result[0]?.id, "rp-semua");
    });

    await st.test("Interaksi: Saat kotak tanggal manual kosong, kembali menyaring sesuai periode MTD", () => {
      const result = filterArsipClientSafeguard(mockDataset, {
        periode: "MTD",
        tanggalDari: "",
        tanggalSampai: "",
      });
      assert.equal(result.length, 1);
      assert.equal(result[0]?.id, "rp-mtd");
    });
  });

  // ===========================================================================
  // BAGIAN 2: PENGUJIAN DATABASE & SERVER BACKEND (getRegistrationArchiveQueues)
  // ===========================================================================
  const uniqueTag = `PeriodeTest${Date.now()}`;
  let testWargaId: number;
  const testRegistrationIds: number[] = [];

  const operationalDate = getOperationalDate();
  const opYear = operationalDate.getUTCFullYear();
  const opMonth = operationalDate.getUTCMonth();

  // 1. Tanggal dalam bulan berjalan (kemarin)
  const pastInMonth = new Date(operationalDate.getTime() - 24 * 60 * 60 * 1000);
  const pastInMonthDateOnly = new Date(pastInMonth.toISOString().split("T")[0] + "T00:00:00.000Z");

  // 2. Tanggal dalam tahun berjalan tapi bulan sebelumnya (atau awal tahun jika Januari)
  const pastInYear = new Date(Date.UTC(opYear, 0, 15));
  const pastInYearDateOnly = new Date(pastInYear.toISOString().split("T")[0] + "T00:00:00.000Z");

  // 3. Tanggal tahun sebelumnya
  const pastPrevYear = new Date(Date.UTC(opYear - 1, 5, 20));
  const pastPrevYearDateOnly = new Date(pastPrevYear.toISOString().split("T")[0] + "T00:00:00.000Z");

  try {
    await t.test("Setup data pengujian di database laboratorium (sida_mukti_test)", async () => {
      const warga = await prisma.master_warga.create({
        data: {
          nama: `${uniqueTag} Warga Test`,
          nik: `3273${String(Date.now()).slice(-12)}`,
          no_kk: `327301${String(Date.now()).slice(-10)}`,
          jenis_kelamin: jenis_kelamin.LAKI_LAKI,
          tanggal_lahir: new Date("1992-03-15"),
          rt_rw: "01/01",
          status_keluarga: status_keluarga.KEPALA_KELUARGA,
          status_pernikahan: status_pernikahan.KAWIN,
          status_keaktifan_warga: status_keaktifan_warga.AKTIF,
        },
      });
      testWargaId = warga.id;

      // Record 1: Bulan berjalan (MTD)
      const r1 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: testWargaId,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: "A-981",
          sasaran_saat_daftar: "Dewasa",
          status_antrean: status_antrean.SELESAI,
          tanggal_pendaftaran: pastInMonthDateOnly,
          waktu_daftar: new Date(pastInMonth.getTime() - 2 * 60 * 60 * 1000),
          waktu_selesai: pastInMonth,
        },
      });
      testRegistrationIds.push(r1.id);

      // Record 2: Tahun berjalan tetapi sebelum bulan berjalan (hanya jika bulan berjalan bukan Januari)
      // Jika opMonth > 0, pastInYear berada di luar bulan berjalan tapi dalam tahun berjalan
      if (opMonth > 0) {
        const r2 = await prisma.riwayat_pendaftaran.create({
          data: {
            warga_id: testWargaId,
            rt_rw_saat_daftar: "01/01",
            nomor_antrean: "B-982",
            sasaran_saat_daftar: "Dewasa",
            status_antrean: status_antrean.SELESAI,
            tanggal_pendaftaran: pastInYearDateOnly,
            waktu_daftar: new Date(pastInYear.getTime() - 2 * 60 * 60 * 1000),
            waktu_selesai: pastInYear,
          },
        });
        testRegistrationIds.push(r2.id);
      }

      // Record 3: Tahun sebelumnya (Hanya SEMUA yang memuatnya)
      const r3 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: testWargaId,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: "B-983",
          sasaran_saat_daftar: "Dewasa",
          status_antrean: status_antrean.DILEWATI,
          tanggal_pendaftaran: pastPrevYearDateOnly,
          waktu_daftar: new Date(pastPrevYear.getTime() - 2 * 60 * 60 * 1000),
          waktu_dilewati: pastPrevYear,
        },
      });
      testRegistrationIds.push(r3.id);
    });

    await t.test("Backend: Periode 'MTD' hanya menyaring data dari awal bulan berjalan", async () => {
      const archives = await getRegistrationArchiveQueues({
        search: uniqueTag,
        periode: "MTD",
      });

      const testItems = archives.filter(
        (item) => item.registrationId && testRegistrationIds.includes(item.registrationId)
      );

      assert.equal(testItems.length, 1);
      assert.equal(testItems[0]?.receiptNumber, "A-981");
    });

    await t.test("Backend: Default periode tanpa opsi 'periode' mengacu pada MTD", async () => {
      const archives = await getRegistrationArchiveQueues({
        search: uniqueTag,
      });

      const testItems = archives.filter(
        (item) => item.registrationId && testRegistrationIds.includes(item.registrationId)
      );

      assert.equal(testItems.length, 1);
      assert.equal(testItems[0]?.receiptNumber, "A-981");
    });

    await t.test("Backend: Periode 'YTD' menyaring data dari awal tahun berjalan", async () => {
      const archives = await getRegistrationArchiveQueues({
        search: uniqueTag,
        periode: "YTD",
      });

      const testItems = archives.filter(
        (item) => item.registrationId && testRegistrationIds.includes(item.registrationId)
      );

      const expectedCount = opMonth > 0 ? 2 : 1;
      assert.equal(testItems.length, expectedCount);
      const numbers = testItems.map((i) => i.receiptNumber);
      assert.ok(numbers.includes("A-981"));
      if (opMonth > 0) {
        assert.ok(numbers.includes("B-982"));
      }
      assert.ok(!numbers.includes("B-983"), "Data tahun lalu tidak boleh ada di YTD");
    });

    await t.test("Backend: Periode 'SEMUA' menyaring seluruh data historis termasuk tahun sebelumnya", async () => {
      const archives = await getRegistrationArchiveQueues({
        search: uniqueTag,
        periode: "SEMUA",
      });

      const testItems = archives.filter(
        (item) => item.registrationId && testRegistrationIds.includes(item.registrationId)
      );

      const expectedCount = testRegistrationIds.length;
      assert.equal(testItems.length, expectedCount);
      const numbers = testItems.map((i) => i.receiptNumber);
      assert.ok(numbers.includes("A-981"));
      assert.ok(numbers.includes("B-983"));
    });

    await t.test("Backend: Prioritas tanggal kustom mengabaikan batas periode MTD", async () => {
      // Walaupun periode MTD (atau default), mengisi tanggal kustom tahun lalu harus mengambil B-983
      const archives = await getRegistrationArchiveQueues({
        search: uniqueTag,
        tanggalDari: pastPrevYearDateOnly,
        tanggalSampai: pastPrevYearDateOnly,
        periode: "MTD",
      });

      const testItems = archives.filter(
        (item) => item.registrationId && testRegistrationIds.includes(item.registrationId)
      );

      assert.equal(testItems.length, 1);
      assert.equal(testItems[0]?.receiptNumber, "B-983");
    });
  } finally {
    await t.test("Pembersihan (Cleanup) Data Pengujian di Database", async () => {
      if (testRegistrationIds.length > 0) {
        await prisma.riwayat_pendaftaran.deleteMany({
          where: { id: { in: testRegistrationIds } },
        });
      }
      if (testWargaId) {
        await prisma.master_warga.delete({
          where: { id: testWargaId },
        });
      }
    });
  }
});

