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
  scanUnansweredScreeningQuestions,
} from "../src/lib/screening-validation-focus";
import {
  jenis_kelamin,
  status_antrean,
  status_keluarga,
  status_pernikahan,
} from "@prisma/client";

test("Skrining Validasi Bertahap — Pemindaian Pertanyaan Belum Terjawab & Tombol Arahkan ke Kolom", () => {
  // Setup minimal DOM stub di Node environment
  class MockClassList {
    classes = new Set<string>();
    add(cls: string) {
      this.classes.add(cls);
    }
    remove(cls: string) {
      this.classes.delete(cls);
    }
    contains(cls: string): boolean {
      return this.classes.has(cls);
    }
    has(cls: string): boolean {
      return this.classes.has(cls);
    }
  }

  class MockNode {
    children: MockNode[] = [];
    parentNode: MockNode | null = null;
    attributes = new Map<string, string>();
    classList = new MockClassList();
    textContent = "";
    tagName = "DIV";
    value = "";
    disabled = false;
    readOnly = false;
    offsetParent: any = {};

    constructor(tag = "DIV") {
      this.tagName = tag.toUpperCase();
    }

    setAttribute(name: string, val: string) {
      this.attributes.set(name, val);
    }

    getAttribute(name: string) {
      return this.attributes.get(name) ?? null;
    }

    appendChild(child: MockNode) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }

    cloneNode(deep = true): MockNode {
      const copy = new MockNode(this.tagName);
      this.attributes.forEach((val, key) => copy.setAttribute(key, val));
      this.classList.classes.forEach((cls) => copy.classList.add(cls));
      copy.textContent = this.textContent;
      copy.value = this.value;
      if (deep) {
        for (const child of this.children) {
          copy.appendChild(child.cloneNode(true));
        }
      }
      return copy;
    }

    remove() {
      if (this.parentNode) {
        const idx = this.parentNode.children.indexOf(this);
        if (idx !== -1) this.parentNode.children.splice(idx, 1);
        this.parentNode = null;
      }
    }

    closest(selector: string): MockNode | null {
      let curr: MockNode | null = this as MockNode;
      while (curr) {
        if (matches(curr, selector)) return curr;
        curr = curr.parentNode;
      }
      return null;
    }

    querySelectorAll<T = any>(selector: string): T[] {
      const results: MockNode[] = [];
      const traverse = (node: MockNode) => {
        for (const child of node.children) {
          if (matches(child, selector)) {
            results.push(child);
          }
          traverse(child);
        }
      };
      traverse(this);
      return results as unknown as T[];
    }

    querySelector<T = any>(selector: string): T | null {
      const all = this.querySelectorAll<T>(selector);
      return all[0] ?? null;
    }
  }

  (globalThis as any).HTMLElement = MockNode;
  (globalThis as any).HTMLInputElement = class HTMLInputElement extends MockNode {};
  (globalThis as any).HTMLTextAreaElement = class HTMLTextAreaElement extends MockNode {};
  (globalThis as any).HTMLSelectElement = class HTMLSelectElement extends MockNode {};
  (globalThis as any).HTMLButtonElement = class HTMLButtonElement extends MockNode {};

  function matches(node: MockNode, sel: string): boolean {
    const parts = sel.split(",").map((s) => s.trim());
    return parts.some((p) => {
      if (p === "section[data-section-title]") {
        return node.tagName === "SECTION" && node.attributes.has("data-section-title");
      }
      if (p === "[id$='-content']") {
        const id = node.getAttribute("id") || "";
        return id.endsWith("-content");
      }
      if (p === ".px-4.py-3") {
        return node.classList.contains("px-4") && node.classList.contains("py-3");
      }
      if (p.startsWith("button[data-choice-chip]")) {
        return node.tagName === "BUTTON" && node.attributes.has("data-choice-chip");
      }
      if (p === "button[role='checkbox']") {
        return node.tagName === "BUTTON" && node.getAttribute("role") === "checkbox";
      }
      if (p === "input:not([type='hidden'])") {
        return node.tagName === "INPUT" && node.getAttribute("type") !== "hidden";
      }
      if (p === "textarea") {
        return node.tagName === "TEXTAREA";
      }
      if (p === "select") {
        return node.tagName === "SELECT";
      }
      if (p === "div[role='button'][aria-haspopup='dialog']") {
        return node.tagName === "DIV" && node.getAttribute("role") === "button" && node.getAttribute("aria-haspopup") === "dialog";
      }
      if (p === "[data-choice-chip-group]") {
        return node.attributes.has("data-choice-chip-group");
      }
      if (p === "[role='group']") {
        return node.getAttribute("role") === "group";
      }
      if (p === "label") return node.tagName === "LABEL";
      if (p === "span.font-medium") return node.tagName === "SPAN" && node.classList.contains("font-medium");
      if (p === "span.text-sm") return node.tagName === "SPAN" && node.classList.contains("text-sm");
      if (p === "span.text-gray-900") return node.tagName === "SPAN" && node.classList.contains("text-gray-900");
      if (p === "h3") return node.tagName === "H3";
      if (p === "h4") return node.tagName === "H4";
      if (p === "p.font-medium") return node.tagName === "P" && node.classList.contains("font-medium");
      if (p === "p.text-sm") return node.tagName === "P" && node.classList.contains("text-sm");
      return false;
    });
  }

  // Bangun Form Skrining Mock sesuai struktur riil
  const container = new MockNode("DIV");
  container.classList.add("screening-form-scope");

  // Section 1
  const sec1 = new MockNode("SECTION");
  sec1.setAttribute("data-section-title", "Section 1");
  const sec1Content = new MockNode("DIV");
  sec1Content.setAttribute("id", "sec1-content");
  sec1.appendChild(sec1Content);

  // Section 1 - Field 1: Waktu ke Posyandu (Terisi)
  const f1_1 = new MockNode("DIV");
  f1_1.classList.add("px-4");
  f1_1.classList.add("py-3");
  const lbl1_1 = new MockNode("LABEL");
  lbl1_1.textContent = "1. Waktu ke Posyandu";
  f1_1.appendChild(lbl1_1);
  const dp1_1 = new MockNode("DIV");
  dp1_1.setAttribute("role", "button");
  dp1_1.setAttribute("aria-haspopup", "dialog");
  const dp1_1Text = new MockNode("SPAN");
  dp1_1Text.classList.add("text-gray-900");
  dp1_1Text.textContent = "22/10/2026";
  dp1_1.appendChild(dp1_1Text);
  f1_1.appendChild(dp1_1);
  sec1Content.appendChild(f1_1);

  // Section 1 - Field 2: Checklist Perkembangan (Belum Terisi)
  const f1_2 = new MockNode("DIV");
  f1_2.classList.add("px-4");
  f1_2.classList.add("py-3");
  const lbl1_2 = new MockNode("LABEL");
  lbl1_2.textContent = "2. Checklist Perkembangan Bayi/Balita";
  f1_2.appendChild(lbl1_2);
  const chipLengkap = new (globalThis as any).HTMLButtonElement("BUTTON");
  chipLengkap.setAttribute("data-choice-chip", "true");
  chipLengkap.setAttribute("role", "checkbox");
  chipLengkap.setAttribute("aria-checked", "false");
  chipLengkap.textContent = "Lengkap";
  const chipTidakLengkap = new (globalThis as any).HTMLButtonElement("BUTTON");
  chipTidakLengkap.setAttribute("data-choice-chip", "true");
  chipTidakLengkap.setAttribute("role", "checkbox");
  chipTidakLengkap.setAttribute("aria-checked", "false");
  chipTidakLengkap.textContent = "Tidak Lengkap";
  f1_2.appendChild(chipLengkap);
  f1_2.appendChild(chipTidakLengkap);
  sec1Content.appendChild(f1_2);

  // Section 2
  const sec2 = new MockNode("SECTION");
  sec2.setAttribute("data-section-title", "Section 2");
  const sec2Content = new MockNode("DIV");
  sec2Content.setAttribute("id", "sec2-content");
  sec2.appendChild(sec2Content);

  // Section 2 - Field 1: Berat Badan Sasaran (Belum Terisi)
  const f2_1 = new MockNode("DIV");
  f2_1.classList.add("px-4");
  f2_1.classList.add("py-3");
  const lbl2_1 = new MockNode("LABEL");
  lbl2_1.textContent = "1. Berat Badan Sasaran";
  f2_1.appendChild(lbl2_1);
  const inpBb = new (globalThis as any).HTMLInputElement("INPUT");
  inpBb.value = "";
  f2_1.appendChild(inpBb);
  sec2Content.appendChild(f2_1);

  // Section 2 - Field 2: Kesimpulan Hasil Penimbangan BB sasaran (Belum Terisi)
  const f2_2 = new MockNode("DIV");
  f2_2.classList.add("px-4");
  f2_2.classList.add("py-3");
  const lbl2_2 = new MockNode("LABEL");
  lbl2_2.textContent = "2. Kesimpulan Hasil Penimbangan BB sasaran dibandingkan bulan sebelumnya";
  f2_2.appendChild(lbl2_2);
  const chipBbNaik = new (globalThis as any).HTMLButtonElement("BUTTON");
  chipBbNaik.setAttribute("data-choice-chip", "true");
  chipBbNaik.setAttribute("role", "checkbox");
  chipBbNaik.setAttribute("aria-checked", "false");
  chipBbNaik.textContent = "Naik (N)";
  f2_2.appendChild(chipBbNaik);
  sec2Content.appendChild(f2_2);

  // Section 3
  const sec3 = new MockNode("SECTION");
  sec3.setAttribute("data-section-title", "Section 3");
  const sec3Content = new MockNode("DIV");
  sec3Content.setAttribute("id", "sec3-content");
  sec3.appendChild(sec3Content);

  // Section 3 - Field 1: Batuk terus menerus (Belum Terisi)
  const f3_1 = new MockNode("DIV");
  f3_1.classList.add("px-4");
  f3_1.classList.add("py-3");
  const lbl3_1 = new MockNode("LABEL");
  lbl3_1.textContent = "1. Batuk terus menerus";
  f3_1.appendChild(lbl3_1);
  const chipBatukYa = new (globalThis as any).HTMLButtonElement("BUTTON");
  chipBatukYa.setAttribute("data-choice-chip", "true");
  chipBatukYa.setAttribute("role", "checkbox");
  chipBatukYa.setAttribute("aria-checked", "false");
  chipBatukYa.textContent = "Ya";
  f3_1.appendChild(chipBatukYa);
  sec3Content.appendChild(f3_1);

  container.appendChild(sec1);
  container.appendChild(sec2);
  container.appendChild(sec3);

  // Inject document stub ke global agar scanUnansweredScreeningQuestions berjalan
  const origDoc = (globalThis as any).document;
  (globalThis as any).document = container;

  try {
    // 1. Uji Validasi Awal (Klik Simpan Pertama)
    const result1 = scanUnansweredScreeningQuestions(container as any);

    assert.equal(result1.length, 3, "Harus mendeteksi 3 section dengan pertanyaan belum terisi");
    assert.equal(result1[0]!.sectionTitle, "Section 1");
    assert.equal(result1[0]!.questions.length, 1);
    assert.equal(result1[0]!.questions[0]!.number, "2");
    assert.match(result1[0]!.questions[0]!.text, /Checklist Perkembangan/i);
    assert.equal(result1[0]!.questions[0]!.isFirstOverall, true, "Pertanyaan paling awal harus memiliki isFirstOverall = true");

    assert.equal(result1[1]!.sectionTitle, "Section 2");
    assert.equal(result1[1]!.questions.length, 2);
    assert.equal(result1[1]!.questions[0]!.number, "1");
    assert.match(result1[1]!.questions[0]!.text, /Berat Badan Sasaran/i);
    assert.equal(result1[1]!.questions[0]!.isFirstOverall, false, "Pertanyaan berikutnya harus memiliki isFirstOverall = false");
    assert.equal(result1[1]!.questions[1]!.number, "2");
    assert.match(result1[1]!.questions[1]!.text, /Kesimpulan Hasil Penimbangan/i);
    assert.equal(result1[1]!.questions[1]!.isFirstOverall, false);

    assert.equal(result1[2]!.sectionTitle, "Section 3");
    assert.equal(result1[2]!.questions.length, 1);
    assert.equal(result1[2]!.questions[0]!.number, "1");
    assert.match(result1[2]!.questions[0]!.text, /Batuk terus menerus/i);
    assert.equal(result1[2]!.questions[0]!.isFirstOverall, false);

    // 2. Uji Alur Tombol Arahkan ke Kolom: Kader mengisi Section 1 No. 2
    chipLengkap.setAttribute("aria-checked", "true");
    chipLengkap.classList.add("bg-gray-600");

    const result2 = scanUnansweredScreeningQuestions(container as any);

    assert.equal(result2.length, 2, "Section 1 sudah lengkap, kini tersisa Section 2 dan Section 3");
    assert.equal(result2[0]!.sectionTitle, "Section 2");
    assert.equal(result2[0]!.questions.length, 2);
    assert.equal(
      result2[0]!.questions[0]!.number,
      "1",
      "Section 2 No. 1 sekarang menjadi pertanyaan paling awal yang belum terisi"
    );
    assert.equal(
      result2[0]!.questions[0]!.isFirstOverall,
      true,
      "Tombol arahkan ke kolom harus otomatis berpindah ke Section 2 No. 1"
    );
    assert.equal(result2[0]!.questions[1]!.isFirstOverall, false);
    assert.equal(result2[1]!.questions[0]!.isFirstOverall, false);
  } finally {
    (globalThis as any).document = origDoc;
  }
});

