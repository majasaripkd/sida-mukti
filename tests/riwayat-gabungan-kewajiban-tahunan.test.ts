/* eslint-disable @typescript-eslint/no-explicit-any */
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
import {
  jenis_kelamin,
  kategori_pelayanan_skrining,
  Prisma,
  status_antrean,
  status_keaktifan_warga,
  status_keluarga,
  status_medis,
  status_pernikahan,
} from "@prisma/client";

import { extractDatabaseName, TEST_DATABASE_NAME, verifyDatabaseSafety } from "./safety-sensor";

test("Restrukturisasi Riwayat Gabungan K2/K3, Kewajiban Tahunan Unik, & Seluruh Edge Case", async (t) => {
  verifyDatabaseSafety();
  assert.equal(
    extractDatabaseName(process.env.DATABASE_URL ?? ""),
    TEST_DATABASE_NAME,
    "Pengujian wajib berjalan pada database testing sida_mukti_test",
  );

  const { default: prisma } = await import("../src/lib/prisma");
  const { getOperationalDate } = await import("../src/server/queue");
  const { getCalendarDateInJakarta } = await import("../src/lib/usia");
  const {
    cekKewajibanSkriningTahunanK2,
    cekKewajibanSkriningTahunanK3,
    getDaftarKewajibanTahunanK2,
    getDaftarKewajibanTahunanK3,
    getRiwayatSkriningK2,
    getRiwayatSkriningK3,
    updateHasilSkriningK2,
    validasiAksiSkriningK2,
    validasiAksiSkriningK3,
  } = await import("../src/server/skrining");

  const ts = String(Date.now());
  const suffix = ts.slice(-8);
  const opDate = getOperationalDate();
  const { year: curYear, month: curMonth } = getCalendarDateInJakarta(opDate);

  // Yesterday within same calendar year (or fallback to opDate if Jan 1)
  const yesterday = new Date(opDate);
  if (opDate.getUTCDate() > 1) {
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  }
  const prevYearDate = new Date(Date.UTC(curYear - 1, 5, 15));

  const createdWargaIds: number[] = [];
  const createdRpIds: number[] = [];
  const createdHasilIds: number[] = [];
  const createdAntreanIds: string[] = [];

  try {
    // 1. Ibu Hamil Aktif (26 thn, 2 kunjungan K2 -> harus deduplikasi jadi 1 kartu di Kewajiban Tahunan K2)
    const ibuHamilAktif = await prisma.master_warga.create({
      data: {
        nik: `8801${suffix}0001`,
        no_kk: `8801${suffix}0000`,
        nama: `Uji Ibu Hamil Aktif ${suffix}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date(Date.UTC(curYear - 26, 2, 10)),
        rt_rw: "01/01",
        status_pernikahan: status_pernikahan.KAWIN,
        status_keluarga: status_keluarga.ISTRI,
        status_medis: status_medis.IBU_HAMIL,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    createdWargaIds.push(ibuHamilAktif.id);

    // 2. Ex-Ibu Hamil (status_medis kini null -> tidak boleh punya badge/kewajiban K2; tapi tetap di K3 Dewasa)
    const exIbu = await prisma.master_warga.create({
      data: {
        nik: `8802${suffix}0002`,
        no_kk: `8802${suffix}0000`,
        nama: `Uji Ex Ibu ${suffix}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date(Date.UTC(curYear - 28, 3, 12)),
        rt_rw: "01/01",
        status_pernikahan: status_pernikahan.KAWIN,
        status_keluarga: status_keluarga.ISTRI,
        status_medis: null,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    createdWargaIds.push(exIbu.id);

    // 3. Ibu Hamil PINDAH (non-aktif -> tidak boleh punya kewajiban di K2 maupun K3)
    const ibuPindah = await prisma.master_warga.create({
      data: {
        nik: `8803${suffix}0003`,
        no_kk: `8803${suffix}0000`,
        nama: `Uji Ibu Pindah ${suffix}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date(Date.UTC(curYear - 25, 4, 15)),
        rt_rw: "02/01",
        status_pernikahan: status_pernikahan.KAWIN,
        status_keluarga: status_keluarga.ISTRI,
        status_medis: status_medis.IBU_HAMIL,
        status_keaktifan_warga: status_keaktifan_warga.PINDAH,
      },
    });
    createdWargaIds.push(ibuPindah.id);

    // 4. Ibu Hamil usia < 60 yang juga punya kunjungan Form Dewasa/Lansia -> harus dikecualikan dari kewajiban tahunan K3
    const ibuDoubleCheck = await prisma.master_warga.create({
      data: {
        nik: `8804${suffix}0004`,
        no_kk: `8804${suffix}0000`,
        nama: `Uji Ibu Hindari Ganda ${suffix}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: new Date(Date.UTC(curYear - 30, 1, 20)),
        rt_rw: "02/01",
        status_pernikahan: status_pernikahan.KAWIN,
        status_keluarga: status_keluarga.ISTRI,
        status_medis: status_medis.IBU_NIFAS,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    createdWargaIds.push(ibuDoubleCheck.id);

    // 5. Warga K3 Dewasa (kunjungan tahun lalu + kunjungan hari ini TBC positif)
    const dewasaK3 = await prisma.master_warga.create({
      data: {
        nik: `8805${suffix}0005`,
        no_kk: `8805${suffix}0000`,
        nama: `Uji Dewasa K3 ${suffix}`,
        jenis_kelamin: jenis_kelamin.LAKI_LAKI,
        tanggal_lahir: new Date(Date.UTC(curYear - 40, 0, 10)),
        rt_rw: "01/02",
        status_pernikahan: status_pernikahan.KAWIN,
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_medis: null,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    createdWargaIds.push(dewasaK3.id);

    // 6. Warga K3 Lansia (belum SKILAS & AKS, sudah KJ)
    const lansiaK3 = await prisma.master_warga.create({
      data: {
        nik: `8806${suffix}0006`,
        no_kk: `8806${suffix}0000`,
        nama: `Uji Lansia K3 ${suffix}`,
        jenis_kelamin: jenis_kelamin.LAKI_LAKI,
        tanggal_lahir: new Date(Date.UTC(curYear - 67, 0, 10)),
        rt_rw: "02/02",
        status_pernikahan: status_pernikahan.KAWIN,
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_medis: null,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });
    createdWargaIds.push(lansiaK3.id);

    // 7. Warga K3 MENINGGAL (harus dikecualikan dari kewajiban tahunan)
    const lansiaMeninggal = await prisma.master_warga.create({
      data: {
        nik: `8807${suffix}0007`,
        no_kk: `8807${suffix}0000`,
        nama: `Uji Lansia Meninggal ${suffix}`,
        jenis_kelamin: jenis_kelamin.LAKI_LAKI,
        tanggal_lahir: new Date(Date.UTC(curYear - 70, 0, 10)),
        tanggal_meninggal: opDate,
        rt_rw: "02/02",
        status_pernikahan: status_pernikahan.CERAI_MATI,
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_medis: null,
        status_keaktifan_warga: status_keaktifan_warga.MENINGGAL,
      },
    });
    createdWargaIds.push(lansiaMeninggal.id);

    // Helper create pendaftaran + hasil
    async function createVisit(params: {
      wargaId: number;
      nomor: string;
      sasaran: string;
      date: Date;
      waktuSelesai?: Date;
      rtRw: string;
      forms: Array<{
        kategori: string;
        payload?: Record<string, unknown>;
        rujuk?: boolean;
        tbc?: boolean;
      }>;
    }) {
      const rp = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: params.wargaId,
          nomor_antrean: params.nomor,
          sasaran_saat_daftar: params.sasaran,
          status_antrean: status_antrean.SELESAI,
          tanggal_pendaftaran: params.date,
          waktu_daftar: params.date,
          waktu_selesai: params.waktuSelesai ?? params.date,
          rt_rw_saat_daftar: params.rtRw,
        },
      });
      createdRpIds.push(rp.id);
      const hasilList = [];
      for (const f of params.forms) {
        const hs = await prisma.hasil_skrining.create({
          data: {
            riwayat_pendaftaran_id: rp.id,
            warga_id: params.wargaId,
            tanggal_kunjungan: params.date,
            kategori_form_skrining: f.kategori,
            payload_jawaban: (f.payload ?? {}) as Prisma.InputJsonValue,
            kesimpulan_rujukan: f.rujuk ?? false,
            indikator_tbc_positif: f.tbc ?? false,
          },
        });
        createdHasilIds.push(hs.id);
        hasilList.push(hs);
      }
      return { rp, hasilList };
    }

    // Waktu selesai hari ini: 10:00 WIB (03:00 UTC)
    const waktuSelesaiHariIni = new Date(
      Date.UTC(curYear, curMonth - 1, opDate.getUTCDate(), 3, 0, 0),
    );

    // Ibu Hamil Aktif: 2 kunjungan K2 (tahun ini) + 1 kunjungan dengan Form Ibu Hamil + Form Kesehatan Jiwa (uji anti-bocor K3!)
    const visitIbu1 = await createVisit({
      wargaId: ibuHamilAktif.id,
      nomor: "A-901",
      sasaran: "Ibu Hamil",
      date: opDate,
      waktuSelesai: waktuSelesaiHariIni,
      rtRw: "01/01",
      forms: [
        { kategori: "Form Ibu Hamil", rujuk: true, payload: { usia: 26, berat_badan: 58 } },
      ],
    });
    if (yesterday.getTime() !== opDate.getTime()) {
      await createVisit({
        wargaId: ibuHamilAktif.id,
        nomor: "A-902",
        sasaran: "Ibu Hamil",
        date: yesterday,
        rtRw: "01/01",
        forms: [{ kategori: "Form Ibu Hamil", payload: { usia: 26, berat_badan: 57 } }],
      });
    }

    // Kunjungan tahun lalu untuk ibuHamilAktif -> tidak boleh tampil badge Kewajiban Tahunan pada kartu tahun lalu
    await createVisit({
      wargaId: ibuHamilAktif.id,
      nomor: "A-903",
      sasaran: "Ibu Hamil",
      date: prevYearDate,
      rtRw: "01/01",
      forms: [{ kategori: "Form Ibu Hamil", payload: { usia: 25 } }],
    });

    // Kunjungan exIbu: Form Ibu Hamil tahun ini, tapi status_medis saat ini null
    await createVisit({
      wargaId: exIbu.id,
      nomor: "A-904",
      sasaran: "Ibu Hamil",
      date: opDate,
      waktuSelesai: waktuSelesaiHariIni,
      rtRw: "01/01",
      forms: [{ kategori: "Form Ibu Hamil", payload: { usia: 28 } }],
    });

    // Kunjungan ibuPindah
    await createVisit({
      wargaId: ibuPindah.id,
      nomor: "A-905",
      sasaran: "Ibu Hamil",
      date: opDate,
      waktuSelesai: waktuSelesaiHariIni,
      rtRw: "02/01",
      forms: [{ kategori: "Form Ibu Hamil", payload: { usia: 25 } }],
    });

    // Kunjungan ibuDoubleCheck: Form Ibu Nifas/Menyusui + Form Kesehatan Jiwa (uji anti-bocor ke K3) + Form Dewasa/Lansia
    await createVisit({
      wargaId: ibuDoubleCheck.id,
      nomor: "A-906",
      sasaran: "Ibu Nifas",
      date: opDate,
      waktuSelesai: waktuSelesaiHariIni,
      rtRw: "02/01",
      forms: [
        { kategori: "Form Ibu Nifas/Menyusui", payload: { usia: 30 } },
        { kategori: "Form Kesehatan Jiwa", payload: { usia: 30, q1: 0, skor: 0 } },
      ],
    });
    // Juga punya kunjungan Dewasa/Lansia untuk uji pengecualian kewajiban tahunan K3
    await createVisit({
      wargaId: ibuDoubleCheck.id,
      nomor: "B-906",
      sasaran: "Dewasa",
      date: yesterday,
      rtRw: "02/01",
      forms: [{ kategori: "Form Dewasa/Lansia", payload: { usia: 30 } }],
    });

    // Dewasa K3: kunjungan tahun lalu + hari ini TBC positif
    const visitDewasaToday = await createVisit({
      wargaId: dewasaK3.id,
      nomor: "B-901",
      sasaran: "Dewasa",
      date: opDate,
      waktuSelesai: waktuSelesaiHariIni,
      rtRw: "01/02",
      forms: [{ kategori: "Form Dewasa/Lansia", rujuk: true, tbc: true, payload: { usia: 40 } }],
    });
    await createVisit({
      wargaId: dewasaK3.id,
      nomor: "B-902",
      sasaran: "Dewasa",
      date: prevYearDate,
      rtRw: "01/02",
      forms: [{ kategori: "Form Dewasa/Lansia", payload: { usia: 39 } }],
    });

    // Lansia K3: 2 kunjungan, sudah KJ tahun ini, belum SKILAS & AKS
    await createVisit({
      wargaId: lansiaK3.id,
      nomor: "B-903",
      sasaran: "Lansia",
      date: opDate,
      waktuSelesai: waktuSelesaiHariIni,
      rtRw: "02/02",
      forms: [
        { kategori: "Form Dewasa/Lansia", rujuk: false, tbc: false, payload: { usia: 67 } },
        { kategori: "Form Kesehatan Jiwa", payload: { usia: 67, skor: 0 } },
      ],
    });

    // Lansia Meninggal
    await createVisit({
      wargaId: lansiaMeninggal.id,
      nomor: "B-904",
      sasaran: "Lansia",
      date: opDate,
      waktuSelesai: waktuSelesaiHariIni,
      rtRw: "02/02",
      forms: [{ kategori: "Form Dewasa/Lansia", payload: { usia: 70 } }],
    });

    // ─── Subtest 1: Mode gabungan + filter status klinis + prioritas tanggalSelesai ───
    await t.test("1. Mode gabungan K2/K3: periode HARI_INI/SEMUA, prioritas tanggalSelesai, dan filter status klinis", async () => {
      const k2Today = await getRiwayatSkriningK2({
        tab: "gabungan",
        periode: "HARI_INI",
        search: suffix,
      });
      assert.ok(k2Today.items.some((i) => i.wargaId === ibuHamilAktif.id));
      assert.ok(!k2Today.items.some((i) => i.tanggal_kunjungan === prevYearDate.toISOString().slice(0, 10)));

      const k2SemuaRujuk = await getRiwayatSkriningK2({
        tab: "gabungan",
        periode: "SEMUA",
        status: "RUJUK",
        search: suffix,
      });
      assert.ok(k2SemuaRujuk.items.every((i) => i.kesimpulan_rujukan === true));
      assert.ok(k2SemuaRujuk.items.some((i) => i.wargaId === ibuHamilAktif.id));

      // Prioritas tanggalSelesai: hari ini harus tetap muncul walau periode=YTD/SEMUA
      const todayStr = opDate.toISOString().slice(0, 10);
      const k3TanggalHariIni = await getRiwayatSkriningK3({
        tab: "gabungan",
        periode: "MTD",
        tanggalSelesai: todayStr,
        search: suffix,
      });
      assert.ok(k3TanggalHariIni.items.some((i) => i.wargaId === dewasaK3.id));

      const k3Tbc = await getRiwayatSkriningK3({
        tab: "gabungan",
        periode: "HARI_INI",
        status: "TBC",
        search: suffix,
      });
      assert.ok(k3Tbc.items.some((i) => i.wargaId === dewasaK3.id));
      assert.ok(!k3Tbc.items.some((i) => i.wargaId === lansiaK3.id));

      const k3Normal = await getRiwayatSkriningK3({
        tab: "gabungan",
        periode: "HARI_INI",
        status: "NORMAL",
        search: suffix,
      });
      assert.ok(k3Normal.items.some((i) => i.wargaId === lansiaK3.id));
      assert.ok(!k3Normal.items.some((i) => i.wargaId === dewasaK3.id));
    });

    // ─── Subtest 2: Anti-bocor Form Kesehatan Jiwa K2 -> K3 ───
    await t.test("2. Form Kesehatan Jiwa pada riwayat_pendaftaran K2 tidak bocor ke daftar K3", async () => {
      const k3Today = await getRiwayatSkriningK3({
        tab: "gabungan",
        periode: "HARI_INI",
        search: suffix,
      });
      const leaked = k3Today.items.find(
        (i) => i.wargaId === ibuDoubleCheck.id && i.kategori_form_skrining === "Form Kesehatan Jiwa",
      );
      assert.equal(leaked, undefined, "KJ milik kunjungan Form Ibu Nifas/Menyusui tidak boleh tampil di K3");
    });

    // ─── Subtest 3: Evaluasi kewajiban tahunan selaras (aktif, status_medis, tahun lalu) ───
    await t.test("3. Kewajiban tahunan mengecualikan warga non-aktif, ex-Ibu, perempuan status_medis aktif K3, & record tahun lalu", async () => {
      // K2
      assert.equal((await cekKewajibanSkriningTahunanK2(ibuHamilAktif.id)).hasPendingAnnualScreening, true);
      assert.equal((await cekKewajibanSkriningTahunanK2(exIbu.id)).hasPendingAnnualScreening, false);
      assert.equal((await cekKewajibanSkriningTahunanK2(ibuPindah.id)).hasPendingAnnualScreening, false);

      // K3
      assert.equal((await cekKewajibanSkriningTahunanK3(ibuDoubleCheck.id)).hasPendingAnnualScreening, false);
      assert.equal((await cekKewajibanSkriningTahunanK3(lansiaMeninggal.id)).hasPendingAnnualScreening, false);
      assert.equal((await cekKewajibanSkriningTahunanK3(lansiaK3.id)).hasPendingAnnualScreening, true);

      // Record tahun lalu tidak menampilkan badge Kewajiban Tahunan
      const k2All = await getRiwayatSkriningK2({ tab: "gabungan", periode: "SEMUA", search: suffix });
      const prevYearK2Card = k2All.items.find(
        (i) => i.wargaId === ibuHamilAktif.id && i.tanggal_kunjungan === prevYearDate.toISOString().slice(0, 10),
      );
      assert.ok(prevYearK2Card);
      assert.equal(prevYearK2Card.hasPendingAnnualScreening, false);

      const exIbuCard = k2All.items.find((i) => i.wargaId === exIbu.id);
      assert.ok(exIbuCard);
      assert.equal(exIbuCard.hasPendingAnnualScreening, false);

      const k3All = await getRiwayatSkriningK3({ tab: "gabungan", periode: "SEMUA", search: suffix });
      const prevYearK3Card = k3All.items.find(
        (i) => i.wargaId === dewasaK3.id && i.tanggal_kunjungan === prevYearDate.toISOString().slice(0, 10),
      );
      assert.ok(prevYearK3Card);
      assert.equal(prevYearK3Card.hasPendingAnnualScreening, false);
    });

    // ─── Subtest 4: Deduplikasi & Filter Submenu Kewajiban Tahunan K2 & K3 ───
    await t.test("4. Daftar Kewajiban Tahunan K2 & K3 bersifat unik per warga (1 kartu = 1 warga) dengan filter akurat", async () => {
      const listK2 = await getDaftarKewajibanTahunanK2({ search: suffix });
      const k2Ids = listK2.items.map((i) => i.wargaId);
      assert.equal(new Set(k2Ids).size, k2Ids.length, "K2 wajib unik per wargaId");
      assert.ok(k2Ids.includes(ibuHamilAktif.id), "Ibu Hamil Aktif harus muncul sekali walau >1 kunjungan");
      assert.equal(k2Ids.filter((id) => id === ibuHamilAktif.id).length, 1);
      assert.ok(!k2Ids.includes(exIbu.id), "Ex-Ibu (status_medis null) tidak boleh masuk");
      assert.ok(!k2Ids.includes(ibuPindah.id), "Ibu PINDAH tidak boleh masuk");
      assert.ok(!k2Ids.includes(ibuDoubleCheck.id), "Ibu Nifas yang sudah KJ tahun ini tidak boleh masuk");

      const listK3 = await getDaftarKewajibanTahunanK3({ search: suffix });
      const k3Ids = listK3.items.map((i) => i.wargaId);
      assert.equal(new Set(k3Ids).size, k3Ids.length, "K3 wajib unik per wargaId");
      assert.ok(k3Ids.includes(dewasaK3.id));
      assert.ok(k3Ids.includes(lansiaK3.id));
      assert.ok(!k3Ids.includes(ibuDoubleCheck.id), "Perempuan <60 dgn status_medis aktif tidak boleh tertagih ganda di K3");
      assert.ok(!k3Ids.includes(lansiaMeninggal.id), "Warga MENINGGAL tidak boleh masuk");

      // Filter form K3: SKILAS hanya menampilkan lansiaK3
      const listK3Skilas = await getDaftarKewajibanTahunanK3({ search: suffix, form: "Form SKILAS" });
      assert.ok(listK3Skilas.items.some((i) => i.wargaId === lansiaK3.id));
      assert.ok(!listK3Skilas.items.some((i) => i.wargaId === dewasaK3.id));

      // Filter form K3: Kesehatan Jiwa tidak menampilkan lansiaK3 (sudah KJ)
      const listK3Kj = await getDaftarKewajibanTahunanK3({ search: suffix, form: "Form Kesehatan Jiwa" });
      assert.ok(listK3Kj.items.some((i) => i.wargaId === dewasaK3.id));
      assert.ok(!listK3Kj.items.some((i) => i.wargaId === lansiaK3.id));
    });

    // ─── Subtest 5: validasiAksiSkriningK2/K3 ketat untuk status antrean ───
    await t.test("5. validasiAksiSkriningK2/K3 menolak MENUNGGU/DILEWATI/SELESAI dan hanya mengizinkan DIPANGGIL/SEDANG_DIPERIKSA", async () => {
      const antreanK2 = await prisma.antrean.create({
        data: {
          nomor_antrean: 951,
          kategori: kategori_pelayanan_skrining.KLUSTER_2,
          tanggal_operasional: opDate,
          status: status_antrean.MENUNGGU,
          riwayat_pendaftaran_id: visitIbu1.rp.id,
        },
      });
      createdAntreanIds.push(antreanK2.id);

      const resK2Wait = await validasiAksiSkriningK2(ibuHamilAktif.id, visitIbu1.rp.id);
      assert.equal(resK2Wait.canOpenForm, false);
      assert.equal(resK2Wait.antreanId, null);

      await prisma.antrean.update({
        where: { id: antreanK2.id },
        data: { status: status_antrean.DIPANGGIL },
      });
      const resK2Called = await validasiAksiSkriningK2(ibuHamilAktif.id, visitIbu1.rp.id);
      assert.equal(resK2Called.canOpenForm, true);
      assert.equal(resK2Called.antreanId, antreanK2.id);

      const antreanK3 = await prisma.antrean.create({
        data: {
          nomor_antrean: 952,
          kategori: kategori_pelayanan_skrining.KLUSTER_3,
          tanggal_operasional: opDate,
          status: status_antrean.SELESAI,
          riwayat_pendaftaran_id: visitDewasaToday.rp.id,
        },
      });
      createdAntreanIds.push(antreanK3.id);

      const resK3Done = await validasiAksiSkriningK3(dewasaK3.id, visitDewasaToday.rp.id);
      assert.equal(resK3Done.canOpenForm, false);
      assert.equal(resK3Done.antreanId, null);

      await prisma.antrean.update({
        where: { id: antreanK3.id },
        data: { status: status_antrean.SEDANG_DIPERIKSA },
      });
      const resK3Exam = await validasiAksiSkriningK3(dewasaK3.id, visitDewasaToday.rp.id);
      assert.equal(resK3Exam.canOpenForm, true);
      assert.equal(resK3Exam.antreanId, antreanK3.id);
    });

    // ─── Subtest 6: updateHasilSkriningK2 kewenangan & Form Kesehatan Jiwa ───
    await t.test("6. updateHasilSkriningK2 menolak form khusus K3 dan mengevaluasi ulang Form Kesehatan Jiwa", async () => {
      const k3HasilId = visitDewasaToday.hasilList[0]!.id;
      await assert.rejects(
        () => updateHasilSkriningK2(k3HasilId, { berat_badan: 80 }, "Kader K2", "Meja Kluster 2"),
        /kewenangan Meja Kluster 2/i,
      );

      const kjK2 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: visitIbu1.rp.id,
          warga_id: ibuHamilAktif.id,
          tanggal_kunjungan: opDate,
          kategori_form_skrining: "Form Kesehatan Jiwa",
          payload_jawaban: { usia: 26, q1: 0, q15: 0, skor: 0 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });
      createdHasilIds.push(kjK2.id);

      const updatedKj = await updateHasilSkriningK2(
        kjK2.id,
        { q1: 1, q2: 1, q3: 1, q4: 1, q5: 1, q6: 1, q15: 0 },
        "Kader K2",
        "Meja Kluster 2",
      );
      assert.equal(updatedKj.success, true);
      assert.equal(updatedKj.kesimpulanRujukan, true, "Skor >= 6 wajib memicu kesimpulanRujukan = true");
    });

    // ─── Subtest 7: Guard otorisasi riwayat-form & endpoint baru ───
    await t.test("7. Verifikasi guard otorisasi route riwayat-form & kewajiban-tahunan serta formAwal dinamis K3", () => {
      const riwayatFormRoute = fs.readFileSync(
        path.resolve(process.cwd(), "src/app/api/skrining/warga/[wargaId]/riwayat-form/route.ts"),
        "utf-8",
      );
      assert.ok(riwayatFormRoute.includes("CANONICAL_K2_FORMS"));
      assert.ok(riwayatFormRoute.includes("CANONICAL_K3_FORMS"));
      assert.ok(riwayatFormRoute.includes("status: 403"));
      assert.ok(riwayatFormRoute.includes("status: 400"));
      assert.ok(riwayatFormRoute.includes('activeModule === "Bidan"'));

      const k2OblRoute = fs.readFileSync(
        path.resolve(process.cwd(), "src/app/api/skrining/kluster-2/kewajiban-tahunan/route.ts"),
        "utf-8",
      );
      const k3OblRoute = fs.readFileSync(
        path.resolve(process.cwd(), "src/app/api/skrining/kluster-3/kewajiban-tahunan/route.ts"),
        "utf-8",
      );
      assert.ok(k2OblRoute.includes('requireClusterDesk("KLUSTER_2")'));
      assert.ok(k2OblRoute.includes("no-store, max-age=0"));
      assert.ok(k3OblRoute.includes('requireClusterDesk("KLUSTER_3")'));
      assert.ok(k3OblRoute.includes("no-store, max-age=0"));

      const k2Detail = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/kluster-2/modal-detail-skrining.tsx"),
        "utf-8",
      );
      const k2Edit = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/kluster-2/modal-edit-skrining.tsx"),
        "utf-8",
      );
      assert.ok(k2Detail.includes("Form Kesehatan Jiwa"));
      assert.ok(k2Detail.includes("NikSementaraBadge"));
      assert.ok(k2Edit.includes("Form Kesehatan Jiwa"));
      assert.ok(k2Edit.includes("NikSementaraBadge"));

      const k3Detail = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/kluster-3/modal-detail-skrining.tsx"),
        "utf-8",
      );
      const k3Edit = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/kluster-3/modal-edit-skrining.tsx"),
        "utf-8",
      );
      assert.ok(k3Detail.includes("DROPDOWN_JENIS_FORM_K3.find"));
      assert.ok(k3Edit.includes("DROPDOWN_JENIS_FORM_K3.find"));
    });
  } finally {
    // Cleanup seluruh data testing
    if (createdAntreanIds.length > 0) {
      await prisma.antrean.deleteMany({ where: { id: { in: createdAntreanIds } } });
    }
    if (createdHasilIds.length > 0) {
      await prisma.hasil_skrining.deleteMany({ where: { id: { in: createdHasilIds } } });
    }
    if (createdRpIds.length > 0) {
      await prisma.riwayat_pendaftaran.deleteMany({ where: { id: { in: createdRpIds } } });
    }
    if (createdWargaIds.length > 0) {
      await prisma.master_warga.deleteMany({ where: { id: { in: createdWargaIds } } });
    }
  }
});
