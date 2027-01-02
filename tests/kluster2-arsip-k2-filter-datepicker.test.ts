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

test("Tab Arsip K2: Cakupan Data, Retensi, Pencarian, Filter Tanggal Datepicker DMY, Sorting, & Card View (§3 Dokumen Spesifik)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { getRiwayatSkriningK2 } = await import("../src/server/skrining");
  const { getOperationalDate } = await import("../src/server/queue");
  const { formatToDMY } = await import("../src/components/ui/datepicker-dmy");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // Test 1: Utility formatToDMY
  await t.test("Utility formatToDMY memformat YYYY-MM-DD menjadi DD/MM/YYYY (tanggal/bulan/tahun)", () => {
    assert.equal(formatToDMY("2026-09-14"), "14/09/2026");
    assert.equal(formatToDMY("2025-01-05"), "05/01/2025");
    assert.equal(formatToDMY(""), "");
    assert.equal(formatToDMY(null), "");
    assert.equal(formatToDMY(undefined), "");
  });

  // Setup Test Data untuk Arsip K2 (Tanggal sebelum operationalDate)
  const tanggalKemarin = new Date(operationalDate);
  tanggalKemarin.setDate(tanggalKemarin.getDate() - 3);

  const tanggalLampau2 = new Date(operationalDate);
  tanggalLampau2.setDate(tanggalLampau2.getDate() - 10);

  // Warga 1: Bayi di RW 02
  const tglLahirBayi = new Date(operationalDate);
  tglLahirBayi.setMonth(tglLahirBayi.getMonth() - 6);

  const warga1 = await prisma.master_warga.create({
    data: {
      nik: `7301${String(timestamp).slice(-12)}`,
      nama: `Bayi Arsip Test A ${timestamp}`,
      no_kk: `7391${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirBayi,
      rt_rw: "01/02",
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keluarga: status_keluarga.ANAK,
      status_medis: null,
    },
  });

  // Warga 2: Anak di RW 04
  const tglLahirAnak = new Date(operationalDate);
  tglLahirAnak.setFullYear(tglLahirAnak.getFullYear() - 10);

  const warga2 = await prisma.master_warga.create({
    data: {
      nik: `7302${String(timestamp).slice(-12)}`,
      nama: `Anak Arsip Test B ${timestamp}`,
      no_kk: `7392${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirAnak,
      rt_rw: "03/04",
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keluarga: status_keluarga.ANAK,
      status_medis: null,
    },
  });

  // Warga 3: Ibu Nifas di RW 02
  const tglLahirIbu = new Date(operationalDate);
  tglLahirIbu.setFullYear(tglLahirIbu.getFullYear() - 28);

  const warga3 = await prisma.master_warga.create({
    data: {
      nik: `7303${String(timestamp).slice(-12)}`,
      nama: `Ibu Nifas Arsip Test C ${timestamp}`,
      no_kk: `7393${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirIbu,
      rt_rw: "02/02",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
      status_medis: status_medis.IBU_NIFAS,
    },
  });

  // Waktu selesai untuk warga 1 pada tanggalKemarin (jam 09:30 WIB)
  const waktuSelesaiWarga1 = new Date(
    Date.UTC(
      tanggalKemarin.getFullYear(),
      tanggalKemarin.getMonth(),
      tanggalKemarin.getDate(),
      9 - 7, // 09:00 WIB in UTC
      30,
      0
    )
  );

  const pendaftaran1 = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: warga1.id,
      nomor_antrean: "A-001",
      sasaran_saat_daftar: "Bayi/Balita/Apras",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: tanggalKemarin,
      waktu_daftar: tanggalKemarin,
      waktu_selesai: waktuSelesaiWarga1,
      rt_rw_saat_daftar: "01/02",
    },
  });

  const hasil1 = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaran1.id,
      warga_id: warga1.id,
      tanggal_kunjungan: tanggalKemarin,
      kategori_form_skrining: "Form Bayi/Balita/Apras",
      payload_jawaban: { usia_bulan: 6, berat_badan: 7.2 },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  // Waktu selesai untuk warga 2 pada tanggalKemarin (jam 11:15 WIB)
  const waktuSelesaiWarga2 = new Date(
    Date.UTC(
      tanggalKemarin.getFullYear(),
      tanggalKemarin.getMonth(),
      tanggalKemarin.getDate(),
      11 - 7, // 11:00 WIB in UTC
      15,
      0
    )
  );

  const pendaftaran2 = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: warga2.id,
      nomor_antrean: "A-002",
      sasaran_saat_daftar: "Anak/Remaja",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: tanggalKemarin,
      waktu_daftar: tanggalKemarin,
      waktu_selesai: waktuSelesaiWarga2,
      rt_rw_saat_daftar: "03/04",
    },
  });

  const hasil2 = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaran2.id,
      warga_id: warga2.id,
      tanggal_kunjungan: tanggalKemarin,
      kategori_form_skrining: "Form Anak/Remaja",
      payload_jawaban: { usia: 10, berat_badan: 32 },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  // Waktu selesai untuk warga 3 pada tanggalLampau2
  const waktuSelesaiWarga3 = new Date(
    Date.UTC(
      tanggalLampau2.getFullYear(),
      tanggalLampau2.getMonth(),
      tanggalLampau2.getDate(),
      10 - 7,
      0,
      0
    )
  );

  const pendaftaran3 = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: warga3.id,
      nomor_antrean: "A-003",
      sasaran_saat_daftar: "Ibu Nifas/Menyusui",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: tanggalLampau2,
      waktu_daftar: tanggalLampau2,
      waktu_selesai: waktuSelesaiWarga3,
      rt_rw_saat_daftar: "02/02",
    },
  });

  const hasil3 = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaran3.id,
      warga_id: warga3.id,
      tanggal_kunjungan: tanggalLampau2,
      kategori_form_skrining: "Form Ibu Nifas/Menyusui",
      payload_jawaban: { usia: 28 },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  try {
    // Test 2: Tab Arsip K2 memuat seluruh record dari hari-hari yang telah berlalu (§3.1)
    await t.test("§3.1 Tab Arsip K2 memuat hasil skrining dari hari-hari yang telah berlalu", async () => {
      const res = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: String(timestamp).slice(-8),
      });

      assert.equal(res.items.length, 3, "Harus memuat ketiga record arsip");
      const ids = res.items.map((i) => i.wargaId);
      assert.ok(ids.includes(warga1.id));
      assert.ok(ids.includes(warga2.id));
      assert.ok(ids.includes(warga3.id));
    });

    // Test 3: Pencarian partial search by nama, nik, no_kk (§3.3)
    await t.test("§3.3 Pencarian partial search berdasarkan nama, NIK, dan No. KK", async () => {
      // Cari nama partial
      const searchNama = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: `Anak Arsip Test B ${timestamp}`,
      });
      assert.equal(searchNama.items.length, 1);
      assert.equal(searchNama.items[0]!.wargaId, warga2.id);

      // Cari NIK partial
      const searchNik = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: warga1.nik.slice(4, 12),
      });
      assert.ok(searchNik.items.some((i) => i.wargaId === warga1.id));

      // Cari No. KK partial
      const searchNoKk = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: warga3.no_kk.slice(4, 12),
      });
      assert.ok(searchNoKk.items.some((i) => i.wargaId === warga3.id));
    });

    // Test 4: Filter Sasaran Gabungan K2 (§3.5)
    await t.test("§3.5 Filter Dropdown Sasaran Gabungan K2", async () => {
      const resBayi = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: String(timestamp).slice(-8),
        sasaran: "Bayi/Balita/Apras",
      });
      assert.equal(resBayi.items.length, 1);
      assert.equal(resBayi.items[0]!.wargaId, warga1.id);

      const resAnak = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: String(timestamp).slice(-8),
        sasaran: "Anak/Remaja",
      });
      assert.equal(resAnak.items.length, 1);
      assert.equal(resAnak.items[0]!.wargaId, warga2.id);

      const resIbu = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: String(timestamp).slice(-8),
        sasaran: "Ibu Nifas/Menyusui",
      });
      assert.equal(resIbu.items.length, 1);
      assert.equal(resIbu.items[0]!.wargaId, warga3.id);
    });

    // Test 5: Filter RW pada Tab Arsip K2 (§3.5)
    await t.test("§3.5 Filter Dropdown RW pada Tab Arsip K2", async () => {
      const resRw02 = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: String(timestamp).slice(-8),
        rw: "02",
      });
      // Warga 1 dan 3 di RW 02
      assert.equal(resRw02.items.length, 2);
      const ids = resRw02.items.map((i) => i.wargaId);
      assert.ok(ids.includes(warga1.id));
      assert.ok(ids.includes(warga3.id));

      const resRw04 = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: String(timestamp).slice(-8),
        rw: "04",
      });
      // Warga 2 di RW 04
      assert.equal(resRw04.items.length, 1);
      assert.equal(resRw04.items[0]!.wargaId, warga2.id);
    });

    // Test 6: Filter Tanggal Selesai Skrining (waktu_selesai) dengan Datepicker ISO string (§3.5)
    await t.test("§3.5 Filter Tanggal Selesai Skrining berdasarkan waktu_selesai dalam timezone Asia/Jakarta", async () => {
      const tanggalKemarinIso = tanggalKemarin.toISOString().slice(0, 10);
      const resTgl = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: String(timestamp).slice(-8),
        tanggalSelesai: tanggalKemarinIso,
      });

      // Hanya warga 1 dan 2 yang selesai pada tanggalKemarin
      assert.equal(resTgl.items.length, 2);
      const ids = resTgl.items.map((i) => i.wargaId);
      assert.ok(ids.includes(warga1.id));
      assert.ok(ids.includes(warga2.id));
      assert.ok(!ids.includes(warga3.id));
    });

    // Test 7: Sorting A-Z, Z-A, baru-lama, lama-baru (§3.5)
    await t.test("§3.5 Sorting: baru-lama, lama-baru, A-Z, Z-A", async () => {
      const resAZ = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: String(timestamp).slice(-8),
        sort: "A-Z",
      });
      assert.equal(resAZ.items[0]!.wargaId, warga2.id, "Anak Arsip Test B harus pertama (A-Z)");

      const resZA = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: String(timestamp).slice(-8),
        sort: "Z-A",
      });
      assert.equal(resZA.items[0]!.wargaId, warga3.id, "Ibu Nifas Arsip Test C harus pertama (Z-A)");

      const resLamaBaru = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: String(timestamp).slice(-8),
        sort: "lama-baru",
      });
      assert.equal(resLamaBaru.items[0]!.wargaId, warga3.id, "Warga 3 (10 hari lalu) harus paling awal (lama-baru)");
    });

    // Test 8: Card View Arsip menyediakan 5 field utama (§3.6)
    await t.test("§3.6 Card View Arsip menyediakan 5 field utama: id, nama, sasaran_saat_daftar, waktu_selesai, tanggal_kunjungan", async () => {
      const res = await getRiwayatSkriningK2({
        tab: "arsip-k2",
        search: `Bayi Arsip Test A ${timestamp}`,
      });
      assert.equal(res.items.length, 1);
      const cardItem = res.items[0];
      assert.ok(cardItem, "cardItem harus ada");

      // 1. id (riwayat_pendaftaran.id)
      assert.equal(cardItem.id, pendaftaran1.id);
      // 2. nama
      assert.equal(cardItem.nama, warga1.nama);
      // 3. sasaran_saat_daftar
      assert.equal(cardItem.sasaran_saat_daftar, "Bayi/Balita/Apras");
      // 4. waktu_selesai
      assert.ok(cardItem.waktu_selesai !== null);
      // 5. tanggal_kunjungan
      assert.equal(cardItem.tanggal_kunjungan, tanggalKemarin.toISOString().slice(0, 10));
    });
  } finally {
    // Cleanup test data
    await prisma.hasil_skrining.deleteMany({
      where: { id: { in: [hasil1.id, hasil2.id, hasil3.id] } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { id: { in: [pendaftaran1.id, pendaftaran2.id, pendaftaran3.id] } },
    });
    await prisma.master_warga.deleteMany({
      where: { id: { in: [warga1.id, warga2.id, warga3.id] } },
    });
  }
});
