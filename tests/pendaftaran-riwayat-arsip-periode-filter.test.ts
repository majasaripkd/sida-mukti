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
  await t.test("Penyaringan Safeguard Client-Side untuk Periode HARI_INI, MTD, YTD, SEMUA (Inklusif Hari Ini)", async (st) => {
    const operationalDate = getOperationalDate();
    const opYear = operationalDate.getUTCFullYear();
    const opMonthIndex = operationalDate.getUTCMonth();
    const opDay = operationalDate.getUTCDate();
    const opMonth = String(opMonthIndex + 1).padStart(2, "0");

    const todayStr = operationalDate.toISOString().split("T")[0]!;
    const hasEarlierInMonth = opDay > 1;
    const inMonthDate = `${opYear}-${opMonth}-01`;
    const prevMonthDate = `${opYear}-01-15`;
    const prevYearDate = `${opYear - 1}-06-20`;

    const mockDataset: QueueDeskEntry[] = [
      ...(hasEarlierInMonth
        ? [
            {
              id: "rp-mtd",
              category: "KLUSTER_2" as const,
              registrationId: 101,
              queueNumber: 1,
              receiptNumber: "A-101",
              residentName: "Warga MTD",
              sasaranIndividu: "Bayi",
              status: "SELESAI" as const,
              tanggalDaftar: inMonthDate,
              waktuDaftar: `${inMonthDate}T08:00:00.000Z`,
              waktuSelesai: `${inMonthDate}T08:30:00.000Z`,
              nik: "3273010101010101",
              noKk: "3273010101990101",
            },
          ]
        : []),
      ...(opMonthIndex > 0
        ? [
            {
              id: "rp-ytd",
              category: "KLUSTER_3" as const,
              registrationId: 102,
              queueNumber: 2,
              receiptNumber: "B-102",
              residentName: "Warga YTD",
              sasaranIndividu: "Dewasa",
              status: "SELESAI" as const,
              tanggalDaftar: prevMonthDate,
              waktuDaftar: `${prevMonthDate}T08:00:00.000Z`,
              waktuSelesai: `${prevMonthDate}T08:30:00.000Z`,
              nik: "3273010101010102",
              noKk: "3273010101990102",
            },
          ]
        : []),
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

    await st.test("Opsi PERIODE_PENDAFTARAN_OPTIONS tersedia lengkap (HARI_INI, MTD, YTD, Semua)", () => {
      assert.equal(PERIODE_PENDAFTARAN_OPTIONS.length, 4);
      assert.equal(PERIODE_PENDAFTARAN_OPTIONS[0].value, "HARI_INI");
      assert.equal(PERIODE_PENDAFTARAN_OPTIONS[1].value, "MTD");
      assert.equal(PERIODE_PENDAFTARAN_OPTIONS[2].value, "YTD");
      assert.equal(PERIODE_PENDAFTARAN_OPTIONS[3].value, "SEMUA");
    });

    await st.test("Safeguard Periode HARI_INI: Hanya meloloskan data hari operasional berjalan", () => {
      const result = filterArsipClientSafeguard(mockDataset, {
        periode: "HARI_INI",
      });
      assert.deepEqual(result.map((r) => r.id), ["rp-today"]);
    });

    await st.test("Safeguard Periode MTD: Meloloskan data bulan berjalan INKLUSIF hari operasional berjalan", () => {
      const result = filterArsipClientSafeguard(mockDataset, {
        periode: "MTD",
      });
      const ids = result.map((r) => r.id);
      assert.ok(ids.includes("rp-today"), "Data hari ini wajib masuk pada MTD");
      if (hasEarlierInMonth) assert.ok(ids.includes("rp-mtd"));
      assert.ok(!ids.includes("rp-semua"));
    });

    await st.test("Safeguard Periode YTD: Meloloskan data tahun berjalan INKLUSIF hari operasional berjalan", () => {
      const result = filterArsipClientSafeguard(mockDataset, {
        periode: "YTD",
      });
      const ids = result.map((r) => r.id);
      assert.ok(ids.includes("rp-today"), "Data hari ini wajib masuk pada YTD");
      if (hasEarlierInMonth) assert.ok(ids.includes("rp-mtd"));
      if (opMonthIndex > 0) assert.ok(ids.includes("rp-ytd"));
      assert.ok(!ids.includes("rp-semua"));
    });

    await st.test("Safeguard Periode SEMUA: Meloloskan seluruh data historis INKLUSIF hari operasional berjalan", () => {
      const result = filterArsipClientSafeguard(mockDataset, {
        periode: "SEMUA",
      });
      const ids = result.map((r) => r.id);
      assert.ok(ids.includes("rp-today"), "Data hari ini wajib masuk pada SEMUA");
      assert.ok(ids.includes("rp-semua"));
      if (hasEarlierInMonth) assert.ok(ids.includes("rp-mtd"));
      if (opMonthIndex > 0) assert.ok(ids.includes("rp-ytd"));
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

    await st.test("Interaksi: Saat kotak tanggal manual kosong, kembali menyaring sesuai periode MTD inklusif hari ini", () => {
      const result = filterArsipClientSafeguard(mockDataset, {
        periode: "MTD",
        tanggalDari: "",
        tanggalSampai: "",
      });
      const ids = result.map((r) => r.id);
      assert.ok(ids.includes("rp-today"));
      assert.ok(!ids.includes("rp-semua"));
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

  // 1. Tanggal hari operasional berjalan (selalu dalam MTD/YTD/SEMUA inklusif, termasuk tanggal 1!)
  const todayDateOnly = operationalDate;

  // 2. Tanggal dalam tahun berjalan tapi bulan sebelumnya (hanya bila bulan > Januari)
  const pastInYear = new Date(Date.UTC(opYear, 0, 15));
  const pastInYearDateOnly = new Date(pastInYear.toISOString().split("T")[0] + "T00:00:00.000Z");

  // 3. Tanggal tahun sebelumnya (hanya SEMUA yang memuatnya)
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

      // Record 1: Hari operasional berjalan (MTD inklusif, termasuk tanggal 1 Januari!)
      const r1 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: testWargaId,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: "A-981",
          sasaran_saat_daftar: "Dewasa",
          status_antrean: status_antrean.SELESAI,
          tanggal_pendaftaran: todayDateOnly,
          waktu_daftar: new Date(todayDateOnly.getTime() + 1 * 60 * 60 * 1000),
          waktu_selesai: new Date(todayDateOnly.getTime() + 2 * 60 * 60 * 1000),
        },
      });
      testRegistrationIds.push(r1.id);

      // Record 2: Tahun berjalan tetapi sebelum bulan berjalan (jika opMonth > 0)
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

      // Record 3: Tahun sebelumnya (hanya SEMUA yang memuatnya)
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

    await t.test("Backend: Periode 'MTD' menyaring data awal bulan s/d hari operasional berjalan (inklusif)", async () => {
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

    await t.test("Backend: Default periode tanpa opsi 'periode' mengacu pada MTD inklusif hari ini", async () => {
      const archives = await getRegistrationArchiveQueues({
        search: uniqueTag,
      });

      const testItems = archives.filter(
        (item) => item.registrationId && testRegistrationIds.includes(item.registrationId)
      );

      assert.equal(testItems.length, 1);
      assert.equal(testItems[0]?.receiptNumber, "A-981");
    });

    await t.test("Backend: Periode 'YTD' menyaring data awal tahun s/d hari operasional berjalan (inklusif)", async () => {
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

    await t.test("Backend: Periode 'SEMUA' menyaring seluruh data historis termasuk hari ini & tahun sebelumnya", async () => {
      const archives = await getRegistrationArchiveQueues({
        search: uniqueTag,
        periode: "SEMUA",
      });

      const testItems = archives.filter(
        (item) => item.registrationId && testRegistrationIds.includes(item.registrationId)
      );

      assert.equal(testItems.length, testRegistrationIds.length);
      const numbers = testItems.map((i) => i.receiptNumber);
      assert.ok(numbers.includes("A-981"));
      assert.ok(numbers.includes("B-983"));
    });

    await t.test("Backend: Prioritas tanggal kustom inklusif hari ini dan mengabaikan batas periode MTD", async () => {
      const archivesPrev = await getRegistrationArchiveQueues({
        search: uniqueTag,
        tanggalDari: pastPrevYearDateOnly,
        tanggalSampai: pastPrevYearDateOnly,
        periode: "MTD",
      });
      const prevItems = archivesPrev.filter(
        (item) => item.registrationId && testRegistrationIds.includes(item.registrationId)
      );
      assert.equal(prevItems.length, 1);
      assert.equal(prevItems[0]?.receiptNumber, "B-983");

      const archivesToday = await getRegistrationArchiveQueues({
        search: uniqueTag,
        tanggalDari: todayDateOnly,
        tanggalSampai: todayDateOnly,
      });
      const todayItems = archivesToday.filter(
        (item) => item.registrationId && testRegistrationIds.includes(item.registrationId)
      );
      assert.equal(todayItems.length, 1);
      assert.equal(todayItems[0]?.receiptNumber, "A-981");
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

