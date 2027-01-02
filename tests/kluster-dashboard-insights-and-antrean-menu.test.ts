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
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  jenis_kelamin,
  kategori_pelayanan_skrining,
  status_antrean,
  status_keluarga,
  status_medis,
  status_pernikahan,
} from "@prisma/client";

import "./safety-sensor";

test("Kluster 2 & 3 — Menu Antrean, Agregasi Operasional, Insights Klinis, dan Zero-State", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getOperationalDate,
    getQueueDashboardSynchronizationSnapshot,
    parsePayloadObject,
  } = await import("../src/server/queue");
  const {
    KlusterActiveAndStatusCard,
    KlusterFollowUpCard,
    KlusterTrendChartCard,
  } = await import("../src/components/queue/kluster-dashboard-cards");
  const { KlusterDuaInsightsCard } = await import("../src/components/queue/kluster-dua-insights");
  const { KlusterTigaInsightsCard } = await import("../src/components/queue/kluster-tiga-insights");
  const { KlusterAntreanSync } = await import("../src/components/queue/kluster-antrean-sync");

  const mockRouter: any = {
    back: () => {},
    forward: () => {},
    refresh: () => {},
    push: () => {},
    replace: () => {},
    prefetch: async () => {},
  };

  await t.test("1. Layout K2 & K3 memuat 4 menu dengan Antrean tepat di bawah Dashboard", () => {
    const k2Layout = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/meja-kluster-2/layout.tsx"),
      "utf-8",
    );
    const k3Layout = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/meja-kluster-3/layout.tsx"),
      "utf-8",
    );

    assert.ok(k2Layout.includes('href: "/meja-kluster-2/antrean"'));
    assert.ok(k2Layout.includes('label: "Antrean"'));
    assert.ok(
      k2Layout.indexOf('label: "Dashboard"') < k2Layout.indexOf('label: "Antrean"') &&
        k2Layout.indexOf('label: "Antrean"') < k2Layout.indexOf('label: "Form Skrining"') &&
        k2Layout.indexOf('label: "Form Skrining"') < k2Layout.indexOf('label: "Riwayat Skrining"'),
      "Urutan menu K2 wajib: Dashboard -> Antrean -> Form Skrining -> Riwayat Skrining",
    );
    assert.ok(
      k2Layout.includes("menu Antrean") && !k2Layout.includes("di Dashboard"),
      "Tooltip disabled Form Skrining K2 wajib merujuk ke menu Antrean",
    );
    assert.ok(k2Layout.includes("<ClusterDeskProvider"));

    assert.ok(k3Layout.includes('href: "/meja-kluster-3/antrean"'));
    assert.ok(k3Layout.includes('label: "Antrean"'));
    assert.ok(
      k3Layout.indexOf('label: "Dashboard"') < k3Layout.indexOf('label: "Antrean"') &&
        k3Layout.indexOf('label: "Antrean"') < k3Layout.indexOf('label: "Form Skrining"') &&
        k3Layout.indexOf('label: "Form Skrining"') < k3Layout.indexOf('label: "Riwayat Skrining"'),
      "Urutan menu K3 wajib: Dashboard -> Antrean -> Form Skrining -> Riwayat Skrining",
    );
    assert.ok(
      k3Layout.includes("menu Antrean") && !k3Layout.includes("di Dashboard"),
      "Tooltip disabled Form Skrining K3 wajib merujuk ke menu Antrean",
    );
    assert.ok(k3Layout.includes("<ClusterDeskProvider"));

    assert.ok(
      fs.existsSync(path.resolve(process.cwd(), "src/app/meja-kluster-2/antrean/page.tsx")),
      "Halaman /meja-kluster-2/antrean wajib ada",
    );
    assert.ok(
      fs.existsSync(path.resolve(process.cwd(), "src/app/meja-kluster-3/antrean/page.tsx")),
      "Halaman /meja-kluster-3/antrean wajib ada",
    );
  });

  await t.test("2. parsePayloadObject aman terhadap null, string rusak, array, dan JSON valid", () => {
    assert.equal(parsePayloadObject(null), null);
    assert.equal(parsePayloadObject(undefined), null);
    assert.equal(parsePayloadObject("{invalid-json"), null);
    assert.equal(parsePayloadObject([1, 2, 3]), null);
    assert.deepEqual(parsePayloadObject('{"rujuk":"Ya"}'), { rujuk: "Ya" });
    assert.deepEqual(parsePayloadObject({ anemia: "Ya" }), { anemia: "Ya" });
  });

  await t.test("3. SSR Zero-State render seluruh kartu baru tanpa error runtime", () => {
    const htmlActiveK2 = renderToStaticMarkup(
      React.createElement(KlusterActiveAndStatusCard, { category: "KLUSTER_2" }),
    );
    assert.ok(htmlActiveK2.includes("Siap melayani"));
    assert.ok(htmlActiveK2.includes("Buka Antrean Hari Ini"));
    assert.ok(htmlActiveK2.includes("Rata-rata Tunggu"));
    assert.ok(htmlActiveK2.includes("-"));

    const htmlFollowK2 = renderToStaticMarkup(
      React.createElement(KlusterFollowUpCard, { category: "KLUSTER_2" }),
    );
    assert.ok(htmlFollowK2.includes("Belum ada temuan tindak lanjut hari ini"));
    assert.ok(htmlFollowK2.includes("rujuk = Ya"));

    const htmlTrendK2 = renderToStaticMarkup(
      React.createElement(KlusterTrendChartCard, { category: "KLUSTER_2" }),
    );
    assert.ok(htmlTrendK2.includes("8 Sasaran"));
    assert.ok(htmlTrendK2.includes("Ibu Hamil"));

    const htmlTrendK3 = renderToStaticMarkup(
      React.createElement(KlusterTrendChartCard, { category: "KLUSTER_3", sebaranRwHariIni: [] }),
    );
    assert.ok(htmlTrendK3.includes("2 Sasaran"));
    assert.ok(htmlTrendK3.includes("Sebaran Wilayah RW Hari Ini"));

    const htmlInsightsK2 = renderToStaticMarkup(React.createElement(KlusterDuaInsightsCard, {}));
    assert.ok(htmlInsightsK2.includes("Pengingat Form Kesehatan Jiwa"));
    assert.ok(htmlInsightsK2.includes("Risiko Gizi"));
    assert.ok(htmlInsightsK2.includes("Cakupan Layanan"));

    const htmlInsightsK3 = renderToStaticMarkup(React.createElement(KlusterTigaInsightsCard, {}));
    assert.ok(htmlInsightsK3.includes("Cakupan 4 Form Kluster 3"));
    assert.ok(htmlInsightsK3.includes("Faktor Risiko PTM"));
    assert.ok(htmlInsightsK3.includes("Form AKS (Barthel)"));
    assert.ok(htmlInsightsK3.includes("Form SKILAS"));
    assert.ok(htmlInsightsK3.includes("Ringkasan Kesehatan Jiwa (SRQ)"));

    const htmlAntrean = renderToStaticMarkup(
      React.createElement(
        AppRouterContext.Provider,
        { value: mockRouter },
        React.createElement(KlusterAntreanSync, { category: "KLUSTER_2" }),
      ),
    );
    assert.ok(htmlAntrean.includes("Antrean Hari Ini"));
  });

  await t.test("4. Integrasi agregasi K2 & K3 pada database testing sida_mukti_test dengan pembersihan penuh", async () => {
    const ts = Date.now();
    const numBase = 920000 + (ts % 50000);
    const operationalDate = getOperationalDate();
    const year = operationalDate.getUTCFullYear();
    const earlierThisYear = new Date(Date.UTC(year, 0, 5));
    const now = new Date();
    const minus15m = new Date(now.getTime() - 15 * 60_000);
    const minus5m = new Date(now.getTime() - 5 * 60_000);

    const createdWargaIds: number[] = [];
    const createdRegIds: number[] = [];
    const createdQueueIds: string[] = [];
    const createdSkriningIds: number[] = [];

    const makeWarga = async (opts: {
      suffix: string;
      nama: string;
      jk: jenis_kelamin;
      yearsAgo: number;
      statusMedis?: status_medis | null;
      rtRw?: string;
    }) => {
      const birth = new Date(
        Date.UTC(operationalDate.getUTCFullYear() - opts.yearsAgo, 0, 15),
      );
      const w = await prisma.master_warga.create({
        data: {
          nik: `9977${opts.suffix}${String(ts).slice(-10)}`.slice(0, 16),
          nama: opts.nama,
          jenis_kelamin: opts.jk,
          tanggal_lahir: birth,
          no_kk: `997700${String(ts).slice(-10)}`.slice(0, 16),
          status_keluarga: status_keluarga.LAINNYA,
          status_pernikahan: status_pernikahan.KAWIN,
          status_medis: opts.statusMedis ?? null,
          rt_rw: opts.rtRw ?? "01/05",
        },
      });
      createdWargaIds.push(w.id);
      return w;
    };

    const makeQueue = async (opts: {
      wargaId: number;
      kategori: kategori_pelayanan_skrining;
      nomor: number;
      sasaran: string;
      status: status_antrean;
      rtRw?: string;
      waktuDaftar?: Date;
      waktuDipanggil?: Date | null;
      waktuSelesai?: Date | null;
    }) => {
      const prefix = opts.kategori === kategori_pelayanan_skrining.KLUSTER_2 ? "A" : "B";
      const reg = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: opts.wargaId,
          rt_rw_saat_daftar: opts.rtRw ?? "01/05",
          nomor_antrean: `${prefix}-${opts.nomor}`,
          sasaran_saat_daftar: opts.sasaran,
          status_antrean: opts.status,
          tanggal_pendaftaran: operationalDate,
          waktu_daftar: opts.waktuDaftar ?? minus15m,
          waktu_dipanggil: opts.waktuDipanggil ?? null,
          waktu_selesai: opts.waktuSelesai ?? null,
        },
      });
      createdRegIds.push(reg.id);

      const q = await prisma.antrean.create({
        data: {
          riwayat_pendaftaran_id: reg.id,
          nomor_antrean: opts.nomor,
          kategori: opts.kategori,
          status: opts.status,
          tanggal_operasional: operationalDate,
          dipanggil_pada: opts.waktuDipanggil ?? null,
        },
      });
      createdQueueIds.push(q.id);
      return { reg, q };
    };

    const makeSkrining = async (opts: {
      wargaId: number;
      regId: number;
      tanggal?: Date;
      kategoriForm: string;
      payload: any;
      rujukan?: boolean;
      tbc?: boolean;
    }) => {
      const s = await prisma.hasil_skrining.create({
        data: {
          warga_id: opts.wargaId,
          riwayat_pendaftaran_id: opts.regId,
          tanggal_kunjungan: opts.tanggal ?? operationalDate,
          kategori_form_skrining: opts.kategoriForm,
          payload_jawaban: opts.payload,
          kesimpulan_rujukan: opts.rujukan ?? false,
          indikator_tbc_positif: opts.tbc ?? false,
        },
      });
      createdSkriningIds.push(s.id);
      return s;
    };

    try {
      // Ambil baseline sebelum memasukkan data uji (aman bila ada data lain di test DB)
      const before = await getQueueDashboardSynchronizationSnapshot();

      // ─── Data Uji Kluster 2 ───
      const bumil1 = await makeWarga({
        suffix: "01",
        nama: `Uji Bumil Sudah KJ ${ts}`,
        jk: jenis_kelamin.PEREMPUAN,
        yearsAgo: 28,
        statusMedis: status_medis.IBU_HAMIL,
        rtRw: "01/05",
      });
      const bumil2 = await makeWarga({
        suffix: "02",
        nama: `Uji Bumil Belum KJ ${ts}`,
        jk: jenis_kelamin.PEREMPUAN,
        yearsAgo: 26,
        statusMedis: status_medis.IBU_HAMIL,
        rtRw: "02/05",
      });
      const balita = await makeWarga({
        suffix: "03",
        nama: `Uji Balita Gizi ${ts}`,
        jk: jenis_kelamin.LAKI_LAKI,
        yearsAgo: 2,
        rtRw: "01/05",
      });
      const anak = await makeWarga({
        suffix: "04",
        nama: `Uji Anak Anemia ${ts}`,
        jk: jenis_kelamin.PEREMPUAN,
        yearsAgo: 12,
        rtRw: "01/05",
      });
      const nifas = await makeWarga({
        suffix: "05",
        nama: `Uji Ibu Nifas ${ts}`,
        jk: jenis_kelamin.PEREMPUAN,
        yearsAgo: 29,
        statusMedis: status_medis.IBU_NIFAS,
        rtRw: "02/05",
      });

      const qBumil1 = await makeQueue({
        wargaId: bumil1.id,
        kategori: kategori_pelayanan_skrining.KLUSTER_2,
        nomor: numBase + 1,
        sasaran: "Ibu Hamil",
        status: status_antrean.SELESAI,
        waktuDaftar: minus15m,
        waktuDipanggil: minus5m,
        waktuSelesai: now,
      });
      const qBumil2 = await makeQueue({
        wargaId: bumil2.id,
        kategori: kategori_pelayanan_skrining.KLUSTER_2,
        nomor: numBase + 2,
        sasaran: "Ibu Hamil",
        status: status_antrean.DIPANGGIL,
        waktuDaftar: minus15m,
        waktuDipanggil: minus5m,
      });
      const qBalita = await makeQueue({
        wargaId: balita.id,
        kategori: kategori_pelayanan_skrining.KLUSTER_2,
        nomor: numBase + 3,
        sasaran: "Balita",
        status: status_antrean.SELESAI,
      });
      const qAnak = await makeQueue({
        wargaId: anak.id,
        kategori: kategori_pelayanan_skrining.KLUSTER_2,
        nomor: numBase + 4,
        sasaran: "Anak",
        status: status_antrean.SELESAI,
      });
      const qNifas = await makeQueue({
        wargaId: nifas.id,
        kategori: kategori_pelayanan_skrining.KLUSTER_2,
        nomor: numBase + 5,
        sasaran: "Ibu Nifas",
        status: status_antrean.SELESAI,
      });

      // Bumil 1: KEK + Kurva BB/TD tidak sesuai + TTD & PMT + sudah punya KJ tahun ini
      await makeSkrining({
        wargaId: bumil1.id,
        regId: qBumil1.reg.id,
        kategoriForm: "Form Ibu Hamil",
        rujukan: true,
        payload: {
          kek: "< 23.5 cm",
          sesuai_kurva_bb: "Tidak",
          sesuai_kurva_sistole_diastole: "Tidak",
          ibu_hamil_mendapatkan_ttd: "Ya",
          ibu_hamil_konsumsi_ttd: "Setiap Hari",
          ibu_hamil_mendapatkan_pmt: "Ya",
          ibu_hamil_konsumsi_pmt: "Setiap Hari",
          rujuk: "Ya",
        },
      });
      await makeSkrining({
        wargaId: bumil1.id,
        regId: qBumil1.reg.id,
        tanggal: earlierThisYear,
        kategoriForm: "Form Kesehatan Jiwa",
        payload: { q1: 0, q15: 0 },
      });

      // Balita: BB/usia kurang + Gizi Kurang + imunisasi, vit A, obat cacing, MT, ASI + indikator otomatis saja (rujuk manual Tidak)
      await makeSkrining({
        wargaId: balita.id,
        regId: qBalita.reg.id,
        kategoriForm: "Form Bayi/Balita/Apras",
        rujukan: true,
        payload: {
          kesimpulan_bb_usia: "Berat badan kurang",
          kesimpulan_bb_pb_tb: "Gizi Kurang",
          imunisasi: "Ya",
          vitamin_a: "Ya",
          obat_cacing: "Ya",
          mt_pangan_lokal: "Ya",
          asi_eksklusif: "Ya",
          rujuk: "Tidak",
        },
      });

      // Anak: Anemia + IMT tidak normal + TBC positif
      await makeSkrining({
        wargaId: anak.id,
        regId: qAnak.reg.id,
        kategoriForm: "Form Anak/Remaja",
        tbc: true,
        payload: {
          anemia: "Ya",
          klasifikasi_imt: "Kurus (K)",
          rujuk: "Tidak",
        },
      });

      // Nifas: KB Pasca Persalinan + sudah KJ hari ini (sehingga hanya bumil2 yg belum KJ)
      await makeSkrining({
        wargaId: nifas.id,
        regId: qNifas.reg.id,
        kategoriForm: "Form Ibu Nifas/Menyusui",
        payload: {
          kb_pasca_persalinan: "Ya",
          rujuk: "Tidak",
        },
      });
      await makeSkrining({
        wargaId: nifas.id,
        regId: qNifas.reg.id,
        kategoriForm: "Form Kesehatan Jiwa",
        payload: { q1: 0, q15: 0 },
      });

      // ─── Data Uji Kluster 3 ───
      const lansia = await makeWarga({
        suffix: "06",
        nama: `Uji Lansia K3 ${ts}`,
        jk: jenis_kelamin.PEREMPUAN,
        yearsAgo: 68,
        rtRw: "01/09",
      });
      const dewasa = await makeWarga({
        suffix: "07",
        nama: `Uji Dewasa K3 ${ts}`,
        jk: jenis_kelamin.LAKI_LAKI,
        yearsAgo: 45,
        rtRw: "02/09",
      });

      const qLansia = await makeQueue({
        wargaId: lansia.id,
        kategori: kategori_pelayanan_skrining.KLUSTER_3,
        nomor: numBase + 10,
        sasaran: "Lansia",
        status: status_antrean.SELESAI,
        rtRw: "01/09",
        waktuDaftar: minus15m,
        waktuDipanggil: minus5m,
        waktuSelesai: now,
      });
      const qDewasa = await makeQueue({
        wargaId: dewasa.id,
        kategori: kategori_pelayanan_skrining.KLUSTER_3,
        nomor: numBase + 11,
        sasaran: "Dewasa",
        status: status_antrean.DILEWATI,
        rtRw: "02/09",
      });

      await makeSkrining({
        wargaId: lansia.id,
        regId: qLansia.reg.id,
        kategoriForm: "Form Dewasa/Lansia",
        rujukan: true,
        payload: {
          tekanan_darah: "Tinggi (T)",
          gula_darah: "Tinggi (T)",
          imt_klasifikasi: "Obesitas (O)",
          skor_puma: 8,
          rujuk: "Ya",
        },
      });
      await makeSkrining({
        wargaId: lansia.id,
        regId: qLansia.reg.id,
        kategoriForm: "Form AKS",
        rujukan: true,
        payload: {
          total_skor: 15,
          tingkat_ketergantungan: "Ringan (R=12-19)",
        },
      });
      await makeSkrining({
        wargaId: lansia.id,
        regId: qLansia.reg.id,
        kategoriForm: "Form SKILAS",
        rujukan: true,
        payload: {
          orientasi_waktu_tempat: "Ya",
          lila_kurang_21cm: "Ya",
          gangguan_pendengaran_tes_bisik: "Ya",
        },
      });
      await makeSkrining({
        wargaId: lansia.id,
        regId: qLansia.reg.id,
        kategoriForm: "Form Kesehatan Jiwa",
        rujukan: true,
        payload: {
          jawaban_pertanyaan: { q1: 1, q2: 1, q3: 1, q4: 1, q5: 1, q15: 1 },
        },
      });

      assert.ok(qBumil2.q.id && qDewasa.q.id);

      const after = await getQueueDashboardSynchronizationSnapshot();
      assert.ok(after.kluster2Operational && after.kluster2Insights);
      assert.ok(after.kluster3Operational && after.kluster3Insights);

      // Verifikasi delta K2 Insights
      assert.equal(
        after.kluster2Insights.risikoGiziKia.ibuHamilKek -
          before.kluster2Insights!.risikoGiziKia.ibuHamilKek,
        1,
      );
      assert.equal(
        after.kluster2Insights.risikoGiziKia.ibuHamilKurvaBbTidakSesuai -
          before.kluster2Insights!.risikoGiziKia.ibuHamilKurvaBbTidakSesuai,
        1,
      );
      assert.equal(
        after.kluster2Insights.risikoGiziKia.ibuHamilKurvaTdTidakSesuai -
          before.kluster2Insights!.risikoGiziKia.ibuHamilKurvaTdTidakSesuai,
        1,
      );
      assert.equal(
        after.kluster2Insights.risikoGiziKia.balitaBbUsiaBermasalah -
          before.kluster2Insights!.risikoGiziKia.balitaBbUsiaBermasalah,
        1,
      );
      assert.equal(
        after.kluster2Insights.risikoGiziKia.balitaBbPbTbBermasalah -
          before.kluster2Insights!.risikoGiziKia.balitaBbPbTbBermasalah,
        1,
      );
      assert.equal(
        after.kluster2Insights.risikoGiziKia.anakRemajaAnemia -
          before.kluster2Insights!.risikoGiziKia.anakRemajaAnemia,
        1,
      );
      assert.equal(
        after.kluster2Insights.risikoGiziKia.anakRemajaImtTidakNormal -
          before.kluster2Insights!.risikoGiziKia.anakRemajaImtTidakNormal,
        1,
      );
      assert.equal(
        after.kluster2Insights.cakupanLayanan.imunisasi -
          before.kluster2Insights!.cakupanLayanan.imunisasi,
        1,
      );
      assert.equal(
        after.kluster2Insights.cakupanLayanan.bumilKonsumsiTtdSetiapHari -
          before.kluster2Insights!.cakupanLayanan.bumilKonsumsiTtdSetiapHari,
        1,
      );
      assert.equal(
        after.kluster2Insights.cakupanLayanan.kbPascaPersalinan -
          before.kluster2Insights!.cakupanLayanan.kbPascaPersalinan,
        1,
      );
      // Pengingat Kesehatan Jiwa: bumil1 (sudah), bumil2 (belum), nifas (sudah) -> delta eligible=3, sudah=2, belum=1
      assert.equal(
        after.kluster2Insights.pengingatKesehatanJiwa.totalEligibleHadir -
          before.kluster2Insights!.pengingatKesehatanJiwa.totalEligibleHadir,
        3,
      );
      assert.equal(
        after.kluster2Insights.pengingatKesehatanJiwa.sudahSkriningTahunIni -
          before.kluster2Insights!.pengingatKesehatanJiwa.sudahSkriningTahunIni,
        2,
      );
      assert.equal(
        after.kluster2Insights.pengingatKesehatanJiwa.belumSkriningTahunIni -
          before.kluster2Insights!.pengingatKesehatanJiwa.belumSkriningTahunIni,
        1,
      );

      // Verifikasi operasional K2: sesi aktif terisi, manual vs otomatis terpisah jelas
      assert.ok(after.kluster2Operational.sesiAktif);
      assert.equal(after.kluster2Operational.sesiAktif.queueId, qBumil2.q.id);
      assert.ok(
        after.kluster2Operational.totalRujukOtomatis -
          before.kluster2Operational!.totalRujukOtomatis >=
          2,
      );
      assert.equal(
        after.kluster2Operational.totalRujukManual -
          before.kluster2Operational!.totalRujukManual,
        1,
      );
      assert.ok(after.kluster2Operational.waktuLayanan.rataRataTungguMenit !== null);
      assert.ok(after.kluster2Operational.waktuLayanan.rataRataDurasiSkriningMenit !== null);

      // Verifikasi delta K3 Insights
      assert.equal(
        after.kluster3Insights.cakupanForm.totalLansiaEligibleHadir -
          before.kluster3Insights!.cakupanForm.totalLansiaEligibleHadir,
        1,
      );
      assert.equal(
        after.kluster3Insights.cakupanForm.dewasaLansiaTerisi -
          before.kluster3Insights!.cakupanForm.dewasaLansiaTerisi,
        1,
      );
      assert.equal(
        after.kluster3Insights.cakupanForm.kesehatanJiwaTerisi -
          before.kluster3Insights!.cakupanForm.kesehatanJiwaTerisi,
        1,
      );
      assert.equal(
        after.kluster3Insights.cakupanForm.skilasTerisi -
          before.kluster3Insights!.cakupanForm.skilasTerisi,
        1,
      );
      assert.equal(
        after.kluster3Insights.cakupanForm.aksTerisi -
          before.kluster3Insights!.cakupanForm.aksTerisi,
        1,
      );
      assert.equal(
        after.kluster3Insights.faktorRisikoPtm.tekananDarahTinggi -
          before.kluster3Insights!.faktorRisikoPtm.tekananDarahTinggi,
        1,
      );
      assert.equal(
        after.kluster3Insights.faktorRisikoPtm.gulaDarahTinggi -
          before.kluster3Insights!.faktorRisikoPtm.gulaDarahTinggi,
        1,
      );
      assert.equal(
        after.kluster3Insights.faktorRisikoPtm.imtObesitas -
          before.kluster3Insights!.faktorRisikoPtm.imtObesitas,
        1,
      );
      assert.equal(
        after.kluster3Insights.faktorRisikoPtm.skorPumaLebihDari6 -
          before.kluster3Insights!.faktorRisikoPtm.skorPumaLebihDari6,
        1,
      );
      assert.equal(
        after.kluster3Insights.fungsiLansia.aksRingan -
          before.kluster3Insights!.fungsiLansia.aksRingan,
        1,
      );
      assert.equal(
        after.kluster3Insights.fungsiLansia.aksWajibRujuk -
          before.kluster3Insights!.fungsiLansia.aksWajibRujuk,
        1,
      );
      assert.equal(
        after.kluster3Insights.fungsiLansia.skilasAdaRisiko -
          before.kluster3Insights!.fungsiLansia.skilasAdaRisiko,
        1,
      );
      assert.equal(
        after.kluster3Insights.fungsiLansia.skilasLilaKurang21 -
          before.kluster3Insights!.fungsiLansia.skilasLilaKurang21,
        1,
      );
      assert.equal(
        after.kluster3Insights.fungsiLansia.skilasGangguanDengar -
          before.kluster3Insights!.fungsiLansia.skilasGangguanDengar,
        1,
      );
      assert.equal(
        after.kluster3Insights.kesehatanJiwa.perluTindakLanjut -
          before.kluster3Insights!.kesehatanJiwa.perluTindakLanjut,
        1,
      );
      assert.equal(
        after.kluster3Insights.kesehatanJiwa.pikiranMengakhiriHidup -
          before.kluster3Insights!.kesehatanJiwa.pikiranMengakhiriHidup,
        1,
      );

      // Verifikasi Sebaran RW K3
      const rw09 = after.kluster3Operational.sebaranRwHariIni.find((r) => r.rw === "RW 09");
      assert.ok(rw09 && rw09.total >= 2, "Sebaran RW 09 K3 minimal mencakup 2 warga uji");
    } finally {
      if (createdSkriningIds.length > 0) {
        await prisma.hasil_skrining.deleteMany({
          where: { id: { in: createdSkriningIds } },
        });
      }
      if (createdQueueIds.length > 0) {
        await prisma.event_sinkronisasi_antrean.deleteMany({
          where: { antrean_id: { in: createdQueueIds } },
        });
        await prisma.antrean.deleteMany({
          where: { id: { in: createdQueueIds } },
        });
      }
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
});
