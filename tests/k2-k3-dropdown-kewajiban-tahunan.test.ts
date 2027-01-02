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
  status_medis,
  status_pernikahan,
} from "@prisma/client";

test("Uji Akurasi Dinamis Dropdown Kewajiban Skrining Tahunan Kluster 2 & Kluster 3", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getRiwayatSkriningK2,
    getRiwayatSkriningK3,
    cekKewajibanSkriningTahunanK3,
    cekKewajibanSkriningTahunanK2,
  } = await import("../src/server/skrining");
  const { getOperationalDate } = await import("../src/server/queue");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // Helper pemetaan yang sama dengan yang ada di frontend
  function getRingkasanSkriningK3(pendingForms?: string[], pendingFormFallback?: string | null): string[] {
    const forms =
      pendingForms && pendingForms.length > 0
        ? pendingForms
        : pendingFormFallback
          ? [pendingFormFallback]
          : [];

    const formOrder = [
      { key: "Form AKS", label: "AKS" },
      { key: "Form SKILAS", label: "SKILAS" },
      { key: "Form Kesehatan Jiwa", label: "Kesehatan Jiwa" },
    ];

    const pendingSet = new Set(forms.map((f) => f.trim()));
    const result: string[] = [];

    for (const item of formOrder) {
      if (pendingSet.has(item.key) || pendingSet.has(item.label)) {
        result.push(item.label);
        pendingSet.delete(item.key);
        pendingSet.delete(item.label);
      }
    }

    for (const remaining of pendingSet) {
      result.push(remaining.replace(/^Form\s+/, ""));
    }

    if (result.length === 0) {
      result.push("Kesehatan Jiwa");
    }

    return result;
  }

  await t.test("1. Verifikasi Aturan Pemetaan Ringkas Dropdown K3 (AKS, SKILAS, Kesehatan Jiwa)", () => {
    // Skenario A: Belum melakukan ketiga skrining
    const semuaBelum = getRingkasanSkriningK3(["Form Kesehatan Jiwa", "Form SKILAS", "Form AKS"]);
    assert.deepStrictEqual(
      semuaBelum,
      ["AKS", "SKILAS", "Kesehatan Jiwa"],
      "Jika belum AKS, SKILAS, dan Kesehatan Jiwa, harus menampilkan ketiganya"
    );

    // Skenario B: Belum AKS dan SKILAS saja
    const aksSkilasBelum = getRingkasanSkriningK3(["Form SKILAS", "Form AKS"]);
    assert.deepStrictEqual(
      aksSkilasBelum,
      ["AKS", "SKILAS"],
      "Jika hanya belum AKS dan SKILAS, harus menampilkan kedua skrining tersebut saja"
    );

    // Skenario C: Hanya belum Kesehatan Jiwa
    const kjBelum = getRingkasanSkriningK3(["Form Kesehatan Jiwa"]);
    assert.deepStrictEqual(
      kjBelum,
      ["Kesehatan Jiwa"],
      "Jika hanya belum Kesehatan Jiwa, hanya menampilkan Kesehatan Jiwa"
    );

    // Skenario D: Hanya belum AKS
    const aksBelum = getRingkasanSkriningK3(["Form AKS"]);
    assert.deepStrictEqual(
      aksBelum,
      ["AKS"],
      "Jika hanya belum AKS, hanya menampilkan AKS"
    );
  });

  // Setup Database Testing
  const createdWargaIds: number[] = [];
  const createdHasilIds: number[] = [];
  const createdRiwayatIds: number[] = [];

  try {
    // 2. Setup Warga Lansia (65 tahun) untuk K3
    const tglLahirLansia = new Date();
    tglLahirLansia.setFullYear(tglLahirLansia.getFullYear() - 65);

    const wargaLansia = await prisma.master_warga.create({
      data: {
        nik: `7399${String(timestamp).slice(-12)}`,
        nama: `Warga Lansia Test Dropdown ${timestamp}`,
        no_kk: `7399${String(timestamp).slice(-12)}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: tglLahirLansia,
        rt_rw: "03/04",
        status_pernikahan: status_pernikahan.CERAI_MATI,
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_medis: null,
      },
    });
    createdWargaIds.push(wargaLansia.id);

    // Pendaftaran K3
    const rpLansia = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaLansia.id,
        nomor_antrean: "B-099",
        sasaran_saat_daftar: "Lansia",
        status_antrean: status_antrean.SELESAI,
        tanggal_pendaftaran: operationalDate,
        waktu_daftar: new Date(),
        waktu_selesai: new Date(),
        rt_rw_saat_daftar: "03/04",
      },
    });
    createdRiwayatIds.push(rpLansia.id);

    // Hasil Form Dewasa/Lansia (bukan form tahunan)
    const hsLansia = await prisma.hasil_skrining.create({
      data: {
        riwayat_pendaftaran_id: rpLansia.id,
        warga_id: wargaLansia.id,
        tanggal_kunjungan: operationalDate,
        kategori_form_skrining: "Form Dewasa/Lansia",
        payload_jawaban: {},
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
      },
    });
    createdHasilIds.push(hsLansia.id);

    await t.test("2. Integrasi Backend K3: Evaluasi kewajiban tahunan Lansia menghasilkan AKS, SKILAS, dan Kesehatan Jiwa", async () => {
      const riwayatK3 = await getRiwayatSkriningK3({
        tab: "riwayat-hari-ini",
        search: wargaLansia.nik,
      });

      const found = riwayatK3.items.find((i) => i.wargaId === wargaLansia.id);
      assert.ok(found, "Warga Lansia harus ditemukan pada riwayat K3");
      assert.strictEqual(found.hasPendingAnnualScreening, true);
      assert.ok(found.pendingForms.includes("Form Kesehatan Jiwa"));
      assert.ok(found.pendingForms.includes("Form SKILAS"));
      assert.ok(found.pendingForms.includes("Form AKS"));

      const ringkasan = getRingkasanSkriningK3(found.pendingForms);
      assert.deepStrictEqual(ringkasan, ["AKS", "SKILAS", "Kesehatan Jiwa"]);
    });

    // Simpan skrining Kesehatan Jiwa untuk Lansia
    const hsKj = await prisma.hasil_skrining.create({
      data: {
        riwayat_pendaftaran_id: rpLansia.id,
        warga_id: wargaLansia.id,
        tanggal_kunjungan: operationalDate,
        kategori_form_skrining: "Form Kesehatan Jiwa",
        payload_jawaban: {},
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
      },
    });
    createdHasilIds.push(hsKj.id);

    await t.test("3. Integrasi Backend K3: Setelah menyelesaikan Kesehatan Jiwa, dropdown hanya menyisakan AKS dan SKILAS", async () => {
      const kewajiban = await cekKewajibanSkriningTahunanK3(wargaLansia.id);
      assert.strictEqual(kewajiban.hasPendingAnnualScreening, true);
      assert.deepStrictEqual(kewajiban.pendingForms.sort(), ["Form AKS", "Form SKILAS"].sort());

      const ringkasan = getRingkasanSkriningK3(kewajiban.pendingForms);
      assert.deepStrictEqual(ringkasan, ["AKS", "SKILAS"]);
    });

    // 3. Setup Warga Ibu Hamil (25 tahun) untuk K2
    const tglLahirIbu = new Date();
    tglLahirIbu.setFullYear(tglLahirIbu.getFullYear() - 25);

    const wargaIbu = await prisma.master_warga.create({
      data: {
        nik: `7299${String(timestamp).slice(-12)}`,
        nama: `Warga Ibu Hamil Test Dropdown ${timestamp}`,
        no_kk: `7299${String(timestamp).slice(-12)}`,
        jenis_kelamin: jenis_kelamin.PEREMPUAN,
        tanggal_lahir: tglLahirIbu,
        rt_rw: "01/01",
        status_pernikahan: status_pernikahan.KAWIN,
        status_keluarga: status_keluarga.ISTRI,
        status_medis: status_medis.IBU_HAMIL,
      },
    });
    createdWargaIds.push(wargaIbu.id);

    const rpIbu = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: wargaIbu.id,
        nomor_antrean: "A-099",
        sasaran_saat_daftar: "Ibu Hamil",
        status_antrean: status_antrean.SELESAI,
        tanggal_pendaftaran: operationalDate,
        waktu_daftar: new Date(),
        waktu_selesai: new Date(),
        rt_rw_saat_daftar: "01/01",
      },
    });
    createdRiwayatIds.push(rpIbu.id);

    const hsIbu = await prisma.hasil_skrining.create({
      data: {
        riwayat_pendaftaran_id: rpIbu.id,
        warga_id: wargaIbu.id,
        tanggal_kunjungan: operationalDate,
        kategori_form_skrining: "Form Ibu Hamil",
        payload_jawaban: {},
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
      },
    });
    createdHasilIds.push(hsIbu.id);

    await t.test("4. Integrasi Backend K2: Evaluasi kewajiban tahunan Ibu Hamil hanya menampilkan Kesehatan Jiwa", async () => {
      const kewajibanK2 = await cekKewajibanSkriningTahunanK2(wargaIbu.id);
      assert.strictEqual(kewajibanK2.hasPendingAnnualScreening, true);
      assert.deepStrictEqual(kewajibanK2.pendingForms, ["Form Kesehatan Jiwa"]);

      const riwayatK2 = await getRiwayatSkriningK2({
        tab: "riwayat-hari-ini",
        search: wargaIbu.nik,
      });

      const found = riwayatK2.items.find((i) => i.wargaId === wargaIbu.id);
      assert.ok(found, "Warga Ibu Hamil harus ditemukan pada riwayat K2");
      assert.strictEqual(found.hasPendingAnnualScreening, true);
      assert.strictEqual(found.pendingForm, "Form Kesehatan Jiwa");
      assert.deepStrictEqual(found.pendingForms, ["Form Kesehatan Jiwa"]);
    });
  } finally {
    // 5. Pembersihan data testing (Clean up)
    if (createdHasilIds.length > 0) {
      await prisma.hasil_skrining.deleteMany({
        where: { id: { in: createdHasilIds } },
      });
    }
    if (createdRiwayatIds.length > 0) {
      await prisma.riwayat_pendaftaran.deleteMany({
        where: { id: { in: createdRiwayatIds } },
      });
    }
    if (createdWargaIds.length > 0) {
      await prisma.master_warga.deleteMany({
        where: { id: { in: createdWargaIds } },
      });
    }
  }
});

