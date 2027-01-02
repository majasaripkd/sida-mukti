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
  riwayatDataAwalPatchSchema,
  k3RiwayatPerilakuDataSchema,
  k2AnakRemajaRiwayatPerilakuDataSchema,
  k2BayiBalitaAprasDataAwalSchema,
  k2IbuHamilDataAwalSchema,
  k2IbuNifasMenyusuiDataAwalSchema,
  parsePerilakuBerisikoK3Map,
  serializePerilakuBerisikoK3Map,
} from "../src/lib/validations/riwayat-data-awal";

test("Pembaruan Dinamis Riwayat, Perilaku, & Koreksi Data Awal (Opsi B)", async (t) => {
  await t.test("1. Validasi Zod ketat untuk 5 blok & isolasi K2 vs K3", () => {
    // 1a. K3 menerima format YA/TIDAK dan menolak duplikasi YA+TIDAK
    const k3Valid = k3RiwayatPerilakuDataSchema.parse({
      riwayat_keluarga_penyakit: ["Hipertensi", "Hipertensi"],
      riwayat_diri_sendiri: ["Asma"],
      perilaku_berisiko_diri_sendiri: ["Merokok (YA)", "Konsumsi Tinggi Gula (TIDAK)"],
    });
    assert.deepEqual(k3Valid.riwayat_keluarga_penyakit, ["Hipertensi"]);
    assert.deepEqual(k3Valid.perilaku_berisiko_diri_sendiri, [
      "Merokok (YA)",
      "Konsumsi Tinggi Gula (TIDAK)",
    ]);

    assert.throws(() =>
      k3RiwayatPerilakuDataSchema.parse({
        riwayat_keluarga_penyakit: [],
        riwayat_diri_sendiri: [],
        perilaku_berisiko_diri_sendiri: ["Merokok (YA)", "Merokok (TIDAK)"],
      }),
    );

    assert.throws(() =>
      k3RiwayatPerilakuDataSchema.parse({
        riwayat_keluarga_penyakit: [],
        riwayat_diri_sendiri: [],
        perilaku_berisiko_diri_sendiri: ["Merokok (YA/TIDAK)"],
      }),
    );

    // Helper parse/serialize termasuk legacy label
    const parsedLegacy = parsePerilakuBerisikoK3Map([
      "Merokok (YA/TIDAK)",
      "Konsumsi Tinggi Lemak (TIDAK)",
    ]);
    assert.equal(parsedLegacy.merokok, "YA");
    assert.equal(parsedLegacy.konsumsi_tinggi_lemak, "TIDAK");
    assert.deepEqual(serializePerilakuBerisikoK3Map(parsedLegacy), [
      "Merokok (YA)",
      "Konsumsi Tinggi Lemak (TIDAK)",
    ]);

    // 1b. Anak/Remaja memakai 5 opsi berbeda dan tanpa riwayat_diri_sendiri
    const arValid = k2AnakRemajaRiwayatPerilakuDataSchema.parse({
      riwayat_keluarga_penyakit: ["Stroke"],
      perilaku_berisiko_diri_sendiri: ["Merokok", "Mengonsumsi alkohol"],
    });
    assert.deepEqual(arValid.perilaku_berisiko_diri_sendiri, [
      "Merokok",
      "Mengonsumsi alkohol",
    ]);
    assert.throws(() =>
      k2AnakRemajaRiwayatPerilakuDataSchema.parse({
        riwayat_keluarga_penyakit: [],
        riwayat_diri_sendiri: ["Asma"],
        perilaku_berisiko_diri_sendiri: [],
      }),
    );

    // 1c. Bayi/Balita/Apras menolak nilai <= 0 atau keduanya null
    assert.deepEqual(
      k2BayiBalitaAprasDataAwalSchema.parse({
        berat_badan_lahir: 3.4,
        tinggi_badan_lahir: 49.5,
      }),
      { berat_badan_lahir: 3.4, tinggi_badan_lahir: 49.5 },
    );
    assert.throws(() =>
      k2BayiBalitaAprasDataAwalSchema.parse({
        berat_badan_lahir: null,
        tinggi_badan_lahir: null,
      }),
    );
    assert.throws(() =>
      k2BayiBalitaAprasDataAwalSchema.parse({
        berat_badan_lahir: -1,
        tinggi_badan_lahir: 50,
      }),
    );

    // 1d. Ibu Hamil wajib menjaga interlock Hamil Anak ke <-> Jarak Anak Sebelumnya
    assert.ok(
      k2IbuHamilDataAwalSchema.safeParse({
        jarak_anak_sebelumnya: "Kehamilan Pertama (Belum ada anak)",
        hamil_anak_ke: 1,
        bb_sebelum_hamil: 50,
        tb_sebelum_hamil: 158,
      }).success,
    );
    assert.equal(
      k2IbuHamilDataAwalSchema.safeParse({
        jarak_anak_sebelumnya: "Kurang dari 2 Tahun (< 24 Bulan)",
        hamil_anak_ke: 1,
        bb_sebelum_hamil: 50,
        tb_sebelum_hamil: 158,
      }).success,
      false,
      "Hamil Anak ke = 1 wajib Kehamilan Pertama",
    );
    assert.equal(
      k2IbuHamilDataAwalSchema.safeParse({
        jarak_anak_sebelumnya: "Kehamilan Pertama (Belum ada anak)",
        hamil_anak_ke: 2,
        bb_sebelum_hamil: 52,
        tb_sebelum_hamil: 158,
      }).success,
      false,
      "Hamil Anak ke > 1 dilarang Kehamilan Pertama",
    );

    // 1e. Ibu Nifas/Menyusui menolak tanggal tidak valid & tanggal masa depan
    assert.ok(
      k2IbuNifasMenyusuiDataAwalSchema.safeParse({
        anak_ke: 2,
        tempat_bersalin: "PKD Sida Mukti",
        cara_persalinan: "Normal",
        bb_sebelum_hamil: 54,
        tb_sebelum_hamil: 160,
        tanggal_bersalin: "2026-10-15",
      }).success,
    );
    assert.equal(
      k2IbuNifasMenyusuiDataAwalSchema.safeParse({
        anak_ke: 2,
        tempat_bersalin: "RS",
        cara_persalinan: "Normal",
        bb_sebelum_hamil: 54,
        tb_sebelum_hamil: 160,
        tanggal_bersalin: "2026-02-31",
      }).success,
      false,
    );
    assert.equal(
      k2IbuNifasMenyusuiDataAwalSchema.safeParse({
        anak_ke: 2,
        tempat_bersalin: "RS",
        cara_persalinan: "Normal",
        bb_sebelum_hamil: 54,
        tb_sebelum_hamil: 160,
        tanggal_bersalin: "2099-01-01",
      }).success,
      false,
    );

    // 1f. Isolasi meja & larangan field ekstra (warga_id / usia)
    assert.equal(
      riwayatDataAwalPatchSchema.safeParse({
        category: "KLUSTER_2",
        blok: "K3_RIWAYAT_PERILAKU",
        data: {
          riwayat_keluarga_penyakit: [],
          riwayat_diri_sendiri: [],
          perilaku_berisiko_diri_sendiri: [],
        },
      }).success,
      false,
      "K2 tidak boleh mengirim blok K3",
    );
    assert.equal(
      riwayatDataAwalPatchSchema.safeParse({
        category: "KLUSTER_3",
        blok: "K3_RIWAYAT_PERILAKU",
        warga_id: 999,
        data: {
          riwayat_keluarga_penyakit: [],
          riwayat_diri_sendiri: [],
          perilaku_berisiko_diri_sendiri: [],
        },
      }).success,
      false,
      "Payload tidak boleh menerima warga_id dari klien",
    );
  });

  await t.test("2. Verifikasi file migrasi SQL aditif, idempoten, dan non-destruktif", () => {
    const migPath = path.resolve(
      process.cwd(),
      "prisma/migrations/20261227012000_add_profil_riwayat_skrining_warga/migration.sql",
    );
    assert.ok(fs.existsSync(migPath), "File migrasi resmi wajib ada");
    const sql = fs.readFileSync(migPath, "utf-8");
    assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS "profil_riwayat_skrining_warga"'));
    assert.ok(sql.includes('REFERENCES "master_warga"("id")'));
    assert.ok(sql.includes('REFERENCES "kader"("id")'));
    assert.ok(sql.includes("ON DELETE SET NULL"));
    const sqlWithoutComments = sql.replace(/--.*$/gm, "");
    assert.equal(/\bDROP\b/i.test(sqlWithoutComments), false, "Migrasi dilarang mengandung DROP");
    assert.equal(/\bTRUNCATE\b/i.test(sqlWithoutComments), false, "Migrasi dilarang mengandung TRUNCATE");
    assert.equal(/\bDELETE\s+FROM\b/i.test(sqlWithoutComments), false, "Migrasi dilarang mengandung DELETE");
  });

  await t.test("3. Verifikasi wiring UI gate, shared controls, dan proteksi mode edit", () => {
    const gate = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/forms/queue-screening-gate.tsx"),
      "utf-8",
    );
    assert.ok(gate.includes("onEditStateChange={handleEditStateChange}"));
    assert.ok(gate.includes("onRiwayatDataAwalSaved={handleRiwayatDataAwalSaved}"));
    assert.ok(gate.includes("sedang diedit dan belum disimpan atau dibatalkan"));
    assert.ok(gate.includes('target.closest("[data-riwayat-controls]")'));

    const forms = [
      "src/components/forms/k3/form-dewasa-lansia.tsx",
      "src/components/forms/k3/form-aks.tsx",
      "src/components/forms/k2/form-anak-remaja.tsx",
      "src/components/forms/k2/form-bayi-balita-apras.tsx",
      "src/components/forms/k2/form-ibu-hamil.tsx",
      "src/components/forms/k2/form-ibu-nifas-menyusui.tsx",
    ];
    for (const rel of forms) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), "utf-8");
      assert.ok(src.includes("<RiwayatDataAwalControls"), `${rel} harus merender RiwayatDataAwalControls`);
      assert.ok(src.includes("onEditStateChange?.("), `${rel} harus melaporkan perubahan mode edit`);
      assert.ok(src.includes("onRiwayatDataAwalSaved?.("), `${rel} harus menyinkronkan data tersimpan`);
    }

    // Pastikan tidak ada sinkronisasi diam-diam Merokok Identitas -> PUMA
    const dl = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/forms/k3/form-dewasa-lansia.tsx"),
      "utf-8",
    );
    assert.equal(dl.includes("setPumaMerokok("), true);
    const handleSaveMatch = dl.match(/async function handleSaveRiwayat\(\) \{[\s\S]*?\n  \}/);
    assert.ok(handleSaveMatch, "Fungsi handleSaveRiwayat wajib ditemukan");
    assert.equal(
      handleSaveMatch[0].includes("setPumaMerokok"),
      false,
      "handleSaveRiwayat tidak boleh menyentuh state PUMA Merokok",
    );
  });

  await t.test("4. Uji DB end-to-end di sida_mukti_test (profil, fallback DESC, null vs [], arsip historis, audit log, & isolasi)", async () => {
    verifyDatabaseSafety();
    assert.equal(
      process.env.DATABASE_URL?.includes(TEST_DATABASE_NAME),
      true,
      `DATABASE_URL wajib mengarah ke ${TEST_DATABASE_NAME}`,
    );

    const { default: prisma } = await import("../src/lib/prisma");
    const { getOperationalDate, getQueueScreeningContext } = await import("../src/server/queue");
    const { simpanHasilSkriningK2, simpanHasilSkriningK3 } = await import("../src/server/skrining");
    const {
      resolveRiwayatDanDataAwalForWarga,
      updateRiwayatDataAwalByQueue,
      RiwayatDataAwalConflictError,
      RiwayatDataAwalForbiddenError,
    } = await import("../src/server/riwayat-data-awal");

    const tag = `TEST_RDA_${Date.now()}`;
    const createdWargaIds: number[] = [];
    const createdQueueIds: string[] = [];
    const createdKaderIds: number[] = [];
    const createdLogDescriptions: string[] = [];
    const operationalDate = getOperationalDate();
    const operationalDateStr = operationalDate.toISOString().slice(0, 10);
    const yesterday = new Date(operationalDate.getTime() - 24 * 60 * 60 * 1000);
    const lastMonth = new Date(operationalDate.getTime() - 35 * 24 * 60 * 60 * 1000);

    try {
      const kader = await prisma.kader.create({
        data: {
          nama_kader: `Kader ${tag}`,
          rt_rw: "01/01",
          jabatan: "Kader Posyandu",
          kategori_kader: "Kader K2",
          status_keaktifan_kader: "AKTIF",
        },
      });
      createdKaderIds.push(kader.id);

      const makeWarga = async (suffix: string, birthDate: string, jenisKelamin: "LAKI_LAKI" | "PEREMPUAN", statusMedis: "IBU_HAMIL" | "IBU_NIFAS" | null = null) => {
        const nikBase = `${Date.now()}`.slice(-10);
        const w = await prisma.master_warga.create({
          data: {
            nik: `3399${nikBase}${suffix}`.slice(0, 16),
            nama: `${tag}_${suffix}`,
            jenis_kelamin: jenisKelamin,
            tanggal_lahir: new Date(`${birthDate}T00:00:00.000Z`),
            no_kk: `3399000000000001`,
            status_keluarga: "LAINNYA",
            status_pernikahan: "KAWIN",
            rt_rw: "01/01",
            status_medis: statusMedis,
            status_keaktifan_warga: "AKTIF",
          },
        });
        createdWargaIds.push(w.id);
        return w;
      };

      const makeActiveQueue = async (
        wargaId: number,
        kategori: "KLUSTER_2" | "KLUSTER_3",
        sasaran: string,
        nomorInt: number,
        status: "DIPANGGIL" | "SEDANG_DIPERIKSA" | "SELESAI" = "DIPANGGIL",
        tglOperasional: Date = operationalDate,
      ) => {
        const rp = await prisma.riwayat_pendaftaran.create({
          data: {
            warga_id: wargaId,
            rt_rw_saat_daftar: "01/01",
            nomor_antrean: `${kategori === "KLUSTER_2" ? "A" : "B"}-${String(nomorInt).padStart(3, "0")}`,
            sasaran_saat_daftar: sasaran,
            status_antrean: status,
            tanggal_pendaftaran: tglOperasional,
            waktu_daftar: tglOperasional,
          },
        });
        const q = await prisma.antrean.create({
          data: {
            riwayat_pendaftaran_id: rp.id,
            nomor_antrean: nomorInt,
            kategori,
            status,
            tanggal_operasional: tglOperasional,
          },
        });
        createdQueueIds.push(q.id);
        return { rp, q };
      };

      // ── Skenario A: K3 berbagi sumber, snapshot historis immutable, audit log INFO ──
      const wargaK3 = await makeWarga("10", "1958-01-01", "LAKI_LAKI"); // Lansia (>=60)
      createdLogDescriptions.push(wargaK3.nama);

      // Kunjungan 1 (bulan lalu): simpan via simpanHasilSkriningK3
      const rpK3V1 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaK3.id,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: "B-901",
          sasaran_saat_daftar: "Lansia",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: lastMonth,
          waktu_daftar: lastMonth,
        },
      });
      await simpanHasilSkriningK3(
        {
          payload_utama: {
            riwayat_pendaftaran_id: rpK3V1.id,
            warga_id: wargaK3.id,
            tanggal_kunjungan: lastMonth.toISOString().slice(0, 10),
            kategori_form_skrining: "Form Dewasa/Lansia",
            payload_jawaban: {
              usia: 68,
              berat_badan: 60,
              tinggi_badan: 165,
              riwayat_keluarga_penyakit: ["Hipertensi"],
              riwayat_diri_sendiri: [],
              perilaku_berisiko_diri_sendiri: ["Merokok (TIDAK)"],
              puma_merokok: "Tidak = 0",
            },
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
            sesi_kehamilan_id: null,
          },
          usia_frontend: 68,
          sudah_terisi_kj_tahun_ini: true,
          sudah_terisi_skilas_tahun_ini: true,
          sudah_terisi_aks_tahun_ini: true,
          payload_kesehatan_jiwa: null,
          payload_skilas: null,
          payload_aks: null,
        },
        {
          skipAnnualFollowUp: true,
          pencatatKaderId: kader.id,
          pencatatNamaSnapshot: kader.nama_kader,
        },
      );

      // Pastikan tabel profil baru otomatis terisi saat kunjungan 1
      const profilAfterV1 = await prisma.profil_riwayat_skrining_warga.findUnique({
        where: { warga_id: wargaK3.id },
      });
      assert.ok(profilAfterV1?.riwayat_perilaku_k3);

      // Kunjungan 2 (hari ini): ubah via updateRiwayatDataAwalByQueue
      const { rp: rpK3V2, q: qK3V2 } = await makeActiveQueue(wargaK3.id, "KLUSTER_3", "Lansia", 902);
      await updateRiwayatDataAwalByQueue({
        queueId: qK3V2.id,
        payload: {
          category: "KLUSTER_3",
          blok: "K3_RIWAYAT_PERILAKU",
          data: {
            riwayat_keluarga_penyakit: ["Hipertensi", "DM (Diabetes Melitus)"],
            riwayat_diri_sendiri: ["Stroke"],
            perilaku_berisiko_diri_sendiri: ["Merokok (YA)", "Konsumsi Tinggi Garam (YA)"],
          },
        },
        petugas: { kaderId: kader.id, namaSnapshot: kader.nama_kader },
        modul: "Meja Kluster 3",
      });

      // Context kunjungan 2 langsung membaca data terbaru dari profil (untuk Dewasa/Lansia DAN AKS)
      const ctxK3 = await getQueueScreeningContext(qK3V2.id, "KLUSTER_3");
      assert.deepEqual(ctxK3.riwayatKeluargaPenyakit, ["Hipertensi", "DM (Diabetes Melitus)"]);
      assert.deepEqual(ctxK3.riwayatDiriSendiri, ["Stroke"]);
      assert.deepEqual(ctxK3.perilakuBerisikoDiriSendiri, [
        "Merokok (YA)",
        "Konsumsi Tinggi Garam (YA)",
      ]);

      // Simpan kunjungan 2 dengan payload lama -> snapshot kunjungan 2 tetap memakai nilai terbaru dari profil!
      await simpanHasilSkriningK3(
        {
          payload_utama: {
            riwayat_pendaftaran_id: rpK3V2.id,
            warga_id: wargaK3.id,
            tanggal_kunjungan: operationalDateStr,
            kategori_form_skrining: "Form Dewasa/Lansia",
            payload_jawaban: {
              usia: 68,
              berat_badan: 61,
              tinggi_badan: 165,
              riwayat_keluarga_penyakit: ["Hipertensi"],
              riwayat_diri_sendiri: [],
              perilaku_berisiko_diri_sendiri: ["Merokok (TIDAK)"],
              puma_merokok: "Tidak = 0",
            },
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
            sesi_kehamilan_id: null,
          },
          usia_frontend: 68,
          sudah_terisi_kj_tahun_ini: true,
          sudah_terisi_skilas_tahun_ini: true,
          sudah_terisi_aks_tahun_ini: true,
          payload_kesehatan_jiwa: null,
          payload_skilas: null,
          payload_aks: null,
        },
        {
          queueId: qK3V2.id,
          skipAnnualFollowUp: true,
          pencatatKaderId: kader.id,
          pencatatNamaSnapshot: kader.nama_kader,
        },
      );

      // Verifikasi arsip kunjungan 1 TIDAK berubah & kunjungan 2 punya snapshot terbaru!
      const hsV1 = await prisma.hasil_skrining.findFirstOrThrow({
        where: { riwayat_pendaftaran_id: rpK3V1.id, kategori_form_skrining: "Form Dewasa/Lansia" },
      });
      const hsV2 = await prisma.hasil_skrining.findFirstOrThrow({
        where: { riwayat_pendaftaran_id: rpK3V2.id, kategori_form_skrining: "Form Dewasa/Lansia" },
      });
      assert.deepEqual((hsV1.payload_jawaban as any).riwayat_keluarga_penyakit, ["Hipertensi"]);
      assert.deepEqual((hsV1.payload_jawaban as any).perilaku_berisiko_diri_sendiri, ["Merokok (TIDAK)"]);
      assert.equal((hsV1.payload_jawaban as any).puma_merokok, "Tidak = 0");

      assert.deepEqual((hsV2.payload_jawaban as any).riwayat_keluarga_penyakit, [
        "Hipertensi",
        "DM (Diabetes Melitus)",
      ]);
      assert.deepEqual((hsV2.payload_jawaban as any).riwayat_diri_sendiri, ["Stroke"]);
      assert.equal((hsV2.payload_jawaban as any).puma_merokok, "Tidak = 0", "PUMA tidak boleh ikut berubah diam-diam");

      // ── Skenario B: Fallback DESC & pembedaan null vs [] ──
      const wargaLegacy = await makeWarga("20", "1990-05-05", "PEREMPUAN");
      const emptyRes = await resolveRiwayatDanDataAwalForWarga({
        wargaId: wargaLegacy.id,
        isBayiBalitaApras: false,
        isAnakRemaja: false,
        isIbuHamil: false,
        isIbuNifasMenyusui: false,
        isDewasaLansia: true,
      });
      assert.equal(emptyRes.riwayatKeluargaPenyakit, null);
      assert.equal(emptyRes.riwayatDiriSendiri, null);
      assert.equal(emptyRes.perilakuBerisikoDiriSendiri, null);

      const rpLeg1 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaLegacy.id,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: "B-903",
          sasaran_saat_daftar: "Dewasa",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: lastMonth,
          waktu_daftar: lastMonth,
        },
      });
      const rpLeg2 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaLegacy.id,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: "B-904",
          sasaran_saat_daftar: "Dewasa",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: yesterday,
          waktu_daftar: yesterday,
        },
      });
      await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: rpLeg1.id,
          warga_id: wargaLegacy.id,
          tanggal_kunjungan: lastMonth,
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: {
            riwayat_keluarga_penyakit: ["Asma"],
            riwayat_diri_sendiri: ["Hipertensi"],
            perilaku_berisiko_diri_sendiri: ["Merokok (YA)"],
          },
          kesimpulan_rujukan: false,
        },
      });
      await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: rpLeg2.id,
          warga_id: wargaLegacy.id,
          tanggal_kunjungan: yesterday,
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: {
            riwayat_keluarga_penyakit: [],
            riwayat_diri_sendiri: [],
            perilaku_berisiko_diri_sendiri: [],
          },
          kesimpulan_rujukan: false,
        },
      });
      const fallbackDescRes = await resolveRiwayatDanDataAwalForWarga({
        wargaId: wargaLegacy.id,
        isBayiBalitaApras: false,
        isAnakRemaja: false,
        isIbuHamil: false,
        isIbuNifasMenyusui: false,
        isDewasaLansia: true,
      });
      assert.deepEqual(fallbackDescRes.riwayatKeluargaPenyakit, [], "Fallback wajib membaca baris TERBARU (DESC) dan mempertahankan []");
      assert.deepEqual(fallbackDescRes.riwayatDiriSendiri, []);
      assert.deepEqual(fallbackDescRes.perilakuBerisikoDiriSendiri, []);

      // ── Skenario C: Validasi antrean tidak aktif & salah sasaran ──
      const { q: qDone } = await makeActiveQueue(wargaLegacy.id, "KLUSTER_3", "Dewasa", 905, "SELESAI");
      await assert.rejects(
        () =>
          updateRiwayatDataAwalByQueue({
            queueId: qDone.id,
            payload: {
              category: "KLUSTER_3",
              blok: "K3_RIWAYAT_PERILAKU",
              data: {
                riwayat_keluarga_penyakit: [],
                riwayat_diri_sendiri: [],
                perilaku_berisiko_diri_sendiri: [],
              },
            },
            petugas: { kaderId: kader.id, namaSnapshot: kader.nama_kader },
            modul: "Meja Kluster 3",
          }),
        RiwayatDataAwalConflictError,
      );

      const wargaAr = await makeWarga("30", "2014-01-01", "LAKI_LAKI");
      const { q: qAr } = await makeActiveQueue(wargaAr.id, "KLUSTER_2", "Remaja", 906, "DIPANGGIL");
      await assert.rejects(
        () =>
          updateRiwayatDataAwalByQueue({
            queueId: qAr.id,
            payload: {
              category: "KLUSTER_2",
              blok: "K2_BAYI_BALITA_APRAS_DATA_AWAL",
              data: { berat_badan_lahir: 3.1, tinggi_badan_lahir: 49 },
            },
            petugas: { kaderId: kader.id, namaSnapshot: kader.nama_kader },
            modul: "Meja Kluster 2",
          }),
        RiwayatDataAwalForbiddenError,
      );

      // ── Skenario D: Koreksi Data Awal 3 Form Historis + menjaga siklus_reproduksi Ibu Hamil ──
      const wargaBba = await makeWarga("40", "2025-06-01", "PEREMPUAN");
      createdLogDescriptions.push(wargaBba.nama);
      const { q: qBba } = await makeActiveQueue(wargaBba.id, "KLUSTER_2", "Balita", 907, "SEDANG_DIPERIKSA");
      await updateRiwayatDataAwalByQueue({
        queueId: qBba.id,
        payload: {
          category: "KLUSTER_2",
          blok: "K2_BAYI_BALITA_APRAS_DATA_AWAL",
          data: { berat_badan_lahir: 3.25, tinggi_badan_lahir: 49.5 },
        },
        petugas: { kaderId: kader.id, namaSnapshot: kader.nama_kader },
        modul: "Meja Kluster 2",
      });
      const ctxBba = await getQueueScreeningContext(qBba.id, "KLUSTER_2");
      assert.equal(ctxBba.bbLahir, 3.25);
      assert.equal(ctxBba.tbLahir, 49.5);

      const wargaHamil = await makeWarga("50", "1996-03-10", "PEREMPUAN", "IBU_HAMIL");
      createdLogDescriptions.push(wargaHamil.nama);
      const siklus = await prisma.siklus_reproduksi.create({
        data: {
          warga_id: wargaHamil.id,
          is_active: true,
          tanggal_kunjungan_pertama: lastMonth,
          usia_kehamilan_awal: 12,
        },
      });
      const { q: qHamil } = await makeActiveQueue(wargaHamil.id, "KLUSTER_2", "Ibu Hamil", 908, "DIPANGGIL");
      await updateRiwayatDataAwalByQueue({
        queueId: qHamil.id,
        payload: {
          category: "KLUSTER_2",
          blok: "K2_IBU_HAMIL_DATA_AWAL",
          data: {
            jarak_anak_sebelumnya: "2 Tahun atau Lebih (≥ 24 Bulan)",
            hamil_anak_ke: 2,
            bb_sebelum_hamil: 53,
            tb_sebelum_hamil: 156,
          },
        },
        petugas: { kaderId: kader.id, namaSnapshot: kader.nama_kader },
        modul: "Meja Kluster 2",
      });
      const siklusAfter = await prisma.siklus_reproduksi.findUniqueOrThrow({
        where: { id_sesi_kehamilan: siklus.id_sesi_kehamilan },
      });
      assert.equal(siklusAfter.usia_kehamilan_awal, 12);
      assert.equal(
        siklusAfter.tanggal_kunjungan_pertama?.toISOString().slice(0, 10),
        lastMonth.toISOString().slice(0, 10),
      );

      const wargaNifas = await makeWarga("60", "1995-07-15", "PEREMPUAN", "IBU_NIFAS");
      createdLogDescriptions.push(wargaNifas.nama);
      const { q: qNifas } = await makeActiveQueue(wargaNifas.id, "KLUSTER_2", "Ibu Nifas", 909, "DIPANGGIL");
      await updateRiwayatDataAwalByQueue({
        queueId: qNifas.id,
        payload: {
          category: "KLUSTER_2",
          blok: "K2_IBU_NIFAS_MENYUSUI_DATA_AWAL",
          data: {
            anak_ke: 1,
            tempat_bersalin: "RSUD",
            cara_persalinan: "Persalinan dengan tindakan",
            bb_sebelum_hamil: 51,
            tb_sebelum_hamil: 154,
            tanggal_bersalin: lastMonth.toISOString().slice(0, 10),
          },
        },
        petugas: { kaderId: kader.id, namaSnapshot: kader.nama_kader },
        modul: "Meja Kluster 2",
      });
      const ctxNifas = await getQueueScreeningContext(qNifas.id, "KLUSTER_2");
      assert.equal(ctxNifas.data1xNifasMenyusui?.tempat_bersalin, "RSUD");
      assert.equal(ctxNifas.data1xNifasMenyusui?.cara_persalinan, "Persalinan dengan tindakan");

      // Cek log_aktivitas tercatat dengan kategori DATA_WARGA dan narasi berbeda
      const logs = await prisma.log_aktivitas.findMany({
        where: { nama_aktor_snapshot: kader.nama_kader },
      });
      assert.ok(logs.length >= 4);
      assert.ok(logs.every((l) => l.kategori_aktivitas === "DATA_WARGA"));
      assert.ok(logs.some((l) => l.deskripsi_aktivitas.includes("Memperbarui riwayat penyakit") && l.jenis_ikon_status === "INFO"));
      assert.ok(logs.some((l) => l.deskripsi_aktivitas.includes("data awal kelahiran") && l.jenis_ikon_status === "WARNING"));
      assert.ok(logs.some((l) => l.deskripsi_aktivitas.includes("data awal kehamilan") && l.jenis_ikon_status === "WARNING"));
      assert.ok(logs.some((l) => l.deskripsi_aktivitas.includes("data awal persalinan") && l.jenis_ikon_status === "WARNING"));

      // Cek simpanHasilSkriningK2 menyimpan snapshot ke kunjungan baru Ibu Hamil tanpa menyentuh siklus_reproduksi
      const rpHamilSave = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaHamil.id,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: "A-910",
          sasaran_saat_daftar: "Ibu Hamil",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: yesterday,
          waktu_daftar: yesterday,
        },
      });
      await simpanHasilSkriningK2(
        {
          payload_utama: {
            riwayat_pendaftaran_id: rpHamilSave.id,
            warga_id: wargaHamil.id,
            tanggal_kunjungan: yesterday.toISOString().slice(0, 10),
            kategori_form_skrining: "Form Ibu Hamil",
            payload_jawaban: {
              usia: 30,
              jarak_anak_sebelumnya: "Kehamilan Pertama (Belum ada anak)",
              hamil_anak_ke: 1,
              bb_sebelum_hamil: 48,
              tb_sebelum_hamil: 150,
              usia_kehamilan: 17,
              berat_badan: 58,
              lila: 25,
            },
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
            sesi_kehamilan_id: siklus.id_sesi_kehamilan,
          },
          usia_frontend: 30,
          sudah_terisi_kj_tahun_ini: true,
          payload_kesehatan_jiwa: null,
        },
        {
          skipAnnualFollowUp: true,
          pencatatKaderId: kader.id,
          pencatatNamaSnapshot: kader.nama_kader,
        },
      );
      const hsHamil = await prisma.hasil_skrining.findFirstOrThrow({
        where: { riwayat_pendaftaran_id: rpHamilSave.id, kategori_form_skrining: "Form Ibu Hamil" },
      });
      assert.equal((hsHamil.payload_jawaban as any).hamil_anak_ke, 2, "Snapshot kunjungan baru wajib mengikuti profil terbaru");
      assert.equal((hsHamil.payload_jawaban as any).bb_sebelum_hamil, 53);
    } finally {
      if (createdKaderIds.length > 0) {
        await prisma.log_aktivitas.deleteMany({
          where: { nama_aktor_snapshot: { in: [`Kader ${tag}`] } },
        });
      }
      if (createdQueueIds.length > 0) {
        await prisma.event_sinkronisasi_antrean.deleteMany({
          where: { antrean_id: { in: createdQueueIds } },
        });
      }
      if (createdWargaIds.length > 0) {
        await prisma.hasil_skrining.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.profil_riwayat_skrining_warga.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.antrean.deleteMany({ where: { riwayat_pendaftaran: { warga_id: { in: createdWargaIds } } } });
        await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.riwayat_pendaftaran.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.siklus_reproduksi.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.snapshot_sasaran_bulanan.deleteMany({ where: { warga_id: { in: createdWargaIds } } });
        await prisma.master_warga.deleteMany({ where: { id: { in: createdWargaIds } } });
      }
      if (createdKaderIds.length > 0) {
        await prisma.kader.deleteMany({ where: { id: { in: createdKaderIds } } });
      }

      const leftover = await prisma.master_warga.count({
        where: { nama: { startsWith: tag } },
      });
      const leftoverLogs = await prisma.log_aktivitas.count({
        where: { nama_aktor_snapshot: `Kader ${tag}` },
      });
      assert.equal(leftover, 0, "Data warga uji harus bersih");
      assert.equal(leftoverLogs, 0, "Data log uji harus bersih");
    }
  });
});
