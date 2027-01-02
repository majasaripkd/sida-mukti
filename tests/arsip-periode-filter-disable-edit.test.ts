/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import { jenis_kelamin, status_antrean, status_keluarga, status_pernikahan } from "@prisma/client";

test("Tab Arsip K2 & K3: Filter Periode (MTD, YTD, SEMUA) & Penandaan Data Bulan Lalu (isBulanLalu)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { getOperationalDate } = await import("../src/server/queue");
  const { getRiwayatSkriningK2, getRiwayatSkriningK3 } = await import("../src/server/skrining");
  const { isRecordBulanLalu } = await import("../src/lib/utils");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // 1. Data tanggal di bulan berjalan (MTD & YTD)
  const tglBulanBerjalan = new Date(operationalDate);
  tglBulanBerjalan.setUTCDate(tglBulanBerjalan.getUTCDate() - 1); // kemarin

  // 2. Data tanggal di bulan lalu pada tahun yang sama (hanya YTD dan SEMUA)
  const currentMonth = operationalDate.getUTCMonth();
  const currentYear = operationalDate.getUTCFullYear();
  const tglBulanLalu = new Date(Date.UTC(currentYear, currentMonth - 1, 15));

  // 3. Data tanggal tahun lalu (hanya SEMUA)
  const tglTahunLalu = new Date(Date.UTC(currentYear - 1, 5, 10));

  // Warga 1: Kluster 2 Bayi (kunjungan bulan berjalan)
  const wargaK2BulanBerjalan = await prisma.master_warga.create({
    data: {
      nik: `3201${String(timestamp).slice(-12)}`,
      nama: `K2 Bulan Berjalan ${timestamp}`,
      no_kk: `3201${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: new Date(operationalDate.getUTCFullYear() - 1, 2, 10),
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keluarga: status_keluarga.ANAK,
    },
  });

  const pendaftaranK2BulanBerjalan = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaK2BulanBerjalan.id,
      nomor_antrean: "A-01",
      sasaran_saat_daftar: "Bayi",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: tglBulanBerjalan,
      waktu_daftar: tglBulanBerjalan,
      waktu_selesai: tglBulanBerjalan,
      rt_rw_saat_daftar: "01/01",
    },
  });

  const hasilK2BulanBerjalan = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaranK2BulanBerjalan.id,
      warga_id: wargaK2BulanBerjalan.id,
      tanggal_kunjungan: tglBulanBerjalan,
      kategori_form_skrining: "Form Bayi/Balita/Apras",
      payload_jawaban: { berat_badan: 8.5 },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  // Warga 2: Kluster 2 Balita (kunjungan bulan lalu)
  const wargaK2BulanLalu = await prisma.master_warga.create({
    data: {
      nik: `3202${String(timestamp).slice(-12)}`,
      nama: `K2 Bulan Lalu ${timestamp}`,
      no_kk: `3202${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date(operationalDate.getUTCFullYear() - 2, 2, 10),
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keluarga: status_keluarga.ANAK,
    },
  });

  const pendaftaranK2BulanLalu = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaK2BulanLalu.id,
      nomor_antrean: "A-02",
      sasaran_saat_daftar: "Balita",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: tglBulanLalu,
      waktu_daftar: tglBulanLalu,
      waktu_selesai: tglBulanLalu,
      rt_rw_saat_daftar: "01/01",
    },
  });

  const hasilK2BulanLalu = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaranK2BulanLalu.id,
      warga_id: wargaK2BulanLalu.id,
      tanggal_kunjungan: tglBulanLalu,
      kategori_form_skrining: "Form Bayi/Balita/Apras",
      payload_jawaban: { berat_badan: 11.2 },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  // Warga 3: Kluster 3 Dewasa (kunjungan bulan lalu)
  const wargaK3BulanLalu = await prisma.master_warga.create({
    data: {
      nik: `3203${String(timestamp).slice(-12)}`,
      nama: `K3 Bulan Lalu ${timestamp}`,
      no_kk: `3203${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: new Date(operationalDate.getUTCFullYear() - 35, 2, 10),
      rt_rw: "02/02",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
    },
  });

  const pendaftaranK3BulanLalu = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaK3BulanLalu.id,
      nomor_antrean: "B-01",
      sasaran_saat_daftar: "Dewasa",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: tglBulanLalu,
      waktu_daftar: tglBulanLalu,
      waktu_selesai: tglBulanLalu,
      rt_rw_saat_daftar: "02/02",
    },
  });

  const hasilK3BulanLalu = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaranK3BulanLalu.id,
      warga_id: wargaK3BulanLalu.id,
      tanggal_kunjungan: tglBulanLalu,
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: { lingkar_perut: 85 },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  try {
    // ─── SUBTEST 1: isRecordBulanLalu utility ────────────────────────────────
    await t.test("Utility isRecordBulanLalu menandai tanggal masa lampau dengan tepat", () => {
      assert.equal(isRecordBulanLalu(tglBulanBerjalan.toISOString().slice(0, 10)), false, "Bulan berjalan bukan bulan lalu");
      assert.equal(isRecordBulanLalu(tglBulanLalu.toISOString().slice(0, 10)), true, "Bulan lalu harus bernilai true");
      assert.equal(isRecordBulanLalu(tglTahunLalu.toISOString().slice(0, 10)), true, "Tahun lalu harus bernilai true");
    });

    // ─── SUBTEST 2: Filter MTD Kluster 2 ─────────────────────────────────────
    await t.test("Kluster 2: Filter MTD hanya menampilkan data bulan berjalan", async () => {
      const resMtd = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: timestamp.toString(),
        periode: "MTD",
      });

      assert.ok(resMtd.items.some((i) => i.wargaId === wargaK2BulanBerjalan.id), "Data bulan berjalan harus ada di MTD");
      assert.ok(!resMtd.items.some((i) => i.wargaId === wargaK2BulanLalu.id), "Data bulan lalu tidak boleh ada di MTD");
    });

    // ─── SUBTEST 3: Filter YTD & SEMUA Kluster 2 ────────────────────────────
    await t.test("Kluster 2: Filter YTD dan SEMUA memuat data bulan lalu", async () => {
      const resYtd = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: timestamp.toString(),
        periode: "YTD",
      });

      assert.ok(resYtd.items.some((i) => i.wargaId === wargaK2BulanBerjalan.id), "Data bulan berjalan ada di YTD");
      assert.ok(resYtd.items.some((i) => i.wargaId === wargaK2BulanLalu.id), "Data bulan lalu ada di YTD");

      const resSemua = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: timestamp.toString(),
        periode: "SEMUA",
      });

      assert.ok(resSemua.items.some((i) => i.wargaId === wargaK2BulanBerjalan.id), "Data bulan berjalan ada di SEMUA");
      assert.ok(resSemua.items.some((i) => i.wargaId === wargaK2BulanLalu.id), "Data bulan lalu ada di SEMUA");
    });

    // ─── SUBTEST 4: Flag isBulanLalu pada Response Kluster 2 & 3 ────────────
    await t.test("Response item menyertakan flag isBulanLalu secara akurat", async () => {
      const resK2Semua = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: timestamp.toString(),
        periode: "SEMUA",
      });

      const itemK2Berjalan = resK2Semua.items.find((i) => i.wargaId === wargaK2BulanBerjalan.id);
      const itemK2Lalu = resK2Semua.items.find((i) => i.wargaId === wargaK2BulanLalu.id);

      assert.ok(itemK2Berjalan);
      assert.equal(itemK2Berjalan.isBulanLalu, false, "K2 bulan berjalan isBulanLalu = false");

      assert.ok(itemK2Lalu);
      assert.equal(itemK2Lalu.isBulanLalu, true, "K2 bulan lalu isBulanLalu = true");

      const resK3Semua = await getRiwayatSkriningK3({
        tab: "arsip-k3",
        search: timestamp.toString(),
        periode: "SEMUA",
      });

      const itemK3Lalu = resK3Semua.items.find((i) => i.wargaId === wargaK3BulanLalu.id);
      assert.ok(itemK3Lalu);
      assert.equal(itemK3Lalu.isBulanLalu, true, "K3 bulan lalu isBulanLalu = true");
    });
  } finally {
    // Cleanup
    await prisma.hasil_skrining.deleteMany({
      where: { id: { in: [hasilK2BulanBerjalan.id, hasilK2BulanLalu.id, hasilK3BulanLalu.id] } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { id: { in: [pendaftaranK2BulanBerjalan.id, pendaftaranK2BulanLalu.id, pendaftaranK3BulanLalu.id] } },
    });
    await prisma.master_warga.deleteMany({
      where: { id: { in: [wargaK2BulanBerjalan.id, wargaK2BulanLalu.id, wargaK3BulanLalu.id] } },
    });
  }
});
