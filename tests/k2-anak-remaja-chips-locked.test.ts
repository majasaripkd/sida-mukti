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

test("K2 Anak/Remaja: Penyelarasan Pilihan Terkunci (Locked Chips) Riwayat Keluarga & Perilaku Berisiko", async (t) => {
  const formPath = path.resolve(process.cwd(), "src/components/forms/k2/form-anak-remaja.tsx");
  const formContent = fs.readFileSync(formPath, "utf-8");

  // ─── Test 1: Verifikasi Penghapusan Fallback Statis & Kehadiran Seluruh Opsi Chips ───
  await t.test("1. Verifikasi komponen LockedChipDisplay dan fallback 'Tidak ada yang dipilih' telah dihapus", () => {
    assert.equal(
      formContent.includes("function LockedChipDisplay"),
      false,
      "Komponen LockedChipDisplay harus sudah dihapus dari form-anak-remaja.tsx"
    );
    assert.equal(
      formContent.includes("<LockedChipDisplay"),
      false,
      "Tidak boleh ada pemanggilan <LockedChipDisplay di form-anak-remaja.tsx"
    );
    assert.equal(
      formContent.includes("Tidak ada yang dipilih."),
      false,
      "Teks fallback 'Tidak ada yang dipilih.' tidak boleh ada di form-anak-remaja.tsx"
    );
    console.log("✓ Test 1 Passed: LockedChipDisplay dan fallback statis berhasil dihilangkan.");
  });

  // ─── Test 2: Verifikasi Icon Gembok (LockIcon) dan Impor Lucide ───────────────
  await t.test("2. Verifikasi icon gembok (LockIcon) muncul di sebelah judul saat terkunci", () => {
    assert.ok(
      formContent.includes('import { Lock } from "lucide-react";') ||
      formContent.includes("import { Lock,") ||
      formContent.includes(", Lock }") ||
      formContent.includes(", Lock,"),
      "Lock icon wajib diimpor dari lucide-react"
    );
    assert.ok(
      formContent.includes("function LockIcon()"),
      "Komponen LockIcon wajib dideklarasikan"
    );

    // Verifikasi LockIcon dirender di sebelah label saat isLocked === true
    const riwayatKeluargaSectionRegex = /Riwayat Keluarga \(Penyakit\)[\s\S]*?\{isLocked && <LockIcon \/>\}/;
    assert.ok(
      riwayatKeluargaSectionRegex.test(formContent),
      "Bagian Riwayat Keluarga (Penyakit) wajib menampilkan {isLocked && <LockIcon />}"
    );

    const perilakuBerisikoSectionRegex = /Perilaku Berisiko Diri Sendiri[\s\S]*?\{isLocked && <LockIcon \/>\}/;
    assert.ok(
      perilakuBerisikoSectionRegex.test(formContent),
      "Bagian Perilaku Berisiko Diri Sendiri wajib menampilkan {isLocked && <LockIcon />}"
    );

    console.log("✓ Test 2 Passed: Icon gembok (LockIcon) terpasang di sebelah label saat isLocked.");
  });

  // ─── Test 3: Verifikasi LockedChoiceTooltip & Interaktivitas Hover/Focus/Touch ─
  await t.test("3. Verifikasi LockedChoiceTooltip membungkus seluruh chip dengan tooltip interaktif", () => {
    assert.ok(
      formContent.includes("function LockedChoiceTooltip"),
      "Komponen LockedChoiceTooltip wajib dideklarasikan"
    );

    // Verifikasi pesan tooltip
    assert.ok(
      formContent.includes("Diisi pada kunjungan pertama. Klik Edit Riwayat untuk mengubah."),
      "Pesan tooltip wajib: 'Diisi pada kunjungan pertama. Klik Edit Riwayat untuk mengubah.'"
    );

    // Verifikasi aksesibilitas role='tooltip'
    assert.ok(
      formContent.includes('role="tooltip"'),
      "Komponen tooltip harus memiliki role='tooltip'"
    );

    // Verifikasi interaktivitas hover, focus, dan touch
    assert.ok(
      formContent.includes("onMouseEnter="),
      "Mendukung onMouseEnter untuk hover kursor desktop"
    );
    assert.ok(
      formContent.includes("onMouseLeave="),
      "Mendukung onMouseLeave untuk menutup tooltip saat mouse pergi"
    );
    assert.ok(
      formContent.includes("onFocus="),
      "Mendukung onFocus untuk aksesibilitas keyboard navigation"
    );
    assert.ok(
      formContent.includes("onBlur="),
      "Mendukung onBlur untuk aksesibilitas keyboard navigation"
    );
    assert.ok(
      formContent.includes("onTouchStart="),
      "Mendukung onTouchStart untuk layar sentuh / mobile device"
    );

    // Verifikasi ChoiceChip dibungkus LockedChoiceTooltip
    const riwayatKeluargaWrapRegex = /<LockedChoiceTooltip key=\{option\} isLocked=\{isLocked\}>\s*<ChoiceChip[\s\S]*?selected=\{displayedRiwayatKeluarga\.includes\(option\)\}[\s\S]*?disabled=\{isLocked\}/;
    assert.ok(
      riwayatKeluargaWrapRegex.test(formContent),
      "Setiap ChoiceChip Riwayat Keluarga wajib dibungkus LockedChoiceTooltip dengan prop disabled={isLocked}"
    );

    const perilakuBerisikoWrapRegex = /<LockedChoiceTooltip key=\{option\} isLocked=\{isLocked\}>\s*<ChoiceChip[\s\S]*?selected=\{displayedPerilakuBerisiko\.includes\(option\)\}[\s\S]*?disabled=\{isLocked\}/;
    assert.ok(
      perilakuBerisikoWrapRegex.test(formContent),
      "Setiap ChoiceChip Perilaku Berisiko wajib dibungkus LockedChoiceTooltip dengan prop disabled={isLocked}"
    );

    console.log("✓ Test 3 Passed: LockedChoiceTooltip membungkus setiap chip secara interaktif.");
  });

  // ─── Test 4: Verifikasi Proteksi Aksi Toggle saat Terkunci ────────────────────
  await t.test("4. Verifikasi fungsi toggleRiwayatKeluarga dan togglePerilakuBerisiko terlindungi saat locked", () => {
    assert.ok(
      formContent.includes("function toggleRiwayatKeluarga(option: RiwayatKeluargaPenyakitOption) {\n    if (isLocked) return;"),
      "toggleRiwayatKeluarga wajib memiliki guard if (isLocked) return;"
    );
    assert.ok(
      formContent.includes("function togglePerilakuBerisiko(option: PerilakuBerisikoOption) {\n    if (isLocked) return;"),
      "togglePerilakuBerisiko wajib memiliki guard if (isLocked) return;"
    );
    assert.ok(
      formContent.includes("editLabel=\"Edit Riwayat\"") &&
      formContent.includes("saveLabel=\"Simpan Riwayat\""),
      "Form Anak/Remaja wajib memiliki tombol dinamis Edit Riwayat / Simpan Riwayat"
    );
    console.log("✓ Test 4 Passed: Guard if (isLocked) return; dan tombol Edit Riwayat terpasang.");
  });

  // ─── Test 5: Pengujian Database Laboratorium (Kunjungan 1 & Kunjungan 2 Terkunci) ────
  await t.test("5. Pengujian integritas data skrining kunjungan 1 & kunjungan 2 pada database uji", async () => {
    verifyDatabaseSafety();
    assert.equal(
      process.env.DATABASE_URL?.includes(TEST_DATABASE_NAME),
      true,
      `DATABASE_URL wajib mengarah ke database laboratorium '${TEST_DATABASE_NAME}'`
    );

    const { default: prisma } = await import("../src/lib/prisma");
    const { createWarga } = await import("../src/server/warga");
    const { simpanHasilSkriningK2 } = await import("../src/server/skrining");

    const prefix = "Test K2 Locked Chips";
    const timestamp = Date.now();
    const createdWargaIds: number[] = [];

    // Bersihkan residu lama jika ada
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

    try {
      // 1. Buat Warga Anak/Remaja Uji (14 tahun)
      const nikTest = `3202${String(timestamp).slice(-11)}1`;
      const wargaTest = await createWarga({
        nik: nikTest,
        nama: `${prefix} ${timestamp}`,
        jenis_kelamin: "Laki-laki",
        tanggal_lahir: "2012-05-10",
        nama_ibu: "Ibu Rahayu",
        nama_ayah: "Bapak Sutrisno",
        no_kk: `3202010101${String(timestamp).slice(-6)}`,
        status_keluarga: "Anak",
        status_pernikahan: "Belum Kawin",
        rt_rw: "03/01",
        status_medis: null,
        status_keaktifan_warga: "Aktif",
      });
      createdWargaIds.push(wargaTest.id);

      const dateKunjungan1 = new Date("2026-10-10T08:00:00Z");
      const dateKunjungan1Str = "2026-10-10";
      const dateKunjungan2 = new Date("2026-11-10T08:00:00Z");
      const dateKunjungan2Str = "2026-11-10";

      // 2. Kunjungan Pertama: Pendaftaran & Skrining K2
      const reg1 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaTest.id,
          rt_rw_saat_daftar: "03/01",
          nomor_antrean: `B${String(Math.floor(Math.random() * 900) + 100)}`,
          sasaran_saat_daftar: "Anak/Remaja",
          status_antrean: "MENUNGGU",
          tanggal_pendaftaran: dateKunjungan1,
          waktu_daftar: dateKunjungan1,
        },
      });

      const selectedRiwayatKeluarga = ["Hipertensi", "Asma"];
      const selectedPerilakuBerisiko = ["Merokok atau terpapar asap rokok (perokok pasif)"];

      const payloadKunjungan1 = {
        answers: {
          nama_ibu: "Ibu Rahayu",
          nama_ayah: "Bapak Sutrisno",
          no_hp: "081234567890",
          riwayat_keluarga_penyakit: selectedRiwayatKeluarga,
          perilaku_berisiko_diri_sendiri: selectedPerilakuBerisiko,
          usia: 14,
          waktu_ke_posyandu: dateKunjungan1Str,
          berat_badan: 45,
          tinggi_badan: 155,
          imt: 18.73,
          klasifikasi_imt: "Normal (N)",
          lingkar_perut: 65,
          sistole: 110,
          diastole: 70,
          tekanan_darah: "Normal (N)",
          gula_darah: null,
          kadar_hb: 13.5,
          anemia: "Tidak",
          batuk_terus_menerus: "Tidak",
          demam_lebih_2_minggu: "Tidak",
          bb_tidak_naik_turun_2_bulan: "Tidak",
          kontak_erat_tbc: "Tidak",
          home: "Baik",
          education: "Baik",
          eating: "Baik",
          activity: "Baik",
          drugs: "Tidak",
          sexuality: "Tidak",
          self_image: "Baik",
          safety: "Aman",
          edukasi: "Ya",
          keterangan_edukasi: "Edukasi gizi seimbang",
          rujuk: "Tidak",
          keterangan_rujuk: null,
        },
        kesimpulanRujukan: "Tidak Perlu Dirujuk",
        indikatorTbcPositif: false,
      };

      const resKunjungan1 = await simpanHasilSkriningK2({
        payload_utama: {
          riwayat_pendaftaran_id: reg1.id,
          warga_id: wargaTest.id,
          tanggal_kunjungan: dateKunjungan1Str,
          kategori_form_skrining: "Form Anak/Remaja",
          payload_jawaban: payloadKunjungan1.answers,
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: null,
        },
        usia_frontend: 14,
        sudah_terisi_kj_tahun_ini: true,
        payload_kesehatan_jiwa: null,
      });

      assert.ok(resKunjungan1, "Skrining kunjungan 1 harus berhasil disimpan");

      // Verifikasi DB kunjungan 1
      const skrining1InDb = await prisma.hasil_skrining.findFirst({
        where: {
          warga_id: wargaTest.id,
          riwayat_pendaftaran_id: reg1.id,
        },
      });
      assert.ok(skrining1InDb, "Record skrining kunjungan 1 harus ada di database");
      const savedAnswers1 = skrining1InDb.payload_jawaban as Record<string, any>;
      assert.deepEqual(savedAnswers1.riwayat_keluarga_penyakit, selectedRiwayatKeluarga);
      assert.deepEqual(savedAnswers1.perilaku_berisiko_diri_sendiri, selectedPerilakuBerisiko);

      // 3. Kunjungan Kedua: Pendaftaran & Skrining K2 (Kondisi Terkunci / isLocked === true)
      const reg2 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaTest.id,
          rt_rw_saat_daftar: "03/01",
          nomor_antrean: `B${String(Math.floor(Math.random() * 900) + 100)}`,
          sasaran_saat_daftar: "Anak/Remaja",
          status_antrean: "MENUNGGU",
          tanggal_pendaftaran: dateKunjungan2,
          waktu_daftar: dateKunjungan2,
        },
      });

      // Pada kunjungan 2, data riwayat diambil dari kunjungan 1 (locked)
      // Form menyertakan displayedRiwayatKeluarga & displayedPerilakuBerisiko yang mempertahankan data lama
      const payloadKunjungan2 = {
        answers: {
          ...payloadKunjungan1.answers,
          waktu_ke_posyandu: dateKunjungan2Str,
          riwayat_keluarga_penyakit: savedAnswers1.riwayat_keluarga_penyakit,
          perilaku_berisiko_diri_sendiri: savedAnswers1.perilaku_berisiko_diri_sendiri,
          berat_badan: 46, // BB bertambah di kunjungan 2
          tinggi_badan: 156,
          imt: 18.9,
        },
        kesimpulanRujukan: "Tidak Perlu Dirujuk",
        indikatorTbcPositif: false,
      };

      const resKunjungan2 = await simpanHasilSkriningK2({
        payload_utama: {
          riwayat_pendaftaran_id: reg2.id,
          warga_id: wargaTest.id,
          tanggal_kunjungan: dateKunjungan2Str,
          kategori_form_skrining: "Form Anak/Remaja",
          payload_jawaban: payloadKunjungan2.answers,
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: null,
        },
        usia_frontend: 14,
        sudah_terisi_kj_tahun_ini: true,
        payload_kesehatan_jiwa: null,
      });

      assert.ok(resKunjungan2, "Skrining kunjungan 2 harus berhasil disimpan");

      const skrining2InDb = await prisma.hasil_skrining.findFirst({
        where: {
          warga_id: wargaTest.id,
          riwayat_pendaftaran_id: reg2.id,
        },
      });
      assert.ok(skrining2InDb, "Record skrining kunjungan 2 harus ada di database");
      const savedAnswers2 = skrining2InDb.payload_jawaban as Record<string, any>;

      // Verifikasi bahwa data riwayat dan perilaku dari kunjungan pertama tetap utuh dan tidak berubah
      assert.deepEqual(
        savedAnswers2.riwayat_keluarga_penyakit,
        selectedRiwayatKeluarga,
        "Riwayat keluarga pada kunjungan kedua harus tetap sama persis dengan kunjungan pertama"
      );
      assert.deepEqual(
        savedAnswers2.perilaku_berisiko_diri_sendiri,
        selectedPerilakuBerisiko,
        "Perilaku berisiko pada kunjungan kedua harus tetap sama persis dengan kunjungan pertama"
      );

      console.log("✓ Test 5 Passed: Integritas pengisian 1x dan persistensi riwayat kunjungan 1 & 2 terverifikasi.");
    } finally {
      // 4. Cleanup Bersih Sesuai Batasan & Prinsip Utama
      if (createdWargaIds.length > 0) {
        await prisma.hasil_skrining.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.antrean.deleteMany({ where: { riwayat_pendaftaran: { warga_id: { in: createdWargaIds } } } });
        await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.riwayat_pendaftaran.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.snapshot_sasaran_bulanan.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.master_warga.deleteMany({ where: { id: { in: createdWargaIds } } });
        console.log("✓ Cleanup Verified: Seluruh data uji telah dibersihkan tanpa sisa.");
      }
    }
  });
});
