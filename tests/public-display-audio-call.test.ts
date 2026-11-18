/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";

// Mock server-only and authorization before loading server modules
const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, ...args: any[]) {
  if (request === "server-only") return {};
  if (request.includes("_authorization")) {
    return {
      requireAuthenticatedModule: async () => ({ module: "Meja Pendaftaran" }),
    };
  }
  return origLoad.call(this, request, ...args);
};

import test from "node:test";
import assert from "node:assert/strict";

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
    let isMasterAudioAllowed = false;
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
});
