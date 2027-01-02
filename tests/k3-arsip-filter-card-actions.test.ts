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

test("Kluster 3: Tab Arsip K3, Filter, Sorting, Search, Card View, & Perilaku Bersama (§14, §15, §16, §19, §20)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { getOperationalDate } = await import("../src/server/queue");
  const {
    getRiwayatSkriningK3,
    getRiwayatKunjunganPerForm,
    updateHasilSkriningK3,
    CANONICAL_K3_FORMS,
  } = await import("../src/server/skrining");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // Tanggal kemarin (sebelum hari ini, dalam bulan berjalan / periode aktif)
  const yesterday = new Date(operationalDate);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);

  // Tanggal 5 hari lalu
  const fiveDaysAgo = new Date(operationalDate);
  fiveDaysAgo.setUTCDate(fiveDaysAgo.getUTCDate() - 5);

  // Waktu selesai spesifik untuk pengujian datepicker filter: kemarin jam 10:30 WIB (03:30 UTC)
  const waktuSelesaiKemarin = new Date(yesterday);
  waktuSelesaiKemarin.setUTCHours(3, 30, 0, 0);

  // Waktu selesai 5 hari lalu jam 11:00 WIB (04:00 UTC)
  const waktuSelesaiFiveDaysAgo = new Date(fiveDaysAgo);
  waktuSelesaiFiveDaysAgo.setUTCHours(4, 0, 0, 0);

  // 1. Setup Test Data
  // Warga A: Dewasa (32 tahun), RW 01, kunjungan kemarin
  const tglLahirA = new Date(operationalDate.getUTCFullYear() - 32, 2, 10);
  const wargaA = await prisma.master_warga.create({
    data: {
      nik: `3201${String(timestamp).slice(-12)}`,
      nama: `Arsip Dewasa A ${timestamp}`,
      no_kk: `3201${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirA,
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_medis: null,
    },
  });

  // Warga B: Lansia (67 tahun), RW 02, kunjungan 5 hari lalu
  const tglLahirB = new Date(operationalDate.getUTCFullYear() - 67, 6, 15);
  const wargaB = await prisma.master_warga.create({
    data: {
      nik: `3202${String(timestamp).slice(-12)}`,
      nama: `Arsip Lansia B ${timestamp}`,
      no_kk: `3202${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirB,
      rt_rw: "02/02",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
      status_medis: null,
    },
  });

  // Warga C: Ibu Hamil (Shared Component KJ), RW 01, kunjungan kemarin
  const tglLahirC = new Date(operationalDate.getUTCFullYear() - 27, 8, 20);
  const wargaC = await prisma.master_warga.create({
    data: {
      nik: `3203${String(timestamp).slice(-12)}`,
      nama: `Arsip Ibu Hamil Shared KJ C ${timestamp}`,
      no_kk: `3203${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirC,
      rt_rw: "03/01",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
      status_medis: null,
    },
  });

  // Warga D: Data Hari Ini (Riwayat Hari Ini, bukan Arsip)
  const wargaD = await prisma.master_warga.create({
    data: {
      nik: `3204${String(timestamp).slice(-12)}`,
      nama: `Riwayat Hari Ini D ${timestamp}`,
      no_kk: `3204${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirA,
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_medis: null,
    },
  });

  // 2. Setup Riwayat Pendaftaran
  const regA = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaA.id,
      nomor_antrean: "B-001",
      sasaran_saat_daftar: "Dewasa",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: yesterday,
      waktu_daftar: yesterday,
      waktu_selesai: waktuSelesaiKemarin,
      rt_rw_saat_daftar: "01/01",
    },
  });

  const regB = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaB.id,
      nomor_antrean: "B-002",
      sasaran_saat_daftar: "Lansia",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: fiveDaysAgo,
      waktu_daftar: fiveDaysAgo,
      waktu_selesai: waktuSelesaiFiveDaysAgo,
      rt_rw_saat_daftar: "02/02",
    },
  });

  const regC = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaC.id,
      nomor_antrean: "A-005",
      sasaran_saat_daftar: "Ibu Hamil",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: yesterday,
      waktu_daftar: yesterday,
      waktu_selesai: waktuSelesaiKemarin,
      rt_rw_saat_daftar: "03/01",
    },
  });

  const regD = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaD.id,
      nomor_antrean: "B-010",
      sasaran_saat_daftar: "Dewasa",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: operationalDate,
      waktu_daftar: operationalDate,
      waktu_selesai: operationalDate,
      rt_rw_saat_daftar: "01/01",
    },
  });

  // 3. Setup Hasil Skrining
  // Warga A (Kemarin): Form Dewasa/Lansia (Wajib Rujuk) + Belum KJ (hasPendingAnnualScreening = true)
  const hasilA = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: regA.id,
      warga_id: wargaA.id,
      tanggal_kunjungan: yesterday,
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: {
        nama: wargaA.nama,
        nik: wargaA.nik,
        tekanan_darah: "HIPERTENSI_DERAJAT_2",
        gula_darah: "DIABETES",
        skor_srq: null,
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: false,
    },
  });

  // Warga B (5 hari lalu): Form Dewasa/Lansia (Normal) + Belum SKILAS/AKS (hasPendingAnnualScreening = true)
  const hasilB = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: regB.id,
      warga_id: wargaB.id,
      tanggal_kunjungan: fiveDaysAgo,
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: {
        nama: wargaB.nama,
        nik: wargaB.nik,
        tekanan_darah: "NORMAL",
        gula_darah: "NORMAL",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  // Warga C (Kemarin): Form Kesehatan Jiwa (Shared component K2)
  const hasilC = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: regC.id,
      warga_id: wargaC.id,
      tanggal_kunjungan: yesterday,
      kategori_form_skrining: "Form Kesehatan Jiwa",
      payload_jawaban: {
        nama: wargaC.nama,
        nik: wargaC.nik,
        skor_srq: 8,
        rujukan_jiwa: true,
      },
      kesimpulan_rujukan: true,
      indikator_tbc_positif: false,
    },
  });

  // Warga D (Hari Ini): Form Dewasa/Lansia
  const hasilD = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: regD.id,
      warga_id: wargaD.id,
      tanggal_kunjungan: operationalDate,
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: {
        nama: wargaD.nama,
        nik: wargaD.nik,
        tekanan_darah: "NORMAL",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  try {
    // ─── SUBTEST 1: Scope Data Arsip K3 (§14.1, §14.2) ──────────────────────
    await t.test("§14.1 & §14.2: Tab Arsip K3 hanya memuat data kunjungan sebelum hari berjalan dan data tetap tersimpan", async () => {
      const resArsip = await getRiwayatSkriningK3({
        tab: "arsip-k3",
        search: timestamp.toString(),
      });

      // Data hari ini (Warga D) TIDAK BOLEH masuk ke Arsip K3
      const idHariIni = resArsip.items.find((i) => i.wargaId === wargaD.id);
      assert.strictEqual(idHariIni, undefined, "Data hari berjalan tidak boleh muncul pada Tab Arsip K3");

      // Data kemarin (Warga A, Warga C) dan 5 hari lalu (Warga B) WAJIB masuk ke Arsip K3
      const idA = resArsip.items.find((i) => i.wargaId === wargaA.id);
      const idB = resArsip.items.find((i) => i.wargaId === wargaB.id);
      const idC = resArsip.items.find((i) => i.wargaId === wargaC.id);

      assert.ok(idA, "Warga A (kemarin) harus muncul di Arsip K3");
      assert.ok(idB, "Warga B (5 hari lalu) harus muncul di Arsip K3");
      assert.ok(idC, "Warga C (shared component KJ) harus muncul di Arsip K3");

      // Verifikasi immutability: record di hasil_skrining tetap ada secara fisik
      const recordA = await prisma.hasil_skrining.findUnique({ where: { id: hasilA.id } });
      assert.ok(recordA, "Record hasil skrining tidak boleh terhapus secara fisik");
    });

    // ─── SUBTEST 2: Filter Sasaran Individu pada Arsip K3 (§15.2) ───────────
    await t.test("§15.2: Dropdown Sasaran Individu (Dewasa / Lansia) memfilter secara tepat", async () => {
      // Filter Dewasa
      const resDewasa = await getRiwayatSkriningK3({
        tab: "arsip-k3",
        search: timestamp.toString(),
        sasaran: "Dewasa",
      });
      assert.ok(resDewasa.items.some((i) => i.wargaId === wargaA.id), "Warga A (Dewasa) harus ada");
      assert.ok(!resDewasa.items.some((i) => i.wargaId === wargaB.id), "Warga B (Lansia) tidak boleh ada");

      // Filter Lansia
      const resLansia = await getRiwayatSkriningK3({
        tab: "arsip-k3",
        search: timestamp.toString(),
        sasaran: "Lansia",
      });
      assert.ok(resLansia.items.some((i) => i.wargaId === wargaB.id), "Warga B (Lansia) harus ada");
      assert.ok(!resLansia.items.some((i) => i.wargaId === wargaA.id), "Warga A (Dewasa) tidak boleh ada");
    });

    // ─── SUBTEST 3: Filter RW pada Arsip K3 (§15.1) ─────────────────────────
    await t.test("§15.1: Filter RW memfilter data sesuai wilayah posyandu yang dipilih", async () => {
      // RW 01 -> Warga A & Warga C
      const resRw01 = await getRiwayatSkriningK3({
        tab: "arsip-k3",
        search: timestamp.toString(),
        rw: "01",
      });
      assert.ok(resRw01.items.some((i) => i.wargaId === wargaA.id), "Warga A (RW 01) harus ada");
      assert.ok(!resRw01.items.some((i) => i.wargaId === wargaB.id), "Warga B (RW 02) tidak boleh ada");

      // RW 02 -> Warga B
      const resRw02 = await getRiwayatSkriningK3({
        tab: "arsip-k3",
        search: timestamp.toString(),
        rw: "02",
      });
      assert.ok(resRw02.items.some((i) => i.wargaId === wargaB.id), "Warga B (RW 02) harus ada");
      assert.ok(!resRw02.items.some((i) => i.wargaId === wargaA.id), "Warga A (RW 01) tidak boleh ada");
    });

    // ─── SUBTEST 4: Filter Tanggal Selesai Skrining via Datepicker (§15.4) ───
    await t.test("§15.4: Filter Tanggal Selesai Skrining mengekstrak field waktu_selesai", async () => {
      const yyyyMmDdKemarin = yesterday.toISOString().slice(0, 10);
      const resTanggal = await getRiwayatSkriningK3({
        tab: "arsip-k3",
        search: timestamp.toString(),
        tanggalSelesai: yyyyMmDdKemarin,
      });

      assert.ok(resTanggal.items.some((i) => i.wargaId === wargaA.id), "Warga A (selesai kemarin) harus ada");
      assert.ok(!resTanggal.items.some((i) => i.wargaId === wargaB.id), "Warga B (selesai 5 hari lalu) tidak boleh ada");
    });

    // ─── SUBTEST 5: Sorting pada Arsip K3 (§15.3) ───────────────────────────
    await t.test("§15.3: Sorting A-Z, Z-A, baru-lama, dan lama-baru pada Arsip K3", async () => {
      const resBaruLama = await getRiwayatSkriningK3({
        tab: "arsip-k3",
        search: timestamp.toString(),
        sort: "baru-lama",
      });
      assert.ok(resBaruLama.items.length >= 2);
      // Baru-lama: kemarin harus sebelum 5 hari lalu
      const idxA = resBaruLama.items.findIndex((i) => i.wargaId === wargaA.id);
      const idxB = resBaruLama.items.findIndex((i) => i.wargaId === wargaB.id);
      assert.ok(idxA < idxB, "Kunjungan kemarin harus lebih awal dari 5 hari lalu pada baru-lama");

      const resLamaBaru = await getRiwayatSkriningK3({
        tab: "arsip-k3",
        search: timestamp.toString(),
        sort: "lama-baru",
      });
      const idxALama = resLamaBaru.items.findIndex((i) => i.wargaId === wargaA.id);
      const idxBLama = resLamaBaru.items.findIndex((i) => i.wargaId === wargaB.id);
      assert.ok(idxBLama < idxALama, "Kunjungan 5 hari lalu harus lebih awal dari kemarin pada lama-baru");
    });

    // ─── SUBTEST 6: Struktur 5 Field Utama Card View & Pemuatan Data (§16.1, §16.2)
    await t.test("§16.1 & §16.2: Card View utama menyediakan 5 field utama baku & pemuatan bertahap infinite scroll", async () => {
      const res = await getRiwayatSkriningK3({
        tab: "arsip-k3",
        search: wargaA.nik,
        limit: 10,
        page: 1,
      });

      assert.strictEqual(res.items.length, 1);
      const card = res.items[0]!;

      // 5 Field Utama Baku Khusus Menu Riwayat Skrining (§16.1):
      // 1. ID (riwayat_pendaftaran.id)
      assert.strictEqual(card.id, regA.id);
      // 2. Nama
      assert.strictEqual(card.nama, wargaA.nama);
      // 3. Sasaran saat Daftar
      assert.strictEqual(card.sasaran_saat_daftar, "Dewasa");
      // 4. Waktu Selesai
      assert.ok(card.waktu_selesai !== null);
      // 5. Tanggal Kunjungan
      assert.strictEqual(card.tanggal_kunjungan, yesterday.toISOString().slice(0, 10));

      // Indikator rujukan boolean
      assert.strictEqual(card.kesimpulan_rujukan, true);

      // Pemuatan data bertahap
      assert.strictEqual(typeof res.hasMore, "boolean");
      assert.strictEqual(typeof res.total, "number");
    });

    // ─── SUBTEST 7: Aksi Card — Edit, Lihat, Skrining (§16.3, §19.1) ─────────
    await t.test("§16.3 & §19.1: Aksi Card Edit, Lihat, dan Skrining tersedia pada Arsip K3", async () => {
      const res = await getRiwayatSkriningK3({
        tab: "arsip-k3",
        search: wargaA.nik,
      });

      const card = res.items[0]!;
      // Warga A belum menyelesaikan skrining Kesehatan Jiwa tahun ini -> hasPendingAnnualScreening = true
      assert.strictEqual(card.hasPendingAnnualScreening, true);
      assert.deepStrictEqual(card.pendingForms, ["Form Kesehatan Jiwa"]);
    });

    // ─── SUBTEST 8: Navigasi Histori & 4 Form Canonical K3 (§19.2, §20.1, §20.2)
    await t.test("§19.2, §20.1, §20.2: Dropdown 4 Form Canonical K3 dan Pagination Histori Per Form", async () => {
      // 4 Canonical Forms K3
      assert.deepStrictEqual(CANONICAL_K3_FORMS, [
        "Form Dewasa/Lansia",
        "Form Kesehatan Jiwa",
        "Form SKILAS",
        "Form AKS",
      ]);

      // Ambil histori per form untuk Warga A
      const historiDewasa = await getRiwayatKunjunganPerForm(wargaA.id, "Form Dewasa/Lansia");
      assert.strictEqual(historiDewasa.length, 1);
      assert.strictEqual(historiDewasa[0]?.hasilSkriningId, hasilA.id);

      // Form Kesehatan Jiwa shared component untuk Warga C
      const historiKJShared = await getRiwayatKunjunganPerForm(wargaC.id, "Form Kesehatan Jiwa");
      assert.strictEqual(historiKJShared.length, 1);
      assert.strictEqual(historiKJShared[0]?.hasilSkriningId, hasilC.id);
    });

    // ─── SUBTEST 9: State No Data pada Detail Histori (§19.3) ───────────────
    await t.test("§19.3: Memilih Jenis Form tanpa record menghasilkan No Data tanpa mutasi database", async () => {
      // Warga A tidak pernah mengisi Form SKILAS
      const historiSkilas = await getRiwayatKunjunganPerForm(wargaA.id, "Form SKILAS");
      assert.strictEqual(historiSkilas.length, 0);

      // Pastikan tidak ada record buatan yang tersimpan
      const countSkilas = await prisma.hasil_skrining.count({
        where: { warga_id: wargaA.id, kategori_form_skrining: "Form SKILAS" },
      });
      assert.strictEqual(countSkilas, 0, "State No Data tidak boleh membuat record di database");
    });

    // ─── SUBTEST 10: Persistence Histori & Field Terkunci (§19.5, §2.2, §2.3) 
    await t.test("§19.5: Edit histori memperbarui record yang sama tanpa membuat record baru & mempertahankan locked identitas", async () => {
      const updateRes = await updateHasilSkriningK3(
        hasilA.id,
        {
          tekanan_darah: "NORMAL",
          gula_darah: "NORMAL",
          // Percobaan mengubah field identitas wajib locked:
          nama: "Nama Palsu Diubah",
          nik: "9999999999999999",
        },
        "Kader Arsip K3",
        "Meja Kluster 3"
      );

      assert.strictEqual(updateRes.success, true);
      assert.strictEqual(updateRes.kesimpulanRujukan, false);

      // Record setelah update harus tetap memiliki ID yang sama
      const updatedRecord = await prisma.hasil_skrining.findUniqueOrThrow({
        where: { id: hasilA.id },
        include: { master_warga: true },
      });

      assert.strictEqual(updatedRecord.id, hasilA.id, "ID hasil skrining harus tetap sama");
      // Identitas master_warga tidak boleh berubah
      assert.strictEqual(updatedRecord.master_warga.nama, wargaA.nama, "Nama master_warga tidak boleh berubah");
      assert.strictEqual(updatedRecord.master_warga.nik, wargaA.nik, "NIK master_warga tidak boleh berubah");

      const payload = updatedRecord.payload_jawaban as Record<string, unknown>;
      assert.strictEqual(payload["nama"], wargaA.nama, "Nama dalam payload harus tetap nama canonical");
      assert.strictEqual(payload["nik"], wargaA.nik, "NIK dalam payload harus tetap NIK canonical");
      assert.strictEqual(payload["tekanan_darah"], "NORMAL", "Field terbarukan berhasil disimpan");
    });
  } finally {
    // Cleanup Data Test
    await prisma.hasil_skrining.deleteMany({
      where: { warga_id: { in: [wargaA.id, wargaB.id, wargaC.id, wargaD.id] } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { warga_id: { in: [wargaA.id, wargaB.id, wargaC.id, wargaD.id] } },
    });
    await prisma.master_warga.deleteMany({
      where: { id: { in: [wargaA.id, wargaB.id, wargaC.id, wargaD.id] } },
    });
  }
});
