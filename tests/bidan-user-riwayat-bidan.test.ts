/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
import fs from "node:fs";
import path from "node:path";

let mockSession: any = null;

const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as any)._load = function (
  request: string,
  parent: any,
  isMain: boolean,
) {
  if (request === "server-only") return {};
  if (request === "next/cache") {
    return {
      revalidatePath: () => {},
      revalidateTag: () => {},
    };
  }
  if (
    request === "@/lib/auth" ||
    request.endsWith("/lib/auth") ||
    request.endsWith("\\lib\\auth")
  ) {
    return {
      auth: async () => mockSession,
      handlers: {},
      signIn: async () => {},
      signOut: async () => {},
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { verifyDatabaseSafety } from "./safety-sensor";

// Pastikan tes hanya berjalan terhadap database sida_mukti_test
verifyDatabaseSafety();

function getOffsetJakartaDateString(offsetDays: number): string {
  const base = new Date();
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(base);
}

test("Modul Bidan – Pergantian Bidan & Arsip Riwayat Bidan (Opsi B)", async (t) => {
  const prisma = (await import("../src/lib/prisma")).default;
  const bidanProfileMod = await import("../src/server/bidan-profile");
  const actionsMod = await import("../src/server/actions");
  const {
    gantiBidanSchema,
    getTodayJakartaDateString,
  } = await import("../src/lib/validations/bidan");
  const { getBidanKontak } = await import("../src/server/landing");
  const { countWilayahReferences, previewWilayahImpact } = await import(
    "../src/server/wilayah"
  );

  const {
    getBidanProfile,
    getRiwayatBidan,
    updateBidanProfile,
    gantiBidanProfile,
  } = bidanProfileMod;
  const { gantiBidanAction, getRiwayatBidanAction } = actionsMod;

  const todayWib = getTodayJakartaDateString();
  const yesterdayWib = getOffsetJakartaDateString(-1);
  const twoDaysAgoWib = getOffsetJakartaDateString(-2);
  const tomorrowWib = getOffsetJakartaDateString(1);

  // Simpan snapshot kondisi awal database testing agar dapat dipulihkan 100%
  const initialBidan = await prisma.bidan.findFirst({ orderBy: { id: "asc" } });
  assert.ok(initialBidan, "Record canonical bidan wajib ada di sida_mukti_test");

  const initialAkunBidan = await prisma.akun_modul.findUnique({
    where: { nama_modul: "Bidan" },
  });
  assert.ok(
    initialAkunBidan,
    "Akun modul Bidan wajib ada di sida_mukti_test",
  );

  const otherAkun = await prisma.akun_modul.findFirst({
    where: { nama_modul: { not: "Bidan" } },
  });
  assert.ok(otherAkun, "Akun modul lain wajib ada untuk uji bentrok email");

  const initialStrukturBidan = await prisma.struktur_organisasi.findMany({
    where: { is_bidan: true },
  });

  const initialPushSubs = await prisma.push_subscription.findMany({
    where: { akun_modul_id: initialAkunBidan.id },
  });

  const existingRiwayatIds = (
    await prisma.riwayat_bidan.findMany({ select: { id: true } })
  ).map((r) => r.id);

  const lastLog = await prisma.log_aktivitas.findFirst({
    orderBy: { id: "desc" },
    select: { id: true },
  });
  const initialMaxLogId = lastLog?.id ?? BigInt(0);

  // Siapkan file foto dummy lokal (hanya milik test)
  const testUploadDir = path.join(process.cwd(), "public", "uploads", "bidan");
  fs.mkdirSync(testUploadDir, { recursive: true });
  const oldPhotoFilename = `test-riwayat-old-${Date.now()}.png`;
  const oldPhotoPath = `/uploads/bidan/${oldPhotoFilename}`;
  const oldPhotoDiskPath = path.join(testUploadDir, oldPhotoFilename);
  const newPhotoFilename = `test-riwayat-new-${Date.now()}.png`;
  const newPhotoPath = `/uploads/bidan/${newPhotoFilename}`;
  const newPhotoDiskPath = path.join(testUploadDir, newPhotoFilename);
  const dummyPngBuffer = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  );
  fs.writeFileSync(oldPhotoDiskPath, dummyPngBuffer);
  fs.writeFileSync(newPhotoDiskPath, dummyPngBuffer);

  // Set kata sandi testing sementara yang diketahui (akan di-restore di finally)
  const testCurrentPassword = "SandiTesting@2026!";
  const testNewPassword = "SandiBaruAman#2027!";
  const testCurrentHash = await bcrypt.hash(testCurrentPassword, 10);

  // Siapkan RT/RW uji: 1 aktif dan 1 nonaktif agar tidak menyentuh wilayah asli
  const testRwAktifKode = "97";
  const testRtAktifKode = "01";
  const testRtAktif = `${testRtAktifKode}/${testRwAktifKode}`;
  const testRwNonaktifKode = "98";
  const testRtNonaktifKode = "01";
  const testRtNonaktif = `${testRtNonaktifKode}/${testRwNonaktifKode}`;

  const createdTempFiles: string[] = [oldPhotoDiskPath, newPhotoDiskPath];
  const createdTempRwIds: number[] = [];

  try {
    // Cleanup sisa wilayah test jika sempat tertinggal
    await prisma.wilayah_rt.deleteMany({
      where: { kode_rw: { in: [testRwAktifKode, testRwNonaktifKode] } },
    });
    await prisma.wilayah_rw.deleteMany({
      where: { kode_rw: { in: [testRwAktifKode, testRwNonaktifKode] } },
    });

    const rwAktif = await prisma.wilayah_rw.create({
      data: {
        kode_rw: testRwAktifKode,
        label: "RW Test Aktif",
        urutan: 97,
        is_active: true,
        daftar_rt: {
          create: {
            kode_rw: testRwAktifKode,
            kode_rt: testRtAktifKode,
            is_active: true,
          },
        },
      },
    });
    createdTempRwIds.push(rwAktif.id);

    const rwNonaktif = await prisma.wilayah_rw.create({
      data: {
        kode_rw: testRwNonaktifKode,
        label: "RW Test Nonaktif",
        urutan: 98,
        is_active: false,
        daftar_rt: {
          create: {
            kode_rw: testRwNonaktifKode,
            kode_rt: testRtNonaktifKode,
            is_active: false,
          },
        },
      },
    });
    createdTempRwIds.push(rwNonaktif.id);

    // Atur kondisi awal terkendali untuk pengujian
    await prisma.akun_modul.update({
      where: { id: initialAkunBidan.id },
      data: { password: testCurrentHash },
    });
    await prisma.bidan.update({
      where: { id: initialBidan.id },
      data: {
        foto_profil: oldPhotoPath,
        rt_rw: testRtNonaktif, // sengaja diset ke nonaktif untuk uji tolak allowExisting
      },
    });

    // Pastikan tabel riwayat_bidan bersih selama skenario arsip pertama diuji
    // (hanya di sida_mukti_test; baris preexisting disisipkan kembali? tidak — kita hapus hanya yang dibuat tes)
    assert.equal(
      existingRiwayatIds.length,
      0,
      "Tabel riwayat_bidan di database testing seharusnya kosong sebelum test dimulai",
    );

    // ─── 1. VALIDASI SKEMA ZOD ─────────────────────────────────────────────────
    await t.test(
      "1. gantiBidanSchema menolak tanggal masa depan, tanggal tidak valid, dan sandi baru lemah",
      () => {
        const baseValid = {
          nik: "3303011122334455",
          nama_bidan: "Bidan Pengganti Test, S.Tr.Keb",
          tanggal_lahir: "1990-05-12",
          alamat: "Jl. Test Posyandu No. 9",
          rt_rw: testRtAktif,
          no_hp: "081234560099",
          email: "bidan.pengganti.test@sehat.id",
          tanggal_selesai: todayWib,
          password_konfirmasi: testCurrentPassword,
        };

        const okParsed = gantiBidanSchema.safeParse(baseValid);
        assert.equal(okParsed.success, true);
        if (okParsed.success) {
          assert.equal(okParsed.data.cabut_push_lama, true);
          assert.equal(okParsed.data.ganti_password_baru, false);
          assert.equal(okParsed.data.alasan_pergantian, null);
        }

        // Tanggal serah terima masa depan ditolak
        const futureRes = gantiBidanSchema.safeParse({
          ...baseValid,
          tanggal_selesai: tomorrowWib,
        });
        assert.equal(futureRes.success, false);

        // Tanggal kalender tidak valid (30 Februari) ditolak
        const invalidDateRes = gantiBidanSchema.safeParse({
          ...baseValid,
          tanggal_selesai: "2026-02-30",
        });
        assert.equal(invalidDateRes.success, false);

        // Sandi baru lemah ditolak saat ganti_password_baru = true
        const weakPwdRes = gantiBidanSchema.safeParse({
          ...baseValid,
          ganti_password_baru: true,
          password_baru: "lemah",
          konfirmasi_password_baru: "lemah",
        });
        assert.equal(weakPwdRes.success, false);

        // Konfirmasi sandi baru tidak cocok ditolak
        const mismatchPwdRes = gantiBidanSchema.safeParse({
          ...baseValid,
          ganti_password_baru: true,
          password_baru: testNewPassword,
          konfirmasi_password_baru: "Berbeda#2027!",
        });
        assert.equal(mismatchPwdRes.success, false);
      },
    );

    // ─── 2. KEAMANAN & OTORISASI SERVER ACTION ─────────────────────────────────
    await t.test(
      "2. Server Action terkunci khusus modul Bidan dan tidak mengekspor fungsi edit/hapus arsip",
      async () => {
        // Unauthorized (belum login)
        mockSession = null;
        const unauthRead = await getRiwayatBidanAction();
        assert.equal(unauthRead.success, false);
        const unauthGanti = await gantiBidanAction({});
        assert.equal(unauthGanti.success, false);

        // Modul selain Bidan ditolak
        mockSession = {
          user: {
            module: "Meja Pendaftaran",
            email: otherAkun.email_modul,
            name: "Meja Pendaftaran",
          },
        };
        const wrongModRead = await getRiwayatBidanAction();
        assert.equal(wrongModRead.success, false);
        assert.match(wrongModRead.error || "", /Hanya modul Bidan/i);

        const wrongModGanti = await gantiBidanAction({});
        assert.equal(wrongModGanti.success, false);
        assert.match(wrongModGanti.error || "", /Hanya modul Bidan/i);

        // Pastikan tidak ada action maupun fungsi service untuk edit/hapus arsip atau hapus bidan
        const forbiddenNames = [
          "deleteRiwayatBidan",
          "updateRiwayatBidan",
          "editRiwayatBidan",
          "hapusRiwayatBidan",
          "deleteBidanProfile",
          "deleteBidan",
          "deleteRiwayatBidanAction",
          "updateRiwayatBidanAction",
          "editRiwayatBidanAction",
          "hapusRiwayatBidanAction",
        ];
        for (const fn of forbiddenNames) {
          assert.equal(
            fn in bidanProfileMod,
            false,
            `Fungsi terlarang '${fn}' tidak boleh ada di bidan-profile.ts`,
          );
          assert.equal(
            fn in actionsMod,
            false,
            `Action terlarang '${fn}' tidak boleh ada di actions.ts`,
          );
        }

        // Pulihkan mockSession Bidan untuk test selanjutnya
        mockSession = {
          user: {
            module: "Bidan",
            email: initialAkunBidan.email_modul,
            name: "Bidan",
          },
        };
      },
    );

    // ─── 3. PENOLAKAN KATA SANDI SALAH, DUPLIKAT, EMAIL BENTROK, RT/RW NONAKTIF ─
    await t.test(
      "3. Menolak sandi salah, identitas identik, bentrok email akun lain, dan RT/RW nonaktif (tanpa allowExisting)",
      async () => {
        const basePayload = {
          nik: "3303011122334455",
          nama_bidan: "Bidan Pengganti Test, S.Tr.Keb",
          tanggal_lahir: "1990-05-12",
          alamat: "Jl. Test Posyandu No. 9",
          rt_rw: testRtAktif,
          no_hp: "081234560099",
          email: "bidan.pengganti.test@sehat.id",
          tanggal_selesai: yesterdayWib,
          password_konfirmasi: testCurrentPassword,
        };

        // 3a. Password konfirmasi salah
        await assert.rejects(
          () =>
            gantiBidanProfile({
              ...basePayload,
              password_konfirmasi: "SandiSalah!999",
            }),
          /Kata sandi akun salah/i,
        );

        // 3b. Identitas identik (NIK + Nama sama) -> arahkan ke Edit Profil
        await assert.rejects(
          () =>
            gantiBidanProfile({
              ...basePayload,
              nik: initialBidan.nik,
              nama_bidan: initialBidan.nama_bidan,
            }),
          /Edit Profil/i,
        );

        // 3c. Bentrok email dengan akun modul lain
        await assert.rejects(
          () =>
            gantiBidanProfile({
              ...basePayload,
              email: otherAkun.email_modul,
            }),
          /Email sudah digunakan oleh akun modul lain/i,
        );

        // 3d. RT/RW nonaktif ditolak MESKIPUN sama dengan rt_rw bidan lama
        await assert.rejects(
          () =>
            gantiBidanProfile({
              ...basePayload,
              rt_rw: testRtNonaktif,
            }),
          /dinonaktifkan/i,
        );

        // Tidak boleh ada arsip yang terbentuk dari semua percobaan gagal
        assert.equal(await prisma.riwayat_bidan.count(), 0);
      },
    );

    // ─── 4. PERGANTIAN PERTAMA ATOMIK + ARSIP + FOTO + PUSH + SANDI + SYNC ────
    await t.test(
      "4. Pergantian pertama mengarsipkan bidan lama (tanggal_mulai=null), menjaga foto lama, tidak mewarisi foto, cabut push, ganti sandi, sinkronisasi lintas modul",
      async () => {
        // Tambahkan langganan push dummy milik akun Bidan
        await prisma.push_subscription.create({
          data: {
            akun_modul_id: initialAkunBidan.id,
            endpoint: `https://push.example.test/old-device-${Date.now()}`,
            p256dh: "test-p256dh",
            auth: "test-auth",
            user_agent: "TestBrowser/1.0",
          },
        });

        const bidanBaru1 = {
          nik: "3303011122334455",
          nama_bidan: "Bidan Baru Periode 2, S.Tr.Keb",
          tanggal_lahir: "1991-08-17",
          alamat: "Jl. Kesehatan Baru No. 2",
          rt_rw: testRtAktif,
          no_hp: "081299001122",
          email: "bidan.periode2.test@sehat.id",
          // Sengaja coba kirim foto lama untuk memastikan anti-inheritance guard bekerja!
          foto_profil: oldPhotoPath,
          tanggal_selesai: twoDaysAgoWib,
          alasan_pergantian: "Mutasi tugas ke Puskesmas Kecamatan",
          password_konfirmasi: testCurrentPassword,
          ganti_password_baru: true,
          password_baru: testNewPassword,
          konfirmasi_password_baru: testNewPassword,
          cabut_push_lama: true,
        };

        const updated = await gantiBidanProfile(bidanBaru1);

        // Verifikasi profil baru
        assert.equal(updated.nik, bidanBaru1.nik);
        assert.equal(updated.nama_bidan, bidanBaru1.nama_bidan);
        assert.equal(updated.email, bidanBaru1.email);
        assert.equal(
          updated.foto_profil,
          null,
          "Bidan baru tidak boleh mewarisi foto wajah bidan lama",
        );

        // Verifikasi arsip pertama
        const archives = await getRiwayatBidan();
        assert.equal(archives.length, 1);
        const firstArchive = archives[0]!;
        assert.equal(firstArchive.nik, initialBidan.nik);
        assert.equal(firstArchive.nama_bidan, initialBidan.nama_bidan);
        assert.equal(firstArchive.email, initialBidan.email);
        assert.equal(firstArchive.rt_rw, testRtNonaktif);
        assert.equal(firstArchive.foto_profil, oldPhotoPath);
        assert.equal(
          firstArchive.tanggal_mulai,
          null,
          "Bidan pertama tanpa catatan awal harus memiliki tanggal_mulai = null",
        );
        assert.equal(firstArchive.tanggal_selesai, twoDaysAgoWib);
        assert.equal(
          firstArchive.alasan_pergantian,
          "Mutasi tugas ke Puskesmas Kecamatan",
        );
        assert.equal(
          firstArchive.diarsipkan_oleh_snapshot,
          initialBidan.nama_bidan,
        );

        // Foto lama tetap ada di disk!
        assert.equal(
          fs.existsSync(oldPhotoDiskPath),
          true,
          "File foto lama milik arsip dilarang dihapus saat pergantian bidan",
        );

        // Akun modul Bidan tersinkronisasi email + password baru + updated_at
        const akunAfter = await prisma.akun_modul.findUnique({
          where: { id: initialAkunBidan.id },
        });
        assert.ok(akunAfter);
        assert.equal(akunAfter.email_modul, bidanBaru1.email);
        assert.equal(
          await bcrypt.compare(testNewPassword, akunAfter.password),
          true,
          "Kata sandi baru harus aktif",
        );
        assert.equal(
          await bcrypt.compare(testCurrentPassword, akunAfter.password),
          false,
          "Kata sandi lama tidak boleh berlaku setelah diganti",
        );
        assert.ok(akunAfter.updated_at instanceof Date);

        // Push subscription lama telah dicabut
        const remainingPush = await prisma.push_subscription.count({
          where: { akun_modul_id: initialAkunBidan.id },
        });
        assert.equal(
          remainingPush,
          0,
          "Langganan push perangkat lama wajib terhapus",
        );

        // Struktur organisasi is_bidan = true tersinkronisasi & foto tidak diwarisi
        const strukturAfter = await prisma.struktur_organisasi.findMany({
          where: { is_bidan: true },
        });
        for (const row of strukturAfter) {
          assert.equal(row.nama_anggota, bidanBaru1.nama_bidan);
          assert.equal(row.nik, bidanBaru1.nik);
          assert.equal(row.no_hp, bidanBaru1.no_hp);
          assert.equal(row.foto_profil, null);
        }

        // Landing page kontak tersinkronisasi
        const kontak = await getBidanKontak();
        assert.equal(kontak.noHp, bidanBaru1.no_hp);
        assert.equal(kontak.email, bidanBaru1.email);

        // Audit log_aktivitas tercatat tanpa membocorkan NIK/kata sandi
        const newLogs = await prisma.log_aktivitas.findMany({
          where: { id: { gt: initialMaxLogId } },
          orderBy: { id: "desc" },
        });
        assert.ok(newLogs.length >= 1, "Log aktivitas pergantian wajib tercatat");
        const handoverLog = newLogs[0]!;
        assert.equal(handoverLog.kategori_aktivitas, "SISTEM");
        assert.match(handoverLog.deskripsi_aktivitas, /diarsipkan/i);
        assert.equal(
          handoverLog.deskripsi_aktivitas.includes(testNewPassword),
          false,
        );
        assert.equal(
          handoverLog.deskripsi_aktivitas.includes(testCurrentPassword),
          false,
        );
        assert.equal(
          handoverLog.deskripsi_aktivitas.includes(bidanBaru1.nik),
          false,
        );
      },
    );

    // ─── 5. PROTEKSI FOTO ARSIP PADA EDIT PROFIL ───────────────────────────────
    await t.test(
      "5. updateBidanProfile tidak menghapus file foto lama apabila masih direferensikan di riwayat_bidan",
      async () => {
        // Simulasikan bidan aktif juga memakai path foto yang sama dengan arsip, lalu hapus/ganti
        await prisma.bidan.update({
          where: { id: initialBidan.id },
          data: { foto_profil: oldPhotoPath },
        });

        await updateBidanProfile({ foto_profil: null });
        assert.equal(
          fs.existsSync(oldPhotoDiskPath),
          true,
          "File foto yang masih direferensikan di riwayat_bidan tidak boleh dihapus oleh updateBidanProfile",
        );

        // Verifikasi juga bahwa foto yang tidak direferensikan arsip masih bisa dibersihkan normal
        await prisma.bidan.update({
          where: { id: initialBidan.id },
          data: { foto_profil: newPhotoPath },
        });
        await updateBidanProfile({ foto_profil: null });
        assert.equal(
          fs.existsSync(newPhotoDiskPath),
          false,
          "File foto non-arsip tetap terhapus otomatis saat dilepas via Edit Profil",
        );
      },
    );

    // ─── 6. PERGANTIAN KEDUA, VALIDASI URUTAN TANGGAL, & KEMBALI BERTUGAS ──────
    await t.test(
      "6. Validasi tanggal_selesai >= tanggal_mulai, mengizinkan bidan arsip kembali bertugas, dan urutan DESC terbaru ke terlama",
      async () => {
        const threeDaysAgoWib = getOffsetJakartaDateString(-3);

        // Tanggal lebih awal dari tanggal_selesai arsip sebelumnya wajib ditolak
        await assert.rejects(
          () =>
            gantiBidanProfile({
              nik: initialBidan.nik,
              nama_bidan: initialBidan.nama_bidan,
              tanggal_lahir: "1985-05-15",
              alamat: initialBidan.alamat,
              rt_rw: testRtAktif,
              no_hp: initialBidan.no_hp,
              email: initialBidan.email,
              tanggal_selesai: threeDaysAgoWib,
              password_konfirmasi: testNewPassword,
            }),
          /tidak boleh lebih awal/i,
        );

        // Bidan lama (initialBidan) kembali bertugas dengan tanggal valid (>= twoDaysAgoWib)
        const returned = await gantiBidanProfile({
          nik: initialBidan.nik,
          nama_bidan: initialBidan.nama_bidan,
          tanggal_lahir: initialBidan.tanggal_lahir.toISOString().slice(0, 10),
          alamat: initialBidan.alamat,
          rt_rw: testRtAktif,
          no_hp: initialBidan.no_hp,
          email: initialBidan.email,
          tanggal_selesai: yesterdayWib,
          alasan_pergantian: "Kembali bertugas di Desa Majasari",
          password_konfirmasi: testNewPassword,
          cabut_push_lama: false,
        });
        assert.equal(returned.nik, initialBidan.nik);

        // Verifikasi 2 arsip terurut terbaru -> terlama
        const archives = await getRiwayatBidan();
        assert.equal(archives.length, 2);
        assert.equal(archives[0]!.tanggal_selesai, yesterdayWib);
        assert.equal(archives[0]!.tanggal_mulai, twoDaysAgoWib);
        assert.equal(archives[0]!.nik, "3303011122334455");

        assert.equal(archives[1]!.tanggal_selesai, twoDaysAgoWib);
        assert.equal(archives[1]!.tanggal_mulai, null);
        assert.equal(archives[1]!.nik, initialBidan.nik);

        // Verifikasi Server Action read-only mengembalikan urutan yang sama
        const readActionRes = await getRiwayatBidanAction();
        assert.equal(readActionRes.success, true);
        assert.equal(readActionRes.data?.length, 2);
        assert.equal(readActionRes.data?.[0]?.id, archives[0]!.id);
      },
    );

    // ─── 7. INTEGRITAS WILAYAH RT/RW UNTUK DATA ARSIP ──────────────────────────
    await t.test(
      "7. countWilayahReferences & previewWilayahImpact melindungi RT/RW yang dipakai riwayat_bidan",
      async () => {
        // Arsip pertama merujuk testRtNonaktif (98/01), sementara bidan aktif sekarang di testRtAktif (97/01)
        const refsRt = await countWilayahReferences({
          tipe: "RT",
          kode_rw: testRwNonaktifKode,
          kode_rt: testRtNonaktifKode,
        });
        assert.ok(
          refsRt.riwayat_bidan >= 1,
          "Referensi riwayat_bidan pada RT arsip wajib >= 1",
        );
        assert.ok(refsRt.total_referensi >= refsRt.riwayat_bidan);

        const preview = await previewWilayahImpact({
          tipe: "RT",
          kode_rw: testRwNonaktifKode,
          kode_rt: testRtNonaktifKode,
          aksi: "HAPUS",
          hanya_warga_aktif: false,
        });
        assert.equal(preview.can_hard_delete, false);
        assert.equal(preview.mode_eksekusi, "SOFT_DELETE");
        assert.ok(
          preview.peringatan.some((p) => /arsip riwayat bidan/i.test(p)),
        );
      },
    );

    // ─── 8. UJI RACE CONDITION / TRANSAKSI KONKUREN ────────────────────────────
    await t.test(
      "8. Pemanggilan gantiBidanProfile konkuren tidak menghasilkan arsip ganda",
      async () => {
        const beforeCount = await prisma.riwayat_bidan.count();
        const concurrentPayload = {
          nik: "3303019988776655",
          nama_bidan: "Bidan Konkuren Test, A.Md.Keb",
          tanggal_lahir: "1992-03-10",
          alamat: "Jl. Konkuren No. 1",
          rt_rw: testRtAktif,
          no_hp: "081233445566",
          email: "bidan.konkuren.test@sehat.id",
          tanggal_selesai: todayWib,
          password_konfirmasi: testNewPassword,
        };

        const results = await Promise.allSettled([
          gantiBidanProfile(concurrentPayload),
          gantiBidanProfile(concurrentPayload),
        ]);

        const fulfilled = results.filter((r) => r.status === "fulfilled");
        const rejected = results.filter((r) => r.status === "rejected");
        assert.equal(
          fulfilled.length,
          1,
          "Hanya satu transaksi konkuren yang boleh berhasil",
        );
        assert.equal(
          rejected.length,
          1,
          "Transaksi konkuren kedua wajib ditolak oleh lock FOR UPDATE",
        );

        const afterCount = await prisma.riwayat_bidan.count();
        assert.equal(
          afterCount,
          beforeCount + 1,
          "Jumlah arsip hanya boleh bertambah tepat 1 baris",
        );
      },
    );

    // ─── 9. BERSIHKAN FILE FOTO BARU PADA KEGAGALAN SERVER ACTION ──────────────
    await t.test(
      "9. gantiBidanAction menghapus hanya file foto baru bila transaksi gagal (foto arsip lama tetap utuh)",
      async () => {
        const beforeFiles = new Set(fs.readdirSync(testUploadDir));

        const fd = new FormData();
        fd.append("nik", "3303014455667788");
        fd.append("nama_bidan", "Bidan Gagal Upload, A.Md.Keb");
        fd.append("tanggal_lahir", "1993-04-20");
        fd.append("alamat", "Jl. Rollback Test");
        fd.append("rt_rw", testRtAktif);
        fd.append("no_hp", "081277778888");
        fd.append("email", "bidan.rollback.test@sehat.id");
        fd.append("tanggal_selesai", todayWib);
        fd.append("password_konfirmasi", "SandiPastiSalah!");
        fd.append(
          "foto_file",
          new File([dummyPngBuffer], "rollback-new-photo.png", {
            type: "image/png",
          }),
        );

        const res = await gantiBidanAction(fd);
        assert.equal(res.success, false);
        assert.match(res.error || "", /Kata sandi akun salah/i);

        const afterFiles = new Set(fs.readdirSync(testUploadDir));
        assert.deepEqual(
          Array.from(afterFiles).sort(),
          Array.from(beforeFiles).sort(),
          "File foto baru yang gagal disimpan wajib dibersihkan dan foto lama tetap utuh",
        );
      },
    );
  } finally {
    // ── PEMULIHAN PENUH DATA CANONICAL & PEMBERSIHAN DATA TESTING ──
    await prisma.$transaction(async (tx) => {
      await tx.riwayat_bidan.deleteMany({
        where: { id: { notIn: existingRiwayatIds } },
      });

      await tx.log_aktivitas.deleteMany({
        where: { id: { gt: initialMaxLogId } },
      });

      await tx.push_subscription.deleteMany({
        where: { akun_modul_id: initialAkunBidan.id },
      });
      if (initialPushSubs.length > 0) {
        await tx.push_subscription.createMany({
          data: initialPushSubs.map((s) => ({
            id: s.id,
            akun_modul_id: s.akun_modul_id,
            endpoint: s.endpoint,
            p256dh: s.p256dh,
            auth: s.auth,
            user_agent: s.user_agent,
            created_at: s.created_at,
            updated_at: s.updated_at,
          })),
        });
      }

      await tx.bidan.update({
        where: { id: initialBidan.id },
        data: {
          nik: initialBidan.nik,
          nama_bidan: initialBidan.nama_bidan,
          tanggal_lahir: initialBidan.tanggal_lahir,
          alamat: initialBidan.alamat,
          rt_rw: initialBidan.rt_rw,
          no_hp: initialBidan.no_hp,
          email: initialBidan.email,
          foto_profil: initialBidan.foto_profil,
        },
      });

      await tx.akun_modul.update({
        where: { id: initialAkunBidan.id },
        data: {
          email_modul: initialAkunBidan.email_modul,
          password: initialAkunBidan.password,
          updated_at: initialAkunBidan.updated_at,
        },
      });

      for (const row of initialStrukturBidan) {
        await tx.struktur_organisasi.update({
          where: { id: row.id },
          data: {
            nama_anggota: row.nama_anggota,
            foto_profil: row.foto_profil,
            no_hp: row.no_hp,
            nik: row.nik,
          },
        });
      }

      if (createdTempRwIds.length > 0) {
        await tx.wilayah_rt.deleteMany({
          where: { rw_id: { in: createdTempRwIds } },
        });
        await tx.wilayah_rw.deleteMany({
          where: { id: { in: createdTempRwIds } },
        });
      }
    });

    for (const filePath of createdTempFiles) {
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch {
        // Ignore cleanup errors
      }
    }

    // Verifikasi pemulihan canonical berhasil
    const restoredBidan = await getBidanProfile();
    assert.equal(restoredBidan?.nik, initialBidan.nik);
    assert.equal(restoredBidan?.email, initialBidan.email);
    assert.equal(restoredBidan?.rt_rw, initialBidan.rt_rw);
    assert.equal(restoredBidan?.foto_profil, initialBidan.foto_profil);

    const restoredAkun = await prisma.akun_modul.findUnique({
      where: { id: initialAkunBidan.id },
    });
    assert.equal(restoredAkun?.email_modul, initialAkunBidan.email_modul);
    assert.equal(restoredAkun?.password, initialAkunBidan.password);

    const remainingTestArchives = await prisma.riwayat_bidan.count({
      where: { id: { notIn: existingRiwayatIds } },
    });
    assert.equal(remainingTestArchives, 0);

    await prisma.$disconnect();
  }
});
