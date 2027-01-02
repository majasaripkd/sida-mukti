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


test("Top Header & Notifikasi Bidan — Test Suite", async (t) => {
  const {
    getGreetingByHour,
    getJakartaHour,
    formatJakartaDateTime,
  } = await import("../src/components/top-header");

  const { kirimNotifikasiBidan } = await import("../src/server/notifikasi");
  const { markBidanNotificationsAsRead } = await import("../src/server/bidan-dashboard");
  const prisma = (await import("../src/lib/prisma")).default;

  await t.test("1. GREETING DINAMIS BERBASIS WAKTU REAL-TIME (§2.1 & _Global/03.md §3.1)", () => {
    // 1.1 Rentang 04.00–10.59 → Selamat Pagi
    assert.equal(getGreetingByHour(4), "Selamat Pagi");
    assert.equal(getGreetingByHour(7), "Selamat Pagi");
    assert.equal(getGreetingByHour(10), "Selamat Pagi");

    // 1.2 Rentang 11.00–14.59 → Selamat Siang
    assert.equal(getGreetingByHour(11), "Selamat Siang");
    assert.equal(getGreetingByHour(12), "Selamat Siang");
    assert.equal(getGreetingByHour(14), "Selamat Siang");

    // 1.3 Rentang 15.00–17.59 → Selamat Sore
    assert.equal(getGreetingByHour(15), "Selamat Sore");
    assert.equal(getGreetingByHour(16), "Selamat Sore");
    assert.equal(getGreetingByHour(17), "Selamat Sore");

    // 1.4 Rentang 18.00–03.59 → Selamat Malam
    assert.equal(getGreetingByHour(18), "Selamat Malam");
    assert.equal(getGreetingByHour(21), "Selamat Malam");
    assert.equal(getGreetingByHour(23), "Selamat Malam");
    assert.equal(getGreetingByHour(0), "Selamat Malam");
    assert.equal(getGreetingByHour(2), "Selamat Malam");
    assert.equal(getGreetingByHour(3), "Selamat Malam");

    // 1.5 Eksekusi konversi jam timezone resmi Asia/Jakarta
    const utcMidnight = new Date("2026-09-09T00:00:00Z"); // 07:00 WIB
    assert.equal(getJakartaHour(utcMidnight), 7);
    assert.equal(getGreetingByHour(getJakartaHour(utcMidnight)), "Selamat Pagi");

    const utcSiang = new Date("2026-09-09T05:00:00Z"); // 12:00 WIB
    assert.equal(getJakartaHour(utcSiang), 12);
    assert.equal(getGreetingByHour(getJakartaHour(utcSiang)), "Selamat Siang");

    const utcSore = new Date("2026-09-09T09:00:00Z"); // 16:00 WIB
    assert.equal(getJakartaHour(utcSore), 16);
    assert.equal(getGreetingByHour(getJakartaHour(utcSore)), "Selamat Sore");

    const utcMalam = new Date("2026-09-09T13:00:00Z"); // 20:00 WIB
    assert.equal(getJakartaHour(utcMalam), 20);
    assert.equal(getGreetingByHour(getJakartaHour(utcMalam)), "Selamat Malam");

    // Tanggal dan waktu format
    const dtInfo = formatJakartaDateTime(utcMidnight);
    assert.ok(dtInfo.dayDate.includes("2026"));
    assert.ok(dtInfo.time.includes("WIB"));
  });

  await t.test("2. SUMBER DAN ROUTING NOTIFIKASI MODUL BIDAN (§2.3.1, §2.3.2, §2.3.3)", async () => {
    // 2.1 Ambil akun modul Bidan
    const bidanAccount = await prisma.akun_modul.findUnique({
      where: { nama_modul: "Bidan" },
    });
    assert.ok(bidanAccount, "Akun modul Bidan harus tersedia di database");

    // 2.2 Kirim notifikasi baru
    const testPesan = `Test Notifikasi Unit Test ${Date.now()}`;
    await kirimNotifikasiBidan(testPesan);

    // Cari di tabel notifikasi
    const notifCreated = await prisma.notifikasi.findFirst({
      where: { isi_notifikasi: testPesan },
    });
    assert.ok(notifCreated);
    assert.equal(notifCreated.akun_modul_id, bidanAccount.id);
    assert.equal(notifCreated.status_baca, false);

    // 2.3 Tandai terbaca (mark as read)
    await markBidanNotificationsAsRead();
    const notifAfterRead = await prisma.notifikasi.findUnique({
      where: { id: notifCreated.id },
    });
    assert.ok(notifAfterRead);
    assert.equal(notifAfterRead.status_baca, true);

    // Cleanup notifikasi test
    await prisma.notifikasi.delete({
      where: { id: notifCreated.id },
    });
  });

  await t.test("3. EVENT PENAMBAHAN WARGA DAN STATUS MEDIS (§2.3.3)", async () => {
    const { createWarga, updateStatusMedis } = await import("../src/server/warga");

    const random14 = Math.floor(10000000000000 + Math.random() * 90000000000000).toString();
    const uniqueNik = `99${random14}`.slice(0, 16);
    const namaWarga = `Warga Uji Coba ${Date.now().toString().slice(-4)}`;

    // 3.1 Buat warga baru -> trigger "Warga baru [Nama] ditambahkan"
    const warga = await createWarga({
      nik: uniqueNik,
      nama: namaWarga,
      jenis_kelamin: "Perempuan",
      tanggal_lahir: "2000-01-01",
      no_kk: "3301010101010001",
      status_keluarga: "Anak",
      status_pernikahan: "Belum Kawin",
      rt_rw: "01/01",
    });

    const notifWargaBaru = await prisma.notifikasi.findFirst({
      where: {
        isi_notifikasi: `Warga baru ${namaWarga} ditambahkan`,
      },
      orderBy: { created_at: "desc" },
    });
    assert.ok(notifWargaBaru, "Notifikasi penambahan warga baru harus dibuat otomatis");
    assert.equal(notifWargaBaru.status_baca, false);

    // 3.2 Update status medis -> trigger "Status medis [Nama] diperbarui"
    await updateStatusMedis(warga.id, {
      status_medis: "Ibu Hamil",
    });

    const notifStatusMedis = await prisma.notifikasi.findFirst({
      where: {
        isi_notifikasi: {
          contains: namaWarga,
        },
      },
      orderBy: { created_at: "desc" },
    });
    assert.ok(notifStatusMedis, "Notifikasi perubahan status medis harus dibuat otomatis");
    assert.equal(notifStatusMedis.status_baca, false);

    // Cleanup test data
    if (notifWargaBaru) {
      await prisma.notifikasi.delete({ where: { id: notifWargaBaru.id } });
    }
    if (notifStatusMedis) {
      await prisma.notifikasi.delete({ where: { id: notifStatusMedis.id } });
    }
    await prisma.snapshot_sasaran_bulanan.deleteMany({ where: { warga_id: warga.id } });
    await prisma.siklus_reproduksi.deleteMany({ where: { warga_id: warga.id } });
    await prisma.master_warga.delete({ where: { id: warga.id } });
  });
});
