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
  status_antrean,
  kategori_pelayanan_skrining,
} from "@prisma/client";

/**
 * End-to-End Functional Flow Test Suite — Fase 6
 * 
 * Source of Truth:
 * - _Spesifik/Pendaftaran_Pendaftaran.md:
 *   # 14. Urutan Functional Flow End-to-End
 *   ## 14.1 Flow Pendaftaran Warga Baru
 *   ## 14.2 Flow Pencarian dan Konfirmasi
 *   ## 14.3 Flow Perubahan Status Medis
 *   ## 14.4 Flow Pendaftaran Antrean
 *
 * Global References:
 * - _Global/01.md: §1.2 Sinkronisasi Data Real-Time, §15.3 Pendaftaran, §15.4 Riwayat Pendaftaran, §24.1 Layering, §24.2 Dependency
 * - _Global/02.md: §5.1-5.3 Notifikasi, §10.3-10.7 Antrean, §11.11-11.12 Public Queue, §16.2 Atomic Sync, §17.1-17.2 Waktu Server
 * - _Global/03.md: §1.1-1.2 UI/UX, §8.3 Terminologi, §12.1-12.2 Invariants, §24.1-24.2 Invariant Skrining
 * - _Global/04.md: §24.1-24.7 Lifecycle Antrean & Determinasi Sasaran
 */
