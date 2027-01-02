/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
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

function makeMonthsAgoDate(months: number): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months, 15));
}

test("Bidan Status Medis — Full Test Suite (sida_mukti_test)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    listStatusMedisWargaPaginated,
    getRiwayatStatusMedisByWargaId,
    updateStatusMedis,
    updateStatusKeaktifan,
    resolveStatusMedisDisabledReason,
  } = await import("../src/server/warga");
  const {
    addCalendarDays,
    addCalendarMonths,
    dbDateToYmd,
    enrichRiwayatStatusMedisEpisodes,
    getTodayJakartaYmd,
    hitungPeriodeStatusAktif,
    timestampToJakartaYmd,
  } = await import("../src/lib/status-medis-periode");
  const {
    createStatusMedisRefinedSchema,
    updateStatusMedisSchema,
  } = await import("../src/lib/validations/warga");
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
  let wargaBayiPerempuanId = 0;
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

    wargaBayiPerempuanId = await createTestWarga({
      nikSuffix: "0009",
      nama: "Aira Bayi",
      jk: jenis_kelamin.PEREMPUAN,
      tglLahir: makeMonthsAgoDate(5),
      rtRw: "01/01",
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
    assert.equal(byId.get(wargaBayiPerempuanId)?.status_medis_disabled_reason, "Usia < 10 thn");
    assert.equal(byId.get(wargaLansiaPerempuanId)?.status_medis_disabled_reason, "Lansia ≥ 60 thn");
    assert.equal(byId.get(wargaPindahPerempuanId)?.status_medis_disabled_reason, "Status Pindah");
    assert.equal(byId.get(wargaMeninggalPerempuanId)?.status_medis_disabled_reason, "Status Meninggal");

    // Verifikasi properti turunan virtual status_usia dari server
    assert.equal(byId.get(wargaDewasaAktifId)?.status_usia, "Dewasa");
    assert.equal(byId.get(wargaAnakPerempuanId)?.status_usia, "Anak");
    assert.equal(byId.get(wargaBayiPerempuanId)?.status_usia, "Bayi");
    assert.ok(
      (byId.get(wargaBayiPerempuanId)?.usia_bulan ?? 99) < 12,
      "Warga bayi uji wajib berusia di bawah 12 bulan",
    );
    assert.equal(byId.get(wargaLansiaPerempuanId)?.status_usia, "Lansia");
    assert.equal(byId.get(wargaPindahPerempuanId)?.status_usia, "Dewasa");
    assert.equal(byId.get(wargaMeninggalPerempuanId)?.status_usia, "Dewasa");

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

    // Verifikasi filter Sasaran = Ibu Hamil dan status_usia tetap terpisah (Dewasa)
    const filterHamil = await listStatusMedisWargaPaginated({
      query: testPrefix,
      sasaran_individu: "Ibu Hamil",
      limit: 20,
    });
    const ayuHamil = filterHamil.warga.find((w) => w.id === wargaDewasaAktifId);
    assert.ok(ayuHamil);
    assert.equal(ayuHamil.sasaran_individu, "Ibu Hamil");
    assert.equal(
      ayuHamil.status_usia,
      "Dewasa",
      "Properti status_usia wajib tetap menunjukkan kategori usia walau status_medis aktif",
    );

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
      bidanLayout.indexOf('label: "Import Warga"') <
        bidanLayout.indexOf('label: "Tambah Warga"') &&
        bidanLayout.indexOf('label: "Tambah Warga"') <
          bidanLayout.indexOf('label: "Wilayah RT/RW"') &&
        bidanLayout.indexOf('label: "Wilayah RT/RW"') <
          bidanLayout.indexOf('label: "Data Warga"') &&
        bidanLayout.indexOf('label: "Data Warga"') <
          bidanLayout.indexOf('label: "Laporan Sasaran"') &&
        bidanLayout.indexOf('label: "Laporan Sasaran"') <
          bidanLayout.indexOf('label: "Status Ibu"') &&
        bidanLayout.indexOf('label: "Status Ibu"') <
          bidanLayout.indexOf('label: "Aturan Status Usia"') &&
        bidanLayout.indexOf('label: "Aturan Status Usia"') <
          bidanLayout.indexOf('label: "Warga Belum Skrining"') &&
        bidanLayout.indexOf('label: "Warga Belum Skrining"') <
          bidanLayout.indexOf('label: "Hasil Skrining"') &&
        bidanLayout.indexOf('label: "Hasil Skrining"') <
          bidanLayout.indexOf('label: "Laporan"'),
      "Urutan submenu Master Data, Master Warga, dan Pelaporan wajib sesuai layout Bidan terkini",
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
    assert.ok(
      modalFile.includes("bg-gray-100 text-gray-700 border-gray-200"),
      "Badge 3 status medis pada pop-up wajib memakai warna abu-abu netral seragam",
    );
    assert.ok(
      !modalFile.includes("bg-rose-50") &&
        !modalFile.includes("bg-purple-50") &&
        !modalFile.includes("bg-sky-50"),
      "Pop-up tidak boleh lagi memakai warna merah/ungu/biru berbeda untuk 3 status medis",
    );
    assert.ok(
      !modalFile.includes("Usia &amp; Sasaran Saat Ini") &&
        modalFile.includes("Status Usia") &&
        modalFile.includes("Status Medis") &&
        modalFile.includes("warga.status_usia"),
      "Ringkasan identitas pop-up wajib memisahkan Usia, Status Usia, dan Status Medis",
    );
    assert.ok(
      modalFile.includes("`${usiaBulan} bulan`") &&
        modalFile.includes('new Set(["Bayi", "Balita", "Apras"])'),
      "Ringkasan identitas pop-up wajib memformat usia dalam satuan bulan untuk Bayi, Balita, dan Apras",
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
    assert.ok(
      statusMedisContainer.includes("bg-gray-100 text-gray-700 border-gray-200"),
      "Badge 3 status medis di kartu depan wajib memakai warna abu-abu netral seragam",
    );
    assert.ok(
      !statusMedisContainer.includes("bg-rose-50") &&
        !statusMedisContainer.includes("bg-purple-50") &&
        !statusMedisContainer.includes("bg-sky-50"),
      "Kartu depan tidak boleh lagi memakai warna merah/ungu/biru berbeda untuk 3 status medis",
    );
    assert.ok(
      !statusMedisContainer.includes("periode_status") &&
        !statusMedisContainer.includes("Tanggal mulai belum tercatat") &&
        !statusMedisContainer.includes("Tercatat sejak") &&
        !statusMedisContainer.includes("Perlu tinjau") &&
        !statusMedisContainer.includes("Non-aktif"),
      "Kartu depan tidak boleh lagi menampilkan baris teks periode, badge Perlu tinjau, atau keterangan Non-aktif",
    );
    assert.ok(
      statusMedisContainer.indexOf("{/* 1. NIK */}") <
        statusMedisContainer.indexOf("{/* 2. Usia */}") &&
        statusMedisContainer.indexOf("{/* 2. Usia */}") <
          statusMedisContainer.indexOf("{/* 3. Status Usia") &&
        statusMedisContainer.indexOf("{/* 3. Status Usia") <
          statusMedisContainer.indexOf("{/* 4. Status Medis") &&
        statusMedisContainer.indexOf("{/* 4. Status Medis") <
          statusMedisContainer.indexOf("{/* 5. Keaktifan */}") &&
        statusMedisContainer.indexOf("{/* 5. Keaktifan */}") <
          statusMedisContainer.indexOf("{/* 6. RT/RW */}"),
      "Kartu depan wajib menampilkan tepat 6 baris identitas berurutan: NIK, Usia, Status Usia, Status Medis, Keaktifan, RT/RW",
    );
    assert.ok(
      statusMedisContainer.includes("warga.status_usia") &&
        statusMedisContainer.includes("`${usiaBulan} bulan`") &&
        statusMedisContainer.includes('new Set(["Bayi", "Balita", "Apras"])'),
      "Kartu depan wajib menampilkan status_usia dan memformat usia bulan untuk Bayi, Balita, dan Apras",
    );
    assert.ok(
      !statusMedisContainer.includes("warga.status_medis ?? warga.sasaran_individu"),
      "Kartu depan tidak boleh lagi menggabungkan status_medis dengan sasaran_individu",
    );
    assert.ok(
      statusMedisContainer.includes("text-gray-400 text-right") &&
        />\s*-\s*<\/span>/.test(statusMedisContainer),
      "Kartu depan wajib menampilkan tanda strip - polos saat status medis kosong",
    );
    assert.ok(
      !statusMedisContainer.includes("max-w-[125px]") &&
        !statusMedisContainer.includes("max-w-[140px]"),
      "Kartu depan tidak boleh memotong nilai Status Medis dengan max-width sempit",
    );
    const cardBodyStart = statusMedisContainer.indexOf("{/* Body Card:");
    const cardBodyEnd = statusMedisContainer.indexOf("Pop-up Edit Status Medis");
    assert.ok(cardBodyStart !== -1 && cardBodyEnd > cardBodyStart);
    const cardBodySection = statusMedisContainer.slice(cardBodyStart, cardBodyEnd);
    assert.ok(
      !cardBodySection.includes("truncate"),
      "Body dan tombol footer kartu depan tidak boleh memakai truncate (...)",
    );

    const pendaftaranContainer = readRepoFile("src/components/pendaftaran/pendaftaran-container.tsx");
    assert.ok(pendaftaranContainer.includes("openKonfirmasiWithFreshData"));
    assert.ok(pendaftaranContainer.includes("document.hidden"));
    assert.ok(pendaftaranContainer.includes("/api/meja-pendaftaran/warga?id="));
  });

  await t.test("5b. Unit test helper periode WIB, prioritas sumber, estimasi, dan validasi Zod lintas field", () => {
    // 1. Batas kalender WIB vs UTC (2026-12-28 20:00 UTC = 2026-12-29 03:00 WIB)
    assert.equal(timestampToJakartaYmd("2026-12-28T20:00:00.000Z"), "2026-12-29");
    assert.equal(dbDateToYmd(new Date("2026-12-28T00:00:00.000Z")), "2026-12-28");

    // 2. Normalisasi akhir bulan & tahun kabisat
    assert.equal(addCalendarMonths("2026-08-31", 6), "2027-02-28");
    assert.equal(addCalendarMonths("2027-08-31", 6), "2028-02-29");

    const refToday = "2026-12-29";

    // 3. Ibu Hamil normal (HPHT) & post-term (> 40 mgg tanpa angka negatif)
    const hamilNormal = hitungPeriodeStatusAktif({
      statusMedis: "Ibu Hamil",
      statusKeaktifanWarga: "Aktif",
      isLansia: false,
      activeCycle: { hpht: "2026-07-14", created_at: "2026-08-01T00:00:00.000Z" },
      riwayatRowsDesc: [],
      todayYmd: refToday,
    });
    assert.ok(hamilNormal);
    assert.equal(hamilNormal.sumber_kategori, "KLINIS_MANUAL");
    assert.equal(hamilNormal.sumber_kode, "MANUAL_HPHT");
    assert.equal(hamilNormal.durasi_hari, 168); // 24 mgg tepat
    assert.equal(hamilNormal.trimester, "TM II");
    assert.equal(hamilNormal.estimasi_selesai, addCalendarDays("2026-07-14", 280));
    assert.equal(hamilNormal.perlu_tinjau, false);
    assert.equal(hamilNormal.ringkasan_card, "24 mgg • Est. Apr 2027");

    // Estimasi dari skrining K2 (tanggal_kunjungan_pertama + usia_kehamilan_awal) -> prefix ±
    const hamilEstK2 = hitungPeriodeStatusAktif({
      statusMedis: "Ibu Hamil",
      statusKeaktifanWarga: "Aktif",
      isLansia: false,
      activeCycle: {
        tanggal_kunjungan_pertama: "2026-12-01",
        usia_kehamilan_awal: 20,
        created_at: "2026-12-01T00:00:00.000Z",
      },
      riwayatRowsDesc: [],
      todayYmd: refToday,
    });
    assert.ok(hamilEstK2);
    assert.equal(hamilEstK2.is_estimasi_klinis, true);
    assert.equal(hamilEstK2.sumber_kode, "DATA_KLINIS_K2");
    assert.ok(hamilEstK2.ringkasan_card.startsWith("±24 mgg"));

    // Post-term 41 minggu tepat (287 hari) -> format positif + Perlu tinjau
    const hamilPostTerm = hitungPeriodeStatusAktif({
      statusMedis: "Ibu Hamil",
      statusKeaktifanWarga: "Aktif",
      isLansia: false,
      activeCycle: { hpht: addCalendarDays(refToday, -287), created_at: "2026-04-01T00:00:00.000Z" },
      riwayatRowsDesc: [],
      todayYmd: refToday,
    });
    assert.ok(hamilPostTerm);
    assert.equal(hamilPostTerm.perlu_tinjau, true);
    assert.equal(hamilPostTerm.ringkasan_card, "41 mgg (melewati HPL)");
    assert.ok(!hamilPostTerm.ringkasan_card.includes("-"));
    assert.ok(!hamilPostTerm.sisa_atau_lewat_label?.includes("-"));

    // 4. Ibu Nifas: hari ke-18 normal, tepat 42 normal, 43 perlu tinjau
    const nifas18 = hitungPeriodeStatusAktif({
      statusMedis: "Ibu Nifas",
      statusKeaktifanWarga: "Aktif",
      isLansia: false,
      activeCycle: { created_at: "2026-12-01T00:00:00.000Z" },
      riwayatRowsDesc: [
        {
          id: 1,
          warga_id: 1,
          status_medis_lama: null,
          status_medis_baru: "Ibu Nifas",
          tanggal_mulai_efektif: addCalendarDays(refToday, -18),
          sumber_tanggal_mulai: "MANUAL_TANGGAL_BERSALIN",
          diubah_oleh_modul: "Bidan",
          nama_aktor_snapshot: "Bidan",
          diperbarui_pada: "2026-12-11T05:00:00.000Z",
        },
      ],
      todayYmd: refToday,
    });
    assert.equal(nifas18?.perlu_tinjau, false);
    assert.ok(nifas18?.ringkasan_card.startsWith("Hari ke-18"));

    const nifas42 = hitungPeriodeStatusAktif({
      statusMedis: "Ibu Nifas",
      statusKeaktifanWarga: "Aktif",
      isLansia: false,
      activeCycle: { created_at: "2026-10-01T00:00:00.000Z" },
      riwayatRowsDesc: [
        {
          id: 1,
          warga_id: 1,
          status_medis_lama: null,
          status_medis_baru: "Ibu Nifas",
          tanggal_mulai_efektif: addCalendarDays(refToday, -42),
          sumber_tanggal_mulai: "MANUAL_TANGGAL_BERSALIN",
          diubah_oleh_modul: "Bidan",
          nama_aktor_snapshot: "Bidan",
          diperbarui_pada: "2026-11-18T05:00:00.000Z",
        },
      ],
      todayYmd: refToday,
    });
    assert.equal(nifas42?.perlu_tinjau, false);

    const nifas45 = hitungPeriodeStatusAktif({
      statusMedis: "Ibu Nifas",
      statusKeaktifanWarga: "Aktif",
      isLansia: false,
      activeCycle: { created_at: "2026-10-01T00:00:00.000Z" },
      riwayatRowsDesc: [
        {
          id: 1,
          warga_id: 1,
          status_medis_lama: null,
          status_medis_baru: "Ibu Nifas",
          tanggal_mulai_efektif: addCalendarDays(refToday, -45),
          sumber_tanggal_mulai: "MANUAL_TANGGAL_BERSALIN",
          diubah_oleh_modul: "Bidan",
          nama_aktor_snapshot: "Bidan",
          diperbarui_pada: "2026-11-15T05:00:00.000Z",
        },
      ],
      todayYmd: refToday,
    });
    assert.equal(nifas45?.perlu_tinjau, true);
    assert.equal(nifas45?.ringkasan_card, "Hari ke-45 • Lewat 3 hr");

    // 5. Ibu Menyusui: ASI Eksklusif (< 6 bln), Lanjutan (6-24 bln), > 24 bln Perlu tinjau
    const menyusui4 = hitungPeriodeStatusAktif({
      statusMedis: "Ibu Menyusui",
      statusKeaktifanWarga: "Aktif",
      isLansia: false,
      activeCycle: { created_at: "2026-08-01T00:00:00.000Z" },
      riwayatRowsDesc: [
        {
          id: 1,
          warga_id: 1,
          status_medis_lama: null,
          status_medis_baru: "Ibu Menyusui",
          tanggal_mulai_efektif: "2026-08-15",
          sumber_tanggal_mulai: "MANUAL_TANGGAL_BERSALIN",
          diubah_oleh_modul: "Bidan",
          nama_aktor_snapshot: "Bidan",
          diperbarui_pada: "2026-08-15T05:00:00.000Z",
        },
      ],
      todayYmd: refToday,
    });
    assert.equal(menyusui4?.fase_menyusui, "ASI Eksklusif");
    assert.equal(menyusui4?.perlu_tinjau, false);
    assert.equal(menyusui4?.ringkasan_card, "4 bln • ASI Eks. s.d. Feb 2027");

    const menyusui26 = hitungPeriodeStatusAktif({
      statusMedis: "Ibu Menyusui",
      statusKeaktifanWarga: "Aktif",
      isLansia: false,
      activeCycle: { created_at: "2024-09-01T00:00:00.000Z" },
      riwayatRowsDesc: [
        {
          id: 1,
          warga_id: 1,
          status_medis_lama: null,
          status_medis_baru: "Ibu Menyusui",
          tanggal_mulai_efektif: "2024-10-01",
          sumber_tanggal_mulai: "MANUAL_TANGGAL_BERSALIN",
          diubah_oleh_modul: "Bidan",
          nama_aktor_snapshot: "Bidan",
          diperbarui_pada: "2024-10-01T05:00:00.000Z",
        },
      ],
      todayYmd: refToday,
    });
    assert.equal(menyusui26?.fase_menyusui, "Melewati 24 bulan");
    assert.equal(menyusui26?.perlu_tinjau, true);

    // 6. Fallback administratif vs belum tercatat vs tidak menganggap siklus_reproduksi.created_at sebagai mulai Nifas
    const nifasAdminFallback = hitungPeriodeStatusAktif({
      statusMedis: "Ibu Nifas",
      statusKeaktifanWarga: "Aktif",
      isLansia: false,
      activeCycle: { created_at: "2026-03-01T00:00:00.000Z" },
      riwayatRowsDesc: [
        {
          id: 2,
          warga_id: 1,
          status_medis_lama: "Ibu Hamil",
          status_medis_baru: "Ibu Nifas",
          diubah_oleh_modul: "Bidan",
          nama_aktor_snapshot: "Bidan",
          diperbarui_pada: "2026-12-12T03:00:00.000Z",
        },
      ],
      profilDataAwalNifasMenyusui: { tanggal_bersalin: "2024-05-01" }, // stale dari anak sebelumnya!
      todayYmd: refToday,
    });
    assert.equal(nifasAdminFallback?.sumber_kategori, "ADMINISTRATIF");
    assert.equal(nifasAdminFallback?.tanggal_mulai, "2026-12-12");
    assert.equal(nifasAdminFallback?.ringkasan_card, "Tercatat sejak 12 Des 2026");
    assert.equal(nifasAdminFallback?.tanggal_bersalin_prefill, null);
    assert.equal(nifasAdminFallback?.perlu_tinjau, false);

    const legacyTanpaRiwayat = hitungPeriodeStatusAktif({
      statusMedis: "Ibu Hamil",
      statusKeaktifanWarga: "Aktif",
      isLansia: false,
      activeCycle: { created_at: "2026-09-01T00:00:00.000Z" },
      riwayatRowsDesc: [],
      todayYmd: refToday,
    });
    assert.equal(legacyTanpaRiwayat?.sumber_kategori, "BELUM_TERCATAT");
    assert.equal(legacyTanpaRiwayat?.ringkasan_card, "Tanggal mulai belum tercatat");

    // 7. Non-aktif Pindah & Lansia
    const pindahSummary = hitungPeriodeStatusAktif({
      statusMedis: "Ibu Hamil",
      statusKeaktifanWarga: "Pindah",
      isLansia: false,
      activeCycle: { hpht: "2026-01-01", created_at: "2026-01-15T00:00:00.000Z" },
      riwayatRowsDesc: [],
      todayYmd: refToday,
    });
    assert.equal(pindahSummary?.is_nonaktif, true);
    assert.equal(pindahSummary?.label_nonaktif, "Non-aktif • Pindah");
    assert.equal(pindahSummary?.perlu_tinjau, false);

    const lansiaSummary = hitungPeriodeStatusAktif({
      statusMedis: "Ibu Menyusui",
      statusKeaktifanWarga: "Aktif",
      isLansia: true,
      activeCycle: null,
      riwayatRowsDesc: [],
      todayYmd: refToday,
    });
    assert.equal(lansiaSummary?.is_nonaktif, true);
    assert.equal(lansiaSummary?.label_nonaktif, "Non-aktif • Usia Lansia");
    assert.equal(lansiaSummary?.perlu_tinjau, false);

    // 8. Enrich riwayat: Ibu Nifas -> Ibu Menyusui tidak 0 hari walau membawa tanggal_bersalin sama,
    //    dan data meninggal lama tanpa baris penutup terkunci di tanggal_meninggal.
    const enrichedChain = enrichRiwayatStatusMedisEpisodes({
      rowsDesc: [
        {
          id: 2,
          warga_id: 99,
          status_medis_lama: "Ibu Nifas",
          status_medis_baru: "Ibu Menyusui",
          tanggal_mulai_efektif: "2026-11-01",
          sumber_tanggal_mulai: "MANUAL_TANGGAL_BERSALIN",
          diubah_oleh_modul: "Bidan",
          nama_aktor_snapshot: "Bidan",
          diperbarui_pada: "2026-12-13T05:00:00.000Z",
        },
        {
          id: 1,
          warga_id: 99,
          status_medis_lama: null,
          status_medis_baru: "Ibu Nifas",
          tanggal_mulai_efektif: "2026-11-01",
          sumber_tanggal_mulai: "MANUAL_TANGGAL_BERSALIN",
          diubah_oleh_modul: "Bidan",
          nama_aktor_snapshot: "Bidan",
          diperbarui_pada: "2026-11-02T05:00:00.000Z",
        },
      ],
      statusKeaktifanWarga: "Aktif",
      todayYmd: refToday,
    });
    assert.equal(enrichedChain[1]?.durasi_hari, 42);
    assert.equal(enrichedChain[1]?.durasi_label, "Berlangsung 42 hr");
    assert.equal(enrichedChain[0]?.masih_berlangsung, true);

    const enrichedLegacyDeceased = enrichRiwayatStatusMedisEpisodes({
      rowsDesc: [
        {
          id: 1,
          warga_id: 100,
          status_medis_lama: null,
          status_medis_baru: "Ibu Hamil",
          tanggal_mulai_efektif: "2026-06-01",
          sumber_tanggal_mulai: "MANUAL_HPHT",
          diubah_oleh_modul: "Bidan",
          nama_aktor_snapshot: "Bidan",
          diperbarui_pada: "2026-07-01T05:00:00.000Z",
        },
      ],
      statusKeaktifanWarga: "Meninggal",
      tanggalMeninggal: "2026-09-09T05:00:00.000Z",
      todayYmd: refToday,
    });
    assert.equal(enrichedLegacyDeceased[0]?.masih_berlangsung, false);
    assert.equal(enrichedLegacyDeceased[0]?.berakhir_pada, "2026-09-09");
    assert.equal(enrichedLegacyDeceased[0]?.durasi_hari, 100);

    // 9. Validasi Zod: kompatibel ke belakang + lintas field
    assert.equal(updateStatusMedisSchema.safeParse({ status_medis: "Ibu Hamil" }).success, true);
    assert.equal(updateStatusMedisSchema.safeParse({ status_medis: null }).success, true);

    const parsedCatatan = updateStatusMedisSchema.parse({
      status_medis: "Ibu Hamil",
      catatan_status: "  Kontrol\u0000rutin  ",
    });
    assert.equal(parsedCatatan.catatan_status, "Kontrol rutin");

    const refined = createStatusMedisRefinedSchema(
      "Perempuan",
      28,
      null,
      new Date("1998-01-15T00:00:00.000Z"),
    );
    const todayWib = getTodayJakartaYmd();
    assert.equal(
      refined.safeParse({ status_medis: "Ibu Hamil", hpht: addCalendarDays(todayWib, 1) }).success,
      false,
    );
    assert.equal(
      refined.safeParse({ status_medis: "Ibu Hamil", hpht: "2026-02-30" }).success,
      false,
    );
    assert.equal(
      refined.safeParse({ status_medis: "Ibu Hamil", hpht: "1999-05-01" }).success,
      false,
    );
    assert.equal(
      refined.safeParse({ status_medis: "Ibu Hamil", hpht: addCalendarDays(todayWib, -800) }).success,
      false,
    );
    assert.equal(
      refined.safeParse({ status_medis: "Ibu Nifas", hpht: addCalendarDays(todayWib, -10) }).success,
      false,
    );
    assert.equal(
      refined.safeParse({ status_medis: "Ibu Hamil", tanggal_bersalin: addCalendarDays(todayWib, -10) }).success,
      false,
    );
    assert.equal(
      refined.safeParse({ status_medis: null, tanggal_mulai_efektif: addCalendarDays(todayWib, -10) }).success,
      false,
    );
    assert.equal(
      refined.safeParse({ status_medis: "Ibu Nifas", tanggal_bersalin: addCalendarDays(todayWib, -1900) }).success,
      false,
    );
  });

  await t.test("5c. Integrasi DB: kolom migrasi baru, edit periode tanpa transisi duplikat, profil valid/stale, non-aktif, dan penutup Meninggal", async () => {
    // 1. Verifikasi seluruh kolom aditif baru sudah ada dan nullable
    const newColumns = await prisma.$queryRaw<
      Array<{ table_name: string; column_name: string; is_nullable: string }>
    >`
      SELECT table_name, column_name, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND (
          (table_name = 'riwayat_status_medis' AND column_name IN ('tanggal_mulai_efektif', 'estimasi_selesai', 'sumber_tanggal_mulai', 'catatan_status'))
          OR (table_name = 'siklus_reproduksi' AND column_name IN ('hpht', 'hpl_estimasi'))
        )
      ORDER BY table_name, column_name
    `;
    assert.equal(newColumns.length, 6, "Seluruh 6 kolom baru wajib tersedia di sida_mukti_test");
    for (const col of newColumns) {
      assert.equal(col.is_nullable, "YES", `Kolom ${col.table_name}.${col.column_name} wajib nullable`);
    }

    const todayWib = getTodayJakartaYmd();
    const createExtraWarga = async (
      suffix: string,
      nama: string,
      age: number,
      status: status_keaktifan_warga = status_keaktifan_warga.AKTIF,
    ) => {
      const row = await prisma.master_warga.create({
        data: {
          nik: `3398${runToken}${suffix}`.slice(0, 16),
          nama: `${testPrefix} ${nama}`,
          jenis_kelamin: jenis_kelamin.PEREMPUAN,
          tanggal_lahir: makeYearsAgoDate(age),
          no_kk: testNoKk,
          status_keluarga: status_keluarga.ISTRI,
          status_pernikahan: status_pernikahan.KAWIN,
          rt_rw: "01/01",
          domisili: domisili.WARGA_ASLI,
          status_keaktifan_warga: status,
        },
      });
      createdWargaIds.push(row.id);
      return row.id;
    };

    // 2. Warga baru: simpan HPHT + edit periode di status aktif yang sama tanpa membuat baris transisi ganda
    const wargaPeriodeId = await createExtraWarga("0101", "Intan Periode", 27);
    const hpht1 = addCalendarDays(todayWib, -140); // 20 minggu lalu
    const hpht2 = addCalendarDays(todayWib, -168); // koreksi 24 minggu lalu

    await updateStatusMedis(
      wargaPeriodeId,
      { status_medis: "Ibu Hamil", hpht: hpht1, catatan_status: "Kunjungan awal" },
      { actorModule: "Bidan" },
    );

    const cycleAfterHamil = await prisma.siklus_reproduksi.findFirst({
      where: { warga_id: wargaPeriodeId, is_active: true },
    });
    assert.equal(dbDateToYmd(cycleAfterHamil?.hpht), hpht1);
    assert.equal(dbDateToYmd(cycleAfterHamil?.hpl_estimasi), addCalendarDays(hpht1, 280));

    // Koreksi HPHT pada status aktif yang sama -> TIDAK boleh menambah baris riwayat kedua
    await updateStatusMedis(
      wargaPeriodeId,
      { status_medis: "Ibu Hamil", hpht: hpht2, catatan_status: "Koreksi HPHT" },
      { actorModule: "Bidan" },
    );

    const riwayatSetelahKoreksi = await getRiwayatStatusMedisByWargaId(wargaPeriodeId);
    assert.equal(riwayatSetelahKoreksi.length, 1, "Koreksi periode pada status yang sama dilarang membuat baris transisi duplikat");
    assert.equal(riwayatSetelahKoreksi[0]?.tanggal_mulai_efektif, hpht2);
    assert.equal(riwayatSetelahKoreksi[0]?.catatan_status, "Koreksi HPHT");

    const listPeriode = await listStatusMedisWargaPaginated({ query: `${testPrefix} Intan`, limit: 10 });
    assert.equal(listPeriode.warga[0]?.periode_status?.sumber_kode, "MANUAL_HPHT");
    assert.equal(listPeriode.warga[0]?.periode_status?.durasi_hari, 168);

    // Transisi Ibu Hamil -> Ibu Nifas (tanggal bersalin hari ini) -> Ibu Menyusui (mewarisi otomatis)
    const tglBersalin = addCalendarDays(todayWib, -5);
    await updateStatusMedis(
      wargaPeriodeId,
      { status_medis: "Ibu Nifas", tanggal_bersalin: tglBersalin },
      { actorModule: "Bidan" },
    );
    await updateStatusMedis(
      wargaPeriodeId,
      { status_medis: "Ibu Menyusui" },
      { actorModule: "Bidan" },
    );

    const listMenyusui = await listStatusMedisWargaPaginated({ query: `${testPrefix} Intan`, limit: 10 });
    assert.equal(listMenyusui.warga[0]?.periode_status?.tanggal_mulai, tglBersalin);
    assert.equal(listMenyusui.warga[0]?.periode_status?.sumber_kode, "MANUAL_TANGGAL_BERSALIN");

    // 3. Transisi updateStatusKeaktifan -> Meninggal wajib mencatat baris penutup riwayat_status_medis
    const tglMeninggalIso = new Date().toISOString();
    await updateStatusKeaktifan(wargaPeriodeId, {
      status_keaktifan_warga: "Meninggal",
      tanggal_meninggal: tglMeninggalIso,
    });
    const riwayatMeninggal = await getRiwayatStatusMedisByWargaId(wargaPeriodeId);
    assert.equal(riwayatMeninggal[0]?.status_medis_lama, "Ibu Menyusui");
    assert.equal(riwayatMeninggal[0]?.status_medis_baru, null);
    assert.equal(riwayatMeninggal[0]?.sumber_tanggal_mulai, "PENUTUP_MENINGGAL");
    assert.equal(riwayatMeninggal[1]?.masih_berlangsung, false);

    // 4. Warga lama tanpa riwayat + Pindah + Lansia dengan status_medis tersimpan
    const wargaLegacyId = await createExtraWarga("0102", "Jeni Legacy", 29);
    await prisma.master_warga.update({
      where: { id: wargaLegacyId },
      data: { status_medis: "IBU_HAMIL" },
    });
    const listLegacy = await listStatusMedisWargaPaginated({ query: `${testPrefix} Jeni`, limit: 10 });
    assert.equal(listLegacy.warga[0]?.periode_status?.ringkasan_card, "Tanggal mulai belum tercatat");

    // Lengkapi HPHT untuk warga lama tanpa wajib ganti status
    await updateStatusMedis(
      wargaLegacyId,
      { status_medis: "Ibu Hamil", hpht: hpht1 },
      { actorModule: "Bidan" },
    );
    const listLegacyUpdated = await listStatusMedisWargaPaginated({ query: `${testPrefix} Jeni`, limit: 10 });
    assert.equal(listLegacyUpdated.warga[0]?.periode_status?.sumber_kode, "MANUAL_HPHT");
    const riwayatLegacy = await getRiwayatStatusMedisByWargaId(wargaLegacyId);
    assert.equal(riwayatLegacy.length, 1);
    assert.equal(riwayatLegacy[0]?.status_medis_lama, null);
    assert.equal(riwayatLegacy[0]?.status_medis_baru, "Ibu Hamil");

    // Stale vs valid profil_riwayat_skrining_warga.data_awal_ibu_nifas_menyusui
    const wargaStaleProfilId = await createExtraWarga("0103", "Kiki Stale", 31);
    await prisma.master_warga.update({
      where: { id: wargaStaleProfilId },
      data: { status_medis: "IBU_NIFAS" },
    });
    await prisma.siklus_reproduksi.create({
      data: { warga_id: wargaStaleProfilId, is_active: true },
    });
    await prisma.profil_riwayat_skrining_warga.create({
      data: {
        warga_id: wargaStaleProfilId,
        data_awal_ibu_nifas_menyusui: { tanggal_bersalin: "2024-01-10" }, // lebih lama dari cycle.created_at!
      },
    });
    const listStale = await listStatusMedisWargaPaginated({ query: `${testPrefix} Kiki`, limit: 10 });
    assert.equal(listStale.warga[0]?.periode_status?.sumber_kategori, "BELUM_TERCATAT");
    assert.equal(listStale.warga[0]?.periode_status?.tanggal_bersalin_prefill, null);

    // Valid tanggal_bersalin (>= activeCycle.created_at) harus otomatis terpakai
    await prisma.profil_riwayat_skrining_warga.update({
      where: { warga_id: wargaStaleProfilId },
      data: { data_awal_ibu_nifas_menyusui: { tanggal_bersalin: todayWib } },
    });
    const listValidProfil = await listStatusMedisWargaPaginated({ query: `${testPrefix} Kiki`, limit: 10 });
    assert.equal(listValidProfil.warga[0]?.periode_status?.sumber_kode, "DATA_KLINIS_K2");
    assert.equal(listValidProfil.warga[0]?.periode_status?.tanggal_bersalin_prefill, todayWib);

    // Non-aktif Pindah & Lansia dengan status_medis tersimpan di DB
    const wargaPindahAktifSmId = await createExtraWarga("0104", "Lila Pindah", 26, status_keaktifan_warga.PINDAH);
    const wargaLansiaAktifSmId = await createExtraWarga("0105", "Mina Lansia", 63, status_keaktifan_warga.AKTIF);
    await prisma.master_warga.updateMany({
      where: { id: { in: [wargaPindahAktifSmId, wargaLansiaAktifSmId] } },
      data: { status_medis: "IBU_HAMIL" },
    });
    const listNonaktif = await listStatusMedisWargaPaginated({ query: testPrefix, limit: 50 });
    const nonaktifMap = new Map(listNonaktif.warga.map((w) => [w.id, w]));
    assert.equal(nonaktifMap.get(wargaPindahAktifSmId)?.periode_status?.label_nonaktif, "Non-aktif • Pindah");
    assert.equal(nonaktifMap.get(wargaLansiaAktifSmId)?.periode_status?.label_nonaktif, "Non-aktif • Usia Lansia");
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
      await prisma.profil_riwayat_skrining_warga.deleteMany({
        where: { warga_id: { in: createdWargaIds } },
      });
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
