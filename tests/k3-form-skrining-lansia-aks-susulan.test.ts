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

test("Kluster 3 Form Skrining Lansia, Form AKS, & Alur Susulan (§8.2, §8.3, §10.2, §11, §12, _Global/K3_Aks.md)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    getOperationalDate,
  } = await import("../src/server/queue");
  const {
    cekKewajibanSkriningTahunanK3,
    simpanHasilSkriningK3,
    getRiwayatSkriningK3,
  } = await import("../src/server/skrining");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // Reset existing active queues for Kluster 3 to prevent interference
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: "KLUSTER_3",
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  // Setup Test Warga Lansia (65 tahun) tanpa No. HP
  const tglLahirLansia = new Date();
  tglLahirLansia.setFullYear(tglLahirLansia.getFullYear() - 65);

  const wargaLansia = await prisma.master_warga.create({
    data: {
      nik: `7388${String(timestamp).slice(-12)}`,
      nama: `Warga Lansia AKS Test ${timestamp}`,
      no_kk: `7388${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirLansia,
      rt_rw: "02/03",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
      status_medis: null,
      no_hp: null, // intentionally null for testing no_hp sync
    },
  });

  // Setup Test Warga Dewasa (30 tahun) untuk pengujian batasan usia Form AKS
  const tglLahirDewasa = new Date();
  tglLahirDewasa.setFullYear(tglLahirDewasa.getFullYear() - 30);

  const wargaDewasa = await prisma.master_warga.create({
    data: {
      nik: `7389${String(timestamp).slice(-12)}`,
      nama: `Warga Dewasa AKS Guard ${timestamp}`,
      no_kk: `7389${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirDewasa,
      rt_rw: "02/03",
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keluarga: status_keluarga.ANAK,
      status_medis: null,
      no_hp: null,
    },
  });

  let queueLansiaId: string;
  let regLansiaId: number;

  try {
    // ─── Test 1: §8.2 & §8.3 — Mapping Kewajiban Skrining Lansia ────────────
    await t.test("§8.2: Sasaran Individu Lansia memiliki 3 kewajiban tahunan: KJ, SKILAS, AKS", async () => {
      const kewajiban = await cekKewajibanSkriningTahunanK3(wargaLansia.id);
      assert.strictEqual(kewajiban.hasPendingAnnualScreening, true);
      assert.deepStrictEqual(kewajiban.pendingForms, [
        "Form Kesehatan Jiwa",
        "Form SKILAS",
        "Form AKS",
      ]);
      assert.deepStrictEqual(kewajiban.completedForms, []);
    });

    // ─── Test 2: Batasan Usia Form AKS (hanya usia ≥ 60) ────────────────────
    await t.test("§4.5: Form AKS ditolak oleh backend jika usia < 60 tahun", async () => {
      const allocDewasa = await allocateQueueReceipt({
        idempotencyKey: `init-dewasa-aks-${timestamp}`,
        wargaId: wargaDewasa.id,
      });
      const confirmedDewasa = await confirmQueueReceipt(allocDewasa.allocationId);

      await assert.rejects(
        async () => {
          await simpanHasilSkriningK3({
            payload_utama: {
              riwayat_pendaftaran_id: confirmedDewasa.registrationId,
              warga_id: wargaDewasa.id,
              tanggal_kunjungan: operationalDate.toISOString().slice(0, 10),
              kategori_form_skrining: "Form Dewasa/Lansia",
              payload_jawaban: {
                usia: 30,
                berat_badan: 60,
                tinggi_badan: 165,
                tekanan_darah: "Normal",
                gula_darah: "Normal",
              },
              kesimpulan_rujukan: false,
              indikator_tbc_positif: false,
            },
            payload_aks: {
              payload_jawaban: {
                usia: 30,
                total_skor: 20,
              },
              kesimpulan_rujukan: false,
              indikator_tbc_positif: false,
            },
          });
        },
        /Form AKS hanya dapat diisi untuk sasaran berusia 60 tahun ke atas/
      );
    });

    // ─── Test 3: Form AKS Validasi Tanggal Masa Depan ───────────────────────
    await t.test("K3_Aks.md §Section 1: Waktu ke Posyandu di masa depan wajib ditolak backend", async () => {
      const allocLansia = await allocateQueueReceipt({
        idempotencyKey: `init-lansia-aks-${timestamp}`,
        wargaId: wargaLansia.id,
      });
      const confirmedLansia = await confirmQueueReceipt(allocLansia.allocationId);
      queueLansiaId = confirmedLansia.queueId;
      regLansiaId = confirmedLansia.registrationId;

      await callOperationalQueue(queueLansiaId, "KLUSTER_3");
      await startQueueScreening(queueLansiaId, "KLUSTER_3");

      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 2);
      const tomorrowIso = tomorrow.toISOString().slice(0, 10);

      await assert.rejects(
        async () => {
          await simpanHasilSkriningK3(
            {
              payload_utama: {
                riwayat_pendaftaran_id: regLansiaId,
                warga_id: wargaLansia.id,
                tanggal_kunjungan: operationalDate.toISOString().slice(0, 10),
                kategori_form_skrining: "Form Dewasa/Lansia",
                payload_jawaban: {
                  usia: 65,
                  berat_badan: 55,
                  tinggi_badan: 155,
                  tekanan_darah: "Normal",
                  gula_darah: "Normal",
                },
                kesimpulan_rujukan: false,
                indikator_tbc_positif: false,
              },
              payload_aks: {
                payload_jawaban: {
                  usia: 65,
                  waktu_ke_posyandu: tomorrowIso,
                  total_skor: 20,
                },
                kesimpulan_rujukan: false,
                indikator_tbc_positif: false,
              },
            },
            { queueId: queueLansiaId }
          );
        },
        /Waktu ke Posyandu pada Form AKS tidak boleh berada di masa depan/
      );
    });

    // ─── Test 4: Alur Susulan Berantai & Urutan Pengisian (§10.2 & §11.2) ────
    await t.test("§10.2 & §11.2: Alur susulan sekuensial KJ -> SKILAS -> AKS dan penyelesaian antrean", async () => {
      // Langkah 1: Simpan form utama Form Dewasa/Lansia
      const resUtama = await simpanHasilSkriningK3(
        {
          payload_utama: {
            riwayat_pendaftaran_id: regLansiaId,
            warga_id: wargaLansia.id,
            tanggal_kunjungan: operationalDate.toISOString().slice(0, 10),
            kategori_form_skrining: "Form Dewasa/Lansia",
            payload_jawaban: {
              usia: 65,
              berat_badan: 55,
              tinggi_badan: 155,
              tekanan_darah: "Normal",
              gula_darah: "Normal",
            },
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
        },
        { queueId: queueLansiaId }
      );

      // Status antrean TETAP SEDANG_DIPERIKSA karena masih ada kewajiban susulan (§11.2)
      assert.strictEqual(resUtama.requiresAnnualFollowUp, true);
      assert.strictEqual(resUtama.statusAntrean, "SEDANG_DIPERIKSA");
      // Urutan pertama: Form Kesehatan Jiwa (§10.2 butir 1)
      assert.strictEqual(resUtama.followUpForm, "Form Kesehatan Jiwa");
      assert.deepStrictEqual(resUtama.pendingAnnualForms, [
        "Form Kesehatan Jiwa",
        "Form SKILAS",
        "Form AKS",
      ]);

      const q1 = await prisma.antrean.findUnique({ where: { id: queueLansiaId } });
      assert.strictEqual(q1?.status, status_antrean.SEDANG_DIPERIKSA);

      // Langkah 2: Simpan susulan 1 — Form Kesehatan Jiwa
      const resKj = await simpanHasilSkriningK3(
        {
          payload_utama: {
            riwayat_pendaftaran_id: regLansiaId,
            warga_id: wargaLansia.id,
            tanggal_kunjungan: operationalDate.toISOString().slice(0, 10),
            kategori_form_skrining: "Form Dewasa/Lansia",
            payload_jawaban: { usia: 65 },
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
          payload_kesehatan_jiwa: {
            payload_jawaban: {
              usia: 65,
              perasaan_sedih: "Tidak",
              hilang_minat: "Tidak",
            },
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
        },
        { queueId: queueLansiaId }
      );

      // Status antrean TETAP SEDANG_DIPERIKSA karena SKILAS & AKS belum selesai
      assert.strictEqual(resKj.requiresAnnualFollowUp, true);
      assert.strictEqual(resKj.statusAntrean, "SEDANG_DIPERIKSA");
      // Urutan kedua: Form SKILAS (§10.2 butir 2)
      assert.strictEqual(resKj.followUpForm, "Form SKILAS");
      assert.deepStrictEqual(resKj.pendingAnnualForms, [
        "Form SKILAS",
        "Form AKS",
      ]);

      const q2 = await prisma.antrean.findUnique({ where: { id: queueLansiaId } });
      assert.strictEqual(q2?.status, status_antrean.SEDANG_DIPERIKSA);

      // Langkah 3: Simpan susulan 2 — Form SKILAS
      const resSkilas = await simpanHasilSkriningK3(
        {
          payload_utama: {
            riwayat_pendaftaran_id: regLansiaId,
            warga_id: wargaLansia.id,
            tanggal_kunjungan: operationalDate.toISOString().slice(0, 10),
            kategori_form_skrining: "Form Dewasa/Lansia",
            payload_jawaban: { usia: 65 },
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
          payload_skilas: {
            payload_jawaban: {
              usia: 65,
              waktu_ke_posyandu: operationalDate.toISOString().slice(0, 10),
              orientasi_waktu_tempat: "Salah",
            },
            kesimpulan_rujukan: true,
            indikator_tbc_positif: false,
          },
        },
        { queueId: queueLansiaId }
      );

      // Status antrean TETAP SEDANG_DIPERIKSA karena AKS belum selesai
      assert.strictEqual(resSkilas.requiresAnnualFollowUp, true);
      assert.strictEqual(resSkilas.statusAntrean, "SEDANG_DIPERIKSA");
      // Urutan ketiga: Form AKS (§10.2 butir 3)
      assert.strictEqual(resSkilas.followUpForm, "Form AKS");
      assert.deepStrictEqual(resSkilas.pendingAnnualForms, ["Form AKS"]);

      const q3 = await prisma.antrean.findUnique({ where: { id: queueLansiaId } });
      assert.strictEqual(q3?.status, status_antrean.SEDANG_DIPERIKSA);

      // Langkah 4: Simpan susulan 3 — Form AKS (form terakhir yang wajib dan eligible)
      // Uji juga sinkronisasi no_hp ke master_warga dan snapshot usia
      const resAks = await simpanHasilSkriningK3(
        {
          payload_utama: {
            riwayat_pendaftaran_id: regLansiaId,
            warga_id: wargaLansia.id,
            tanggal_kunjungan: operationalDate.toISOString().slice(0, 10),
            kategori_form_skrining: "Form Dewasa/Lansia",
            payload_jawaban: { usia: 65 },
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
          payload_aks: {
            payload_jawaban: {
              usia: 65,
              no_hp: "081299887766",
              waktu_ke_posyandu: operationalDate.toISOString().slice(0, 10),
              // Skor < 20: menguji evaluasi kesimpulan_rujukan otomatis
              bab: "Skor 1: Kadang-kadang tak terkendali (1x/minggu)",
              bak: "Skor 1: Kadang-kadang tak terkendali (hanya 1x/24 jam)",
              membersihkan_diri: "Skor 0: Butuh pertolongan orang lain",
              penggunaan_wc: "Skor 1: Perlu pertolongan pada beberapa kegiatan tetapi dapat mengerjakan sendiri beberapa kegiatan yang lain",
              makan_minum: "Skor 1: Perlu ditolong memotong makanan",
              bergerak: "Skor 1: Perlu banyak bantuan untuk bisa duduk (2 orang)",
              berjalan: "Skor 1: Bisa (pindah) dengan kursi roda",
              berpakaian: "Skor 1: Sebagian dibantu (misal mengancing baju)",
              naik_turun_tangga: "Skor 0: Tidak mampu",
              mandi: "Skor 0: Tergantung orang lain",
              total_skor: 7, // Berat (B=5-8) < 20 -> Wajib Rujuk!
              tingkat_ketergantungan: "Berat (B=5-8)",
              edukasi: "Ya",
              keterangan_edukasi: "Diberikan edukasi mobilitas dan pendampingan keluarga.",
              rujuk: "Ya",
              keterangan_rujuk: "Dirujuk ke Puskesmas untuk evaluasi geriatri lanjutan.",
            },
            kesimpulan_rujukan: true,
            indikator_tbc_positif: false,
          },
        },
        { queueId: queueLansiaId }
      );

      // Karena Form AKS adalah form susulan terakhir, status antrean otomatis SELESAI (§11.2)
      assert.strictEqual(resAks.requiresAnnualFollowUp, false);
      assert.strictEqual(resAks.statusAntrean, "SELESAI");
      assert.deepStrictEqual(resAks.pendingAnnualForms, []);

      const q4 = await prisma.antrean.findUnique({ where: { id: queueLansiaId } });
      assert.strictEqual(q4?.status, status_antrean.SELESAI);

      const rpFinal = await prisma.riwayat_pendaftaran.findUnique({
        where: { id: regLansiaId },
      });
      assert.strictEqual(rpFinal?.status_antrean, status_antrean.SELESAI);
      assert.ok(rpFinal?.waktu_selesai !== null);

      // Verifikasi sinkronisasi No. HP ke master_warga
      const updatedWarga = await prisma.master_warga.findUnique({
        where: { id: wargaLansia.id },
      });
      assert.strictEqual(updatedWarga?.no_hp, "081299887766");

      // Verifikasi baris hasil_skrining Form AKS
      const hasilAks = await prisma.hasil_skrining.findUnique({
        where: {
          warga_id_tanggal_kunjungan_kategori_form_skrining: {
            warga_id: wargaLansia.id,
            tanggal_kunjungan: operationalDate,
            kategori_form_skrining: "Form AKS",
          },
        },
      });
      assert.ok(hasilAks !== null);
      assert.strictEqual(hasilAks.kesimpulan_rujukan, true); // skor 7 < 20 -> Wajib Rujuk
      assert.strictEqual(hasilAks.indikator_tbc_positif, false);
      assert.strictEqual(hasilAks.sesi_kehamilan_id, null);
      assert.strictEqual(hasilAks.riwayat_pendaftaran_id, regLansiaId);

      const pjAks = hasilAks.payload_jawaban as Record<string, unknown>;
      assert.strictEqual(pjAks.usia, 65); // snapshot usia terverifikasi
      assert.strictEqual(pjAks.total_skor, 7);
      assert.strictEqual(pjAks.tingkat_ketergantungan, "Berat (B=5-8)");
    });

    // ─── Test 5: §8.3 — Seluruh Kewajiban Telah Terpenuhi ────────────────────
    await t.test("§8.3: Form yang telah selesai pada tahun berjalan tidak ditawarkan kembali", async () => {
      const kewajibanSetelahSelesai = await cekKewajibanSkriningTahunanK3(wargaLansia.id);
      assert.strictEqual(kewajibanSetelahSelesai.hasPendingAnnualScreening, false);
      assert.deepStrictEqual(kewajibanSetelahSelesai.pendingForms, []);
      assert.strictEqual(kewajibanSetelahSelesai.completedForms.length, 3);
      assert.ok(kewajibanSetelahSelesai.completedForms.includes("Form Kesehatan Jiwa"));
      assert.ok(kewajibanSetelahSelesai.completedForms.includes("Form SKILAS"));
      assert.ok(kewajibanSetelahSelesai.completedForms.includes("Form AKS"));
    });

    // ─── Test 6: Tombol "Skrining" pada Riwayat Skrining Hilang Saat Tuntas ──
    await t.test("§15.1 & §15.2: Tombol Skrining dihilangkan saat semua kewajiban tahunan tuntas", async () => {
      const riwayat = await getRiwayatSkriningK3({ tab: "riwayat-hari-ini" });
      const itemLansia = riwayat.items.find((i) => i.wargaId === wargaLansia.id);
      assert.ok(itemLansia !== undefined);
      assert.strictEqual(itemLansia.hasPendingAnnualScreening, false);
      assert.deepStrictEqual(itemLansia.pendingForms, []);
      assert.strictEqual(itemLansia.pendingForm, null);
    });

    // ─── Test 7: Uji Tombol Lewati pada Alur Susulan (§12.1 & §12.2) ─────────
    await t.test("§12.1 & §12.2: Tombol Lewati menyelesaikan antrean tapi kewajiban tahunan TETAP belum tuntas", async () => {
      // Buat warga lansia baru yang belum pernah skrining
      const wargaLansia2 = await prisma.master_warga.create({
        data: {
          nik: `7387${String(timestamp).slice(-12)}`,
          nama: `Warga Lansia Lewati Test ${timestamp}`,
          no_kk: `7387${String(timestamp).slice(-12)}`,
          jenis_kelamin: jenis_kelamin.LAKI_LAKI,
          tanggal_lahir: tglLahirLansia,
          rt_rw: "01/01",
          status_pernikahan: status_pernikahan.KAWIN,
          status_keluarga: status_keluarga.KEPALA_KELUARGA,
          status_medis: null,
        },
      });

      const alloc2 = await allocateQueueReceipt({
        idempotencyKey: `init-lansia2-aks-${timestamp}`,
        wargaId: wargaLansia2.id,
      });
      const confirmed2 = await confirmQueueReceipt(alloc2.allocationId);

      await callOperationalQueue(confirmed2.queueId, "KLUSTER_3");
      await startQueueScreening(confirmed2.queueId, "KLUSTER_3");

      // Simpan form utama Dewasa/Lansia dengan skipAnnualFollowUp = true (kader menekan "Lewati" pada pop-up susulan)
      const resLewati = await simpanHasilSkriningK3(
        {
          payload_utama: {
            riwayat_pendaftaran_id: confirmed2.registrationId,
            warga_id: wargaLansia2.id,
            tanggal_kunjungan: operationalDate.toISOString().slice(0, 10),
            kategori_form_skrining: "Form Dewasa/Lansia",
            payload_jawaban: {
              usia: 65,
              berat_badan: 62,
              tinggi_badan: 160,
              tekanan_darah: "Normal",
              gula_darah: "Normal",
            },
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
        },
        { queueId: confirmed2.queueId, skipAnnualFollowUp: true }
      );

      // Antrean berstatus SELESAI (§12.1 butir 2)
      assert.strictEqual(resLewati.statusAntrean, "SELESAI");
      assert.strictEqual(resLewati.requiresAnnualFollowUp, false);

      const qStatus = await prisma.antrean.findUnique({
        where: { id: confirmed2.queueId },
      });
      assert.strictEqual(qStatus?.status, status_antrean.SELESAI);

      // Dampak terhadap kewajiban tahunan: TETAP BELUM TERPENUHI (§12.2)
      const kewajibanMasihPending = await cekKewajibanSkriningTahunanK3(wargaLansia2.id);
      assert.strictEqual(kewajibanMasihPending.hasPendingAnnualScreening, true);
      assert.deepStrictEqual(kewajibanMasihPending.pendingForms, [
        "Form Kesehatan Jiwa",
        "Form SKILAS",
        "Form AKS",
      ]);

      // Pada Riwayat Skrining, tombol "Skrining" TETAP MUNCUL DINAMIS (§13.1, §13.2)
      const riwayat = await getRiwayatSkriningK3({ tab: "riwayat-hari-ini" });
      const itemWarga2 = riwayat.items.find((i) => i.wargaId === wargaLansia2.id);
      assert.ok(itemWarga2 !== undefined);
      assert.strictEqual(itemWarga2.hasPendingAnnualScreening, true);
      assert.deepStrictEqual(itemWarga2.pendingForms, [
        "Form Kesehatan Jiwa",
        "Form SKILAS",
        "Form AKS",
      ]);

      // Cleanup wargaLansia2
      await prisma.hasil_skrining.deleteMany({ where: { warga_id: wargaLansia2.id } });
      await prisma.antrean.deleteMany({ where: { id: confirmed2.queueId } });
      await prisma.alokasi_nomor_antrean.deleteMany({ where: { id: alloc2.allocationId } });
      await prisma.riwayat_pendaftaran.deleteMany({ where: { id: confirmed2.registrationId } });
      await prisma.master_warga.delete({ where: { id: wargaLansia2.id } });
    });
  } finally {
    // Cleanup Warga Lansia & Dewasa
    const targetWargaIds = [wargaLansia.id, wargaDewasa.id];
    await prisma.hasil_skrining.deleteMany({
      where: { warga_id: { in: targetWargaIds } },
    });
    const rps = await prisma.riwayat_pendaftaran.findMany({
      where: { warga_id: { in: targetWargaIds } },
      select: { id: true },
    });
    const rpIds = rps.map((r) => r.id);
    if (rpIds.length > 0) {
      await prisma.antrean.deleteMany({
        where: { riwayat_pendaftaran_id: { in: rpIds } },
      });
    }
    if (queueLansiaId!) {
      await prisma.antrean.deleteMany({ where: { id: queueLansiaId } });
    }
    await prisma.alokasi_nomor_antrean.deleteMany({
      where: { warga_id: { in: targetWargaIds } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { warga_id: { in: targetWargaIds } },
    });
    await prisma.master_warga.deleteMany({
      where: { id: { in: targetWargaIds } },
    });
  }
});
