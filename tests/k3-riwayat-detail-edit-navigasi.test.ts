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
  kategori_pelayanan_skrining,
} from "@prisma/client";

test("Kluster 3: Aksi Card, Edit, Lihat, Detail Histori, No Data, & Aksi Skrining (_Spesifik/Kluster3_Riwayat_Skrining.md §7–§13)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getRiwayatSkriningK3,
    getRiwayatKunjunganPerForm,
    updateHasilSkriningK3,
    validasiAksiSkriningK3,
    cekKewajibanSkriningTahunanK3,
    CANONICAL_K3_FORMS,
  } = await import("../src/server/skrining");
  const { getOperationalDate } = await import("../src/server/queue");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();
  const currentYear = operationalDate.getFullYear();

  // Tanggal 3 hari lalu (bulan aktif)
  const tglTigaHariLalu = new Date(operationalDate);
  tglTigaHariLalu.setDate(tglTigaHariLalu.getDate() - 3);

  // Tanggal bulan lampau (closed reporting period)
  const tglBulanLampau = new Date(operationalDate);
  tglBulanLampau.setDate(tglBulanLampau.getDate() - 60);

  // 1. Setup Test Data
  // Warga 1: Dewasa (35 tahun) - belum skrining Kesehatan Jiwa
  const tglLahirDewasa = new Date(operationalDate.getFullYear() - 35, 3, 10);
  const wargaDewasa = await prisma.master_warga.create({
    data: {
      nik: `3205${String(timestamp).slice(-12)}`,
      nama: `Dewasa Test Card Actions ${timestamp}`,
      no_kk: `3205${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirDewasa,
      rt_rw: "01/02",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_medis: null,
    },
  });

  // Warga 2: Lansia (68 tahun) - memiliki beberapa kunjungan Form Dewasa/Lansia, belum SKILAS & AKS
  const tglLahirLansia = new Date(operationalDate.getFullYear() - 68, 5, 20);
  const wargaLansia = await prisma.master_warga.create({
    data: {
      nik: `3206${String(timestamp).slice(-12)}`,
      nama: `Lansia Test Card Actions ${timestamp}`,
      no_kk: `3206${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirLansia,
      rt_rw: "02/02",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
      status_medis: null,
    },
  });

  // Pendaftaran Warga Dewasa Hari Ini
  const pendaftaranDewasa = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaDewasa.id,
      nomor_antrean: "B-031",
      sasaran_saat_daftar: "Dewasa",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: operationalDate,
      waktu_daftar: operationalDate,
      waktu_selesai: operationalDate,
      rt_rw_saat_daftar: "01/02",
    },
  });

  // Hasil Skrining Form Dewasa/Lansia Warga Dewasa Hari Ini
  const hasilDewasaUtama = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaranDewasa.id,
      warga_id: wargaDewasa.id,
      tanggal_kunjungan: operationalDate,
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: {
        nama: wargaDewasa.nama,
        nik: wargaDewasa.nik,
        usia: 35,
        berat_badan: 70,
        tinggi_badan: 172,
        tekanan_darah: "NORMAL",
        gula_darah: "NORMAL",
        batuk_terus_menerus: "Tidak",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  // Pendaftaran Lansia 1 (Hari Ini)
  const pendaftaranLansia1 = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaLansia.id,
      nomor_antrean: "B-032",
      sasaran_saat_daftar: "Lansia",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: operationalDate,
      waktu_daftar: operationalDate,
      waktu_selesai: operationalDate,
      rt_rw_saat_daftar: "02/02",
    },
  });

  const hasilLansia1 = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaranLansia1.id,
      warga_id: wargaLansia.id,
      tanggal_kunjungan: operationalDate,
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: {
        nama: wargaLansia.nama,
        nik: wargaLansia.nik,
        usia: 68,
        berat_badan: 55,
        tinggi_badan: 155,
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  // Pendaftaran Lansia 2 (3 Hari Lalu)
  const pendaftaranLansia2 = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaLansia.id,
      nomor_antrean: "B-033",
      sasaran_saat_daftar: "Lansia",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: tglTigaHariLalu,
      waktu_daftar: tglTigaHariLalu,
      waktu_selesai: tglTigaHariLalu,
      rt_rw_saat_daftar: "02/02",
    },
  });

  const hasilLansia2 = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaranLansia2.id,
      warga_id: wargaLansia.id,
      tanggal_kunjungan: tglTigaHariLalu,
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: {
        nama: wargaLansia.nama,
        nik: wargaLansia.nik,
        usia: 68,
        berat_badan: 54.8,
        tinggi_badan: 155,
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  // Pendaftaran Lansia 3 & Hasil Periode Lampau (Closed Reporting Period)
  const pendaftaranLansia3 = await prisma.riwayat_pendaftaran.create({
    data: {
      warga_id: wargaLansia.id,
      nomor_antrean: "B-034",
      sasaran_saat_daftar: "Lansia",
      status_antrean: status_antrean.SELESAI,
      tanggal_pendaftaran: tglBulanLampau,
      waktu_daftar: tglBulanLampau,
      waktu_selesai: tglBulanLampau,
      rt_rw_saat_daftar: "02/02",
    },
  });

  const hasilLansia3 = await prisma.hasil_skrining.create({
    data: {
      riwayat_pendaftaran_id: pendaftaranLansia3.id,
      warga_id: wargaLansia.id,
      tanggal_kunjungan: tglBulanLampau,
      kategori_form_skrining: "Form Dewasa/Lansia",
      payload_jawaban: {
        nama: wargaLansia.nama,
        nik: wargaLansia.nik,
        usia: 68,
        berat_badan: 54,
        tinggi_badan: 155,
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
    },
  });

  try {
    // ─── SUBTEST 1: Tombol Aksi Dinamis & Visibility Tombol Skrining (§7.1, §7.2) ───
    await t.test("§7.1 & §7.2: Tombol Skrining hanya berstatus visible jika backend mendeteksi kewajiban tahunan belum tuntas", async () => {
      // Query card view untuk warga Dewasa
      const resDewasa = await getRiwayatSkriningK3({
        tab: "riwayat-hari-ini",
        search: wargaDewasa.nik,
      });
      assert.strictEqual(resDewasa.items.length, 1);
      const cardDewasa = resDewasa.items[0]!;

      // Dewasa 35 tahun belum skrining Form Kesehatan Jiwa pada tahun berjalan -> hasPendingAnnualScreening = true
      assert.strictEqual(cardDewasa.hasPendingAnnualScreening, true);
      assert.deepEqual(cardDewasa.pendingForms, ["Form Kesehatan Jiwa"]);

      // Query card view untuk warga Lansia
      const resLansia = await getRiwayatSkriningK3({
        tab: "riwayat-hari-ini",
        search: wargaLansia.nik,
      });
      assert.strictEqual(resLansia.items.length, 1);
      const cardLansia = resLansia.items[0]!;

      // Lansia 68 tahun belum skrining KJ, SKILAS, AKS -> hasPendingAnnualScreening = true
      assert.strictEqual(cardLansia.hasPendingAnnualScreening, true);
      assert.ok(cardLansia.pendingForms.includes("Form Kesehatan Jiwa"));
      assert.ok(cardLansia.pendingForms.includes("Form SKILAS"));
      assert.ok(cardLansia.pendingForms.includes("Form AKS"));
    });

    // ─── SUBTEST 2: Dropdown 4 Form Canonical K3 & Pagination Kunjungan (§10.1–§10.6) ─
    await t.test("§10.1–§10.6: Dropdown Jenis Form K3 merepresentasikan 4 form canonical K3 dan pagination kunjungan berurutan DESC", async () => {
      // Pastikan 4 Jenis Form Skrining K3 canonical
      assert.ok(CANONICAL_K3_FORMS.includes("Form Dewasa/Lansia"));
      assert.ok(CANONICAL_K3_FORMS.includes("Form Kesehatan Jiwa"));
      assert.ok(CANONICAL_K3_FORMS.includes("Form SKILAS"));
      assert.ok(CANONICAL_K3_FORMS.includes("Form AKS"));

      // Pagination per form untuk Form Dewasa/Lansia pada warga Lansia (ada 3 kunjungan)
      const visits = await getRiwayatKunjunganPerForm(wargaLansia.id, "Form Dewasa/Lansia");
      assert.strictEqual(visits.length, 3, "Harus mengembalikan 3 record kunjungan Form Dewasa/Lansia");

      // Urutan wajib DESC berdasarkan tanggal_kunjungan (§10.5)
      assert.strictEqual(visits[0]!.hasilSkriningId, hasilLansia1.id);
      assert.strictEqual(visits[0]!.tanggalKunjungan, operationalDate.toISOString().slice(0, 10));

      assert.strictEqual(visits[1]!.hasilSkriningId, hasilLansia2.id);
      assert.strictEqual(visits[1]!.tanggalKunjungan, tglTigaHariLalu.toISOString().slice(0, 10));

      assert.strictEqual(visits[2]!.hasilSkriningId, hasilLansia3.id);
      assert.strictEqual(visits[2]!.tanggalKunjungan, tglBulanLampau.toISOString().slice(0, 10));
    });

    // ─── SUBTEST 3: Kondisi NO DATA pada Detail Histori (§11.1 & §11.2) ─────────
    await t.test("§11.1 & §11.2: Memilih form tanpa histori menghasilkan array kosong (No Data) tanpa mutasi record database", async () => {
      // Hitung total hasil_skrining sebelum query
      const countBefore = await prisma.hasil_skrining.count();

      // Warga Dewasa belum pernah memiliki record Form SKILAS
      const noDataSkilas = await getRiwayatKunjunganPerForm(wargaDewasa.id, "Form SKILAS");
      assert.strictEqual(noDataSkilas.length, 0, "Harus menghasilkan array kosong untuk Form SKILAS");

      // Warga Dewasa belum pernah memiliki record Form AKS
      const noDataAks = await getRiwayatKunjunganPerForm(wargaDewasa.id, "Form AKS");
      assert.strictEqual(noDataAks.length, 0, "Harus menghasilkan array kosong untuk Form AKS");

      // Warga Dewasa belum pernah memiliki record Form Kesehatan Jiwa
      const noDataKj = await getRiwayatKunjunganPerForm(wargaDewasa.id, "Form Kesehatan Jiwa");
      assert.strictEqual(noDataKj.length, 0, "Harus menghasilkan array kosong untuk Form KJ");

      // Hitung total hasil_skrining setelah query (§11.2: tidak membuat, mengubah, atau menghapus record)
      const countAfter = await prisma.hasil_skrining.count();
      assert.strictEqual(countBefore, countAfter, "Kondisi No Data dilarang memutasikan database");
    });

    // ─── SUBTEST 4: Aksi EDIT — Pembaruan Record yang Sama (§8.1–§8.4, §12.1) ────
    await t.test("§8.4 & §12.1: Edit histori memperbarui record yang sama tanpa membuat record history baru", async () => {
      const countBefore = await prisma.hasil_skrining.count({
        where: { warga_id: wargaDewasa.id, kategori_form_skrining: "Form Dewasa/Lansia" },
      });
      assert.strictEqual(countBefore, 1);

      // Jalankan update pada record aktif
      const updateResult = await updateHasilSkriningK3(
        hasilDewasaUtama.id,
        {
          berat_badan: 72.5,
          tinggi_badan: 172,
          // Picu evaluasi klinis rujukan TBC
          batuk_terus_menerus: "Ya",
          demam_lebih_2_minggu: "Ya",
        },
        "Kader Test Kluster 3",
        "Meja Kluster 3"
      );

      assert.strictEqual(updateResult.success, true);
      assert.strictEqual(updateResult.kesimpulanRujukan, true, "Wajib rujuk karena >= 2 gejala TBC");
      assert.strictEqual(updateResult.indikatorTbcPositif, true, "Indikator TBC positif");

      // Verifikasi data di database
      const updated = await prisma.hasil_skrining.findUniqueOrThrow({
        where: { id: hasilDewasaUtama.id },
      });
      const payload = updated.payload_jawaban as Record<string, unknown>;
      assert.strictEqual(payload.berat_badan, 72.5);
      assert.strictEqual(updated.kesimpulan_rujukan, true);
      assert.strictEqual(updated.indikator_tbc_positif, true);

      // Verifikasi bahwa TIDAK ADA record baru dibuat (§8.4)
      const countAfter = await prisma.hasil_skrining.count({
        where: { warga_id: wargaDewasa.id, kategori_form_skrining: "Form Dewasa/Lansia" },
      });
      assert.strictEqual(countAfter, 1, "Edit histori tidak boleh membuat record history baru");
    });

    // ─── SUBTEST 5: Aksi EDIT — Field Identitas Absolut Tetap Locked (§8.2, §2.3) ──
    await t.test("§8.2 & §2.3: Field identitas master_warga dan derived usia berstatus locked dan tidak dapat diubah", async () => {
      await updateHasilSkriningK3(
        hasilDewasaUtama.id,
        {
          nama: "Nama Diretas Hacking",
          nik: "9999999999999999",
          no_kk: "9999999999999999",
          usia: 99,
          usia_bulan: 999,
          berat_badan: 71,
        },
        "Kader Test Kluster 3",
        "Meja Kluster 3"
      );

      const updated = await prisma.hasil_skrining.findUniqueOrThrow({
        where: { id: hasilDewasaUtama.id },
        include: { master_warga: true },
      });
      const payload = updated.payload_jawaban as Record<string, unknown>;

      // Field identitas tetap mengikuti nilai canonical asli
      assert.strictEqual(payload.nama, wargaDewasa.nama);
      assert.strictEqual(payload.nik, wargaDewasa.nik);
      assert.strictEqual(payload.usia, 35);
      // Field editable berhasil diubah
      assert.strictEqual(payload.berat_badan, 71);

      // master_warga tidak berubah
      assert.strictEqual(updated.master_warga.nama, wargaDewasa.nama);
      assert.strictEqual(updated.master_warga.nik, wargaDewasa.nik);
    });

    // ─── SUBTEST 6: Immutability Periode Lampau & Otoritas Meja Kluster 3 (§2.2, _Global/04.md §11.3) ──
    await t.test("§2.2 & _Global/04.md §11.3: Edit menolak mutasi pada periode lampau dan menolak form di luar kewenangan K3", async () => {
      // 1. Coba update record pada periode lampau (hasilLansia3 60 hari lalu) -> Wajib Ditolak
      await assert.rejects(
        async () => {
          await updateHasilSkriningK3(
            hasilLansia3.id,
            { berat_badan: 53 },
            "Kader Test",
            "Meja Kluster 3"
          );
        },
        /immutable|periode laporan/i,
        "Record periode lampau harus ditolak update-nya"
      );

      // 2. Coba update record form K2 melalui Meja Kluster 3 -> Wajib Ditolak
      const pendaftaranK2 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaDewasa.id,
          nomor_antrean: "A-099",
          sasaran_saat_daftar: "Dewasa",
          status_antrean: status_antrean.SELESAI,
          tanggal_pendaftaran: operationalDate,
          waktu_daftar: operationalDate,
          rt_rw_saat_daftar: "01/02",
        },
      });
      const hasilK2 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: pendaftaranK2.id,
          warga_id: wargaDewasa.id,
          tanggal_kunjungan: operationalDate,
          kategori_form_skrining: "Form Bayi/Balita/Apras",
          payload_jawaban: { berat_badan: 10 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });

      await assert.rejects(
        async () => {
          await updateHasilSkriningK3(
            hasilK2.id,
            { berat_badan: 11 },
            "Kader Test",
            "Meja Kluster 3"
          );
        },
        /kewenangan Meja Kluster 3/i,
        "Meja Kluster 3 dilarang memproses form di luar kewenangannya"
      );
    });

    // ─── SUBTEST 7: Aksi SKRINING — Validasi Kewajiban & Status Antrean (§13.1, §13.2, _Global/04.md §10.1, §10.2) ──
    await t.test("§13.1 & §13.2: Aksi Skrining memvalidasi kewajiban tahunan dan membedakan antrean aktif vs antrean selesai", async () => {
      // Skenario A: Antrean saat ini sudah SELESAI (pendaftaranDewasa sudah selesai)
      // Sesuai _Global/04.md §10.2, pembukaan form skrining ditolak jika status bukan DIPANGGIL / SEDANG_DIPERIKSA
      const validasiSelesai = await validasiAksiSkriningK3(wargaDewasa.id, pendaftaranDewasa.id);
      assert.strictEqual(validasiSelesai.hasPendingAnnualScreening, true);
      assert.strictEqual(
        validasiSelesai.canOpenForm,
        false,
        "canOpenForm harus false jika antrean tidak berstatus Dipanggil/Sedang Diperiksa"
      );
      assert.strictEqual(validasiSelesai.antreanId, null);

      // Skenario B: Terdapat antrean aktif hari ini berstatus DIPANGGIL di Meja Kluster 3
      const antreanAktif = await prisma.antrean.create({
        data: {
          nomor_antrean: 88,
          kategori: kategori_pelayanan_skrining.KLUSTER_3,
          tanggal_operasional: operationalDate,
          status: status_antrean.DIPANGGIL,
          riwayat_pendaftaran_id: pendaftaranDewasa.id,
        },
      });

      const validasiAktif = await validasiAksiSkriningK3(wargaDewasa.id, pendaftaranDewasa.id);
      assert.strictEqual(validasiAktif.hasPendingAnnualScreening, true);
      assert.strictEqual(
        validasiAktif.canOpenForm,
        true,
        "canOpenForm harus true jika antrean aktif berstatus DIPANGGIL"
      );
      assert.strictEqual(validasiAktif.antreanId, antreanAktif.id);
      assert.strictEqual(validasiAktif.statusAntrean, status_antrean.DIPANGGIL);

      // Skenario C: Ketika kewajiban tahunan diselesaikan, tombol Skrining hilang (hasPendingAnnualScreening = false)
      await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: pendaftaranDewasa.id,
          warga_id: wargaDewasa.id,
          tanggal_kunjungan: operationalDate,
          kategori_form_skrining: "Form Kesehatan Jiwa",
          payload_jawaban: { skor_srq: 2, rujukan_jiwa: false },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });

      const kewajibanSelesai = await cekKewajibanSkriningTahunanK3(wargaDewasa.id);
      assert.strictEqual(kewajibanSelesai.hasPendingAnnualScreening, false);
      assert.strictEqual(kewajibanSelesai.pendingForms.length, 0);

      const resTuntas = await getRiwayatSkriningK3({
        tab: "riwayat-hari-ini",
        search: wargaDewasa.nik,
      });
      assert.strictEqual(
        resTuntas.items[0]?.hasPendingAnnualScreening,
        false,
        "Tombol Skrining harus hilang setelah kewajiban diselesaikan"
      );
    });
  } finally {
    // Cleanup data test
    await prisma.hasil_skrining.deleteMany({
      where: { warga_id: { in: [wargaDewasa.id, wargaLansia.id] } },
    });
    await prisma.antrean.deleteMany({
      where: { riwayat_pendaftaran: { warga_id: { in: [wargaDewasa.id, wargaLansia.id] } } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { warga_id: { in: [wargaDewasa.id, wargaLansia.id] } },
    });
    await prisma.master_warga.deleteMany({
      where: { id: { in: [wargaDewasa.id, wargaLansia.id] } },
    });
  }
});
