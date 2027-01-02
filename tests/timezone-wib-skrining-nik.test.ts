/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";

test("Timezone Canonical Asia/Jakarta (WIB) — Evaluasi Tanggal, NIK Sementara, dan Penguncian Periode", async (t) => {
  const {
    TIMEZONE_CANONICAL,
    getCalendarDateInJakarta,
    hitungUsia,
    hitungUsiaBulan,
  } = await import("../src/lib/usia");
  const { generateNikSementara } = await import("../src/lib/nik-sementara");
  const { default: prisma } = await import("../src/lib/prisma");

  // ─── 1. Uji getCalendarDateInJakarta pada Jam Kritis 00:00 - 07:00 WIB ───
  await t.test("1. getCalendarDateInJakarta mengevaluasi kalender WIB secara tepat pada rentang 00:00–07:00 WIB", () => {
    assert.equal(TIMEZONE_CANONICAL, "Asia/Jakarta");

    // Skenario: 16 Oktober 2026 pukul 06:30:00 WIB -> UTC: 15 Oktober 2026 pukul 23:30:00
    const morningWib = new Date("2026-10-16T06:30:00+07:00");
    const resultMorning = getCalendarDateInJakarta(morningWib);
    assert.equal(resultMorning.year, 2026);
    assert.equal(resultMorning.month, 10);
    assert.equal(resultMorning.day, 16);

    // Skenario: 1 November 2026 pukul 00:15:00 WIB -> UTC: 31 Oktober 2026 pukul 17:15:00
    const midnightWib = new Date("2026-11-01T00:15:00+07:00");
    const resultMidnight = getCalendarDateInJakarta(midnightWib);
    assert.equal(resultMidnight.year, 2026);
    assert.equal(resultMidnight.month, 11);
    assert.equal(resultMidnight.day, 1);

    // Skenario: 1 Januari 2027 pukul 01:00:00 WIB -> UTC: 31 Desember 2026 pukul 18:00:00
    const newYearWib = new Date("2027-01-01T01:00:00+07:00");
    const resultNewYear = getCalendarDateInJakarta(newYearWib);
    assert.equal(resultNewYear.year, 2027);
    assert.equal(resultNewYear.month, 1);
    assert.equal(resultNewYear.day, 1);
  });

  // ─── 2. Uji hitungUsia dan hitungUsiaBulan dengan Waktu Lahir Pagi Hari ───
  await t.test("2. hitungUsia dan hitungUsiaBulan tidak mengalami pergeseran hari mundur pada kelahiran pagi hari WIB", () => {
    // Bayi lahir 16 Oktober 2024 pukul 06:30 WIB
    const birthDate = new Date("2024-10-16T06:30:00+07:00");

    // Pada 15 Oktober 2025: belum genap 1 tahun
    const refBeforeBday = { year: 2025, month: 10, day: 15 };
    assert.equal(hitungUsia(birthDate, refBeforeBday), 0);

    // Pada 16 Oktober 2025: tepat genap 1 tahun
    const refOnBday = { year: 2025, month: 10, day: 16 };
    assert.equal(hitungUsia(birthDate, refOnBday), 1);

    // Pada 15 November 2024: belum genap 1 bulan
    const refBefore1Month = { year: 2024, month: 11, day: 15 };
    assert.equal(hitungUsiaBulan(birthDate, refBefore1Month), 0);

    // Pada 16 November 2024: genap 1 bulan
    const refOn1Month = { year: 2024, month: 11, day: 16 };
    assert.equal(hitungUsiaBulan(birthDate, refOn1Month), 1);
  });

  // ─── 3. Uji Pembuatan NIK Sementara pada Jam 00:00 - 07:00 Pagi WIB ───
  await t.test("3. NIK Sementara mencatat tanggal lahir hari ini (bukan kemarin) saat dibuat pukul 06:30 pagi WIB", async () => {
    await prisma.$transaction(async (tx) => {
      // Kelahiran pagi hari: 1 Oktober 2026 pukul 06:30 WIB (UTC: 30 September 2026 23:30:00)
      const tglLahirPagi = new Date("2026-10-01T06:30:00+07:00");

      // Bayi Laki-laki: DD = 01, MM = 10, YY = 26 -> komponen DDMMYY = 011026
      const nikLaki = await generateNikSementara(tglLahirPagi, "Laki-laki", tx);
      assert.match(nikLaki, /^99011026\d{8}$/, `NIK Laki-laki harus mengandung DDMMYY '011026', diterima: ${nikLaki}`);

      // Bayi Perempuan: DD = 01 + 40 = 41, MM = 10, YY = 26 -> komponen DDMMYY = 411026
      const nikPerempuan = await generateNikSementara(tglLahirPagi, "Perempuan", tx);
      assert.match(nikPerempuan, /^99411026\d{8}$/, `NIK Perempuan harus mengandung DDMMYY '411026', diterima: ${nikPerempuan}`);

      // Kelahiran pagi hari tanggal 16: 16 Oktober 2026 pukul 06:30 WIB
      const tglLahir16 = new Date("2026-10-16T06:30:00+07:00");
      const nikLaki16 = await generateNikSementara(tglLahir16, "Laki-laki", tx);
      assert.match(nikLaki16, /^99161026\d{8}$/, `NIK Laki-laki harus mengandung DDMMYY '161026', diterima: ${nikLaki16}`);

      const nikPerempuan16 = await generateNikSementara(tglLahir16, "Perempuan", tx);
      assert.match(nikPerempuan16, /^99561026\d{8}$/, `NIK Perempuan harus mengandung DDMMYY '561026', diterima: ${nikPerempuan16}`);

      // Rollback transaksi pengujian agar tidak meninggalkan data sequence
      throw new Error("__ROLLBACK_TEST_TX__");
    }).catch((err) => {
      if (err.message !== "__ROLLBACK_TEST_TX__") throw err;
    });
  });

  // ─── 4. Uji Penguncian Periode Laporan (Immutability) pada Pergantian Bulan Pukul 06:30 Pagi ───
  await t.test("4. Logika batas periode laporan mengunci data bulan lalu pada tanggal 1 pukul 06:30 pagi WIB", () => {
    // Skenario di lapangan:
    // Pada tanggal 1 awal bulan (1 Oktober 2026) pukul 06:30 pagi WIB,
    // bidan datang ke posyandu untuk mengoreksi hasil skrining kemarin sore (30 September 2026).
    const visitDateKemarin = new Date("2026-09-30T00:00:00.000Z");
    const jamBidanDatangPagi = new Date("2026-10-01T06:30:00+07:00"); // UTC: 2026-09-30T23:30:00.000Z

    // Evaluasi baru (menggunakan getCalendarDateInJakarta):
    const { year: visitYear, month: visitMonth } = getCalendarDateInJakarta(visitDateKemarin);
    const { year: currentYear, month: currentMonth } = getCalendarDateInJakarta(jamBidanDatangPagi);
    const isPastPeriodBaru = visitYear < currentYear || (visitYear === currentYear && visitMonth < currentMonth);

    // Bulan kunjungan adalah 9 (September 2026), bulan saat bidan datang adalah 10 (Oktober 2026)
    assert.equal(visitYear, 2026);
    assert.equal(visitMonth, 9);
    assert.equal(currentYear, 2026);
    assert.equal(currentMonth, 10);
    // Data bulan lalu harus terkunci (isPastPeriod = true)
    assert.equal(isPastPeriodBaru, true, "Data dari September harus terkunci pada 1 Oktober pagi WIB");

    // Simulasi jika kunjungan dicatat pada bulan yang sama (1 Oktober 2026):
    const visitDateBulanIni = new Date("2026-10-01T00:00:00.000Z");
    const { year: vYearToday, month: vMonthToday } = getCalendarDateInJakarta(visitDateBulanIni);
    const isPastPeriodHariIni = vYearToday < currentYear || (vYearToday === currentYear && vMonthToday < currentMonth);
    assert.equal(isPastPeriodHariIni, false, "Data dari periode bulan berjalan (Oktober) tidak boleh terkunci");
  });
});
