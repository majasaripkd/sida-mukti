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

test("Siklus Reproduksi: Inisialisasi Pendaftaran, Self-Healing K2, dan Integritas Rantai", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { createWarga, updateStatusMedis } = await import("../src/server/warga");
  const { simpanHasilSkriningK2 } = await import("../src/server/skrining");

  const timestamp = Date.now();
  const createdWargaIds: number[] = [];

  // Helper untuk membuat riwayat_pendaftaran (sebagai prasyarat foreign key simpanHasilSkriningK2)
  async function createTestRegistration(wargaId: number, sasaran: string = "Ibu Hamil") {
    const riwayat = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaId,
        rt_rw_saat_daftar: "01/01",
        nomor_antrean: `B${String(Math.floor(Math.random() * 900) + 100)}`,
        sasaran_saat_daftar: sasaran,
        status_antrean: "MENUNGGU",
        tanggal_pendaftaran: new Date(),
        waktu_daftar: new Date(),
      },
    });
    return riwayat;
  }

  // ─── Test 1: Inisialisasi Siklus pada createWarga untuk Ibu Hamil ─────────────
  await t.test("1. createWarga dengan status 'Ibu Hamil' otomatis membuat siklus_reproduksi aktif", async () => {
    const nikBumil = `3201${String(timestamp).slice(-11)}1`;
    const bumil = await createWarga({
      nik: nikBumil,
      nama: `Ibu Hamil Baru ${timestamp}`,
      jenis_kelamin: "Perempuan",
      tanggal_lahir: "1998-05-10",
      no_kk: `3201010101${String(timestamp).slice(-6)}`,
      status_keluarga: "Istri",
      status_pernikahan: "Kawin",
      rt_rw: "01/01",
      status_medis: "Ibu Hamil",
      status_keaktifan_warga: "Aktif",
    });
    createdWargaIds.push(bumil.id);

    // Verifikasi siklus reproduksi aktif terbentuk
    const siklus = await prisma.siklus_reproduksi.findMany({
      where: { warga_id: bumil.id, is_active: true },
    });
    assert.equal(siklus.length, 1, "Harus memiliki tepat 1 siklus reproduksi aktif");
    assert.equal(siklus[0]!.tanggal_kunjungan_pertama, null, "tanggal_kunjungan_pertama harus null sebelum skrining");
    assert.equal(siklus[0]!.usia_kehamilan_awal, null, "usia_kehamilan_awal harus null sebelum skrining");

    // Lakukan Skrining K2 menggunakan Form Ibu Hamil
    const riwayat = await createTestRegistration(bumil.id);
    const resultSkrining = await simpanHasilSkriningK2({
      payload_utama: {
        riwayat_pendaftaran_id: riwayat.id,
        warga_id: bumil.id,
        tanggal_kunjungan: new Date().toISOString().slice(0, 10),
        kategori_form_skrining: "Form Ibu Hamil",
        payload_jawaban: {
          usia_kehamilan: 14,
          batuk_terus_menerus: "Tidak",
          demam_lebih_2_minggu: "Tidak",
          bb_tidak_naik_turun_2_bulan: "Tidak",
          kontak_erat_tbc: "Tidak",
        },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
      },
    });

    assert.equal(resultSkrining.baris_disimpan, 1, "Skrining Form Ibu Hamil harus tersimpan sukses");

    // Verifikasi hasil_skrining tertaut ke sesi reproduksi aktif
    const hasil = await prisma.hasil_skrining.findFirst({
      where: { warga_id: bumil.id, kategori_form_skrining: "Form Ibu Hamil" },
    });
    assert.ok(hasil, "Baris hasil skrining harus ada");
    assert.equal(hasil.sesi_kehamilan_id, siklus[0]!.id_sesi_kehamilan, "sesi_kehamilan_id harus tertaut ke siklus aktif");

    // Verifikasi data kunjungan pertama terisi di siklus_reproduksi
    const siklusUpdated = await prisma.siklus_reproduksi.findUnique({
      where: { id_sesi_kehamilan: siklus[0]!.id_sesi_kehamilan },
    });
    assert.ok(siklusUpdated?.tanggal_kunjungan_pertama, "tanggal_kunjungan_pertama harus terisi");
    assert.equal(siklusUpdated?.usia_kehamilan_awal, 14, "usia_kehamilan_awal harus 14 minggu");
  });

  // ─── Test 2: Inisialisasi Siklus pada createWarga untuk Ibu Nifas ──────────────
  await t.test("2. createWarga dengan status 'Ibu Nifas' otomatis membuat siklus aktif & skrining sukses", async () => {
    const nikNifas = `3201${String(timestamp).slice(-11)}2`;
    const nifas = await createWarga({
      nik: nikNifas,
      nama: `Ibu Nifas Baru ${timestamp}`,
      jenis_kelamin: "Perempuan",
      tanggal_lahir: "1997-03-15",
      no_kk: `3201010101${String(timestamp).slice(-6)}`,
      status_keluarga: "Istri",
      status_pernikahan: "Kawin",
      rt_rw: "01/01",
      status_medis: "Ibu Nifas",
      status_keaktifan_warga: "Aktif",
    });
    createdWargaIds.push(nifas.id);

    const siklus = await prisma.siklus_reproduksi.findMany({
      where: { warga_id: nifas.id, is_active: true },
    });
    assert.equal(siklus.length, 1, "Harus memiliki tepat 1 siklus aktif");

    // Skrining Form Ibu Nifas/Menyusui
    const riwayat = await createTestRegistration(nifas.id, "Ibu Nifas");
    const resultSkrining = await simpanHasilSkriningK2({
      payload_utama: {
        riwayat_pendaftaran_id: riwayat.id,
        warga_id: nifas.id,
        tanggal_kunjungan: new Date().toISOString().slice(0, 10),
        kategori_form_skrining: "Form Ibu Nifas/Menyusui",
        payload_jawaban: {
          pemberian_asi: "Ya",
          kb_pascapersalinan: "Ya",
        },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
      },
    });

    assert.equal(resultSkrining.baris_disimpan, 1, "Skrining Form Ibu Nifas/Menyusui harus tersimpan sukses");

    const hasil = await prisma.hasil_skrining.findFirst({
      where: { warga_id: nifas.id, kategori_form_skrining: "Form Ibu Nifas/Menyusui" },
    });
    assert.ok(hasil);
    assert.equal(hasil.sesi_kehamilan_id, siklus[0]!.id_sesi_kehamilan);
  });

  // ─── Test 3: Inisialisasi Siklus pada createWarga untuk Ibu Menyusui ───────────
  await t.test("3. createWarga dengan status 'Ibu Menyusui' otomatis membuat siklus aktif & skrining sukses", async () => {
    const nikMenyusui = `3201${String(timestamp).slice(-11)}3`;
    const menyusui = await createWarga({
      nik: nikMenyusui,
      nama: `Ibu Menyusui Baru ${timestamp}`,
      jenis_kelamin: "Perempuan",
      tanggal_lahir: "1996-08-20",
      no_kk: `3201010101${String(timestamp).slice(-6)}`,
      status_keluarga: "Istri",
      status_pernikahan: "Kawin",
      rt_rw: "01/01",
      status_medis: "Ibu Menyusui",
      status_keaktifan_warga: "Aktif",
    });
    createdWargaIds.push(menyusui.id);

    const siklus = await prisma.siklus_reproduksi.findMany({
      where: { warga_id: menyusui.id, is_active: true },
    });
    assert.equal(siklus.length, 1, "Harus memiliki tepat 1 siklus aktif");

    // Skrining Form Ibu Nifas/Menyusui
    const riwayat = await createTestRegistration(menyusui.id, "Ibu Menyusui");
    const resultSkrining = await simpanHasilSkriningK2({
      payload_utama: {
        riwayat_pendaftaran_id: riwayat.id,
        warga_id: menyusui.id,
        tanggal_kunjungan: new Date().toISOString().slice(0, 10),
        kategori_form_skrining: "Form Ibu Nifas/Menyusui",
        payload_jawaban: {
          pemberian_asi: "Ya",
        },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
      },
    });

    assert.equal(resultSkrining.baris_disimpan, 1, "Skrining Form Ibu Nifas/Menyusui harus tersimpan sukses");

    const hasil = await prisma.hasil_skrining.findFirst({
      where: { warga_id: menyusui.id, kategori_form_skrining: "Form Ibu Nifas/Menyusui" },
    });
    assert.ok(hasil);
    assert.equal(hasil.sesi_kehamilan_id, siklus[0]!.id_sesi_kehamilan);
  });

  // ─── Test 4: Warga Bukan Status Medis Reproduksi TIDAK Dibuatkan Siklus ────────
  await t.test("4. createWarga untuk warga laki-laki atau tanpa status medis TIDAK membuat siklus", async () => {
    const nikLaki = `3201${String(timestamp).slice(-11)}4`;
    const wargaLaki = await createWarga({
      nik: nikLaki,
      nama: `Bapak Test ${timestamp}`,
      jenis_kelamin: "Laki-laki",
      tanggal_lahir: "1990-01-01",
      no_kk: `3201010101${String(timestamp).slice(-6)}`,
      status_keluarga: "Kepala Keluarga",
      status_pernikahan: "Kawin",
      rt_rw: "01/01",
      status_keaktifan_warga: "Aktif",
    });
    createdWargaIds.push(wargaLaki.id);

    const siklusLaki = await prisma.siklus_reproduksi.findMany({
      where: { warga_id: wargaLaki.id },
    });
    assert.equal(siklusLaki.length, 0, "Warga laki-laki tidak boleh memiliki baris siklus reproduksi");

    const nikPerempuanBiasa = `3201${String(timestamp).slice(-11)}5`;
    const perempuanBiasa = await createWarga({
      nik: nikPerempuanBiasa,
      nama: `Nona Test ${timestamp}`,
      jenis_kelamin: "Perempuan",
      tanggal_lahir: "2000-01-01",
      no_kk: `3201010101${String(timestamp).slice(-6)}`,
      status_keluarga: "Anak",
      status_pernikahan: "Belum Kawin",
      rt_rw: "01/01",
      status_medis: null,
      status_keaktifan_warga: "Aktif",
    });
    createdWargaIds.push(perempuanBiasa.id);

    const siklusPerempuan = await prisma.siklus_reproduksi.findMany({
      where: { warga_id: perempuanBiasa.id },
    });
    assert.equal(siklusPerempuan.length, 0, "Warga perempuan tanpa status medis tidak boleh memiliki baris siklus reproduksi");
  });

  // ─── Test 5: Mekanisme Pemulihan Mandiri (Self-Healing) di simpanHasilSkriningK2 ─
  await t.test("5. Self-healing: simpanHasilSkriningK2 otomatis membuat siklus aktif jika belum ada", async () => {
    // Buat warga perempuan hamil langsung via prisma tanpa siklus_reproduksi (mensimulasikan data lama/legacy)
    const tglLahirLegacy = new Date();
    tglLahirLegacy.setFullYear(tglLahirLegacy.getFullYear() - 26);

    const legacyBumil = await prisma.master_warga.create({
      data: {
        nik: `3201${String(timestamp).slice(-11)}6`,
        nama: `Legacy Bumil ${timestamp}`,
        jenis_kelamin: "PEREMPUAN",
        tanggal_lahir: tglLahirLegacy,
        no_kk: `3201010101${String(timestamp).slice(-6)}`,
        status_keluarga: "ISTRI",
        status_pernikahan: "KAWIN",
        rt_rw: "01/01",
        status_medis: "IBU_HAMIL",
        status_keaktifan_warga: "AKTIF",
      },
    });
    createdWargaIds.push(legacyBumil.id);

    // Pastikan belum ada siklus sama sekali
    const siklusAwal = await prisma.siklus_reproduksi.findMany({
      where: { warga_id: legacyBumil.id },
    });
    assert.equal(siklusAwal.length, 0, "Awalnya warga legacy tidak memiliki siklus reproduksi");

    // Lakukan skrining Form Ibu Hamil
    const riwayat = await createTestRegistration(legacyBumil.id, "Ibu Hamil");
    const resultSkrining = await simpanHasilSkriningK2({
      payload_utama: {
        riwayat_pendaftaran_id: riwayat.id,
        warga_id: legacyBumil.id,
        tanggal_kunjungan: new Date().toISOString().slice(0, 10),
        kategori_form_skrining: "Form Ibu Hamil",
        payload_jawaban: {
          usia_kehamilan: 20,
          batuk_terus_menerus: "Tidak",
          demam_lebih_2_minggu: "Tidak",
          bb_tidak_naik_turun_2_bulan: "Tidak",
          kontak_erat_tbc: "Tidak",
        },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
      },
    });

    assert.equal(resultSkrining.baris_disimpan, 1, "Skrining harus berhasil tersimpan via self-healing");

    // Verifikasi siklus reproduksi aktif baru berhasil dibuat secara otomatis
    const siklusSelfHealed = await prisma.siklus_reproduksi.findMany({
      where: { warga_id: legacyBumil.id, is_active: true },
    });
    assert.equal(siklusSelfHealed.length, 1, "Siklus reproduksi aktif harus berhasil dibuat oleh self-healing");
    assert.ok(siklusSelfHealed[0]!.tanggal_kunjungan_pertama, "tanggal_kunjungan_pertama harus tersimpan");
    assert.equal(siklusSelfHealed[0]!.usia_kehamilan_awal, 20, "usia_kehamilan_awal harus tersimpan");

    // Verifikasi hasil skrining menautkan id siklus yang baru dibuat tersebut
    const hasil = await prisma.hasil_skrining.findFirst({
      where: { warga_id: legacyBumil.id, kategori_form_skrining: "Form Ibu Hamil" },
    });
    assert.ok(hasil);
    assert.equal(hasil.sesi_kehamilan_id, siklusSelfHealed[0]!.id_sesi_kehamilan);
  });

  // ─── Test 6: Integritas Rantai Siklus Reproduksi (Hamil -> Nifas -> Menyusui) ──
  await t.test("6. Rantai siklus (Hamil -> Nifas -> Menyusui -> NULL) mempertahankan kontinuitas sesi", async () => {
    const nikChain = `3201${String(timestamp).slice(-11)}7`;
    const chainWarga = await createWarga({
      nik: nikChain,
      nama: `Ibu Rantai Test ${timestamp}`,
      jenis_kelamin: "Perempuan",
      tanggal_lahir: "1994-06-10",
      no_kk: `3201010101${String(timestamp).slice(-6)}`,
      status_keluarga: "Istri",
      status_pernikahan: "Kawin",
      rt_rw: "01/01",
      status_medis: "Ibu Hamil",
      status_keaktifan_warga: "Aktif",
    });
    createdWargaIds.push(chainWarga.id);

    const siklusHamil = await prisma.siklus_reproduksi.findFirst({
      where: { warga_id: chainWarga.id, is_active: true },
    });
    assert.ok(siklusHamil, "Siklus kehamilan awal harus ada");
    const sesiAwalId = siklusHamil.id_sesi_kehamilan;

    // Kunjungan pertama hamil: isi tanggal & usia awal
    await prisma.siklus_reproduksi.update({
      where: { id_sesi_kehamilan: sesiAwalId },
      data: {
        tanggal_kunjungan_pertama: new Date("2026-04-01"),
        usia_kehamilan_awal: 10,
      },
    });

    // Transisi 1: Hamil -> Nifas
    await updateStatusMedis(chainWarga.id, { status_medis: "Ibu Nifas" });
    const siklusNifas = await prisma.siklus_reproduksi.findMany({
      where: { warga_id: chainWarga.id, is_active: true },
    });
    assert.equal(siklusNifas.length, 1, "Harus tetap tepat 1 sesi aktif (tidak duplikasi)");
    assert.equal(siklusNifas[0]!.id_sesi_kehamilan, sesiAwalId, "Sesi yang sama harus dipertahankan (kontinuitas)");
    assert.equal(siklusNifas[0]!.usia_kehamilan_awal, 10, "usia_kehamilan_awal tidak boleh hilang");

    // Transisi 2: Nifas -> Menyusui
    await updateStatusMedis(chainWarga.id, { status_medis: "Ibu Menyusui" });
    const siklusMenyusui = await prisma.siklus_reproduksi.findMany({
      where: { warga_id: chainWarga.id, is_active: true },
    });
    assert.equal(siklusMenyusui.length, 1, "Harus tetap tepat 1 sesi aktif");
    assert.equal(siklusMenyusui[0]!.id_sesi_kehamilan, sesiAwalId, "Sesi tetap sama sepanjang menyusui");

    // Transisi 3: Menyusui -> NULL (Siklus reproduksi selesai)
    await updateStatusMedis(chainWarga.id, { status_medis: null });
    const siklusSelesai = await prisma.siklus_reproduksi.findMany({
      where: { warga_id: chainWarga.id, is_active: true },
    });
    assert.equal(siklusSelesai.length, 0, "Sesi aktif harus ditutup (is_active = false) saat status medis kembali NULL");

    const siklusNonAktif = await prisma.siklus_reproduksi.findUnique({
      where: { id_sesi_kehamilan: sesiAwalId },
    });
    assert.equal(siklusNonAktif?.is_active, false, "Baris siklus historis tetap ada dengan is_active: false");
  });

  // ─── Cleanup ────────────────────────────────────────────────────────────────
  await t.test("7. Cleanup data dummy pengujian", async () => {
    if (createdWargaIds.length > 0) {
      await prisma.hasil_skrining.deleteMany({
        where: { warga_id: { in: createdWargaIds } },
      });
      await prisma.siklus_reproduksi.deleteMany({
        where: { warga_id: { in: createdWargaIds } },
      });
      await prisma.riwayat_pendaftaran.deleteMany({
        where: { warga_id: { in: createdWargaIds } },
      });
      await prisma.snapshot_sasaran_bulanan.deleteMany({
        where: { warga_id: { in: createdWargaIds } },
      });
      await prisma.notifikasi.deleteMany({
        where: {
          isi_notifikasi: {
            contains: String(timestamp),
          },
        },
      });
      await prisma.master_warga.deleteMany({
        where: { id: { in: createdWargaIds } },
      });
    }
  });
});
