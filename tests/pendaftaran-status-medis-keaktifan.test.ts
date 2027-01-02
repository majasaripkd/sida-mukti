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

import type { SasaranIndividu } from "../src/lib/skrining";

test("Meja Pendaftaran — Proteksi Keaktifan, Status Medis, Notifikasi, dan Sasaran Individu Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { updateStatusMedis, getWargaById } = await import("../src/server/warga");
  const { allocateQueueReceipt } = await import("../src/server/queue");
  const {
    canUseStatusMedis,
    MAPPING_FORM_SKRINING,
    getKategoriPelayananUtama,
  } = await import("../src/lib/skrining");

  const timestamp = Date.now();
  const testNoKk = `3201010103${String(timestamp).slice(-6)}`;

  // Ensure akun Bidan exists for notifications
  let bidanAccount = await prisma.akun_modul.findUnique({
    where: { nama_modul: "Bidan" },
  });
  if (!bidanAccount) {
    bidanAccount = await prisma.akun_modul.create({
      data: {
        nama_modul: "Bidan",
        email_modul: `bidan-test-${timestamp}@posyandu.id`,
        password: "hashed_dummy_password",
      },
    });
  }

  let wargaAktifP: number;
  let wargaMeninggal: number;
  let wargaPindah: number;
  let wargaLakiLaki: number;
  let wargaLansiaP: number;
  let wargaBalitaP: number;

  await t.test("Setup data dummy untuk pengujian", async () => {
    // 1. Warga Perempuan Dewasa Aktif (usia ~26 tahun)
    const w1 = await prisma.master_warga.create({
      data: {
        nik: `3204${String(timestamp).slice(-12)}`,
        nama: `Wati Perempuan Aktif ${timestamp}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("2000-01-15"),
        no_kk: testNoKk,
        status_keluarga: status_keluarga.ISTRI,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
        rt_rw: "01/05",
      },
    });
    wargaAktifP = w1.id;

    // 2. Warga Meninggal
    const w2 = await prisma.master_warga.create({
      data: {
        nik: `3205${String(timestamp).slice(-12)}`,
        nama: `Warga Meninggal ${timestamp}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("1995-04-10"),
        no_kk: testNoKk,
        status_keluarga: status_keluarga.ISTRI,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.MENINGGAL,
        tanggal_meninggal: new Date(),
        rt_rw: "01/05",
      },
    });
    wargaMeninggal = w2.id;

    // 3. Warga Pindah
    const w3 = await prisma.master_warga.create({
      data: {
        nik: `3206${String(timestamp).slice(-12)}`,
        nama: `Warga Pindah ${timestamp}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("1998-07-20"),
        no_kk: testNoKk,
        status_keluarga: status_keluarga.ANAK,
        status_pernikahan: status_pernikahan.BELUM_KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.PINDAH,
        rt_rw: "01/05",
      },
    });
    wargaPindah = w3.id;

    // 4. Warga Laki-laki Aktif
    const w4 = await prisma.master_warga.create({
      data: {
        nik: `3207${String(timestamp).slice(-12)}`,
        nama: `Budi Laki Aktif ${timestamp}`,
        jenis_kelamin: jenis_kelamin.LAKI_LAKI,
        tanggal_lahir: new Date("1990-03-10"),
        no_kk: testNoKk,
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
        rt_rw: "01/05",
      },
    });
    wargaLakiLaki = w4.id;

    // 5. Warga Lansia Perempuan (usia >= 60 tahun)
    const w5 = await prisma.master_warga.create({
      data: {
        nik: `3208${String(timestamp).slice(-12)}`,
        nama: `Nenek Lansia ${timestamp}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("1960-01-01"),
        no_kk: testNoKk,
        status_keluarga: status_keluarga.LAINNYA,
        status_pernikahan: status_pernikahan.CERAI_MATI,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
        rt_rw: "01/05",
      },
    });
    wargaLansiaP = w5.id;

    // 6. Warga Balita Perempuan (usia 1 tahun)
    const w6 = await prisma.master_warga.create({
      data: {
        nik: `3211${String(timestamp).slice(-12)}`,
        nama: `Balita Perempuan ${timestamp}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("2025-09-01"),
        no_kk: testNoKk,
        status_keluarga: status_keluarga.ANAK,
        status_pernikahan: status_pernikahan.BELUM_KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
        rt_rw: "01/05",
      },
    });
    wargaBalitaP = w6.id;

    assert.ok(wargaAktifP);
    assert.ok(wargaMeninggal);
    assert.ok(wargaPindah);
    assert.ok(wargaLakiLaki);
    assert.ok(wargaLansiaP);
    assert.ok(wargaBalitaP);
  });

  await t.test(
    "§7. Proteksi Status Keaktifan Warga (§7.1 Kondisi Tidak Dapat Didaftarkan)",
    async () => {
      // Backend WAJIB menolak proses pendaftaran antrean untuk warga Meninggal
      await assert.rejects(
        async () => {
          await allocateQueueReceipt({
            idempotencyKey: `idem-meninggal-${timestamp}`,
            wargaId: wargaMeninggal,
          });
        },
        /status keaktifan Meninggal tidak dapat didaftarkan/,
        "Pendaftaran antrean ditolak jika status_keaktifan_warga = Meninggal",
      );

      // Backend WAJIB menolak proses pendaftaran antrean untuk warga Pindah
      await assert.rejects(
        async () => {
          await allocateQueueReceipt({
            idempotencyKey: `idem-pindah-${timestamp}`,
            wargaId: wargaPindah,
          });
        },
        /status keaktifan Pindah tidak dapat didaftarkan/,
        "Pendaftaran antrean ditolak jika status_keaktifan_warga = Pindah",
      );

      // Warga Aktif BERHASIL didaftarkan
      const alokasi = await allocateQueueReceipt({
        idempotencyKey: `idem-aktif-${timestamp}`,
        wargaId: wargaAktifP,
      });
      assert.ok(alokasi.allocationId, "Alokasi berhasil untuk warga Aktif");
      assert.equal(typeof alokasi.queueNumber, "number");
    },
  );

  await t.test(
    "§8.1 & §8.6 Validasi Backend & Eligibility UI Status Medis",
    async () => {
      // Eligibility helper test
      assert.equal(
        canUseStatusMedis("Perempuan", 25),
        true,
        "Perempuan usia 25 tahun eligible status medis",
      );
      assert.equal(
        canUseStatusMedis("Perempuan", 59),
        true,
        "Perempuan usia 59 tahun eligible status medis",
      );
      assert.equal(
        canUseStatusMedis("Perempuan", 60),
        false,
        "Perempuan usia 60 tahun TIDAK eligible status medis",
      );
      assert.equal(
        canUseStatusMedis("Perempuan", 1),
        false,
        "Perempuan usia 1 tahun TIDAK eligible status medis",
      );
      assert.equal(
        canUseStatusMedis("Laki-laki", 25),
        false,
        "Laki-laki usia 25 tahun TIDAK eligible status medis",
      );

      // Backend: Laki-laki ditolak saat mencoba update status medis
      await assert.rejects(
        async () => {
          await updateStatusMedis(wargaLakiLaki, {
            status_medis: "Ibu Hamil",
          });
        },
        /tidak berlaku untuk warga berjenis kelamin Laki-laki/,
        "Laki-laki ditolak saat update status medis",
      );

      // Backend: Perempuan usia >= 60 ditolak saat mencoba update status medis
      await assert.rejects(
        async () => {
          await updateStatusMedis(wargaLansiaP, {
            status_medis: "Ibu Hamil",
          });
        },
        /tidak berlaku untuk warga berusia 60 tahun atau lebih/,
        "Perempuan >= 60 tahun ditolak saat update status medis",
      );

      // Backend: Perempuan usia < 10 ditolak saat mencoba update status medis
      await assert.rejects(
        async () => {
          await updateStatusMedis(wargaBalitaP, {
            status_medis: "Ibu Hamil",
          });
        },
        /tidak berlaku untuk warga berusia di bawah 10 tahun/,
        "Perempuan usia < 10 tahun ditolak saat update status medis",
      );

      // Backend: Warga Meninggal ditolak saat mencoba update status medis
      await assert.rejects(
        async () => {
          await updateStatusMedis(wargaMeninggal, {
            status_medis: "Ibu Hamil",
          });
        },
        /tidak dapat diperbarui untuk warga berstatus Meninggal/,
        "Warga berstatus Meninggal ditolak saat update status medis",
      );
    },
  );

  await t.test(
    "§8.2, §8.3, §8.4 Pembaruan Status Medis & Mapping 'Tidak ada' -> NULL",
    async () => {
      // 1. Set to Ibu Hamil
      const resHamil = await updateStatusMedis(wargaAktifP, {
        status_medis: "Ibu Hamil",
      });
      assert.equal(resHamil.status_medis, "Ibu Hamil");

      // Verifikasi di DB
      const dbRow1 = await prisma.master_warga.findUniqueOrThrow({
        where: { id: wargaAktifP },
      });
      assert.equal(dbRow1.status_medis, "IBU_HAMIL");

      // 2. Transisi ke Ibu Nifas
      const resNifas = await updateStatusMedis(wargaAktifP, {
        status_medis: "Ibu Nifas",
      });
      assert.equal(resNifas.status_medis, "Ibu Nifas");

      // 3. Transisi ke Ibu Menyusui
      const resMenyusui = await updateStatusMedis(wargaAktifP, {
        status_medis: "Ibu Menyusui",
      });
      assert.equal(resMenyusui.status_medis, "Ibu Menyusui");

      // 4. Reset ke "Tidak ada" (payload NULL) (§8.3)
      const resReset = await updateStatusMedis(wargaAktifP, {
        status_medis: null,
      });
      assert.equal(resReset.status_medis, null);

      const dbRowReset = await prisma.master_warga.findUniqueOrThrow({
        where: { id: wargaAktifP },
      });
      assert.equal(dbRowReset.status_medis, null);

      // 5. Idempotent call: panggil status yang sama tidak melempar error
      const resIdempoten = await updateStatusMedis(wargaAktifP, {
        status_medis: null,
      });
      assert.equal(resIdempoten.status_medis, null);
    },
  );

  await t.test(
    "§9. Notifikasi Perubahan Status Medis & Representasi NULL (§9.1)",
    async () => {
      // Buat warga perempuan baru untuk pengujian sequence notifikasi
      const wTest = await prisma.master_warga.create({
        data: {
          nik: `3209${String(timestamp).slice(-12)}`,
          nama: `Siti Notifikasi Test ${timestamp}`,
          jenis_kelamin: jenis_kelamin.PEREMPUAN,
          tanggal_lahir: new Date("1999-05-10"),
          no_kk: testNoKk,
          status_keluarga: status_keluarga.ISTRI,
          status_pernikahan: status_pernikahan.KAWIN,
          status_keaktifan_warga: status_keaktifan_warga.AKTIF,
          rt_rw: "01/05",
        },
      });

      // 1. Transisi NULL -> "Ibu Hamil"
      // Harus menghasilkan format: “Meja pendaftaran mengganti status medis Tidak ada bernama [Nama] ke status medis Ibu Hamil”
      await updateStatusMedis(wTest.id, { status_medis: "Ibu Hamil" });

      const notif1 = await prisma.notifikasi.findFirst({
        where: {
          isi_notifikasi: { contains: wTest.nama },
        },
        orderBy: { id: "desc" },
      });
      assert.ok(notif1, "Notifikasi transisi 1 ditemukan");
      assert.equal(
        notif1.isi_notifikasi,
        `Meja pendaftaran mengganti status medis Tidak ada bernama ${wTest.nama} ke status medis Ibu Hamil`,
        "Format notifikasi NULL -> Ibu Hamil sesuai §9.1",
      );

      // 2. Transisi "Ibu Hamil" -> "Ibu Nifas"
      // Format: “Meja pendaftaran mengganti status medis Ibu Hamil bernama [Nama] ke status medis Ibu Nifas”
      await updateStatusMedis(wTest.id, { status_medis: "Ibu Nifas" });

      const notif2 = await prisma.notifikasi.findFirst({
        where: {
          isi_notifikasi: { contains: wTest.nama },
        },
        orderBy: { id: "desc" },
      });
      assert.ok(notif2, "Notifikasi transisi 2 ditemukan");
      assert.equal(
        notif2.isi_notifikasi,
        `Meja pendaftaran mengganti status medis Ibu Hamil bernama ${wTest.nama} ke status medis Ibu Nifas`,
        "Format notifikasi Ibu Hamil -> Ibu Nifas sesuai §9",
      );

      // 3. Transisi "Ibu Nifas" -> NULL
      // Format: “Meja pendaftaran mengganti status medis Ibu Nifas bernama [Nama] ke status medis Tidak ada”
      await updateStatusMedis(wTest.id, { status_medis: null });

      const notif3 = await prisma.notifikasi.findFirst({
        where: {
          isi_notifikasi: { contains: wTest.nama },
        },
        orderBy: { id: "desc" },
      });
      assert.ok(notif3, "Notifikasi transisi 3 ditemukan");
      assert.equal(
        notif3.isi_notifikasi,
        `Meja pendaftaran mengganti status medis Ibu Nifas bernama ${wTest.nama} ke status medis Tidak ada`,
        "Format notifikasi Ibu Nifas -> NULL sesuai §9.1",
      );

      await prisma.siklus_reproduksi.deleteMany({ where: { warga_id: wTest.id } });
      await prisma.snapshot_sasaran_bulanan.deleteMany({ where: { warga_id: wTest.id } });
      await prisma.master_warga.delete({ where: { id: wTest.id } });
    },
  );

  await t.test(
    "§10. Determinasi Sasaran Individu Berdasarkan Status Medis (§10.1, §10.2)",
    async () => {
      // 1. Ibu Hamil (§10.2.1)
      await updateStatusMedis(wargaAktifP, { status_medis: "Ibu Hamil" });
      const wHamil = await getWargaById(wargaAktifP);
      assert.equal(
        wHamil.sasaran_individu,
        "Ibu Hamil",
        "Override Status Medis mengesampingkan status usia Dewasa",
      );
      assert.equal(
        getKategoriPelayananUtama(wHamil.sasaran_individu as SasaranIndividu),
        "K2",
        "Kategori pelayanan K2 untuk Ibu Hamil",
      );
      assert.equal(
        MAPPING_FORM_SKRINING[wHamil.sasaran_individu as SasaranIndividu],
        "Form Ibu Hamil",
        "Diarahkan ke Form Ibu Hamil",
      );

      // 2. Ibu Nifas (§10.2.2)
      await updateStatusMedis(wargaAktifP, { status_medis: "Ibu Nifas" });
      const wNifas = await getWargaById(wargaAktifP);
      assert.equal(wNifas.sasaran_individu, "Ibu Nifas");
      assert.equal(
        getKategoriPelayananUtama(wNifas.sasaran_individu as SasaranIndividu),
        "K2",
        "Kategori pelayanan K2 untuk Ibu Nifas",
      );
      assert.equal(
        MAPPING_FORM_SKRINING[wNifas.sasaran_individu as SasaranIndividu],
        "Form Ibu Nifas/Menyusui",
        "Diarahkan ke Form Ibu Nifas/Menyusui",
      );

      // 3. Ibu Menyusui (§10.2.3)
      await updateStatusMedis(wargaAktifP, { status_medis: "Ibu Menyusui" });
      const wMenyusui = await getWargaById(wargaAktifP);
      assert.equal(wMenyusui.sasaran_individu, "Ibu Menyusui");
      assert.equal(
        getKategoriPelayananUtama(wMenyusui.sasaran_individu as SasaranIndividu),
        "K2",
        "Kategori pelayanan K2 untuk Ibu Menyusui",
      );
      assert.equal(
        MAPPING_FORM_SKRINING[wMenyusui.sasaran_individu as SasaranIndividu],
        "Form Ibu Nifas/Menyusui",
        "Diarahkan ke Form Ibu Nifas/Menyusui",
      );

      // 4. Reset status medis ke NULL -> kembali ke Status Usia ("Dewasa" -> K3)
      await updateStatusMedis(wargaAktifP, { status_medis: null });
      const wDewasa = await getWargaById(wargaAktifP);
      assert.equal(
        wDewasa.sasaran_individu,
        "Dewasa",
        "Kembali ke Status Usia normal (Dewasa)",
      );
      assert.equal(
        getKategoriPelayananUtama(wDewasa.sasaran_individu as SasaranIndividu),
        "K3",
        "Kategori pelayanan K3 untuk Dewasa",
      );
    },
  );

  await t.test("Cleanup data dummy pengujian", async () => {
    // Hapus alokasi dan notifikasi yang terbentuk selama pengujian
    await prisma.alokasi_nomor_antrean.deleteMany({
      where: {
        warga_id: { in: [wargaAktifP, wargaMeninggal, wargaPindah, wargaLakiLaki, wargaLansiaP, wargaBalitaP] },
      },
    });
    await prisma.notifikasi.deleteMany({
      where: {
        isi_notifikasi: { contains: String(timestamp) },
      },
    });
    await prisma.siklus_reproduksi.deleteMany({
      where: {
        warga_id: { in: [wargaAktifP, wargaMeninggal, wargaPindah, wargaLakiLaki, wargaLansiaP, wargaBalitaP] },
      },
    });
    await prisma.master_warga.deleteMany({
      where: {
        id: { in: [wargaAktifP, wargaMeninggal, wargaPindah, wargaLakiLaki, wargaLansiaP, wargaBalitaP] },
      },
    });
  });
});
