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
import fs from "node:fs";
import path from "node:path";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import {
  hari_operasional,
  jenis_ikon_status,
  kategori_aktivitas,
} from "@prisma/client";
import { ALL_SASARAN_K2, ALL_SASARAN_K3 } from "../src/lib/skrining";
import { getTodayJakartaDateString } from "../src/lib/validations/jadwal";
import { BidanInfoCardsSection } from "../src/components/bidan/dashboard/bidan-info-cards-section";
import type { BidanDashboardRingkasanSekunder } from "../src/server/bidan-dashboard";

test("Bidan Dashboard Info Cards — Unit, DB Read-Only, Security & Render Test Suite", async (t) => {
  const {
    hitungRisikoKlinisBulanBerjalan,
    buildSebaranSasaranAktif,
    getBidanDashboardRingkasanSekunder,
  } = await import("../src/server/bidan-dashboard");
  const { default: prisma } = await import("../src/lib/prisma");

  await t.test("1. Perhitungan risiko klinis bulan berjalan murni (deduplikasi, warga aktif saja, K2 vs K3)", () => {
    const activeWargaIdSet = new Set([1, 2, 3]);
    const wargaSasaranMap = new Map<number, string>([
      [1, "Ibu Hamil"], // K2
      [2, "Dewasa"],    // K3
      [3, "Balita"],    // K2
      [99, "Lansia"],   // Tidak aktif
    ]);

    const summary = hitungRisikoKlinisBulanBerjalan({
      activeWargaIdSet,
      wargaSasaranMap,
      skriningBulanBerjalan: [
        // Warga 1 (K2): TBC positif dua kali (harus deduplikasi jadi 1) + rujuk manual Ya
        {
          warga_id: 1,
          kesimpulan_rujukan: true,
          indikator_tbc_positif: true,
          payload_jawaban: { rujuk: "Ya" },
        },
        {
          warga_id: 1,
          kesimpulan_rujukan: false,
          indikator_tbc_positif: true,
          payload_jawaban: { rujuk: "Tidak" },
        },
        // Warga 2 (K3): risiko otomatis saja, bukan TBC, rujuk manual Tidak
        {
          warga_id: 2,
          kesimpulan_rujukan: true,
          indikator_tbc_positif: false,
          payload_jawaban: { rujuk: "Tidak" },
        },
        // Warga 3 (K2): sehat semua
        {
          warga_id: 3,
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          payload_jawaban: { rujuk: "Tidak" },
        },
        // Warga 99 (non-aktif): harus diabaikan
        {
          warga_id: 99,
          kesimpulan_rujukan: true,
          indikator_tbc_positif: true,
          payload_jawaban: { rujuk: "Ya" },
        },
      ],
    });

    assert.equal(summary.tbcPositif, 1);
    assert.equal(summary.k2.tbcPositif, 1);
    assert.equal(summary.k3.tbcPositif, 0);

    assert.equal(summary.risikoOtomatis, 2);
    assert.equal(summary.k2.risikoOtomatis, 1);
    assert.equal(summary.k3.risikoOtomatis, 1);

    assert.equal(summary.rujukManual, 1);
    assert.equal(summary.k2.rujukManual, 1);
    assert.equal(summary.k3.rujukManual, 0);
  });

  await t.test("2. buildSebaranSasaranAktif selalu memuat 8 sasaran K2 dan 2 sasaran K3", () => {
    const sebaran = buildSebaranSasaranAktif(
      { Bayi: 3, "Ibu Hamil": 2 },
      { Dewasa: 10, Lansia: 5 }
    );

    assert.equal(sebaran.k2.length, ALL_SASARAN_K2.length);
    assert.equal(sebaran.k3.length, ALL_SASARAN_K3.length);
    assert.equal(sebaran.k2Total, 5);
    assert.equal(sebaran.k3Total, 15);
    assert.equal(sebaran.total, 20);
    assert.equal(sebaran.k2.find((x) => x.sasaran === "Balita")?.jumlah, 0);
    assert.equal(sebaran.k2.find((x) => x.sasaran === "Bayi")?.jumlah, 3);
    assert.equal(sebaran.k3.find((x) => x.sasaran === "Lansia")?.jumlah, 5);
  });

  await t.test("3. Render zero-state BidanInfoCardsSection aman tanpa NaN/Infinity", () => {
    const markup = renderToStaticMarkup(
      React.createElement(BidanInfoCardsSection, {
        risikoKlinis: {
          tbcPositif: 0,
          risikoOtomatis: 0,
          rujukManual: 0,
          k2: { tbcPositif: 0, risikoOtomatis: 0, rujukManual: 0 },
          k3: { tbcPositif: 0, risikoOtomatis: 0, rujukManual: 0 },
        },
        sebaranSasaranAktif: buildSebaranSasaranAktif({}, {}),
        kualitasData: {
          belumSkrining1Tahun: 0,
          totalNikSementaraAktif: 0,
          nikSementaraBelumSkrining: 0,
        },
        ringkasanSekunder: {
          timestamp: new Date().toISOString(),
          jadwalTerdekat: [],
          aktivitasTerbaru: [],
        },
      })
    );

    assert.ok(markup.includes("Jadwal Posyandu Terdekat"));
    assert.ok(markup.includes("Ringkasan Risiko Klinis"));
    assert.ok(markup.includes("Sebaran Sasaran Warga Aktif"));
    assert.ok(markup.includes("Kualitas Data"));
    assert.ok(markup.includes("Aktivitas Terbaru"));
    assert.ok(markup.includes("Belum ada jadwal mendatang"));
    assert.ok(markup.includes("Belum ada warga aktif"));
    assert.ok(markup.includes("Belum ada catatan aktivitas"));
    assert.ok(!markup.includes("NaN"));
    assert.ok(!markup.includes("Infinity"));

    // Pastikan seluruh tautan cepat benar
    assert.ok(markup.includes('href="/bidan/layanan/jadwal-posyandu"'));
    assert.ok(markup.includes('href="/bidan/master-warga/hasil-skrining"'));
    assert.ok(markup.includes('href="/bidan/master-warga/warga-belum-skrining"'));
    assert.ok(markup.includes('href="/bidan/master-warga/data-warga"'));
    assert.ok(markup.includes('href="/bidan/user/log-aktivitas"'));
  });

  await t.test("4. Render berisi data BidanInfoCardsSection menampilkan badge Hari Ini, 10 sasaran, dan 5 log WIB", () => {
    const sekunder: BidanDashboardRingkasanSekunder = {
      timestamp: new Date().toISOString(),
      jadwalTerdekat: [
        {
          id: 101,
          hari: "Jumat",
          tanggalIso: "2026-12-25",
          tanggalLabel: "25 Desember 2026",
          jamBuka: "08:00",
          jamTutup: "11:00",
          rw: "RW 01",
          isHariIni: true,
        },
        {
          id: 102,
          hari: "Senin",
          tanggalIso: "2026-12-28",
          tanggalLabel: "28 Desember 2026",
          jamBuka: "08:30",
          jamTutup: "12:00",
          rw: "RW 02",
          isHariIni: false,
        },
      ],
      aktivitasTerbaru: [
        {
          id: "9007199254740993",
          kategoriAktivitas: "Data Warga",
          jenisIkonStatus: "Success",
          namaAktorSnapshot: "Bidan Uji",
          jabatanAktorSnapshot: "Bidan",
          deskripsiAktivitas: "Memperbarui data warga uji.",
          waktuAktivitas: "2026-12-25T02:30:00.000Z",
        },
        {
          id: "9007199254740994",
          kategoriAktivitas: "Sistem",
          jenisIkonStatus: "Danger",
          namaAktorSnapshot: "Sistem",
          jabatanAktorSnapshot: "Admin",
          deskripsiAktivitas: "Contoh peringatan status danger.",
          waktuAktivitas: "2026-12-25T02:00:00.000Z",
        },
      ],
    };

    const markup = renderToStaticMarkup(
      React.createElement(BidanInfoCardsSection, {
        risikoKlinis: {
          tbcPositif: 2,
          risikoOtomatis: 5,
          rujukManual: 3,
          k2: { tbcPositif: 1, risikoOtomatis: 2, rujukManual: 1 },
          k3: { tbcPositif: 1, risikoOtomatis: 3, rujukManual: 2 },
        },
        sebaranSasaranAktif: buildSebaranSasaranAktif(
          {
            Bayi: 4,
            Balita: 6,
            Apras: 3,
            Anak: 7,
            Remaja: 5,
            "Ibu Hamil": 2,
            "Ibu Nifas": 1,
            "Ibu Menyusui": 2,
          },
          { Dewasa: 25, Lansia: 15 }
        ),
        kualitasData: {
          belumSkrining1Tahun: 12,
          totalNikSementaraAktif: 3,
          nikSementaraBelumSkrining: 1,
        },
        ringkasanSekunder: sekunder,
      })
    );

    assert.ok(markup.includes("Hari Ini"));
    assert.ok(markup.includes("25 Desember 2026"));
    assert.ok(markup.includes("08:00 – 11:00 WIB"));
    assert.ok(markup.includes("RW 01"));
    assert.ok(markup.includes("TBC Positif"));
    assert.ok(markup.includes("Indikator Risiko Otomatis"));
    assert.ok(markup.includes("Rujuk Manual"));
    assert.ok(markup.includes("Bidan Uji"));
    assert.ok(markup.includes("WIB"));
    assert.ok(markup.includes("1 di antaranya belum skrining 1 tahun"));

    for (const s of [...ALL_SASARAN_K2, ...ALL_SASARAN_K3]) {
      assert.ok(markup.includes(s), `Sasaran ${s} wajib tampil`);
    }
  });

  await t.test("5. getBidanDashboardRingkasanSekunder read-only pada sida_mukti_test (tanpa auto-delete & BigInt -> string)", async () => {
    const todayIso = getTodayJakartaDateString();
    const baseDate = new Date(`${todayIso}T00:00:00.000Z`);
    const pastDate = new Date(baseDate.getTime() - 2 * 24 * 60 * 60 * 1000);
    const futureDate1 = new Date(baseDate.getTime() + 1 * 24 * 60 * 60 * 1000);
    const futureDate2 = new Date(baseDate.getTime() + 2 * 24 * 60 * 60 * 1000);
    const futureDate3 = new Date(baseDate.getTime() + 3 * 24 * 60 * 60 * 1000);

    const createdJadwalIds: number[] = [];
    const createdLogIds: bigint[] = [];
    const marker = `TEST_RINGKASAN_${Date.now()}`;

    try {
      // Buat 1 jadwal lampau (memastikan tidak dihapus oleh dashboard!) + 4 jadwal mendatang/hari ini
      const jPast = await prisma.jadwal_posyandu.create({
        data: {
          hari: hari_operasional.SENIN,
          tanggal: pastDate,
          jam_buka: new Date("1970-01-01T08:00:00.000Z"),
          jam_tutup: new Date("1970-01-01T10:00:00.000Z"),
          rw: "RW 99",
        },
      });
      createdJadwalIds.push(jPast.id);

      const datesToInsert = [baseDate, futureDate1, futureDate2, futureDate3];
      for (let i = 0; i < datesToInsert.length; i++) {
        const j = await prisma.jadwal_posyandu.create({
          data: {
            hari: hari_operasional.JUMAT,
            tanggal: datesToInsert[i]!,
            jam_buka: new Date(`1970-01-01T0${7 + (i % 2)}:00:00.000Z`),
            jam_tutup: new Date("1970-01-01T11:00:00.000Z"),
            rw: `RW 9${i}`,
          },
        });
        createdJadwalIds.push(j.id);
      }

      // Buat 6 log aktivitas dummy
      for (let i = 0; i < 6; i++) {
        const log = await prisma.log_aktivitas.create({
          data: {
            kategori_aktivitas: kategori_aktivitas.SISTEM,
            jenis_ikon_status: i % 2 === 0 ? jenis_ikon_status.INFO : jenis_ikon_status.SUCCESS,
            nama_aktor_snapshot: `Aktor ${marker}`,
            jabatan_aktor_snapshot: "Bidan",
            deskripsi_aktivitas: `${marker} #${i}`,
            waktu_aktivitas: new Date(Date.now() + i * 1000),
          },
        });
        createdLogIds.push(log.id);
      }

      const ringkasan = await getBidanDashboardRingkasanSekunder();

      // Maksimal 3 jadwal terdekat, diurutkan menaik, jadwal lampau tidak ikut & tidak dihapus
      assert.ok(ringkasan.jadwalTerdekat.length <= 3, "Maksimal 3 jadwal terdekat");
      assert.ok(
        ringkasan.jadwalTerdekat.every((j) => j.tanggalIso >= todayIso),
        "Seluruh jadwal harus >= hari ini zona Asia/Jakarta"
      );
      const stillExistsPast = await prisma.jadwal_posyandu.findUnique({ where: { id: jPast.id } });
      assert.ok(stillExistsPast, "Jadwal lampau TIDAK BOLEH dihapus oleh dashboard read-only");

      // Maksimal 5 log aktivitas, id bertipe string (aman JSON.stringify)
      assert.equal(ringkasan.aktivitasTerbaru.length, 5, "Harus tepat 5 log aktivitas terbaru");
      for (const item of ringkasan.aktivitasTerbaru) {
        assert.equal(typeof item.id, "string", "id log_aktivitas wajib dikonversi dari BigInt ke string");
      }
      assert.doesNotThrow(() => JSON.stringify(ringkasan), "Hasil wajib aman diserialisasi JSON");
    } finally {
      if (createdJadwalIds.length > 0) {
        await prisma.jadwal_posyandu.deleteMany({ where: { id: { in: createdJadwalIds } } });
      }
      if (createdLogIds.length > 0) {
        await prisma.log_aktivitas.deleteMany({ where: { id: { in: createdLogIds } } });
      }
    }
  });

  await t.test("6. Verifikasi kontrak keamanan endpoint ringkasan-sekunder", () => {
    const routePath = path.resolve(
      process.cwd(),
      "src/app/api/bidan/dashboard/ringkasan-sekunder/route.ts"
    );
    const source = fs.readFileSync(routePath, "utf-8");

    assert.ok(source.includes('dynamic = "force-dynamic"'));
    assert.ok(source.includes("revalidate = 0"));
    assert.ok(source.includes('runtime = "nodejs"'));
    assert.ok(source.includes("requireBidanModule()"));
    assert.ok(source.includes("no-store, max-age=0"));
    assert.ok(!source.includes("POST") && !source.includes("DELETE") && !source.includes("PATCH"));

    // Pastikan src/server/bidan-dashboard.ts tidak memanggil src/server/jadwal.ts
    const serverPath = path.resolve(process.cwd(), "src/server/bidan-dashboard.ts");
    const serverSource = fs.readFileSync(serverPath, "utf-8");
    assert.ok(
      !serverSource.includes('from "@/server/jadwal"') &&
        !serverSource.includes("getJadwalPosyanduList") &&
        !serverSource.includes("cleanupExpiredJadwal"),
      "bidan-dashboard.ts tidak boleh memanggil fungsi auto-delete dari src/server/jadwal.ts"
    );
  });
});
