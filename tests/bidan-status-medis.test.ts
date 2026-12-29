/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, ...args: any[]) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, ...args);
};

import "./safety-sensor";

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  jenis_kelamin,
  kategori_pelayanan_skrining,
  status_antrean,
  status_keaktifan_warga,
  status_keluarga,
  status_pernikahan,
  domisili,
} from "@prisma/client";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
}

function makeYearsAgoDate(years: number): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear() - years, 0, 15));
}

test("Bidan Status Medis — Full Test Suite (sida_mukti_test)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    listStatusMedisWargaPaginated,
    getRiwayatStatusMedisByWargaId,
    updateStatusMedis,
    resolveStatusMedisDisabledReason,
  } = await import("../src/server/warga");
  const { getOperationalDate } = await import("../src/server/queue");

  const runToken = String(Date.now()).slice(-8);
  const testPrefix = `SMUJI_${runToken}`;
  const testNoKk = `33030101${runToken}`.slice(0, 16);
  const operationalDate = getOperationalDate();

  const createdWargaIds: number[] = [];
  const createdRiwayatPendaftaranIds: number[] = [];
  const createdAntreanIds: string[] = [];

  let wargaDewasaAktifId = 0;
  let wargaAnakPerempuanId = 0;
  let wargaLansiaPerempuanId = 0;
  let wargaPindahPerempuanId = 0;
  let wargaMeninggalPerempuanId = 0;
  let wargaLakiId = 0;
  let wargaAntreanAktifId = 0;
  let wargaAntreanSelesaiId = 0;

  let bidanName = "Bidan Desa";
  let bidanAccountId = 0;
  const startedAt = new Date();

  await t.test("0. Verifikasi tabel riwayat_status_medis dan setup data uji", async () => {
    const tableCheck = await prisma.$queryRaw<Array<{ exists: boolean }>>`
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'riwayat_status_medis'
      ) AS exists
    `;
    assert.equal(
      tableCheck[0]?.exists,
      true,
      "Tabel riwayat_status_medis wajib sudah dibuat melalui migrasi SQL di sida_mukti_test",
    );

    const bidanAccount = await prisma.akun_modul.findUnique({
      where: { nama_modul: "Bidan" },
    });
    assert.ok(bidanAccount, "Akun modul Bidan wajib tersedia di database testing");
    bidanAccountId = bidanAccount.id;

    const activeBidan = await prisma.bidan.findFirst({
      orderBy: { id: "asc" },
      select: { nama_bidan: true },
    });
    bidanName = activeBidan?.nama_bidan?.trim() || "Bidan Desa";

    const createTestWarga = async (data: {
      nikSuffix: string;
      nama: string;
      jk: jenis_kelamin;
      tglLahir: Date;
      rtRw: string;
      dom: domisili;
      status: status_keaktifan_warga;
      tglMeninggal?: Date;
    }) => {
      const nik = `3399${runToken}${data.nikSuffix}`.slice(0, 16);
      const row = await prisma.master_warga.create({
        data: {
          nik,
          nama: `${testPrefix} ${data.nama}`,
          jenis_kelamin: data.jk,
          tanggal_lahir: data.tglLahir,
          no_kk: testNoKk,
          status_keluarga:
            data.jk === jenis_kelamin.LAKI_LAKI
              ? status_keluarga.KEPALA_KELUARGA
              : status_keluarga.ISTRI,
          status_pernikahan: status_pernikahan.KAWIN,
          rt_rw: data.rtRw,
          domisili: data.dom,
          status_keaktifan_warga: data.status,
          tanggal_meninggal: data.tglMeninggal ?? null,
        },
      });
      createdWargaIds.push(row.id);
      return row.id;
    };

    wargaDewasaAktifId = await createTestWarga({
      nikSuffix: "0001",
      nama: "Ayu Dewasa",
      jk: jenis_kelamin.PEREMPUAN,
      tglLahir: makeYearsAgoDate(28),
      rtRw: "01/01",
      dom: domisili.WARGA_ASLI,
      status: status_keaktifan_warga.AKTIF,
    });

    wargaAnakPerempuanId = await createTestWarga({
      nikSuffix: "0002",
      nama: "Bila Anak",
      jk: jenis_kelamin.PEREMPUAN,
      tglLahir: makeYearsAgoDate(7),
      rtRw: "01/02",
      dom: domisili.WARGA_ASLI,
      status: status_keaktifan_warga.AKTIF,
    });

    wargaLansiaPerempuanId = await createTestWarga({
      nikSuffix: "0003",
      nama: "Cica Lansia",
      jk: jenis_kelamin.PEREMPUAN,
      tglLahir: makeYearsAgoDate(65),
      rtRw: "01/03",
      dom: domisili.WARGA_LUAR,
      status: status_keaktifan_warga.AKTIF,
    });

    wargaPindahPerempuanId = await createTestWarga({
      nikSuffix: "0004",
      nama: "Dina Pindah",
      jk: jenis_kelamin.PEREMPUAN,
      tglLahir: makeYearsAgoDate(30),
      rtRw: "01/04",
      dom: domisili.WARGA_ASLI,
      status: status_keaktifan_warga.PINDAH,
    });

    wargaMeninggalPerempuanId = await createTestWarga({
      nikSuffix: "0005",
      nama: "Eka Meninggal",
      jk: jenis_kelamin.PEREMPUAN,
      tglLahir: makeYearsAgoDate(35),
      rtRw: "01/05",
      dom: domisili.WARGA_ASLI,
      status: status_keaktifan_warga.MENINGGAL,
      tglMeninggal: new Date(),
    });

    wargaLakiId = await createTestWarga({
      nikSuffix: "0006",
      nama: "Fajar Laki",
      jk: jenis_kelamin.LAKI_LAKI,
      tglLahir: makeYearsAgoDate(30),
      rtRw: "01/01",
      dom: domisili.WARGA_ASLI,
      status: status_keaktifan_warga.AKTIF,
    });

    wargaAntreanAktifId = await createTestWarga({
      nikSuffix: "0007",
      nama: "Gita Antrean",
      jk: jenis_kelamin.PEREMPUAN,
      tglLahir: makeYearsAgoDate(26),
      rtRw: "01/01",
      dom: domisili.WARGA_ASLI,
      status: status_keaktifan_warga.AKTIF,
    });

    wargaAntreanSelesaiId = await createTestWarga({
      nikSuffix: "0008",
      nama: "Hana Selesai",
      jk: jenis_kelamin.PEREMPUAN,
      tglLahir: makeYearsAgoDate(27),
      rtRw: "01/01",
      dom: domisili.WARGA_ASLI,
      status: status_keaktifan_warga.AKTIF,
    });
  });

  await t.test("1. Filter daftar khusus Perempuan, default semua keaktifan, dan alasan disabled", async () => {
    const resAll = await listStatusMedisWargaPaginated({
      query: testPrefix,
      limit: 50,
      offset: 0,
      sort: "a-z",
    });

    const ids = resAll.warga.map((w) => w.id);
    assert.ok(!ids.includes(wargaLakiId), "Warga laki-laki tidak boleh muncul");
    assert.ok(ids.includes(wargaDewasaAktifId));
    assert.ok(ids.includes(wargaAnakPerempuanId));
    assert.ok(ids.includes(wargaLansiaPerempuanId));
    assert.ok(ids.includes(wargaPindahPerempuanId), "Warga Pindah wajib tetap terlihat");
    assert.ok(ids.includes(wargaMeninggalPerempuanId), "Warga Meninggal wajib tetap terlihat");

    const byId = new Map(resAll.warga.map((w) => [w.id, w]));
    assert.equal(byId.get(wargaDewasaAktifId)?.status_medis_disabled_reason, null);
    assert.equal(byId.get(wargaAnakPerempuanId)?.status_medis_disabled_reason, "Usia < 10 thn");
    assert.equal(byId.get(wargaLansiaPerempuanId)?.status_medis_disabled_reason, "Lansia ≥ 60 thn");
    assert.equal(byId.get(wargaPindahPerempuanId)?.status_medis_disabled_reason, "Status Pindah");
    assert.equal(byId.get(wargaMeninggalPerempuanId)?.status_medis_disabled_reason, "Status Meninggal");

    // Pencarian berdasarkan NIK partial
    const resByNik = await listStatusMedisWargaPaginated({
      query: `${runToken}0003`,
      limit: 20,
      offset: 0,
    });
    assert.equal(resByNik.warga.length, 1);
    assert.equal(resByNik.warga[0]?.id, wargaLansiaPerempuanId);

    // Filter Domisili = Warga Luar
    const resLuar = await listStatusMedisWargaPaginated({
      query: testPrefix,
      domisili: "Warga Luar",
      limit: 20,
      offset: 0,
    });
    assert.deepEqual(resLuar.warga.map((w) => w.id), [wargaLansiaPerempuanId]);

    // Filter RW = 02
    const resRw02 = await listStatusMedisWargaPaginated({
      query: testPrefix,
      rw: "02",
      limit: 20,
      offset: 0,
    });
    assert.deepEqual(resRw02.warga.map((w) => w.id), [wargaAnakPerempuanId]);

    // Sorting Z-A
    const resZa = await listStatusMedisWargaPaginated({
      query: testPrefix,
      sort: "z-a",
      limit: 20,
      offset: 0,
    });
    assert.equal(resZa.warga[0]?.id, wargaAntreanSelesaiId);

    // Unit check prioritas alasan nonaktif
    assert.equal(resolveStatusMedisDisabledReason({ status_keaktifan_warga: "Meninggal", usia: 70 }, true), "Status Meninggal");
    assert.equal(resolveStatusMedisDisabledReason({ status_keaktifan_warga: "Pindah", usia: 25 }, true), "Status Pindah");
    assert.equal(resolveStatusMedisDisabledReason({ status_keaktifan_warga: "Aktif", usia: 9 }, true), "Usia < 10 thn");
    assert.equal(resolveStatusMedisDisabledReason({ status_keaktifan_warga: "Aktif", usia: 60 }, true), "Lansia ≥ 60 thn");
    assert.equal(resolveStatusMedisDisabledReason({ status_keaktifan_warga: "Aktif", usia: 25 }, true), "Dalam Antrean");
    assert.equal(resolveStatusMedisDisabledReason({ status_keaktifan_warga: "Aktif", usia: 25 }, false), null);
  });

  await t.test("2. Penguncian antrean hari ini untuk MENUNGGU, DIPANGGIL, SEDANG_DIPERIKSA, DILEWATI vs SELESAI", async () => {
    // Cari nomor antrean aman yang belum terpakai hari ini
    const maxQueue = await prisma.antrean.aggregate({
      where: {
        tanggal_operasional: operationalDate,
        kategori: kategori_pelayanan_skrining.KLUSTER_3,
      },
      _max: { nomor_antrean: true },
    });
    const baseNum = (maxQueue._max.nomor_antrean ?? 900) + 50;

    const rpAktif = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaAntreanAktifId,
        rt_rw_saat_daftar: "01/01",
        nomor_antrean: `B-${baseNum}`,
        sasaran_saat_daftar: "Dewasa",
        status_antrean: status_antrean.MENUNGGU,
        tanggal_pendaftaran: operationalDate,
      },
    });
    createdRiwayatPendaftaranIds.push(rpAktif.id);

    const antAktif = await prisma.antrean.create({
      data: {
        riwayat_pendaftaran_id: rpAktif.id,
        nomor_antrean: baseNum,
        kategori: kategori_pelayanan_skrining.KLUSTER_3,
        status: status_antrean.MENUNGGU,
        tanggal_operasional: operationalDate,
      },
    });
    createdAntreanIds.push(antAktif.id);

    const rpSelesai = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaAntreanSelesaiId,
        rt_rw_saat_daftar: "01/01",
        nomor_antrean: `B-${baseNum + 1}`,
        sasaran_saat_daftar: "Dewasa",
        status_antrean: status_antrean.SELESAI,
        tanggal_pendaftaran: operationalDate,
        waktu_selesai: new Date(),
      },
    });
    createdRiwayatPendaftaranIds.push(rpSelesai.id);

    const antSelesai = await prisma.antrean.create({
      data: {
        riwayat_pendaftaran_id: rpSelesai.id,
        nomor_antrean: baseNum + 1,
        kategori: kategori_pelayanan_skrining.KLUSTER_3,
        status: status_antrean.SELESAI,
        tanggal_operasional: operationalDate,
      },
    });
    createdAntreanIds.push(antSelesai.id);

    const lockingStatuses: status_antrean[] = [
      status_antrean.MENUNGGU,
      status_antrean.DIPANGGIL,
      status_antrean.SEDANG_DIPERIKSA,
      status_antrean.DILEWATI,
    ];

    for (const qStatus of lockingStatuses) {
      await prisma.antrean.update({
        where: { id: antAktif.id },
        data: { status: qStatus },
      });
      await prisma.riwayat_pendaftaran.update({
        where: { id: rpAktif.id },
        data: { status_antrean: qStatus },
      });

      const listRes = await listStatusMedisWargaPaginated({
        query: `${testPrefix} Gita`,
        limit: 10,
      });
      assert.equal(listRes.warga[0]?.sedang_dalam_antrean, true, `Status ${qStatus} wajib mengunci UI`);
      assert.equal(listRes.warga[0]?.status_medis_disabled_reason, "Dalam Antrean");

      await assert.rejects(
        async () => {
          await updateStatusMedis(
            wargaAntreanAktifId,
            { status_medis: "Ibu Hamil" },
            { actorModule: "Bidan" },
          );
        },
        /sedang berada dalam antrean hari ini/,
        `Backend wajib menolak pembaruan saat antrean berstatus ${qStatus}`,
      );
    }

    // Saat antrean SELESAI, warga tidak lagi dikunci dan dapat diperbarui
    const listSelesai = await listStatusMedisWargaPaginated({
      query: `${testPrefix} Hana`,
      limit: 10,
    });
    assert.equal(listSelesai.warga[0]?.sedang_dalam_antrean, false);
    assert.equal(listSelesai.warga[0]?.status_medis_disabled_reason, null);

    const updatedSelesai = await updateStatusMedis(
      wargaAntreanSelesaiId,
      { status_medis: "Ibu Hamil" },
      { actorModule: "Bidan" },
    );
    assert.equal(updatedSelesai.status_medis, "Ibu Hamil");
  });

  await t.test("3. Validasi backend menolak bypass untuk laki-laki, < 10 thn, >= 60 thn, Meninggal, Pindah", async () => {
    await assert.rejects(
      async () => {
        await updateStatusMedis(wargaLakiId, { status_medis: "Ibu Hamil" }, { actorModule: "Bidan" });
      },
      /Perempuan/,
    );
    await assert.rejects(
      async () => {
        await updateStatusMedis(wargaLakiId, { status_medis: null }, { actorModule: "Bidan" });
      },
      /Perempuan/,
    );
    await assert.rejects(
      async () => {
        await updateStatusMedis(wargaAnakPerempuanId, { status_medis: "Ibu Hamil" }, { actorModule: "Bidan" });
      },
      /di bawah 10 tahun/,
    );
    await assert.rejects(
      async () => {
        await updateStatusMedis(wargaLansiaPerempuanId, { status_medis: "Ibu Hamil" }, { actorModule: "Bidan" });
      },
      /60 tahun atau lebih/,
    );
    await assert.rejects(
      async () => {
        await updateStatusMedis(wargaMeninggalPerempuanId, { status_medis: "Ibu Hamil" }, { actorModule: "Bidan" });
      },
      /Meninggal/,
    );
    await assert.rejects(
      async () => {
        await updateStatusMedis(wargaPindahPerempuanId, { status_medis: "Ibu Hamil" }, { actorModule: "Bidan" });
      },
      /Pindah/,
    );
  });

  await t.test("4. Anti self-notification Bidan, riwayat kronologis, snapshot bulan berjalan vs bulan lalu, dan Meja Pendaftaran satu log", async () => {
    // Sisipkan snapshot bulan lalu (immutable) & bulan berjalan
    const now = new Date();
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
    }).formatToParts(now);
    const y = parseInt(parts.find((p) => p.type === "year")!.value, 10);
    const m = parseInt(parts.find((p) => p.type === "month")!.value, 10);
    const currentMonthDate = new Date(Date.UTC(y, m - 1, 1));
    const prevMonthDate = new Date(Date.UTC(y, m - 2, 1));

    await prisma.snapshot_sasaran_bulanan.createMany({
      data: [
        {
          warga_id: wargaDewasaAktifId,
          bulan_tahun: prevMonthDate,
          status_keaktifan_snapshot: status_keaktifan_warga.AKTIF,
          sasaran_individu_snapshot: "Dewasa",
          status_medis_snapshot: null,
          rt_rw_snapshot: "01/01",
          nama_snapshot: `${testPrefix} Ayu Dewasa`,
          jenis_kelamin_snapshot: jenis_kelamin.PEREMPUAN,
          tanggal_lahir_snapshot: makeYearsAgoDate(28),
          no_kk_snapshot: testNoKk,
        },
        {
          warga_id: wargaDewasaAktifId,
          bulan_tahun: currentMonthDate,
          status_keaktifan_snapshot: status_keaktifan_warga.AKTIF,
          sasaran_individu_snapshot: "Dewasa",
          status_medis_snapshot: null,
          rt_rw_snapshot: "01/01",
          nama_snapshot: `${testPrefix} Ayu Dewasa`,
          jenis_kelamin_snapshot: jenis_kelamin.PEREMPUAN,
          tanggal_lahir_snapshot: makeYearsAgoDate(28),
          no_kk_snapshot: testNoKk,
        },
      ],
    });

    // 4a. Ubah oleh Bidan: NULL -> Ibu Hamil
    await updateStatusMedis(
      wargaDewasaAktifId,
      { status_medis: "Ibu Hamil" },
      { actorModule: "Bidan" },
    );

    // Pastikan TIDAK ada notifikasi ke Bidan dari aksi Bidan sendiri
    const notifFromBidan = await prisma.notifikasi.findMany({
      where: {
        akun_modul_id: bidanAccountId,
        isi_notifikasi: { contains: `${testPrefix} Ayu Dewasa` },
      },
    });
    assert.equal(notifFromBidan.length, 0, "Perubahan oleh Bidan DILARANG mengirim notifikasi ke Bidan sendiri");

    // Pastikan log aktivitas Bidan tercatat tepat 1 kali
    const logsBidan = await prisma.log_aktivitas.findMany({
      where: {
        deskripsi_aktivitas: { contains: `${testPrefix} Ayu Dewasa` },
        jabatan_aktor_snapshot: "Bidan",
      },
    });
    assert.equal(logsBidan.length, 1);
    assert.equal(logsBidan[0]?.nama_aktor_snapshot, bidanName);

    // Verifikasi filter Sasaran = Ibu Hamil
    const filterHamil = await listStatusMedisWargaPaginated({
      query: testPrefix,
      sasaran_individu: "Ibu Hamil",
      limit: 20,
    });
    assert.ok(filterHamil.warga.some((w) => w.id === wargaDewasaAktifId));

    // Verifikasi snapshot bulan berjalan terupdate & bulan lalu tetap immutable
    const prevSnap = await prisma.snapshot_sasaran_bulanan.findUnique({
      where: {
        warga_id_bulan_tahun: {
          warga_id: wargaDewasaAktifId,
          bulan_tahun: prevMonthDate,
        },
      },
    });
    const currSnap = await prisma.snapshot_sasaran_bulanan.findUnique({
      where: {
        warga_id_bulan_tahun: {
          warga_id: wargaDewasaAktifId,
          bulan_tahun: currentMonthDate,
        },
      },
    });
    assert.equal(prevSnap?.status_medis_snapshot, null, "Snapshot bulan lampau wajib immutable");
    assert.equal(prevSnap?.sasaran_individu_snapshot, "Dewasa");
    assert.equal(currSnap?.status_medis_snapshot, "IBU_HAMIL", "Snapshot bulan berjalan wajib sinkron");
    assert.equal(currSnap?.sasaran_individu_snapshot, "Ibu Hamil");

    // 4b. Ubah oleh Meja Pendaftaran: Ibu Hamil -> Ibu Nifas
    await updateStatusMedis(
      wargaDewasaAktifId,
      { status_medis: "Ibu Nifas" },
      { actorModule: "Meja Pendaftaran" },
    );

    const notifFromPendaftaran = await prisma.notifikasi.findMany({
      where: {
        akun_modul_id: bidanAccountId,
        isi_notifikasi: { contains: `${testPrefix} Ayu Dewasa` },
      },
    });
    assert.equal(notifFromPendaftaran.length, 1, "Perubahan oleh Meja Pendaftaran tetap mengirim notifikasi ke Bidan");
    assert.equal(
      notifFromPendaftaran[0]?.isi_notifikasi,
      `Meja pendaftaran mengganti status medis Ibu Hamil bernama ${testPrefix} Ayu Dewasa ke status medis Ibu Nifas`,
    );

    const logsPendaftaran = await prisma.log_aktivitas.findMany({
      where: {
        deskripsi_aktivitas: { contains: `${testPrefix} Ayu Dewasa` },
        jabatan_aktor_snapshot: "Meja Pendaftaran",
      },
    });
    assert.equal(logsPendaftaran.length, 1, "Log aktivitas Meja Pendaftaran wajib tercatat satu kali saja");

    // 4c. Ubah oleh Bidan kembali ke NULL
    await updateStatusMedis(
      wargaDewasaAktifId,
      { status_medis: null },
      { actorModule: "Bidan" },
    );

    // Pastikan riwayat berurutan kronologis terbaru -> terlama (3 baris)
    const riwayat = await getRiwayatStatusMedisByWargaId(wargaDewasaAktifId);
    assert.equal(riwayat.length, 3);
    assert.equal(riwayat[0]?.status_medis_lama, "Ibu Nifas");
    assert.equal(riwayat[0]?.status_medis_baru, null);
    assert.equal(riwayat[0]?.diubah_oleh_modul, "Bidan");
    assert.equal(riwayat[1]?.status_medis_lama, "Ibu Hamil");
    assert.equal(riwayat[1]?.status_medis_baru, "Ibu Nifas");
    assert.equal(riwayat[1]?.diubah_oleh_modul, "Meja Pendaftaran");
    assert.equal(riwayat[2]?.status_medis_lama, null);
    assert.equal(riwayat[2]?.status_medis_baru, "Ibu Hamil");
    assert.equal(riwayat[2]?.diubah_oleh_modul, "Bidan");
  });

  await t.test("5. Kontrak statis keamanan, UI modal, penghapusan teks lama, dan sinkronisasi Meja Pendaftaran", () => {
    const bidanLayout = readRepoFile("src/app/bidan/layout.tsx");
    assert.ok(
      bidanLayout.indexOf('label: "Data Warga"') <
        bidanLayout.indexOf('label: "Status Ibu"') &&
        bidanLayout.indexOf('label: "Status Ibu"') <
          bidanLayout.indexOf('label: "Wilayah RT/RW"') &&
        bidanLayout.indexOf('label: "Wilayah RT/RW"') <
          bidanLayout.indexOf('label: "Aturan Status Usia"') &&
        bidanLayout.indexOf('label: "Aturan Status Usia"') <
          bidanLayout.indexOf('label: "Warga Belum Skrining"') &&
        bidanLayout.indexOf('label: "Warga Belum Skrining"') <
          bidanLayout.indexOf('label: "Laporan Sasaran"') &&
        bidanLayout.indexOf('label: "Laporan Sasaran"') <
          bidanLayout.indexOf('label: "Hasil Skrining"') &&
        bidanLayout.indexOf('label: "Hasil Skrining"') <
          bidanLayout.indexOf('label: "Laporan"'),
      "Urutan submenu Master Warga dan Pelaporan wajib sesuai spesifikasi Opsi B",
    );

    const wargaCards = readRepoFile("src/components/bidan/master-warga/warga-cards-section.tsx");
    assert.ok(
      !wargaCards.includes("Field status medis hanya dikelola oleh Kader di Meja Pendaftaran"),
      "Kotak info lama status medis pada Edit Warga wajib sudah dihapus",
    );
    assert.ok(
      !wargaCards.includes("None (Status Usia)"),
      "Label info lama None (Status Usia) pada Edit Warga wajib sudah dihapus",
    );

    const listRoute = readRepoFile("src/app/api/bidan/master-warga/status-medis/route.ts");
    assert.ok(listRoute.includes("requireBidanModule()"));
    assert.ok(listRoute.includes("no-store"));

    const riwayatRoute = readRepoFile("src/app/api/bidan/master-warga/status-medis/[wargaId]/riwayat/route.ts");
    assert.ok(riwayatRoute.includes("requireBidanModule()"));
    assert.ok(riwayatRoute.includes("no-store"));

    const pendaftaranStatusRoute = readRepoFile("src/app/api/warga/[wargaId]/status-medis/route.ts");
    assert.ok(pendaftaranStatusRoute.includes("requireRegistrationDesk()"));
    assert.ok(pendaftaranStatusRoute.includes('actorModule: "Meja Pendaftaran"'));
    assert.ok(
      !pendaftaranStatusRoute.includes("recordLogAktivitas("),
      "Tidak boleh ada pencatatan log ganda di route status-medis Meja Pendaftaran",
    );

    const actionsFile = readRepoFile("src/server/actions.ts");
    assert.ok(
      actionsFile.includes('session.user.module === "Bidan" ? "Bidan" : "Meja Pendaftaran"'),
      "Aktor pengubah pada updateStatusMedisAction wajib ditentukan dari session.user.module",
    );

    const modalFile = readRepoFile("src/components/bidan/master-warga/status-medis-modal.tsx");
    assert.ok(modalFile.includes("hideCloseButton={true}"));
    assert.ok(modalFile.includes("closeOnBackdropClick={false}"));
    assert.ok(modalFile.includes("closeOnEsc={false}"));
    assert.ok(modalFile.includes("Status sedang diperbarui"));
    assert.ok(modalFile.includes("Status Telah Diperbarui"));
    assert.ok(modalFile.includes("None (Kembali ke status Usia)"));
    assert.ok(modalFile.includes("backdrop-blur-md"));
    assert.ok(
      modalFile.includes("warga.status_medis_disabled_reason !== null"),
      "Modal wajib tetap membaca status_medis_disabled_reason untuk mengunci pilihan dan tombol Pilih",
    );
    assert.ok(
      modalFile.includes("disabled={isSubmitting || isIneligible}"),
      "Dropdown status medis wajib tetap nonaktif untuk warga tidak memenuhi syarat/dalam antrean",
    );
    assert.ok(
      modalFile.includes(
        "Status medis tidak dapat diperbarui bagi warga berusia < ${ambang.statusMedisMinTahun} tahun atau ≥ ${ambang.lansiaMinTahun} tahun, berstatus Meninggal/Pindah, maupun yang sedang berada dalam antrean hari ini (belum berstatus Selesai).",
      ),
      "Modal wajib menampilkan pesan dinamis lengkap alasan tidak dapat diperbarui di bawah dropdown",
    );
    assert.ok(
      modalFile.includes("isIneligible ?"),
      "Pesan nonaktif wajib menggantikan teks petunjuk perubahan ketika warga tidak memenuhi syarat/terkunci",
    );
    assert.ok(
      modalFile.includes("Pilih status medis yang berbeda dari status saat ini untuk menyimpan perubahan."),
      "Teks petunjuk perubahan wajib tetap ditampilkan untuk warga yang memenuhi syarat saat pilihan belum berubah",
    );

    const statusMedisContainer = readRepoFile("src/components/bidan/master-warga/status-medis-container.tsx");
    assert.ok(
      !statusMedisContainer.includes("getDisabledReasonBadgeClass"),
      "Badge alasan nonaktif wajib sudah dihapus dari kartu depan Status Medis",
    );
    assert.ok(
      !statusMedisContainer.includes("status_medis_disabled_reason"),
      "Kartu depan Status Medis tidak boleh mengunci atau menampilkan badge berdasarkan status_medis_disabled_reason",
    );
    assert.ok(
      !statusMedisContainer.includes("disabled={isDisabled}"),
      "Tombol Edit Status Medis di kartu depan wajib selalu aktif untuk melihat riwayat",
    );
    assert.ok(
      statusMedisContainer.includes("onClick={() => setSelectedWarga(warga)}"),
      "Tombol Edit Status Medis wajib selalu membuka pop-up untuk seluruh warga perempuan",
    );
    assert.ok(
      statusMedisContainer.includes("Edit Status Medis"),
      "Label tombol Edit Status Medis wajib tetap dipertahankan",
    );

    const pendaftaranContainer = readRepoFile("src/components/pendaftaran/pendaftaran-container.tsx");
    assert.ok(pendaftaranContainer.includes("openKonfirmasiWithFreshData"));
    assert.ok(pendaftaranContainer.includes("document.hidden"));
    assert.ok(pendaftaranContainer.includes("/api/meja-pendaftaran/warga?id="));
  });

  await t.test("6. Cleanup seluruh data uji di sida_mukti_test", async () => {
    if (createdAntreanIds.length > 0) {
      await prisma.antrean.deleteMany({ where: { id: { in: createdAntreanIds } } });
    }
    if (createdRiwayatPendaftaranIds.length > 0) {
      await prisma.riwayat_pendaftaran.deleteMany({
        where: { id: { in: createdRiwayatPendaftaranIds } },
      });
    }
    if (createdWargaIds.length > 0) {
      await prisma.riwayat_status_medis.deleteMany({
        where: { warga_id: { in: createdWargaIds } },
      });
      await prisma.snapshot_sasaran_bulanan.deleteMany({
        where: { warga_id: { in: createdWargaIds } },
      });
      await prisma.siklus_reproduksi.deleteMany({
        where: { warga_id: { in: createdWargaIds } },
      });
      await prisma.master_warga.deleteMany({
        where: { id: { in: createdWargaIds } },
      });
    }

    await prisma.notifikasi.deleteMany({
      where: {
        isi_notifikasi: { contains: testPrefix },
      },
    });
    await prisma.log_aktivitas.deleteMany({
      where: {
        deskripsi_aktivitas: { contains: testPrefix },
        waktu_aktivitas: { gte: startedAt },
      },
    });

    // Pastikan tidak ada residu warga uji
    const leftover = await prisma.master_warga.count({
      where: { nama: { startsWith: testPrefix } },
    });
    assert.equal(leftover, 0, "Seluruh data uji wajib bersih dari sida_mukti_test");
  });
});
