// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import type { InputStatistikDashboardBidan } from "../src/server/bidan-dashboard";

test("Bidan Dashboard Stat Cards — Test Suite", async (t) => {
  const { hitungStatistikDashboardBidan, getJakartaDates } = await import(
    "../src/server/bidan-dashboard"
  );

  await t.test("1. STAT CARD TOTAL WARGA (§3.1, §4, §16.1)", () => {
    // 1.1 Zero-state: tidak ada warga aktif
    const zeroStateInput: InputStatistikDashboardBidan = {
      wargaAktifList: [],
      riwayatTahunBerjalan: [],
      skriningBulanBerjalan: [],
    };
    const resZero = hitungStatistikDashboardBidan(zeroStateInput);
    assert.equal(resZero.totalWarga.total, 0);
    assert.equal(resZero.totalWarga.k2Percent, 0);
    assert.equal(resZero.totalWarga.k3Percent, 0);

    // 1.2 Pembagian K2 dan K3 dengan aturan batas usia 60 tahun untuk status medis
    const mockWarga = [
      // K2: Bayi (< 1 tahun)
      { id: 1, tanggal_lahir: new Date("2026-01-01"), jenis_kelamin: "Laki-laki", status_medis: null },
      // K2: Ibu Hamil usia 25 tahun (< 60 tahun, Perempuan)
      { id: 2, tanggal_lahir: new Date("2001-05-15"), jenis_kelamin: "Perempuan", status_medis: "Ibu Hamil" },
      // K3: Dewasa usia 30 tahun laki-laki
      { id: 3, tanggal_lahir: new Date("1996-03-10"), jenis_kelamin: "Laki-laki", status_medis: null },
      // K3: Lansia usia 65 tahun perempuan dengan status_medis lama tersimpan
      // Sesuai _Global/02.md §1.17 & _Global/04.md §4.6: usia >= 60 tidak boleh override, sasaran = Lansia (K3)
      { id: 4, tanggal_lahir: new Date("1960-01-01"), jenis_kelamin: "Perempuan", status_medis: "Ibu Menyusui" },
    ];

    const res = hitungStatistikDashboardBidan({
      wargaAktifList: mockWarga,
      riwayatTahunBerjalan: [],
      skriningBulanBerjalan: [],
    });

    assert.equal(res.totalWarga.total, 4);
    // K2: id 1 (Bayi), id 2 (Ibu Hamil) -> 2 warga (50%)
    // K3: id 3 (Dewasa), id 4 (Lansia) -> 2 warga (50%)
    assert.equal(res.totalWarga.k2Percent, 50);
    assert.equal(res.totalWarga.k3Percent, 50);
    assert.equal(res.totalWarga.k2Percent + res.totalWarga.k3Percent, 100);
  });

  await t.test("2. STAT CARD SKRINING WARGA (§3.2, §4, §15.1, §16.1, §16.2)", () => {
    const wargaAktif = [
      { id: 10, tanggal_lahir: new Date("1995-01-01"), jenis_kelamin: "Laki-laki", status_medis: null },
      { id: 20, tanggal_lahir: new Date("1995-01-01"), jenis_kelamin: "Perempuan", status_medis: null },
      { id: 30, tanggal_lahir: new Date("1995-01-01"), jenis_kelamin: "Laki-laki", status_medis: null },
      { id: 40, tanggal_lahir: new Date("1995-01-01"), jenis_kelamin: "Perempuan", status_medis: null },
    ];

    // Riwayat skrining: id 10 selesai dua kali (deduplikasi), id 20 selesai satu kali,
    // id 30 status Dilewati (tidak boleh dihitung), id 99 warga non-aktif selesai (tidak boleh dihitung)
    const riwayat = [
      { warga_id: 10, status_antrean: "SELESAI" },
      { warga_id: 10, status_antrean: "SELESAI" },
      { warga_id: 20, status_antrean: "Selesai" },
      { warga_id: 30, status_antrean: "Dilewati" },
      { warga_id: 30, status_antrean: "Menunggu" },
      { warga_id: 99, status_antrean: "SELESAI" }, // Non-aktif
    ];

    const res = hitungStatistikDashboardBidan({
      wargaAktifList: wargaAktif,
      riwayatTahunBerjalan: riwayat,
      skriningBulanBerjalan: [],
    });

    assert.equal(res.skriningWarga.totalWarga, 4);
    assert.equal(res.skriningWarga.telahSkriningCount, 2); // id 10 & id 20
    assert.equal(res.skriningWarga.belumSkriningCount, 2); // id 30 & id 40
    assert.equal(res.skriningWarga.persentaseTelahSkrining, 50);
    assert.equal(res.skriningWarga.persentaseBelumSkrining, 50);
    assert.equal(res.skriningWarga.semuaWargaTelahSkrining, false);

    // 2.2 Kondisi Seluruh Warga Telah Skrining (100% dan Total Warga > 0)
    const riwayatSemua = [
      { warga_id: 10, status_antrean: "SELESAI" },
      { warga_id: 20, status_antrean: "SELESAI" },
      { warga_id: 30, status_antrean: "SELESAI" },
      { warga_id: 40, status_antrean: "SELESAI" },
    ];
    const resSemua = hitungStatistikDashboardBidan({
      wargaAktifList: wargaAktif,
      riwayatTahunBerjalan: riwayatSemua,
      skriningBulanBerjalan: [],
    });
    assert.equal(resSemua.skriningWarga.telahSkriningCount, 4);
    assert.equal(resSemua.skriningWarga.persentaseTelahSkrining, 100);
    assert.equal(resSemua.skriningWarga.persentaseBelumSkrining, 0);
    assert.equal(resSemua.skriningWarga.semuaWargaTelahSkrining, true);

    // 2.3 Kondisi Total Warga = 0: semuaWargaTelahSkrining wajib FALSE (§16.2)
    const resEmpty = hitungStatistikDashboardBidan({
      wargaAktifList: [],
      riwayatTahunBerjalan: [],
      skriningBulanBerjalan: [],
    });
    assert.equal(resEmpty.skriningWarga.semuaWargaTelahSkrining, false);
    assert.equal(resEmpty.skriningWarga.persentaseTelahSkrining, 0);
    assert.equal(resEmpty.skriningWarga.persentaseBelumSkrining, 0);
  });

  await t.test("3. STAT CARD WARGA SEHAT (§3.3, §4, §15.2, §16.1)", () => {
    const wargaAktif = [
      // K2: Balita
      { id: 101, tanggal_lahir: new Date("2024-01-01"), jenis_kelamin: "Laki-laki", status_medis: null },
      // K2: Ibu Hamil
      { id: 102, tanggal_lahir: new Date("2000-01-01"), jenis_kelamin: "Perempuan", status_medis: "Ibu Hamil" },
      // K3: Dewasa
      { id: 103, tanggal_lahir: new Date("1990-01-01"), jenis_kelamin: "Laki-laki", status_medis: null },
      // K3: Lansia
      { id: 104, tanggal_lahir: new Date("1950-01-01"), jenis_kelamin: "Perempuan", status_medis: null },
    ];

    // Hasil skrining di bulan berjalan:
    // - id 101: 1 form Bayi/Balita/Apras, kesimpulan_rujukan = false, rujuk = "Tidak", kunjungan SELESAI -> SEHAT (K2)
    // - id 102: 2 form (Form Ibu Hamil K2 dan Form Kesehatan Jiwa K3), keduanya kesimpulan_rujukan = false, rujuk = "Tidak", kunjungan SELESAI
    //   -> Sesuai §3.3.3: dialokasikan ke K2 (kategori canonical sasaran Ibu Hamil) -> SEHAT (K2)
    // - id 103: 1 form Dewasa/Lansia, kesimpulan_rujukan = true, rujuk = "Tidak" (indikator merah) -> BUKAN Warga Sehat
    // - id 104: tidak ada skrining di bulan berjalan -> TIDAK dihitung Warga Sehat
    const skriningBulan = [
      {
        warga_id: 101,
        kategori_form_skrining: "Form Bayi/Balita/Apras",
        kesimpulan_rujukan: false,
        payload_jawaban: { rujuk: "Tidak" },
        riwayat_pendaftaran: { status_antrean: "SELESAI" },
      },
      {
        warga_id: 102,
        kategori_form_skrining: "Form Ibu Hamil",
        kesimpulan_rujukan: false,
        payload_jawaban: { rujuk: "Tidak" },
        riwayat_pendaftaran: { status_antrean: "SELESAI" },
      },
      {
        warga_id: 102,
        kategori_form_skrining: "Form Kesehatan Jiwa",
        kesimpulan_rujukan: false,
        payload_jawaban: { rujuk: "Tidak" },
        riwayat_pendaftaran: { status_antrean: "SELESAI" },
      },
      {
        warga_id: 103,
        kategori_form_skrining: "Form Dewasa/Lansia",
        kesimpulan_rujukan: true,
        payload_jawaban: { rujuk: "Tidak" },
        riwayat_pendaftaran: { status_antrean: "SELESAI" },
      },
    ];

    const res = hitungStatistikDashboardBidan({
      wargaAktifList: wargaAktif,
      riwayatTahunBerjalan: [],
      skriningBulanBerjalan: skriningBulan,
    });

    // Total Warga Sehat = 2 (id 101 dan id 102)
    assert.equal(res.wargaSehat.total, 2);
    // id 101 (K2) + id 102 (K2 canonical) -> 100% K2, 0% K3
    assert.equal(res.wargaSehat.k2Percent, 100);
    assert.equal(res.wargaSehat.k3Percent, 0);
    assert.equal(res.wargaSehat.k2Percent + res.wargaSehat.k3Percent, 100);

    // 3.2 Zero-state Warga Sehat: total = 0 -> k2 = 0%, k3 = 0%
    const resZero = hitungStatistikDashboardBidan({
      wargaAktifList: wargaAktif,
      riwayatTahunBerjalan: [],
      skriningBulanBerjalan: [],
    });
    assert.equal(resZero.wargaSehat.total, 0);
    assert.equal(resZero.wargaSehat.k2Percent, 0);
    assert.equal(resZero.wargaSehat.k3Percent, 0);
  });

  await t.test("4. STAT CARD SASARAN DIRUJUK (§3.4, §14.3, §15.2)", () => {
    const wargaAktif = [
      { id: 201, tanggal_lahir: new Date("1990-01-01"), jenis_kelamin: "Laki-laki", status_medis: null },
      { id: 202, tanggal_lahir: new Date("1992-01-01"), jenis_kelamin: "Perempuan", status_medis: null },
      { id: 203, tanggal_lahir: new Date("1995-01-01"), jenis_kelamin: "Laki-laki", status_medis: null },
    ];

    // id 201: kader memilih rujuk = "Ya" pada 2 form (deduplikasi warga_id -> dihitung 1)
    // id 202: kader memilih rujuk = "Ya" pada 1 form (dihitung 1)
    // id 203: indikator fisik merah (kesimpulan_rujukan = true) TETAPI kader memilih rujuk = "Tidak" -> TIDAK dihitung dirujuk (0)
    // id 999: warga tidak aktif dengan rujukan "Ya" (tidak dihitung)
    const skriningBulan = [
      { warga_id: 201, kategori_form_skrining: "Form Dewasa/Lansia", kesimpulan_rujukan: true, payload_jawaban: { rujuk: "Ya" } },
      { warga_id: 201, kategori_form_skrining: "Form Kesehatan Jiwa", kesimpulan_rujukan: true, payload_jawaban: { rujuk: "Ya" } },
      { warga_id: 202, kategori_form_skrining: "Form Dewasa/Lansia", kesimpulan_rujukan: true, payload_jawaban: { rujuk: "Ya" } },
      { warga_id: 203, kategori_form_skrining: "Form Dewasa/Lansia", kesimpulan_rujukan: true, payload_jawaban: { rujuk: "Tidak" } },
      { warga_id: 999, kategori_form_skrining: "Form Dewasa/Lansia", kesimpulan_rujukan: true, payload_jawaban: { rujuk: "Ya" } },
    ];

    const res = hitungStatistikDashboardBidan({
      wargaAktifList: wargaAktif,
      riwayatTahunBerjalan: [],
      skriningBulanBerjalan: skriningBulan,
    });

    // Total Sasaran Dirujuk = 2 (id 201 dan id 202, id 203 tidak dirujuk karena kader pilih "Tidak")
    assert.equal(res.sasaranDirujuk.total, 2);
  });

  await t.test("5. PERGANTIAN PERIODE DAN RENTANG TANGGAL (§15.1, §15.2, & §17.1)", () => {
    // Uji tanggal 15 September 2026 di Asia/Jakarta
    const refDate = new Date("2026-09-15T08:30:00.000Z");
    const dates = getJakartaDates(refDate);

    assert.equal(dates.currentYear, 2026);
    assert.equal(dates.currentMonth, 9);
    assert.equal(dates.yearStart.toISOString(), "2025-12-31T17:00:00.000Z");
    assert.equal(dates.yearEnd.toISOString(), "2026-12-31T16:59:59.999Z");
    assert.equal(dates.monthStart.toISOString(), "2026-08-31T17:00:00.000Z");
    assert.equal(dates.monthEnd.toISOString(), "2026-09-30T16:59:59.999Z");

    // Uji pergantian tahun ke 2027
    const nextYearDate = new Date("2027-01-05T08:30:00.000Z");
    const nextYearDates = getJakartaDates(nextYearDate);
    assert.equal(nextYearDates.currentYear, 2027);
    assert.equal(nextYearDates.currentMonth, 1);
    assert.equal(nextYearDates.yearStart.toISOString(), "2026-12-31T17:00:00.000Z");
    assert.equal(nextYearDates.yearEnd.toISOString(), "2027-12-31T16:59:59.999Z");
    assert.equal(nextYearDates.monthStart.toISOString(), "2026-12-31T17:00:00.000Z");
    assert.equal(nextYearDates.monthEnd.toISOString(), "2027-01-31T16:59:59.999Z");
  });
});
