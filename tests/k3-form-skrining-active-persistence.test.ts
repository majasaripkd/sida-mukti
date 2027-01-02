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
import {
  saveScreeningNavigationDraft,
  saveScreeningFormDraft,
  loadScreeningDraft,
  removeScreeningDraft,
} from "../src/lib/screening-draft";

function setupMockLocalStorage() {
  const store: Record<string, string> = {};
  const mockStorage = {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = String(value);
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      for (const k of Object.keys(store)) delete store[k];
    },
    get length() {
      return Object.keys(store).length;
    },
    key: (i: number) => Object.keys(store)[i] ?? null,
  };
  (globalThis as any).window = { localStorage: mockStorage };
  (globalThis as any).localStorage = mockStorage;
  return {
    store,
    cleanup: () => {
      delete (globalThis as any).window;
      delete (globalThis as any).localStorage;
    },
  };
}

test("1. Unit Test: saveScreeningNavigationDraft & loadScreeningDraft persistensi status form aktif dan dilewati", () => {
  const { cleanup } = setupMockLocalStorage();

  try {
    const queueId = "test-queue-nav-123";

    // 1. Simpan jawaban form AKS
    saveScreeningFormDraft(queueId, "Form AKS", {
      waktu_ke_posyandu: "2026-11-11",
      bab: "Mandiri",
    });

    // 2. Simpan status navigasi: form aktif AKS, form yang dilewati Kesehatan Jiwa & SKILAS
    saveScreeningNavigationDraft(queueId, {
      activeSharedForm: "Form AKS",
      skippedAnnualForms: ["Form Kesehatan Jiwa", "Form SKILAS"],
    });

    const draft = loadScreeningDraft(queueId);
    assert.ok(draft !== null, "Draf harus ditemukan di localStorage");
    assert.strictEqual(draft.activeSharedForm, "Form AKS", "activeSharedForm harus 'Form AKS'");
    assert.deepStrictEqual(
      draft.skippedAnnualForms,
      ["Form Kesehatan Jiwa", "Form SKILAS"],
      "skippedAnnualForms harus berisi form yang dilewati"
    );
    assert.deepStrictEqual(
      draft.forms["Form AKS"],
      { waktu_ke_posyandu: "2026-11-11", bab: "Mandiri" },
      "Isian jawaban form AKS tidak boleh terhapus saat status navigasi diperbarui"
    );

    // 3. Update kembali jawaban tanpa merusak status navigasi
    saveScreeningFormDraft(queueId, "Form AKS", {
      waktu_ke_posyandu: "2026-11-11",
      bab: "Mandiri",
      bak: "Mandiri",
    });

    const updatedDraft = loadScreeningDraft(queueId);
    assert.ok(updatedDraft !== null);
    assert.strictEqual(updatedDraft.activeSharedForm, "Form AKS");
    assert.deepStrictEqual(updatedDraft.skippedAnnualForms, [
      "Form Kesehatan Jiwa",
      "Form SKILAS",
    ]);
    assert.strictEqual((updatedDraft.forms["Form AKS"] as any).bak, "Mandiri");

    // 4. Hapus draf
    removeScreeningDraft(queueId);
    assert.strictEqual(loadScreeningDraft(queueId), null, "Draf harus terhapus bersih");
  } finally {
    cleanup();
  }
});

