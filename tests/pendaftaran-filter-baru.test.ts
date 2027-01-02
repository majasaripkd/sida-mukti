/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
import * as fs from "node:fs";
import * as path from "node:path";

const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import "./safety-sensor";

import test from "node:test";
import assert from "node:assert/strict";
import {
  domisili,
  jenis_kelamin,
  status_antrean,
  status_keaktifan_warga,
  status_keluarga,
  status_pernikahan,
} from "@prisma/client";
import type { QueueDeskEntry } from "../src/server/data";

test("Filter Baru Pendaftaran, Riwayat Pendaftaran & Info Status Medis Bidan", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getOperationalDate,
    getRegistrationArchiveQueues,
  } = await import("../src/server/queue");
  const { listWargaPaginated } = await import("../src/server/warga");
  const {
    filterArsipClientSafeguard,
    sortArchiveQueues,
    sortOperationalQueues,
  } = await import("../src/components/pendaftaran/riwayat-pendaftaran-container");

  // ─── 1. Kontrak UI / Source Checks (tanpa hardcode & sesuai ketentuan submenu) ───
  await t.test("1. Kontrak UI Menu Pendaftaran, 3 Submenu Riwayat Pendaftaran, dan Modal Bidan", () => {
    const pendaftaranSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/pendaftaran/pendaftaran-container.tsx"),
      "utf-8",
    );
    const pendaftaranPageSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/meja-pendaftaran/pendaftaran/page.tsx"),
      "utf-8",
    );
    const riwayatSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/pendaftaran/riwayat-pendaftaran-container.tsx"),
      "utf-8",
    );
    const bidanModalSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/bidan/master-warga/tambah-warga-modal.tsx"),
      "utf-8",
    );

    // SSR default Aktif pada Menu Pendaftaran
    assert.ok(
      pendaftaranPageSrc.includes('status_keaktifan_warga: "Aktif"'),
      "page.tsx Pendaftaran wajib memakai status_keaktifan_warga: 'Aktif'",
    );

    // Menu Pendaftaran memakai helper dinamis & AbortController
    assert.ok(pendaftaranSrc.includes("buildSasaranFilterOptions(initialAturanStatusUsia)"));
    assert.ok(pendaftaranSrc.includes("useWilayahOptions()"));
    assert.ok(pendaftaranSrc.includes("buildRwFilterOptions("));
    assert.ok(pendaftaranSrc.includes("buildRtFilterOptions("));
    assert.ok(pendaftaranSrc.includes("btn-reset-filter-pendaftaran"));
    assert.ok(pendaftaranSrc.includes("loadMoreAbortRef"));

    // Riwayat Pendaftaran: opsi Sasaran dinamis (bukan hardcode <option value="Bayi">Bayi</option>)
    assert.ok(riwayatSrc.includes("buildSasaranFilterOptions(initialAturanStatusUsia)"));
    assert.ok(!riwayatSrc.includes('>Bayi</option>'));
    assert.ok(!riwayatSrc.includes('>Lansia</option>'));
    // Dropdown Status Antrean Hari Ini tanpa DILEWATI
    const todayStatusBlock = riwayatSrc.match(/const TODAY_STATUS_OPTIONS = \[[\s\S]*?\] as const;/);
    assert.ok(todayStatusBlock, "TODAY_STATUS_OPTIONS wajib ada");
    assert.ok(!todayStatusBlock[0].includes("DILEWATI"), "TODAY_STATUS_OPTIONS tidak boleh memuat DILEWATI");
    // Toggle Hanya Panggilan Ulang
    assert.ok(riwayatSrc.includes('id="toggle-hanya-panggilan-ulang"'));
    // Dropdown Status hanya dirender pada mode HARI_INI (tidak di Antrean Dilewati)
    assert.ok(riwayatSrc.includes('isRealtimeTodayMode && (\n                <div className="group relative w-full min-w-0">'));
    assert.ok(riwayatSrc.includes('id="filter-status-select"'));

    // Teks informasi status medis modal Tambah Warga Bidan
    assert.ok(bidanModalSrc.includes("Informasi Status Medis"));
    assert.ok(
      bidanModalSrc.includes(
        "Status Medis (Ibu Hamil, Ibu Nifas, Ibu Menyusui) tidak diinput saat penambahan warga baru. Setelah data tersimpan, status medis dapat diatur atau diperbarui melalui submenu Status Medis oleh Bidan maupun di Meja Pendaftaran oleh Kader.",
      ),
    );
    assert.ok(!bidanModalSrc.includes("dikelola secara eksklusif oleh"));
  });

  // ─── 2. Safeguard & Sorting Sisi Klien (Arsip & Operasional) ───
  await t.test("2. Client Safeguard Arsip (RW/RT presisi, Kluster, Domisili, Sorting) & Operasional Nama A-Z", () => {
    const mockArchive: QueueDeskEntry[] = [
      {
        id: "rp-1",
        category: "KLUSTER_2",
        registrationId: 1,
        queueNumber: 10,
        receiptNumber: "A-010",
        residentName: "Zaki",
        sasaranIndividu: "Bayi",
        status: "SELESAI",
        domisili: "Warga Asli",
        rtRw: "01/02", // RT 01, RW 02
        tanggalDaftar: "2026-12-01",
        waktuDaftar: "2026-12-01T08:00:00.000Z",
      },
      {
        id: "rp-2",
        category: "KLUSTER_3",
        registrationId: 2,
        queueNumber: 2,
        receiptNumber: "B-002",
        residentName: "Andi",
        sasaranIndividu: "Dewasa",
        status: "SELESAI",
        domisili: "Warga Luar",
        rtRw: "02/01", // RT 02, RW 01 (tidak boleh cocok dengan filter RT 01 atau RW 02!)
        tanggalDaftar: "2026-12-02",
        waktuDaftar: "2026-12-02T08:00:00.000Z",
      },
      {
        id: "rp-3",
        category: "KLUSTER_2",
        registrationId: 3,
        queueNumber: 2,
        receiptNumber: "A-002",
        residentName: "Budi",
        sasaranIndividu: "Balita",
        status: "DILEWATI",
        domisili: "Warga Asli",
        rtRw: "01/02",
        tanggalDaftar: "2026-12-03",
        waktuDaftar: "2026-12-03T08:00:00.000Z",
      },
    ];

    // RW 02 tidak boleh menangkap 02/01
    const rw02 = filterArsipClientSafeguard(mockArchive, { rw: "02" });
    assert.deepEqual(rw02.map((i) => i.id), ["rp-1", "rp-3"]);

    // RT 01 tidak boleh menangkap 02/01
    const rt01 = filterArsipClientSafeguard(mockArchive, { rt: "01" });
    assert.deepEqual(rt01.map((i) => i.id), ["rp-1", "rp-3"]);

    // Kluster 3 (B)
    const k3 = filterArsipClientSafeguard(mockArchive, { kluster: "KLUSTER_3" });
    assert.deepEqual(k3.map((i) => i.id), ["rp-2"]);

    // Domisili Warga Luar
    const luar = filterArsipClientSafeguard(mockArchive, { domisili: "Warga Luar" });
    assert.deepEqual(luar.map((i) => i.id), ["rp-2"]);

    // Sorting arsip
    assert.deepEqual(
      sortArchiveQueues(mockArchive, "terbaru").map((i) => i.id),
      ["rp-3", "rp-2", "rp-1"],
    );
    assert.deepEqual(
      sortArchiveQueues(mockArchive, "terlama").map((i) => i.id),
      ["rp-1", "rp-2", "rp-3"],
    );
    assert.deepEqual(
      sortArchiveQueues(mockArchive, "nomor").map((i) => i.receiptNumber),
      ["A-002", "A-010", "B-002"],
    );
    assert.deepEqual(
      sortArchiveQueues(mockArchive, "nama-az").map((i) => i.residentName),
      ["Andi", "Budi", "Zaki"],
    );

    // Sorting operasional Nama A-Z (prioritas recalledAt tetap di atas)
    const opSorted = sortOperationalQueues(
      [
        { ...mockArchive[0]!, recalledAt: null },
        { ...mockArchive[1]!, recalledAt: new Date("2026-12-02T09:00:00.000Z") },
        { ...mockArchive[2]!, recalledAt: null },
      ],
      "nama-az",
    );
    assert.deepEqual(opSorted.map((i) => i.residentName), ["Andi", "Budi", "Zaki"]);
  });

  // ─── 3. Pengujian Database Nyata di sida_mukti_test (Snapshot RW/RT, Domisili, Kluster, Pendaftaran Filters) ───
  const tag = `FltrBaru${Date.now()}`;
  const operationalDate = getOperationalDate();
  const y1 = new Date(operationalDate.getTime() - 24 * 60 * 60 * 1000);
  const y2 = new Date(operationalDate.getTime() - 48 * 60 * 60 * 1000);
  const y1DateOnly = new Date(`${y1.toISOString().split("T")[0]}T00:00:00.000Z`);
  const y2DateOnly = new Date(`${y2.toISOString().split("T")[0]}T00:00:00.000Z`);

  const createdWargaIds: number[] = [];
  const createdRegIds: number[] = [];

  try {
    const suffix = String(Date.now()).slice(-10);

    const wAsli = await prisma.master_warga.create({
      data: {
        nama: `${tag} Alpha Asli`,
        nik: `3277${suffix}01`,
        no_kk: `3277${suffix}99`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date("1995-04-10"),
        rt_rw: "02/01", // RT/RW terkini BERBEDA dari snapshot arsip "01/02"!
        domisili: domisili.WARGA_ASLI,
        status_keluarga: status_keluarga.ISTRI,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    createdWargaIds.push(wAsli.id);

    const wLuar = await prisma.master_warga.create({
      data: {
        nama: `${tag} Beta Luar`,
        nik: `3277${suffix}02`,
        no_kk: `3277${suffix}99`,
        jenis_kelamin: jenis_kelamin.LAKI_LAKI,
        tanggal_lahir: new Date("1985-06-20"),
        rt_rw: "03/04",
        domisili: domisili.WARGA_LUAR,
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    createdWargaIds.push(wLuar.id);

    const wPindah = await prisma.master_warga.create({
      data: {
        nama: `${tag} Gamma Pindah`,
        nik: `3277${suffix}03`,
        no_kk: `3277${suffix}99`,
        jenis_kelamin: jenis_kelamin.LAKI_LAKI,
        tanggal_lahir: new Date("1990-01-01"),
        rt_rw: "01/02",
        domisili: domisili.WARGA_ASLI,
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_pernikahan: status_pernikahan.BELUM_KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.PINDAH,
      },
    });
    createdWargaIds.push(wPindah.id);

    // Arsip 1: snapshot rt_rw_saat_daftar = "01/02" (padahal master_warga kini "02/01")
    const r1 = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wAsli.id,
        rt_rw_saat_daftar: "01/02",
        nomor_antrean: "A-951",
        sasaran_saat_daftar: "Ibu Hamil",
        status_antrean: status_antrean.SELESAI,
        tanggal_pendaftaran: y1DateOnly,
        waktu_daftar: y1,
        waktu_selesai: y1,
      },
    });
    createdRegIds.push(r1.id);

    // Arsip 2: snapshot "02/01", Kluster 3 (B), Warga Luar
    const r2 = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wLuar.id,
        rt_rw_saat_daftar: "02/01",
        nomor_antrean: "B-952",
        sasaran_saat_daftar: "Dewasa",
        status_antrean: status_antrean.DILEWATI,
        tanggal_pendaftaran: y2DateOnly,
        waktu_daftar: y2,
        waktu_dilewati: y2,
      },
    });
    createdRegIds.push(r2.id);

    await t.test("3a. getRegistrationArchiveQueues memfilter RW/RT berdasarkan snapshot rt_rw_saat_daftar", async () => {
      // Filter rw="02", rt="01" harus menemukan r1 (snapshot "01/02", bukan master_warga "02/01")
      const bySnapshot = await getRegistrationArchiveQueues({
        search: tag,
        periode: "SEMUA",
        rw: "02",
        rt: "01",
      });
      assert.deepEqual(
        bySnapshot.map((i) => i.registrationId),
        [r1.id],
      );
      assert.equal(bySnapshot[0]?.rtRw, "01/02", "rtRw arsip wajib mengutamakan snapshot rt_rw_saat_daftar");
      assert.equal(bySnapshot[0]?.domisili, "Warga Asli");

      // Filter rw="01", rt="02" hanya boleh menemukan r2 (snapshot "02/01"), bukan r1
      const byWrongCurrent = await getRegistrationArchiveQueues({
        search: tag,
        periode: "SEMUA",
        rw: "01",
        rt: "02",
      });
      assert.deepEqual(
        byWrongCurrent.map((i) => i.registrationId),
        [r2.id],
      );
    });

    await t.test("3b. getRegistrationArchiveQueues mendukung filter kluster, domisili, dan sorting", async () => {
      const onlyK3 = await getRegistrationArchiveQueues({
        search: tag,
        periode: "SEMUA",
        kluster: "KLUSTER_3",
      });
      assert.deepEqual(onlyK3.map((i) => i.registrationId), [r2.id]);

      const onlyLuar = await getRegistrationArchiveQueues({
        search: tag,
        periode: "SEMUA",
        domisili: "Warga Luar",
      });
      assert.deepEqual(onlyLuar.map((i) => i.registrationId), [r2.id]);

      const sortTerlama = await getRegistrationArchiveQueues({
        search: tag,
        periode: "SEMUA",
        sort: "terlama",
      });
      assert.deepEqual(sortTerlama.map((i) => i.registrationId), [r2.id, r1.id]);

      const sortNomor = await getRegistrationArchiveQueues({
        search: tag,
        periode: "SEMUA",
        sort: "nomor",
      });
      assert.deepEqual(sortNomor.map((i) => i.receiptNumber), ["A-951", "B-952"]);
    });

    await t.test("3c. listWargaPaginated Menu Pendaftaran memfilter Aktif/Pindah, RW/RT, Domisili, Jenis Kelamin, dan Sort", async () => {
      const onlyAktif = await listWargaPaginated({
        query: tag,
        status_keaktifan_warga: "Aktif",
      });
      assert.equal(onlyAktif.total, 2);
      assert.ok(onlyAktif.warga.every((w) => w.status_keaktifan_warga === "Aktif"));

      const onlyPindah = await listWargaPaginated({
        query: tag,
        status_keaktifan_warga: "Pindah",
      });
      assert.deepEqual(onlyPindah.warga.map((w) => w.id), [wPindah.id]);

      const semuaStatus = await listWargaPaginated({
        query: tag,
        status_keaktifan_warga: "Semua",
        sort: "z-a",
      });
      assert.equal(semuaStatus.total, 3);
      assert.deepEqual(semuaStatus.warga.map((w) => w.id), [wPindah.id, wLuar.id, wAsli.id]);

      const filterKombinasi = await listWargaPaginated({
        query: tag,
        rw: "01",
        rt: "02",
        domisili: "Warga Asli",
        jenis_kelamin: "Perempuan",
        status_keaktifan_warga: "Aktif",
      });
      assert.deepEqual(filterKombinasi.warga.map((w) => w.id), [wAsli.id]);
    });
  } finally {
    if (createdRegIds.length > 0) {
      await prisma.riwayat_pendaftaran.deleteMany({
        where: { id: { in: createdRegIds } },
      });
    }
    if (createdWargaIds.length > 0) {
      await prisma.master_warga.deleteMany({
        where: { id: { in: createdWargaIds } },
      });
    }
  }
});