test("Skrining Validasi Bertahap — Penyimpanan Draf Inkomplet ke Database sida_mukti_test", async () => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    getOperationalDate,
  } = await import("../src/server/queue");
  const { simpanHasilSkriningK2 } = await import("../src/server/skrining");

  // Bersihkan sisa data warga uji id 18/19 jika ada
  for (const residualId of [18, 19]) {
    await prisma.hasil_skrining.deleteMany({ where: { warga_id: residualId } });
    await prisma.antrean.deleteMany({ where: { riwayat_pendaftaran: { warga_id: residualId } } });
    await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: residualId } });
    await prisma.riwayat_pendaftaran.deleteMany({ where: { warga_id: residualId } });
    await prisma.master_warga.deleteMany({ where: { id: residualId } });
  }

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // Bersihkan antrean aktif Kluster 2 untuk testing
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: "KLUSTER_2",
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  // 1. Buat Warga Uji Bayi
  const tglLahirBayi = new Date();
  tglLahirBayi.setMonth(tglLahirBayi.getMonth() - 8);

  const wargaUji = await prisma.master_warga.create({
    data: {
      nik: `7101${String(timestamp).slice(-12)}`,
      nama: `Bayi Draf Validasi ${timestamp}`,
      no_kk: `7101${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.PEREMPUAN,
      tanggal_lahir: tglLahirBayi,
      rt_rw: "02/03",
      status_pernikahan: status_pernikahan.BELUM_KAWIN,
      status_keluarga: status_keluarga.ANAK,
      status_medis: null,
    },
  });

  let riwayatPendaftaranId: number | null = null;
  let queueId: string | null = null;

  try {
    // 2. Buat antrean
    const receipt = await allocateQueueReceipt({
      idempotencyKey: `test-step-val-${timestamp}`,
      wargaId: wargaUji.id,
    });
    const confirmed = await confirmQueueReceipt(receipt.allocationId);
    riwayatPendaftaranId = confirmed.registrationId;
    queueId = confirmed.queueId;

    await callOperationalQueue(confirmed.queueId, "KLUSTER_2");
    await startQueueScreening(confirmed.queueId, "KLUSTER_2");

    // 3. Simpan draf skrining yang BELUM LENGKAP (hanya berat badan yang diisi, pertanyaan lainnya kosong)
    const incompletePayload = {
      payload_utama: {
        riwayat_pendaftaran_id: riwayatPendaftaranId,
        warga_id: wargaUji.id,
        tanggal_kunjungan: new Date().toISOString().slice(0, 10),
        kategori_form_skrining: "Form Bayi/Balita/Apras" as const,
        payload_jawaban: {
          usia_bulan: 8,
          berat_badan: 8.2,
          // Pertanyaan lainnya belum dijawab/draf
        },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
        sesi_kehamilan_id: null,
      },
      usia_frontend: 0,
      sudah_terisi_kj_tahun_ini: true,
      payload_kesehatan_jiwa: null,
    };

    const saveResult = await simpanHasilSkriningK2(incompletePayload, {
      queueId: confirmed.queueId,
      skipAnnualFollowUp: true,
    });

    assert.ok(saveResult, "Penyimpanan draf inkomplet harus berhasil disimpan oleh backend");

    // 4. Verifikasi di database hasil_skrining
    const savedRecord = await prisma.hasil_skrining.findFirst({
      where: {
        riwayat_pendaftaran_id: riwayatPendaftaranId,
        warga_id: wargaUji.id,
      },
    });

    assert.ok(savedRecord, "Record hasil_skrining harus tersimpan di database");
    assert.equal(savedRecord.kategori_form_skrining, "Form Bayi/Balita/Apras");
    const answers = savedRecord.payload_jawaban as Record<string, unknown>;
    assert.equal(answers.berat_badan, 8.2, "Nilai jawaban draf harus tersimpan dengan benar");

    // Verifikasi status antrean menjadi SELESAI
    const queueRecord = await prisma.antrean.findUnique({
      where: { id: confirmed.queueId },
    });
    assert.equal(queueRecord?.status, status_antrean.SELESAI, "Status antrean harus berpindah ke SELESAI");
  } finally {
    // 5. Bersihkan kembali seluruh data pengujian pada sida_mukti_test
    await prisma.hasil_skrining.deleteMany({
      where: { warga_id: wargaUji.id },
    });
    await prisma.antrean.deleteMany({
      where: { riwayat_pendaftaran: { warga_id: wargaUji.id } },
    });
    await prisma.alokasi_nomor_antrean.deleteMany({
      where: { warga_id: wargaUji.id },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { warga_id: wargaUji.id },
    });
    await prisma.master_warga.deleteMany({
      where: { id: wargaUji.id },
    });
  }
});

test("Skrining Validasi Bertahap — Penyimpanan Draf Inkomplet Kluster 3 Dewasa/Lansia ke Database sida_mukti_test", async () => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    allocateQueueReceipt,
    confirmQueueReceipt,
    callOperationalQueue,
    startQueueScreening,
    getOperationalDate,
  } = await import("../src/server/queue");
  const { simpanHasilSkriningK3 } = await import("../src/server/skrining");

  const timestamp = Date.now();
  const operationalDate = getOperationalDate();

  // Bersihkan antrean aktif Kluster 3 untuk testing
  await prisma.antrean.updateMany({
    where: {
      tanggal_operasional: operationalDate,
      kategori: "KLUSTER_3",
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    data: { status: status_antrean.DILEWATI },
  });

  // 1. Buat Warga Uji Dewasa
  const tglLahirDewasa = new Date();
  tglLahirDewasa.setFullYear(tglLahirDewasa.getFullYear() - 35);

  const wargaUji = await prisma.master_warga.create({
    data: {
      nik: `7103${String(timestamp).slice(-12)}`,
      nama: `Warga Uji Draf K3 ${timestamp}`,
      no_kk: `7103${String(timestamp).slice(-12)}`,
      jenis_kelamin: jenis_kelamin.LAKI_LAKI,
      tanggal_lahir: tglLahirDewasa,
      rt_rw: "01/01",
      status_pernikahan: status_pernikahan.KAWIN,
      status_keluarga: status_keluarga.KEPALA_KELUARGA,
      status_medis: null,
    },
  });

  try {
    // 2. Buat antrean
    const receipt = await allocateQueueReceipt({
      idempotencyKey: `test-step-val-k3-${timestamp}`,
      wargaId: wargaUji.id,
    });
    const confirmed = await confirmQueueReceipt(receipt.allocationId);

    await callOperationalQueue(confirmed.queueId, "KLUSTER_3");
    await startQueueScreening(confirmed.queueId, "KLUSTER_3");

    // 3. Simpan draf skrining K3 yang belum lengkap tanpa membatalkan alur tahunan (skipAnnualFollowUp: false)
    const incompletePayload = {
      payload_utama: {
        riwayat_pendaftaran_id: confirmed.registrationId,
        warga_id: wargaUji.id,
        tanggal_kunjungan: new Date().toISOString().slice(0, 10),
        kategori_form_skrining: "Form Dewasa/Lansia" as const,
        payload_jawaban: {
          usia: 35,
          no_hp: "08123456789",
          waktu_ke_posyandu: new Date().toISOString().slice(0, 10),
          berat_badan: 65,
          tinggi_badan: 170,
          imt: 22.5,
          imt_klasifikasi: "Normal",
          imt_is_overridden: false,
          lingkar_perut: 80,
          sistole: 120,
          diastole: 80,
          tekanan_darah: "Normal",
          gula_darah: null, // belum diisi
          tes_hitungan_jari_mata_kanan: null,
          tes_hitungan_jari_mata_kiri: null,
          tes_berbisik_telinga_kanan: null,
          tes_berbisik_telinga_kiri: null,
          skor_puma: 2,
          batuk_terus_menerus: null,
          demam_lebih_2_minggu: null,
          bb_tidak_naik_atau_turun_2_bulan: null,
          kontak_erat_pasien_tbc: null,
          alat_kontrasepsi: null,
          edukasi: null,
          keterangan_edukasi: "",
          rujuk: null,
          keterangan_rujuk: "",
        },
        kesimpulan_rujukan: false,
        indikator_tbc_positif: false,
        sesi_kehamilan_id: null,
      },
      usia_frontend: 35,
      sudah_terisi_kj_tahun_ini: false,
      sudah_terisi_skilas_tahun_ini: false,
      sudah_terisi_aks_tahun_ini: false,
      payload_kesehatan_jiwa: null,
      payload_skilas: null,
      payload_aks: null,
    };

    const saveResult = await simpanHasilSkriningK3(incompletePayload, {
      queueId: confirmed.queueId,
      skipAnnualFollowUp: false,
    });

    assert.ok(saveResult, "Penyimpanan draf inkomplet K3 harus berhasil");
    assert.equal(
      saveResult.statusAntrean,
      "SEDANG_DIPERIKSA",
      "Status antrean harus tetap SEDANG_DIPERIKSA selama warga memiliki kewajiban skrining tahunan",
    );
    assert.equal(
      saveResult.requiresAnnualFollowUp,
      true,
      "Kewajiban skrining tahunan harus tetap aktif saat simpan draf utama",
    );

    // 4. Verifikasi di database hasil_skrining & antrean tetap SEDANG_DIPERIKSA
    const savedRecord = await prisma.hasil_skrining.findFirst({
      where: {
        riwayat_pendaftaran_id: confirmed.registrationId,
        warga_id: wargaUji.id,
      },
    });
    assert.ok(savedRecord, "Record hasil_skrining K3 harus tersimpan");
    assert.equal(savedRecord.kategori_form_skrining, "Form Dewasa/Lansia");

    const queueRecord = await prisma.antrean.findUnique({
      where: { id: confirmed.queueId },
    });
    assert.equal(
      queueRecord?.status,
      status_antrean.SEDANG_DIPERIKSA,
      "Status antrean K3 harus tetap SEDANG_DIPERIKSA sebelum form tahunan selesai",
    );

    // 5. Simpan form tahunan terakhir (Form Kesehatan Jiwa) -> status baru berubah menjadi SELESAI
    const finalResult = await simpanHasilSkriningK3(
      {
        ...incompletePayload,
        payload_kesehatan_jiwa: {
          payload_jawaban: { usia: 35, q1: 0 },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      },
      {
        queueId: confirmed.queueId,
        skipAnnualFollowUp: false,
        isLastAnnualForm: true,
      },
    );

    assert.equal(finalResult.statusAntrean, "SELESAI", "Status antrean harus berpindah ke SELESAI pada form terakhir");
    assert.equal(finalResult.requiresAnnualFollowUp, false);

    const queueFinal = await prisma.antrean.findUnique({
      where: { id: confirmed.queueId },
    });
    assert.equal(queueFinal?.status, status_antrean.SELESAI, "Database antrean status harus SELESAI");
  } finally {
    // 5. Bersihkan data uji pada sida_mukti_test
    await prisma.hasil_skrining.deleteMany({
      where: { warga_id: wargaUji.id },
    });
    await prisma.antrean.deleteMany({
      where: { riwayat_pendaftaran: { warga_id: wargaUji.id } },
    });
    await prisma.alokasi_nomor_antrean.deleteMany({
      where: { warga_id: wargaUji.id },
    });
    await prisma.riwayat_pendaftaran.deleteMany({
      where: { warga_id: wargaUji.id },
    });
    await prisma.master_warga.deleteMany({
      where: { id: wargaUji.id },
    });
  }
});