test("2. Integration Test: Alur Meja Kluster 3 Lansia (Skip KJ & SKILAS, Isi AKS, Refresh, Pindah Menu, Simpan Selesai)", async () => {
  const { cleanup } = setupMockLocalStorage();

  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    getOperationalDate,
    getQueueScreeningContext,
  } = await import("../src/server/queue");
  const { simpanHasilSkriningK3 } = await import("../src/server/skrining");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // Bersihkan sisa data pengujian sebelumnya jika ada
  const existingWargaUji = await prisma.master_warga.findMany({
    where: { nama: { startsWith: "Lansia Uji K3" } },
    select: { id: true },
  });
  if (existingWargaUji.length > 0) {
    const ids = existingWargaUji.map((w) => w.id);
    await prisma.hasil_skrining.deleteMany({ where: { warga_id: { in: ids } } });
    await prisma.antrean.deleteMany({ where: { riwayat_pendaftaran: { warga_id: { in: ids } } } });
    await prisma.riwayat_pendaftaran.deleteMany({ where: { warga_id: { in: ids } } });
    await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: { in: ids } } });
    await prisma.master_warga.deleteMany({ where: { id: { in: ids } } });
  }

  // Bersihkan antrean aktif Kluster 3 di database testing agar isolasi pengujian terjamin
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: "KLUSTER_3",
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  // Buat warga lansia uji coba (usia 65 tahun: memiliki kewajiban Kesehatan Jiwa, SKILAS, AKS)
  const tglLahir = new Date();
  tglLahir.setFullYear(tglLahir.getFullYear() - 65);

  const wargaUji = await prisma.master_warga.create({
    data: {
      nik: `7103${String(timestamp).slice(-12)}`,
      nama: `Lansia Uji K3 ${timestamp}`,
      no_kk: `7103${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahir,
      rt_rw: "02/03",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.ISTRI,
      status_medis: null,
    },
  });

  let createdQueueId = "";
  let riwayatPendaftaranId = 0;

  try {
    // 1. Pendaftaran dan Pemanggilan Warga Lansia
    const receipt = await allocateQueueReceipt({
      idempotencyKey: `test-k3-lansia-${timestamp}`,
      wargaId: wargaUji.id,
    });
    const confirmed = await confirmQueueReceipt(receipt.allocationId);
    createdQueueId = confirmed.queueId;

    await callOperationalQueue(createdQueueId, "KLUSTER_3");
    await startQueueScreening(createdQueueId, "KLUSTER_3");

    // Dapatkan context skrining awal dari server
    const initialContext = await getQueueScreeningContext(createdQueueId, "KLUSTER_3");
    riwayatPendaftaranId = initialContext.riwayatPendaftaranId ?? 0;

    assert.strictEqual(initialContext.isPrimarySaved, false, "Form utama belum tersimpan");
    assert.deepStrictEqual(
      initialContext.pendingAnnualForms,
      ["Form Kesehatan Jiwa", "Form SKILAS", "Form AKS"],
      "Lansia 65 tahun wajib memiliki 3 form skrining tahunan: Kesehatan Jiwa, SKILAS, AKS"
    );

    // 2. Simpan Form Utama (Form Dewasa/Lansia)
    const payloadUtama = {
      riwayat_pendaftaran_id: riwayatPendaftaranId,
      warga_id: wargaUji.id,
      tanggal_kunjungan: operationalDate.toISOString().slice(0, 10),
      kategori_form_skrining: "Form Dewasa/Lansia" as const,
      payload_jawaban: {
        usia: 65,
        merokok: "Tidak",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
      sesi_kehamilan_id: null,
    };

    const simpanUtamaResult = await simpanHasilSkriningK3({
      payload_utama: payloadUtama,
      usia_frontend: 65,
      sudah_terisi_kj_tahun_ini: false,
      sudah_terisi_skilas_tahun_ini: false,
      sudah_terisi_aks_tahun_ini: false,
      payload_kesehatan_jiwa: null,
      payload_skilas: null,
      payload_aks: null,
    }, {
      queueId: createdQueueId,
      skipAnnualFollowUp: false,
      isLastAnnualForm: false,
      skippedAnnualForms: [],
    });

    assert.strictEqual(simpanUtamaResult.requiresAnnualFollowUp, true, "Wajib skrining susulan tahunan");

    // 3. Kader memilih "Skrining" pada modal -> Form pertama (Kesehatan Jiwa) aktif
    saveScreeningNavigationDraft(createdQueueId, {
      activeSharedForm: "Form Kesehatan Jiwa",
      skippedAnnualForms: [],
    });

    // 4. Kader klik "Lewati Skrining" pada Form Kesehatan Jiwa -> Pindah ke Form SKILAS
    saveScreeningNavigationDraft(createdQueueId, {
      activeSharedForm: "Form SKILAS",
      skippedAnnualForms: ["Form Kesehatan Jiwa"],
    });

    // 5. Kader klik "Lewati Skrining" pada Form SKILAS -> Pindah ke Form AKS
    saveScreeningNavigationDraft(createdQueueId, {
      activeSharedForm: "Form AKS",
      skippedAnnualForms: ["Form Kesehatan Jiwa", "Form SKILAS"],
    });

    // 6. Kader mengisi sebagian jawaban pada Form AKS
    saveScreeningFormDraft(createdQueueId, "Form AKS", {
      waktu_ke_posyandu: operationalDate.toISOString().slice(0, 10),
      bab: "Mandiri",
      bak: "Mandiri",
    });

    // ─── UJI KASUS 1: REFRESH BROWSER ──────────────────────────────────────────
    // Ketika browser di-refresh, server me-render ulang context
    const contextAfterRefresh = await getQueueScreeningContext(createdQueueId, "KLUSTER_3");
    assert.strictEqual(contextAfterRefresh.isPrimarySaved, true, "Form utama sudah tersimpan di database");
    assert.deepStrictEqual(
      contextAfterRefresh.pendingAnnualForms,
      ["Form Kesehatan Jiwa", "Form SKILAS", "Form AKS"],
      "Server mengembalikan daftar form yang belum tersimpan permanen di database"
    );

    // Komponen membaca localStorage dan memulihkan navigasi:
    const draftAfterRefresh = loadScreeningDraft(createdQueueId);
    assert.ok(draftAfterRefresh !== null, "Draf harus terbaca dari localStorage setelah refresh");
    
    // Logika pemulihan state:
    const validPending = contextAfterRefresh.pendingAnnualForms ?? [];
    const restoredSkipped = Array.isArray(draftAfterRefresh.skippedAnnualForms)
      ? draftAfterRefresh.skippedAnnualForms
      : [];
    const adjustedPending = validPending.filter((f) => !restoredSkipped.includes(f));
    const restoredActiveForm =
      draftAfterRefresh.activeSharedForm && validPending.includes(draftAfterRefresh.activeSharedForm)
        ? draftAfterRefresh.activeSharedForm
        : adjustedPending[0] ?? null;

    assert.strictEqual(
      restoredActiveForm,
      "Form AKS",
      "Form aktif harus tetap 'Form AKS' dan TIDAK ter-reset kembali ke 'Form Kesehatan Jiwa'"
    );
    assert.deepStrictEqual(
      restoredSkipped,
      ["Form Kesehatan Jiwa", "Form SKILAS"],
      "Daftar form yang dilewati harus tetap mencakup Form Kesehatan Jiwa dan Form SKILAS"
    );
    assert.deepStrictEqual(
      adjustedPending,
      ["Form AKS"],
      "Sisa form pending harus hanya menyisakan 'Form AKS'"
    );
    assert.deepStrictEqual(
      draftAfterRefresh.forms["Form AKS"],
      {
        waktu_ke_posyandu: operationalDate.toISOString().slice(0, 10),
        bab: "Mandiri",
        bak: "Mandiri",
      },
      "Isian draf jawaban Form AKS harus tetap utuh"
    );

    // ─── UJI KASUS 2: PINDAH MENU KE DASHBOARD LALU KEMBALI KE FORM SKRINING ───
    // Ketika berpindah menu dan kembali lagi, pemulihan state berjalan persis sama
    const draftAfterMenuSwitch = loadScreeningDraft(createdQueueId);
    assert.ok(draftAfterMenuSwitch !== null);
    assert.strictEqual(draftAfterMenuSwitch.activeSharedForm, "Form AKS");
    assert.deepStrictEqual(draftAfterMenuSwitch.skippedAnnualForms, [
      "Form Kesehatan Jiwa",
      "Form SKILAS",
    ]);

    // ─── UJI KASUS 3: SIMPAN SELESAI FORM AKS ──────────────────────────────────
    // Kader melengkapi isian Form AKS dan menekan tombol Simpan
    const payloadAksLengkap = {
      riwayat_pendaftaran_id: riwayatPendaftaranId,
      warga_id: wargaUji.id,
      tanggal_kunjungan: operationalDate.toISOString().slice(0, 10),
      kategori_form_skrining: "Form AKS" as const,
      payload_jawaban: {
        usia: 65,
        waktu_ke_posyandu: operationalDate.toISOString().slice(0, 10),
        bab: "Mandiri",
        bak: "Mandiri",
        membersihkan_diri: "Mandiri",
        penggunaan_wc: "Mandiri",
        makan_minum: "Mandiri",
        bergerak: "Mandiri",
        berjalan: "Mandiri",
        berpakaian: "Mandiri",
        naik_turun_tangga: "Mandiri",
        mandi: "Mandiri",
        total_skor: 20,
        tingkat_ketergantungan: "Mandiri (A)",
        is_wajib_rujuk: false,
        edukasi: "Ya",
        rujuk: "Tidak",
      },
      kesimpulan_rujukan: false,
      indikator_tbc_positif: false,
      sesi_kehamilan_id: null,
    };

    const simpanAksResult = await simpanHasilSkriningK3({
      payload_utama: payloadUtama,
      usia_frontend: 65,
      sudah_terisi_kj_tahun_ini: false,
      sudah_terisi_skilas_tahun_ini: false,
      sudah_terisi_aks_tahun_ini: false,
      payload_kesehatan_jiwa: null,
      payload_skilas: null,
      payload_aks: payloadAksLengkap,
    }, {
      queueId: createdQueueId,
      skipAnnualFollowUp: false,
      isLastAnnualForm: true,
      skippedAnnualForms: ["Form Kesehatan Jiwa", "Form SKILAS"],
    });

    assert.strictEqual(simpanAksResult.requiresAnnualFollowUp, false, "Tidak memerlukan follow up lagi");

    // Simulasi pembersihan draf pada frontend saat simpan berhasil
    removeScreeningDraft(createdQueueId);
    assert.strictEqual(loadScreeningDraft(createdQueueId), null, "Draf di localStorage harus terhapus bersih");

    // Verifikasi database
    const antreanFinal = await prisma.antrean.findUniqueOrThrow({
      where: { id: createdQueueId },
    });
    assert.strictEqual(antreanFinal.status, status_antrean.SELESAI, "Status antrean harus menjadi SELESAI");

    const hasilSkriningList = await prisma.hasil_skrining.findMany({
      where: { riwayat_pendaftaran_id: riwayatPendaftaranId },
      select: { kategori_form_skrining: true },
    });
    const kategoriTersimpan = hasilSkriningList.map((h) => h.kategori_form_skrining);

    assert.ok(kategoriTersimpan.includes("Form Dewasa/Lansia"), "Form Dewasa/Lansia harus tersimpan");
    assert.ok(kategoriTersimpan.includes("Form AKS"), "Form AKS harus tersimpan");
    assert.ok(!kategoriTersimpan.includes("Form Kesehatan Jiwa"), "Form Kesehatan Jiwa yang dilewati tidak boleh tersimpan");
    assert.ok(!kategoriTersimpan.includes("Form SKILAS"), "Form SKILAS yang dilewati tidak boleh tersimpan");
  } finally {
    // ─── PEMBERSIHAN DATA PENGUJIAN DARI DATABASE TESTING ───────────────────
    if (riwayatPendaftaranId > 0) {
      await prisma.hasil_skrining.deleteMany({
        where: { riwayat_pendaftaran_id: riwayatPendaftaranId },
      });
    }
    if (createdQueueId) {
      await prisma.antrean.deleteMany({
        where: { id: createdQueueId },
      });
    }
    if (riwayatPendaftaranId > 0) {
      await prisma.riwayat_pendaftaran.deleteMany({
        where: { id: riwayatPendaftaranId },
      });
    }
    await prisma.alokasi_nomor_antrean.deleteMany({
      where: { warga_id: wargaUji.id },
    });
    await prisma.master_warga.deleteMany({
      where: { id: wargaUji.id },
    });

    cleanup();
  }
});
