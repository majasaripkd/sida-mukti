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
  kategori_pelayanan_skrining,
} from "@prisma/client";

import {
  getAudioManager,
  COOLDOWN_DURATION_MS,
} from "../src/lib/audio-manager";

test("Kluster 3 Form Skrining — State & Transition Rules (§16) dan Invariants & Constraints Wajib (§17)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    skipOperationalQueue,
    recallOperationalQueue,
    getQueueScreeningContext,
    getQueueSynchronizationSnapshot,
    getOperationalDate,
  } = await import("../src/server/queue");
  const {
    simpanHasilSkriningK3,
    cekKewajibanSkriningTahunanK3,
  } = await import("../src/server/skrining");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // 0. Reset antrean aktif Kluster 3 untuk lingkungan pengujian bersih
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: kategori_pelayanan_skrining.KLUSTER_3,
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  // Setup Warga Uji 1: Dewasa (32 tahun)
  const tglLahirDewasa = new Date();
  tglLahirDewasa.setFullYear(tglLahirDewasa.getFullYear() - 32);

  const warga1 = await prisma.master_warga.create({
    data: {
      nik: `7391${String(timestamp).slice(-12)}`,
      nama: `Warga Test State Transitions ${timestamp}`,
      no_kk: `7391${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirDewasa,
      rt_rw: "01/03",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_medis: null,
    },
  });

  // Setup Warga Uji 2: Dewasa (40 tahun) untuk pengujian Single Active Queue Invariant
  const tglLahirWarga2 = new Date();
  tglLahirWarga2.setFullYear(tglLahirWarga2.getFullYear() - 40);

  const warga2 = await prisma.master_warga.create({
    data: {
      nik: `7392${String(timestamp).slice(-12)}`,
      nama: `Warga Test Invariant Concurrent ${timestamp}`,
      no_kk: `7392${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirWarga2,
      rt_rw: "02/03",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
      status_medis: null,
    },
  });

  // Daftarkan antrean untuk kedua warga
  const alloc1 = await allocateQueueReceipt({
    idempotencyKey: `k3-state-1-${timestamp}`,
    wargaId: warga1.id,
  });
  const conf1 = await confirmQueueReceipt(alloc1.allocationId);
  const queue1Id = conf1.queueId;
  const reg1Id = conf1.registrationId;

  const alloc2 = await allocateQueueReceipt({
    idempotencyKey: `k3-state-2-${timestamp}`,
    wargaId: warga2.id,
  });
  const conf2 = await confirmQueueReceipt(alloc2.allocationId);
  const queue2Id = conf2.queueId;
  const reg2Id = conf2.registrationId;

  // Mock global window & audio untuk pengetesan audio
  const mockSessionStorage: Record<string, string> = {};
  let mockSpeaking = false;
  const mockSpeechSynthesis = {
    get speaking() {
      return mockSpeaking;
    },
    speak: (utterance: any) => {
      mockSpeaking = true;
      setTimeout(() => {
        mockSpeaking = false;
        utterance.onend?.();
      }, 30);
    },
    cancel: () => {
      mockSpeaking = false;
    },
  };
  const mockWindow = {
    sessionStorage: {
      getItem: (key: string) => mockSessionStorage[key] ?? null,
      setItem: (key: string, val: string) => {
        mockSessionStorage[key] = val;
      },
      removeItem: (key: string) => {
        delete mockSessionStorage[key];
      },
    },
    addEventListener: () => { },
    removeEventListener: () => { },
    speechSynthesis: mockSpeechSynthesis,
  };
  const origWindowDesc = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    value: mockWindow,
    configurable: true,
    writable: true,
  });
  const origUrlDesc = Object.getOwnPropertyDescriptor(globalThis, "URL");
  const mockURL = {
    ...globalThis.URL,
    createObjectURL: () => `blob:mock-k3-audio-${Math.random()}`,
    revokeObjectURL: () => { },
  };
  Object.defineProperty(globalThis, "URL", {
    value: mockURL,
    configurable: true,
    writable: true,
  });

  t.after(async () => {
    // Restore Globals
    if (origWindowDesc) Object.defineProperty(globalThis, "window", origWindowDesc);
    else delete (globalThis as any).window;
    if (origUrlDesc) Object.defineProperty(globalThis, "URL", origUrlDesc);

    // Cleanup DB
    await prisma.hasil_skrining.deleteMany({
      where: { warga_id: { in: [warga1.id, warga2.id] } },
    });
    await prisma.antrean.deleteMany({
      where: { id: { in: [queue1Id, queue2Id] } },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { id: { in: [reg1Id, reg2Id] } },
    });
    await prisma.alokasi_nomor_antrean.deleteMany({
      where: { warga_id: { in: [warga1.id, warga2.id] } },
    });
    await prisma.master_warga.deleteMany({
      where: { id: { in: [warga1.id, warga2.id] } },
    });
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // §16.1 State Awal Setelah Pemanggilan & Validasi Backend ID Antrean (§10.2)
  // ═════════════════════════════════════════════════════════════════════════════
  await t.test("§16.1 & §10.2: Status Menunggu tidak dapat membuka form; Panggil Warga mengubah menjadi DIPANGGIL dan form render mempertahankan DIPANGGIL", async () => {
    // 1. Menunggu: getQueueScreeningContext menolak pembukaan form (_Global/04 §10.2)
    await assert.rejects(
      async () => {
        await getQueueScreeningContext(queue1Id, "KLUSTER_3");
      },
      /Form skrining hanya dapat dibuka untuk antrean yang telah Dipanggil/,
      "Status Menunggu wajib ditolak untuk render form skrining",
    );

    // 2. Pemanggilan warga dari Dashboard: status antrean -> DIPANGGIL
    const callRes = await callOperationalQueue(queue1Id, "KLUSTER_3");
    assert.ok(callRes.version, "Panggil warga harus menghasilkan versi sinkronisasi");

    const qCalled = await prisma.antrean.findUniqueOrThrow({ where: { id: queue1Id } });
    const regCalled = await prisma.riwayat_pendaftaran.findUniqueOrThrow({ where: { id: reg1Id } });

    assert.strictEqual(qCalled.status, status_antrean.DIPANGGIL);
    assert.strictEqual(regCalled.status_antrean, status_antrean.DIPANGGIL);
    assert.ok(regCalled.waktu_dipanggil instanceof Date, "waktu_dipanggil wajib terisi");

    // 3. Form dibuka / dirender: status tetap "DIPANGGIL" (§16.1 & §17 butir 1)
    const ctx = await getQueueScreeningContext(queue1Id, "KLUSTER_3");
    assert.strictEqual(ctx.status, "DIPANGGIL", "Form dibuka wajib mempertahankan status DIPANGGIL");

    // 4. Public Queue Display menampilkan nomor antrean aktif K3 (_Global/04 §9.6 & _Global/01 §1.4)
    const displaySnapshot1 = await getQueueSynchronizationSnapshot(["KLUSTER_3"]);
    const k3Display1 = displaySnapshot1.categories.find((c) => c.category === "KLUSTER_3");
    assert.strictEqual(k3Display1?.activeQueueNumber, qCalled.nomor_antrean);
    assert.strictEqual(k3Display1?.formattedActiveQueueNumber, `B-${String(qCalled.nomor_antrean).padStart(3, "0")}`);
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // §17 Invariant: Single Active Queue per Kategori Pelayanan (_Global/04 §9.7 & _Global/02 §10.5)
  // ═════════════════════════════════════════════════════════════════════════════
  await t.test("§17 Invariant & _Global/04 §9.7: Hanya boleh ada 1 antrean aktif (Dipanggil/Sedang Diperiksa) pada Kluster 3 sekaligus", async () => {
    // queue1 saat ini berstatus DIPANGGIL. Upaya memanggil queue2 WAJIB ditolak backend
    await assert.rejects(
      async () => {
        await callOperationalQueue(queue2Id, "KLUSTER_3");
      },
      /Masih ada antrean aktif pada kategori pelayanan ini/,
      "Request panggil kedua harus ditolak secara atomik sampai antrean aktif pertama selesai atau dilewati",
    );
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // §16.5 Re-Call Tidak Mengubah State & §17 butir 4-7 Audio Rules
  // ═════════════════════════════════════════════════════════════════════════════
  await t.test("§16.5 & §17 butir 4-7: Re-Call di form skrining hanya memutar audio dan TIDAK mengubah state/waktu_dipanggil", async () => {
    const regBefore = await prisma.riwayat_pendaftaran.findUniqueOrThrow({ where: { id: reg1Id } });
    const originalWaktuDipanggil = regBefore.waktu_dipanggil?.getTime();
    assert.ok(originalWaktuDipanggil);

    const audioMgr = getAudioManager();
    audioMgr.init();
    const played = await audioMgr.recallQueueAudio("KLUSTER_3", `B-${String(conf1.queueNumber).padStart(3, "0")}`);
    assert.strictEqual(played, true);

    const regAfter = await prisma.riwayat_pendaftaran.findUniqueOrThrow({ where: { id: reg1Id } });
    const qAfter = await prisma.antrean.findUniqueOrThrow({ where: { id: queue1Id } });

    assert.strictEqual(qAfter.status, status_antrean.DIPANGGIL);
    assert.strictEqual(regAfter.status_antrean, status_antrean.DIPANGGIL);
    assert.strictEqual(
      regAfter.waktu_dipanggil?.getTime(),
      originalWaktuDipanggil,
      "Penekanan ulang Panggil Warga di form TIDAK BOLEH memperbarui waktu_dipanggil (_Global/02 §10.11)",
    );

    // Verifikasi cooldown 5 detik diterapkan (§17 butir 7)
    assert.strictEqual(COOLDOWN_DURATION_MS, 5000);
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // §16.2 Transition ke Pemeriksaan & Idempotensi (§16.2 & §17 butir 2)
  // ═════════════════════════════════════════════════════════════════════════════
  await t.test("§16.2: Input nyata mengubah status DIPANGGIL -> SEDANG_DIPERIKSA dan pencatatan waktu_diperiksa bersifat idempoten", async () => {
    const startRes = await startQueueScreening(queue1Id, "KLUSTER_3");
    assert.ok(startRes.version);

    const qDiperiksa = await prisma.antrean.findUniqueOrThrow({ where: { id: queue1Id } });
    const regDiperiksa = await prisma.riwayat_pendaftaran.findUniqueOrThrow({ where: { id: reg1Id } });

    assert.strictEqual(qDiperiksa.status, status_antrean.SEDANG_DIPERIKSA);
    assert.strictEqual(regDiperiksa.status_antrean, status_antrean.SEDANG_DIPERIKSA);
    assert.ok(regDiperiksa.waktu_diperiksa instanceof Date);
    const originalWaktuDiperiksa = regDiperiksa.waktu_diperiksa.getTime();

    // Idempotensi: Panggilan kedua startQueueScreening tidak melempar error dan tidak menimpa waktu_diperiksa
    const startRes2 = await startQueueScreening(queue1Id, "KLUSTER_3");
    assert.ok(startRes2.version);

    const regDiperiksa2 = await prisma.riwayat_pendaftaran.findUniqueOrThrow({ where: { id: reg1Id } });
    assert.strictEqual(
      regDiperiksa2.waktu_diperiksa?.getTime(),
      originalWaktuDiperiksa,
      "Idempotent: waktu_diperiksa tidak boleh ditimpa oleh pemanggilan berulang",
    );

    // Public Queue Display tetap menampilkan antrean saat Sedang Diperiksa (_Global/04 §9.6)
    const displaySnapshot2 = await getQueueSynchronizationSnapshot(["KLUSTER_3"]);
    const k3Display2 = displaySnapshot2.categories.find((c) => c.category === "KLUSTER_3");
    assert.strictEqual(k3Display2?.activeQueueNumber, qDiperiksa.nomor_antrean);
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // §16.3 & §16.6 Penyimpanan Sebagian vs Lewati Skrining Susulan
  // ═════════════════════════════════════════════════════════════════════════════
  await t.test("§16.3 & §16.6: Simpan form utama menahan status Sedang Diperiksa saat ada susulan; Lewati susulan menuntaskan antrean ke Selesai", async () => {
    // 1. Simpan form utama Dewasa/Lansia tanpa form susulan (KJ belum terisi)
    const payloadDewasa = {
      payload_utama: {
        riwayat_pendaftaran_id: reg1Id,
        warga_id: warga1.id,
        tanggal_kunjungan: new Date().toISOString().slice(0, 10),
        kategori_form_skrining: "Form Dewasa/Lansia" as const,
        payload_jawaban: {
          usia: 32,
          berat_badan: 65,
          tinggi_badan: 170,
          lingkar_perut: 80,
          tekanan_darah: "Normal (Sistol < 120 dan Diastol < 80)",
          gula_darah: "Gula Darah Sewaktu",
          nilai_gula_darah: 95,
        },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
        sesi_kehamilan_id: null,
      },
      usia_frontend: 32,
      sudah_terisi_kj_tahun_ini: false,
      sudah_terisi_skilas_tahun_ini: true,
      sudah_terisi_aks_tahun_ini: true,
      payload_kesehatan_jiwa: null,
      payload_skilas: null,
      payload_aks: null,
    };

    // Simpan tahap 1 (belum tuntas): requiresAnnualFollowUp = true
    const res1 = await simpanHasilSkriningK3(payloadDewasa, {
      queueId: queue1Id,
      skipAnnualFollowUp: false,
    });
    assert.strictEqual(res1.requiresAnnualFollowUp, true);
    assert.strictEqual(res1.statusAntrean, "SEDANG_DIPERIKSA");

    // Verifikasi di DB: antrean TETAP SEDANG_DIPERIKSA (§16.3: tidak boleh Selesai sebelum semua terpenuhi)
    const qMid = await prisma.antrean.findUniqueOrThrow({ where: { id: queue1Id } });
    const regMid = await prisma.riwayat_pendaftaran.findUniqueOrThrow({ where: { id: reg1Id } });
    assert.strictEqual(qMid.status, status_antrean.SEDANG_DIPERIKSA);
    assert.strictEqual(regMid.status_antrean, status_antrean.SEDANG_DIPERIKSA);
    assert.strictEqual(regMid.waktu_selesai, null);

    // 2. Kader memilih "Lewati" pada pop-up susulan (§16.6): skipAnnualFollowUp = true
    const resSkip = await simpanHasilSkriningK3(payloadDewasa, {
      queueId: queue1Id,
      skipAnnualFollowUp: true,
    });
    assert.strictEqual(resSkip.statusAntrean, "SELESAI");

    // Verifikasi di DB: antrean menjadi SELESAI dan waktu_selesai terisi dalam atomic transaction
    const qFinal = await prisma.antrean.findUniqueOrThrow({ where: { id: queue1Id } });
    const regFinal = await prisma.riwayat_pendaftaran.findUniqueOrThrow({ where: { id: reg1Id } });
    assert.strictEqual(qFinal.status, status_antrean.SELESAI);
    assert.strictEqual(regFinal.status_antrean, status_antrean.SELESAI);
    assert.ok(regFinal.waktu_selesai instanceof Date, "waktu_selesai wajib terisi saat Selesai (_Global/02 §10.9)");

    // Verifikasi bahwa kewajiban tahunan di backend TETAP BELUM TERPENUHI (§16.6 & §17 butir 18)
    const kewajibanCheck = await cekKewajibanSkriningTahunanK3(warga1.id);
    assert.strictEqual(
      kewajibanCheck.hasPendingAnnualScreening,
      true,
      "Lewati susulan TIDAK BOLEH menuntaskan kewajiban tahunan di backend (§16.6)",
    );
    assert.deepStrictEqual(kewajibanCheck.pendingForms, ["Form Kesehatan Jiwa"]);

    // Public Queue Display: Setelah Selesai, antrean aktif Kluster 3 dikosongkan (null) (_Global/04 §9.6)
    const displaySnapshotSelesai = await getQueueSynchronizationSnapshot(["KLUSTER_3"]);
    const k3DisplaySelesai = displaySnapshotSelesai.categories.find((c) => c.category === "KLUSTER_3");
    assert.strictEqual(
      k3DisplaySelesai?.activeQueueNumber,
      null,
      "Nomor antrean aktif pada Public Queue Display wajib dikosongkan setelah Selesai",
    );
    assert.strictEqual(k3DisplaySelesai?.formattedActiveQueueNumber, null);
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // §16.4 Transition ke Dilewati dari Form Skrining & Re-Call Antrean Dilewati (§10.3)
  // ═════════════════════════════════════════════════════════════════════════════
  await t.test("§16.4 & §10.3: Dilewati mengalihkan ke Antrean Dilewati, mencatat waktu_dilewati; Panggil Ulang mereset ke Menunggu", async () => {
    // Sekarang queue1 telah Selesai, sehingga queue2 dapat dipanggil (Single Active Queue Invariant)
    await callOperationalQueue(queue2Id, "KLUSTER_3");
    const q2Called = await prisma.antrean.findUniqueOrThrow({ where: { id: queue2Id } });
    assert.strictEqual(q2Called.status, status_antrean.DIPANGGIL);

    // Di form skrining, kader memilih "Lewati" dan mengonfirmasi "Ya" (§16.4)
    const skipRes = await skipOperationalQueue(queue2Id, "KLUSTER_3");
    assert.ok(skipRes.version);

    const q2Dilewati = await prisma.antrean.findUniqueOrThrow({ where: { id: queue2Id } });
    const reg2Dilewati = await prisma.riwayat_pendaftaran.findUniqueOrThrow({ where: { id: reg2Id } });

    assert.strictEqual(q2Dilewati.status, status_antrean.DILEWATI);
    assert.strictEqual(reg2Dilewati.status_antrean, status_antrean.DILEWATI);
    assert.ok(reg2Dilewati.waktu_dilewati instanceof Date, "waktu_dilewati wajib terisi (_Global/02 §10.8)");

    // Tidak ada hasil skrining yang disimpan (§16.4)
    const countHasilWarga2 = await prisma.hasil_skrining.count({ where: { warga_id: warga2.id } });
    assert.strictEqual(countHasilWarga2, 0, "Dilewati tidak boleh menghasilkan record di hasil_skrining");

    // Public Queue Display: Nomor antrean aktif dikosongkan setelah Dilewati (_Global/04 §9.6)
    const displaySnapshotDilewati = await getQueueSynchronizationSnapshot(["KLUSTER_3"]);
    const k3DisplayDilewati = displaySnapshotDilewati.categories.find((c) => c.category === "KLUSTER_3");
    assert.strictEqual(k3DisplayDilewati?.activeQueueNumber, null);

    // Setelah Dilewati, form skrining tidak dapat dibuka kembali (_Global/04 §10.2)
    await assert.rejects(
      async () => {
        await getQueueScreeningContext(queue2Id, "KLUSTER_3");
      },
      /Form skrining hanya dapat dibuka untuk antrean yang telah Dipanggil/,
      "Antrean berstatus Dilewati dilarang untuk render form skrining",
    );

    // Panggil Ulang dari Tab Antrean Dilewati Meja Pendaftaran (_Global/04 §10.3 & _Global/02 §10.10)
    const recallRes = await recallOperationalQueue(queue2Id);
    assert.ok(recallRes.version);

    const q2Recalled = await prisma.antrean.findUniqueOrThrow({ where: { id: queue2Id } });
    const reg2Recalled = await prisma.riwayat_pendaftaran.findUniqueOrThrow({ where: { id: reg2Id } });

    assert.strictEqual(q2Recalled.status, status_antrean.MENUNGGU, "Status antrean dikembalikan menjadi Menunggu");
    assert.strictEqual(reg2Recalled.status_antrean, status_antrean.MENUNGGU);
    assert.strictEqual(reg2Recalled.waktu_dilewati, null, "waktu_dilewati wajib di-reset menjadi NULL (_Global/02 §10.10)");
    assert.ok(reg2Recalled.waktu_panggil_ulang instanceof Date, "waktu_panggil_ulang wajib dicatat");
  });
});
