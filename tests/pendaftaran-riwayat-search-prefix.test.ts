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
  status_antrean,
  status_keaktifan_warga,
  jenis_kelamin,
  status_keluarga,
  status_pernikahan,
} from "@prisma/client";

test("Tab Arsip Pendaftaran — Prefix Match Search Nama (startsWith) Case-Insensitive", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { getRegistrationArchiveQueues } = await import("../src/server/queue");

  const timestamp = Date.now();
  const uniqueSuffix = String(timestamp).slice(-6);

  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const yesterdayDateOnly = new Date(yesterday.toISOString().split("T")[0] + "T00:00:00.000Z");

  // 1. Buat data master warga untuk pengujian:
  // - Warga 1 (berawalan "W"): Wawan Prefix Test
  // - Warga 2 (berawalan "Wa"): Wahyu Prefix Test
  // - Warga 3 (mengandung "w" di tengah): Uji Dewasa Status Nifas
  // - Warga 4 (mengandung "w" di tengah): Arsip Dewasa Test
  const wargaWawan = await prisma.master_warga.create({
    data: {
      nama: `Wawan Prefix Test ${uniqueSuffix}`,
      nik: `3271${uniqueSuffix}000001`,
      no_kk: `3271${uniqueSuffix}000001`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: new Date("1990-01-01"),
      rt_rw: "01/01",
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_pernikahan: status_pernikahan.KAWIN,
      status_keaktifan_warga: status_keaktifan_warga.AKTIF,
    },
  });

  const wargaWahyu = await prisma.master_warga.create({
    data: {
      nama: `Wahyu Prefix Test ${uniqueSuffix}`,
      nik: `3271${uniqueSuffix}000002`,
      no_kk: `3271${uniqueSuffix}000002`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: new Date("1992-02-02"),
      rt_rw: "01/01",
      status_keluarga: status_keluarga.ANAK,
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keaktifan_warga: status_keaktifan_warga.AKTIF,
    },
  });

  const wargaUjiDewasa = await prisma.master_warga.create({
    data: {
      nama: `UJI DEWASA STATUS.NIFAS ${uniqueSuffix}`,
      nik: `3271${uniqueSuffix}000003`,
      no_kk: `3271${uniqueSuffix}000003`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date("1995-03-03"),
      rt_rw: "01/01",
      status_keluarga: status_keluarga.ISTRI,
      status_pernikahan: status_pernikahan.KAWIN,
      status_keaktifan_warga: status_keaktifan_warga.AKTIF,
    },
  });

  const wargaArsipDewasa = await prisma.master_warga.create({
    data: {
      nama: `Arsip Dewasa Test ${uniqueSuffix}`,
      nik: `3271${uniqueSuffix}000004`,
      no_kk: `3271${uniqueSuffix}000004`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date("1988-04-04"),
      rt_rw: "01/01",
      status_keluarga: status_keluarga.ISTRI,
      status_pernikahan: status_pernikahan.KAWIN,
      status_keaktifan_warga: status_keaktifan_warga.AKTIF,
    },
  });

  // 2. Buat record riwayat pendaftaran kemarin
  const [reg1, reg2, reg3, reg4] = await Promise.all([
    prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaWawan.id,
        nomor_antrean: `B-701`,
        sasaran_saat_daftar: "Dewasa",
        status_antrean: status_antrean.SELESAI,
        tanggal_pendaftaran: yesterdayDateOnly,
        waktu_daftar: yesterday,
        waktu_selesai: yesterday,
        rt_rw_saat_daftar: "01/01",
      },
    }),
    prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaWahyu.id,
        nomor_antrean: `B-702`,
        sasaran_saat_daftar: "Dewasa",
        status_antrean: status_antrean.SELESAI,
        tanggal_pendaftaran: yesterdayDateOnly,
        waktu_daftar: yesterday,
        waktu_selesai: yesterday,
        rt_rw_saat_daftar: "01/01",
      },
    }),
    prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaUjiDewasa.id,
        nomor_antrean: `A-703`,
        sasaran_saat_daftar: "Ibu Nifas",
        status_antrean: status_antrean.DILEWATI,
        tanggal_pendaftaran: yesterdayDateOnly,
        waktu_daftar: yesterday,
        waktu_dilewati: yesterday,
        rt_rw_saat_daftar: "01/01",
      },
    }),
    prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaArsipDewasa.id,
        nomor_antrean: `B-704`,
        sasaran_saat_daftar: "Dewasa",
        status_antrean: status_antrean.SELESAI,
        tanggal_pendaftaran: yesterdayDateOnly,
        waktu_daftar: yesterday,
        waktu_selesai: yesterday,
        rt_rw_saat_daftar: "01/01",
      },
    }),
  ]);

  t.after(async () => {
    try {
      await prisma.riwayat_pendaftaran.deleteMany({
        where: { id: { in: [reg1.id, reg2.id, reg3.id, reg4.id] } },
      });
      await prisma.master_warga.deleteMany({
        where: {
          id: {
            in: [
              wargaWawan.id,
              wargaWahyu.id,
              wargaUjiDewasa.id,
              wargaArsipDewasa.id,
            ],
          },
        },
      });
    } catch (e) {
      console.warn("Cleanup error:", e);
    }
  });

  // SUBTEST 1: Pencarian awalan "w" (case-insensitive)
  await t.test("Pencarian huruf 'w' hanya menampilkan nama berawalan W dan tidak memunculkan Uji Dewasa / Arsip Dewasa", async () => {
    const resW = await getRegistrationArchiveQueues({
      search: "w",
      periode: "SEMUA",
    });

    const hasWawan = resW.some((i) => i.registrationId === reg1.id);
    const hasWahyu = resW.some((i) => i.registrationId === reg2.id);
    const hasUjiDewasa = resW.some((i) => i.registrationId === reg3.id);
    const hasArsipDewasa = resW.some((i) => i.registrationId === reg4.id);

    assert.strictEqual(hasWawan, true, "Warga Wawan (berawalan W) harus ditemukan");
    assert.strictEqual(hasWahyu, true, "Warga Wahyu (berawalan W) harus ditemukan");
    assert.strictEqual(hasUjiDewasa, false, "UJI DEWASA TIDAK boleh muncul karena nama berawalan 'U'");
    assert.strictEqual(hasArsipDewasa, false, "Arsip Dewasa TIDAK boleh muncul karena nama berawalan 'A'");

    // Semua hasil yang cocok harus berawalan "w" / "W" pada nama atau nomor antrean
    for (const item of resW) {
      const matchPrefixName = (item.residentName ?? "").toLowerCase().startsWith("w");
      const matchPrefixReceipt = item.receiptNumber.toLowerCase().startsWith("w");
      assert.ok(
        matchPrefixName || matchPrefixReceipt,
        `Item "${item.residentName}" / "${item.receiptNumber}" wajib diawali huruf W/w`
      );
    }
  });

  // SUBTEST 2: Pencarian awalan "Wa" / "wa"
  await t.test("Pencarian kata 'Wa' hanya menampilkan nama berawalan Wa", async () => {
    const resWa = await getRegistrationArchiveQueues({
      search: "Wa",
      periode: "SEMUA",
    });

    const hasWawan = resWa.some((i) => i.registrationId === reg1.id);
    const hasWahyu = resWa.some((i) => i.registrationId === reg2.id);
    const hasUjiDewasa = resWa.some((i) => i.registrationId === reg3.id);
    const hasArsipDewasa = resWa.some((i) => i.registrationId === reg4.id);

    assert.strictEqual(hasWawan, true, "Wawan harus ditemukan saat mencari 'Wa'");
    assert.strictEqual(hasWahyu, true, "Wahyu harus ditemukan saat mencari 'Wa'");
    assert.strictEqual(hasUjiDewasa, false, "UJI DEWASA TIDAK boleh muncul saat mencari 'Wa'");
    assert.strictEqual(hasArsipDewasa, false, "Arsip Dewasa TIDAK boleh muncul saat mencari 'Wa'");
  });

  // SUBTEST 3: Pencarian awalan nomor antrean
  await t.test("Pencarian nomor antrean berawalan 'A-' hanya menemukan A-703 dan bukan B-701/B-702/B-704", async () => {
    const resA = await getRegistrationArchiveQueues({
      search: "A-703",
      periode: "SEMUA",
    });

    const hasReg3 = resA.some((i) => i.registrationId === reg3.id);
    const hasReg1 = resA.some((i) => i.registrationId === reg1.id);

    assert.strictEqual(hasReg3, true, "A-703 harus ditemukan");
    assert.strictEqual(hasReg1, false, "B-701 tidak boleh ditemukan saat mencari 'A-703'");
  });
});
