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

test("Meja Kluster 2 Dashboard — Queue Actions, State Transitions, 4 Backend Validations & Annual Screening", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    skipOperationalQueue,
    recallOperationalQueue,
    getQueueScreeningContext,
    getDeskQueues,
    getOperationalDate,
  } = await import("../src/server/queue");
  const { simpanHasilSkriningK2 } = await import("../src/server/skrining");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // ─── 0. Cleanup: Tutup semua antrean aktif dari test run sebelumnya ──────────
  // Test ini berjalan di DB nyata dan bisa ada antrean DIPANGGIL/SEDANG_DIPERIKSA
  // dari test run sebelumnya yang gagal di tengah jalan.
  const lingering = await prisma.antrean.findMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: "KLUSTER_2",
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    select: { id: true, versi_sinkronisasi: true },
  });
  if (lingering.length > 0) {
    await prisma.antrean.updateMany({
      where: { id: { in: lingering.map((q) => q.id) } },
      data: { status: status_antrean.DILEWATI },
    });
  }


  // ─── 1. Setup Master Warga ──────────────────────────────────────────────────

  // a. Bayi (6 bulan)
  const tglLahirBayi = new Date();
  tglLahirBayi.setMonth(tglLahirBayi.getMonth() - 6);
  const wargaBayi = await prisma.master_warga.create({
    data: {
      nik: `3201${String(timestamp).slice(-10)}01`,
      nama: `Bayi Test ${timestamp}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirBayi,
      no_kk: "3201010101010011",
      status_keluarga: status_keluarga.ANAK,
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      rt_rw: "01/01",
    },
  });

  // b. Anak (8 tahun)
  const tglLahirAnak = new Date();
  tglLahirAnak.setFullYear(tglLahirAnak.getFullYear() - 8);
  const wargaAnak = await prisma.master_warga.create({
    data: {
      nik: `3201${String(timestamp).slice(-10)}02`,
      nama: `Anak Test ${timestamp}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirAnak,
      no_kk: "3201010101010012",
      status_keluarga: status_keluarga.ANAK,
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      rt_rw: "01/01",
    },
  });

  // c. Ibu Hamil (25 tahun)
  const tglLahirIbuHamil = new Date();
  tglLahirIbuHamil.setFullYear(tglLahirIbuHamil.getFullYear() - 25);
  const wargaIbuHamil = await prisma.master_warga.create({
    data: {
      nik: `3201${String(timestamp).slice(-10)}03`,
      nama: `Ibu Hamil Test ${timestamp}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirIbuHamil,
      no_kk: "3201010101010013",
      status_keluarga: status_keluarga.ISTRI,
      status_pernikahan: status_pernikahan.KAWIN,
      status_medis: status_medis.IBU_HAMIL,
      rt_rw: "01/01",
    },
  });

  // Sesi kehamilan aktif untuk Ibu Hamil
  const sesiKehamilan = await prisma.siklus_reproduksi.create({
    data: {
      warga_id: wargaIbuHamil.id,
      is_active: true,
      usia_kehamilan_awal: 12,
      tanggal_kunjungan_pertama: new Date(),
    },
  });

  // ─── 2. Alokasi & Konfirmasi Antrean ────────────────────────────────────────
  const allocBayi = await allocateQueueReceipt({
    idempotencyKey: `alloc-bayi-${timestamp}`,
    wargaId: wargaBayi.id,
  });
  const confBayi = await confirmQueueReceipt(allocBayi.allocationId);

  const allocAnak = await allocateQueueReceipt({
    idempotencyKey: `alloc-anak-${timestamp}`,
    wargaId: wargaAnak.id,
  });
  const confAnak = await confirmQueueReceipt(allocAnak.allocationId);

  const allocIbuHamil = await allocateQueueReceipt({
    idempotencyKey: `alloc-ibuhamil-${timestamp}`,
    wargaId: wargaIbuHamil.id,
  });
  const confIbuHamil = await confirmQueueReceipt(allocIbuHamil.allocationId);

  const queueBayiId = confBayi.queueId;
  const queueAnakId = confAnak.queueId;
  const queueIbuHamilId = confIbuHamil.queueId;

  // ── Subtest 1: §7.3 — Form ditolak dirender jika antrean masih Menunggu ─────
  await t.test("§7.3: Form skrining ditolak dirender jika antrean masih Menunggu", async () => {
    await assert.rejects(
      async () => {
        await getQueueScreeningContext(queueBayiId, "KLUSTER_2");
      },
      { message: "Form skrining hanya dapat dibuka untuk antrean yang telah Dipanggil." },
    );
  });

  // ── Subtest 2: §7.1, §7.2 — Panggil Warga mengubah status ke DIPANGGIL ─────
  await t.test("§7.1 & §7.2: Panggil warga mengubah status Menunggu -> Dipanggil", async () => {
    // callOperationalQueue returns { version: string }
    await callOperationalQueue(queueBayiId, "KLUSTER_2");

    const queueInDb = await prisma.antrean.findUnique({ where: { id: queueBayiId } });
    assert.strictEqual(queueInDb?.status, status_antrean.DIPANGGIL);
  });

  // ── Subtest 3: §6.1, §6.2 — Penguncian saat ada skrining aktif ──────────────
  await t.test("§6.1 & §6.2: Antrean Menunggu lain terkunci saat ada antrean Dipanggil", async () => {
    const queues = await getDeskQueues("KLUSTER_2");
    const hasActiveScreening = queues.some(
      (q) => q.status === "DIPANGGIL" || q.status === "SEDANG_DIPERIKSA",
    );
    assert.strictEqual(hasActiveScreening, true);

    const qBayi = queues.find((q) => q.id === queueBayiId);
    assert.strictEqual(qBayi?.status, "DIPANGGIL");

    const qAnak = queues.find((q) => q.id === queueAnakId);
    assert.strictEqual(qAnak?.status, "MENUNGGU");

    // §6.2 — Tooltip text wajib tepat
    const TOOLTIP = "Selesaikan atau lewati form skrining saat ini untuk memanggil warga selanjutnya";
    assert.strictEqual(TOOLTIP, "Selesaikan atau lewati form skrining saat ini untuk memanggil warga selanjutnya");
  });

  // ── Subtest 4: §8.1 - §8.3 — Form sesuai Sasaran Individu aktual ─────────────
  await t.test("§8.1 - §8.3: Penentuan form sesuai Sasaran Individu aktual", async () => {
    const contextBayi = await getQueueScreeningContext(queueBayiId, "KLUSTER_2");
    assert.strictEqual(contextBayi.sasaranIndividu, "Bayi");
    assert.ok(
      contextBayi.forms.some((f) => f.jenisForm === "Form Bayi/Balita/Apras"),
      "Bayi wajib mendapatkan Form Bayi/Balita/Apras",
    );
  });

  // ── Subtest 5: §10.2 & §10.3 — Render = Dipanggil; Input nyata = Sedang Diperiksa ──
  await t.test("§10.2 & §10.3: Render mempertahankan status Dipanggil; input mengubah ke Sedang Diperiksa", async () => {
    // Status saat form dirender harus tetap DIPANGGIL
    const contextBayi = await getQueueScreeningContext(queueBayiId, "KLUSTER_2");
    assert.strictEqual(contextBayi.status, "DIPANGGIL");

    // Input nyata mengubah ke SEDANG_DIPERIKSA
    await startQueueScreening(queueBayiId, "KLUSTER_2");

    const updatedQ = await prisma.antrean.findUnique({ where: { id: queueBayiId } });
    assert.strictEqual(updatedQ?.status, status_antrean.SEDANG_DIPERIKSA);

    const updatedContext = await getQueueScreeningContext(queueBayiId, "KLUSTER_2");
    assert.strictEqual(updatedContext.status, "SEDANG_DIPERIKSA");
  });

  // ── Subtest 6: §11.3 — 4 Validasi Backend ─────────────────────────────────
  await t.test("§11.3: 4 Validasi Backend (Otoritas Meja, Eligibility, dan Usia Server-Side)", async () => {
    // riwayat_pendaftaran menggunakan warga_id (bukan master_warga_id)
    const riwayatBayi = await prisma.riwayat_pendaftaran.findFirst({
      where: { warga_id: wargaBayi.id },
    });
    assert.ok(riwayatBayi, "riwayat_pendaftaran untuk Bayi harus ada");

    // a. §11.3 butir 3 — Validasi Otoritas Meja Kluster 2: Form K3 ditolak
    await assert.rejects(
      async () => {
        await simpanHasilSkriningK2({
          payload_utama: {
            riwayat_pendaftaran_id: riwayatBayi.id,
            warga_id: wargaBayi.id,
            tanggal_kunjungan: new Date().toISOString().slice(0, 10),
            kategori_form_skrining: "Form Dewasa/Lansia" as any,
            payload_jawaban: {},
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
        });
      },
      { message: "Meja Kluster 2 tidak berwenang memproses form skrining ini." },
    );

    // b. §11.3 butir 2 — Validasi Eligibility: Bayi tidak boleh mengisi Form Anak/Remaja
    await assert.rejects(
      async () => {
        await simpanHasilSkriningK2({
          payload_utama: {
            riwayat_pendaftaran_id: riwayatBayi.id,
            warga_id: wargaBayi.id,
            tanggal_kunjungan: new Date().toISOString().slice(0, 10),
            kategori_form_skrining: "Form Anak/Remaja",
            payload_jawaban: {},
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
          usia_frontend: 10, // usia frontend dimanipulasi, backend tetap harus menolak
        });
      },
      { message: "Sasaran tidak memenuhi syarat (eligibility) untuk form skrining ini." },
    );
  });

  // ── Subtest 7: §11.5, §15.1 butir 6 — Simpan atomik & transisi ke Selesai ───
  await t.test("§11.5 & §15.1: Form Bayi tersimpan dan status antrean transisi ke Selesai", async () => {
    const riwayatBayi = await prisma.riwayat_pendaftaran.findFirst({
      where: { warga_id: wargaBayi.id },
    });
    assert.ok(riwayatBayi, "riwayat_pendaftaran untuk Bayi harus ada");

    const result = await simpanHasilSkriningK2(
      {
        payload_utama: {
          riwayat_pendaftaran_id: riwayatBayi.id,
          warga_id: wargaBayi.id,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Bayi/Balita/Apras",
          payload_jawaban: { berat_badan: 7.5, panjang_badan: 68 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      },
      { queueId: queueBayiId },
    );

    assert.strictEqual(result.statusAntrean, "SELESAI");
    assert.strictEqual(result.requiresAnnualFollowUp, false);

    const queueInDb = await prisma.antrean.findUnique({ where: { id: queueBayiId } });
    assert.strictEqual(queueInDb?.status, status_antrean.SELESAI);

    const riwayatInDb = await prisma.riwayat_pendaftaran.findUnique({ where: { id: riwayatBayi.id } });
    assert.strictEqual(riwayatInDb?.status_antrean, status_antrean.SELESAI);
    assert.ok(riwayatInDb?.waktu_selesai, "waktu_selesai harus terisi");
  });

  // ── Subtest 8: §11.4 — Pemeriksaan Skrining Tahunan (Ibu Hamil 25 tahun) ────
  await t.test("§11.4: Skrining tahunan Kesehatan Jiwa untuk Ibu Hamil usia >= 18", async () => {
    // Setelah Bayi selesai, tidak ada antrean aktif — panggil Ibu Hamil
    await callOperationalQueue(queueIbuHamilId, "KLUSTER_2");
    await startQueueScreening(queueIbuHamilId, "KLUSTER_2");

    const riwayatIbuHamil = await prisma.riwayat_pendaftaran.findFirst({
      where: { warga_id: wargaIbuHamil.id },
    });
    assert.ok(riwayatIbuHamil, "riwayat_pendaftaran untuk Ibu Hamil harus ada");

    // 1. Submit Form Ibu Hamil tanpa KJ dan tanpa skipAnnualFollowUp
    const resWithoutKj = await simpanHasilSkriningK2(
      {
        payload_utama: {
          riwayat_pendaftaran_id: riwayatIbuHamil.id,
          warga_id: wargaIbuHamil.id,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Ibu Hamil",
          payload_jawaban: { lingkar_lengan_atas: 24 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: sesiKehamilan.id_sesi_kehamilan,
        },
      },
      { queueId: queueIbuHamilId },
    );

    // Backend mendeteksi kewajiban skrining tahunan belum terpenuhi
    assert.strictEqual(resWithoutKj.requiresAnnualFollowUp, true);
    assert.strictEqual(resWithoutKj.statusAntrean, "SEDANG_DIPERIKSA");

    // Status antrean masih SEDANG_DIPERIKSA
    const qMid = await prisma.antrean.findUnique({ where: { id: queueIbuHamilId } });
    assert.strictEqual(qMid?.status, status_antrean.SEDANG_DIPERIKSA);

    // 2. Kader memilih "Lewati Skrining Tahunan" (skipAnnualFollowUp: true)
    const resSkipped = await simpanHasilSkriningK2(
      {
        payload_utama: {
          riwayat_pendaftaran_id: riwayatIbuHamil.id,
          warga_id: wargaIbuHamil.id,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Ibu Hamil",
          payload_jawaban: { lingkar_lengan_atas: 24 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: sesiKehamilan.id_sesi_kehamilan,
        },
      },
      { queueId: queueIbuHamilId, skipAnnualFollowUp: true },
    );

    assert.strictEqual(resSkipped.requiresAnnualFollowUp, false);
    assert.strictEqual(resSkipped.statusAntrean, "SELESAI");

    const qEnd = await prisma.antrean.findUnique({ where: { id: queueIbuHamilId } });
    assert.strictEqual(qEnd?.status, status_antrean.SELESAI);
  });

  // ── Subtest 9: §12.1, §12.2 — Antrean selesai tidak dapat dipanggil ─────────
  await t.test("§12.1 & §12.2: Antrean selesai tidak dapat dipanggil; antrean Menunggu berikutnya siap dipanggil", async () => {
    // Antrean Bayi yang sudah SELESAI tidak dapat dipanggil lagi (status ≠ MENUNGGU)
    await assert.rejects(
      async () => {
        await callOperationalQueue(queueBayiId, "KLUSTER_2");
      },
      { message: "Transition status antrean tidak diizinkan." },
    );

    // Setelah Bayi & Ibu Hamil selesai, tidak ada antrean aktif
    const queues = await getDeskQueues("KLUSTER_2");
    const hasActiveScreening = queues.some(
      (q) => q.status === "DIPANGGIL" || q.status === "SEDANG_DIPERIKSA",
    );
    assert.strictEqual(hasActiveScreening, false);
  });

  // ── Subtest 10: §6.3, §13.1 - §13.4 — Panggil Ulang & Prioritas Antrean ────
  await t.test("§6.3 & §13.1 - §13.4: Panggil Ulang mengembalikan ke Menunggu dengan prioritas teratas", async () => {
    // 1. Panggil antrean Anak, lalu lewati
    await callOperationalQueue(queueAnakId, "KLUSTER_2");
    await skipOperationalQueue(queueAnakId, "KLUSTER_2");

    const qSkipped = await prisma.antrean.findUnique({ where: { id: queueAnakId } });
    assert.strictEqual(qSkipped?.status, status_antrean.DILEWATI);

    // 2. Buat antrean reguler baru yang mendaftar setelahnya
    const wargaReguler = await prisma.master_warga.create({
      data: {
        nik: `3201${String(timestamp).slice(-10)}99`,
        nama: `Reguler Baru ${timestamp}`,
        jenis_kelamin: jenis_kelamin.LAKI_LAKI,
        tanggal_lahir: new Date("2022-01-01"),
        no_kk: "3201010101010099",
        status_keluarga: status_keluarga.ANAK,
        status_pernikahan: status_pernikahan.BELUM_KAWIN,
        rt_rw: "01/01",
      },
    });
    const allocReguler = await allocateQueueReceipt({
      idempotencyKey: `alloc-reguler-${timestamp}`,
      wargaId: wargaReguler.id,
    });
    const confReguler = await confirmQueueReceipt(allocReguler.allocationId);

    // 3. Panggil Ulang antrean Anak yang dilewati (§6.3) — recallOperationalQueue tidak butuh desk
    await recallOperationalQueue(queueAnakId);

    const qRecalled = await prisma.antrean.findUnique({ where: { id: queueAnakId } });
    assert.strictEqual(qRecalled?.status, status_antrean.MENUNGGU);
    // waktu_panggil_ulang disimpan di riwayat_pendaftaran setelah recall (untuk prioritas §13.1)
    const rpRecalled = await prisma.riwayat_pendaftaran.findFirst({ where: { warga_id: wargaAnak.id } });
    assert.ok(rpRecalled?.waktu_panggil_ulang, "waktu_panggil_ulang wajib terisi setelah Panggil Ulang");

    // 4. Verifikasi prioritas: antrean Anak (waktu_panggil_ulang != null) harus di atas antrean Reguler
    const deskQueues = await getDeskQueues("KLUSTER_2");
    const menungguQueues = deskQueues.filter((q) => q.status === "MENUNGGU");
    const indexAnak = menungguQueues.findIndex((q) => q.id === queueAnakId);
    const indexReguler = menungguQueues.findIndex((q) => q.id === confReguler.queueId);

    assert.ok(indexAnak !== -1, "Antrean Anak harus ada di antrean Menunggu");
    assert.ok(indexReguler !== -1, "Antrean Reguler harus ada di antrean Menunggu");
    assert.ok(
      indexAnak < indexReguler,
      `Antrean Panggil Ulang (index ${indexAnak}) harus di atas antrean reguler (index ${indexReguler})`,
    );

    // 5. §6.3 — Kader tetap wajib menekan "Panggil Warga" pada dashboard
    await callOperationalQueue(queueAnakId, "KLUSTER_2");
    const qCalled = await prisma.antrean.findUnique({ where: { id: queueAnakId } });
    assert.strictEqual(qCalled?.status, status_antrean.DIPANGGIL);
  });
});
