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
import * as fs from "node:fs";
import * as path from "node:path";
import { verifyDatabaseSafety, TEST_DATABASE_NAME } from "./safety-sensor";
import {
  evaluasiIndikatorSection4AnakRemaja,
  evaluasiKesimpulanRujukanAnakRemaja,
} from "../src/lib/validations/k2-anak-remaja";

test("K2 Anak/Remaja: Penyesuaian Pengisian Manual Status Anemia & Konsistensi Sistem", async (t) => {
  // ─── Test 1: Verifikasi Statis Kode form-anak-remaja.tsx ───────────────────
  await t.test("1. Verifikasi kode form-anak-remaja.tsx memenuhi ketentuan pengisian manual anemia", () => {
    const filePath = path.resolve(
      process.cwd(),
      "src/components/forms/k2/form-anak-remaja.tsx"
    );
    const content = fs.readFileSync(filePath, "utf-8");

    // A. Pelepasan Otomatisasi Input Kadar Hb
    // Pastikan handleKadarHbChange tidak lagi memanggil setAnemia
    const handleHbRegex = /function handleKadarHbChange\s*\([^)]*\)\s*\{([\s\S]*?)\}/;
    const match = content.match(handleHbRegex);
    assert.ok(match, "Fungsi handleKadarHbChange harus ada di form-anak-remaja.tsx");
    const fnBody = match?.[1] ?? "";
    assert.equal(
      fnBody.includes("setAnemia"),
      false,
      "handleKadarHbChange TIDAK BOLEH memanggil setAnemia secara otomatis"
    );
    assert.ok(
      fnBody.includes("setKadarHb"),
      "handleKadarHbChange harus tetap memperbarui state kadarHb"
    );

    // B. Pengaktifan Pilihan Manual ChoiceChip Anemia
    // Pastikan tidak ada disabled={true} pada ChoiceChip Anemia
    assert.equal(
      content.includes('title="Diisi otomatis berdasarkan Kadar Hb"'),
      false,
      "Teks tooltip 'Diisi otomatis berdasarkan Kadar Hb' harus sudah dihilangkan"
    );

    // Pastikan ChoiceChip Anemia memiliki onToggle untuk setAnemia
    assert.ok(
      content.includes('setAnemia((prev) => (prev === chip ? null : chip))'),
      "ChoiceChip Anemia harus memiliki handler toggle interaktif (bisa pilih & deselect)"
    );

    // C. Pemeliharaan Logika Indikator Rujukan
    assert.ok(
      content.includes('const isSection4WajibRujuk = anemia === "Ya";'),
      "Indikator rujukan Section 4 wajib tetap reaktif terhadap pilihan anemia === 'Ya'"
    );

    // D. Konsistensi Payload
    assert.ok(
      content.includes("anemia: anemia,"),
      "Payload jawaban wajib mempertahankan field anemia"
    );

    console.log("✓ Test 1 Passed: Verifikasi statis form-anak-remaja.tsx berhasil.");
  });

  // ─── Test 2: Verifikasi Evaluasi Rujukan dengan Manual Anemia ───────────────
  await t.test("2. Evaluasi indikator rujukan Section 4 & kesimpulan rujukan", () => {
    // Skenario A: Anemia = "Ya" -> Wajib Rujuk terlepas dari kadar Hb
    const rujukanYa = evaluasiIndikatorSection4AnakRemaja({ anemia: "Ya" });
    assert.equal(rujukanYa, true, "Anemia 'Ya' harus memicu wajib rujuk");

    const evalYa = evaluasiKesimpulanRujukanAnakRemaja({
      anemia: "Ya",
      kadar_hb: 14.0, // Meskipun Hb normal di atas 12, kader memilih Ya
      home: "Ya",
      activity: "Ya",
      education: "Tidak",
      eating: "Tidak",
      drugs: "Tidak",
      sexuality: "Tidak",
      self_image: "Tidak",
      safety: "Tidak",
      batuk_terus_menerus: "Tidak",
      demam_lebih_2_minggu: "Tidak",
      bb_tidak_naik_turun_2_bulan: "Tidak",
      kontak_erat_tbc: "Tidak",
    });
    assert.equal(evalYa.kesimpulanRujukan, true, "Kesimpulan rujukan harus true jika Anemia 'Ya'");

    // Skenario B: Anemia = "Tidak" -> Tidak Wajib Rujuk dari Section 4
    const rujukanTidak = evaluasiIndikatorSection4AnakRemaja({ anemia: "Tidak" });
    assert.equal(rujukanTidak, false, "Anemia 'Tidak' tidak boleh memicu wajib rujuk");

    const evalTidak = evaluasiKesimpulanRujukanAnakRemaja({
      anemia: "Tidak",
      kadar_hb: 10.5, // Meskipun Hb rendah, jika kader memilih Tidak
      home: "Ya",
      activity: "Ya",
      education: "Tidak",
      eating: "Tidak",
      drugs: "Tidak",
      sexuality: "Tidak",
      self_image: "Tidak",
      safety: "Tidak",
      batuk_terus_menerus: "Tidak",
      demam_lebih_2_minggu: "Tidak",
      bb_tidak_naik_turun_2_bulan: "Tidak",
      kontak_erat_tbc: "Tidak",
    });
    assert.equal(evalTidak.kesimpulanRujukan, false, "Kesimpulan rujukan harus false jika Section lain normal");

    // Skenario C: Anemia = null (belum dipilih) -> Tidak memicu rujukan
    const rujukanNull = evaluasiIndikatorSection4AnakRemaja({ anemia: null });
    assert.equal(rujukanNull, false, "Anemia null tidak boleh memicu rujukan");

    console.log("✓ Test 2 Passed: Evaluasi indikator rujukan Section 4 bekerja sesuai aturan.");
  });

  // ─── Test 3: Verifikasi Logika Antrean & Rekapitulasi Laporan Tanpa Pembatasan Gender/Tahunan ───
  await t.test("3. Verifikasi kode backend queue.ts & laporan.ts tidak mengunci Section 4", () => {
    const queuePath = path.resolve(process.cwd(), "src/server/queue.ts");
    const queueContent = fs.readFileSync(queuePath, "utf-8");

    // Pastikan tidak ada query riwayat evaluasi Section 4 yang dibatasi hanya untuk gender Perempuan 10-17 tahun
    assert.equal(
      queueContent.includes('isAnakRemaja && normalizedJenisKelamin === "Perempuan"'),
      false,
      "Query riwayat evaluasi Section 4 di queue.ts TIDAK BOLEH membatasi gender Perempuan saja"
    );

    const laporanPath = path.resolve(process.cwd(), "src/server/laporan.ts");
    const laporanContent = fs.readFileSync(laporanPath, "utf-8");

    // Pastikan filter rekapitulasi perempuan mencakup format 'Perempuan'
    assert.ok(
      laporanContent.includes('item.row.jenis_kelamin_snapshot === "Perempuan"'),
      "Filter jenis kelamin perempuan di laporan.ts harus mencakup nilai 'Perempuan'"
    );

    // Pastikan pilihan Anemia 'Tidak' mengembalikan false pada anemiaCount agar tidak dihitung ganda
    assert.ok(
      laporanContent.includes('if (p.anemia === "Tidak") return false;'),
      "anemiaCount harus mengecualikan pilihan eksplisit anemia 'Tidak'"
    );

    console.log("✓ Test 3 Passed: Verifikasi backend queue.ts & laporan.ts berhasil.");
  });

  // ─── Test 4: Pengujian Database Laboratorium (sida_mukti_test) & Pembersihan Bersih ──
  await t.test("4. Pengujian simpan skrining 4 skenario (Anak L/P, Remaja L/P & multi-kunjungan) dan pembersihan bersih", async () => {
    verifyDatabaseSafety();
    assert.equal(
      process.env.DATABASE_URL?.includes(TEST_DATABASE_NAME),
      true,
      `DATABASE_URL wajib mengarah ke database laboratorium '${TEST_DATABASE_NAME}'`
    );

    const { default: prisma } = await import("../src/lib/prisma");
    const { createWarga } = await import("../src/server/warga");
    const { simpanHasilSkriningK2 } = await import("../src/server/skrining");

    // Bersihkan residu test sebelumnya jika ada
    const prefix = "Test Anak Remaja Manual Anemia";
    const residualWarga = await prisma.master_warga.findMany({
      where: { nama: { contains: prefix } },
      select: { id: true },
    });
    if (residualWarga.length > 0) {
      const ids = residualWarga.map((w) => w.id);
      await prisma.hasil_skrining.deleteMany({ where: { warga_id: { in: ids } } });
      await prisma.antrean.deleteMany({ where: { riwayat_pendaftaran: { warga_id: { in: ids } } } });
      await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: { in: ids } } });
      await prisma.riwayat_pendaftaran.deleteMany({ where: { warga_id: { in: ids } } });
      await prisma.snapshot_sasaran_bulanan.deleteMany({ where: { warga_id: { in: ids } } });
      await prisma.master_warga.deleteMany({ where: { id: { in: ids } } });
    }

    const timestamp = Date.now();
    const randSuffix = Math.floor(1000 + Math.random() * 8000);
    const createdWargaIds: number[] = [];
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);

    try {
      // ── Skenario 1: Anak Laki-laki (usia 7 tahun) ───────────────────────────
      const nik1 = `3201${String(timestamp).slice(-8)}${randSuffix}`;
      const warga1 = await createWarga({
        nik: nik1,
        nama: `${prefix} Anak L ${timestamp}`,
        jenis_kelamin: "Laki-laki",
        tanggal_lahir: "2019-03-10",
        no_kk: `3201010101${String(timestamp).slice(-6)}`,
        status_keluarga: "Anak",
        status_pernikahan: "Belum Kawin",
        rt_rw: "01/01",
        status_medis: null,
        status_keaktifan_warga: "Aktif",
      });
      createdWargaIds.push(warga1.id);

      const pendaftaran1 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: warga1.id,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: `B${String(Math.floor(Math.random() * 900) + 100)}`,
          sasaran_saat_daftar: "Anak/Remaja",
          status_antrean: "MENUNGGU",
          tanggal_pendaftaran: today,
          waktu_daftar: today,
        },
      });

      const payload1 = {
        usia: 7,
        waktu_ke_posyandu: todayStr,
        berat_badan: 22,
        tinggi_badan: 120,
        imt: 15.28,
        klasifikasi_imt: "Sangat Kurus (SK)",
        lingkar_perut: 52,
        sistole: 95,
        diastole: 65,
        tekanan_darah: "Normal (N)",
        gula_darah: "Normal (N)",
        kadar_hb: 10.5,
        anemia: "Ya", // MANUAL YA pada Anak Laki-laki
        batuk_terus_menerus: "Tidak",
        demam_lebih_2_minggu: "Tidak",
        bb_tidak_naik_turun_2_bulan: "Tidak",
        kontak_erat_tbc: "Tidak",
        home: "Ya",
        education: "Tidak",
        eating: "Tidak",
        activity: "Ya",
        drugs: "Tidak",
        sexuality: "Tidak",
        self_image: "Tidak",
        safety: "Tidak",
        edukasi: "Ya",
        keterangan_edukasi: "Tingkatkan konsumsi makanan tinggi zat besi.",
        rujuk: "Ya",
        keterangan_rujuk: "Rujuk ke faskes untuk penanganan anemia.",
      };

      const evalResult1 = evaluasiKesimpulanRujukanAnakRemaja(payload1);
      assert.equal(evalResult1.kesimpulanRujukan, true, "Anak Laki-laki dengan Anemia 'Ya' wajib rujuk");

      const result1 = await simpanHasilSkriningK2({
        payload_utama: {
          riwayat_pendaftaran_id: pendaftaran1.id,
          warga_id: warga1.id,
          tanggal_kunjungan: todayStr,
          kategori_form_skrining: "Form Anak/Remaja",
          payload_jawaban: payload1,
          kesimpulan_rujukan: evalResult1.kesimpulanRujukan,
          indikator_tbc_positif: evalResult1.indikatorTbcPositif,
        },
      });
      assert.equal(result1.baris_disimpan, 1, "Penyimpanan skrining Anak Laki-laki harus berhasil");

      const saved1 = await prisma.hasil_skrining.findFirst({
        where: { warga_id: warga1.id, kategori_form_skrining: "Form Anak/Remaja" },
      });
      assert.ok(saved1, "Hasil skrining Anak Laki-laki harus tersimpan di database");
      const pj1 = saved1.payload_jawaban as Record<string, any>;
      assert.equal(pj1.anemia, "Ya", "Anemia Anak Laki-laki harus tersimpan 'Ya'");
      assert.equal(saved1.kesimpulan_rujukan, true, "Kesimpulan rujukan Anak Laki-laki harus true");

      // ── Skenario 2: Anak Perempuan (usia 8 tahun) ─────────────────────────
      const nik2 = `3201${String(timestamp).slice(-8)}${randSuffix + 1}`;
      const warga2 = await createWarga({
        nik: nik2,
        nama: `${prefix} Anak P ${timestamp}`,
        jenis_kelamin: "Perempuan",
        tanggal_lahir: "2018-06-20",
        no_kk: `3201010101${String(timestamp).slice(-6)}`,
        status_keluarga: "Anak",
        status_pernikahan: "Belum Kawin",
        rt_rw: "01/01",
        status_medis: null,
        status_keaktifan_warga: "Aktif",
      });
      createdWargaIds.push(warga2.id);

      const pendaftaran2 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: warga2.id,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: `B${String(Math.floor(Math.random() * 900) + 100)}`,
          sasaran_saat_daftar: "Anak/Remaja",
          status_antrean: "MENUNGGU",
          tanggal_pendaftaran: today,
          waktu_daftar: today,
        },
      });

      const payload2 = {
        usia: 8,
        waktu_ke_posyandu: todayStr,
        berat_badan: 25,
        tinggi_badan: 125,
        imt: 16.0,
        klasifikasi_imt: "Kurus (K)",
        lingkar_perut: 55,
        sistole: 100,
        diastole: 65,
        tekanan_darah: "Normal (N)",
        gula_darah: "Normal (N)",
        kadar_hb: 12.5,
        anemia: "Tidak", // MANUAL TIDAK pada Anak Perempuan
        batuk_terus_menerus: "Tidak",
        demam_lebih_2_minggu: "Tidak",
        bb_tidak_naik_turun_2_bulan: "Tidak",
        kontak_erat_tbc: "Tidak",
        home: "Ya",
        education: "Tidak",
        eating: "Tidak",
        activity: "Ya",
        drugs: "Tidak",
        sexuality: "Tidak",
        self_image: "Tidak",
        safety: "Tidak",
        edukasi: "Ya",
        keterangan_edukasi: "Pertahankan nutrisi seimbang.",
        rujuk: "Tidak",
        keterangan_rujuk: "",
      };

      const evalResult2 = evaluasiKesimpulanRujukanAnakRemaja(payload2);
      assert.equal(evalResult2.kesimpulanRujukan, false);

      const result2 = await simpanHasilSkriningK2({
        payload_utama: {
          riwayat_pendaftaran_id: pendaftaran2.id,
          warga_id: warga2.id,
          tanggal_kunjungan: todayStr,
          kategori_form_skrining: "Form Anak/Remaja",
          payload_jawaban: payload2,
          kesimpulan_rujukan: evalResult2.kesimpulanRujukan,
          indikator_tbc_positif: evalResult2.indikatorTbcPositif,
        },
      });
      assert.equal(result2.baris_disimpan, 1, "Penyimpanan skrining Anak Perempuan harus berhasil");

      const saved2 = await prisma.hasil_skrining.findFirst({
        where: { warga_id: warga2.id, kategori_form_skrining: "Form Anak/Remaja" },
      });
      assert.ok(saved2);
      const pj2 = saved2.payload_jawaban as Record<string, any>;
      assert.equal(pj2.anemia, "Tidak");
      assert.equal(saved2.kesimpulan_rujukan, false);

      // ── Skenario 3: Remaja Laki-laki (usia 14 tahun) ───────────────────────
      const nik3 = `3201${String(timestamp).slice(-8)}${randSuffix + 2}`;
      const warga3 = await createWarga({
        nik: nik3,
        nama: `${prefix} Remaja L ${timestamp}`,
        jenis_kelamin: "Laki-laki",
        tanggal_lahir: "2012-08-14",
        no_kk: `3201010101${String(timestamp).slice(-6)}`,
        status_keluarga: "Anak",
        status_pernikahan: "Belum Kawin",
        rt_rw: "01/01",
        status_medis: null,
        status_keaktifan_warga: "Aktif",
      });
      createdWargaIds.push(warga3.id);

      const pendaftaran3 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: warga3.id,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: `B${String(Math.floor(Math.random() * 900) + 100)}`,
          sasaran_saat_daftar: "Anak/Remaja",
          status_antrean: "MENUNGGU",
          tanggal_pendaftaran: today,
          waktu_daftar: today,
        },
      });

      const payload3 = {
        usia: 14,
        waktu_ke_posyandu: todayStr,
        berat_badan: 48,
        tinggi_badan: 160,
        imt: 18.75,
        klasifikasi_imt: "Normal (N)",
        lingkar_perut: 66,
        sistole: 110,
        diastole: 70,
        tekanan_darah: "Normal (N)",
        gula_darah: "Normal (N)",
        kadar_hb: 11.2,
        anemia: "Ya", // MANUAL YA pada Remaja Laki-laki
        batuk_terus_menerus: "Tidak",
        demam_lebih_2_minggu: "Tidak",
        bb_tidak_naik_turun_2_bulan: "Tidak",
        kontak_erat_tbc: "Tidak",
        home: "Ya",
        education: "Tidak",
        eating: "Tidak",
        activity: "Ya",
        drugs: "Tidak",
        sexuality: "Tidak",
        self_image: "Tidak",
        safety: "Tidak",
        edukasi: "Ya",
        keterangan_edukasi: "Edukasi gizi dan suplementasi.",
        rujuk: "Ya",
        keterangan_rujuk: "Rujuk untuk tatalaksana anemia.",
      };

      const evalResult3 = evaluasiKesimpulanRujukanAnakRemaja(payload3);
      assert.equal(evalResult3.kesimpulanRujukan, true);

      const result3 = await simpanHasilSkriningK2({
        payload_utama: {
          riwayat_pendaftaran_id: pendaftaran3.id,
          warga_id: warga3.id,
          tanggal_kunjungan: todayStr,
          kategori_form_skrining: "Form Anak/Remaja",
          payload_jawaban: payload3,
          kesimpulan_rujukan: evalResult3.kesimpulanRujukan,
          indikator_tbc_positif: evalResult3.indikatorTbcPositif,
        },
      });
      assert.equal(result3.baris_disimpan, 1, "Penyimpanan skrining Remaja Laki-laki harus berhasil");

      const saved3 = await prisma.hasil_skrining.findFirst({
        where: { warga_id: warga3.id, kategori_form_skrining: "Form Anak/Remaja" },
      });
      assert.ok(saved3);
      const pj3 = saved3.payload_jawaban as Record<string, any>;
      assert.equal(pj3.anemia, "Ya");
      assert.equal(saved3.kesimpulan_rujukan, true);

      // ── Skenario 4: Remaja Perempuan (usia 16 tahun) — Uji Pengisian Multi-Kunjungan (Tanpa Limit 1 Tahun) ──
      const nik4 = `3201${String(timestamp).slice(-8)}${randSuffix + 3}`;
      const warga4 = await createWarga({
        nik: nik4,
        nama: `${prefix} Remaja P ${timestamp}`,
        jenis_kelamin: "Perempuan",
        tanggal_lahir: "2010-04-12",
        no_kk: `3201010101${String(timestamp).slice(-6)}`,
        status_keluarga: "Anak",
        status_pernikahan: "Belum Kawin",
        rt_rw: "01/01",
        status_medis: null,
        status_keaktifan_warga: "Aktif",
      });
      createdWargaIds.push(warga4.id);

      // Kunjungan 1 (Bulan ini): Hb 13.0, Anemia: "Tidak"
      const pendaftaran4a = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: warga4.id,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: `B${String(Math.floor(Math.random() * 900) + 100)}`,
          sasaran_saat_daftar: "Anak/Remaja",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: today,
          waktu_daftar: today,
        },
      });

      const payload4a = {
        usia: 16,
        waktu_ke_posyandu: todayStr,
        berat_badan: 52,
        tinggi_badan: 162,
        imt: 19.81,
        klasifikasi_imt: "Normal (N)",
        lingkar_perut: 68,
        sistole: 115,
        diastole: 75,
        tekanan_darah: "Normal (N)",
        gula_darah: "Normal (N)",
        kadar_hb: 13.0,
        anemia: "Tidak",
        batuk_terus_menerus: "Tidak",
        demam_lebih_2_minggu: "Tidak",
        bb_tidak_naik_turun_2_bulan: "Tidak",
        kontak_erat_tbc: "Tidak",
        home: "Ya",
        education: "Tidak",
        eating: "Tidak",
        activity: "Ya",
        drugs: "Tidak",
        sexuality: "Tidak",
        self_image: "Tidak",
        safety: "Tidak",
        edukasi: "Ya",
        keterangan_edukasi: "Gaya hidup sehat.",
        rujuk: "Tidak",
        keterangan_rujuk: "",
      };

      const result4a = await simpanHasilSkriningK2({
        payload_utama: {
          riwayat_pendaftaran_id: pendaftaran4a.id,
          warga_id: warga4.id,
          tanggal_kunjungan: todayStr,
          kategori_form_skrining: "Form Anak/Remaja",
          payload_jawaban: payload4a,
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });
      assert.equal(result4a.baris_disimpan, 1);

      // Kunjungan 2 (Bulan/Kunjungan berikutnya di tahun yang sama):
      // Kader DAPAT menginputkan Section 4 kembali tanpa terkunci (Hb 10.2, Anemia: "Ya")
      const nextMonthDate = new Date(today);
      nextMonthDate.setMonth(nextMonthDate.getMonth() + 1);
      const nextMonthDateStr = nextMonthDate.toISOString().slice(0, 10);

      const pendaftaran4b = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: warga4.id,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: `B${String(Math.floor(Math.random() * 900) + 100)}`,
          sasaran_saat_daftar: "Anak/Remaja",
          status_antrean: "MENUNGGU",
          tanggal_pendaftaran: nextMonthDate,
          waktu_daftar: nextMonthDate,
        },
      });

      const payload4b = {
        ...payload4a,
        waktu_ke_posyandu: nextMonthDateStr,
        kadar_hb: 10.2,
        anemia: "Ya", // DIINPUT ULANG PADA KUNJUNGAN BERIKUTNYA DI TAHUN YANG SAMA
        rujuk: "Ya",
        keterangan_rujuk: "Rujuk ke faskes untuk tatalaksana anemia.",
      };

      const evalResult4b = evaluasiKesimpulanRujukanAnakRemaja(payload4b);
      assert.equal(evalResult4b.kesimpulanRujukan, true);

      const result4b = await simpanHasilSkriningK2({
        payload_utama: {
          riwayat_pendaftaran_id: pendaftaran4b.id,
          warga_id: warga4.id,
          tanggal_kunjungan: nextMonthDateStr,
          kategori_form_skrining: "Form Anak/Remaja",
          payload_jawaban: payload4b,
          kesimpulan_rujukan: evalResult4b.kesimpulanRujukan,
          indikator_tbc_positif: evalResult4b.indikatorTbcPositif,
        },
      });
      assert.equal(result4b.baris_disimpan, 1, "Penyimpanan kunjungan ke-2 di tahun yang sama harus berhasil");

      const saved4 = await prisma.hasil_skrining.findMany({
        where: { warga_id: warga4.id, kategori_form_skrining: "Form Anak/Remaja" },
        orderBy: { tanggal_kunjungan: "asc" },
      });
      assert.equal(saved4.length, 2, "Kedua catatan kunjungan harus tersimpan tanpa terhambat batas 1 tahun");
      assert.equal((saved4[0]?.payload_jawaban as Record<string, any>).anemia, "Tidak");
      assert.equal((saved4[1]?.payload_jawaban as Record<string, any>).anemia, "Ya");
      assert.equal(saved4[1]?.kesimpulan_rujukan, true);

      console.log("✓ Test 4 Passed: 4 Skenario (Anak L/P, Remaja L/P & multi-kunjungan) berhasil tersimpan.");
    } finally {
      // Pembersihan Bersih Semua Data Uji
      if (createdWargaIds.length > 0) {
        await prisma.hasil_skrining.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.antrean.deleteMany({ where: { riwayat_pendaftaran: { warga_id: { in: createdWargaIds } } } });
        await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.riwayat_pendaftaran.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.snapshot_sasaran_bulanan.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.master_warga.deleteMany({ where: { id: { in: createdWargaIds } } });
      }

      const remaining = await prisma.master_warga.count({
        where: { nama: { contains: prefix } },
      });
      assert.equal(remaining, 0, "Semua data uji sementara wajib dibersihkan secara tuntas");
      console.log("✓ Cleanup Verified: Seluruh data uji telah dibersihkan tanpa sisa.");
    }
  });
});
