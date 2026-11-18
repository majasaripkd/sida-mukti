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

import * as fs from "node:fs";
import * as path from "node:path";

test("Fitur Hapus Semua Notifikasi Modul Bidan — Test Suite", async (t) => {
  const prisma = (await import("../src/lib/prisma")).default;
  const { kirimNotifikasiBidan } = await import("../src/server/notifikasi");
  const { deleteAllBidanNotifications } = await import("../src/server/bidan-dashboard");

  await t.test("1. Verifikasi fungsi deleteAllBidanNotifications pada database laboratorium sida_mukti_test", async () => {
    // 1.1 Pastikan akun modul Bidan tersedia
    const bidanAccount = await prisma.akun_modul.findUnique({
      where: { nama_modul: "Bidan" },
    });
    assert.ok(bidanAccount, "Akun modul Bidan harus tersedia di database");

    // 1.2 Masukkan data notifikasi uji coba
    const timestamp = Date.now();
    const testMsg1 = `Uji Coba Notifikasi 1 - ${timestamp}`;
    const testMsg2 = `Uji Coba Notifikasi 2 - ${timestamp}`;

    await kirimNotifikasiBidan(testMsg1);
    await kirimNotifikasiBidan(testMsg2);

    // 1.3 Verifikasi data uji coba berhasil masuk
    const countBefore = await prisma.notifikasi.count({
      where: { akun_modul_id: bidanAccount.id },
    });
    assert.ok(countBefore >= 2, "Notifikasi pengujian harus berhasil masuk ke database");

    // 1.4 Eksekusi fungsi hapus semua notifikasi
    await deleteAllBidanNotifications();

    // 1.5 Verifikasi seluruh notifikasi Bidan telah terhapus
    const countAfter = await prisma.notifikasi.count({
      where: { akun_modul_id: bidanAccount.id },
    });
    assert.equal(countAfter, 0, "Seluruh notifikasi Bidan harus terhapus bersih (count 0)");
  });

  await t.test("2. Verifikasi UI top-header.tsx: label 'Modul Bidan' dihilangkan, ikon trash ditambahkan, pop-up card konfirmasi", async () => {
    const topHeaderPath = path.resolve(__dirname, "../src/components/top-header.tsx");
    const content = fs.readFileSync(topHeaderPath, "utf-8");

    // 2.1 Label "Modul Bidan" pada header notifikasi dropdown harus sudah dihilangkan
    // Cari bagian dropdown header Pemberitahuan
    const notifHeaderMatch = content.match(/<span className="font-semibold text-sm text-foreground">Pemberitahuan<\/span>[\s\S]*?<\/div>/);
    assert.ok(notifHeaderMatch, "Header notifikasi dropdown harus ditemukan");
    assert.ok(
      !notifHeaderMatch[0].includes("Modul Bidan"),
      "Label 'Modul Bidan' di dalam header notifikasi harus sudah dihilangkan"
    );

    // 2.2 Ikon tempat sampah (outline trash icon / Trash2) harus ada sebagai pengganti
    assert.ok(
      notifHeaderMatch[0].includes("Trash2"),
      "Ikon tempat sampah (Trash2) harus ada pada header notifikasi"
    );
    assert.ok(
      notifHeaderMatch[0].includes('id="btn-hapus-semua-notifikasi"'),
      "Tombol ikon tempat sampah harus memiliki id 'btn-hapus-semua-notifikasi'"
    );

    // 2.3 Pop-up card konfirmasi dengan pesan 'Hapus semua notifikasi?'
    assert.ok(
      content.includes("Hapus semua notifikasi?"),
      "Harus memuat teks pesan 'Hapus semua notifikasi?' pada pop-up konfirmasi"
    );

    // 2.4 Tombol aksi 'Ya' dan 'Tidak'
    assert.ok(
      /Tidak\s*<\/Button>/.test(content),
      "Harus memuat tombol aksi 'Tidak' pada pop-up card konfirmasi"
    );
    assert.ok(
      /Ya\s*<\/Button>/.test(content),
      "Harus memuat tombol aksi 'Ya' pada pop-up card konfirmasi"
    );

    // 2.5 Pemanggilan API DELETE /api/bidan/notifikasi
    assert.ok(
      content.includes("fetch('/api/bidan/notifikasi'"),
      "Harus memanggil endpoint /api/bidan/notifikasi saat konfirmasi Ya"
    );
    assert.ok(
      content.includes("method: 'DELETE'"),
      "Metode HTTP yang dipanggil harus DELETE"
    );
  });

  await t.test("3. Pembersihan akhir dan status database laboratorium sida_mukti_test", async () => {
    const bidanAccount = await prisma.akun_modul.findUnique({
      where: { nama_modul: "Bidan" },
    });
    if (bidanAccount) {
      const remainingNotif = await prisma.notifikasi.count({
        where: { akun_modul_id: bidanAccount.id },
      });
      assert.equal(remainingNotif, 0, "Data pengujian di sida_mukti_test harus bersih kembali");
    }
  });
});
