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

test("K2 Anak/Remaja: Penyesuaian Bagian Identitas (Nama Ibu, Nama Ayah, Penghapusan Field Usia, Penataan Grid)", async (t) => {
  const gatePath = path.resolve(process.cwd(), "src/components/forms/queue-screening-gate.tsx");
  const formPath = path.resolve(process.cwd(), "src/components/forms/k2/form-anak-remaja.tsx");
  const gateContent = fs.readFileSync(gatePath, "utf-8");
  const formContent = fs.readFileSync(formPath, "utf-8");

  // ─── Test 1: Verifikasi queue-screening-gate.tsx ───────────────────────────
  await t.test("1. Verifikasi queue-screening-gate.tsx meneruskan namaIbu dan namaAyah", () => {
    // Pastikan FormAnakRemaja dipanggil dengan prop namaIbu dan namaAyah
    const formAnakRemajaBlockRegex = /<FormAnakRemaja[\s\S]*?\/>/;
    const match = gateContent.match(formAnakRemajaBlockRegex);
    assert.ok(match, "Komponen FormAnakRemaja harus dirender di queue-screening-gate.tsx");
    assert.ok(
      match[0].includes("namaIbu={identity.namaIbu}"),
      "FormAnakRemaja harus menerima prop namaIbu={identity.namaIbu}"
    );
    assert.ok(
      match[0].includes("namaAyah={identity.namaAyah}"),
      "FormAnakRemaja harus menerima prop namaAyah={identity.namaAyah}"
    );
    console.log("✓ Test 1 Passed: queue-screening-gate.tsx berhasil meneruskan data namaIbu dan namaAyah.");
  });

  // ─── Test 2: Verifikasi form-anak-remaja.tsx ───────────────────────────────
  await t.test("2. Verifikasi deklarasi props, state, dan payload form-anak-remaja.tsx", () => {
    // A. Deklarasi Props
    assert.ok(
      formContent.includes("namaIbu?: string | null;"),
      "Props FormAnakRemaja harus mendeklarasikan namaIbu"
    );
    assert.ok(
      formContent.includes("namaAyah?: string | null;"),
      "Props FormAnakRemaja harus mendeklarasikan namaAyah"
    );
    assert.ok(
      formContent.includes("namaIbu: initialNamaIbu = null,"),
      "FormAnakRemaja harus menerima initialNamaIbu dengan default null"
    );
    assert.ok(
      formContent.includes("namaAyah: initialNamaAyah = null,"),
      "FormAnakRemaja harus menerima initialNamaAyah dengan default null"
    );

    // B. State dan Editabilitas
    assert.ok(
      formContent.includes("const isNamaIbuEditable = !initialNamaIbu;"),
      "isNamaIbuEditable harus true jika initialNamaIbu falsy (kosong/null)"
    );
    assert.ok(
      formContent.includes("const isNamaAyahEditable = !initialNamaAyah;"),
      "isNamaAyahEditable harus true jika initialNamaAyah falsy (kosong/null)"
    );
    assert.ok(
      formContent.includes("setNamaIbuDraft"),
      "State namaIbuDraft harus memiliki setter"
    );
    assert.ok(
      formContent.includes("setNamaAyahDraft"),
      "State namaAyahDraft harus memiliki setter"
    );

    // C. Sinkronisasi Payload Jawaban
    assert.ok(
      formContent.includes("nama_ibu: namaIbuDraft || null,"),
      "Payload answers wajib memuat nama_ibu"
    );
    assert.ok(
      formContent.includes("nama_ayah: namaAyahDraft || null,"),
      "Payload answers wajib memuat nama_ayah"
    );
    assert.ok(
      formContent.includes("usia,"),
      "Payload answers harus tetap mempertahankan usia untuk konsistensi backend"
    );

    console.log("✓ Test 2 Passed: Deklarasi props, state, dan payload answers valid.");
  });

  // ─── Test 3: Verifikasi Tata Letak UI Identitas (Grid 4x2 dan Penghapusan Usia) ───
  await t.test("3. Verifikasi tata letak UI Identitas (Penghapusan Usia, Grid 4x2 simetris)", () => {
    // A. Penghapusan elemen visual Usia
    assert.equal(
      formContent.includes('id="identitas-ar-usia"'),
      false,
      'Field identitas-ar-usia HARUS DIHAPUS dari kartu Identitas UI'
    );

    // B. Elemen Baru: Nama Ibu dan Nama Ayah
    assert.ok(
      formContent.includes('id="identitas-ar-nama-ibu"'),
      'Input field identitas-ar-nama-ibu harus ada'
    );
    assert.ok(
      formContent.includes('id="identitas-ar-nama-ayah"'),
      'Input field identitas-ar-nama-ayah harus ada'
    );

    // C. Urutan Grid Simetris 4x2
    const identitasSectionRegex = /<FormSection title="Identitas">([\s\S]*?)<\/FormSection>/;
    const identitasMatch = formContent.match(identitasSectionRegex);
    assert.ok(identitasMatch, "FormSection title='Identitas' harus ditemukan");
    const identitasText = identitasMatch?.[1] ?? "";

    const posNama = identitasText.indexOf('id="identitas-ar-nama"');
    const posKelamin = identitasText.indexOf('id="identitas-ar-jenis-kelamin"');
    const posNik = identitasText.indexOf('id="identitas-ar-nik"');
    const posTanggalLahir = identitasText.indexOf('id="identitas-ar-tanggal-lahir"');
    const posNoHp = identitasText.indexOf('id="identitas-ar-no-hp"');
    const posRtRw = identitasText.indexOf('id="identitas-ar-rt-rw"');
    const posNamaIbu = identitasText.indexOf('id="identitas-ar-nama-ibu"');
    const posNamaAyah = identitasText.indexOf('id="identitas-ar-nama-ayah"');

    // Baris 1: Nama (kiri) | Jenis Kelamin (kanan)
    assert.ok(posNama < posKelamin, "Baris 1: Nama harus sebelum Jenis Kelamin");
    // Baris 2: NIK (kiri) | Tanggal Lahir (kanan)
    assert.ok(posKelamin < posNik, "Baris 2: Jenis Kelamin harus sebelum NIK");
    assert.ok(posNik < posTanggalLahir, "Baris 2: NIK harus sebelum Tanggal Lahir");
    // Baris 3: No. HP (kiri) | RT/RW (kanan)
    assert.ok(posTanggalLahir < posNoHp, "Baris 3: Tanggal Lahir harus sebelum No. HP");
    assert.ok(posNoHp < posRtRw, "Baris 3: No. HP harus di kiri sebelum RT/RW di kanan");
    // Baris 4: Nama Ibu (kiri) | Nama Ayah (kanan)
    assert.ok(posRtRw < posNamaIbu, "Baris 4: RT/RW harus sebelum Nama Ibu");
    assert.ok(posNamaIbu < posNamaAyah, "Baris 4: Nama Ibu harus di kiri sebelum Nama Ayah di kanan");

    console.log("✓ Test 3 Passed: Grid 4x2 simetris dan penghapusan elemen Usia terverifikasi.");
  });

  // ─── Test 4: Pengujian Database Uji (sida_mukti_test) & Pembersihan Bersih ────
  await t.test("4. Pengujian simpan skrining dengan Nama Ibu & Nama Ayah pada database uji", async () => {
    verifyDatabaseSafety();
    assert.equal(
      process.env.DATABASE_URL?.includes(TEST_DATABASE_NAME),
      true,
      `DATABASE_URL wajib mengarah ke database laboratorium '${TEST_DATABASE_NAME}'`
    );

    const { default: prisma } = await import("../src/lib/prisma");
    const { createWarga } = await import("../src/server/warga");
    const { simpanHasilSkriningK2 } = await import("../src/server/skrining");

    const prefix = "Test Anak Remaja Identitas";
    // Bersihkan data lama jika ada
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
    const createdWargaIds: number[] = [];

    try {
      // 1. Buat Warga Anak/Remaja Uji (13 tahun) dengan nama_ibu dan nama_ayah awal
      const nikTest = `3201${String(timestamp).slice(-11)}2`;
      const wargaTest = await createWarga({
        nik: nikTest,
        nama: `${prefix} ${timestamp}`,
        jenis_kelamin: "Laki-laki",
        tanggal_lahir: "2013-08-20",
        nama_ibu: "Ibu Siti Aminah",
        nama_ayah: "Bapak Ahmad Dahlan",
        no_kk: `3201010101${String(timestamp).slice(-6)}`,
        status_keluarga: "Anak",
        status_pernikahan: "Belum Kawin",
        rt_rw: "02/02",
        status_medis: null,
        status_keaktifan_warga: "Aktif",
      });
      createdWargaIds.push(wargaTest.id);

      // Pastikan data master_warga tersimpan benar
      assert.equal(wargaTest.nama_ibu, "Ibu Siti Aminah");
      assert.equal(wargaTest.nama_ayah, "Bapak Ahmad Dahlan");

      // Buat pendaftaran
      const today = new Date();
      const todayStr = today.toISOString().slice(0, 10);
      const pendaftaran = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaTest.id,
          rt_rw_saat_daftar: "02/02",
          nomor_antrean: `B${String(Math.floor(Math.random() * 900) + 100)}`,
          sasaran_saat_daftar: "Anak/Remaja",
          status_antrean: "MENUNGGU",
          tanggal_pendaftaran: today,
          waktu_daftar: today,
        },
      });

      // 2. Simpan Skrining K2 Anak/Remaja menyertakan nama_ibu & nama_ayah di payload jawaban
      const payloadJawaban = {
        nama_ibu: "Ibu Siti Aminah",
        nama_ayah: "Bapak Ahmad Dahlan",
        no_hp: "081234567890",
        usia: 13,
        waktu_ke_posyandu: todayStr,
        berat_badan: 40,
        tinggi_badan: 150,
        imt: 17.78,
        klasifikasi_imt: "Kurus (K)",
        lingkar_perut: 60,
        sistole: 105,
        diastole: 65,
        tekanan_darah: "Normal (N)",
        gula_darah: null,
        kadar_hb: 12.5,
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
        keterangan_edukasi: "Edukasi gizi seimbang untuk remaja",
        rujuk: "Tidak",
        keterangan_rujuk: null,
      };

      const result = await simpanHasilSkriningK2({
        payload_utama: {
          riwayat_pendaftaran_id: pendaftaran.id,
          warga_id: wargaTest.id,
          tanggal_kunjungan: todayStr,
          kategori_form_skrining: "Form Anak/Remaja",
          payload_jawaban: payloadJawaban,
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: null,
        },
        usia_frontend: 13,
        sudah_terisi_kj_tahun_ini: true,
        payload_kesehatan_jiwa: null,
      });

      assert.ok(result, "Hasil skrining harus berhasil disimpan");

      // 3. Verifikasi data tersimpan di hasil_skrining
      const savedSkrining = await prisma.hasil_skrining.findFirst({
        where: {
          warga_id: wargaTest.id,
          kategori_form_skrining: "Form Anak/Remaja",
        },
      });
      assert.ok(savedSkrining, "Data hasil_skrining harus ditemukan");
      const savedPayload = savedSkrining.payload_jawaban as Record<string, unknown>;
      assert.equal(savedPayload.nama_ibu, "Ibu Siti Aminah", "Payload nama_ibu harus tersimpan dengan benar");
      assert.equal(savedPayload.nama_ayah, "Bapak Ahmad Dahlan", "Payload nama_ayah harus tersimpan dengan benar");
      assert.equal(savedPayload.usia, 13, "Payload usia harus tetap tersimpan");

      console.log("✓ Test 4 Passed: Skrining K2 berhasil disimpan dan memuat nama_ibu & nama_ayah.");
    } finally {
      // 4. Pembersihan Data Uji secara TUNTAS (Teardown)
      if (createdWargaIds.length > 0) {
        await prisma.hasil_skrining.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.antrean.deleteMany({ where: { riwayat_pendaftaran: { warga_id: { in: createdWargaIds } } } });
        await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.riwayat_pendaftaran.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.snapshot_sasaran_bulanan.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.master_warga.deleteMany({ where: { id: { in: createdWargaIds } } });
      }

      // Verifikasi pembersihan
      const countAfter = await prisma.master_warga.count({
        where: { nama: { contains: prefix } },
      });
      assert.equal(countAfter, 0, "Data uji harus bersih tuntas tanpa sisa");
      console.log("✓ Cleanup Verified: Seluruh data uji telah dibersihkan tanpa sisa.");
    }
  });
});

