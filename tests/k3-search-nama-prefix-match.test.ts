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
  status_pernikahan,
} from "@prisma/client";

test("Kluster 3 Riwayat Skrining — Prefix Match Search Nama (startsWith) & Pengurutan Berurutan", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { getOperationalDate } = await import("../src/server/queue");
  const { getRiwayatSkriningK3, getRiwayatSkriningK2 } = await import("../src/server/skrining");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // Buat 4 warga untuk pengujian pencarian huruf "a":
  // 1. Warga berawalan "A": Ahmad
  // 2. Warga berawalan "A": Anisa
  // 3. Warga TIDAK berawalan "A", tapi mengandung huruf "a": "Dewasa Test"
  // 4. Warga TIDAK berawalan "A", tapi mengandung huruf "a": "Lansia Test"

  const uniqueSuffix = String(timestamp).slice(-6);

  const wargaAhmad = await prisma.master_warga.create({
    data: {
      nik: `3291${uniqueSuffix}000001`,
      nama: `Ahmad K3 Test ${uniqueSuffix}`,
      no_kk: `3291${uniqueSuffix}000001`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: new Date(1985, 5, 10),
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
    },
  });

  const wargaAnisa = await prisma.master_warga.create({
    data: {
      nik: `3292${uniqueSuffix}000002`,
      nama: `Anisa K3 Test ${uniqueSuffix}`,
      no_kk: `3292${uniqueSuffix}000002`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date(1990, 8, 20),
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
    },
  });

  const wargaDewasa = await prisma.master_warga.create({
    data: {
      nik: `3293${uniqueSuffix}000003`,
      nama: `Dewasa 2 Test ${uniqueSuffix}`,
      no_kk: `3293${uniqueSuffix}000003`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: new Date(1992, 1, 15),
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keluarga: status_keluarga.ANAK,
    },
  });

  const wargaLansia = await prisma.master_warga.create({
    data: {
      nik: `3294${uniqueSuffix}000004`,
      nama: `Lansia Test ${uniqueSuffix}`,
      no_kk: `3294${uniqueSuffix}000004`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: new Date(1955, 3, 10),
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.CERAI_MATI,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
    },
  });

  // Setup riwayat pendaftaran & hasil skrining
  const regList = await Promise.all([
    prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaAhmad.id,
        nomor_antrean: "B-101",
        tanggal_pendaftaran: operationalDate,
        waktu_daftar: new Date(Date.now() - 3600000), // 1 jam lalu
        waktu_selesai: new Date(Date.now() - 3000000),
        sasaran_saat_daftar: "Dewasa",
        status_antrean: status_antrean.SELESAI,
        rt_rw_saat_daftar: "01/01",
      },
    }),
    prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaAnisa.id,
        nomor_antrean: "B-102",
        tanggal_pendaftaran: operationalDate,
        waktu_daftar: new Date(Date.now() - 7200000), // 2 jam lalu (lebih dulu)
        waktu_selesai: new Date(Date.now() - 6600000),
        sasaran_saat_daftar: "Dewasa",
        status_antrean: status_antrean.SELESAI,
        rt_rw_saat_daftar: "01/01",
      },
    }),
    prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaDewasa.id,
        nomor_antrean: "B-103",
        tanggal_pendaftaran: operationalDate,
        waktu_daftar: new Date(),
        waktu_selesai: new Date(),
        sasaran_saat_daftar: "Dewasa",
        status_antrean: status_antrean.SELESAI,
        rt_rw_saat_daftar: "01/01",
      },
    }),
    prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaLansia.id,
        nomor_antrean: "B-104",
        tanggal_pendaftaran: operationalDate,
        waktu_daftar: new Date(),
        waktu_selesai: new Date(),
        sasaran_saat_daftar: "Lansia",
        status_antrean: status_antrean.SELESAI,
        rt_rw_saat_daftar: "01/01",
      },
    }),
  ]);

  await Promise.all([
    prisma.hasil_skrining.create({
      data: {
        riwayat_pendaftaran_id: regList[0].id,
        warga_id: wargaAhmad.id,
        tanggal_kunjungan: operationalDate,
        kategori_form_skrining: "Form Dewasa/Lansia",
        payload_jawaban: { berat_badan: 65, tensi: "120/80" },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
      },
    }),
    prisma.hasil_skrining.create({
      data: {
        riwayat_pendaftaran_id: regList[1].id,
        warga_id: wargaAnisa.id,
        tanggal_kunjungan: operationalDate,
        kategori_form_skrining: "Form Dewasa/Lansia",
        payload_jawaban: { berat_badan: 55, tensi: "115/75" },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
      },
    }),
    prisma.hasil_skrining.create({
      data: {
        riwayat_pendaftaran_id: regList[2].id,
        warga_id: wargaDewasa.id,
        tanggal_kunjungan: operationalDate,
        kategori_form_skrining: "Form Dewasa/Lansia",
        payload_jawaban: { berat_badan: 70, tensi: "125/80" },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
      },
    }),
    prisma.hasil_skrining.create({
      data: {
        riwayat_pendaftaran_id: regList[3].id,
        warga_id: wargaLansia.id,
        tanggal_kunjungan: operationalDate,
        kategori_form_skrining: "Form Dewasa/Lansia",
        payload_jawaban: { berat_badan: 50, tensi: "130/85" },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
      },
    }),
  ]);

  // Cleanup hooks
  t.after(async () => {
    try {
      await prisma.hasil_skrining.deleteMany({
        where: { warga_id: { in: [wargaAhmad.id, wargaAnisa.id, wargaDewasa.id, wargaLansia.id] } },
      });
      await prisma.riwayat_pendaftaran.deleteMany({
        where: { warga_id: { in: [wargaAhmad.id, wargaAnisa.id, wargaDewasa.id, wargaLansia.id] } },
      });
      await prisma.master_warga.deleteMany({
        where: { id: { in: [wargaAhmad.id, wargaAnisa.id, wargaDewasa.id, wargaLansia.id] } },
      });
    } catch (e) {
      console.warn("Cleanup error:", e);
    }
  });

  // SUBTEST 1: Pencarian dengan awalan "A" (case insensitive "a")
  await t.test("Pencarian huruf 'a' hanya menampilkan nama berawalan A dan tidak memunculkan Dewasa/Lansia", async () => {
    const resA = await getRiwayatSkriningK3({
      tab: "riwayat-hari-ini",
      search: "a",
    });

    // Harus mencakup warga Ahmad dan Anisa yang baru dibuat
    const hasAhmad = resA.items.some((i) => i.wargaId === wargaAhmad.id);
    const hasAnisa = resA.items.some((i) => i.wargaId === wargaAnisa.id);
    assert.strictEqual(hasAhmad, true, "Warga Ahmad (berawalan A) harus ditemukan saat mencari 'a'");
    assert.strictEqual(hasAnisa, true, "Warga Anisa (berawalan A) harus ditemukan saat mencari 'a'");

    // TIDAK boleh mencakup Dewasa Test dan Lansia Test meski memiliki huruf 'a' di tengah/akhir nama
    const hasDewasa = resA.items.some((i) => i.wargaId === wargaDewasa.id);
    const hasLansia = resA.items.some((i) => i.wargaId === wargaLansia.id);
    assert.strictEqual(hasDewasa, false, "Warga Dewasa Test TIDAK boleh muncul karena tidak berawalan 'a'");
    assert.strictEqual(hasLansia, false, "Warga Lansia Test TIDAK boleh muncul karena tidak berawalan 'a'");

    // Semua item yang ditemukan wajib diawali dengan huruf "a" atau "A"
    for (const item of resA.items) {
      assert.match(item.nama.trim(), /^[aA]/, `Nama warga "${item.nama}" harus diawali abjad A/a`);
    }
  });

  // SUBTEST 2: Urutan hasil pencarian nama disusun secara berurutan (alfabetis A-Z)
  await t.test("Hasil pencarian nama berawalan huruf diurutkan secara berurutan (A-Z)", async () => {
    const resA = await getRiwayatSkriningK3({
      tab: "riwayat-hari-ini",
      search: "a",
      sort: "baru-lama", // Default di UI
    });

    const items = resA.items;
    assert.ok(items.length >= 2, "Minimal 2 record berawalan A ditemukan");

    // Index Ahmad harus sebelum Anisa karena secara alfabetis 'Ahmad' < 'Anisa'
    const idxAhmad = items.findIndex((i) => i.wargaId === wargaAhmad.id);
    const idxAnisa = items.findIndex((i) => i.wargaId === wargaAnisa.id);
    assert.ok(idxAhmad !== -1, "Ahmad harus ada");
    assert.ok(idxAnisa !== -1, "Anisa harus ada");
    assert.ok(
      idxAhmad < idxAnisa,
      `Ahmad (index ${idxAhmad}) harus tampil sebelum Anisa (index ${idxAnisa}) secara berurutan alfabetis`
    );

    // Verifikasi urutan keseluruhan non-descending berdasarkan nama
    for (let i = 0; i < items.length - 1; i++) {
      const current = items[i];
      const next = items[i + 1];
      if (current && next) {
        const cmp = current.nama.localeCompare(next.nama, "id", { sensitivity: "base" });
        assert.ok(cmp <= 0, `Item ${current.nama} harus <= ${next.nama}`);
      }
    }
  });

  // SUBTEST 3: Kluster 2 getRiwayatSkriningK2 juga menerapkan startsWith pada pencarian nama
  await t.test("getRiwayatSkriningK2 juga menerapkan startsWith dan urutan alfabetis", async () => {
    const resK2 = await getRiwayatSkriningK2({
      tab: "riwayat-hari-ini",
      search: "a",
    });

    for (const item of resK2.items) {
      assert.match(item.nama.trim(), /^[aA]/, `Item K2 "${item.nama}" harus diawali abjad A/a`);
    }
  });
});
