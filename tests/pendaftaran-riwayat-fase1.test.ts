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
  status_antrean,
  status_keaktifan_warga,
  jenis_kelamin,
  status_keluarga,
  status_pernikahan,
} from "@prisma/client";

/**
 * Test Suite — Modul Meja Pendaftaran: Menu Riwayat Pendaftaran (Fase 1)
 *
 * Source of Truth:
 * - _Spesifik/Pendaftaran_Riwayat_Pendaftaran.md:
 *   - §1. Tujuan dan Struktur Halaman (§1.1 Struktur Navigasi 3 Tab, §1.2 Ketentuan Umum Integrasi)
 *   - §12. CONSTRAINT GLOBAL UI/UX DAN DATA (§12.1 Konsistensi UI/UX, §12.2 Integritas State dan Persistence, §12.3 Relasi Sumber Data)
 *
 * Global References:
 * - _Global/01.md:
 *   - §1.2 Sinkronisasi Data Real-Time
 *   - §2.2 Arsitektur Routing
 *   - §2.3 Database dan ORM
 *   - §2.4 UI Component System
 *   - §3.1 Directive `use client`
 *   - §15.4 Riwayat Pendaftaran
 *   - §20.1 src/server/actions.ts
 *   - §20.2 src/server/data.ts
 *   - §24.1 Pembagian Tanggung Jawab Layer
 *   - §24.2 Dependency Restriction
 *   - §25 Konsistensi Implementasi Wajib
 * - _Global/03.md:
 *   - §1.1-1.2 Design System & Standar UI/UX
 *   - §4.1 Active Navigation Item
 *   - §5.4 Navigasi Tingkat Kedua
 */
test("Meja Pendaftaran — Menu Riwayat Pendaftaran (Fase 1) Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getRegistrationQueues,
    getRegistrationArchiveQueues,
    allocateQueueReceipt,
    confirmQueueReceipt,
  } = await import("../src/server/queue");
  const { RIWAYAT_PENDAFTARAN_TABS } = await import(
    "../src/components/pendaftaran/riwayat-pendaftaran-container"
  );

  const timestamp = Date.now();
  const testNik = `3273${String(timestamp).slice(-12)}`;
  const testNoKk = `3273010101${String(timestamp).slice(-6)}`;

  let wargaId: number;

  await t.test("Setup data pengujian", async () => {
    const warga = await prisma.master_warga.create({
      data: {
        nama: `Warga Uji Riwayat Pendaftaran ${timestamp}`,
        nik: testNik,
        no_kk: testNoKk,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("1998-04-10"),
        rt_rw: "03/04",
        status_keluarga: status_keluarga.ISTRI,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    wargaId = warga.id;
    assert.ok(wargaId, "Warga uji berhasil dibuat");
  });

  await t.test(
    "Struktur Navigasi Tabbed Interface memiliki tepat 2 Tab Canonical (Data Pendaftaran & Antrean Dilewati)",
    async () => {
      assert.equal(
        RIWAYAT_PENDAFTARAN_TABS.length,
        2,
        "Wajib terdiri atas tepat 2 tab setelah penggabungan",
      );

      assert.deepEqual(
        RIWAYAT_PENDAFTARAN_TABS.map((t) => t.id),
        ["data-pendaftaran", "antrean-dilewati"],
        "ID Tab canonical wajib: data-pendaftaran, antrean-dilewati",
      );

      assert.deepEqual(
        RIWAYAT_PENDAFTARAN_TABS.map((t) => t.label),
        ["Data Pendaftaran", "Antrean Dilewati"],
        "Label Tab canonical wajib: Data Pendaftaran, Antrean Dilewati",
      );
    },
  );

  await t.test(
    "§12.3: Relasi Sumber Data & Integritas Snapshot sasaran_saat_daftar",
    async () => {
      const idempotencyKey = `riwayat-fase1-${timestamp}`;
      const alloc = await allocateQueueReceipt({
        wargaId,
        idempotencyKey,
      });

      const confirmed = await confirmQueueReceipt(alloc.allocationId);
      assert.equal(confirmed.confirmed, true);

      // Verifikasi di database: riwayat_pendaftaran menyimpan snapshot sasaran_saat_daftar
      const riwayat = await prisma.riwayat_pendaftaran.findUnique({
        where: { id: confirmed.registrationId },
      });

      assert.ok(riwayat, "Record riwayat_pendaftaran wajib ada");
      assert.ok(
        riwayat.sasaran_saat_daftar,
        "Wajib memuat snapshot sasaran_saat_daftar",
      );
      assert.equal(
        riwayat.nomor_antrean,
        confirmed.receiptNumber,
        "Nomor antrean asli wajib konsisten",
      );

      // Verifikasi bahwa getRegistrationQueues menyajikan field snapshot dan relasi master_warga
      const todayList = await getRegistrationQueues();
      const foundToday = todayList.find((item) => item.receiptNumber === confirmed.receiptNumber);
      assert.ok(foundToday, "Antrean wajib ditemukan pada data hari ini");
      assert.equal(foundToday.nik, testNik, "NIK wajib sesuai dari master_warga");
      assert.equal(foundToday.residentName, `Warga Uji Riwayat Pendaftaran ${timestamp}`);
      assert.equal(
        foundToday.sasaranIndividu,
        riwayat.sasaran_saat_daftar,
        "Sasaran individu wajib bersumber dari snapshot riwayat_pendaftaran.sasaran_saat_daftar (§12.3)",
      );
    },
  );

  await t.test(
    "§10.1, §10.2, §12.2: Arsip Pendaftaran Read-Only dan Audit Trail",
    async () => {
      // Tambahkan satu data riwayat historis masa lalu (kemarin) yang berstatus SELESAI
      const yesterday = new Date(Date.now() - 86400000);
      const pastRecord = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaId,
          nomor_antrean: "B-099",
          sasaran_saat_daftar: "Dewasa",
          status_antrean: status_antrean.SELESAI,
          tanggal_pendaftaran: yesterday,
          waktu_daftar: yesterday,
          waktu_selesai: yesterday,
          rt_rw_saat_daftar: "03/04",
        },
      });

      const archiveList = await getRegistrationArchiveQueues({
        search: "B-099",
        periode: "SEMUA",
      });

      assert.ok(archiveList.length > 0, "Data arsip historis harus dapat ditemukan");
      const foundArchive = archiveList.find((r) => r.receiptNumber === "B-099");
      assert.ok(foundArchive, "Record B-099 harus ada di arsip");
      assert.equal(foundArchive.status, status_antrean.SELESAI);
      assert.equal(foundArchive.sasaranIndividu, "Dewasa");
      assert.equal(foundArchive.nik, testNik);

      // Bersihkan record masa lalu
      await prisma.riwayat_pendaftaran.delete({
        where: { id: pastRecord.id },
      });
    },
  );

  await t.test("Cleanup data pengujian", async () => {
    await prisma.alokasi_nomor_antrean.deleteMany({
      where: { warga_id: wargaId },
    });
    const riwayats = await prisma.riwayat_pendaftaran.findMany({
      where: { warga_id: wargaId },
      select: { id: true },
    });
    const ids = riwayats.map((r) => r.id);
    await prisma.antrean.deleteMany({
      where: { riwayat_pendaftaran_id: { in: ids } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { id: { in: ids } },
    });
    await prisma.master_warga.delete({
      where: { id: wargaId },
    });
  });
});
