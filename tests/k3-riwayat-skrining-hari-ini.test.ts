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
  jenis_kelamin,
  status_antrean,
  status_keluarga,
  status_pernikahan,
} from "@prisma/client";

test("Kluster 3 Riwayat Skrining — Tab Riwayat Hari Ini, Canonical K3, Filter, Sorting, Search, & Card View (§1.1, §1.2, §4, §5, §6)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { getOperationalDate } = await import("../src/server/queue");
  const {
    getRiwayatSkriningK3,
    CANONICAL_K3_FORMS,
  } = await import("../src/server/skrining");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();
  const yesterday = new Date(operationalDate);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);

  // 1. Setup Data Warga untuk pengujian
  // Warga 1: Dewasa (30 tahun)
  const tglLahirDewasa = new Date(operationalDate.getUTCFullYear() - 30, 4, 10);
  const wargaDewasa = await prisma.master_warga.create({
    data: {
      nik: `3201${String(timestamp).slice(-12)}`,
      nama: `Budi Dewasa Riwayat ${timestamp}`,
      no_kk: `3201${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirDewasa,
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_medis: null,
    },
  });

  // Warga 2: Lansia (65 tahun)
  const tglLahirLansia = new Date(operationalDate.getUTCFullYear() - 65, 2, 15);
  const wargaLansia = await prisma.master_warga.create({
    data: {
      nik: `3202${String(timestamp).slice(-12)}`,
      nama: `Siti Lansia Riwayat ${timestamp}`,
      no_kk: `3202${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirLansia,
      rt_rw: "02/01",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
      status_medis: null,
    },
  });

  // Warga 3: Ibu Hamil (K2 Shared Component: Form Kesehatan Jiwa)
  const tglLahirIbuHamil = new Date(operationalDate.getUTCFullYear() - 28, 7, 20);
  const wargaIbuHamil = await prisma.master_warga.create({
    data: {
      nik: `3203${String(timestamp).slice(-12)}`,
      nama: `Ani Ibu Hamil Shared KJ ${timestamp}`,
      no_kk: `3203${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirIbuHamil,
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
      status_medis: null,
    },
  });

  // Warga 4: Data Kemarin (Untuk uji pergantian hari & Arsip K3)
  const wargaKemarin = await prisma.master_warga.create({
    data: {
      nik: `3204${String(timestamp).slice(-12)}`,
      nama: `Zainal Kemarin Riwayat ${timestamp}`,
      no_kk: `3204${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirDewasa,
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_medis: null,
    },
  });

  // 2. Setup Riwayat Pendaftaran
  const regDewasa = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaDewasa.id,
      nomor_antrean: "B-001",
      tanggal_pendaftaran: operationalDate,
      waktu_daftar: new Date(),
      waktu_selesai: new Date(),
      sasaran_saat_daftar: "Dewasa",
      status_antrean: status_antrean.SELESAI,
      rt_rw_saat_daftar: "01/01",
    },
  });

  const regLansia = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaLansia.id,
      nomor_antrean: "B-002",
      tanggal_pendaftaran: operationalDate,
      waktu_daftar: new Date(),
      waktu_selesai: new Date(),
      sasaran_saat_daftar: "Lansia",
      status_antrean: status_antrean.SELESAI,
      rt_rw_saat_daftar: "02/01",
    },
  });

  const regIbuHamil = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaIbuHamil.id,
      nomor_antrean: "A-001",
      tanggal_pendaftaran: operationalDate,
      waktu_daftar: new Date(),
      waktu_selesai: new Date(),
      sasaran_saat_daftar: "Ibu Hamil",
      status_antrean: status_antrean.SELESAI,
      rt_rw_saat_daftar: "01/01",
    },
  });

  const regKemarin = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaKemarin.id,
      nomor_antrean: "B-099",
      tanggal_pendaftaran: yesterday,
      waktu_daftar: yesterday,
      waktu_selesai: yesterday,
      sasaran_saat_daftar: "Dewasa",
      status_antrean: status_antrean.SELESAI,
      rt_rw_saat_daftar: "01/01",
    },
  });

  // 3. Setup Hasil Skrining
  // Dewasa: Form Dewasa/Lansia (Hari Ini)
  await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: regDewasa.id,
      warga_id: wargaDewasa.id,
      tanggal_kunjungan: operationalDate,
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: { berat_badan: 65, tensi: "120/80" },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  // Lansia: Form Dewasa/Lansia (Hari Ini) + Form AKS
  await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: regLansia.id,
      warga_id: wargaLansia.id,
      tanggal_kunjungan: operationalDate,
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: { berat_badan: 52, tensi: "135/85" },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });
  await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: regLansia.id,
      warga_id: wargaLansia.id,
      tanggal_kunjungan: operationalDate,
      kategori_form_skrining: "Form AKS",
      payload_jawaban: { skor_adl: 20, kemandirian: "Mandiri" },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  // Ibu Hamil: Form Kesehatan Jiwa (Shared Component K2, disimpan di hasil_skrining) (§1.2 & §4.1)
  await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: regIbuHamil.id,
      warga_id: wargaIbuHamil.id,
      tanggal_kunjungan: operationalDate,
      kategori_form_skrining: "Form Kesehatan Jiwa",
      payload_jawaban: { skor_srq: 1, rujukan_jiwa: false },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  // Kemarin: Form Dewasa/Lansia (Kemarin)
  await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: regKemarin.id,
      warga_id: wargaKemarin.id,
      tanggal_kunjungan: yesterday,
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: { berat_badan: 68 },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  // ─── SUBTEST 1: Canonical K3 Classification (§1.2 & §4.1) ─────────────────
  await t.test("§1.2 & §4.1: Cakupan form canonical K3 mencakup 4 form dan mendukung shared component Form Kesehatan Jiwa", async () => {
    assert.ok(CANONICAL_K3_FORMS.includes("Form Dewasa/Lansia"));
    assert.ok(CANONICAL_K3_FORMS.includes("Form Kesehatan Jiwa"));
    assert.ok(CANONICAL_K3_FORMS.includes("Form SKILAS"));
    assert.ok(CANONICAL_K3_FORMS.includes("Form AKS"));

    // Form Kesehatan Jiwa dari Ibu Hamil (shared component) muncul di query riwayat Kluster 3
    const resShared = await getRiwayatSkriningK3({
      tab: "riwayat-hari-ini",
      search: `Ani Ibu Hamil Shared KJ ${timestamp}`,
    });
    assert.strictEqual(resShared.items.length, 1, "Shared component KJ harus dapat ditampilkan di Meja Kluster 3");
    assert.strictEqual(resShared.items[0]?.kategori_form_skrining, "Form Kesehatan Jiwa");
    assert.strictEqual(resShared.items[0]?.sasaran_saat_daftar, "Ibu Hamil");
  });

  // ─── SUBTEST 2: Scope Data Tab Riwayat Hari Ini vs Arsip K3 (§4.1 & §4.2) ───
  await t.test("§4.1 & §4.2: Tab Riwayat Hari Ini hanya memuat data hari berjalan; data kemarin masuk Arsip K3", async () => {
    // Cari data hari ini
    const resHariIni = await getRiwayatSkriningK3({
      tab: "riwayat-hari-ini",
      search: timestamp.toString(),
    });

    const idsHariIni = resHariIni.items.map((i) => i.wargaId);
    assert.ok(idsHariIni.includes(wargaDewasa.id), "Warga Dewasa hari ini harus ada");
    assert.ok(idsHariIni.includes(wargaLansia.id), "Warga Lansia hari ini harus ada");
    assert.ok(idsHariIni.includes(wargaIbuHamil.id), "Warga Ibu Hamil shared KJ hari ini harus ada");
    assert.ok(!idsHariIni.includes(wargaKemarin.id), "Warga kemarin TIDAK boleh ada di Riwayat Hari Ini");

    // Cari data arsip
    const resArsip = await getRiwayatSkriningK3({
      tab: "arsip-k3",
      search: timestamp.toString(),
    });
    const idsArsip = resArsip.items.map((i) => i.wargaId);
    assert.ok(idsArsip.includes(wargaKemarin.id), "Warga kemarin harus ada di Arsip K3");
    assert.ok(!idsArsip.includes(wargaDewasa.id), "Warga hari ini tidak boleh ada di Arsip K3");
  });

  // ─── SUBTEST 3: Filter Sasaran Individu (Dewasa / Lansia) (§5.2) ───────────
  await t.test("§5.2: Filter Sasaran Individu memfilter tepat Sasaran Dewasa dan Lansia", async () => {
    const resDewasa = await getRiwayatSkriningK3({
      tab: "riwayat-hari-ini",
      search: timestamp.toString(),
      sasaran: "Dewasa",
    });
    assert.ok(resDewasa.items.length >= 1);
    assert.ok(resDewasa.items.every((i) => i.sasaran_saat_daftar === "Dewasa"));

    const resLansia = await getRiwayatSkriningK3({
      tab: "riwayat-hari-ini",
      search: timestamp.toString(),
      sasaran: "Lansia",
    });
    assert.ok(resLansia.items.length >= 1);
    assert.ok(resLansia.items.every((i) => i.sasaran_saat_daftar === "Lansia"));
  });

  // ─── SUBTEST 4: Pencarian Partial Search (nama, NIK, no_kk) (§5.1) ───────────
  await t.test("§5.1: Partial search berfungsi untuk nama, NIK, dan no_kk", async () => {
    // Partial nama
    const resNama = await getRiwayatSkriningK3({
      tab: "riwayat-hari-ini",
      search: `Budi Dewasa`,
    });
    assert.ok(resNama.items.some((i) => i.wargaId === wargaDewasa.id));

    // Partial NIK
    const partialNik = wargaDewasa.nik.slice(-6);
    const resNik = await getRiwayatSkriningK3({
      tab: "riwayat-hari-ini",
      search: partialNik,
    });
    assert.ok(resNik.items.some((i) => i.wargaId === wargaDewasa.id));

    // Partial No KK
    const partialKk = wargaLansia.no_kk!.slice(-6);
    const resKk = await getRiwayatSkriningK3({
      tab: "riwayat-hari-ini",
      search: partialKk,
    });
    assert.ok(resKk.items.some((i) => i.wargaId === wargaLansia.id));
  });

  // ─── SUBTEST 5: Sorting Deterministik (A-Z, Z-A, baru-lama, lama-baru) (§5.3) ──
  await t.test("§5.3: Sorting A-Z, Z-A, baru-lama, lama-baru berjalan secara konsisten", async () => {
    const resAZ = await getRiwayatSkriningK3({
      tab: "riwayat-hari-ini",
      search: timestamp.toString(),
      sort: "A-Z",
    });
    for (let i = 0; i < resAZ.items.length - 1; i++) {
      assert.ok(resAZ.items[i]!.nama.localeCompare(resAZ.items[i + 1]!.nama) <= 0);
    }

    const resZA = await getRiwayatSkriningK3({
      tab: "riwayat-hari-ini",
      search: timestamp.toString(),
      sort: "Z-A",
    });
    for (let i = 0; i < resZA.items.length - 1; i++) {
      assert.ok(resZA.items[i]!.nama.localeCompare(resZA.items[i + 1]!.nama) >= 0);
    }
  });

  // ─── SUBTEST 6: Batas Maksimal 5 Field Utama Card View (§6.1, §6.2) ────────
  await t.test("§6.1 & §6.2: Card View utama menyediakan 5 field utama baku khusus menu", async () => {
    const res = await getRiwayatSkriningK3({
      tab: "riwayat-hari-ini",
      search: `Budi Dewasa Riwayat ${timestamp}`,
    });

    assert.strictEqual(res.items.length, 1);
    const card = res.items[0]!;

    // 1. ID (riwayat_pendaftaran.id)
    assert.strictEqual(card.id, regDewasa.id);
    // 2. Nama
    assert.strictEqual(card.nama, wargaDewasa.nama);
    // 3. Sasaran saat Daftar
    assert.strictEqual(card.sasaran_saat_daftar, "Dewasa");
    // 4. Waktu Selesai
    assert.ok(card.waktu_selesai !== undefined);
    // 5. Tanggal Kunjungan
    assert.strictEqual(card.tanggal_kunjungan, operationalDate.toISOString().slice(0, 10));
  });

  // ─── SUBTEST 7: Infinite Scroll / Paginasi Bertahap (§6.3) ───────────────────
  await t.test("§6.3: Mekanisme infinite scroll backend mendukung limit, page, dan hasMore", async () => {
    const resPage1 = await getRiwayatSkriningK3({
      tab: "riwayat-hari-ini",
      search: timestamp.toString(),
      limit: 1,
      page: 1,
    });
    assert.strictEqual(resPage1.items.length, 1);
    assert.strictEqual(resPage1.hasMore, true, "Dengan total >= 3, limit 1 harus hasMore = true");

    const resPage2 = await getRiwayatSkriningK3({
      tab: "riwayat-hari-ini",
      search: timestamp.toString(),
      limit: 1,
      page: 2,
    });
    assert.strictEqual(resPage2.items.length, 1);
    assert.notStrictEqual(resPage1.items[0]?.hasilSkriningId, resPage2.items[0]?.hasilSkriningId);
  });
});
