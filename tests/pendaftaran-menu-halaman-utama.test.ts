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
  status_keluarga,
  status_pernikahan,
  status_keaktifan_warga,
} from "@prisma/client";

test("Meja Pendaftaran — Menu Pendaftaran Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { listWargaPaginated, getWargaByExactName } = await import(
    "../src/server/warga"
  );

  const timestamp = Date.now();
  const testNik1 = `3201${String(timestamp).slice(-12)}`;
  const testNik2 = `3202${String(timestamp).slice(-12)}`;
  const testNikMeninggal = `3203${String(timestamp).slice(-12)}`;
  const duplicateNama = `Warga Duplikat Test ${timestamp}`;
  const uniqueNama = `Warga Unik Test ${timestamp}`;
  const testNoKk = `3201010101${String(timestamp).slice(-6)}`;

  let warga1Id: number;
  let warga2Id: number;
  let wargaMeninggalId: number;

  await t.test("Setup data dummy untuk pengujian", async () => {
    // Buat dua warga dengan NAMA SAMA PERSIS untuk pengujian §3.3 Penanganan Nama Duplikat
    const w1 = await prisma.master_warga.create({
      data: {
        nik: testNik1,
        nama: duplicateNama,
        jenis_kelamin: jenis_kelamin.LAKI_LAKI,
        tanggal_lahir: new Date("1990-05-15"),
        no_kk: testNoKk,
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_pernikahan: status_pernikahan.KAWIN,
        rt_rw: "01/05",
      },
    });
    warga1Id = w1.id;

    const w2 = await prisma.master_warga.create({
      data: {
        nik: testNik2,
        nama: duplicateNama, // Nama identik!
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("1995-08-20"),
        no_kk: `3201010102${String(timestamp).slice(-6)}`,
        status_keluarga: status_keluarga.ISTRI,
        status_pernikahan: status_pernikahan.KAWIN,
        rt_rw: "02/05",
      },
    });
    warga2Id = w2.id;

    // Buat warga dengan status MENINGGAL untuk pengujian proteksi status keaktifan
    const wM = await prisma.master_warga.create({
      data: {
        nik: testNikMeninggal,
        nama: `${uniqueNama} Meninggal`,
        jenis_kelamin: jenis_kelamin.LAKI_LAKI,
        tanggal_lahir: new Date("1950-01-01"),
        no_kk: testNoKk,
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_pernikahan: status_pernikahan.CERAI_MATI,
        status_keaktifan_warga: status_keaktifan_warga.MENINGGAL,
        tanggal_meninggal: new Date(),
        rt_rw: "01/05",
      },
    });
    wargaMeninggalId = wM.id;

    assert.ok(warga1Id, "Warga 1 berhasil dibuat");
    assert.ok(warga2Id, "Warga 2 berhasil dibuat");
    assert.ok(wargaMeninggalId, "Warga Meninggal berhasil dibuat");
  });

  await t.test(
    "§3.1 Partial Search — Pencarian berdasarkan Nama, NIK, dan No. KK",
    async () => {
      // 1. Partial search Nama
      const resNama = await listWargaPaginated({
        query: duplicateNama.slice(0, 15),
      });
      assert.ok(resNama.warga.length >= 2, "Partial search nama menemukan minimal 2 warga");
      assert.ok(
        resNama.warga.some((w) => w.id === warga1Id),
        "Warga 1 ditemukan via partial search nama",
      );
      assert.ok(
        resNama.warga.some((w) => w.id === warga2Id),
        "Warga 2 ditemukan via partial search nama",
      );

      // 2. Partial search NIK
      const resNik = await listWargaPaginated({
        query: testNik1.slice(-8),
      });
      assert.ok(
        resNik.warga.some((w) => w.nik === testNik1),
        "Partial search NIK berhasil menemukan warga spesifik",
      );

      // 3. Partial search No. KK
      const resKk = await listWargaPaginated({
        query: testNoKk.slice(-8),
      });
      assert.ok(
        resKk.warga.some((w) => w.no_kk === testNoKk),
        "Partial search No. KK berhasil menemukan warga",
      );

      // 4. Pencarian abjad awal nama (case-insensitive startsWith)
      // Memastikan query huruf awal hanya mencocokkan awalan nama, bukan huruf di tengah kata
      const resHurufW = await listWargaPaginated({
        query: "w",
      });
      assert.ok(resHurufW.total > 0, "Query 'w' menemukan data");
      assert.ok(
        resHurufW.warga.every((w) => w.nama.toLowerCase().startsWith("w")),
        "Semua warga yang dikembalikan query 'w' wajib berawalan abjad 'w'/'W'",
      );

      const resHurufD = await listWargaPaginated({
        query: "d",
      });
      assert.ok(
        resHurufD.warga.every((w) => w.nama.toLowerCase().startsWith("d")),
        "Semua warga yang dikembalikan query 'd' wajib berawalan abjad 'd'/'D' (tidak boleh ada nama berawalan abjad lain seperti 'Ani')",
      );
      assert.ok(
        !resHurufD.warga.some((w) => w.id === warga1Id),
        "Pencarian abjad awal 'd' TIDAK mencocokkan nama berawalan 'W' meskipun mengandung kata 'Duplikat'",
      );
    },
  );

  await t.test(
    "§3.3 Penanganan Nama Duplikat — getWargaByExactName",
    async () => {
      // Cari nama duplikat persis
      const duplicates = await getWargaByExactName(duplicateNama);
      assert.equal(
        duplicates.length,
        2,
        "Ditemukan tepat 2 warga dengan nama duplikat yang sama",
      );

      const ids = duplicates.map((d) => d.id);
      assert.ok(ids.includes(warga1Id), "Daftar mencakup Warga 1");
      assert.ok(ids.includes(warga2Id), "Daftar mencakup Warga 2");

      // Verifikasi data pembeda tersedia untuk UI pilihan ganda:
      // NIK, No. KK, RT/RW, Usia, Jenis Kelamin
      const item1 = duplicates.find((d) => d.id === warga1Id)!;
      const item2 = duplicates.find((d) => d.id === warga2Id)!;

      assert.notEqual(item1.nik, item2.nik, "NIK berbeda untuk pembeda");
      assert.notEqual(item1.no_kk, item2.no_kk, "No. KK berbeda untuk pembeda");
      assert.notEqual(item1.rt_rw, item2.rt_rw, "RT/RW berbeda untuk pembeda");
    },
  );

  await t.test(
    "§2.2 Sumber Data Card View — 5 Field Utama & Derived Attributes",
    async () => {
      const res = await listWargaPaginated({ query: duplicateNama });
      const item = res.warga.find((w) => w.id === warga1Id);
      assert.ok(item, "Warga ditemukan pada hasil paginasi");

      // 5 Field Utama kartu depan (§2.2):
      // 1. ID
      assert.equal(typeof item.id, "number", "Field ID tersedia");
      // 2. NIK
      assert.equal(item.nik, testNik1, "Field NIK tersedia dan cocok");
      // 3. No. KK
      assert.equal(item.no_kk, testNoKk, "Field No. KK tersedia");
      // 4. Nama
      assert.equal(item.nama, duplicateNama, "Field Nama tersedia");
      // 5. Jenis Kelamin
      assert.equal(item.jenis_kelamin, "Laki-laki", "Field Jenis Kelamin berformat label");

      // Derived attributes wajib dihitung via Canonical Calendar Rule
      assert.ok(typeof item.usia === "number", "Usia derived attribute dihitung");
      assert.ok(typeof item.usia_bulan === "number", "Usia bulan derived attribute dihitung");
      assert.ok(typeof item.sasaran_individu === "string", "Sasaran individu derived attribute dihitung");
      assert.equal(typeof item.is_nik_sementara, "boolean", "is_nik_sementara tersedia");
    },
  );

  await t.test(
    "§6.2 Pop-up Konfirmasi Identitas — 21 Field Canonical master_warga & Proteksi Keaktifan",
    async () => {
      const res = await listWargaPaginated({ query: duplicateNama });
      const item = res.warga.find((w) => w.id === warga1Id)!;

      // Verifikasi seluruh 21 field canonical master_warga (_Global/02.md §1.1-§1.21):
      assert.ok("id" in item, "1.1 id tersedia");
      assert.ok("nik" in item, "1.2 nik tersedia");
      assert.ok("nama" in item, "1.3 nama tersedia");
      assert.ok("jenis_kelamin" in item, "1.4 jenis_kelamin tersedia");
      assert.ok("tanggal_lahir" in item, "1.5 tanggal_lahir tersedia");
      assert.ok("usia" in item, "1.6 usia tersedia");
      assert.ok("usia_bulan" in item, "1.7 usia_bulan tersedia");
      assert.ok("no_kk" in item, "1.8 no_kk tersedia");
      assert.ok("status_keluarga" in item, "1.9 status_keluarga tersedia");
      assert.ok("status_pernikahan" in item, "1.10 status_pernikahan tersedia");
      assert.ok("nama_pasangan" in item, "1.11 nama_pasangan tersedia");
      assert.ok("nama_ayah" in item, "1.12 nama_ayah tersedia");
      assert.ok("nama_ibu" in item, "1.13 nama_ibu tersedia");
      assert.ok("rt_rw" in item, "1.14 rt_rw tersedia");
      assert.ok("no_hp" in item, "1.15 no_hp tersedia");
      assert.ok("sasaran_individu" in item, "1.16 sasaran_individu tersedia");
      assert.ok("status_medis" in item, "1.17 status_medis tersedia");
      assert.ok("status_keaktifan_warga" in item, "1.18 status_keaktifan_warga tersedia");
      assert.ok("tanggal_meninggal" in item, "1.19 tanggal_meninggal tersedia");
      assert.ok("created_at" in item, "1.20 created_at tersedia");
      assert.ok("updated_at" in item, "1.21 updated_at tersedia");

      // Verifikasi status keaktifan Meninggal pada wargaMeninggal
      const resMeninggal = await listWargaPaginated({
        query: `${uniqueNama} Meninggal`,
        status_keaktifan_warga: "Meninggal",
      });
      const itemMeninggal = resMeninggal.warga.find((w) => w.id === wargaMeninggalId);
      assert.ok(itemMeninggal, "Warga meninggal ditemukan");
      assert.equal(
        itemMeninggal.status_keaktifan_warga,
        "Meninggal",
        "Status keaktifan warga adalah Meninggal",
      );
    },
  );

  await t.test("Cleanup data dummy pengujian", async () => {
    await prisma.master_warga.deleteMany({
      where: {
        id: { in: [warga1Id, warga2Id, wargaMeninggalId] },
      },
    });
  });
});
