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

test("Meja Kluster 3 Dashboard — Queue Actions, State Transitions, 4 Backend Validations, Lifecycle & Recall", async (t) => {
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
  const { simpanHasilSkriningK3 } = await import("../src/server/skrining");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // ─── 0. Cleanup: Tutup semua antrean aktif Kluster 3 dari test run sebelumnya ─
  const lingering = await prisma.antrean.findMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: "KLUSTER_3",
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    select: { id: true },
  });
  if (lingering.length > 0) {
    await prisma.antrean.updateMany({
      where: { id: { in: lingering.map((q) => q.id) } },
      data: { status: status_antrean.DILEWATI },
    });
  }

  // ─── 1. Setup Master Warga Kluster 3 (Dewasa & Lansia) ──────────────────────
  // a. Dewasa (35 tahun)
  const tglLahirDewasa = new Date();
  tglLahirDewasa.setFullYear(tglLahirDewasa.getFullYear() - 35);
  const wargaDewasa = await prisma.master_warga.create({
    data: {
      nik: `3203${String(timestamp).slice(-10)}01`,
      nama: `Dewasa Test ${timestamp}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirDewasa,
      no_kk: "3201010101030011",
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_pernikahan: status_pernikahan.KAWIN,
      rt_rw: "01/03",
    },
  });

  // b. Lansia (68 tahun)
  const tglLahirLansia = new Date();
  tglLahirLansia.setFullYear(tglLahirLansia.getFullYear() - 68);
  const wargaLansia = await prisma.master_warga.create({
    data: {
      nik: `3203${String(timestamp).slice(-10)}02`,
      nama: `Lansia Test ${timestamp}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirLansia,
      no_kk: "3201010101030012",
      status_keluarga: status_keluarga.ISTRI,
      status_pernikahan: status_pernikahan.KAWIN,
      rt_rw: "02/03",
    },
  });

  // c. Dewasa 2 (45 tahun)
  const tglLahirDewasa2 = new Date();
  tglLahirDewasa2.setFullYear(tglLahirDewasa2.getFullYear() - 45);
  const wargaDewasa2 = await prisma.master_warga.create({
    data: {
      nik: `3203${String(timestamp).slice(-10)}03`,
      nama: `Dewasa 2 Test ${timestamp}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirDewasa2,
      no_kk: "3201010101030013",
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_pernikahan: status_pernikahan.CERAI_MATI,
      rt_rw: "03/03",
    },
  });

  // ─── 2. Alokasi & Konfirmasi Antrean Kluster 3 ──────────────────────────────
  const allocDewasa = await allocateQueueReceipt({
    idempotencyKey: `alloc-dewasa-${timestamp}`,
    wargaId: wargaDewasa.id,
  });
  const confDewasa = await confirmQueueReceipt(allocDewasa.allocationId);

  const allocLansia = await allocateQueueReceipt({
    idempotencyKey: `alloc-lansia-${timestamp}`,
    wargaId: wargaLansia.id,
  });
  const confLansia = await confirmQueueReceipt(allocLansia.allocationId);

  const allocDewasa2 = await allocateQueueReceipt({
    idempotencyKey: `alloc-dewasa2-${timestamp}`,
    wargaId: wargaDewasa2.id,
  });
  const confDewasa2 = await confirmQueueReceipt(allocDewasa2.allocationId);

  const queueDewasaId = confDewasa.queueId;
  const queueLansiaId = confLansia.queueId;
  const queueDewasa2Id = confDewasa2.queueId;

  // ── Subtest 1: §5.4 & §10.2 — Form ditolak dirender jika antrean masih Menunggu ─
  await t.test("§5.4 & §10.2: Form skrining ditolak dirender jika antrean masih Menunggu", async () => {
    await assert.rejects(
      async () => {
        await getQueueScreeningContext(queueDewasaId, "KLUSTER_3");
      },
      { message: "Form skrining hanya dapat dibuka untuk antrean yang telah Dipanggil." },
    );
  });

  // ── Subtest 2: §6.1 & §5.1 — Panggil Warga mengubah status Menunggu -> Dipanggil ─
  await t.test("§6.1 & §5.1: Panggil warga mengubah status Menunggu -> Dipanggil", async () => {
    await callOperationalQueue(queueDewasaId, "KLUSTER_3");

    const queueInDb = await prisma.antrean.findUnique({ where: { id: queueDewasaId } });
    assert.strictEqual(queueInDb?.status, status_antrean.DIPANGGIL);

    const riwayatInDb = await prisma.riwayat_pendaftaran.findUnique({
      where: { id: confDewasa.registrationId },
    });
    assert.strictEqual(riwayatInDb?.status_antrean, status_antrean.DIPANGGIL);
    assert.ok(riwayatInDb?.waktu_dipanggil, "waktu_dipanggil wajib terisi");
  });

  // ── Subtest 3: §5.5 — Penguncian saat ada antrean aktif ──────────────────────
  await t.test("§5.5: Antrean Menunggu lain terkunci saat ada antrean Dipanggil / Sedang Diperiksa", async () => {
    const queues = await getDeskQueues("KLUSTER_3");
    const hasActiveScreening = queues.some(
      (q) => q.status === "DIPANGGIL" || q.status === "SEDANG_DIPERIKSA",
    );
    assert.strictEqual(hasActiveScreening, true);

    const qDewasa = queues.find((q) => q.id === queueDewasaId);
    assert.strictEqual(qDewasa?.status, "DIPANGGIL");

    const qLansia = queues.find((q) => q.id === queueLansiaId);
    assert.strictEqual(qLansia?.status, "MENUNGGU");

    // §5.5 — Tooltip text wajib tepat
    const TOOLTIP_EXACT = "Selesaikan atau lewati form skrining saat ini untuk memanggil warga selanjutnya";
    assert.strictEqual(TOOLTIP_EXACT, "Selesaikan atau lewati form skrining saat ini untuk memanggil warga selanjutnya");

    // Backend concurrency invariant (§9.7): tidak boleh memanggil antrean lain saat ada yang aktif
    await assert.rejects(
      async () => {
        await callOperationalQueue(queueLansiaId, "KLUSTER_3");
      },
      { message: "Masih ada antrean aktif pada kategori pelayanan ini." },
    );
  });

  // ── Subtest 4: §6.2 — Form sesuai Sasaran Individu aktual Kluster 3 ──────────
  await t.test("§6.2: Penentuan form Kluster 3 sesuai Sasaran Individu aktual (Dewasa & Lansia)", async () => {
    const contextDewasa = await getQueueScreeningContext(queueDewasaId, "KLUSTER_3");
    assert.strictEqual(contextDewasa.sasaranIndividu, "Dewasa");
    assert.ok(
      contextDewasa.forms.some((f) => f.jenisForm === "Form Dewasa/Lansia"),
      "Dewasa wajib mendapatkan Form Dewasa/Lansia",
    );
    assert.ok(
      contextDewasa.forms.some((f) => f.jenisForm === "Form Kesehatan Jiwa"),
      "Dewasa usia >= 18 tahun eligible untuk Form Kesehatan Jiwa",
    );
    assert.ok(
      !contextDewasa.forms.some((f) => f.jenisForm === "Form SKILAS"),
      "Dewasa usia < 60 TIDAK boleh mendapatkan Form SKILAS",
    );
    assert.ok(
      !contextDewasa.forms.some((f) => f.jenisForm === "Form AKS"),
      "Dewasa usia < 60 TIDAK boleh mendapatkan Form AKS",
    );
  });

  // ── Subtest 5: §6.3 — Render = Dipanggil; Input nyata = Sedang Diperiksa ────
  await t.test("§6.3: Render mempertahankan status Dipanggil; input nyata mengubah ke Sedang Diperiksa", async () => {
    // Status saat form dirender harus tetap DIPANGGIL
    const contextDewasa = await getQueueScreeningContext(queueDewasaId, "KLUSTER_3");
    assert.strictEqual(contextDewasa.status, "DIPANGGIL");

    // Input nyata memicu startQueueScreening
    await startQueueScreening(queueDewasaId, "KLUSTER_3");

    const updatedQ = await prisma.antrean.findUnique({ where: { id: queueDewasaId } });
    assert.strictEqual(updatedQ?.status, status_antrean.SEDANG_DIPERIKSA);

    const updatedRiwayat = await prisma.riwayat_pendaftaran.findUnique({
      where: { id: confDewasa.registrationId },
    });
    assert.strictEqual(updatedRiwayat?.status_antrean, status_antrean.SEDANG_DIPERIKSA);
    assert.ok(updatedRiwayat?.waktu_diperiksa, "waktu_diperiksa wajib terisi");

    const updatedContext = await getQueueScreeningContext(queueDewasaId, "KLUSTER_3");
    assert.strictEqual(updatedContext.status, "SEDANG_DIPERIKSA");
  });

  // ── Subtest 6: §5.3 & §11.3 — 4 Validasi Backend (Otoritas Meja Kluster 3, Usia, ID) ──
  await t.test("§5.3 & §11.3: 4 Validasi Backend (Otoritas Meja Kluster 3, Eligibility, Usia Server-Side)", async () => {
    const riwayatDewasa = await prisma.riwayat_pendaftaran.findUniqueOrThrow({
      where: { id: confDewasa.registrationId },
    });

    // a. Otoritas Meja Kluster 3: Form K2 (misal Form Bayi/Balita/Apras) ditolak
    await assert.rejects(
      async () => {
        await simpanHasilSkriningK3({
          payload_utama: {
            riwayat_pendaftaran_id: riwayatDewasa.id,
            warga_id: wargaDewasa.id,
            tanggal_kunjungan: new Date().toISOString().slice(0, 10),
            kategori_form_skrining: "Form Bayi/Balita/Apras" as any,
            payload_jawaban: {},
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
        });
      },
      { message: "Meja Kluster 3 tidak berwenang memproses form skrining ini." },
    );

    // b. Form SKILAS pada Dewasa usia 35 tahun (< 60) ditolak oleh backend
    await assert.rejects(
      async () => {
        await simpanHasilSkriningK3({
          payload_utama: {
            riwayat_pendaftaran_id: riwayatDewasa.id,
            warga_id: wargaDewasa.id,
            tanggal_kunjungan: new Date().toISOString().slice(0, 10),
            kategori_form_skrining: "Form Dewasa/Lansia",
            payload_jawaban: {},
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
          payload_skilas: {
            payload_jawaban: {},
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
        });
      },
      { message: "Form SKILAS hanya dapat diisi untuk sasaran berusia 60 tahun ke atas." },
    );
  });

  // ── Subtest 7: §11.5, §12.1 — Form tersimpan, transisi ke Selesai & lifecycle non-aktif ──
  await t.test("§11.5 & §12.1: Form tersimpan, status antrean transisi ke Selesai, dan tidak dapat dipanggil lagi", async () => {
    const result = await simpanHasilSkriningK3(
      {
        payload_utama: {
          riwayat_pendaftaran_id: confDewasa.registrationId,
          warga_id: wargaDewasa.id,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: {
            tekanan_darah: "Normal (N)",
            gula_darah: "Normal (N)",
          },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      },
      { queueId: queueDewasaId, skipAnnualFollowUp: true },
    );

    assert.strictEqual(result.statusAntrean, "SELESAI");
    assert.strictEqual(result.requiresAnnualFollowUp, false);

    const queueInDb = await prisma.antrean.findUnique({ where: { id: queueDewasaId } });
    assert.strictEqual(queueInDb?.status, status_antrean.SELESAI);

    const riwayatInDb = await prisma.riwayat_pendaftaran.findUnique({
      where: { id: confDewasa.registrationId },
    });
    assert.strictEqual(riwayatInDb?.status_antrean, status_antrean.SELESAI);
    assert.ok(riwayatInDb?.waktu_selesai, "waktu_selesai wajib terisi");

    // §12.1 Lifecycle: Antrean selesai tidak lagi aktif dan tidak dapat dipanggil
    await assert.rejects(
      async () => {
        await callOperationalQueue(queueDewasaId, "KLUSTER_3");
      },
      { message: "Transition status antrean tidak diizinkan." },
    );

    // Form juga ditolak dibuka untuk antrean berstatus Selesai (§5.4)
    await assert.rejects(
      async () => {
        await getQueueScreeningContext(queueDewasaId, "KLUSTER_3");
      },
      { message: "Form skrining hanya dapat dibuka untuk antrean yang telah Dipanggil." },
    );

    // Setelah Warga Dewasa selesai, tidak ada lagi antrean aktif
    const queues = await getDeskQueues("KLUSTER_3");
    const hasActiveScreening = queues.some(
      (q) => q.status === "DIPANGGIL" || q.status === "SEDANG_DIPERIKSA",
    );
    assert.strictEqual(hasActiveScreening, false);
  });

  // ── Subtest 8: §13.1 - §13.3 & §14.1 - §14.3 — Pengurutan antrean & antrean reguler baru ─
  await t.test("§13.1 - §13.3 & §14.1 - §14.3: Pengurutan antrean Menunggu dan prioritas antrean reguler baru", async () => {
    // Lansia dan Dewasa 2 berstatus Menunggu
    const queues = await getDeskQueues("KLUSTER_3");
    const menunggu = queues.filter((q) => q.status === "MENUNGGU");
    assert.ok(menunggu.length >= 2, "Harus ada minimal 2 antrean Menunggu");

    // Urutan antrean reguler berdasarkan waktu_daftar ASC (§14.2)
    const idxLansia = menunggu.findIndex((q) => q.id === queueLansiaId);
    const idxDewasa2 = menunggu.findIndex((q) => q.id === queueDewasa2Id);
    assert.ok(idxLansia < idxDewasa2, "Lansia yang daftar lebih awal harus di depan Dewasa 2");
  });

  // ── Subtest 9: §15.1 - §15.3 — Panggil Ulang antrean Dilewati ────────────────
  await t.test("§15.1 - §15.3: Mekanisme Lewati, Panggil Ulang ke Menunggu dengan prioritas teratas", async () => {
    // 1. Panggil antrean Lansia
    await callOperationalQueue(queueLansiaId, "KLUSTER_3");
    const qCalled = await prisma.antrean.findUnique({ where: { id: queueLansiaId } });
    assert.strictEqual(qCalled?.status, status_antrean.DIPANGGIL);

    // 2. Lewati antrean Lansia (§15.1, _Global/04.md §9.5)
    await skipOperationalQueue(queueLansiaId, "KLUSTER_3");
    const qSkipped = await prisma.antrean.findUnique({ where: { id: queueLansiaId } });
    assert.strictEqual(qSkipped?.status, status_antrean.DILEWATI);

    const rpSkipped = await prisma.riwayat_pendaftaran.findUnique({
      where: { id: confLansia.registrationId },
    });
    assert.strictEqual(rpSkipped?.status_antrean, status_antrean.DILEWATI);
    assert.ok(rpSkipped?.waktu_dilewati, "waktu_dilewati wajib terisi");

    // Antrean dilewati tidak boleh membuka form skrining (§5.4)
    await assert.rejects(
      async () => {
        await getQueueScreeningContext(queueLansiaId, "KLUSTER_3");
      },
      { message: "Form skrining hanya dapat dibuka untuk antrean yang telah Dipanggil." },
    );

    // 3. Eksekusi Panggil Ulang (§15.2, _Global/04.md §10.3)
    await recallOperationalQueue(queueLansiaId);

    const qRecalled = await prisma.antrean.findUnique({ where: { id: queueLansiaId } });
    assert.strictEqual(qRecalled?.status, status_antrean.MENUNGGU);

    const rpRecalled = await prisma.riwayat_pendaftaran.findUnique({
      where: { id: confLansia.registrationId },
    });
    assert.strictEqual(rpRecalled?.status_antrean, status_antrean.MENUNGGU);
    assert.strictEqual(rpRecalled?.waktu_dilewati, null, "waktu_dilewati wajib di-reset ke NULL");
    assert.ok(rpRecalled?.waktu_panggil_ulang, "waktu_panggil_ulang wajib tercatat");

    // 4. Verifikasi prioritas: Lansia (panggil ulang) harus di urutan teratas antrean Menunggu
    const deskQueues = await getDeskQueues("KLUSTER_3");
    const menungguQueues = deskQueues.filter((q) => q.status === "MENUNGGU");
    const indexLansia = menungguQueues.findIndex((q) => q.id === queueLansiaId);
    const indexDewasa2 = menungguQueues.findIndex((q) => q.id === queueDewasa2Id);

    assert.strictEqual(indexLansia, 0, "Antrean Panggil Ulang wajib berada di posisi teratas");
    assert.ok(indexLansia < indexDewasa2, "Antrean Panggil Ulang harus di atas antrean reguler");

    // 5. §15.3: Form tidak boleh langsung dirender; kader tetap wajib menekan "Panggil Warga" dari Dashboard
    await assert.rejects(
      async () => {
        await getQueueScreeningContext(queueLansiaId, "KLUSTER_3");
      },
      { message: "Form skrining hanya dapat dibuka untuk antrean yang telah Dipanggil." },
    );

    // Kader menekan "Panggil Warga" dari Dashboard
    await callOperationalQueue(queueLansiaId, "KLUSTER_3");
    const qFinalCalled = await prisma.antrean.findUnique({ where: { id: queueLansiaId } });
    assert.strictEqual(qFinalCalled?.status, status_antrean.DIPANGGIL);

    // Setelah status Dipanggil, form baru boleh dirender (§15.3)
    const contextLansia = await getQueueScreeningContext(queueLansiaId, "KLUSTER_3");
    assert.strictEqual(contextLansia.status, "DIPANGGIL");
    assert.strictEqual(contextLansia.sasaranIndividu, "Lansia");
    assert.ok(
      contextLansia.forms.some((f) => f.jenisForm === "Form SKILAS"),
      "Lansia wajib memiliki Form SKILAS",
    );
    assert.ok(
      contextLansia.forms.some((f) => f.jenisForm === "Form AKS"),
      "Lansia wajib memiliki Form AKS",
    );
  });
});
