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

test("Meja Pendaftaran — Penambahan Warga Baru & Post-Processing Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { createWarga } = await import("../src/server/warga");
  const { createWargaMejaPendaftaranAction } = await import(
    "../src/server/actions"
  );
  const { POST } = await import(
    "../src/app/api/meja-pendaftaran/warga/route"
  );

  // Pastikan akun Bidan tersedia untuk relasi notifikasi
  let bidanAccount = await prisma.akun_modul.findUnique({
    where: { nama_modul: "Bidan" },
  });
  if (!bidanAccount) {
    bidanAccount = await prisma.akun_modul.create({
      data: {
        nama_modul: "Bidan",
        email_modul: "bidan.test@posyandusidamukti.id",
        password: "hashed_test_password",
      },
    });
  }

  const timestamp = Date.now();
  const testNik1 = `3201${String(timestamp).slice(-12)}`;
  const testNoKk = `3201010101${String(timestamp).slice(-6)}`;
  const namaWarga1 = `Warga Pendaftaran Test ${timestamp}`;
  const namaBayi = `Bayi Baru Test ${timestamp}`;

  const createdWargaIds: number[] = [];
  const createdNotifIds: number[] = [];

  await t.test(
    "§4.1–§4.5, §5.1: createWarga dengan sumber MEJA_PENDAFTARAN menghasilkan notifikasi persisten format spesifik",
    async () => {
      const created = await createWarga({
        nik: testNik1,
        nama: namaWarga1,
        jenis_kelamin: "Perempuan",
        tanggal_lahir: "1995-04-12",
        no_kk: testNoKk,
        status_keluarga: "Istri",
        status_pernikahan: "Kawin",
        nama_pasangan: "Suami Test",
        nama_ayah: "Ayah Test",
        nama_ibu: "Ibu Test",
        rt_rw: "01/05",
        no_hp: "081234567890",
        status_medis: "Ibu Hamil",
        status_keaktifan_warga: "Aktif",
        sumber: "MEJA_PENDAFTARAN",
      });

      assert.ok(created.id, "Warga baru berhasil disimpan ke database");
      createdWargaIds.push(created.id);
      assert.equal(created.nama, namaWarga1);
      assert.equal(created.nik, testNik1);
      assert.equal(created.status_medis, "Ibu Hamil");

      // Verifikasi Notifikasi Persisten (§5.1)
      const notif = await prisma.notifikasi.findFirst({
        where: {
          akun_modul_id: bidanAccount.id,
          isi_notifikasi: {
            contains: namaWarga1,
          },
        },
        orderBy: { id: "desc" },
      });

      assert.ok(notif, "Notifikasi berhasil dibuat di tabel notifikasi");
      createdNotifIds.push(notif.id);

      // Verifikasi format wajib: “Meja pendaftaran telah menambahkan warga baru bernama [Nama]”
      const expectedText = `Meja pendaftaran telah menambahkan warga baru bernama ${namaWarga1}`;
      assert.equal(
        notif.isi_notifikasi,
        expectedText,
        `Format notifikasi harus tepat: "${expectedText}"`,
      );
      assert.equal(
        notif.status_baca,
        false,
        "Status baca default notifikasi harus false",
      );

      // Verifikasi Log Aktivitas Aktor Kader Meja Pendaftaran
      const log = await prisma.log_aktivitas.findFirst({
        where: {
          deskripsi_aktivitas: {
            contains: namaWarga1,
          },
        },
        orderBy: { id: "desc" },
      });
      assert.ok(log, "Log aktivitas tercatat");
      assert.equal(log.nama_aktor_snapshot, "Kader Meja Pendaftaran");
      assert.equal(log.jabatan_aktor_snapshot, "Kader");
    },
  );

  await t.test(
    "§4.3: Opsi “Bayi Belum Punya NIK” (is_bayi_tanpa_nik: true) membuat NIK Sementara 16-digit berawalan 99",
    async () => {
      const createdBayi = await createWarga({
        nama: namaBayi,
        jenis_kelamin: "Laki-laki",
        tanggal_lahir: "2026-08-15",
        no_kk: testNoKk,
        status_keluarga: "Anak",
        status_pernikahan: "Belum Kawin",
        nama_ayah: "Ayah Bayi",
        nama_ibu: "Ibu Bayi",
        rt_rw: "02/05",
        is_bayi_tanpa_nik: true,
        sumber: "MEJA_PENDAFTARAN",
      });

      assert.ok(createdBayi.id, "Bayi berhasil dibuat");
      createdWargaIds.push(createdBayi.id);
      assert.equal(createdBayi.nik.length, 16, "NIK Sementara harus tepat 16 digit");
      assert.ok(
        createdBayi.nik.startsWith("99"),
        "NIK Sementara harus berawalan 99",
      );
      assert.ok(
        createdBayi.is_nik_sementara,
        "is_nik_sementara harus bernilai true",
      );

      // Komponen DDMMYY untuk laki-laki lahir 15-08-2026 adalah 150826
      assert.equal(
        createdBayi.nik.slice(2, 8),
        "150826",
        "DDMMYY untuk laki-laki 15/08/2026 harus 150826",
      );

      // Notifikasi terkirim ke Bidan
      const notifBayi = await prisma.notifikasi.findFirst({
        where: {
          isi_notifikasi: `Meja pendaftaran telah menambahkan warga baru bernama ${namaBayi}`,
        },
      });
      assert.ok(notifBayi, "Notifikasi bayi tanpa NIK terkirim");
      if (notifBayi) createdNotifIds.push(notifBayi.id);
    },
  );

  await t.test(
    "§4.5: Validasi Pencegahan NIK Terdaftar menghasilkan error 'NIK sudah terdaftar.'",
    async () => {
      // Coba daftarkan warga dengan testNik1 yang sudah ada
      await assert.rejects(
        async () => {
          await createWarga({
            nik: testNik1, // Duplikat!
            nama: "Warga Duplikat NIK",
            jenis_kelamin: "Laki-laki",
            tanggal_lahir: "1988-01-01",
            no_kk: testNoKk,
            status_keluarga: "Kepala Keluarga",
            status_pernikahan: "Kawin",
            rt_rw: "01/05",
            sumber: "MEJA_PENDAFTARAN",
          });
        },
        (err: Error) => {
          return err.message === "NIK sudah terdaftar.";
        },
        "Penyimpanan harus dicegah dan melempar pesan 'NIK sudah terdaftar.'",
      );
    },
  );

  await t.test(
    "Route Handler POST /api/meja-pendaftaran/warga memproses pendaftaran dan menolak NIK duplikat",
    async () => {
      // 1. Coba daftarkan duplikat via Route Handler
      const duplicateReq = new Request("http://localhost:3000/api/meja-pendaftaran/warga", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nik: testNik1,
          nama: "Warga API Duplikat",
          jenis_kelamin: "Laki-laki",
          tanggal_lahir: "1990-01-01",
          no_kk: testNoKk,
          status_keluarga: "Kepala Keluarga",
          status_pernikahan: "Kawin",
          rt_rw: "01/05",
          is_bayi_tanpa_nik: false,
        }),
      });

      const resDuplicate = await POST(duplicateReq as any);
      assert.equal(resDuplicate.status, 400, "Duplicate NIK harus menghasilkan HTTP 400");
      const jsonDuplicate = await resDuplicate.json();
      assert.equal(jsonDuplicate.success, false);
      assert.equal(jsonDuplicate.error, "NIK sudah terdaftar.");

      // 2. Daftarkan warga unik baru via Route Handler
      const uniqueNik = `3204${String(timestamp).slice(-12)}`;
      const uniqueNama = `Warga Route Handler Test ${timestamp}`;
      const validReq = new Request("http://localhost:3000/api/meja-pendaftaran/warga", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nik: uniqueNik,
          nama: uniqueNama,
          jenis_kelamin: "Perempuan",
          tanggal_lahir: "2000-07-20",
          no_kk: testNoKk,
          status_keluarga: "Anak",
          status_pernikahan: "Belum Kawin",
          rt_rw: "03/05",
          is_bayi_tanpa_nik: false,
        }),
      });

      const resValid = await POST(validReq as any);
      assert.equal(resValid.status, 201, "Warga baru harus menghasilkan HTTP 201 Created");
      const jsonValid = await resValid.json();
      assert.equal(jsonValid.success, true);
      assert.equal(jsonValid.data.nama, uniqueNama);
      createdWargaIds.push(jsonValid.data.id);

      // Verifikasi notifikasi dihasilkan
      const notifValid = await prisma.notifikasi.findFirst({
        where: {
          isi_notifikasi: `Meja pendaftaran telah menambahkan warga baru bernama ${uniqueNama}`,
        },
      });
      assert.ok(notifValid, "Notifikasi dibuat via Route Handler");
      if (notifValid) createdNotifIds.push(notifValid.id);
    },
  );

  await t.test(
    "Server Action createWargaMejaPendaftaranAction berfungsi dengan benar",
    async () => {
      const actionNik = `3205${String(timestamp).slice(-12)}`;
      const actionNama = `Warga Server Action Test ${timestamp}`;

      const res = await createWargaMejaPendaftaranAction({
        nik: actionNik,
        nama: actionNama,
        jenis_kelamin: "Laki-laki",
        tanggal_lahir: "1985-11-10",
        no_kk: testNoKk,
        status_keluarga: "Kepala Keluarga",
        status_pernikahan: "Kawin",
        rt_rw: "04/05",
        is_bayi_tanpa_nik: false,
      });

      assert.equal(res.success, true);
      assert.ok(res.data);
      assert.equal(res.data.nama, actionNama);
      createdWargaIds.push(res.data.id);

      const notifAction = await prisma.notifikasi.findFirst({
        where: {
          isi_notifikasi: `Meja pendaftaran telah menambahkan warga baru bernama ${actionNama}`,
        },
      });
      assert.ok(notifAction, "Notifikasi dibuat via Server Action");
      if (notifAction) createdNotifIds.push(notifAction.id);
    },
  );

  await t.test("Cleanup data dummy pengujian", async () => {
    if (createdNotifIds.length > 0) {
      await prisma.notifikasi.deleteMany({
        where: { id: { in: createdNotifIds } },
      });
    }
    if (createdWargaIds.length > 0) {
      await prisma.siklus_reproduksi.deleteMany({
        where: { warga_id: { in: createdWargaIds } },
      });
      await prisma.snapshot_sasaran_bulanan.deleteMany({
        where: { warga_id: { in: createdWargaIds } },
      });
      await prisma.master_warga.deleteMany({
        where: { id: { in: createdWargaIds } },
      });
    }
  });
});
