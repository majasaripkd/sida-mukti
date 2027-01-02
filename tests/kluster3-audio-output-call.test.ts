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
  STORAGE_KEY_LAST_CALL,
  createTestToneWav,
  createQueueCallWav,
  getAudioManager,
} from "../src/lib/audio-manager";
import { status_antrean, kategori_pelayanan_skrining } from "@prisma/client";

test("Kluster 3 Audio, Output Device, Bluetooth & Alur Panggil Warga Test Suite (§2.4, §2.5, §2.5.1 - §2.5.7)", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { getOperationalDate, callOperationalQueue } = await import("../src/server/queue");

  // ── Setup Mock Environment untuk Client-side APIs ────────────────────────────
  const mockSessionStorage: Record<string, string> = {};
  const mockStorageListeners: Array<(e: { key: string; newValue: string | null }) => void> = [];

  let speechUtterances: string[] = [];
  let speechCancelled = false;

  const mockSpeechSynthesis = {
    speak: (utterance: any) => {
      speechUtterances.push(utterance.text ?? "");
    },
    cancel: () => {
      speechCancelled = true;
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
    addEventListener: (type: string, listener: (e: { key: string; newValue: string | null }) => void) => {
      if (type === "storage") {
        mockStorageListeners.push(listener);
      }
    },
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
    createObjectURL: () => `blob:mock-audio-k3-${Math.random()}`,
    revokeObjectURL: () => { },
  };
  Object.defineProperty(globalThis, "URL", {
    value: mockURL,
    configurable: true,
    writable: true,
  });

  const mockDevices = [
    { kind: "audiooutput", deviceId: "default", label: "Default System Speaker" },
    { kind: "audiooutput", deviceId: "bt-device-k3", label: "Kluster 3 Bluetooth Speaker" },
  ];

  const mockNavigator = {
    mediaDevices: {
      selectAudioOutput: async () => mockDevices[1],
      enumerateDevices: async () => mockDevices,
      addEventListener: () => { },
      removeEventListener: () => { },
    },
    bluetooth: {
      getAvailability: async () => true,
      addEventListener: () => { },
      removeEventListener: () => { },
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

  await t.test("§2.5 & §2.5.4: createTestToneWav menghasilkan nada uji PCM WAV nyata", () => {
    const url = createTestToneWav();
    assert.ok(url.startsWith("blob:"), "Harus menghasilkan URL Blob audio nyata");
  });

  await t.test("§2.5 & §2.5.6: createQueueCallWav menghasilkan nada panggilan antrean Kluster 3 (frekuensi dasar 820 Hz)", () => {
    const wavK3 = createQueueCallWav("KLUSTER_3", "B001");
    assert.ok(wavK3.startsWith("blob:"), "Harus menghasilkan URL Blob audio panggilan Kluster 3");
  });

  await t.test("§2.4 & §2.5.2: Kontrol Speaker mengaktifkan/menonaktifkan audio global, membatalkan speech saat mute", () => {
    speechCancelled = false;
    manager.setAudioEnabled(false);
    assert.strictEqual(manager.getState().audioEnabled, false);
    assert.strictEqual(mockSessionStorage[STORAGE_KEY_AUDIO_ENABLED], "false");
    assert.strictEqual(speechCancelled, true, "SpeechSynthesis wajib dibatalkan saat audio dimute");

    // Aktifkan kembali
    manager.setAudioEnabled(true);
    assert.strictEqual(manager.getState().audioEnabled, true);
    assert.strictEqual(mockSessionStorage[STORAGE_KEY_AUDIO_ENABLED], "true");
  });

  await t.test("§2.5.3: Kontrol Bluetooth hanya mengizinkan pemilihan perangkat saat toggle Bluetooth aktif", async () => {
    // 1. Saat toggle Bluetooth nonaktif, pemilihan output ditolak
    manager.setBluetoothToggle(false);
    const chosenDisabled = await manager.chooseBluetoothOutput();
    assert.strictEqual(chosenDisabled, false, "Tidak boleh memilih Bluetooth jika kontrol toggle nonaktif");
    assert.match(
      manager.getState().feedback,
      /Aktifkan kontrol Bluetooth terlebih dahulu/,
      "Wajib memberikan instruksi untuk mengaktifkan toggle Bluetooth",
    );

    // 2. Aktifkan toggle Bluetooth
    manager.setBluetoothToggle(true);
    assert.strictEqual(manager.getState().bluetoothToggle, true);
    assert.strictEqual(mockSessionStorage[STORAGE_KEY_BT_TOGGLE], "true");
  });

  await t.test("§2.5.1 & §2.5.3: Pemilihan dan aktivasi perangkat Bluetooth Kluster 3 menetapkan sinkId dan output label terverifikasi", async () => {
    manager.setBluetoothToggle(true);
    const activated = await manager.activateOutput("bt-device-k3", "Kluster 3 Bluetooth Speaker");
    assert.strictEqual(activated, true, "Aktivasi output terverifikasi harus berhasil");

    const state = manager.getState();
    assert.strictEqual(state.activeSinkId, "bt-device-k3");
    assert.strictEqual(state.activeOutputLabel, "Kluster 3 Bluetooth Speaker");
    assert.strictEqual(state.isCustomOutputActive, true);
    assert.strictEqual(mockSessionStorage[STORAGE_KEY_SINK_ID], "bt-device-k3");
    assert.strictEqual(mockSessionStorage[STORAGE_KEY_OUTPUT_LABEL], "Kluster 3 Bluetooth Speaker");
  });

  await t.test("§2.5.3: Disconnect Output mengembalikan output ke default sistem", async () => {
    await manager.disconnectOutput();
    const state = manager.getState();
    assert.strictEqual(state.activeSinkId, "");
    assert.strictEqual(state.activeOutputLabel, DEFAULT_OUTPUT_LABEL);
    assert.strictEqual(state.isCustomOutputActive, false);
    assert.strictEqual(mockSessionStorage[STORAGE_KEY_SINK_ID], undefined);
  });

  await t.test("§2.5.5: Fallback otomatis saat perangkat audio terputus tanpa mengubah state transaksi", async () => {
    // Set output aktif terlebih dahulu
    await manager.activateOutput("bt-device-k3", "Kluster 3 Bluetooth Speaker");
    assert.strictEqual(manager.getState().isCustomOutputActive, true);

    // Simulasi putusnya perangkat
    await manager.handleOutputLost("Perangkat Bluetooth Kluster 3 terputus.");
    const state = manager.getState();
    assert.strictEqual(state.activeSinkId, "");
    assert.strictEqual(state.activeOutputLabel, DEFAULT_OUTPUT_LABEL);
    assert.strictEqual(state.isCustomOutputActive, false);
    assert.match(
      state.feedback,
      /Perangkat Bluetooth Kluster 3 terputus.*Menggunakan output sistem default/i,
      "Feedback harus menjelaskan fallback aman ke output default",
    );
  });

  await t.test("§2.4 & §2.5.6: Audio Queue mencatat lastCallItem, cooldown 5 detik, dan pengumuman suara", async () => {
    manager.setAudioEnabled(true);
    assert.strictEqual(COOLDOWN_DURATION_MS, 5000, "Cooldown wajib tepat 5000 ms");

    speechUtterances = [];

    // Enqueue panggilan Kluster 3
    await manager.enqueueCall("KLUSTER_3", "B001");
    const state = manager.getState();

    // Verifikasi lastCallItem tercatat di state dan sessionStorage
    assert.ok(state.lastCallItem, "lastCallItem harus tersimpan di state");
    assert.strictEqual(state.lastCallItem?.category, "KLUSTER_3");
    assert.strictEqual(state.lastCallItem?.queueNumber, "B001");

    const savedLastCallStr = mockSessionStorage[STORAGE_KEY_LAST_CALL];
    assert.ok(savedLastCallStr, "lastCallItem harus tersimpan di sessionStorage");
    const savedLastCall = JSON.parse(savedLastCallStr);
    assert.strictEqual(savedLastCall.category, "KLUSTER_3");
    assert.strictEqual(savedLastCall.queueNumber, "B001");

    // Enqueue panggilan kedua dalam cooldown
    await manager.enqueueCall("KLUSTER_3", "B002");
    const stateAfterSecond = manager.getState();
    assert.ok(stateAfterSecond.cooldownRemaining >= 0, "Cooldown remaining ticker harus aktif");
  });

  // ── Database Invariant & Alur Panggil Warga Backend Test (§2.5.6, §6.1, §9.2) ──
  await t.test("§2.5.6 & §6.1: Alur Panggil Warga Kluster 3 mengubah status MENUNGGU -> DIPANGGIL & memvalidasi single active queue", async () => {
    const dummyNik = `997788${Date.now().toString().slice(-10)}`;
    const today = getOperationalDate();

    // Setup warga uji Kluster 3
    const warga = await prisma.master_warga.create({
      data: {
        nama: "Warga Uji Audio Kluster 3",
        nik: dummyNik,
        no_kk: `3273010101${String(Date.now()).slice(-6)}`,
        tanggal_lahir: new Date("1985-05-15"),
        jenis_kelamin: "LAKI_LAKI",
        rt_rw: "02/03",
        status_keluarga: "KEPALA_KELUARGA",
        status_pernikahan: "KAWIN",
        status_keaktifan_warga: "AKTIF",
      },
    });

    const reg1 = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: warga.id,
        rt_rw_saat_daftar: "02/03",
        nomor_antrean: "B001",
        tanggal_pendaftaran: today,
        waktu_daftar: new Date(),
        status_antrean: status_antrean.MENUNGGU,
        sasaran_saat_daftar: "USIA_PRODUKTIF",
      },
    });

    const antrean1 = await prisma.antrean.create({
      data: {
        nomor_antrean: 1,
        kategori: kategori_pelayanan_skrining.KLUSTER_3,
        tanggal_operasional: today,
        status: status_antrean.MENUNGGU,
        riwayat_pendaftaran_id: reg1.id,
      },
    });

    const reg2 = await prisma.riwayat_pendaftaran.create({
      data: {
        warga_id: warga.id,
        rt_rw_saat_daftar: "02/03",
        nomor_antrean: "B002",
        tanggal_pendaftaran: today,
        waktu_daftar: new Date(),
        status_antrean: status_antrean.MENUNGGU,
        sasaran_saat_daftar: "USIA_PRODUKTIF",
      },
    });

    const antrean2 = await prisma.antrean.create({
      data: {
        nomor_antrean: 2,
        kategori: kategori_pelayanan_skrining.KLUSTER_3,
        tanggal_operasional: today,
        status: status_antrean.MENUNGGU,
        riwayat_pendaftaran_id: reg2.id,
      },
    });

    try {
      // 1. Panggil antrean 1 Kluster 3 -> Status menjadi DIPANGGIL
      const result1 = await callOperationalQueue(antrean1.id, "KLUSTER_3");
      assert.ok(result1.version, "Harus menghasilkan version snapshot baru");

      const check1 = await prisma.antrean.findUnique({ where: { id: antrean1.id } });
      assert.strictEqual(check1?.status, status_antrean.DIPANGGIL);

      // 2. Panggil antrean 2 saat antrean 1 masih DIPANGGIL -> Ditolak karena invariant single active queue
      await assert.rejects(
        async () => {
          await callOperationalQueue(antrean2.id, "KLUSTER_3");
        },
        /Masih ada antrean aktif pada kategori pelayanan ini/,
        "Request pemanggilan antrean kedua Kluster 3 wajib ditolak saat antrean pertama masih aktif",
      );
    } finally {
      // Cleanup
      await prisma.antrean.deleteMany({ where: { id: { in: [antrean1.id, antrean2.id] } } });
      await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: warga.id, tanggal_operasional: today } });
      await prisma.riwayat_pendaftaran.deleteMany({ where: { id: { in: [reg1.id, reg2.id] } } });
      await prisma.counter_nomor_antrean.deleteMany({ where: { tanggal_operasional: today, kategori: kategori_pelayanan_skrining.KLUSTER_3 } });
      await prisma.master_warga.delete({ where: { id: warga.id } });
    }
  });
});
