/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";

import {
  getIndonesianSpeechVoice,
  hasIndonesianSpeechVoice,
  isMobileDevice,
  isRoboticOrMobileVoice,
  getQueueCallAudioClips,
} from "../src/lib/audio-manager";

function createMockVoice(name: string, lang: string, voiceURI?: string, gender?: string): SpeechSynthesisVoice {
  return {
    name,
    lang,
    voiceURI: voiceURI || name,
    localService: true,
    default: false,
    ...(gender ? { gender } : {}),
  } as unknown as SpeechSynthesisVoice;
}

test("Speech Synthesis Female Voice Selection & Alignment Test Suite", async (t) => {
  const origWindowDesc = Object.getOwnPropertyDescriptor(globalThis, "window");

  function setupMockWindowWithVoices(voices: SpeechSynthesisVoice[] | null) {
    const mockWindow: any = {
      sessionStorage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      },
      localStorage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    };

    if (voices !== null) {
      mockWindow.speechSynthesis = {
        getVoices: () => voices,
        speak: () => {},
        cancel: () => {},
      };
    }

    Object.defineProperty(globalThis, "window", {
      value: mockWindow,
      configurable: true,
      writable: true,
    });
  }

  t.afterEach(() => {
    if (origWindowDesc) {
      Object.defineProperty(globalThis, "window", origWindowDesc);
    } else {
      delete (globalThis as any).window;
    }
  });

  await t.test("1. Memilih Microsoft Gadis (Perempuan) jika peramban desktop Edge menyediakan Gadis dan Ardi/Andika (Laki-laki)", () => {
    const voices = [
      createMockVoice("Microsoft Andika - Indonesian (Indonesia)", "id-ID"),
      createMockVoice("Microsoft Ardi Online (Natural) - Indonesian (Indonesia)", "id-ID"),
      createMockVoice("Microsoft Gadis Online (Natural) - Indonesian (Indonesia)", "id-ID"),
      createMockVoice("Microsoft David - English (United States)", "en-US"),
    ];

    setupMockWindowWithVoices(voices);

    const voice = getIndonesianSpeechVoice();
    assert.ok(voice, "Harus menemukan suara perempuan bahasa Indonesia");
    assert.strictEqual(
      voice.name,
      "Microsoft Gadis Online (Natural) - Indonesian (Indonesia)",
      "Wajib memprioritaskan Microsoft Gadis (perempuan) daripada Andika/Ardi",
    );
    assert.strictEqual(hasIndonesianSpeechVoice(), true);
  });

  await t.test("2. Menolak Microsoft Andika (Laki-laki) jika Windows Desktop/Chrome hanya memiliki Andika", () => {
    const voices = [
      createMockVoice("Microsoft Andika - Indonesian (Indonesia)", "id-ID"),
      createMockVoice("Microsoft David - English (United States)", "en-US"),
      createMockVoice("Microsoft Zira - English (United States)", "en-US"),
    ];

    setupMockWindowWithVoices(voices);

    const voice = getIndonesianSpeechVoice();
    assert.strictEqual(
      voice,
      null,
      "Harus mengembalikan null agar dialihkan ke fallback klip audio rekaman perempuan",
    );
    assert.strictEqual(
      hasIndonesianSpeechVoice(),
      false,
      "hasIndonesianSpeechVoice wajib false jika hanya tersedia suara laki-laki",
    );
  });

  await t.test("3. Menolak Microsoft Ardi (Laki-laki) jika hanya Ardi yang tersedia", () => {
    const voices = [
      createMockVoice("Microsoft Ardi Online (Natural) - Indonesian (Indonesia)", "id-ID"),
    ];

    setupMockWindowWithVoices(voices);

    const voice = getIndonesianSpeechVoice();
    assert.strictEqual(voice, null, "Harus mengembalikan null untuk suara Ardi (laki-laki)");
  });

  await t.test("4. Memilih Google Bahasa Indonesia pada perangkat mobile Android", () => {
    const voices = [
      createMockVoice("Google Bahasa Indonesia", "id-ID"),
      createMockVoice("Google US English", "en-US"),
    ];

    setupMockWindowWithVoices(voices);

    const voice = getIndonesianSpeechVoice();
    assert.ok(voice);
    assert.strictEqual(voice.name, "Google Bahasa Indonesia");
    assert.strictEqual(hasIndonesianSpeechVoice(), true);
  });

  await t.test("5. Memilih Apple Damayanti (Perempuan) pada perangkat Apple iOS / macOS", () => {
    const voices = [
      createMockVoice("Damayanti", "id-ID"),
      createMockVoice("Samantha", "en-US"),
    ];

    setupMockWindowWithVoices(voices);

    const voice = getIndonesianSpeechVoice();
    assert.ok(voice);
    assert.strictEqual(voice.name, "Damayanti");
    assert.strictEqual(hasIndonesianSpeechVoice(), true);
  });

  await t.test("6. Menolak suara dengan kata kunci atau atribut male/pria", () => {
    const voices = [
      createMockVoice("id-id-x-dfz#male_1-local", "id-ID"),
      createMockVoice("Suara Pria Indonesia", "id-ID"),
      createMockVoice("Generic ID", "id-ID", undefined, "male"),
    ];

    setupMockWindowWithVoices(voices);

    const voice = getIndonesianSpeechVoice();
    assert.strictEqual(voice, null, "Semua varian suara laki-laki wajib ditolak");
  });

  await t.test("7. Menerima suara dengan kata kunci atau atribut female/wanita", () => {
    const voices = [
      createMockVoice("id-id-x-dfz#female_1-local", "id-ID"),
    ];

    setupMockWindowWithVoices(voices);

    const voice = getIndonesianSpeechVoice();
    assert.ok(voice);
    assert.strictEqual(voice.name, "id-id-x-dfz#female_1-local");
  });

  await t.test("8. Menangani ketiadaan speechSynthesis atau daftar kosong", () => {
    setupMockWindowWithVoices([]);
    assert.strictEqual(getIndonesianSpeechVoice(), null);
    assert.strictEqual(hasIndonesianSpeechVoice(), false);

    setupMockWindowWithVoices(null);
    assert.strictEqual(getIndonesianSpeechVoice(), null);
  });

  await t.test("9. Integrasi Playback: Ketika hanya ada suara laki-laki (Desktop Windows), tidak memanggil speech male melainkan fallback ke audio clip", async () => {
    const maleVoice = createMockVoice("Microsoft Andika - Indonesian (Indonesia)", "id-ID");
    const spokenUtterances: string[] = [];
    const playedSources: string[] = [];

    const mockWindow: any = {
      sessionStorage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      },
      localStorage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      speechSynthesis: {
        getVoices: () => [maleVoice],
        speak: (u: any) => spokenUtterances.push(u.text),
        cancel: () => {},
      },
    };

    Object.defineProperty(globalThis, "window", {
      value: mockWindow,
      configurable: true,
      writable: true,
    });

    // Mock HTMLAudioElement
    class MockAudio {
      public src = "";
      public preload = "";
      private listeners: Record<string, () => void> = {};

      public addEventListener(event: string, cb: () => void) {
        this.listeners[event] = cb;
      }
      public removeEventListener(event: string) {
        delete this.listeners[event];
      }
      public async play() {
        playedSources.push(this.src);
        setTimeout(() => {
          if (this.listeners["ended"]) this.listeners["ended"]();
        }, 5);
        return Promise.resolve();
      }
      public pause() {}
    }

    const origAudio = (globalThis as any).Audio;
    (globalThis as any).Audio = MockAudio;

    try {
      const { getAudioManager } = await import("../src/lib/audio-manager");
      const audioMgr = getAudioManager();
      audioMgr.init();
      (audioMgr as any).persistentAudio = new MockAudio();
      if ((audioMgr as any).currentPlaybackPromise) {
        await (audioMgr as any).currentPlaybackPromise;
      }
      (audioMgr as any).clearAudioQueue();
      (audioMgr as any).state.lastCallTimestamp = 0;

      await audioMgr.enqueueCall("KLUSTER_2", "A001");

      // Tunggu antrean selesai diproses
      while ((audioMgr as any).isProcessingQueue || (audioMgr as any).audioQueue.length > 0) {
        await new Promise((r) => setTimeout(r, 20));
      }

      // Verifikasi: Tidak ada ucapan dari male voice Web Speech API
      assert.strictEqual(
        spokenUtterances.length,
        0,
        "Suara laki-laki (Microsoft Andika) TIDAK BOLEH digunakan untuk pemanggilan antrean",
      );

      // Verifikasi: Audio klip cadangan perempuan diputar secara berurutan
      assert.ok(playedSources.length > 0, "Klip audio cadangan perempuan harus diputar");
      assert.ok(
        playedSources.some((s) => s.includes("nomor-antrean.mp3")),
        "Harus memuat klip nomor-antrean",
      );
      assert.ok(
        playedSources.some((s) => s.includes("dua.mp3")),
        "Harus memuat klip meja dua",
      );
    } finally {
      if (origAudio) (globalThis as any).Audio = origAudio;
      else delete (globalThis as any).Audio;
    }
  });

  await t.test("10. Integrasi Playback: Ketika ada suara perempuan (Microsoft Gadis di Edge), menggunakan Web Speech API perempuan", async () => {
    const gadisVoice = createMockVoice("Microsoft Gadis Online (Natural) - Indonesian (Indonesia)", "id-ID");
    const spokenUtterances: Array<{ text: string; voice: any; pitch: number }> = [];

    const mockWindow: any = {
      sessionStorage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      },
      localStorage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      speechSynthesis: {
        getVoices: () => [gadisVoice],
        speak: (u: any) => {
          spokenUtterances.push({ text: u.text, voice: u.voice, pitch: u.pitch });
          setTimeout(() => {
            if (u.onend) u.onend();
          }, 5);
        },
        cancel: () => {},
      },
    };

    Object.defineProperty(globalThis, "window", {
      value: mockWindow,
      configurable: true,
      writable: true,
    });

    class MockAudio {
      public src = "";
      public preload = "";
      public addEventListener(event: string, cb: () => void) {
        if (event === "ended") cb();
      }
      public removeEventListener() {}
      public async play() {
        return Promise.resolve();
      }
      public pause() {}
    }

    const origAudio = (globalThis as any).Audio;
    (globalThis as any).Audio = MockAudio;

    class MockSpeechSynthesisUtterance {
      public text = "";
      public voice: any = null;
      public lang = "";
      public rate = 1;
      public pitch = 1;
      public onend: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      constructor(text?: string) {
        if (text) this.text = text;
      }
    }
    const origUtterance = (globalThis as any).SpeechSynthesisUtterance;
    (globalThis as any).SpeechSynthesisUtterance = MockSpeechSynthesisUtterance;

    try {
      const { getAudioManager } = await import("../src/lib/audio-manager");
      const audioMgr = getAudioManager();
      audioMgr.init();
      (audioMgr as any).persistentAudio = new MockAudio();
      if ((audioMgr as any).currentPlaybackPromise) {
        await (audioMgr as any).currentPlaybackPromise;
      }
      (audioMgr as any).clearAudioQueue();
      (audioMgr as any).state.lastCallTimestamp = 0;

      await audioMgr.enqueueCall("KLUSTER_3", "B002");

      // Tunggu antrean selesai diproses
      while ((audioMgr as any).isProcessingQueue || (audioMgr as any).audioQueue.length > 0) {
        await new Promise((r) => setTimeout(r, 20));
      }

      assert.strictEqual(spokenUtterances.length, 1, "Harus memanggil Web Speech API tepat 1 kali");
      const firstUtterance = spokenUtterances[0];
      assert.ok(firstUtterance, "Utterance pertama harus ada");
      assert.strictEqual(
        firstUtterance.voice?.name,
        "Microsoft Gadis Online (Natural) - Indonesian (Indonesia)",
        "Wajib menggunakan suara perempuan Gadis",
      );
      assert.ok(
        firstUtterance.text.includes("B002"),
        "Teks panggilan harus menyertakan nomor antrean B002",
      );
      assert.ok(
        firstUtterance.text.includes("Meja Klaster Tiga"),
        "Teks panggilan harus menyertakan Meja Klaster Tiga",
      );
    } finally {
      if (origUtterance) (globalThis as any).SpeechSynthesisUtterance = origUtterance;
      else delete (globalThis as any).SpeechSynthesisUtterance;
      if (origAudio) (globalThis as any).Audio = origAudio;
      else delete (globalThis as any).Audio;
    }
  });

  await t.test("11. Integrasi Playback Mobile: Pada perangkat mobile (HP Android dengan Google Bahasa Indonesia), menyelaraskan suara dengan fallback ke audio clip perempuan natural (bukan suara sintetik kaku)", async () => {
    const googleVoice = createMockVoice("Google Bahasa Indonesia", "id-ID");
    const spokenUtterances: string[] = [];
    const playedSources: string[] = [];

    const mockWindow: any = {
      sessionStorage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      },
      localStorage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      speechSynthesis: {
        getVoices: () => [googleVoice],
        speak: (u: any) => spokenUtterances.push(u.text),
        cancel: () => {},
      },
    };

    Object.defineProperty(globalThis, "window", {
      value: mockWindow,
      configurable: true,
      writable: true,
    });

    const mockNavigator = {
      userAgent: "Mozilla/5.0 (Linux; Android 13; SM-S908B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/112.0.0.0 Mobile Safari/537.36",
    };
    const origNav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", {
      value: mockNavigator,
      configurable: true,
      writable: true,
    });

    // Verifikasi helper deteksi
    assert.strictEqual(isMobileDevice(), true, "isMobileDevice harus true untuk smartphone Android");
    assert.strictEqual(isRoboticOrMobileVoice(googleVoice), true, "isRoboticOrMobileVoice harus true untuk Google Bahasa Indonesia");

    class MockAudio {
      public src = "";
      public preload = "";
      private listeners: Record<string, () => void> = {};
      public addEventListener(event: string, cb: () => void) {
        this.listeners[event] = cb;
      }
      public removeEventListener(event: string) {
        delete this.listeners[event];
      }
      public async play() {
        playedSources.push(this.src);
        setTimeout(() => {
          if (this.listeners["ended"]) this.listeners["ended"]();
        }, 5);
        return Promise.resolve();
      }
      public pause() {}
    }

    const origAudio = (globalThis as any).Audio;
    (globalThis as any).Audio = MockAudio;

    try {
      const { getAudioManager } = await import("../src/lib/audio-manager");
      const audioMgr = getAudioManager();
      audioMgr.init();
      (audioMgr as any).persistentAudio = new MockAudio();
      if ((audioMgr as any).currentPlaybackPromise) {
        await (audioMgr as any).currentPlaybackPromise;
      }
      (audioMgr as any).clearAudioQueue();
      (audioMgr as any).state.lastCallTimestamp = 0;

      await audioMgr.enqueueCall("KLUSTER_2", "A001");

      while ((audioMgr as any).isProcessingQueue || (audioMgr as any).audioQueue.length > 0) {
        await new Promise((r) => setTimeout(r, 20));
      }

      // Verifikasi: Tidak memanggil Web Speech API yang menghasilkan suara kaku/kasar di HP
      assert.strictEqual(
        spokenUtterances.length,
        0,
        "Suara Google TTS kaku/kasar TIDAK BOLEH digunakan pada mobile (HP)",
      );

      // Verifikasi: Menggunakan rangkaian audio clip perempuan rekaman studio (selaras dengan desktop & tablet)
      assert.ok(playedSources.length > 0, "Klip audio perempuan natural harus diputar di mobile");
      assert.ok(
        playedSources.some((s) => s.includes("nomor-antrean.mp3")),
        "Harus memuat klip nomor-antrean",
      );
      assert.ok(
        playedSources.some((s) => s.includes("dua.mp3")),
        "Harus memuat klip meja dua",
      );
    } finally {
      if (origAudio) (globalThis as any).Audio = origAudio;
      else delete (globalThis as any).Audio;
      if (origNav) Object.defineProperty(globalThis, "navigator", origNav);
      else delete (globalThis as any).navigator;
    }
  });

  await t.test("12. Verifikasi Rangkaian Klip: Kluster dua dan Kluster tiga diucapkan langsung tanpa jeda jeda klip terpisah", () => {
    // Kluster 2: "menuju-meja-klaster-dua.mp3" langsung disambung tanpa potongan klip jeda
    const clipsK2 = getQueueCallAudioClips("KLUSTER_2", "A001");
    const lastClipK2 = clipsK2[clipsK2.length - 1];
    assert.strictEqual(
      lastClipK2,
      "/audio/antrean/menuju-meja-klaster-dua.mp3",
      "Penyebutan kluster dua wajib bersatu dalam satu klip tanpa jeda terpisah",
    );
    assert.ok(
      !clipsK2.includes("/audio/antrean/menuju-meja-klaster.mp3"),
      "Tidak boleh ada potongan menuju-meja-klaster menggantung yang terpisah dari angka meja",
    );

    // Kluster 3: "menuju-meja-klaster-tiga.mp3" langsung disambung tanpa potongan klip jeda
    const clipsK3 = getQueueCallAudioClips("KLUSTER_3", "B001");
    const lastClipK3 = clipsK3[clipsK3.length - 1];
    assert.strictEqual(
      lastClipK3,
      "/audio/antrean/menuju-meja-klaster-tiga.mp3",
      "Penyebutan kluster tiga wajib bersatu dalam satu klip tanpa jeda terpisah",
    );
    assert.ok(
      !clipsK3.includes("/audio/antrean/menuju-meja-klaster.mp3"),
      "Tidak boleh ada potongan menuju-meja-klaster menggantung yang terpisah dari angka meja",
    );
  });

  await t.test("13. Memprioritaskan suara perempuan alternatif bernada lembut (Microsoft Siti Online Natural) jika tersedia", () => {
    const voices = [
      createMockVoice("Microsoft Andika - Indonesian (Indonesia)", "id-ID"),
      createMockVoice("Microsoft Ardi Online (Natural) - Indonesian (Indonesia)", "id-ID"),
      createMockVoice("Microsoft Gadis Online (Natural) - Indonesian (Indonesia)", "id-ID"),
      createMockVoice("Microsoft Siti Online (Natural) - Javanese (Latin, Indonesia)", "jv-ID"),
      createMockVoice("Microsoft David - English (United States)", "en-US"),
    ];

    setupMockWindowWithVoices(voices);

    const voice = getIndonesianSpeechVoice();
    assert.ok(voice, "Harus menemukan suara perempuan bernada lembut");
    assert.strictEqual(
      voice.name,
      "Microsoft Siti Online (Natural) - Javanese (Latin, Indonesia)",
      "Wajib memprioritaskan suara perempuan bernada lembut (Siti) saat tersedia",
    );
  });

  await t.test("14. Verifikasi konfigurasi nada lembut (pitch 1.0) dan intonasi sedikit cepat (rate 1.08)", async () => {
    const sitiVoice = createMockVoice("Microsoft Siti Online (Natural) - Javanese (Latin, Indonesia)", "jv-ID");
    const capturedUtterances: Array<{ text: string; rate: number; pitch: number }> = [];

    const mockWindow: any = {
      sessionStorage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      },
      localStorage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      speechSynthesis: {
        getVoices: () => [sitiVoice],
        speak: (u: any) => {
          capturedUtterances.push({ text: u.text, rate: u.rate, pitch: u.pitch });
          setTimeout(() => {
            if (u.onend) u.onend();
          }, 5);
        },
        cancel: () => {},
      },
    };

    Object.defineProperty(globalThis, "window", {
      value: mockWindow,
      configurable: true,
      writable: true,
    });

    class MockAudio {
      public src = "";
      public preload = "";
      public addEventListener() {}
      public removeEventListener() {}
      public async play() {
        return Promise.resolve();
      }
      public pause() {}
    }

    const origAudio = (globalThis as any).Audio;
    (globalThis as any).Audio = MockAudio;

    class MockSpeechSynthesisUtterance {
      public text = "";
      public voice: any = null;
      public lang = "";
      public rate = 1;
      public pitch = 1;
      public onend: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      constructor(text?: string) {
        if (text) this.text = text;
      }
    }
    const origUtterance = (globalThis as any).SpeechSynthesisUtterance;
    (globalThis as any).SpeechSynthesisUtterance = MockSpeechSynthesisUtterance;

    try {
      const { getAudioManager } = await import("../src/lib/audio-manager");
      const audioMgr = getAudioManager();
      audioMgr.init();
      (audioMgr as any).persistentAudio = new MockAudio();
      if ((audioMgr as any).currentPlaybackPromise) {
        await (audioMgr as any).currentPlaybackPromise;
      }
      (audioMgr as any).clearAudioQueue();
      (audioMgr as any).state.lastCallTimestamp = 0;

      await audioMgr.enqueueCall("KLUSTER_2", "A001");

      while ((audioMgr as any).isProcessingQueue || (audioMgr as any).audioQueue.length > 0) {
        await new Promise((r) => setTimeout(r, 20));
      }

      assert.strictEqual(capturedUtterances.length, 1, "Harus memanggil Web Speech API tepat 1 kali");
      const u = capturedUtterances[0];
      assert.ok(u, "Utterance harus ada");
      assert.strictEqual(u.rate, 1.08, "Intonasi wajib sedikit cepat (rate 1.08)");
      assert.strictEqual(u.pitch, 1.0, "Nada suara wajib lembut dan natural (pitch 1.0)");
      assert.ok(u.text.includes("A001"), "Teks panggilan harus menyertakan nomor antrean A001");
      assert.ok(u.text.includes("Meja Klaster Dua"), "Teks panggilan harus menyertakan Meja Klaster Dua");
    } finally {
      if (origUtterance) (globalThis as any).SpeechSynthesisUtterance = origUtterance;
      else delete (globalThis as any).SpeechSynthesisUtterance;
      if (origAudio) (globalThis as any).Audio = origAudio;
      else delete (globalThis as any).Audio;
    }
  });
});
