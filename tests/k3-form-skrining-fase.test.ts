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

test("Kluster 3 Form Skrining — Transisi, Status, dan Validasi (§1, §2.1, §2.2, §2.3, §6.1, §6.2)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    getQueueScreeningContext,
    getOperationalDate,
  } = await import("../src/server/queue");
  const { simpanHasilSkriningK3 } = await import("../src/server/skrining");
  const {
    section1DewasaLansiaSchema,
    section2DewasaLansiaSchema,
    section1SkilasSchema,
    section1AksSchema,
  } = await import("../src/lib/validations/schema");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // 0. Cleanup active queues for Kluster 3 to allow callOperationalQueue
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: "KLUSTER_3",
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  // 1. Setup Test Warga: Dewasa (Usia 30 tahun)
  const tglLahirDewasa = new Date();
  tglLahirDewasa.setFullYear(tglLahirDewasa.getFullYear() - 30);

  const wargaDewasa = await prisma.master_warga.create({
    data: {
      nik: `7201${String(timestamp).slice(-12)}`,
      nama: `Dewasa Test K3 ${timestamp}`,
      no_kk: `7201${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirDewasa,
      rt_rw: "02/03",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_medis: null,
    },
  });

  // 2. Setup Test Warga: Anak di bawah 18 tahun (Usia 10 tahun) untuk pengujian penolakan usia K3
  const tglLahirAnak = new Date();
  tglLahirAnak.setFullYear(tglLahirAnak.getFullYear() - 10);

  const wargaAnak = await prisma.master_warga.create({
    data: {
      nik: `7202${String(timestamp).slice(-12)}`,
      nama: `Anak Test Reject K3 ${timestamp}`,
      no_kk: `7202${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirAnak,
      rt_rw: "02/03",
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keluarga: status_keluarga.ANAK,
      status_medis: null,
    },
  });

  let queueDewasaId: string;
  let regDewasaId: number;

  try {
    // 3. Register queue for Warga Dewasa (K3)
    const allocDewasa = await allocateQueueReceipt({
      idempotencyKey: `init-test-k3-${timestamp}`,
      wargaId: wargaDewasa.id,
    });
    const confDewasa = await confirmQueueReceipt(allocDewasa.allocationId);
    queueDewasaId = confDewasa.queueId;
    regDewasaId = confDewasa.registrationId;

    // ─── Subtest 1: URL Search Parameter & Status Sebelum Dipanggil (§2.1, §2.3, _Global/04 §10.2) ──
    await t.test("Status awal antrean adalah MENUNGGU dan tidak dapat dibuka sebelum dipanggil", async () => {
      const q = await prisma.antrean.findUniqueOrThrow({ where: { id: queueDewasaId } });
      assert.strictEqual(q.status, status_antrean.MENUNGGU, "Status awal harus MENUNGGU");

      await assert.rejects(
        async () => {
          await getQueueScreeningContext(queueDewasaId, "KLUSTER_3");
        },
        /Form skrining hanya dapat dibuka untuk antrean yang telah Dipanggil/,
        "Membuka form untuk antrean MENUNGGU wajib ditolak",
      );
    });

    // ─── Subtest 2: Pemanggilan Warga mengubah status MENUNGGU -> DIPANGGIL (§2.1) ──
    await t.test("Panggil Warga mengubah status antrean menjadi DIPANGGIL", async () => {
      const result = await callOperationalQueue(queueDewasaId, "KLUSTER_3");
      assert.ok(result.version, "Panggilan antrean harus menghasilkan versi sinkronisasi");

      const q = await prisma.antrean.findUniqueOrThrow({ where: { id: queueDewasaId } });
      assert.strictEqual(q.status, status_antrean.DIPANGGIL, "Status harus berubah menjadi DIPANGGIL");
    });

    // ─── Subtest 3: Status Saat Form Pertama Kali Dibuka & Area Identitas (§2.2, §2.3) ──
    await t.test("Render form mempertahankan status DIPANGGIL dan memuat nomor antrean prefix B", async () => {
      const ctx = await getQueueScreeningContext(queueDewasaId, "KLUSTER_3");
      assert.strictEqual(ctx.status, "DIPANGGIL", "Status context harus tetap DIPANGGIL saat form dibuka");
      assert.ok(ctx.nomorAntrean, "Nomor antrean harus tersedia di area identitas");
      assert.ok(
        ctx.nomorAntrean.startsWith("B-"),
        `Nomor antrean Kluster 3 wajib ber-prefix B (aktual: ${ctx.nomorAntrean})`,
      );
      assert.strictEqual(ctx.identity.nama, wargaDewasa.nama);
      assert.strictEqual(ctx.sasaranIndividu, "Dewasa");

      // Cek DB: status antrean di database TIDAK berubah hanya karena dibuka/dirender (§2.3)
      const q = await prisma.antrean.findUniqueOrThrow({ where: { id: queueDewasaId } });
      assert.strictEqual(q.status, status_antrean.DIPANGGIL, "Status di database harus tetap DIPANGGIL");
    });

    // ─── Subtest 4: Trigger Status SEDANG_DIPERIKSA Hanya dari Input Nyata (§6.1) ──
    await t.test("Status antrean berubah ke SEDANG_DIPERIKSA saat input nyata terjadi", async () => {
      const startResult = await startQueueScreening(queueDewasaId, "KLUSTER_3");
      assert.ok(startResult.version);

      const q = await prisma.antrean.findUniqueOrThrow({ where: { id: queueDewasaId } });
      assert.strictEqual(q.status, status_antrean.SEDANG_DIPERIKSA, "Status antrean harus menjadi SEDANG_DIPERIKSA");
    });

    // ─── Subtest 5: Frontend Validation Schemas (§6.2 Frontend Validation) ──
    await t.test("Validasi Frontend Zod menolak tanggal masa depan dan batas anatomis BB/TB", async () => {
      // Waktu ke Posyandu tidak boleh tanggal masa depan
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 3);
      const invalidDateRes = section1DewasaLansiaSchema.safeParse({
        waktu_ke_posyandu: futureDate.toISOString().slice(0, 10),
      });
      assert.strictEqual(invalidDateRes.success, false, "Tanggal masa depan harus ditolak oleh Section 1 schema");

      // Section 2 Antropometri: BB <= 1 kg atau TB <= 20 cm harus ditolak
      const invalidAntro = section2DewasaLansiaSchema.safeParse({
        berat_badan: 0.5,
        tinggi_badan: 15,
      });
      assert.strictEqual(invalidAntro.success, false, "BB <= 1 kg dan TB <= 20 cm harus ditolak");

      // Valid Antropometri
      const validAntro = section2DewasaLansiaSchema.safeParse({
        berat_badan: 65,
        tinggi_badan: 170,
      });
      assert.strictEqual(validAntro.success, true, "BB dan TB valid harus diterima");

      // SKILAS Section 1 schema
      const invalidSkilasDate = section1SkilasSchema.safeParse({
        waktu_ke_posyandu: futureDate.toISOString().slice(0, 10),
      });
      assert.strictEqual(invalidSkilasDate.success, false, "Tanggal masa depan SKILAS harus ditolak");

      // AKS Section 1 schema
      const invalidAksDate = section1AksSchema.safeParse({
        waktu_ke_posyandu: futureDate.toISOString().slice(0, 10),
      });
      assert.strictEqual(invalidAksDate.success, false, "Tanggal masa depan AKS harus ditolak");
    });

    // ─── Subtest 6: Backend Validation pada Proses Simpan (§6.2 Backend Validation) ──
    await t.test("Backend validation menolak form di luar otoritas Meja Kluster 3", async () => {
      await assert.rejects(
        async () => {
          await simpanHasilSkriningK3({
            payload_utama: {
              riwayat_pendaftaran_id: regDewasaId,
              warga_id: wargaDewasa.id,
              tanggal_kunjungan: new Date().toISOString().slice(0, 10),
              kategori_form_skrining: "Form Bayi/Balita/Apras" as any, // Bukan form K3
              payload_jawaban: {},
              kesimpulan_rujukan: false,
              indikator_tbc_positif: false,
              sesi_kehamilan_id: null,
            },
          });
        },
        /Meja Kluster 3 tidak berwenang memproses form skrining ini/,
        "Backend wajib menolak form di luar otoritas Meja Kluster 3 (§11.3)",
      );
    });

    await t.test("Backend validation menolak sasaran dengan usia di bawah 18 tahun (Security Override)", async () => {
      // Register antrean untuk anak
      const allocAnak = await allocateQueueReceipt({
        idempotencyKey: `init-test-anak-${timestamp}`,
        wargaId: wargaAnak.id,
      });
      const confAnak = await confirmQueueReceipt(allocAnak.allocationId);

      await assert.rejects(
        async () => {
          await simpanHasilSkriningK3({
            payload_utama: {
              riwayat_pendaftaran_id: confAnak.registrationId,
              warga_id: wargaAnak.id,
              tanggal_kunjungan: new Date().toISOString().slice(0, 10),
              kategori_form_skrining: "Form Dewasa/Lansia",
              payload_jawaban: { berat_badan: 50, tinggi_badan: 150 },
              kesimpulan_rujukan: false,
              indikator_tbc_positif: false,
              sesi_kehamilan_id: null,
            },
            usia_frontend: 25, // Spoofed age dari frontend
          });
        },
        /Form Dewasa\/Lansia hanya dapat diisi untuk sasaran berusia 18 tahun ke atas|Sasaran tidak memenuhi syarat/,
        "Backend wajib menolak usia < 18 tahun meskipun frontend mengirim usia dewasa (§7.2)",
      );
    });

    await t.test("Backend validation menolak nilai data klinis BB/TB yang melanggar batas anatomis", async () => {
      await assert.rejects(
        async () => {
          await simpanHasilSkriningK3({
            payload_utama: {
              riwayat_pendaftaran_id: regDewasaId,
              warga_id: wargaDewasa.id,
              tanggal_kunjungan: new Date().toISOString().slice(0, 10),
              kategori_form_skrining: "Form Dewasa/Lansia",
              payload_jawaban: { berat_badan: 0.8, tinggi_badan: 170 }, // BB <= 1
              kesimpulan_rujukan: false,
              indikator_tbc_positif: false,
              sesi_kehamilan_id: null,
            },
          });
        },
        /Berat Badan tidak valid atau tidak memenuhi batas rasionalitas anatomis/,
        "Backend wajib memvalidasi batas anatomis berat badan",
      );
    });

    // ─── Subtest 7: Penyimpanan Sukses, Snapshot Usia & Evaluasi Rujukan (§6.2, §6.3, §6.5) ──
    await t.test("Penyimpanan Form Dewasa/Lansia berhasil, snapshot usia tersimpan, dan status Selesai dengan Lewati susulan", async () => {
      const saveResult = await simpanHasilSkriningK3(
        {
          payload_utama: {
            riwayat_pendaftaran_id: regDewasaId,
            warga_id: wargaDewasa.id,
            tanggal_kunjungan: new Date().toISOString().slice(0, 10),
            kategori_form_skrining: "Form Dewasa/Lansia",
            payload_jawaban: {
              usia: 30,
              waktu_ke_posyandu: new Date().toISOString().slice(0, 10),
              berat_badan: 65,
              tinggi_badan: 170,
              tekanan_darah: "Tinggi (T)", // Menghasilkan kesimpulan rujukan
              gula_darah: "Normal (N)",
            },
            kesimpulan_rujukan: false, // Akan dievaluasi ulang oleh backend
            indikator_tbc_positif: false,
            sesi_kehamilan_id: null,
          },
          usia_frontend: 30,
        },
        { queueId: queueDewasaId, skipAnnualFollowUp: true },
      );

      assert.strictEqual(saveResult.baris_disimpan, 1, "Harus menyimpan 1 baris hasil_skrining");

      // Verifikasi di database: hasil_skrining tersimpan
      const record = await prisma.hasil_skrining.findFirstOrThrow({
        where: {
          warga_id: wargaDewasa.id,
          kategori_form_skrining: "Form Dewasa/Lansia",
        },
      });

      assert.strictEqual(record.kesimpulan_rujukan, true, "Backend wajib mengevaluasi kesimpulan_rujukan dari TD Tinggi");
      const pj = record.payload_jawaban as Record<string, unknown>;
      assert.strictEqual(pj["usia"], 30, "Usia wajib di-snapshot secara permanen di payload_jawaban (§16.4)");

      // Verifikasi status antrean di database telah menjadi SELESAI (§6.5)
      const q = await prisma.antrean.findUniqueOrThrow({ where: { id: queueDewasaId } });
      assert.strictEqual(q.status, status_antrean.SELESAI, "Status antrean harus menjadi SELESAI saat susulan dilewati");
    });
  } finally {
    // Cleanup test records
    await prisma.hasil_skrining.deleteMany({
      where: { warga_id: { in: [wargaDewasa.id, wargaAnak.id] } },
    });
    await prisma.antrean.deleteMany({
      where: { riwayat_pendaftaran: { warga_id: { in: [wargaDewasa.id, wargaAnak.id] } } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { warga_id: { in: [wargaDewasa.id, wargaAnak.id] } },
    });
    await prisma.alokasi_nomor_antrean.deleteMany({
      where: { warga_id: { in: [wargaDewasa.id, wargaAnak.id] } },
    });
    await prisma.master_warga.deleteMany({
      where: { id: { in: [wargaDewasa.id, wargaAnak.id] } },
    });
  }
});
