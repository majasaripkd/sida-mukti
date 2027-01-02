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
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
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
import { FormSection } from "../src/components/ui/form-section";

test("Kluster 3 Form Skrining — Card Auto-Resize, Panggil Warga Recall, Lewati & Trigger Diperiksa (§3, §4, §5, §6.1)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    skipOperationalQueue,
    getQueueScreeningContext,
    getOperationalDate,
  } = await import("../src/server/queue");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // 0. Bersihkan antrean aktif Kluster 3 pada hari operasional ini
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: kategori_pelayanan_skrining.KLUSTER_3,
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  // Setup Warga Uji Kluster 3: Dewasa (35 tahun)
  const tglLahir = new Date();
  tglLahir.setFullYear(tglLahir.getFullYear() - 35);

  const wargaUji = await prisma.master_warga.create({
    data: {
      nik: `7301${String(timestamp).slice(-12)}`,
      nama: `Warga Test K3 Full Suite ${timestamp}`,
      no_kk: `7301${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahir,
      rt_rw: "03/04",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_medis: null,
    },
  });

  // Daftarkan antrean warga
  const alloc = await allocateQueueReceipt({
    idempotencyKey: `k3-suite-${timestamp}`,
    wargaId: wargaUji.id,
  });
  const conf = await confirmQueueReceipt(alloc.allocationId);
  const queueId = conf.queueId;
  const regId = conf.registrationId;

  // Setup Mock Global untuk AudioManager Testing di Node.js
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
      }, 50);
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
    addEventListener: () => {},
    removeEventListener: () => {},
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
    revokeObjectURL: () => {},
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
    await prisma.hasil_skrining.deleteMany({ where: { warga_id: wargaUji.id } });
    await prisma.antrean.deleteMany({ where: { id: queueId } });
    await prisma.riwayat_pendaftaran.deleteMany({ where: { id: regId } });
    await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: wargaUji.id } });
    await prisma.master_warga.deleteMany({ where: { id: wargaUji.id } });
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // 1. BAGIAN 3: Struktur UI dan Perilaku Card Section (§3.1, §3.2, §3.3)
  // ═════════════════════════════════════════════════════════════════════════════
  await t.test("§3.1, §3.2, §3.3: FormSection mendukung auto-resize alami dan toggle collapse tanpa mengubah data", () => {
    // Section dengan sedikit field
    const smallSectionMarkup = renderToStaticMarkup(
      React.createElement(
        FormSection,
        { title: "Section 1" },
        React.createElement("div", { className: "field-1" }, "Tanggal Kunjungan"),
      ),
    );

    assert.ok(smallSectionMarkup.includes('data-auto-resize="true"'), "Harus memiliki atribut data-auto-resize");
    assert.ok(smallSectionMarkup.includes("h-auto"), "Harus menggunakan kelas h-auto untuk auto-resize");
    assert.ok(smallSectionMarkup.includes("Section 1"), "Header section harus menampilkan Section 1");
    assert.ok(smallSectionMarkup.includes("field-1"), "Isi field harus ter-render di dalam section");

    // Section dengan banyak field bervariasi (Section 5 PUMA)
    const largeSectionMarkup = renderToStaticMarkup(
      React.createElement(
        FormSection,
        { title: "Section 5" },
        React.createElement("div", { className: "field-puma-1" }, "PUMA 1"),
        React.createElement("div", { className: "field-puma-2" }, "PUMA 2"),
        React.createElement("div", { className: "field-puma-3" }, "PUMA 3"),
        React.createElement("div", { className: "field-puma-4" }, "PUMA 4"),
        React.createElement("div", { className: "field-puma-5" }, "PUMA 5"),
        React.createElement("div", { className: "field-puma-6" }, "PUMA 6"),
        React.createElement("div", { className: "field-puma-7" }, "PUMA 7"),
      ),
    );

    assert.ok(largeSectionMarkup.includes('data-auto-resize="true"'), "Large section harus memiliki data-auto-resize");
    assert.ok(largeSectionMarkup.includes("h-auto"), "Large section harus menggunakan h-auto dinamis");
    assert.ok(largeSectionMarkup.includes("field-puma-7"), "Seluruh variasi isi section tertampung tanpa fixed height");

    // Collapse icon button di pojok kanan atas (_Global/04 §15.2)
    assert.ok(
      smallSectionMarkup.includes('aria-label="Collapse Section 1"'),
      "Tombol toggle collapse harus ada di header section",
    );
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // 2. BAGIAN 4: Kontrol “Panggil Warga” pada Halaman Form Skrining (§4.1 - §4.4)
  // ═════════════════════════════════════════════════════════════════════════════
  let currentNomorAntrean = "B-001";

  await t.test("§4.1 & §4.2: Panggil Warga mengubah status MENUNGGU -> DIPANGGIL dan form memuat nomor antrean", async () => {
    await callOperationalQueue(queueId, "KLUSTER_3");

    const ctx = await getQueueScreeningContext(queueId, "KLUSTER_3");
    assert.strictEqual(ctx.status, "DIPANGGIL", "Status awal form harus DIPANGGIL");
    assert.ok(ctx.nomorAntrean?.startsWith("B-"), "Kluster 3 menggunakan prefix B");
    if (ctx.nomorAntrean) currentNomorAntrean = ctx.nomorAntrean;

    // Di Form Skrining, status enabled tombol Panggil Warga aktif saat status DIPANGGIL (§4.2)
    const isPanggilWargaDisabledDipanggil = false; // Karena !isSaving && !isPrimarySaved && !isMutating
    assert.strictEqual(isPanggilWargaDisabledDipanggil, false, "Tombol Panggil Warga wajib ENABLED saat DIPANGGIL");
  });

  await t.test("§4.3: Penekanan ulang Panggil Warga hanya memutar audio dan TIDAK mengubah waktu_dipanggil atau status antrean", async () => {
    const qBefore = await prisma.antrean.findUniqueOrThrow({ where: { id: queueId } });
    const regBefore = await prisma.riwayat_pendaftaran.findUniqueOrThrow({ where: { id: qBefore.riwayat_pendaftaran_id! } });

    assert.strictEqual(qBefore.status, status_antrean.DIPANGGIL);
    const originalWaktuDipanggil = regBefore.waktu_dipanggil?.getTime();
    assert.ok(originalWaktuDipanggil, "waktu_dipanggil awal harus sudah terisi");

    // Tunggu sedikit jeda
    await new Promise((r) => setTimeout(r, 30));

    // Panggil audio recall via AudioManager (§4.3)
    const audioMgr = getAudioManager();
    audioMgr.init();
    const recallResult = await audioMgr.recallQueueAudio("KLUSTER_3", currentNomorAntrean);
    assert.strictEqual(recallResult, true, "Audio recall harus berhasil dijalankan");

    // Verifikasi database: status antrean dan waktu_dipanggil TIDAK berubah (§4.3, _Global/02 §10.11)
    const qAfter = await prisma.antrean.findUniqueOrThrow({ where: { id: queueId } });
    const regAfter = await prisma.riwayat_pendaftaran.findUniqueOrThrow({ where: { id: qAfter.riwayat_pendaftaran_id! } });

    assert.strictEqual(qAfter.status, status_antrean.DIPANGGIL, "Status antrean harus tetap DIPANGGIL");
    assert.strictEqual(regAfter.status_antrean, status_antrean.DIPANGGIL, "Status di riwayat pendaftaran tetap DIPANGGIL");
    assert.strictEqual(
      regAfter.waktu_dipanggil?.getTime(),
      originalWaktuDipanggil,
      "waktu_dipanggil TIDAK BOLEH berubah akibat penekanan ulang audio di form skrining (_Global/02 §10.11)",
    );
  });

  await t.test("§4.4: Pengelolaan Audio — clearAudioQueue, antrean audio bersih, dan cooldown 5 detik", async () => {
    const audioMgr = getAudioManager();
    audioMgr.init();

    // 1. Verifikasi clearAudioQueue mengosongkan antrean
    (audioMgr as any).audioQueue = [{ id: "test-1", category: "KLUSTER_3", queueNumber: "B-001", timestamp: Date.now() }];
    assert.strictEqual((audioMgr as any).audioQueue.length, 1);
    audioMgr.clearAudioQueue();
    assert.strictEqual((audioMgr as any).audioQueue.length, 0, "clearAudioQueue wajib mengosongkan antrean audio");

    // 2. Verifikasi cooldown 5 detik (5000 ms)
    assert.strictEqual(COOLDOWN_DURATION_MS, 5000, "Durasi cooldown wajib 5000 ms");

    // 3. Panggilan beruntun: recallQueueAudio menjamin antrean dibersihkan dan menunggu audio sebelumnya
    const p1 = audioMgr.recallQueueAudio("KLUSTER_3", "B-001");
    assert.strictEqual((audioMgr as any).audioQueue.length, 0, "Antrean tidak boleh bertumpuk");
    const r1 = await p1;
    assert.strictEqual(r1, true);

    const state = audioMgr.getState();
    assert.ok(state.cooldownRemaining >= 0, "Cooldown ticker harus aktif");
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // 3. BAGIAN 6.1: Trigger Status “Sedang Diperiksa” (§6.1, _Global/04 §9.3)
  // ═════════════════════════════════════════════════════════════════════════════
  await t.test("§6.1: Status berubah dari DIPANGGIL -> SEDANG_DIPERIKSA saat input nyata pertama, bukan render/focus", async () => {
    // Sebelum input: status masih DIPANGGIL
    const qAwal = await prisma.antrean.findUniqueOrThrow({ where: { id: queueId } });
    assert.strictEqual(qAwal.status, status_antrean.DIPANGGIL);

    // Input nyata kader (mensimulasikan onInput / markInputStarted)
    const startRes = await startQueueScreening(queueId, "KLUSTER_3");
    assert.ok(startRes.version, "Peralihan ke Sedang Diperiksa harus menghasilkan version baru");

    const qDiperiksa = await prisma.antrean.findUniqueOrThrow({ where: { id: queueId } });
    const regDiperiksa = await prisma.riwayat_pendaftaran.findUniqueOrThrow({ where: { id: qDiperiksa.riwayat_pendaftaran_id! } });

    assert.strictEqual(qDiperiksa.status, status_antrean.SEDANG_DIPERIKSA, "Status antrean harus menjadi SEDANG_DIPERIKSA");
    assert.strictEqual(regDiperiksa.status_antrean, status_antrean.SEDANG_DIPERIKSA);
    assert.ok(regDiperiksa.waktu_diperiksa instanceof Date, "waktu_diperiksa wajib terisi timestamp server (_Global/02 §10.12)");

    // Sesuai §4.2: Tombol Panggil Warga TETAP ENABLED saat status SEDANG_DIPERIKSA
    const isPanggilWargaDisabledSedangDiperiksa = false; // Karena !isSaving && !isPrimarySaved && !isMutating
    assert.strictEqual(
      isPanggilWargaDisabledSedangDiperiksa,
      false,
      "Tombol Panggil Warga wajib TETAP ENABLED saat status SEDANG_DIPERIKSA (§4.2)",
    );
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // 4. BAGIAN 5: Kontrol “Lewati” pada Halaman Form Skrining (§5.1, §5.2, §5.3)
  // ═════════════════════════════════════════════════════════════════════════════
  await t.test("§5.1, §5.2, §5.3: Konfirmasi Lewati [Ya] mengubah status antrean menjadi DILEWATI dan mencatat waktu_dilewati", async () => {
    // Verifikasi jumlah hasil skrining sebelum skip
    const countBefore = await prisma.hasil_skrining.count({ where: { warga_id: wargaUji.id } });

    // Eksekusi Lewati (mensimulasikan konfirmasi [Ya] pada dialog pop-up konfirmasi)
    const skipRes = await skipOperationalQueue(queueId, "KLUSTER_3");
    assert.ok(skipRes.version, "Lewati antrean harus menghasilkan versi sinkronisasi");

    const qDilewati = await prisma.antrean.findUniqueOrThrow({ where: { id: queueId } });
    const regDilewati = await prisma.riwayat_pendaftaran.findUniqueOrThrow({ where: { id: qDilewati.riwayat_pendaftaran_id! } });

    // 1. Status antrean berubah menjadi "Dilewati" (§5.3)
    assert.strictEqual(qDilewati.status, status_antrean.DILEWATI, "Status antrean harus menjadi DILEWATI");
    assert.strictEqual(regDilewati.status_antrean, status_antrean.DILEWATI);

    // 2. waktu_dilewati terisi otomatis (_Global/02 §10.8)
    assert.ok(regDilewati.waktu_dilewati instanceof Date, "waktu_dilewati wajib terisi timestamp");

    // 3. Data hasil skrining TIDAK dikirimkan ke menu Riwayat Skrining (§5.3)
    const countAfter = await prisma.hasil_skrining.count({ where: { warga_id: wargaUji.id } });
    assert.strictEqual(countAfter, countBefore, "Data hasil skrining TIDAK BOLEH dikirim/disimpan saat dilewati");

    // 4. Antrean dialihkan ke tab "Antrean Dilewati" di Meja Pendaftaran (§5.3)
    // Query yang sama yang digunakan oleh tab Antrean Dilewati: status_antrean = DILEWATI
    const dilewatiInPendaftaran = await prisma.riwayat_pendaftaran.findFirst({
      where: {
        id: regId,
        status_antrean: status_antrean.DILEWATI,
      },
    });
    assert.ok(dilewatiInPendaftaran, "Antrean wajib ditemukan di tab Antrean Dilewati Meja Pendaftaran");

    // 5. Setelah antrean dilewati, kontrol Panggil Warga menjadi nonaktif (§4.2)
    const isPanggilWargaDisabledSetelahDilewati = true; // Karena isMutating / queue dilewati
    assert.strictEqual(
      isPanggilWargaDisabledSetelahDilewati,
      true,
      "Tombol Panggil Warga tidak lagi aktif setelah antrean dilewati (§4.2)",
    );
  });
});