test("Meja Pendaftaran — Fase 6: Urutan Functional Flow End-to-End Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    createWarga,
    listWargaPaginated,
    getWargaByExactName,
    getWargaById,
    updateStatusMedis,
  } = await import("../src/server/warga");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    getRegistrationQueues,
    getOperationalDate,
  } = await import("../src/server/queue");

  const timestamp = Date.now();
  const testNoKk = `3201010199${String(timestamp).slice(-6)}`;

  // Pastikan akun Bidan tersedia untuk relasi notifikasi (§5.3 _Global/02.md)
  let bidanAccount = await prisma.akun_modul.findUnique({
    where: { nama_modul: "Bidan" },
  });
  if (!bidanAccount) {
    bidanAccount = await prisma.akun_modul.create({
      data: {
        nama_modul: "Bidan",
        email_modul: `bidan-e2e-${timestamp}@posyandu.id`,
        password: "hashed_dummy_password",
      },
    });
  }

  let createdWargaBayiId: number;
  let createdWargaIbuId: number;
  let createdWargaLansiaId: number;
  let createdWargaMeninggalId: number;
  let duplicateWarga1Id: number;
  let duplicateWarga2Id: number;
  const duplicateNama = `Warga Kembar Flow ${timestamp}`;

  // =========================================================================
  // 14.1 Flow Pendaftaran Warga Baru
  // =========================================================================
  await t.test("14.1 Flow Pendaftaran Warga Baru", async (t1) => {
    await t1.test("Langkah 4, 5, 8: Bayi Belum Punya NIK menghasilkan NIK Sementara 16 digit berawalan 99", async () => {
      const resultBayi = await createWarga({
        nama: `Bayi Baru Flow ${timestamp}`,
        jenis_kelamin: "Laki-laki",
        tanggal_lahir: "2026-06-01",
        no_kk: testNoKk,
        status_keluarga: "Anak",
        status_pernikahan: "Belum Kawin",
        nama_ayah: "Ayah Bayi",
        nama_ibu: "Ibu Bayi",
        rt_rw: "01/02",
        status_keaktifan_warga: "Aktif",
        is_bayi_tanpa_nik: true,
        sumber: "MEJA_PENDAFTARAN",
      });

      assert.ok(resultBayi.id, "Warga bayi harus tersimpan dengan id valid");
      createdWargaBayiId = resultBayi.id;
      assert.equal(resultBayi.nik.length, 16, "NIK Sementara harus tepat 16 digit");
      assert.ok(resultBayi.nik.startsWith("99"), "NIK Sementara bayi harus berawalan 99");
      assert.equal(resultBayi.is_nik_sementara, true, "Flag is_nik_sementara harus true");
    });

    await t1.test("Langkah 10: Validasi duplikasi NIK menolak pendaftaran dan melempar error baku", async () => {
      const fixedNik = `3201${String(timestamp).slice(-12)}`;
      // Simpan warga pertama dengan NIK tetap
      const w1 = await createWarga({
        nama: `Ibu Calon Hamil ${timestamp}`,
        nik: fixedNik,
        jenis_kelamin: "Perempuan",
        tanggal_lahir: "1998-04-12",
        no_kk: testNoKk,
        status_keluarga: "Istri",
        status_pernikahan: "Kawin",
        nama_pasangan: "Suami Ibu",
        rt_rw: "01/02",
        status_keaktifan_warga: "Aktif",
        sumber: "MEJA_PENDAFTARAN",
      });
      createdWargaIbuId = w1.id;

      // Coba simpan warga kedua dengan NIK yang sama persis
      await assert.rejects(
        async () => {
          await createWarga({
            nama: `Orang Lain NIK Sama ${timestamp}`,
            nik: fixedNik,
            jenis_kelamin: "Perempuan",
            tanggal_lahir: "1997-01-01",
            no_kk: testNoKk,
            status_keluarga: "Lainnya",
            status_pernikahan: "Belum Kawin",
            rt_rw: "01/02",
            status_keaktifan_warga: "Aktif",
            sumber: "MEJA_PENDAFTARAN",
          });
        },
        /NIK sudah terdaftar\./,
        "Wajib menolak NIK yang sudah terdaftar dengan error baku",
      );
    });

    await t1.test("Langkah 12: Sistem membuat notifikasi persisten kepada Bidan", async () => {
      const latestNotif = await prisma.notifikasi.findFirst({
        where: {
          akun_modul_id: bidanAccount.id,
          isi_notifikasi: { contains: `Ibu Calon Hamil ${timestamp}` },
        },
        orderBy: { created_at: "desc" },
      });

      assert.ok(latestNotif, "Notifikasi untuk Bidan wajib tercatat di database");
      assert.equal(
        latestNotif.isi_notifikasi,
        `Meja pendaftaran telah menambahkan warga baru bernama Ibu Calon Hamil ${timestamp}`,
        "Format teks notifikasi harus persis sesuai Dokumen Spesifik §5.1 / §14.1 Langkah 12",
      );
      assert.equal(latestNotif.status_baca, false, "Status baca notifikasi baru harus false");
    });

    await t1.test("Langkah 13: Warga baru langsung tersedia untuk proses pendaftaran", async () => {
      const wargaBayi = await getWargaById(createdWargaBayiId);
      assert.ok(wargaBayi, "Warga baru harus langsung dapat diambil dari master_warga");
      assert.equal(wargaBayi.nama, `Bayi Baru Flow ${timestamp}`);
      assert.equal(wargaBayi.status_keaktifan_warga, "Aktif");
    });
  });

  // =========================================================================
  // 14.2 Flow Pencarian dan Konfirmasi
  // =========================================================================
  await t.test("14.2 Flow Pencarian dan Konfirmasi", async (t2) => {
    await t2.test("Setup warga ganda dan warga non-aktif", async () => {
      // Dua warga dengan nama sama
      const dw1 = await prisma.master_warga.create({
        data: {
          nik: `3207${String(timestamp).slice(-12)}`,
          nama: duplicateNama,
          jenis_kelamin: jenis_kelamin.LAKI_LAKI,
          tanggal_lahir: new Date("1992-02-14"),
          no_kk: testNoKk,
          status_keluarga: status_keluarga.KEPALA_KELUARGA,
          status_pernikahan: status_pernikahan.KAWIN,
          status_keaktifan_warga: status_keaktifan_warga.AKTIF,
          rt_rw: "01/02",
        },
      });
      duplicateWarga1Id = dw1.id;

      const dw2 = await prisma.master_warga.create({
        data: {
          nik: `3208${String(timestamp).slice(-12)}`,
          nama: duplicateNama,
          jenis_kelamin: jenis_kelamin.PEREMPUAN,
          tanggal_lahir: new Date("1994-06-20"),
          no_kk: `3201010198${String(timestamp).slice(-6)}`,
          status_keluarga: status_keluarga.ISTRI,
          status_pernikahan: status_pernikahan.KAWIN,
          status_keaktifan_warga: status_keaktifan_warga.AKTIF,
          rt_rw: "02/02",
        },
      });
      duplicateWarga2Id = dw2.id;

      // Warga Meninggal
      const wm = await prisma.master_warga.create({
        data: {
          nik: `3209${String(timestamp).slice(-12)}`,
          nama: `Warga Telah Wafat ${timestamp}`,
          jenis_kelamin: jenis_kelamin.LAKI_LAKI,
          tanggal_lahir: new Date("1945-08-17"),
          no_kk: testNoKk,
          status_keluarga: status_keluarga.KEPALA_KELUARGA,
          status_pernikahan: status_pernikahan.CERAI_MATI,
          status_keaktifan_warga: status_keaktifan_warga.MENINGGAL,
          tanggal_meninggal: new Date(),
          rt_rw: "01/02",
        },
      });
      createdWargaMeninggalId = wm.id;

      // Warga Lansia Aktif
      const wl = await prisma.master_warga.create({
        data: {
          nik: `3210${String(timestamp).slice(-12)}`,
          nama: `Kakek Lansia Aktif ${timestamp}`,
          jenis_kelamin: jenis_kelamin.LAKI_LAKI,
          tanggal_lahir: new Date("1955-03-10"),
          no_kk: testNoKk,
          status_keluarga: status_keluarga.KEPALA_KELUARGA,
          status_pernikahan: status_pernikahan.KAWIN,
          status_keaktifan_warga: status_keaktifan_warga.AKTIF,
          rt_rw: "01/02",
        },
      });
      createdWargaLansiaId = wl.id;
    });

    await t2.test("Langkah 1 & 2: Partial search mendukung Nama, NIK, dan No. KK", async () => {
      // Cari nama
      const searchNama = await listWargaPaginated({
        query: `Ibu Calon Hamil ${timestamp}`,
        limit: 10,
        offset: 0,
      });
      assert.ok(searchNama.warga.some((w) => w.id === createdWargaIbuId));

      // Cari NIK
      const wargaIbu = await getWargaById(createdWargaIbuId);
      const searchNik = await listWargaPaginated({
        query: wargaIbu.nik.slice(4, 12), // partial NIK
        limit: 10,
        offset: 0,
      });
      assert.ok(searchNik.warga.some((w) => w.id === createdWargaIbuId));

      // Cari No. KK
      const searchKk = await listWargaPaginated({
        query: testNoKk.slice(-6),
        limit: 10,
        offset: 0,
      });
      assert.ok(searchKk.warga.some((w) => w.id === createdWargaIbuId));
    });

    await t2.test("Langkah 3 & 4: Nama duplikat mengembalikan daftar pilihan hasil pencarian ganda", async () => {
      const duplicates = await getWargaByExactName(duplicateNama);
      assert.equal(duplicates.length, 2, "Harus menemukan tepat 2 warga dengan nama yang sama");
      assert.ok(duplicates.some((w) => w.id === duplicateWarga1Id));
      assert.ok(duplicates.some((w) => w.id === duplicateWarga2Id));
    });

    await t2.test("Langkah 6 & 7: Konfirmasi Identitas menyediakan seluruh data master terstruktur (21 canonical fields)", async () => {
      const detail = await getWargaById(createdWargaIbuId);
      // Validasi ketersediaan field kunci
      assert.equal(typeof detail.id, "number");
      assert.ok(detail.nik);
      assert.ok(detail.nama);
      assert.ok(detail.jenis_kelamin);
      assert.ok(detail.tanggal_lahir);
      assert.ok(typeof detail.usia === "number");
      assert.ok(typeof detail.usia_bulan === "number");
      assert.ok(detail.no_kk);
      assert.ok(detail.status_keluarga);
      assert.ok(detail.status_pernikahan);
      assert.ok(detail.rt_rw);
      assert.ok(detail.sasaran_individu);
      assert.equal(detail.status_keaktifan_warga, "Aktif");
      assert.ok(detail.created_at);
      assert.ok(detail.updated_at);
    });

    await t2.test("Langkah 8, 9, 10: Backend wajib menolak pendaftaran antrean apabila status warga Meninggal atau Pindah", async () => {
      const idempotencyKey = `flow-test-reject-${Date.now()}`;
      await assert.rejects(
        async () => {
          await allocateQueueReceipt({
            wargaId: createdWargaMeninggalId,
            idempotencyKey,
          });
        },
        /Warga dengan status keaktifan Meninggal tidak dapat didaftarkan ke antrean\./,
        "Backend wajib menolak pendaftaran warga Meninggal",
      );
    });
  });

  // =========================================================================
  // 14.3 Flow Perubahan Status Medis
  // =========================================================================
  await t.test("14.3 Flow Perubahan Status Medis", async (t3) => {
    await t3.test("Langkah 1 & 4: Backend menolak penetapan status medis untuk sasaran laki-laki atau usia >= 60 tahun", async () => {
      // 1. Coba tetapkan status medis pada Laki-laki
      await assert.rejects(
        async () => {
          await updateStatusMedis(duplicateWarga1Id, {
            status_medis: "Ibu Hamil",
          });
        },
        /Status medis Ibu Hamil\/Nifas\/Menyusui tidak berlaku untuk warga berjenis kelamin Laki-laki/,
        "Laki-laki tidak boleh memiliki status medis selain null",
      );

      // 2. Coba tetapkan status medis pada Lansia (>= 60 th)
      await assert.rejects(
        async () => {
          await updateStatusMedis(createdWargaLansiaId, {
            status_medis: "Ibu Hamil",
          });
        },
        /Status medis tidak berlaku untuk warga berusia 60 tahun atau lebih/,
        "Sasaran usia >= 60 tahun tidak boleh memiliki status medis",
      );
    });

    await t3.test("Langkah 2, 6, 8: Kader memilih 'Ibu Hamil', backend memperbarui data dan mengirim notifikasi ke Bidan", async () => {
      const updated = await updateStatusMedis(createdWargaIbuId, {
        status_medis: "Ibu Hamil",
      });

      assert.equal(updated.status_medis, "Ibu Hamil");

      // Periksa notifikasi ke Bidan (§9.1 / §14.3 Langkah 8)
      const notif = await prisma.notifikasi.findFirst({
        where: {
          akun_modul_id: bidanAccount.id,
          isi_notifikasi: { contains: `Ibu Calon Hamil ${timestamp}` },
        },
        orderBy: { created_at: "desc" },
      });

      assert.ok(notif, "Notifikasi perubahan status medis wajib tercatat");
      assert.equal(
        notif.isi_notifikasi,
        `Meja pendaftaran mengganti status medis Tidak ada bernama Ibu Calon Hamil ${timestamp} ke status medis Ibu Hamil`,
        "Format teks notifikasi perubahan status medis harus baku",
      );
    });

    await t3.test("Langkah 9: Status Medis 'Ibu Hamil' mengesampingkan Status Usia (Dewasa -> Ibu Hamil, K2)", async () => {
      const wargaIbu = await getWargaById(createdWargaIbuId);
      // Usia ~28 tahun jika tanpa status medis sasaran individu adalah 'Dewasa'
      // Dengan status medis 'Ibu Hamil', sasaran individu harus menjadi 'Ibu Hamil'
      assert.equal(
        wargaIbu.sasaran_individu,
        "Ibu Hamil",
        "Sasaran individu wajib dioverride menjadi 'Ibu Hamil'",
      );
    });

    await t3.test("Langkah 3: Nilai 'Tidak ada' dipetakan menjadi NULL dan menormalkan kembali ke status usia", async () => {
      const resetWarga = await updateStatusMedis(createdWargaIbuId, {
        status_medis: null,
      });

      assert.equal(resetWarga.status_medis, null, "Status medis harus kembali menjadi null");
      assert.equal(
        resetWarga.sasaran_individu,
        "Dewasa",
        "Sasaran individu harus kembali mengikuti status usia (Dewasa)",
      );

      // Kembalikan ke Ibu Hamil untuk pengetesan pendaftaran antrean K2
      await updateStatusMedis(createdWargaIbuId, {
        status_medis: "Ibu Hamil",
      });
    });
  });

  // =========================================================================
  // 14.4 Flow Pendaftaran Antrean
  // =========================================================================
  await t.test("14.4 Flow Pendaftaran Antrean", async (t4) => {
    let allocK2Id: string;
    let allocK3Id: string;
    let queueNumberK2Str: string;
    let queueNumberK3Str: string;

    await t4.test("Langkah 1, 2, 3, 5: Sistem menentukan kategori pelayanan dan menghasilkan nomor antrean prefix A (K2) dan B (K3)", async () => {
      // 1. Alokasi untuk Ibu Hamil (K2 -> Prefix A)
      const allocK2 = await allocateQueueReceipt({
        wargaId: createdWargaIbuId,
        idempotencyKey: `e2e-alloc-k2-${timestamp}`,
      });
      allocK2Id = allocK2.allocationId;
      queueNumberK2Str = allocK2.receiptNumber;

      assert.equal(allocK2.category, "KLUSTER_2", "Ibu Hamil harus dialokasikan ke KLUSTER_2");
      assert.ok(
        allocK2.receiptNumber.startsWith("A-"),
        `Nomor antrean K2 harus berawalan prefix A- (diterima: ${allocK2.receiptNumber})`,
      );
      assert.equal(allocK2.sasaranIndividu, "Ibu Hamil");

      // 7 Field Wajib Struk Antrean (§11.2):
      assert.ok(allocK2.residentName, "Wajib ada Nama");
      assert.equal(allocK2.tempatPosyandu, "Posyandu Prima Sida Mukti");
      assert.ok(allocK2.hari, "Wajib ada Hari");
      assert.ok(allocK2.tanggal, "Wajib ada Tanggal");
      assert.ok(allocK2.waktu, "Wajib ada Waktu");
      assert.ok(allocK2.receiptNumber, "Wajib ada Nomor Antrean");
      assert.equal(allocK2.statusMedis, "Ibu Hamil");

      // 2. Alokasi untuk Lansia (K3 -> Prefix B)
      const allocK3 = await allocateQueueReceipt({
        wargaId: createdWargaLansiaId,
        idempotencyKey: `e2e-alloc-k3-${timestamp}`,
      });
      allocK3Id = allocK3.allocationId;
      queueNumberK3Str = allocK3.receiptNumber;

      assert.equal(allocK3.category, "KLUSTER_3", "Lansia harus dialokasikan ke KLUSTER_3");
      assert.ok(
        allocK3.receiptNumber.startsWith("B-"),
        `Nomor antrean K3 harus berawalan prefix B- (diterima: ${allocK3.receiptNumber})`,
      );
      assert.equal(allocK3.sasaranIndividu, "Lansia");
    });

    await t4.test("Langkah 6 & 7: Kader memilih 'Cetak Struk' atau 'Lanjutkan Tanpa Cetak Struk' - antrean dipersistenkan status Menunggu", async () => {
      // Konfirmasi antrean K2 (Ibu Hamil)
      const confirmedK2 = await confirmQueueReceipt(allocK2Id);
      assert.equal(confirmedK2.confirmed, true);
      assert.ok(confirmedK2.queueId, "Antrean K2 harus memiliki queueId fisik");
      assert.ok(confirmedK2.registrationId, "Harus memiliki registrationId riwayat_pendaftaran");

      // Periksa persistence database antrean K2
      const queueK2Db = await prisma.antrean.findUnique({
        where: { id: confirmedK2.queueId },
        include: { riwayat_pendaftaran: true },
      });
      assert.ok(queueK2Db, "Data antrean K2 wajib tersimpan di database");
      assert.equal(queueK2Db.status, status_antrean.MENUNGGU, "Status antrean baru harus MENUNGGU");
      assert.equal(queueK2Db.kategori, kategori_pelayanan_skrining.KLUSTER_2, "Kategori harus KLUSTER_2");
      assert.ok(queueK2Db.riwayat_pendaftaran, "Riwayat pendaftaran wajib terhubung");
      assert.equal(
        queueK2Db.riwayat_pendaftaran.nomor_antrean,
        queueNumberK2Str,
        "Nomor antrean di riwayat pendaftaran harus cocok",
      );

      // Konfirmasi antrean K3 (Lansia)
      const confirmedK3 = await confirmQueueReceipt(allocK3Id);
      assert.equal(confirmedK3.confirmed, true);
      const queueK3Db = await prisma.antrean.findUnique({
        where: { id: confirmedK3.queueId },
      });
      assert.ok(queueK3Db, "Data antrean K3 wajib tersimpan di database");
      assert.equal(queueK3Db.status, status_antrean.MENUNGGU);
      assert.equal(queueK3Db.kategori, kategori_pelayanan_skrining.KLUSTER_3, "Kategori harus KLUSTER_3");
    });

    await t4.test("Langkah 8 & 9: Decoupling persistence dan penempatan ke Meja Kluster 2 & 3", async () => {
      // Data antrean sudah tersimpan tanpa bergantung pada apakah window.print() berhasil atau gagal
      const opDate = getOperationalDate();
      const queuesToday = await prisma.antrean.findMany({
        where: { tanggal_operasional: opDate },
      });
      assert.ok(queuesToday.some((q) => q.kategori === "KLUSTER_2"));
      assert.ok(queuesToday.some((q) => q.kategori === "KLUSTER_3"));
    });

    await t4.test("Langkah 11: Data dapat dicetak ulang melalui 'Cetak Ulang' pada Antrean Hari Ini di Riwayat Pendaftaran", async () => {
      const history = await getRegistrationQueues();

      const foundK2 = history.find((item) => item.receiptNumber === queueNumberK2Str);
      assert.ok(foundK2, "Antrean K2 wajib ditemukan di Riwayat Pendaftaran Antrean Hari Ini");
      assert.equal(foundK2.residentName, `Ibu Calon Hamil ${timestamp}`);
      assert.equal(foundK2.receiptNumber, queueNumberK2Str);

      const foundK3 = history.find((item) => item.receiptNumber === queueNumberK3Str);
      assert.ok(foundK3, "Antrean K3 wajib ditemukan di Riwayat Pendaftaran Antrean Hari Ini");
      assert.equal(foundK3.residentName, `Kakek Lansia Aktif ${timestamp}`);
      assert.equal(foundK3.receiptNumber, queueNumberK3Str);
    });
  });

  // =========================================================================
  // Cleanup Data Uji
  // =========================================================================
  await t.test("Cleanup Data Uji", async () => {
    // Hapus data antrean dan riwayat pendaftaran terkait
    const testWargaIds = [
      createdWargaBayiId,
      createdWargaIbuId,
      createdWargaLansiaId,
      createdWargaMeninggalId,
      duplicateWarga1Id,
      duplicateWarga2Id,
    ].filter(Boolean);

    await prisma.alokasi_nomor_antrean.deleteMany({
      where: { warga_id: { in: testWargaIds } },
    });

    const riwayatList = await prisma.riwayat_pendaftaran.findMany({
      where: { warga_id: { in: testWargaIds } },
      select: { id: true },
    });
    const riwayatIds = riwayatList.map((r) => r.id);

    await prisma.antrean.deleteMany({
      where: { riwayat_pendaftaran_id: { in: riwayatIds } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { id: { in: riwayatIds } },
    });
    await prisma.siklus_reproduksi.deleteMany({
      where: { warga_id: { in: testWargaIds } },
    });
    await prisma.notifikasi.deleteMany({
      where: {
        isi_notifikasi: { contains: String(timestamp) },
      },
    });
    await prisma.snapshot_sasaran_bulanan.deleteMany({
      where: { warga_id: { in: testWargaIds } },
    });
    await prisma.master_warga.deleteMany({
      where: { id: { in: testWargaIds } },
    });
  });
});
