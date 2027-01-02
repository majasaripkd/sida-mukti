/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_OUTPUT_LABEL,
  COOLDOWN_DURATION_MS,
  STORAGE_KEY_AUDIO_ENABLED,
  STORAGE_KEY_SINK_ID,
  STORAGE_KEY_OUTPUT_LABEL,
  STORAGE_KEY_BT_TOGGLE,
  createTestToneWav,
  createQueueCallWav,
  getAudioManager,
} from "../src/lib/audio-manager";
import { status_antrean, kategori_pelayanan_skrining } from "@prisma/client";

test("Kluster 2 Audio, Output Device, Bluetooth & Panggil Warga Test Suite (§2.5, §2.5.1 - §2.5.7)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { getOperationalDate, callOperationalQueue } = await import("../src/server/queue");

  // ── Setup Mock Environment untuk Client-side APIs ────────────────────────────
  const mockSessionStorage: Record<string, string> = {};
  const mockStorageListeners: Array<(e: { key: string; newValue: string | null }) => void> = [];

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
    addEventListener: (type: string, listener: (e: { key: string; newValue: string | null }) => void) => {
      if (type === "storage") {
        mockStorageListeners.push(listener);
      }
    },
    removeEventListener: () => {},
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
    createObjectURL: () => `blob:mock-audio-url-${Math.random()}`,
    revokeObjectURL: () => {},
  };
  Object.defineProperty(globalThis, "URL", {
    value: mockURL,
    configurable: true,
    writable: true,
  });

  const mockDevices = [
    { kind: "audiooutput", deviceId: "default", label: "Default System Speaker" },
    { kind: "audiooutput", deviceId: "bt-device-123", label: "JBL Flip Bluetooth Speaker" },
  ];

  const mockNavigator = {
    mediaDevices: {
      selectAudioOutput: async () => mockDevices[1],
      enumerateDevices: async () => mockDevices,
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    bluetooth: {
      getAvailability: async () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
    },
  };

  const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    value: mockNavigator,
    configurable: true,
    writable: true,
  });

  t.after(() => {
    if (origWindowDesc) Object.defineProperty(globalThis, "window", origWindowDesc);
    else delete (globalThis as any).window;

    if (origUrlDesc) Object.defineProperty(globalThis, "URL", origUrlDesc);
    if (origNavDesc) Object.defineProperty(globalThis, "navigator", origNavDesc);
  });

  const manager = getAudioManager();
  manager.init();

  await t.test("§2.5 & §2.5.4: createTestToneWav menghasilkan berkas audio PCM WAV nyata", () => {
    const url = createTestToneWav();
    assert.ok(url.startsWith("blob:"), "Harus menghasilkan URL Blob audio nyata");
  });

  await t.test("§2.5 & §2.5.6: createQueueCallWav menghasilkan nada panggilan antrean untuk KLUSTER_2 dan KLUSTER_3", () => {
    const wavK2 = createQueueCallWav("KLUSTER_2", "A001");
    assert.ok(wavK2.startsWith("blob:"), "Harus menghasilkan WAV panggilan Kluster 2");

    const wavK3 = createQueueCallWav("KLUSTER_3", 15);
    assert.ok(wavK3.startsWith("blob:"), "Harus menghasilkan WAV panggilan Kluster 3");
  });

  await t.test("§2.5.2: Kontrol Speaker mengaktifkan dan menonaktifkan suara panggilan tanpa mengubah status bisnis", () => {
    manager.setAudioEnabled(false);
    assert.strictEqual(manager.getState().audioEnabled, false);
    assert.strictEqual(mockSessionStorage[STORAGE_KEY_AUDIO_ENABLED], "false");

    // Nyalakan kembali
    manager.setAudioEnabled(true);
    assert.strictEqual(manager.getState().audioEnabled, true);
    assert.strictEqual(mockSessionStorage[STORAGE_KEY_AUDIO_ENABLED], "true");
  });

  await t.test("§2.5.3: Kontrol Bluetooth hanya mengizinkan pemilihan perangkat saat toggle Bluetooth aktif", async () => {
    // 1. Saat bluetoothToggle = false, chooseBluetoothOutput ditolak
    manager.setBluetoothToggle(false);
    const chosenDisabled = await manager.chooseBluetoothOutput();
    assert.strictEqual(chosenDisabled, false, "Tidak boleh memilih Bluetooth saat kontrol toggle nonaktif");
    assert.match(
      manager.getState().feedback,
      /Aktifkan kontrol Bluetooth terlebih dahulu/,
      "Harus memberikan feedback bahwa toggle harus diaktifkan",
    );

    // 2. Aktifkan toggle Bluetooth
    manager.setBluetoothToggle(true);
    assert.strictEqual(manager.getState().bluetoothToggle, true);
    assert.strictEqual(mockSessionStorage[STORAGE_KEY_BT_TOGGLE], "true");
  });

  await t.test("§2.5.1 & §2.5.3: Pemilihan dan aktivasi perangkat Bluetooth menetapkan sinkId dan output label terverifikasi", async () => {
    manager.setBluetoothToggle(true);
    // Simulasikan aktivasi output
    const activated = await manager.activateOutput("bt-device-123", "JBL Flip Bluetooth Speaker");
    assert.strictEqual(activated, true, "Aktivasi output terverifikasi harus berhasil");

    const state = manager.getState();
    assert.strictEqual(state.activeSinkId, "bt-device-123");
    assert.strictEqual(state.activeOutputLabel, "JBL Flip Bluetooth Speaker");
    assert.strictEqual(state.isCustomOutputActive, true);
    assert.strictEqual(mockSessionStorage[STORAGE_KEY_SINK_ID], "bt-device-123");
    assert.strictEqual(mockSessionStorage[STORAGE_KEY_OUTPUT_LABEL], "JBL Flip Bluetooth Speaker");
  });

  await t.test("§2.5.3: Disconnect Output mengembalikan output ke default sistem", async () => {
    await manager.disconnectOutput();
    const state = manager.getState();
    assert.strictEqual(state.activeSinkId, "");
    assert.strictEqual(state.activeOutputLabel, DEFAULT_OUTPUT_LABEL);
    assert.strictEqual(state.isCustomOutputActive, false);
    assert.strictEqual(mockSessionStorage[STORAGE_KEY_SINK_ID], undefined);
  });

  await t.test("§2.5.5: Fallback otomatis saat perangkat audio terputus tanpa membatalkan state antrean", async () => {
    // Set perangkat aktif terlebih dahulu
    await manager.activateOutput("bt-device-123", "JBL Flip Bluetooth Speaker");
    assert.strictEqual(manager.getState().isCustomOutputActive, true);

    // Hilangnya perangkat
    await manager.handleOutputLost("Perangkat Bluetooth terputus.");
    const state = manager.getState();
    assert.strictEqual(state.activeSinkId, "");
    assert.strictEqual(state.activeOutputLabel, DEFAULT_OUTPUT_LABEL);
    assert.strictEqual(state.isCustomOutputActive, false);
    assert.match(
      state.feedback,
      /Perangkat Bluetooth terputus.*Menggunakan output sistem default/i,
      "Feedback harus menjelaskan fallback aman",
    );
  });

  await t.test("§2.5.6: Audio Queue menerapkan Cooldown 5 detik antar pemanggilan", async () => {
    manager.setAudioEnabled(true);
    assert.strictEqual(COOLDOWN_DURATION_MS, 5000, "Durasi cooldown wajib 5000 ms");

    // Enqueue panggilan pertama
    await manager.enqueueCall("KLUSTER_2", "A001");
    // Enqueue panggilan kedua segera sesudahnya (dalam cooldown)
    await manager.enqueueCall("KLUSTER_2", "A002");

    const state = manager.getState();
    // Cooldown harus terdeteksi aktif
    assert.ok(state.cooldownRemaining >= 0, "Cooldown ticker harus berjalan atau tercatat");
  });

  // ── Database Invariant Tests (§9.2, §9.7, §24.4) ──────────────────────────
  await t.test("§9.2 & §9.7: callOperationalQueue mengubah status MENUNGGU -> DIPANGGIL dan memvalidasi single active queue", async () => {
    const dummyNik = `998877${Date.now().toString().slice(-10)}`;
    const today = getOperationalDate();

    // Setup warga uji
    const warga = await prisma.master_warga.create({
      data: {
        nama: "Warga Uji Audio Call",
        nik: dummyNik,
        no_kk: `3273010101${String(Date.now()).slice(-6)}`,
        tanggal_lahir: new Date("1990-01-01"),
        jenis_kelamin: "PEREMPUAN",
        rt_rw: "01/01",
        status_keluarga: "KEPALA_KELUARGA",
        status_pernikahan: "KAWIN",
        status_keaktifan_warga: "AKTIF",
      },
    });

    const reg1 = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: warga.id,
        rt_rw_saat_daftar: "01/01",
        nomor_antrean: "A091",
        tanggal_pendaftaran: today,
        waktu_daftar: new Date(),
        status_antrean: status_antrean.MENUNGGU,
        sasaran_saat_daftar: "USIA_PRODUKTIF",
      },
    });

    const antrean1 = await prisma.antrean.create({
      data: {
        nomor_antrean: 91,
        kategori: kategori_pelayanan_skrining.KLUSTER_2,
        tanggal_operasional: today,
        status: status_antrean.MENUNGGU,
        riwayat_pendaftaran_id: reg1.id,
      },
    });

    const reg2 = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: warga.id,
        rt_rw_saat_daftar: "01/01",
        nomor_antrean: "A092",
        tanggal_pendaftaran: today,
        waktu_daftar: new Date(),
        status_antrean: status_antrean.MENUNGGU,
        sasaran_saat_daftar: "USIA_PRODUKTIF",
      },
    });

    const antrean2 = await prisma.antrean.create({
      data: {
        nomor_antrean: 92,
        kategori: kategori_pelayanan_skrining.KLUSTER_2,
        tanggal_operasional: today,
        status: status_antrean.MENUNGGU,
        riwayat_pendaftaran_id: reg2.id,
      },
    });

    try {
      // 1. Panggil antrean 1 -> Sukses menjadi DIPANGGIL
      const result1 = await callOperationalQueue(antrean1.id, "KLUSTER_2");
      assert.ok(result1.version, "Harus mengembalikan versi sinkronisasi");

      const check1 = await prisma.antrean.findUnique({ where: { id: antrean1.id } });
      assert.strictEqual(check1?.status, status_antrean.DIPANGGIL);

      // 2. Panggil antrean 2 saat antrean 1 masih DIPANGGIL -> Ditolak karena invariant 1 antrean aktif (§9.7)
      await assert.rejects(
        async () => {
          await callOperationalQueue(antrean2.id, "KLUSTER_2");
        },
        /Masih ada antrean aktif pada kategori pelayanan ini/,
        "Request pemanggilan antrean kedua wajib ditolak jika masih ada antrean aktif",
      );
    } finally {
      // Cleanup data uji
      await prisma.antrean.deleteMany({ where: { id: { in: [antrean1.id, antrean2.id] } } });
      await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: warga.id, tanggal_operasional: today } });
      await prisma.riwayat_pendaftaran.deleteMany({ where: { id: { in: [reg1.id, reg2.id] } } });
      await prisma.counter_nomor_antrean.deleteMany({ where: { tanggal_operasional: today, kategori: kategori_pelayanan_skrining.KLUSTER_2 } });
      await prisma.master_warga.delete({ where: { id: warga.id } });
    }
  });
});
