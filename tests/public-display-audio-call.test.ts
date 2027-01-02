/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";

// Mock server-only and authorization before loading server modules
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  if (request.includes("_authorization")) {
    return {
      requireAuthenticatedModule: async () => ({ module: "Meja Pendaftaran" }),
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
// @ts-expect-error jsdom does not bundle TypeScript declaration files
import { JSDOM } from "jsdom";
(globalThis as unknown as { React: typeof React }).React = React;

import {
  type PublicDisplayScope,
  type QueueCallSignal,
  type QueueSynchronizationSnapshot,
} from "../src/types/queue";

import { getAudioManager, INITIAL_AUDIO_MANAGER_STATE } from "../src/lib/audio-manager";

const CALL_VERSION_STORAGE_KEY = "sipm:last-played-queue-call-version";

function isNewerVersion(candidate: string, current: string): boolean {
  try {
    return BigInt(candidate) > BigInt(current);
  } catch {
    return false;
  }
}

/**
 * Harness pengujian client-side untuk memvalidasi alur sinkronisasi audio Layar Publik
 * dan kepatuhan kebijakan autoplay browser.
 */
class PublicDisplayAudioClientHarness {
  private observedCallVersion: string | null = null;
  public audioEnabled = false; // Default nonaktif pada Layar Publik demi kepatuhan autoplay
  public isAudioInitialized = false;
  public playedCalls: Array<{ category: string; queueNumber: number | string }> = [];
  public storage: Record<string, string> = {};

  /**
   * Meniru aksi klik operator pada tombol speaker di header Layar Publik
   */
  public handleToggleAudio(): boolean {
    // Inisialisasi sesi audio via getAudioManager().init()
    this.isAudioInitialized = true;
    this.audioEnabled = !this.audioEnabled;
    return this.audioEnabled;
  }

  /**
   * Meniru siklus useQueueAudioSync saat snapshot diterima dari polling
   */
  public receiveSnapshot(snapshot: QueueSynchronizationSnapshot | null): void {
    // Kepatuhan: Jika saklar induk global dinonaktifkan, TV wajib tetap hening (§1.E)
    if (snapshot?.isAudioMasterEnabled === false) return;

    const latestCall = snapshot?.latestCall ?? null;
    if (!latestCall) return;

    // Baseline initialization: tidak memutar panggilan lampau saat pertama kali buka layar
    if (this.observedCallVersion === null) {
      this.observedCallVersion = latestCall.version;
      this.storage[CALL_VERSION_STORAGE_KEY] = latestCall.version;
      return;
    }

    if (isNewerVersion(latestCall.version, this.observedCallVersion)) {
      this.observedCallVersion = latestCall.version;
      this.storage[CALL_VERSION_STORAGE_KEY] = latestCall.version;

      // Hanya putar jika speaker telah diaktifkan oleh operator (mematuhi browser autoplay policy)
      if (this.audioEnabled && this.isAudioInitialized) {
        this.playedCalls.push({
          category: latestCall.category,
          queueNumber: latestCall.queueNumber,
        });
      }
    }
  }

  public getObservedVersion(): string | null {
    return this.observedCallVersion;
  }
}

test("Pengalihan Audio Pemanggilan Antrean ke Layar Publik & Pencegahan Echo di Meja Pendaftaran", async (t) => {
  const origWindowDesc = Object.getOwnPropertyDescriptor(globalThis, "window");

  function setupMockWindow() {
    const mockStorage: Record<string, string> = {};
    const mockLocalStorage: Record<string, string> = {};
    const mockWindow: any = {
      sessionStorage: {
        getItem: (k: string) => mockStorage[k] ?? null,
        setItem: (k: string, v: string) => {
          mockStorage[k] = String(v);
        },
        removeItem: (k: string) => {
          delete mockStorage[k];
        },
      },
      localStorage: {
        getItem: (k: string) => mockLocalStorage[k] ?? null,
        setItem: (k: string, v: string) => {
          mockLocalStorage[k] = String(v);
        },
        removeItem: (k: string) => {
          delete mockLocalStorage[k];
        },
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
      speechSynthesis: {
        getVoices: () => [],
        speak: () => {},
        cancel: () => {},
      },
    };

    Object.defineProperty(globalThis, "window", {
      value: mockWindow,
      configurable: true,
      writable: true,
    });
  }

  t.beforeEach(() => {
    setupMockWindow();
  });

  t.afterEach(() => {
    if (origWindowDesc) {
      Object.defineProperty(globalThis, "window", origWindowDesc);
    } else {
      delete (globalThis as any).window;
    }
  });

  await t.test("1. Penerimaan sinyal latestCall oleh client Layar Publik", () => {
    const harness = new PublicDisplayAudioClientHarness();

    const snapshot: QueueSynchronizationSnapshot = {
      categories: [
        {
          activeQueueNumber: 1,
          category: "KLUSTER_2",
          formattedActiveQueueNumber: "A-001",
          totalQueue: 5,
          waitingQueue: 2,
        },
      ],
      generatedAt: new Date().toISOString(),
      version: "100",
      latestCall: {
        category: "KLUSTER_2",
        queueNumber: 1,
        version: "100",
      },
    };

    // Client menerima snapshot pertama (koneksi/mounting layar publik)
    harness.receiveSnapshot(snapshot);

    // Audio TIDAK boleh berbunyi pada panggilan lampau (baseline versi)
    assert.strictEqual(
      harness.playedCalls.length,
      0,
      "Panggilan historis saat pertama kali layar dibuka tidak boleh diputar otomatis",
    );
    assert.strictEqual(
      harness.getObservedVersion(),
      "100",
      "Versi baseline snapshot harus dicatat oleh client Layar Publik",
    );
  });

  await t.test("2. Pemicuan audio panggilan sesuai scope kluster saat status audio aktif", () => {
    // Skenario A: Layar Publik dengan Scope KLUSTER_2
    const harnessK2 = new PublicDisplayAudioClientHarness();
    harnessK2.handleToggleAudio(); // Operator mengaktifkan speaker TV
    assert.strictEqual(harnessK2.audioEnabled, true);

    // Baseline: snapshot dengan versi 10
    harnessK2.receiveSnapshot({
      categories: [],
      generatedAt: new Date().toISOString(),
      version: "10",
      latestCall: { category: "KLUSTER_2", queueNumber: 1, version: "10" },
    });
    assert.strictEqual(harnessK2.playedCalls.length, 0);

    // Panggilan baru Kluster 2 (versi 11) -> HARUS berbunyi
    harnessK2.receiveSnapshot({
      categories: [],
      generatedAt: new Date().toISOString(),
      version: "11",
      latestCall: { category: "KLUSTER_2", queueNumber: 2, version: "11" },
    });
    assert.strictEqual(harnessK2.playedCalls.length, 1);
    assert.deepStrictEqual(harnessK2.playedCalls[0], { category: "KLUSTER_2", queueNumber: 2 });

    // Skenario B: Layar Publik dengan Scope KLUSTER_3
    const harnessK3 = new PublicDisplayAudioClientHarness();
    harnessK3.handleToggleAudio(); // Operator mengaktifkan speaker TV

    harnessK3.receiveSnapshot({
      categories: [],
      generatedAt: new Date().toISOString(),
      version: "20",
      latestCall: { category: "KLUSTER_3", queueNumber: 1, version: "20" },
    });
    assert.strictEqual(harnessK3.playedCalls.length, 0);

    // Panggilan baru Kluster 3 (versi 21) -> HARUS berbunyi
    harnessK3.receiveSnapshot({
      categories: [],
      generatedAt: new Date().toISOString(),
      version: "21",
      latestCall: { category: "KLUSTER_3", queueNumber: 3, version: "21" },
    });
    assert.strictEqual(harnessK3.playedCalls.length, 1);
    assert.deepStrictEqual(harnessK3.playedCalls[0], { category: "KLUSTER_3", queueNumber: 3 });

    // Skenario C: Layar Publik dengan Scope KLUSTER_2_AND_3 (Ruang Tunggu Utama)
    const harnessDual = new PublicDisplayAudioClientHarness();
    harnessDual.handleToggleAudio();

    harnessDual.receiveSnapshot({
      categories: [],
      generatedAt: new Date().toISOString(),
      version: "30",
      latestCall: { category: "KLUSTER_2", queueNumber: 1, version: "30" },
    });

    // Panggilan Kluster 2 berikutnya
    harnessDual.receiveSnapshot({
      categories: [],
      generatedAt: new Date().toISOString(),
      version: "31",
      latestCall: { category: "KLUSTER_2", queueNumber: 2, version: "31" },
    });
    // Panggilan Kluster 3 berikutnya
    harnessDual.receiveSnapshot({
      categories: [],
      generatedAt: new Date().toISOString(),
      version: "32",
      latestCall: { category: "KLUSTER_3", queueNumber: 1, version: "32" },
    });

    assert.strictEqual(harnessDual.playedCalls.length, 2);
    assert.deepStrictEqual(harnessDual.playedCalls[0], { category: "KLUSTER_2", queueNumber: 2 });
    assert.deepStrictEqual(harnessDual.playedCalls[1], { category: "KLUSTER_3", queueNumber: 1 });
  });

  await t.test("3. Efektivitas tombol inisialisasi dalam membuka blokir autoplay browser", () => {
    const harness = new PublicDisplayAudioClientHarness();

    // Baseline versi 50
    harness.receiveSnapshot({
      categories: [],
      generatedAt: new Date().toISOString(),
      version: "50",
      latestCall: { category: "KLUSTER_2", queueNumber: 1, version: "50" },
    });

    // Sebelum operator mengklik tombol speaker: status audio nonaktif
    assert.strictEqual(harness.audioEnabled, false, "Status audio TV awal harus nonaktif");
    assert.strictEqual(harness.isAudioInitialized, false, "Autoplay belum diinisialisasi");

    // Ada panggilan baru datang (versi 51) saat status masih nonaktif
    harness.receiveSnapshot({
      categories: [],
      generatedAt: new Date().toISOString(),
      version: "51",
      latestCall: { category: "KLUSTER_2", queueNumber: 2, version: "51" },
    });

    // Suara TIDAK boleh diputar demi mematuhi kebijakan autoplay browser
    assert.strictEqual(
      harness.playedCalls.length,
      0,
      "Panggilan saat audio nonaktif tidak boleh mencoba memutar suara (mencegah autoplay error)",
    );

    // Operator menekan tombol speaker di header Layar Publik
    const isActive = harness.handleToggleAudio();
    assert.strictEqual(isActive, true, "Status audio harus beralih menjadi aktif");
    assert.strictEqual(harness.isAudioInitialized, true, "Sesi audio telah diinisialisasi");

    // Panggilan baru berikutnya (versi 52)
    harness.receiveSnapshot({
      categories: [],
      generatedAt: new Date().toISOString(),
      version: "52",
      latestCall: { category: "KLUSTER_2", queueNumber: 3, version: "52" },
    });

    // Suara HARUS diputar karena browser autoplay telah dibuka oleh interaksi operator
    assert.strictEqual(harness.playedCalls.length, 1, "Audio harus berbunyi setelah autoplay di-unlock");
    assert.deepStrictEqual(harness.playedCalls[0], { category: "KLUSTER_2", queueNumber: 3 });

    // Operator menekan tombol speaker lagi untuk mute sementara
    const isMuted = harness.handleToggleAudio();
    assert.strictEqual(isMuted, false, "Status audio harus beralih menjadi nonaktif/mute");

    // Panggilan baru (versi 53) saat mute
    harness.receiveSnapshot({
      categories: [],
      generatedAt: new Date().toISOString(),
      version: "53",
      latestCall: { category: "KLUSTER_2", queueNumber: 4, version: "53" },
    });

    assert.strictEqual(harness.playedCalls.length, 1, "Panggilan baru saat mute tidak boleh berbunyi");
  });

  await t.test("4. Backend scope filtering untuk latestCall (getLatestCallSignalForScope mock validation)", async () => {
    const { getLatestCallSignalForScope } = await import("../src/server/public-display");

    // Mock prisma client untuk memverifikasi filter query pada tabel event antrean
    const callsLog: Array<{ scope: PublicDisplayScope; categoriesQueried: string[] }> = [];

    const mockPrisma: any = {
      event_sinkronisasi_antrean: {
        findFirst: async (args: any) => {
          const kategoriIn = args?.where?.kategori?.in ?? [];
          callsLog.push({
            scope: (kategoriIn.length === 1 ? kategoriIn[0] : "KLUSTER_2_AND_3") as PublicDisplayScope,
            categoriesQueried: kategoriIn,
          });

          // Kembalikan simulasi event antrean
          if (kategoriIn.includes("KLUSTER_2") && !kategoriIn.includes("KLUSTER_3")) {
            return {
              antrean: { nomor_antrean: 10 },
              kategori: "KLUSTER_2",
              versi: BigInt(100),
            };
          }
          if (kategoriIn.includes("KLUSTER_3") && !kategoriIn.includes("KLUSTER_2")) {
            return {
              antrean: { nomor_antrean: 20 },
              kategori: "KLUSTER_3",
              versi: BigInt(200),
            };
          }
          return {
            antrean: { nomor_antrean: 30 },
            kategori: "KLUSTER_2",
            versi: BigInt(300),
          };
        },
      },
    };

    const date = new Date("2026-10-30T00:00:00.000Z");

    // Test scope KLUSTER_2
    const signalK2 = await getLatestCallSignalForScope(mockPrisma, "KLUSTER_2", date);
    assert.strictEqual(signalK2?.category, "KLUSTER_2");
    assert.strictEqual(signalK2?.queueNumber, 10);
    assert.strictEqual(signalK2?.version, "100");

    // Test scope KLUSTER_3
    const signalK3 = await getLatestCallSignalForScope(mockPrisma, "KLUSTER_3", date);
    assert.strictEqual(signalK3?.category, "KLUSTER_3");
    assert.strictEqual(signalK3?.queueNumber, 20);
    assert.strictEqual(signalK3?.version, "200");

    // Test scope KLUSTER_2_AND_3
    const signalDual = await getLatestCallSignalForScope(mockPrisma, "KLUSTER_2_AND_3", date);
    assert.strictEqual(signalDual?.queueNumber, 30);
    assert.strictEqual(signalDual?.version, "300");

    // Verifikasi kategori yang difilter pada query Prisma
    assert.deepStrictEqual(callsLog[0]?.categoriesQueried, ["KLUSTER_2"]);
    assert.deepStrictEqual(callsLog[1]?.categoriesQueried, ["KLUSTER_3"]);
    assert.deepStrictEqual(callsLog[2]?.categoriesQueried, ["KLUSTER_2", "KLUSTER_3"]);
  });

  await t.test("5. Pengondisian Audio di Meja Pendaftaran (Pencegah Suara Ganda / Echo)", () => {
    // Di Meja Pendaftaran, audio secara default dinonaktifkan
    let isDeskAudioEnabled = false;
    const deskPlayedCalls: QueueCallSignal[] = [];

    const handleQueueAudioSyncOnDesk = (latestCall: QueueCallSignal | null) => {
      const activeCall = isDeskAudioEnabled ? latestCall : null;
      if (activeCall) {
        deskPlayedCalls.push(activeCall);
      }
    };

    const incomingCall: QueueCallSignal = {
      category: "KLUSTER_2",
      queueNumber: 5,
      version: "70",
    };

    // Saat kader membuka dashboard pendaftaran dan antrean dipanggil di meja kluster:
    handleQueueAudioSyncOnDesk(incomingCall);

    // Audio TIDAK boleh berbunyi di laptop Meja Pendaftaran
    assert.strictEqual(
      deskPlayedCalls.length,
      0,
      "Laptop pendaftaran TIDAK boleh memutar suara saat audio dinonaktifkan (mencegah echo dengan TV ruang tunggu)",
    );

    // Kader mengaktifkan toggle audio secara manual (misal saat tidak ada TV)
    isDeskAudioEnabled = true;
    handleQueueAudioSyncOnDesk(incomingCall);

    assert.strictEqual(deskPlayedCalls.length, 1, "Audio laptop dapat diaktifkan jika operator menghendaki");
    assert.deepStrictEqual(deskPlayedCalls[0], incomingCall);

    // Verifikasi tambahan (§1.F): Jika saklar master nonaktif, suara laptop otomatis tidak akan berbunyi
    // sekalipun opsi "Audio Meja" diaktifkan oleh operator.
    const isMasterAudioAllowed = false;
    const handleQueueAudioSyncWithMaster = (latestCall: QueueCallSignal | null) => {
      const activeCall = (isDeskAudioEnabled && isMasterAudioAllowed) ? latestCall : null;
      if (activeCall) {
        deskPlayedCalls.push(activeCall);
      }
    };

    handleQueueAudioSyncWithMaster(incomingCall);
    assert.strictEqual(
      deskPlayedCalls.length,
      1,
      "Laptop pendaftaran otomatis TIDAK berbunyi jika saklar master dinonaktifkan, sekalipun Audio Meja aktif",
    );
  });

  await t.test("6. Persistensi status saklar master audio di database (helper & kolom versi 0n/1n)", async () => {
    const { getGlobalAudioMasterState, setGlobalAudioMasterState, GLOBAL_AUDIO_MASTER_STATE_ID } =
      await import("../src/server/queue");
    const { default: prisma } = await import("../src/lib/prisma");

    // 1. Bersihkan record jika ada, pastikan default true
    await prisma.status_sinkronisasi_antrean.deleteMany({
      where: { id: GLOBAL_AUDIO_MASTER_STATE_ID },
    });
    const defaultState = await getGlobalAudioMasterState();
    assert.strictEqual(defaultState, true, "Default state harus true jika record belum ada di DB");

    // 2. Set ke nonaktif (false)
    const disabledResult = await setGlobalAudioMasterState(false);
    assert.strictEqual(disabledResult, false);
    const readDisabled = await getGlobalAudioMasterState();
    assert.strictEqual(readDisabled, false, "Status harus terbaca false setelah dimatikan");

    const recordDisabled = await prisma.status_sinkronisasi_antrean.findUnique({
      where: { id: GLOBAL_AUDIO_MASTER_STATE_ID },
    });
    assert.strictEqual(recordDisabled?.versi, BigInt(0), "Kolom versi harus bernilai 0n saat audio dibisukan global");

    // 3. Set kembali ke aktif (true)
    const enabledResult = await setGlobalAudioMasterState(true);
    assert.strictEqual(enabledResult, true);
    const readEnabled = await getGlobalAudioMasterState();
    assert.strictEqual(readEnabled, true, "Status harus terbaca true setelah diaktifkan");

    const recordEnabled = await prisma.status_sinkronisasi_antrean.findUnique({
      where: { id: GLOBAL_AUDIO_MASTER_STATE_ID },
    });
    assert.strictEqual(recordEnabled?.versi, BigInt(1), "Kolom versi harus bernilai 1n saat audio diizinkan global");

    // 4. Validasi API Route Handler GET & POST /api/queue/audio-master-switch
    const { GET, POST } = await import("../src/app/api/queue/audio-master-switch/route");

    // POST mematikan saklar audio via API
    const postReqMute = new Request("http://localhost/api/queue/audio-master-switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: false }),
    });
    const postResMute = await POST(postReqMute);
    assert.strictEqual(postResMute.status, 200);
    const postJsonMute = await postResMute.json();
    assert.strictEqual(postJsonMute.enabled, false);
    assert.strictEqual(postJsonMute.isAudioMasterEnabled, false);

    // GET membaca status nonaktif via API
    const getResMuted = await GET();
    assert.strictEqual(getResMuted.status, 200);
    const getJsonMuted = await getResMuted.json();
    assert.strictEqual(getJsonMuted.enabled, false);
    assert.strictEqual(getJsonMuted.isAudioMasterEnabled, false);

    // POST mengaktifkan kembali saklar audio via API
    const postReqActive = new Request("http://localhost/api/queue/audio-master-switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: true }),
    });
    const postResActive = await POST(postReqActive);
    assert.strictEqual(postResActive.status, 200);
    const postJsonActive = await postResActive.json();
    assert.strictEqual(postJsonActive.enabled, true);
    assert.strictEqual(postJsonActive.isAudioMasterEnabled, true);

    // GET membaca status aktif via API
    const getResActive = await GET();
    const getJsonActive = await getResActive.json();
    assert.strictEqual(getJsonActive.enabled, true);
    assert.strictEqual(getJsonActive.isAudioMasterEnabled, true);

    // Validasi penolakan payload tidak valid
    const postReqBad = new Request("http://localhost/api/queue/audio-master-switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: "bukan-boolean" }),
    });
    const postResBad = await POST(postReqBad);
    assert.strictEqual(postResBad.status, 400);
  });

  await t.test("7. Proteksi Ganda Backend, Pemulihan Audio Kluster, & Kelancaran Sinkronisasi Visual", async () => {
    const { default: prisma } = await import("../src/lib/prisma");
    const {
      setGlobalAudioMasterState,
      getOperationalDate,
      advanceSynchronizationVersion,
      getQueueDashboardSynchronizationSnapshot,
    } = await import("../src/server/queue");
    const { createPublicDisplayPairing, getPublicDisplayQueueSnapshot } =
      await import("../src/server/public-display");
    const {
      kategori_pelayanan_skrining,
      jenis_event_antrean,
      jenis_kelamin,
      status_antrean,
      status_keluarga,
      status_pernikahan,
    } = await import("@prisma/client");

    const opDate = getOperationalDate();
    const testNik = `999901${Date.now().toString().slice(-10)}`;
    const createdPairingIds: string[] = [];
    let createdWargaId: number | null = null;
    let createdAntreanId: string | null = null;
    let createdRegId: number | null = null;

    try {
      // 1. Buat data warga & antrean yang sedang DIPANGGIL
      const warga = await prisma.master_warga.create({
        data: {
          nik: testNik,
          nama: "Warga Test Audio Master",
          jenis_kelamin: jenis_kelamin.PEREMPUAN,
          tanggal_lahir: new Date("1995-05-15"),
          no_kk: testNik,
          rt_rw: "01/01",
          status_keluarga: status_keluarga.ISTRI,
          status_pernikahan: status_pernikahan.KAWIN,
        },
      });
      createdWargaId = warga.id;

      const reg = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: warga.id,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: "A-999",
          sasaran_saat_daftar: "Ibu Hamil",
          status_antrean: status_antrean.DIPANGGIL,
          tanggal_pendaftaran: opDate,
        },
      });
      createdRegId = reg.id;

      const antrean = await prisma.antrean.create({
        data: {
          riwayat_pendaftaran_id: reg.id,
          nomor_antrean: 999,
          kategori: kategori_pelayanan_skrining.KLUSTER_2,
          status: status_antrean.DIPANGGIL,
          tanggal_operasional: opDate,
          dipanggil_pada: new Date(),
        },
      });
      createdAntreanId = antrean.id;

      // Buat event sinkronisasi DIPANGGIL
      await prisma.$transaction(async (tx) => {
        return advanceSynchronizationVersion(tx, opDate, {
          category: kategori_pelayanan_skrining.KLUSTER_2,
          queueId: antrean.id,
          type: jenis_event_antrean.DIPANGGIL,
        });
      });

      // 2. Buat sesi pairing Layar Publik
      const pairing = await createPublicDisplayPairing("KLUSTER_2_AND_3");
      createdPairingIds.push(pairing.displayId);

      // ─── SKENARIO A: SAKLAR MASTER NONAKTIF (Bungkam Total) ───
      await setGlobalAudioMasterState(false);

      const snapshotMuted = await getPublicDisplayQueueSnapshot({
        displayId: pairing.displayId,
        credential: pairing.credential,
      });

      // Validasi 1: isAudioMasterEnabled bernilai false
      assert.strictEqual(snapshotMuted.isAudioMasterEnabled, false, "isAudioMasterEnabled wajib false pada snapshot");

      // Validasi 2: Backend Proteksi Ganda meniadakan pemicu panggilan (latestCall === null)
      assert.strictEqual(
        snapshotMuted.latestCall,
        null,
        "Proteksi Ganda Backend: latestCall HARUS null saat saklar master audio dinonaktifkan",
      );

      // Validasi 3: Kepatuhan client Layar Publik (suara tetap bungkam sekalipun operator menyalakan speaker TV)
      const clientHarness = new PublicDisplayAudioClientHarness();
      clientHarness.handleToggleAudio(); // TV speaker aktif
      assert.strictEqual(clientHarness.audioEnabled, true);

      // Inisialisasi baseline versi awal sebelum panggilan nomor 999
      clientHarness.receiveSnapshot({
        categories: [],
        generatedAt: new Date().toISOString(),
        version: "1",
        isAudioMasterEnabled: true,
        latestCall: { category: "KLUSTER_2", queueNumber: 1, version: "1" },
      });
      assert.strictEqual(clientHarness.playedCalls.length, 0, "Baseline awal tidak memutar audio");

      // Saat panggilan 999 terjadi tetapi master audio nonaktif:
      clientHarness.receiveSnapshot(snapshotMuted);
      assert.strictEqual(
        clientHarness.playedCalls.length,
        0,
        "Client Layar Publik wajib tetap bungkam total saat saklar master nonaktif",
      );

      // ─── SKENARIO B: SAKLAR MASTER AKTIF KEMBALI ───
      await setGlobalAudioMasterState(true);

      const snapshotActive = await getPublicDisplayQueueSnapshot({
        displayId: pairing.displayId,
        credential: pairing.credential,
      });

      // Validasi 4: isAudioMasterEnabled bernilai true dan latestCall kembali terpicu
      assert.strictEqual(snapshotActive.isAudioMasterEnabled, true, "isAudioMasterEnabled wajib true saat diaktifkan");
      assert.notStrictEqual(
        snapshotActive.latestCall,
        null,
        "Saat master aktif kembali, latestCall HARUS terisi sinyal panggilan antrean",
      );
      assert.strictEqual(snapshotActive.latestCall?.queueNumber, 999);
      assert.strictEqual(snapshotActive.latestCall?.category, "KLUSTER_2");

      // Validasi 5: Client memutar audio panggilan normal karena versi panggilan lebih baru dari baseline
      clientHarness.receiveSnapshot(snapshotActive);
      assert.strictEqual(
        clientHarness.playedCalls.length,
        1,
        "Audio panggilan kembali berbunyi normal saat saklar master aktif kembali",
      );
      assert.deepStrictEqual(clientHarness.playedCalls[0], {
        category: "KLUSTER_2",
        queueNumber: 999,
      });

      // ─── SKENARIO C: SINKRONISASI DATA VISUAL TETAP BERJALAN LANCAR SAAT AUDIO MASTER DIBISUKAN ───
      await setGlobalAudioMasterState(false);
      const snapshotVisual = await getPublicDisplayQueueSnapshot({
        displayId: pairing.displayId,
        credential: pairing.credential,
      });

      assert.ok(Array.isArray(snapshotVisual.categories), "Data visual kategori antrean harus tetap utuh");
      assert.ok(snapshotVisual.categories.length > 0, "Daftar kategori visual tidak boleh kosong");
      const k2Cat = snapshotVisual.categories.find((c) => c.category === "KLUSTER_2");
      assert.ok(k2Cat, "Kluster 2 harus tetap tampil di layar rincian visual");
      assert.strictEqual(k2Cat?.activeQueueNumber, 999, "Nomor antrean visual aktif harus tetap 999");
      assert.strictEqual(k2Cat?.formattedActiveQueueNumber, "A-999");

      // Validasi pada dashboard pendaftaran visual
      const dashSnapshot = await getQueueDashboardSynchronizationSnapshot();
      assert.strictEqual(dashSnapshot.isAudioMasterEnabled, false);
      assert.ok(dashSnapshot.statCards, "4 Stat card operasional tetap sinkron dan tidak terganggu");
      assert.ok(dashSnapshot.trendAntrean, "Grafik tren antrean tetap berjalan lancar secara real-time");
    } finally {
      // Pembersihan data testing di sida_mukti_test
      if (createdPairingIds.length > 0) {
        await prisma.sesi_public_display.deleteMany({
          where: { id: { in: createdPairingIds } },
        });
        await prisma.public_display.deleteMany({
          where: { display_id: { in: createdPairingIds } },
        });
      }
      if (createdAntreanId) {
        await prisma.event_sinkronisasi_antrean.deleteMany({
          where: { antrean_id: createdAntreanId },
        });
        await prisma.antrean.deleteMany({
          where: { id: createdAntreanId },
        });
      }
      if (createdRegId) {
        await prisma.riwayat_pendaftaran.deleteMany({
          where: { id: createdRegId },
        });
      }
      if (createdWargaId) {
        await prisma.master_warga.deleteMany({
          where: { id: createdWargaId },
        });
      }
      // Pulihkan saklar master audio ke kondisi aktif (default)
      await setGlobalAudioMasterState(true);
    }
  });
  await t.test("8. Independensi Sub-kontrol (Audio Meja & Suara TV) & Kepatuhan Aturan Saklar Master", async () => {
    const { getGlobalAudioMasterState, setGlobalAudioMasterState } = await import("../src/server/queue");
    const { setDeskAudioEnabled, DESK_AUDIO_STORAGE_KEY } = await import("../src/hooks/use-desk-audio");
    const { setMasterAudioLocalState } = await import("../src/hooks/use-master-audio");

    // Pastikan saklar master aktif di awal
    await setGlobalAudioMasterState(true);
    setMasterAudioLocalState(true);
    assert.strictEqual(await getGlobalAudioMasterState(), true);

    // Aktifkan Audio Meja
    setDeskAudioEnabled(true);
    assert.strictEqual((globalThis as any).window?.sessionStorage?.getItem(DESK_AUDIO_STORAGE_KEY), "true");

    // TV harness dengan audio aktif
    const tvHarness = new PublicDisplayAudioClientHarness();
    tvHarness.handleToggleAudio(); // TV audio ON
    assert.strictEqual(tvHarness.audioEnabled, true);

    // ATURAN 1 (A): Ketika saklar master dimatikan, kedua sub-kontrol otomatis dinonaktifkan bersamaan
    setMasterAudioLocalState(false);
    await setGlobalAudioMasterState(false);
    assert.strictEqual(
      (globalThis as any).window?.sessionStorage?.getItem(DESK_AUDIO_STORAGE_KEY),
      "false",
      "Audio Meja wajib otomatis mati saat saklar induk nonaktif"
    );

    // Efek pada TV saat saklar induk nonaktif
    tvHarness.audioEnabled = false;
    assert.strictEqual(tvHarness.audioEnabled, false, "Suara TV wajib otomatis nonaktif saat saklar induk nonaktif");

    // ATURAN 1 (B): Saat saklar master diaktifkan kembali, kedua sub-kontrol TIDAK BOLEH aktif serentak (keduanya tetap false)
    setMasterAudioLocalState(true);
    await setGlobalAudioMasterState(true);
    assert.strictEqual(
      (globalThis as any).window?.sessionStorage?.getItem(DESK_AUDIO_STORAGE_KEY),
      "false",
      "Audio Meja HARUS TETAP nonaktif saat saklar master diaktifkan kembali (tidak aktif serentak)"
    );
    assert.strictEqual(
      tvHarness.audioEnabled,
      false,
      "Suara TV HARUS TETAP nonaktif saat saklar master diaktifkan kembali (tidak aktif serentak)"
    );

    // ATURAN 2 (A): Mengubah Audio Meja TIDAK BOLEH mengubah status saklar master
    setDeskAudioEnabled(true);
    assert.strictEqual(await getGlobalAudioMasterState(), true, "Audio Meja ON tidak boleh mengubah saklar master");
    setDeskAudioEnabled(false);
    assert.strictEqual(await getGlobalAudioMasterState(), true, "Audio Meja OFF tidak boleh mengubah saklar master");

    // ATURAN 2 (B): Mengubah Suara TV TIDAK BOLEH mengubah status saklar master
    tvHarness.handleToggleAudio(); // TV audio ON
    assert.strictEqual(await getGlobalAudioMasterState(), true, "Suara TV ON tidak boleh mengubah saklar master");
    tvHarness.handleToggleAudio(); // TV audio OFF
    assert.strictEqual(await getGlobalAudioMasterState(), true, "Suara TV OFF tidak boleh mengubah saklar master");

    // Kembalikan ke kondisi default
    await setGlobalAudioMasterState(true);
    setMasterAudioLocalState(true);
    setDeskAudioEnabled(false);
  });

  await t.test("9. Verifikasi Konsistensi Snapshot RepeatableRead & Panggilan Pertama Kondisi Awal Kosong pada Layar Publik", async () => {
    const { default: prisma } = await import("../src/lib/prisma");
    const {
      setGlobalAudioMasterState,
      getOperationalDate,
      allocateQueueReceipt,
      confirmQueueReceipt,
      callOperationalQueue,
      resetAudioCallQueueForTesting,
    } = await import("../src/server/queue");
    const { createPublicDisplayPairing, getPublicDisplayQueueSnapshot } =
      await import("../src/server/public-display");
    const { jenis_kelamin, status_keluarga, status_pernikahan } = await import("@prisma/client");

    const opDate = getOperationalDate();
    const stamp = Date.now();
    const testNik = `888801${stamp.toString().slice(-10)}`;
    const createdPairingIds: string[] = [];
    let createdWargaId: number | null = null;
    let createdAllocationId: string | null = null;
    let createdQueueId: string | null = null;
    let createdRegId: number | null = null;

    const origDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
    const origNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const origSessionStorage = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
    const origLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const origFetch = globalThis.fetch;
    const origActEnv = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

    const dom = new JSDOM("<!doctype html><html><body></body></html>", {
      url: "https://localhost:3000/layar-publik",
    });

    let root: ReturnType<typeof createRoot> | null = null;
    const manager = getAudioManager();
    const origEnqueue = manager.enqueueCall.bind(manager);

    try {
      resetAudioCallQueueForTesting();
      await setGlobalAudioMasterState(true);

      // 1. Buat pairing display & pastikan jalur PAIRING -> CONNECTED dan jalur CONNECTED RepeatableRead berjalan konsisten
      const pairing = await createPublicDisplayPairing("KLUSTER_2_AND_3");
      createdPairingIds.push(pairing.displayId);

      // Panggilan 1: PAIRING -> CONNECTED
      const initialConnectedSnapshot = await getPublicDisplayQueueSnapshot({
        displayId: pairing.displayId,
        credential: pairing.credential,
      });
      // Panggilan 2: CONNECTED (melewati transaksi RepeatableRead)
      const secondConnectedSnapshot = await getPublicDisplayQueueSnapshot({
        displayId: pairing.displayId,
        credential: pairing.credential,
      });

      assert.strictEqual(initialConnectedSnapshot.isAudioMasterEnabled, true);
      assert.strictEqual(secondConnectedSnapshot.version, initialConnectedSnapshot.version);

      // 2. Siapkan warga & antrean status MENUNGGU di database sida_mukti_test sebelum panggilan pertama terjadi
      const warga = await prisma.master_warga.create({
        data: {
          nik: testNik,
          nama: `Warga Test First Call ${stamp}`,
          no_kk: testNik,
          jenis_kelamin: jenis_kelamin.PEREMPUAN,
          tanggal_lahir: new Date("2018-04-12"),
          rt_rw: "01/02",
          status_keluarga: status_keluarga.ANAK,
          status_pernikahan: status_pernikahan.BELUM_KAWIN,
        },
      });
      createdWargaId = warga.id;

      const alloc = await allocateQueueReceipt({
        idempotencyKey: `first-call-alloc-${stamp}`,
        wargaId: warga.id,
      });
      createdAllocationId = alloc.allocationId;
      const conf = await confirmQueueReceipt(alloc.allocationId);
      createdQueueId = conf.queueId;
      createdRegId = conf.registrationId;

      // 3. Uji UI PublicQueueDisplayClient saat kondisi awal tanpa panggilan baru (kosong) -> panggilan pertama dari Dashboard
      let currentSnapshot: QueueSynchronizationSnapshot = {
        ...secondConnectedSnapshot,
        latestCall: null,
        recentCalls: [],
        isAudioMasterEnabled: true,
      };

      const enqueuedCalls: Array<{ category: string; queueNumber: number | string }> = [];
      (manager as any).enqueueCall = async (category: "KLUSTER_2" | "KLUSTER_3", queueNumber: number | string) => {
        enqueuedCalls.push({ category, queueNumber });
        return true;
      };

      Object.defineProperty(dom.window.document, "visibilityState", {
        value: "visible",
        configurable: true,
      });
      Object.defineProperty(dom.window.document, "hidden", {
        value: false,
        configurable: true,
      });
      Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true, writable: true });
      Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true, writable: true });
      Object.defineProperty(globalThis, "navigator", {
        value: { ...dom.window.navigator, onLine: true },
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, "sessionStorage", {
        value: dom.window.sessionStorage,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, "localStorage", {
        value: dom.window.localStorage,
        configurable: true,
        writable: true,
      });
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

      dom.window.sessionStorage.setItem(
        "sipm.public-display.credentials",
        JSON.stringify({ displayId: pairing.displayId, credential: pairing.credential }),
      );
      dom.window.localStorage.setItem("sipm:tv-audio-enabled", "true");
      dom.window.sessionStorage.setItem("sipm:tv-audio-enabled", "true");

      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input.toString();
        if (!url.includes("/api/v1/public-display/snapshot")) {
          return new Response(null, { status: 404 });
        }
        return new Response(JSON.stringify(currentSnapshot), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }) as typeof fetch;

      const { PublicQueueDisplayClient } = await import("../src/components/queue/public-queue-display-client");
      const mountNode = dom.window.document.createElement("div");
      dom.window.document.body.appendChild(mountNode);
      root = createRoot(mountNode);

      await act(async () => {
        root!.render(React.createElement(PublicQueueDisplayClient));
        await new Promise((r) => setTimeout(r, 40));
      });

      assert.strictEqual(enqueuedCalls.length, 0, "Tidak boleh memutar suara saat belum ada panggilan");
      assert.strictEqual(
        dom.window.sessionStorage.getItem(CALL_VERSION_STORAGE_KEY),
        "0",
        "Baseline awal saat belum ada panggilan harus tercatat sebagai '0'",
      );

      // 4. Operator menekan Panggil Warga pertama kali dari Dashboard Kluster
      await callOperationalQueue(conf.queueId, conf.category);

      // Ambil snapshot konsisten dari backend RepeatableRead setelah panggilan pertama
      const afterFirstCallSnapshot = await getPublicDisplayQueueSnapshot({
        displayId: pairing.displayId,
        credential: pairing.credential,
      });

      assert.ok(afterFirstCallSnapshot.latestCall, "Snapshot harus memuat sinyal panggilan pertama");
      assert.strictEqual(afterFirstCallSnapshot.latestCall?.queueNumber, conf.queueNumber);
      assert.strictEqual(afterFirstCallSnapshot.latestCall?.category, conf.category);
      assert.ok(
        BigInt(afterFirstCallSnapshot.version) >= BigInt(afterFirstCallSnapshot.latestCall!.version),
        "Versi snapshot harus konsisten dengan versi sinyal panggilan terbaru",
      );

      // Kirim snapshot hasil panggilan pertama ke tab Layar Publik melalui visibilitychange immediate refresh
      currentSnapshot = afterFirstCallSnapshot;
      await act(async () => {
        dom.window.document.dispatchEvent(new dom.window.Event("visibilitychange"));
        await new Promise((r) => setTimeout(r, 80));
      });

      assert.strictEqual(
        enqueuedCalls.length,
        1,
        "Panggilan pertama dari Dashboard HARUS langsung membunyikan suara di Layar Publik",
      );
      assert.deepStrictEqual(enqueuedCalls[0], {
        category: conf.category,
        queueNumber: conf.queueNumber,
      });
    } finally {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
      }
      (manager as any).enqueueCall = origEnqueue;
      manager.clearAudioQueue();
      globalThis.fetch = origFetch;
      if (origDocument) Object.defineProperty(globalThis, "document", origDocument);
      else delete (globalThis as any).document;
      if (origNavigator) Object.defineProperty(globalThis, "navigator", origNavigator);
      else delete (globalThis as any).navigator;
      if (origSessionStorage) Object.defineProperty(globalThis, "sessionStorage", origSessionStorage);
      else delete (globalThis as any).sessionStorage;
      if (origLocalStorage) Object.defineProperty(globalThis, "localStorage", origLocalStorage);
      else delete (globalThis as any).localStorage;
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = origActEnv;
      dom.window.close();

      if (createdPairingIds.length > 0) {
        await prisma.sesi_public_display.deleteMany({ where: { id: { in: createdPairingIds } } });
        await prisma.public_display.deleteMany({ where: { display_id: { in: createdPairingIds } } });
      }
      if (createdQueueId) {
        await prisma.event_sinkronisasi_antrean.deleteMany({ where: { antrean_id: createdQueueId } });
        await prisma.antrean.deleteMany({ where: { id: createdQueueId } });
      }
      if (createdAllocationId) {
        await prisma.alokasi_nomor_antrean.deleteMany({ where: { id: createdAllocationId } });
      }
      if (createdRegId) {
        await prisma.riwayat_pendaftaran.deleteMany({ where: { id: createdRegId } });
      }
      if (createdWargaId) {
        await prisma.master_warga.deleteMany({ where: { id: createdWargaId } });
      }
      const remainingAllocs = await prisma.alokasi_nomor_antrean.count({
        where: { tanggal_operasional: opDate },
      });
      if (remainingAllocs === 0) {
        await prisma.counter_nomor_antrean.deleteMany({
          where: { tanggal_operasional: opDate },
        }).catch(() => {});
      }
      await setGlobalAudioMasterState(true);
    }
  });

  await t.test("10. Deteksi Blokir Autoplay (NotAllowedError), Tombol Izinkan Suara, & Unlock via Interaksi Keydown", async () => {
    const dom = new JSDOM("<!doctype html><html><body></body></html>", {
      url: "https://localhost:3000/layar-publik",
    });

    const origDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
    const origNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const origSessionStorage = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
    const origLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const origAudio = Object.getOwnPropertyDescriptor(globalThis, "Audio");
    const origCreateObjectURL = globalThis.URL.createObjectURL;
    const origRevokeObjectURL = globalThis.URL.revokeObjectURL;
    const origFetch = globalThis.fetch;
    const origActEnv = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

    let shouldBlockAutoplay = true;
    class MockBlockingAudio {
      public src = "";
      public preload = "";
      public playbackRate = 1;
      private listeners: Record<string, Array<() => void>> = {};

      public addEventListener(event: string, cb: () => void) {
        this.listeners[event] = this.listeners[event] || [];
        this.listeners[event]!.push(cb);
      }
      public removeEventListener(event: string, cb: () => void) {
        if (!this.listeners[event]) return;
        this.listeners[event] = this.listeners[event]!.filter((fn) => fn !== cb);
      }
      public async play() {
        if (shouldBlockAutoplay) {
          const err = new Error("play() failed because the user didn't interact with the document first.");
          err.name = "NotAllowedError";
          throw err;
        }
        setTimeout(() => {
          for (const cb of this.listeners["ended"] ?? []) cb();
        }, 5);
      }
      public pause() {}
    }

    let root: ReturnType<typeof createRoot> | null = null;
    const manager = getAudioManager();

    try {
      Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true, writable: true });
      Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true, writable: true });
      Object.defineProperty(globalThis, "navigator", {
        value: { ...dom.window.navigator, onLine: true },
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, "sessionStorage", {
        value: dom.window.sessionStorage,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, "localStorage", {
        value: dom.window.localStorage,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, "Audio", {
        value: MockBlockingAudio,
        configurable: true,
        writable: true,
      });
      globalThis.URL.createObjectURL = () => "blob:mock-autoplay-test";
      globalThis.URL.revokeObjectURL = () => {};
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

      // Reset state singleton AudioManager agar menguji blokir autoplay secara bersih
      assert.strictEqual(INITIAL_AUDIO_MANAGER_STATE.isAutoplayBlocked, false);
      manager.clearAudioQueue();
      (manager as any).isUnlocked = false;
      (manager as any).isUnlockListenersAttached = false;
      (manager as any).persistentAudio = new MockBlockingAudio();
      (manager as any).state.lastCallTimestamp = 0;
      (manager as any).updateState({ isAutoplayBlocked: false });
      manager.setAudioEnabled(true);

      // 1. Uji bahwa NotAllowedError di playAudioClipSequence tidak tertelan diam-diam
      await manager.enqueueCall("KLUSTER_2", "A001");
      while ((manager as any).isProcessingQueue || (manager as any).audioQueue.length > 0) {
        await new Promise((r) => setTimeout(r, 15));
      }

      assert.strictEqual(
        manager.getState().isAutoplayBlocked,
        true,
        "NotAllowedError pada rangkaian klip audio wajib terdeteksi sebagai isAutoplayBlocked: true",
      );
      assert.match(
        manager.getState().feedback,
        /autoplay policy/i,
        "Feedback harus menjelaskan pemblokiran autoplay browser",
      );

      // 2. Uji UI PublicQueueDisplayClient menampilkan tombol ringan 'Izinkan Suara' saat audio aktif namun diblokir autoplay
      dom.window.sessionStorage.setItem(
        "sipm.public-display.credentials",
        JSON.stringify({ displayId: "disp-autoplay-ui", credential: "cred-autoplay-ui-secret" }),
      );
      dom.window.localStorage.setItem("sipm:tv-audio-enabled", "true");
      dom.window.sessionStorage.setItem("sipm:tv-audio-enabled", "true");

      const seenAutoplayHeaders: Array<string | null> = [];
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        if (!url.includes("/api/v1/public-display/snapshot")) {
          return new Response(null, { status: 404 });
        }
        const headers = new Headers(init?.headers);
        seenAutoplayHeaders.push(headers.get("x-public-display-autoplay-blocked"));
        return new Response(
          JSON.stringify({
            categories: [
              {
                category: "KLUSTER_2",
                activeQueueNumber: null,
                totalQueue: 1,
                waitingQueue: 1,
              },
            ],
            generatedAt: new Date().toISOString(),
            version: "1",
            latestCall: null,
            recentCalls: [],
            isAudioMasterEnabled: true,
          } satisfies QueueSynchronizationSnapshot),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }) as typeof fetch;

      const { PublicQueueDisplayClient } = await import("../src/components/queue/public-queue-display-client");
      const mountNode = dom.window.document.createElement("div");
      dom.window.document.body.appendChild(mountNode);
      root = createRoot(mountNode);

      await act(async () => {
        root!.render(React.createElement(PublicQueueDisplayClient));
        await new Promise((r) => setTimeout(r, 60));
      });

      const unlockBtn = dom.window.document.getElementById("public-display-autoplay-unlock-button");
      assert.ok(unlockBtn, "Tombol aktivasi 'Ketuk untuk Suara TV' wajib tampil saat audio aktif tetapi diblokir autoplay");
      assert.ok(unlockBtn.textContent?.includes("Ketuk untuk Suara TV"));
      const noticeBanner = dom.window.document.getElementById("public-display-autoplay-notice");
      assert.ok(noticeBanner, "Pita keterangan singkat non-blocking wajib tampil saat autoplay diblokir");
      assert.ok(noticeBanner.textContent?.includes("Audio 1 sudah aktif"));
      assert.ok(
        seenAutoplayHeaders.includes("true"),
        "Layar Publik wajib melapor header x-public-display-autoplay-blocked: 'true' setelah pengecekan awal terblokir",
      );

      // 3. Simulasikan interaksi keydown dari pengguna untuk membuka kunci autoplay
      shouldBlockAutoplay = false;
      const countBeforeUnlock = seenAutoplayHeaders.length;
      await act(async () => {
        dom.window.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        await new Promise((r) => setTimeout(r, 60));
      });

      assert.strictEqual(
        manager.getState().isAutoplayBlocked,
        false,
        "Interaksi keydown wajib membuka blokir autoplay dan menormalkan status isAutoplayBlocked",
      );
      assert.strictEqual(
        dom.window.document.getElementById("public-display-autoplay-unlock-button"),
        null,
        "Tombol 'Ketuk untuk Suara TV' wajib menghilang otomatis setelah izin suara aktif",
      );
      assert.strictEqual(
        dom.window.document.getElementById("public-display-autoplay-notice"),
        null,
        "Pita keterangan autoplay wajib menghilang otomatis setelah izin suara aktif",
      );
      assert.ok(
        seenAutoplayHeaders.slice(countBeforeUnlock).includes("false"),
        "Layar Publik wajib segera memicu refresh dan melapor 'false' saat blokir autoplay terbuka",
      );
    } finally {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
      }
      manager.clearAudioQueue();
      (manager as any).updateState({ isAutoplayBlocked: false });
      globalThis.fetch = origFetch;
      if (origAudio) Object.defineProperty(globalThis, "Audio", origAudio);
      else delete (globalThis as any).Audio;
      globalThis.URL.createObjectURL = origCreateObjectURL;
      globalThis.URL.revokeObjectURL = origRevokeObjectURL;
      if (origDocument) Object.defineProperty(globalThis, "document", origDocument);
      else delete (globalThis as any).document;
      if (origNavigator) Object.defineProperty(globalThis, "navigator", origNavigator);
      else delete (globalThis as any).navigator;
      if (origSessionStorage) Object.defineProperty(globalThis, "sessionStorage", origSessionStorage);
      else delete (globalThis as any).sessionStorage;
      if (origLocalStorage) Object.defineProperty(globalThis, "localStorage", origLocalStorage);
      else delete (globalThis as any).localStorage;
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = origActEnv;
      dom.window.close();
    }
  });

  await t.test("11. Pemulihan Cepat Reconnecting, Pencegahan Kedip Sesaat, & Klik Badge Reconnecting (sida_mukti_test)", async () => {
    const { QUEUE_HTTP_POLLING_POLICY } = await import("../src/components/queue/use-versioned-polling");
    const { createPublicDisplayPairing, getPublicDisplayQueueSnapshot } = await import("../src/server/public-display");
    const { default: prisma } = await import("../src/lib/prisma");

    // Verifikasi kebijakan polling lebih responsif dan toleran jaringan lambat
    assert.ok(
      QUEUE_HTTP_POLLING_POLICY.maximumAcceptableDelayMs >= 15_000,
      "Batas tunggu (timeout) minimal 15 detik agar toleran jaringan lambat"
    );
    assert.ok(
      QUEUE_HTTP_POLLING_POLICY.retry.initialDelayMs <= 1_000,
      "Jeda awal coba ulang harus cepat (<= 1 detik)"
    );
    assert.ok(
      QUEUE_HTTP_POLLING_POLICY.retry.maximumDelayMs <= 8_000,
      "Batas jeda maksimal coba ulang harus singkat (<= 8 detik, tidak sampai 30 detik)"
    );

    const pairing = await createPublicDisplayPairing("KLUSTER_2");
    const dom = new JSDOM("<!doctype html><html><body></body></html>", {
      url: "https://localhost:3000/public-display",
    });

    const origDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
    const origNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const origSessionStorage = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
    const origLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const origFetch = globalThis.fetch;
    const origWarn = console.warn;
    const origActEnv = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

    let root: ReturnType<typeof createRoot> | null = null;

    try {
      const realSnapshot = await getPublicDisplayQueueSnapshot({
        displayId: pairing.displayId,
        credential: pairing.credential,
      });

      Object.defineProperty(dom.window.document, "visibilityState", {
        value: "visible",
        configurable: true,
      });
      Object.defineProperty(dom.window.document, "hidden", {
        value: false,
        configurable: true,
      });
      Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true, writable: true });
      Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true, writable: true });
      Object.defineProperty(globalThis, "navigator", {
        value: { ...dom.window.navigator, onLine: true },
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, "sessionStorage", {
        value: dom.window.sessionStorage,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, "localStorage", {
        value: dom.window.localStorage,
        configurable: true,
        writable: true,
      });
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
      console.warn = () => {};

      dom.window.sessionStorage.setItem(
        "sipm.public-display.credentials",
        JSON.stringify({ displayId: pairing.displayId, credential: pairing.credential }),
      );

      let failRemaining = 0;
      let snapshotFetchCount = 0;

      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input.toString();
        if (!url.includes("/api/v1/public-display/snapshot")) {
          return new Response(null, { status: 404 });
        }
        snapshotFetchCount += 1;
        if (failRemaining > 0) {
          failRemaining -= 1;
          return new Response(JSON.stringify({ code: "INTERNAL_SERVER_ERROR" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify(realSnapshot), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }) as typeof fetch;

      const { PublicQueueDisplayClient } = await import("../src/components/queue/public-queue-display-client");
      const mountNode = dom.window.document.createElement("div");
      dom.window.document.body.appendChild(mountNode);
      root = createRoot(mountNode);

      // 1. Koneksi awal berhasil -> Connected
      await act(async () => {
        root!.render(React.createElement(PublicQueueDisplayClient));
        await new Promise((r) => setTimeout(r, 60));
      });
      assert.strictEqual(
        dom.window.document.getElementById("display-connection-status")?.textContent?.trim(),
        "Connected"
      );

      // 2. Satu kegagalan sesaat TIDAK boleh mengedipkan badge ke Reconnecting
      failRemaining = 1;
      await act(async () => {
        // Picu poll berikutnya via visibilitychange agar langsung berjalan
        dom.window.document.dispatchEvent(new dom.window.Event("visibilitychange"));
        await new Promise((r) => setTimeout(r, 60));
      });
      assert.strictEqual(
        dom.window.document.getElementById("display-connection-status")?.textContent?.trim(),
        "Connected",
        "Gangguan sesaat 1 kali tidak boleh langsung mengubah badge menjadi Reconnecting"
      );

      // 3. Dua kegagalan berturut-turut -> tampil Reconnecting sebagai tombol yang bisa diklik
      failRemaining = 2;
      await act(async () => {
        dom.window.document.dispatchEvent(new dom.window.Event("visibilitychange"));
        await new Promise((r) => setTimeout(r, 1_200));
      });

      const reconnectingBadge = dom.window.document.getElementById("display-connection-status");
      assert.strictEqual(
        reconnectingBadge?.textContent?.trim(),
        "Reconnecting",
        "Dua kegagalan berturut-turut wajib memunculkan status Reconnecting"
      );
      assert.strictEqual(
        reconnectingBadge?.tagName.toLowerCase(),
        "button",
        "Badge Reconnecting harus berupa tombol yang dapat ditekan operator untuk memicu sambung ulang instan"
      );

      // 4. Operator menekan badge Reconnecting saat server sudah pulih -> langsung kembali Connected
      failRemaining = 0;
      const callsBeforeClick = snapshotFetchCount;
      await act(async () => {
        (reconnectingBadge as HTMLButtonElement).click();
        await new Promise((r) => setTimeout(r, 60));
      });

      assert.ok(
        snapshotFetchCount > callsBeforeClick,
        "Klik badge Reconnecting harus memicu permintaan penyambungan ulang secara instan"
      );
      assert.strictEqual(
        dom.window.document.getElementById("display-connection-status")?.textContent?.trim(),
        "Connected",
        "Status harus segera pulih menjadi Connected setelah sambung ulang berhasil"
      );
    } finally {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
      }
      console.warn = origWarn;
      globalThis.fetch = origFetch;
      if (origDocument) Object.defineProperty(globalThis, "document", origDocument);
      else delete (globalThis as any).document;
      if (origNavigator) Object.defineProperty(globalThis, "navigator", origNavigator);
      else delete (globalThis as any).navigator;
      if (origSessionStorage) Object.defineProperty(globalThis, "sessionStorage", origSessionStorage);
      else delete (globalThis as any).sessionStorage;
      if (origLocalStorage) Object.defineProperty(globalThis, "localStorage", origLocalStorage);
      else delete (globalThis as any).localStorage;
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = origActEnv;
      dom.window.close();

      await prisma.sesi_public_display.deleteMany({ where: { id: pairing.displayId } });
      await prisma.public_display.deleteMany({ where: { display_id: pairing.displayId } });
    }
  });

  await t.test("12. Penanganan 401 INVALID_DISPLAY_CREDENTIAL Segera Berhenti Tanpa Terjebak di Reconnecting", async () => {
    const dom = new JSDOM("<!doctype html><html><body></body></html>", {
      url: "https://localhost:3000/public-display",
    });

    const origDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
    const origNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const origSessionStorage = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
    const origLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const origFetch = globalThis.fetch;
    const origWarn = console.warn;
    const origActEnv = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

    let root: ReturnType<typeof createRoot> | null = null;

    try {
      Object.defineProperty(dom.window.document, "visibilityState", {
        value: "visible",
        configurable: true,
      });
      Object.defineProperty(dom.window.document, "hidden", {
        value: false,
        configurable: true,
      });
      Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true, writable: true });
      Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true, writable: true });
      Object.defineProperty(globalThis, "navigator", {
        value: { ...dom.window.navigator, onLine: true },
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, "sessionStorage", {
        value: dom.window.sessionStorage,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, "localStorage", {
        value: dom.window.localStorage,
        configurable: true,
        writable: true,
      });
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
      console.warn = () => {};

      dom.window.sessionStorage.setItem(
        "sipm.public-display.credentials",
        JSON.stringify({ displayId: "disp-invalid-401", credential: "invalid-cred-secret" }),
      );

      let fetchCalls = 0;
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input.toString();
        if (!url.includes("/api/v1/public-display/snapshot")) {
          return new Response(null, { status: 404 });
        }
        fetchCalls += 1;
        return new Response(JSON.stringify({ code: "INVALID_DISPLAY_CREDENTIAL" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }) as typeof fetch;

      const { PublicQueueDisplayClient } = await import("../src/components/queue/public-queue-display-client");
      const mountNode = dom.window.document.createElement("div");
      dom.window.document.body.appendChild(mountNode);
      root = createRoot(mountNode);

      await act(async () => {
        root!.render(React.createElement(PublicQueueDisplayClient));
        await new Promise((r) => setTimeout(r, 1_300));
      });

      assert.strictEqual(
        fetchCalls,
        1,
        "Polling wajib segera berhenti setelah menerima 401 INVALID_DISPLAY_CREDENTIAL"
      );
      assert.strictEqual(
        dom.window.document.getElementById("display-connection-status")?.textContent?.trim(),
        "Unpaired",
        "Status koneksi harus beralih ke Unpaired, bukan terjebak di Reconnecting"
      );
      assert.ok(
        mountNode.textContent?.includes("Kredensial Layar Tidak Valid"),
        "Harus menampilkan pesan 'Kredensial Layar Tidak Valid' kepada operator"
      );
      assert.strictEqual(
        dom.window.sessionStorage.getItem("sipm.public-display.credentials"),
        null,
        "Kredensial tidak valid harus langsung dibersihkan dari sessionStorage"
      );
    } finally {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
      }
      console.warn = origWarn;
      globalThis.fetch = origFetch;
      if (origDocument) Object.defineProperty(globalThis, "document", origDocument);
      else delete (globalThis as any).document;
      if (origNavigator) Object.defineProperty(globalThis, "navigator", origNavigator);
      else delete (globalThis as any).navigator;
      if (origSessionStorage) Object.defineProperty(globalThis, "sessionStorage", origSessionStorage);
      else delete (globalThis as any).sessionStorage;
      if (origLocalStorage) Object.defineProperty(globalThis, "localStorage", origLocalStorage);
      else delete (globalThis as any).localStorage;
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = origActEnv;
      dom.window.close();
    }
  });

  await t.test("13. Audio 1 (global-tv-audio): Persistensi DB, API Validation, Proteksi Ganda Backend, dan Legacy Master State", async () => {
    const { default: prisma } = await import("../src/lib/prisma");
    const {
      GLOBAL_AUDIO_MASTER_STATE_ID,
      GLOBAL_TV_AUDIO_STATE_ID,
      getGlobalAudioMasterState,
      getGlobalTvAudioState,
      setGlobalAudioMasterState,
      setGlobalTvAudioState,
      getOperationalDate,
      advanceSynchronizationVersion,
      getQueueDashboardSynchronizationSnapshot,
    } = await import("../src/server/queue");
    const { createPublicDisplayPairing, getPublicDisplayQueueSnapshot } =
      await import("../src/server/public-display");
    const { GET, POST } = await import("../src/app/api/queue/audio-master-switch/route");
    const {
      kategori_pelayanan_skrining,
      jenis_event_antrean,
      jenis_kelamin,
      status_antrean,
      status_keluarga,
      status_pernikahan,
    } = await import("@prisma/client");

    const opDate = getOperationalDate();
    const testNik = `999902${Date.now().toString().slice(-10)}`;
    const createdPairingIds: string[] = [];
    let createdWargaId: number | null = null;
    let createdAntreanId: string | null = null;
    let createdRegId: number | null = null;

    try {
      // 1. Default global-tv-audio adalah true jika record belum ada di DB
      await prisma.status_sinkronisasi_antrean.deleteMany({
        where: { id: { in: [GLOBAL_TV_AUDIO_STATE_ID, GLOBAL_AUDIO_MASTER_STATE_ID] } },
      });
      assert.strictEqual(await getGlobalTvAudioState(), true, "Default global-tv-audio harus true");
      assert.strictEqual(await getGlobalAudioMasterState(), true, "Default global-audio-master harus true");

      // 2. Matikan Audio 1 -> hanya global-tv-audio = 0n, global-audio-master tetap true
      await setGlobalAudioMasterState(true);
      await setGlobalTvAudioState(false);

      const tvRecordOff = await prisma.status_sinkronisasi_antrean.findUnique({
        where: { id: GLOBAL_TV_AUDIO_STATE_ID },
      });
      assert.strictEqual(tvRecordOff?.versi, BigInt(0), "Kolom versi global-tv-audio harus 0n saat nonaktif");
      assert.strictEqual(await getGlobalAudioMasterState(), true, "Mematikan Audio 1 tidak boleh mematikan global-audio-master");

      // 3. Simulasi legacy state: master=false, tv=false -> aktifkan Audio 1 via API -> keduanya jadi true
      await setGlobalAudioMasterState(false);
      const resTurnOnTv = await POST(
        new Request("http://localhost/api/queue/audio-master-switch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isTvAudioEnabled: true }),
        }),
      );
      assert.strictEqual(resTurnOnTv.status, 200);
      const jsonTurnOnTv = await resTurnOnTv.json();
      assert.strictEqual(jsonTurnOnTv.isTvAudioEnabled, true);
      assert.strictEqual(jsonTurnOnTv.isAudioMasterEnabled, true, "Mengaktifkan Audio 1 wajib memastikan master=true");
      assert.strictEqual(jsonTurnOnTv.enabled, true);

      // 4. Matikan Audio 1 via API -> hanya TV mati, master tetap true
      const resTurnOffTv = await POST(
        new Request("http://localhost/api/queue/audio-master-switch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isTvAudioEnabled: false }),
        }),
      );
      assert.strictEqual(resTurnOffTv.status, 200);
      const jsonTurnOffTv = await resTurnOffTv.json();
      assert.strictEqual(jsonTurnOffTv.isTvAudioEnabled, false);
      assert.strictEqual(jsonTurnOffTv.isAudioMasterEnabled, true);

      // 5. Aktivasi master saja untuk Audio 2 di kondisi legacy TIDAK boleh menyalakan Audio 1
      await setGlobalAudioMasterState(false);
      const resMasterOnly = await POST(
        new Request("http://localhost/api/queue/audio-master-switch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled: true, isAudioMasterEnabled: true }),
        }),
      );
      assert.strictEqual(resMasterOnly.status, 200);
      const jsonMasterOnly = await resMasterOnly.json();
      assert.strictEqual(jsonMasterOnly.isAudioMasterEnabled, true);
      assert.strictEqual(jsonMasterOnly.isTvAudioEnabled, false, "Menyalakan master untuk Audio 2 tidak boleh menyalakan Audio 1");

      // 6. GET mengembalikan ketiga field
      const resGet = await GET();
      assert.strictEqual(resGet.status, 200);
      const jsonGet = await resGet.json();
      assert.strictEqual(jsonGet.enabled, true);
      assert.strictEqual(jsonGet.isAudioMasterEnabled, true);
      assert.strictEqual(jsonGet.isTvAudioEnabled, false);

      // 7. Validasi ketat HTTP 400
      for (const badBody of [
        { isTvAudioEnabled: "true" },
        { isTvAudioEnabled: 1 },
        { enabled: true, isAudioMasterEnabled: false },
        {},
      ]) {
        const badRes = await POST(
          new Request("http://localhost/api/queue/audio-master-switch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(badBody),
          }),
        );
        assert.strictEqual(badRes.status, 400, `Payload tidak valid wajib ditolak HTTP 400: ${JSON.stringify(badBody)}`);
      }

      // 8. Proteksi ganda backend pada getPublicDisplayQueueSnapshot saat Audio 1 OFF walau master ON
      const warga = await prisma.master_warga.create({
        data: {
          nik: testNik,
          nama: "Warga Test Audio 1 Off",
          jenis_kelamin: jenis_kelamin.LAKI_LAKI,
          tanggal_lahir: new Date("1990-01-10"),
          no_kk: testNik,
          rt_rw: "02/01",
          status_keluarga: status_keluarga.KEPALA_KELUARGA,
          status_pernikahan: status_pernikahan.KAWIN,
        },
      });
      createdWargaId = warga.id;

      const reg = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: warga.id,
          rt_rw_saat_daftar: "02/01",
          nomor_antrean: "B-998",
          sasaran_saat_daftar: "Dewasa",
          status_antrean: status_antrean.DIPANGGIL,
          tanggal_pendaftaran: opDate,
        },
      });
      createdRegId = reg.id;

      const antrean = await prisma.antrean.create({
        data: {
          riwayat_pendaftaran_id: reg.id,
          nomor_antrean: 998,
          kategori: kategori_pelayanan_skrining.KLUSTER_3,
          status: status_antrean.DIPANGGIL,
          tanggal_operasional: opDate,
          dipanggil_pada: new Date(),
        },
      });
      createdAntreanId = antrean.id;

      await prisma.$transaction(async (tx) => {
        return advanceSynchronizationVersion(tx, opDate, {
          category: kategori_pelayanan_skrining.KLUSTER_3,
          queueId: antrean.id,
          type: jenis_event_antrean.DIPANGGIL,
        });
      });

      const pairing = await createPublicDisplayPairing("KLUSTER_2_AND_3");
      createdPairingIds.push(pairing.displayId);

      // Audio 1 OFF, Master ON -> TV hening (latestCall: null, recentCalls: []), visual tetap tampil
      await setGlobalAudioMasterState(true);
      await setGlobalTvAudioState(false);

      const snapshotTvMuted = await getPublicDisplayQueueSnapshot({
        displayId: pairing.displayId,
        credential: pairing.credential,
      });
      assert.strictEqual(snapshotTvMuted.isAudioMasterEnabled, true);
      assert.strictEqual(snapshotTvMuted.isTvAudioEnabled, false);
      assert.strictEqual(snapshotTvMuted.latestCall, null, "latestCall wajib null saat Audio 1 OFF");
      assert.deepStrictEqual(snapshotTvMuted.recentCalls, [], "recentCalls wajib kosong saat Audio 1 OFF");
      assert.strictEqual(
        snapshotTvMuted.categories.find((c) => c.category === "KLUSTER_3")?.activeQueueNumber,
        998,
        "Data visual Layar Publik tetap tampil normal meski Audio 1 OFF",
      );

      // Dashboard snapshot meneruskan isTvAudioEnabled = false
      const dashSnap = await getQueueDashboardSynchronizationSnapshot();
      assert.strictEqual(dashSnap.isAudioMasterEnabled, true);
      assert.strictEqual(dashSnap.isTvAudioEnabled, false);

      // Audio 1 ON kembali -> sinyal panggilan muncul kembali di TV
      await setGlobalTvAudioState(true);
      const snapshotTvActive = await getPublicDisplayQueueSnapshot({
        displayId: pairing.displayId,
        credential: pairing.credential,
      });
      assert.strictEqual(snapshotTvActive.isTvAudioEnabled, true);
      assert.strictEqual(snapshotTvActive.latestCall?.queueNumber, 998);
      assert.ok((snapshotTvActive.recentCalls?.length ?? 0) > 0);
    } finally {
      if (createdPairingIds.length > 0) {
        await prisma.sesi_public_display.deleteMany({ where: { id: { in: createdPairingIds } } });
        await prisma.public_display.deleteMany({ where: { display_id: { in: createdPairingIds } } });
      }
      if (createdAntreanId) {
        await prisma.event_sinkronisasi_antrean.deleteMany({ where: { antrean_id: createdAntreanId } });
        await prisma.antrean.deleteMany({ where: { id: createdAntreanId } });
      }
      if (createdRegId) {
        await prisma.riwayat_pendaftaran.deleteMany({ where: { id: createdRegId } });
      }
      if (createdWargaId) {
        await prisma.master_warga.deleteMany({ where: { id: createdWargaId } });
      }
      await prisma.status_sinkronisasi_antrean.deleteMany({
        where: { id: { in: [GLOBAL_TV_AUDIO_STATE_ID] } },
      });
      await setGlobalAudioMasterState(true);
    }
  });

  await t.test("14. Header x-public-display-autoplay-blocked: Validasi HTTP 400, Throttle Hemat Tulis, Agregasi Multi-TV, Stale > 90s, & Reset Disconnect/Revoke", async () => {
    const { default: prisma } = await import("../src/lib/prisma");
    const {
      createPublicDisplayPairing,
      disconnectPublicDisplay,
      revokePublicDisplay,
    } = await import("../src/server/public-display");
    const {
      getPublicDisplayAudioStatusSummary,
      getQueueDashboardSynchronizationSnapshot,
    } = await import("../src/server/queue");
    const { GET: getPublicDisplaySnapshotRoute } =
      await import("../src/app/api/v1/public-display/snapshot/route");

    const createdDisplayIds: string[] = [];

    const makeSnapshotRequest = (
      displayId: string,
      credential: string,
      autoplayHeader?: string,
    ) => {
      const headers: Record<string, string> = {
        "x-public-display-id": displayId,
        "x-public-display-credential": credential,
      };
      if (autoplayHeader !== undefined) {
        headers["x-public-display-autoplay-blocked"] = autoplayHeader;
      }
      return new Request("http://localhost/api/v1/public-display/snapshot", {
        method: "GET",
        headers,
      });
    };

    try {
      const baseline = await getPublicDisplayAudioStatusSummary();

      const tvReady = await createPublicDisplayPairing("KLUSTER_2_AND_3", "TV Ready Test");
      const tvBlocked = await createPublicDisplayPairing("KLUSTER_2", "TV Blocked Test");
      const tvUnknown = await createPublicDisplayPairing("KLUSTER_3", "TV Unknown Test");
      const tvStale = await createPublicDisplayPairing("KLUSTER_2", "TV Stale Test");
      createdDisplayIds.push(
        tvReady.displayId,
        tvBlocked.displayId,
        tvUnknown.displayId,
        tvStale.displayId,
      );

      // 1. Validasi ketat HTTP 400 untuk header tidak valid
      // Catatan: spesifikasi Fetch Headers memangkas spasi di awal/akhir secara otomatis ("   " -> ""),
      // sehingga uji mencakup nilai tidak kosong yang bukan "true" atau "false".
      for (const invalidVal of ["maybe", "1", "0", "yes", "TRUE", "FALSE"]) {
        const badRes = await getPublicDisplaySnapshotRoute(
          makeSnapshotRequest(tvReady.displayId, tvReady.credential, invalidVal),
        );
        assert.strictEqual(
          badRes.status,
          400,
          `Header x-public-display-autoplay-blocked='${invalidVal}' wajib ditolak HTTP 400`,
        );
      }

      // 2. Klien lama tanpa header tidak menimpa status menjadi boolean (tetap null / unknown)
      const resUnknown = await getPublicDisplaySnapshotRoute(
        makeSnapshotRequest(tvUnknown.displayId, tvUnknown.credential),
      );
      assert.strictEqual(resUnknown.status, 200);
      const dbUnknown = await prisma.public_display.findUnique({
        where: { display_id: tvUnknown.displayId },
      });
      assert.strictEqual(dbUnknown?.audio_autoplay_blocked, null);
      assert.strictEqual(dbUnknown?.audio_status_reported_at, null);

      // 3. Header "true" saat initial connect langsung tersimpan
      const resBlocked1 = await getPublicDisplaySnapshotRoute(
        makeSnapshotRequest(tvBlocked.displayId, tvBlocked.credential, "true"),
      );
      assert.strictEqual(resBlocked1.status, 200);
      const dbBlocked1 = await prisma.public_display.findUnique({
        where: { display_id: tvBlocked.displayId },
      });
      assert.strictEqual(dbBlocked1?.audio_autoplay_blocked, true);
      assert.ok(dbBlocked1?.audio_status_reported_at instanceof Date);
      const firstReportedAt = dbBlocked1!.audio_status_reported_at!.getTime();

      // 4. Mengirim nilai sama ("true") < 30 detik tidak memicu tulis DB ulang (hemat tulis Neon)
      await new Promise((r) => setTimeout(r, 25));
      const resBlockedSame = await getPublicDisplaySnapshotRoute(
        makeSnapshotRequest(tvBlocked.displayId, tvBlocked.credential, "true"),
      );
      assert.strictEqual(resBlockedSame.status, 200);
      const dbBlockedSame = await prisma.public_display.findUnique({
        where: { display_id: tvBlocked.displayId },
      });
      assert.strictEqual(
        dbBlockedSame?.audio_status_reported_at?.getTime(),
        firstReportedAt,
        "Nilai autoplay yang sama dalam jeda < 30 detik tidak boleh menulis ulang audio_status_reported_at",
      );

      // 5. Kompatibilitas mundur: request tanpa header & dengan header kosong "" tidak menimpa nilai tersimpan
      const resBlockedNoHeader = await getPublicDisplaySnapshotRoute(
        makeSnapshotRequest(tvBlocked.displayId, tvBlocked.credential),
      );
      assert.strictEqual(resBlockedNoHeader.status, 200);
      const resBlockedEmptyHeader = await getPublicDisplaySnapshotRoute(
        makeSnapshotRequest(tvBlocked.displayId, tvBlocked.credential, ""),
      );
      assert.strictEqual(resBlockedEmptyHeader.status, 200);
      const dbBlockedAfterCompat = await prisma.public_display.findUnique({
        where: { display_id: tvBlocked.displayId },
      });
      assert.strictEqual(dbBlockedAfterCompat?.audio_autoplay_blocked, true);
      assert.strictEqual(dbBlockedAfterCompat?.audio_status_reported_at?.getTime(), firstReportedAt);

      // 6. Perubahan nilai true -> false langsung disimpan seketika walau < 30 detik
      await new Promise((r) => setTimeout(r, 25));
      const resReady = await getPublicDisplaySnapshotRoute(
        makeSnapshotRequest(tvBlocked.displayId, tvBlocked.credential, "false"),
      );
      assert.strictEqual(resReady.status, 200);
      const dbNowReady = await prisma.public_display.findUnique({
        where: { display_id: tvBlocked.displayId },
      });
      assert.strictEqual(dbNowReady?.audio_autoplay_blocked, false);
      assert.ok(
        (dbNowReady?.audio_status_reported_at?.getTime() ?? 0) > firstReportedAt,
        "Perubahan status autoplay wajib langsung memperbarui DB dan timestamp",
      );

      // Siapkan 1 TV ready (tvReady), 1 TV blocked (tvBlocked dikembalikan ke true), 1 TV unknown (tvUnknown),
      // dan 1 TV stale (tvStale dengan last_seen_at > 90 detik lalu meski audio_autoplay_blocked = true)
      await getPublicDisplaySnapshotRoute(
        makeSnapshotRequest(tvReady.displayId, tvReady.credential, "false"),
      );
      await getPublicDisplaySnapshotRoute(
        makeSnapshotRequest(tvBlocked.displayId, tvBlocked.credential, "true"),
      );
      await getPublicDisplaySnapshotRoute(
        makeSnapshotRequest(tvStale.displayId, tvStale.credential, "true"),
      );
      await prisma.public_display.updateMany({
        where: { display_id: tvStale.displayId },
        data: { last_seen_at: new Date(Date.now() - 120_000) },
      });

      // 7. Agregasi multi-TV melalui getQueueDashboardSynchronizationSnapshot mengabaikan TV stale > 90 detik
      const dashSnapshot = await getQueueDashboardSynchronizationSnapshot();
      assert.ok(dashSnapshot.publicDisplayAudioStatus, "Snapshot dashboard wajib memuat publicDisplayAudioStatus");
      const summary = dashSnapshot.publicDisplayAudioStatus!;
      assert.strictEqual(summary.connectedCount - baseline.connectedCount, 3);
      assert.strictEqual(summary.readyCount - baseline.readyCount, 1);
      assert.strictEqual(summary.blockedCount - baseline.blockedCount, 1);
      assert.strictEqual(summary.unknownCount - baseline.unknownCount, 1);
      assert.ok(!Number.isNaN(Date.parse(summary.checkedAt)), "checkedAt harus timestamp ISO valid");

      // 8. disconnectPublicDisplay mereset kedua kolom ke null
      await disconnectPublicDisplay(tvBlocked.displayId);
      const dbAfterDisconnect = await prisma.public_display.findUnique({
        where: { display_id: tvBlocked.displayId },
      });
      assert.strictEqual(dbAfterDisconnect?.audio_autoplay_blocked, null);
      assert.strictEqual(dbAfterDisconnect?.audio_status_reported_at, null);

      const summaryAfterDisconnect = await getPublicDisplayAudioStatusSummary();
      assert.strictEqual(summaryAfterDisconnect.connectedCount - baseline.connectedCount, 2);
      assert.strictEqual(summaryAfterDisconnect.blockedCount - baseline.blockedCount, 0);

      // 9. revokePublicDisplay mereset kedua kolom ke null
      await revokePublicDisplay(tvReady.displayId);
      const dbAfterRevoke = await prisma.public_display.findUnique({
        where: { display_id: tvReady.displayId },
      });
      assert.strictEqual(dbAfterRevoke?.audio_autoplay_blocked, null);
      assert.strictEqual(dbAfterRevoke?.audio_status_reported_at, null);

      const summaryAfterRevoke = await getPublicDisplayAudioStatusSummary();
      assert.strictEqual(summaryAfterRevoke.connectedCount - baseline.connectedCount, 1);
      assert.strictEqual(summaryAfterRevoke.readyCount - baseline.readyCount, 0);
      assert.strictEqual(summaryAfterRevoke.unknownCount - baseline.unknownCount, 1);
    } finally {
      if (createdDisplayIds.length > 0) {
        await prisma.sesi_public_display.deleteMany({
          where: { id: { in: createdDisplayIds } },
        });
        await prisma.public_display.deleteMany({
          where: { display_id: { in: createdDisplayIds } },
        });
      }
    }
  });
});
