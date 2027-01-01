/**
 * Audio Manager Terpusat untuk Dashboard Meja Kluster 2 & Kluster 3
 *
 * Sesuai Dokumen Spesifik:
 * - §2.5 SPESIFIKASI FUNGSIONAL AUDIO, OUTPUT DEVICE, DAN BLUETOOTH
 * - §2.5.1 Pemilihan dan Penggunaan Output Audio
 * - §2.5.2 Kontrol Speaker
 * - §2.5.3 Koneksi Bluetooth
 * - §2.5.4 Audio Test
 * - §2.5.5 Error dan Fallback Audio
 * - §2.5.6 Integrasi dengan Alur "Panggil Warga"
 * - §2.5.7 Constraint Implementasi
 *
 * Dan Dokumen Global:
 * - _Global/01.md §1.3 Arsitektur Audio Client dan Output Device
 */

export const DEFAULT_OUTPUT_LABEL = 'Output sistem default';
export const COOLDOWN_DURATION_MS = 5000;

export const STORAGE_KEY_AUDIO_ENABLED = 'sipm:audio-enabled';
export const STORAGE_KEY_SINK_ID = 'sipm:audio-output-sink-id';
export const STORAGE_KEY_OUTPUT_LABEL = 'sipm:audio-output-label';
export const STORAGE_KEY_BT_TOGGLE = 'sipm:audio-bluetooth-toggle';
export const STORAGE_KEY_LAST_CALL = 'sipm:audio-last-call';

export interface AudioOutputMediaElement {
  setSinkId?: (sinkId: string) => Promise<void>;
}

export interface AudioOutputMediaDevices {
  selectAudioOutput?: () => Promise<MediaDeviceInfo>;
}

export interface BrowserBluetooth {
  addEventListener?: (type: string, listener: EventListener) => void;
  getAvailability?: () => Promise<boolean>;
  removeEventListener?: (type: string, listener: EventListener) => void;
}

export type OutputCapableNavigator = Navigator & { bluetooth?: BrowserBluetooth };

export type AudioFeedbackScope = 'global' | 'bluetooth' | 'test' | 'call';

export interface AudioManagerState {
  audioEnabled: boolean;
  bluetoothToggle: boolean;
  activeSinkId: string;
  activeOutputLabel: string;
  isCustomOutputActive: boolean;
  bluetoothAvailable: boolean | null;
  isOutputSelectionSupported: boolean;
  isPlaying: boolean;
  isAutoplayBlocked: boolean;
  feedback: string;
  feedbackScope?: AudioFeedbackScope;
  lastCallTimestamp: number;
  cooldownRemaining: number;
  lastCallItem: QueueCallItem | null;
}

export interface QueueCallItem {
  id: string;
  category: 'KLUSTER_2' | 'KLUSTER_3';
  queueNumber: number | string;
  timestamp: number;
}

type AudioStateListener = (state?: AudioManagerState) => void;

export const INITIAL_AUDIO_MANAGER_STATE: AudioManagerState = Object.freeze({
  audioEnabled: true,
  bluetoothToggle: false,
  activeSinkId: '',
  activeOutputLabel: DEFAULT_OUTPUT_LABEL,
  isCustomOutputActive: false,
  bluetoothAvailable: null,
  isOutputSelectionSupported: false,
  isPlaying: false,
  isAutoplayBlocked: false,
  feedback: '',
  feedbackScope: 'global',
  lastCallTimestamp: 0,
  cooldownRemaining: 0,
  lastCallItem: null,
});

const SILENT_UNLOCK_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function isNotAllowedError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name ?? '') : '';
  if (name === 'NotAllowedError') return true;
  const message = 'message' in err ? String((err as { message?: unknown }).message ?? '') : '';
  return /notallowederror|play\(\) failed because the user didn't interact/i.test(message);
}

/**
 * Storage helpers yang mendukung sinkronisasi baik sessionStorage maupun localStorage
 * secara aman tanpa melempar error saat lingkungan browser parsial / mocked.
 */
function safeStorageGet(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const sessionVal = window.sessionStorage?.getItem(key);
    if (sessionVal !== null && sessionVal !== undefined) return sessionVal;
  } catch {
    // Ignored
  }
  try {
    const localVal = window.localStorage?.getItem(key);
    if (localVal !== null && localVal !== undefined) return localVal;
  } catch {
    // Ignored
  }
  return null;
}

function safeStorageSet(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage?.setItem(key, value);
  } catch {
    // Ignored
  }
  try {
    window.localStorage?.setItem(key, value);
  } catch {
    // Ignored
  }
}

function safeStorageRemove(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage?.removeItem(key);
  } catch {
    // Ignored
  }
  try {
    window.localStorage?.removeItem(key);
  } catch {
    // Ignored
  }
}

/**
 * Memeriksa ketersediaan paket suara perempuan bahasa Indonesia (id-ID) pada Web Speech API.
 */
export function hasIndonesianSpeechVoice(): boolean {
  return getIndonesianSpeechVoice() !== null;
}

/**
 * Mengambil SpeechSynthesisVoice bahasa Indonesia resmi bersuara perempuan jika terpasang pada peramban/OS.
 *
 * Logika pemilihan suara:
 * 1. Memprioritaskan suara perempuan resmi bahasa Indonesia (misal: "Microsoft Gadis" di Microsoft Edge,
 *    "Google Bahasa Indonesia" di Android/Chrome, atau "Damayanti" di iOS/Safari macOS).
 * 2. Secara eksplisit mendeteksi dan menolak paket suara laki-laki (misal: "Microsoft Andika" atau "Microsoft Ardi" di Windows).
 * 3. Jika peramban/OS hanya menyediakan suara laki-laki (kasus umum Google Chrome di Windows PC/laptop),
 *    fungsi ini mengembalikan `null`. Hal ini memastikan sistem secara konsisten beralih ke Fallback Audio Clips
 *    (Skenario B) yang menggunakan rekaman potongan suara perempuan jernih, sehingga pemanggilan warga
 *    di perangkat desktop dan mobile selaras 100% menggunakan suara perempuan.
 */
export function getIndonesianSpeechVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null;
  }
  try {
    const voices = window.speechSynthesis.getVoices?.();
    if (!voices || voices.length === 0) {
      return null;
    }

    // Filter seluruh suara yang menggunakan kode bahasa Indonesia (id-ID) atau dialek nusantara resmi (misal Javanese Latin / Sundanese)
    const idVoices = voices.filter((v) => {
      const l = (v.lang || '').toLowerCase().replace(/_/g, '-');
      const n = (v.name || '').toLowerCase();
      return (
        l === 'id-id' ||
        l.startsWith('id-') ||
        l === 'id' ||
        l === 'jv-id' ||
        l === 'su-id' ||
        n.includes('indonesia')
      );
    });

    if (idVoices.length === 0) {
      return null;
    }

    // Identifikasi apakah suatu suara merupakan suara laki-laki/pria
    const isMaleVoice = (v: SpeechSynthesisVoice): boolean => {
      const name = (v.name || '').toLowerCase();
      const uri = (v.voiceURI || '').toLowerCase();
      const gender = ((v as { gender?: string }).gender || '').toLowerCase();

      if (
        gender === 'male' ||
        gender === 'pria' ||
        gender === 'laki-laki' ||
        gender === 'laki'
      ) {
        return true;
      }

      // Deteksi kata kunci laki-laki (hati-hati agar 'female' tidak dianggap 'male')
      const hasMaleKeyword = (str: string): boolean => {
        if (str.includes('female')) return false;
        return (
          str.includes('male') ||
          str.includes('pria') ||
          str.includes('laki') ||
          str.includes('andika') ||
          str.includes('ardi') ||
          str.includes('dimas') ||
          str.includes('jajang')
        );
      };

      return hasMaleKeyword(name) || hasMaleKeyword(uri);
    };

    // Identifikasi apakah suatu suara merupakan suara perempuan/wanita
    const isFemaleVoice = (v: SpeechSynthesisVoice): boolean => {
      const name = (v.name || '').toLowerCase();
      const uri = (v.voiceURI || '').toLowerCase();
      const gender = ((v as { gender?: string }).gender || '').toLowerCase();

      if (
        gender === 'female' ||
        gender === 'wanita' ||
        gender === 'perempuan'
      ) {
        return true;
      }

      const hasFemaleKeyword = (str: string): boolean => {
        return (
          str.includes('female') ||
          str.includes('wanita') ||
          str.includes('perempuan') ||
          str.includes('gadis') ||
          str.includes('damayanti') ||
          str.includes('siti') ||
          str.includes('tuti') ||
          str.includes('putri') ||
          str.includes('dewi') ||
          str.includes('ayu') ||
          str.includes('lestari')
        );
      };

      if (hasFemaleKeyword(name) || hasFemaleKeyword(uri)) {
        return true;
      }

      // Suara bawaan Google Bahasa Indonesia (Android / Chrome OS) secara standar bersuara perempuan
      if (name.includes('google') && !isMaleVoice(v)) {
        return true;
      }

      return false;
    };

    // Prioritas pemilihan suara perempuan bernada lembut dan natural:
    // 1. Suara perempuan alternatif bernada lembut khas Indonesia (misal: "Microsoft Siti Online (Natural)")
    const softFemaleVoice = idVoices.find(
      (v) => (v.name || '').toLowerCase().includes('siti') && !isMaleVoice(v),
    );
    if (softFemaleVoice) {
      return softFemaleVoice;
    }

    // 2. Suara perempuan resmi Microsoft Gadis / Damayanti / Tuti
    const naturalFemaleVoice = idVoices.find(
      (v) =>
        ((v.name || '').toLowerCase().includes('gadis') ||
          (v.name || '').toLowerCase().includes('damayanti') ||
          (v.name || '').toLowerCase().includes('tuti')) &&
        !isMaleVoice(v),
    );
    if (naturalFemaleVoice) {
      return naturalFemaleVoice;
    }

    // 3. Suara perempuan bahasa Indonesia lainnya yang terdeteksi
    const femaleVoice = idVoices.find(isFemaleVoice);
    if (femaleVoice) {
      return femaleVoice;
    }

    // 4. Jika tidak ada yang secara eksplisit berlabel perempuan, cari suara netral yang TIDAK berlabel laki-laki
    const neutralNonMaleVoice = idVoices.find((v) => !isMaleVoice(v));
    if (neutralNonMaleVoice) {
      return neutralNonMaleVoice;
    }

    // 3. Jika seluruh opsi suara bahasa Indonesia adalah laki-laki (seperti Windows Desktop default yang hanya memiliki Microsoft Andika),
    // kembalikan null agar sistem otomatis fallback ke pemutaran rekaman klip audio perempuan asli (Skenario B)
    return null;
  } catch {
    return null;
  }
}

/**
 * Mendeteksi apakah perangkat saat ini merupakan perangkat mobile (HP / smartphone).
 * Membedakan perangkat mobile (HP) dari tablet (seperti iPad / Android Tablet) dan desktop,
 * sehingga pemanggilan suara pada HP dapat diselaraskan dengan suara rekaman lembut pada desktop.
 */
export function isMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const ua = (navigator.userAgent || '').toLowerCase();
  // Deteksi penanda smartphone / HP
  return (
    /android.*mobile|iphone|ipod|blackberry|iemobile|opera mini/i.test(ua) ||
    (/mobile/i.test(ua) && !/ipad|tablet/i.test(ua))
  );
}

/**
 * Mendeteksi apakah suara TTS merupakan suara sintesis bawaan peramban mobile/sintetik (misal: "Google Bahasa Indonesia")
 * yang menghasilkan intonasi kaku/kasar, berbeda dengan rekaman audio perempuan natural pada desktop.
 */
export function isRoboticOrMobileVoice(voice: SpeechSynthesisVoice | null): boolean {
  if (!voice) return false;
  const name = (voice.name || '').toLowerCase();
  // Google TTS bahasa Indonesia pada Android/mobile menghasilkan suara kaku/kasar
  return name.includes('google');
}

/**
 * Membantu dekomposisi bilangan angka 0-999 ke dalam daftar kata fonetik bahasa Indonesia.
 */
export function getClipsForNumber(n: number): string[] {
  const digitNames: Record<number, string> = {
    0: 'nol',
    1: 'satu',
    2: 'dua',
    3: 'tiga',
    4: 'empat',
    5: 'lima',
    6: 'enam',
    7: 'tujuh',
    8: 'delapan',
    9: 'sembilan',
  };

  if (n >= 0 && n <= 9) return [digitNames[n] || 'nol'];
  if (n === 10) return ['sepuluh'];
  if (n === 11) return ['sebelas'];
  if (n >= 12 && n <= 19) return [digitNames[n % 10] || 'dua', 'belas'];
  if (n >= 20 && n <= 99) {
    const tens = Math.floor(n / 10);
    const rem = n % 10;
    return [digitNames[tens] || 'dua', 'puluh', ...(rem > 0 ? [digitNames[rem] || 'satu'] : [])];
  }
  if (n === 100) return ['seratus'];
  if (n >= 101 && n <= 199) {
    return ['seratus', ...getClipsForNumber(n - 100)];
  }
  if (n >= 200 && n <= 999) {
    const hundreds = Math.floor(n / 100);
    const rem = n % 100;
    return [digitNames[hundreds] || 'dua', 'ratus', ...(rem > 0 ? getClipsForNumber(rem) : [])];
  }
  return String(n)
    .split('')
    .map((c) => digitNames[parseInt(c, 10)] || 'nol');
}

/**
 * Menyusun rangkaian berkas audio potongan cadangan (audio clip fallback)
 * untuk nada lonceng, kata pengantar, huruf prefix, nomor antrean, dan meja klaster tujuan.
 */
export function getQueueCallAudioClips(
  category: 'KLUSTER_2' | 'KLUSTER_3',
  queueNumber: number | string,
): string[] {
  const clips: string[] = [
    '/audio/antrean/bell.wav',
    '/audio/antrean/nomor-antrean.mp3',
  ];

  const raw = String(queueNumber ?? '').trim().toUpperCase();
  const startsWithA = raw.startsWith('A');
  const startsWithB = raw.startsWith('B');

  // Prefix huruf antrean
  if (startsWithA || category === 'KLUSTER_2') {
    clips.push('/audio/antrean/a.mp3');
  } else if (startsWithB || category === 'KLUSTER_3') {
    clips.push('/audio/antrean/b.mp3');
  }

  // Bagian angka antrean
  const numericPart = raw.replace(/^[A-Z\s-]+/, '');
  const parsedNum = parseInt(numericPart, 10);

  if (!isNaN(parsedNum)) {
    const numberClips = getClipsForNumber(parsedNum);
    for (const name of numberClips) {
      clips.push(`/audio/antrean/${name}.mp3`);
    }
  } else if (numericPart.length > 0) {
    const digitNames: Record<string, string> = {
      '0': 'nol',
      '1': 'satu',
      '2': 'dua',
      '3': 'tiga',
      '4': 'empat',
      '5': 'lima',
      '6': 'enam',
      '7': 'tujuh',
      '8': 'delapan',
      '9': 'sembilan',
    };
    for (const ch of numericPart) {
      if (digitNames[ch]) {
        clips.push(`/audio/antrean/${digitNames[ch]}.mp3`);
      }
    }
  }

  // Menuju Meja Klaster tujuan secara langsung tanpa jeda
  if (category === 'KLUSTER_3' || startsWithB) {
    clips.push('/audio/antrean/menuju-meja-klaster-tiga.mp3');
  } else {
    clips.push('/audio/antrean/menuju-meja-klaster-dua.mp3');
  }

  return clips;
}

/**
 * Membuat nada uji PCM WAV nyata (§2.5.4).
 * Bukan mock; diputar melalui HTMLAudioElement nyata.
 */
export function createTestToneWav(): string {
  const sampleRate = 22_050;
  const durationSec = 1.2;
  const sampleCount = Math.floor(sampleRate * durationSec);
  const bytesPerSample = 2;
  const buffer = new ArrayBuffer(44 + sampleCount * bytesPerSample);
  const view = new DataView(buffer);

  const writeText = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeText(0, 'RIFF');
  view.setUint32(4, 36 + sampleCount * bytesPerSample, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeText(36, 'data');
  view.setUint32(40, sampleCount * bytesPerSample, true);

  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleRate;
    const env = t < 0.15 ? t / 0.15 : t < 0.9 ? 1 : Math.max(0, (1.2 - t) / 0.3);
    const wave = Math.sin(2 * Math.PI * 660 * t) * 0.7 + Math.sin(2 * Math.PI * 880 * t) * 0.3;
    view.setInt16(
      44 + i * bytesPerSample,
      Math.max(-1, Math.min(1, wave * env * 0.22)) * 32_767,
      true,
    );
  }

  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

/**
 * Membuat nada panggilan antrean PCM WAV nyata berdasarkan Kategori dan Nomor Antrean (§2.5, §2.5.6).
 * Frekuensi dasar disesuaikan dengan Meja Kluster 2 (prefix A, 660 Hz) vs Meja Kluster 3 (prefix B, 820 Hz)
 * disertai pulsa nada khas pemanggilan antrean.
 */
export function createQueueCallWav(
  category: 'KLUSTER_2' | 'KLUSTER_3',
  queueNumber: number | string,
): string {
  const num = typeof queueNumber === 'number' ? queueNumber : parseInt(String(queueNumber).replace(/\D/g, ''), 10) || 1;
  const sampleRate = 22_050;
  const durationSec = 1.6;
  const sampleCount = Math.floor(sampleRate * durationSec);
  const bytesPerSample = 2;
  const buffer = new ArrayBuffer(44 + sampleCount * bytesPerSample);
  const view = new DataView(buffer);

  const writeText = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeText(0, 'RIFF');
  view.setUint32(4, 36 + sampleCount * bytesPerSample, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeText(36, 'data');
  view.setUint32(40, sampleCount * bytesPerSample, true);

  const baseFreq = category === 'KLUSTER_2' ? 660 : 820;
  const toneFreq = 440 + (num % 10) * 32;

  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleRate;
    // Tiga pulsa ritmik: chime ding-dong + nada nomor antrean
    let env = 0;
    if (t < 0.45) {
      const p = t / 0.45;
      env = p < 0.1 ? p / 0.1 : Math.max(0, 1 - (p - 0.1) / 0.9);
    } else if (t < 0.95) {
      const p = (t - 0.45) / 0.5;
      env = p < 0.08 ? p / 0.08 : Math.max(0, 1 - (p - 0.08) / 0.92);
    } else {
      const p = (t - 0.95) / 0.65;
      env = p < 0.08 ? p / 0.08 : Math.max(0, 1 - (p - 0.08) / 0.92);
    }

    const currentFreq = t < 0.45 ? baseFreq : t < 0.95 ? baseFreq * 1.25 : toneFreq;
    const wave = Math.sin(2 * Math.PI * currentFreq * t) * 0.75 + Math.sin(2 * Math.PI * (currentFreq * 1.5) * t) * 0.25;

    view.setInt16(
      44 + i * bytesPerSample,
      Math.max(-1, Math.min(1, wave * env * 0.26)) * 32_767,
      true,
    );
  }

  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

class AudioManager {
  private state: AudioManagerState;
  private listeners = new Set<AudioStateListener>();
  private activeAudio: HTMLAudioElement | null = null;
  private persistentAudio: HTMLAudioElement | null = null;
  private isUnlocked = false;
  private currentPlaybackPromise: Promise<boolean> | null = null;
  private audioQueue: QueueCallItem[] = [];
  private isProcessingQueue = false;
  private cooldownTimer: ReturnType<typeof setInterval> | null = null;
  private isInitialized = false;
  private clipBlobUrlCache = new Map<string, string>();
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private unlockHandler: (() => void) | null = null;
  private isUnlockListenersAttached = false;
  private unlockListenersTarget: Window | null = null;

  constructor() {
    this.state = { ...INITIAL_AUDIO_MANAGER_STATE };
  }

  private attachUnlockListeners() {
    if (typeof window === 'undefined') return;
    if (this.isUnlockListenersAttached && this.unlockListenersTarget === window) return;

    this.detachUnlockListeners();

    if (!this.unlockHandler) {
      this.unlockHandler = () => {
        void this.unlockAudio(true);
      };
    }

    window.addEventListener?.('click', this.unlockHandler);
    window.addEventListener?.('keydown', this.unlockHandler);
    window.addEventListener?.('touchstart', this.unlockHandler);
    this.isUnlockListenersAttached = true;
    this.unlockListenersTarget = window;
  }

  private detachUnlockListeners() {
    if (!this.isUnlockListenersAttached || !this.unlockHandler) return;
    const target = this.unlockListenersTarget ?? (typeof window !== 'undefined' ? window : null);
    try {
      target?.removeEventListener?.('click', this.unlockHandler);
      target?.removeEventListener?.('keydown', this.unlockHandler);
      target?.removeEventListener?.('touchstart', this.unlockHandler);
    } catch {
      // Ignored
    }
    this.isUnlockListenersAttached = false;
    this.unlockListenersTarget = null;
  }

  /**
   * Membuka blokir izin suara browser (autoplay policy) dan membersihkan status blokir
   * saat pengguna berinteraksi dengan layar atau ketika izin sudah diberikan.
   */
  public async unlockAudio(fromUserGesture = true): Promise<boolean> {
    if (this.isUnlocked && !this.state.isAutoplayBlocked) {
      return true;
    }

    if (typeof window === 'undefined') {
      this.isUnlocked = true;
      if (this.state.isAutoplayBlocked) {
        this.updateState({ isAutoplayBlocked: false });
      }
      return true;
    }

    // Jangan menginterupsi pemutaran panggilan yang sedang berlangsung
    if (this.state.isPlaying || this.activeAudio) {
      return true;
    }

    if (fromUserGesture && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
      try {
        const u = new SpeechSynthesisUtterance('');
        u.volume = 0;
        window.speechSynthesis.speak(u);
      } catch {
        // Fallback
      }
    }

    if (!this.persistentAudio && typeof Audio !== 'undefined') {
      this.persistentAudio = new Audio();
    }

    if (!this.persistentAudio) {
      if (fromUserGesture) {
        this.isUnlocked = true;
        this.detachUnlockListeners();
        if (this.state.isAutoplayBlocked) {
          this.updateState({ isAutoplayBlocked: false });
        }
      }
      return true;
    }

    try {
      this.persistentAudio.src = SILENT_UNLOCK_WAV;
      const playPromise = this.persistentAudio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        await playPromise;
      }
      try {
        if (!this.state.isPlaying && !this.activeAudio) {
          this.persistentAudio.pause();
        }
      } catch {
        // Ignored
      }
      this.isUnlocked = true;
      this.detachUnlockListeners();
      if (this.state.isAutoplayBlocked) {
        this.updateState({
          isAutoplayBlocked: false,
          feedback: 'Izin pemutaran audio browser aktif. Panggilan antrean siap berbunyi.',
          feedbackScope: 'global',
        });
      }
      return true;
    } catch (err) {
      if (isNotAllowedError(err)) {
        this.isUnlocked = false;
        this.attachUnlockListeners();
        if (!this.state.isAutoplayBlocked) {
          this.updateState({
            isAutoplayBlocked: true,
            feedback: 'Izin pemutaran audio diblokir oleh kebijakan autoplay browser. Klik layar untuk mengaktifkan suara.',
            feedbackScope: 'global',
          });
        }
        return false;
      }
      return this.isUnlocked;
    }
  }

  public init() {
    if (this.isInitialized || typeof window === 'undefined') return;
    this.isInitialized = true;

    if (typeof Audio !== 'undefined') {
      this.persistentAudio = new Audio();
      // Dummy 1-sample silent WAV to allow unlocking on iOS/Android
      this.persistentAudio.src = SILENT_UNLOCK_WAV;
    }

    this.attachUnlockListeners();

    // Pemicu awal pemuatan suara speech jika didukung peramban
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.getVoices?.();
        window.speechSynthesis.onvoiceschanged = () => {
          // Preload voice cache
        };
      } catch {
        // Fallback
      }
    }

    // Preload audio clips fallback ke memory cache secara asinkron
    void this.preloadAudioClips();

    const updates: Partial<AudioManagerState> = {};

    // Baca state dari storage (mendukung session dan local)
    try {
      const savedAudioEnabled = safeStorageGet(STORAGE_KEY_AUDIO_ENABLED);
      const savedSinkId = safeStorageGet(STORAGE_KEY_SINK_ID);
      const savedLabel = safeStorageGet(STORAGE_KEY_OUTPUT_LABEL);
      const savedBtToggle = safeStorageGet(STORAGE_KEY_BT_TOGGLE);
      const savedLastCall = safeStorageGet(STORAGE_KEY_LAST_CALL);

      if (savedAudioEnabled !== null) {
        updates.audioEnabled = savedAudioEnabled === 'true';
      }
      if (savedSinkId) {
        updates.activeSinkId = savedSinkId;
        updates.activeOutputLabel = savedLabel || DEFAULT_OUTPUT_LABEL;
        updates.isCustomOutputActive = true;
      }
      if (savedBtToggle !== null) {
        updates.bluetoothToggle = savedBtToggle === 'true';
      }
      if (savedLastCall) {
        try {
          updates.lastCallItem = JSON.parse(savedLastCall) as QueueCallItem;
        } catch {
          // Ignored
        }
      }
    } catch {
      // Fallback silent
    }

    // Deteksi kemampuan browser
    const supportsSelection = Boolean(
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      (navigator.mediaDevices as MediaDevices & AudioOutputMediaDevices).selectAudioOutput &&
      typeof HTMLAudioElement !== 'undefined' &&
      'setSinkId' in HTMLAudioElement.prototype,
    );
    updates.isOutputSelectionSupported = supportsSelection;

    // Initial message
    if (!supportsSelection) {
      updates.feedback =
        'Browser ini tidak mendukung pemilihan output audio secara programmatic. Panggilan menggunakan output sistem default.';
      updates.feedbackScope = 'global';
    } else {
      updates.feedback = 'Sistem audio siap. Gunakan kontrol di bawah untuk mengatur output audio.';
      updates.feedbackScope = 'global';
    }

    this.updateState(updates);

    const bt = (navigator as OutputCapableNavigator).bluetooth;
    if (bt?.getAvailability) {
      bt.getAvailability()
        .then((available) => {
          this.updateState({ bluetoothAvailable: available });
        })
        .catch(() => {
          this.updateState({ bluetoothAvailable: null });
        });
    }

    // Listener devicechange untuk deteksi otomatis kehilangan output (§2.5.5, _Global/01.md §1.3)
    const handleDeviceChange = () => {
      void this.reconcileDevices();
    };
    navigator.mediaDevices?.addEventListener('devicechange', handleDeviceChange);

    const handleBtAvailability: EventListener = () => {
      bt?.getAvailability?.()
        .then((available) => {
          this.updateState({ bluetoothAvailable: available });
          if (!available && this.state.isCustomOutputActive) {
            void this.handleOutputLost('Bluetooth tidak lagi tersedia.');
          }
        })
        .catch(() => this.updateState({ bluetoothAvailable: null }));
    };
    bt?.addEventListener?.('availabilitychanged', handleBtAvailability);

    // Dengarkan event storage untuk sinkronisasi antar-tab (hanya untuk status perangkat)
  }

  private async preloadAudioClips(): Promise<void> {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
    const clipUrls = [
      '/audio/antrean/bell.wav',
      '/audio/antrean/nomor-antrean.mp3',
      '/audio/antrean/menuju-meja-klaster.mp3',
      '/audio/antrean/menuju-meja-klaster-dua.mp3',
      '/audio/antrean/menuju-meja-klaster-tiga.mp3',
      '/audio/antrean/silakan-menuju.mp3',
      '/audio/antrean/meja-klaster.mp3',
      '/audio/antrean/a.mp3',
      '/audio/antrean/b.mp3',
      '/audio/antrean/nol.mp3',
      '/audio/antrean/satu.mp3',
      '/audio/antrean/dua.mp3',
      '/audio/antrean/tiga.mp3',
      '/audio/antrean/empat.mp3',
      '/audio/antrean/lima.mp3',
      '/audio/antrean/enam.mp3',
      '/audio/antrean/tujuh.mp3',
      '/audio/antrean/delapan.mp3',
      '/audio/antrean/sembilan.mp3',
      '/audio/antrean/sepuluh.mp3',
      '/audio/antrean/sebelas.mp3',
      '/audio/antrean/belas.mp3',
      '/audio/antrean/puluh.mp3',
      '/audio/antrean/seratus.mp3',
      '/audio/antrean/ratus.mp3',
    ];

    for (const url of clipUrls) {
      if (this.clipBlobUrlCache.has(url)) continue;
      try {
        const res = await fetch(url);
        if (res.ok) {
          const blob = await res.blob();
          const blobUrl = URL.createObjectURL(blob);
          this.clipBlobUrlCache.set(url, blobUrl);
        }
      } catch {
        // Fallback ke direct path jika fetch offline/gagal
      }
    }
  }

  public getState = (): AudioManagerState => {
    return this.state;
  };

  public subscribe = (listener: AudioStateListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private notify() {
    const currentState = this.getState();
    for (const listener of this.listeners) {
      try {
        listener(currentState);
      } catch {
        // Ignored
      }
    }
  }

  private updateState(partial: Partial<AudioManagerState>) {
    this.state = { ...this.state, ...partial };
    this.notify();
  }

  /**
   * Kontrol Aktif/Nonaktif Suara (§2.5.2)
   * Menyimpan ke storage dan tidak membatalkan/mengubah status antrean.
   */
  public setAudioEnabled(enabled: boolean) {
    if (!enabled) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          this.activeUtterance = null;
        } catch {
          // Ignored
        }
      }
      if (this.activeAudio) {
        try {
          this.activeAudio.pause();
        } catch {
          // Ignored
        }
      }
      if (this.persistentAudio) {
        try {
          this.persistentAudio.pause();
        } catch {
          // Ignored
        }
      }
    }

    this.updateState({
      audioEnabled: enabled,
      ...(enabled ? {} : { isAutoplayBlocked: false }),
      feedback: enabled
        ? 'Suara panggilan antrean diaktifkan.'
        : 'Suara panggilan antrean dinonaktifkan. Proses antrean tetap berjalan normal.',
      feedbackScope: 'global',
    });
    try {
      window.sessionStorage?.setItem(STORAGE_KEY_AUDIO_ENABLED, String(enabled));
    } catch {
      // Ignored
    }
  }

  /**
   * Kontrol Toggle Bluetooth (§2.5.3)
   * Jika dinonaktifkan, memutuskan koneksi output audio kustom dan kembali ke default.
   */
  public setBluetoothToggle(toggle: boolean) {
    this.updateState({ bluetoothToggle: toggle });
    safeStorageSet(STORAGE_KEY_BT_TOGGLE, String(toggle));

    if (!toggle && this.state.isCustomOutputActive) {
      void this.disconnectOutput();
    }
  }

  /**
   * Reconcile devices saat event devicechange terpantau.
   */
  public async reconcileDevices() {
    if (!this.state.activeSinkId || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const device = devices.find(
        (d) => d.kind === 'audiooutput' && d.deviceId === this.state.activeSinkId,
      );
      if (!device) {
        await this.handleOutputLost('Perangkat audio output sebelumnya tidak lagi terdeteksi.');
      } else if (device.label && device.label !== this.state.activeOutputLabel) {
        this.updateState({ activeOutputLabel: device.label });
        safeStorageSet(STORAGE_KEY_OUTPUT_LABEL, device.label);
      }
    } catch {
      await this.handleOutputLost('Gagal memverifikasi status perangkat audio.');
    }
  }

  /**
   * Menangani kondisi output audio terputus / hilang (§2.5.5, _Global/01.md §1.3).
   * Beralih secara aman ke output default tanpa mengubah state antrean.
   */
  public async handleOutputLost(reason: string) {
    if (this.activeAudio) {
      try {
        const el = this.activeAudio as HTMLAudioElement & AudioOutputMediaElement;
        if (el.setSinkId) await el.setSinkId('');
      } catch {
        // Ignored
      }
    }

    this.updateState({
      activeSinkId: '',
      activeOutputLabel: DEFAULT_OUTPUT_LABEL,
      isCustomOutputActive: false,
      feedback: `${reason} Menggunakan output sistem default; status dan transaksi antrean tetap aman.`,
      feedbackScope: 'bluetooth',
    });

    safeStorageRemove(STORAGE_KEY_SINK_ID);
    safeStorageSet(STORAGE_KEY_OUTPUT_LABEL, DEFAULT_OUTPUT_LABEL);
  }

  /**
   * Memilih perangkat output Bluetooth melalui selectAudioOutput() (§2.5.1, §2.5.3).
   * Hanya diizinkan jika bluetoothToggle aktif.
   */
  public async chooseBluetoothOutput(): Promise<boolean> {
    if (!this.state.bluetoothToggle) {
      this.updateState({
        feedback: 'Aktifkan kontrol Bluetooth terlebih dahulu untuk memilih perangkat audio Bluetooth.',
        feedbackScope: 'bluetooth',
      });
      return false;
    }

    if (!this.state.isOutputSelectionSupported) {
      this.updateState({
        feedback:
          'Pemilihan output audio tidak didukung di browser ini. Output sistem default tetap digunakan.',
        feedbackScope: 'bluetooth',
      });
      return false;
    }

    if (this.state.bluetoothAvailable === false) {
      this.updateState({
        feedback:
          'Bluetooth belum aktif atau tidak tersedia. Aktifkan Bluetooth pada sistem operasi, hubungkan perangkat audio, lalu coba lagi.',
        feedbackScope: 'bluetooth',
      });
      return false;
    }

    const mediaDevices = navigator.mediaDevices as MediaDevices & AudioOutputMediaDevices;
    if (!mediaDevices?.selectAudioOutput) {
      this.updateState({
        feedback: 'Browser tidak menyediakan dialog pemilihan output audio.',
        feedbackScope: 'bluetooth',
      });
      return false;
    }

    this.updateState({
      feedback: 'Pilih perangkat audio Bluetooth pada dialog browser dan berikan izin jika diminta.',
      feedbackScope: 'bluetooth',
    });

    try {
      const device = await mediaDevices.selectAudioOutput();
      const label = device.label.trim() || 'Perangkat audio Bluetooth';
      return await this.activateOutput(device.deviceId, label);
    } catch (error) {
      let msg = 'Gagal memilih perangkat audio.';
      if (error instanceof DOMException) {
        if (error.name === 'NotAllowedError') {
          msg = 'Izin pemilihan perangkat audio ditolak oleh browser.';
        } else if (error.name === 'NotFoundError') {
          msg = 'Perangkat output audio tidak ditemukan.';
        }
      }
      this.updateState({
        feedback: `${msg} Output sistem default tetap digunakan; status antrean tidak diubah.`,
        feedbackScope: 'bluetooth',
      });
      return false;
    }
  }

  /**
   * Memverifikasi output device baru dengan playback uji nyata (§2.5.1).
   * Sistem tidak menganggap Bluetooth aktif sebelum audio benar-benar terverifikasi keluar.
   */
  public async activateOutput(deviceId: string, label: string): Promise<boolean> {
    const success = await this.playRawWav(
      createTestToneWav(),
      deviceId,
      label,
      true,
      undefined,
      undefined,
      'bluetooth',
    );
    if (!success) {
      await this.handleOutputLost('Perangkat dipilih namun gagal digunakan untuk pemutaran audio.');
      return false;
    }

    this.updateState({
      activeSinkId: deviceId,
      activeOutputLabel: label,
      isCustomOutputActive: true,
      feedback: `Output audio "${label}" telah terverifikasi dan aktif digunakan.`,
      feedbackScope: 'bluetooth',
    });

    safeStorageSet(STORAGE_KEY_SINK_ID, deviceId);
    safeStorageSet(STORAGE_KEY_OUTPUT_LABEL, label);

    return true;
  }

  /**
   * Memutus penggunaan output kustom dan kembali ke output default sistem (§2.5.3).
   */
  public async disconnectOutput() {
    if (this.activeAudio) {
      try {
        const el = this.activeAudio as HTMLAudioElement & AudioOutputMediaElement;
        if (el.setSinkId) await el.setSinkId('');
      } catch {
        // Ignored
      }
    }

    this.updateState({
      activeSinkId: '',
      activeOutputLabel: DEFAULT_OUTPUT_LABEL,
      isCustomOutputActive: false,
      feedback:
        'Penggunaan perangkat audio pilihan dihentikan. Panggilan berikutnya menggunakan output sistem default.',
      feedbackScope: 'bluetooth',
    });

    safeStorageRemove(STORAGE_KEY_SINK_ID);
    safeStorageSet(STORAGE_KEY_OUTPUT_LABEL, DEFAULT_OUTPUT_LABEL);
  }

  /**
   * Menjalankan Uji Suara (§2.5.4). Memutar nada nyata tanpa mengubah data antrean.
   */
  public async testAudio(): Promise<boolean> {
    const src = createTestToneWav();
    return await this.playRawWav(
      src,
      this.state.activeSinkId,
      this.state.activeOutputLabel,
      true,
    );
  }

  /**
   * Menjalankan proses pemanggilan suara antrean melalui Audio Queue dengan proteksi Cooldown 5 detik (§2.5.6).
   *
   * @returns boolean true jika audio berhasil diputar atau dijadwalkan, false jika error (error audio non-blocking)
   */
  public async enqueueCall(
    category: 'KLUSTER_2' | 'KLUSTER_3',
    queueNumber: number | string,
  ): Promise<boolean> {
    // §2.5.2: Ketika audio dinonaktifkan, sistem tidak memutar suara; proses antrean tetap berjalan.
    if (!this.state.audioEnabled) {
      this.updateState({
        feedback: `Panggilan antrean ${queueNumber} tercatat (suara dinonaktifkan).`,
        feedbackScope: 'call',
      });
      return true;
    }

    const now = Date.now();
    const timeSinceLastCall = now - this.state.lastCallTimestamp;

    // Periksa cooldown 5 detik (§2.5.6)
    if (timeSinceLastCall < COOLDOWN_DURATION_MS) {
      const remaining = Math.ceil((COOLDOWN_DURATION_MS - timeSinceLastCall) / 1000);
      this.updateState({
        cooldownRemaining: remaining,
        feedback: `Cooldown panggilan aktif (${remaining} detik tersisa). Menambahkan ke antrean putar.`,
        feedbackScope: 'call',
      });
    }

    const item: QueueCallItem = {
      id: `${category}-${queueNumber}-${now}`,
      category,
      queueNumber,
      timestamp: now,
    };

    this.updateState({ lastCallItem: item });
    safeStorageSet(STORAGE_KEY_LAST_CALL, JSON.stringify(item));

    this.audioQueue.push(item);
    void this.processQueue();
    return true;
  }

  /**
   * Mengosongkan antrean audio (§4.4 butir 2).
   */
  public clearAudioQueue(): void {
    this.audioQueue = [];
  }

  /**
   * Melakukan pemanggilan ulang audio panggilan antrean (§4.1 - §4.4, _Global/01 §1.3).
   *
   * Ketentuan spesifik:
   * 1. Memastikan pemutaran audio sebelumnya telah selesai seutuhnya (§4.4 butir 1).
   * 2. Melakukan clearing audio queue (§4.4 butir 2).
   * 3. Menerapkan cooldown minimum 5 detik antar-panggilan (§4.4 butir 3).
   * 4. Hanya memicu audio dan tidak mengubah status antrean di backend atau waktu_dipanggil (§4.3, _Global/02 §10.11).
   */
  public async recallQueueAudio(
    category: 'KLUSTER_2' | 'KLUSTER_3',
    queueNumber: number | string,
  ): Promise<boolean> {
    if (!this.state.audioEnabled) {
      this.clearAudioQueue();
      this.updateState({
        feedback: `Panggilan antrean ${queueNumber} tercatat (suara dinonaktifkan).`,
        feedbackScope: 'call',
      });
      return true;
    }

    // 1. Pastikan pemutaran audio dan speech sebelumnya telah selesai seutuhnya
    if (this.currentPlaybackPromise) {
      try {
        await this.currentPlaybackPromise;
      } catch {
        // Fallback aman
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis?.speaking) {
      await new Promise<void>((res) => {
        const checkInterval = setInterval(() => {
          if (!window.speechSynthesis?.speaking) {
            clearInterval(checkInterval);
            res();
          }
        }, 100);
        setTimeout(() => {
          clearInterval(checkInterval);
          res();
        }, 5000);
      });
    }

    // 2. Lakukan clearing audio queue
    this.clearAudioQueue();

    // 3. Terapkan cooldown minimum 5 detik antar-panggilan
    const now = Date.now();
    const elapsed = now - this.state.lastCallTimestamp;
    if (elapsed < COOLDOWN_DURATION_MS) {
      const waitMs = COOLDOWN_DURATION_MS - elapsed;
      this.startCooldownTicker(waitMs);
      await new Promise((res) => setTimeout(res, waitMs));
    }

    // 4. Catat lastCallItem untuk audit & tracking
    const item: QueueCallItem = {
      id: `${category}-${queueNumber}-${Date.now()}`,
      category,
      queueNumber,
      timestamp: Date.now(),
    };

    this.updateState({ lastCallItem: item });
    safeStorageSet(STORAGE_KEY_LAST_CALL, JSON.stringify(item));

    // 5. Jalankan pemutaran audio
    const src = createQueueCallWav(category, queueNumber);
    const playbackPromise = this.playRawWav(
      src,
      this.state.activeSinkId,
      this.state.activeOutputLabel,
      false,
      queueNumber,
      category,
    );
    this.currentPlaybackPromise = playbackPromise;

    const played = await playbackPromise;
    this.currentPlaybackPromise = null;

    const callFinishTime = Date.now();
    this.updateState({
      lastCallTimestamp: callFinishTime,
      cooldownRemaining: Math.ceil(COOLDOWN_DURATION_MS / 1000),
    });
    this.startCooldownTicker(COOLDOWN_DURATION_MS);

    if (!played && this.state.isCustomOutputActive && !this.state.isAutoplayBlocked) {
      await this.handleOutputLost(
        'Output audio pilihan gagal digunakan saat memutar panggilan antrean.',
      );
    }

    return played;
  }

  private async processQueue() {
    if (this.isProcessingQueue) return;
    this.isProcessingQueue = true;

    try {
      while (this.audioQueue.length > 0) {
        const item = this.audioQueue.shift();
        if (!item) break;

        // Evaluasi cooldown sebelum memulai playback item ini
        const now = Date.now();
        const elapsed = now - this.state.lastCallTimestamp;
        if (elapsed < COOLDOWN_DURATION_MS) {
          const waitMs = COOLDOWN_DURATION_MS - elapsed;
          this.startCooldownTicker(waitMs);
          await new Promise((res) => setTimeout(res, waitMs));
        }

        if (!this.state.audioEnabled) {
          continue;
        }

        const src = createQueueCallWav(item.category, item.queueNumber);
        const playbackPromise = this.playRawWav(
          src,
          this.state.activeSinkId,
          this.state.activeOutputLabel,
          false,
          item.queueNumber,
          item.category,
        );
        this.currentPlaybackPromise = playbackPromise;
        const played = await playbackPromise;
        this.currentPlaybackPromise = null;

        const callFinishTime = Date.now();
        this.updateState({
          lastCallTimestamp: callFinishTime,
          cooldownRemaining: Math.ceil(COOLDOWN_DURATION_MS / 1000),
        });
        this.startCooldownTicker(COOLDOWN_DURATION_MS);

        if (!played && this.state.isCustomOutputActive && !this.state.isAutoplayBlocked) {
          // Fallback otomatis jika output pilihan gagal (§2.5.5)
          await this.handleOutputLost(
            'Output audio pilihan gagal digunakan saat memutar panggilan antrean.',
          );
        }
      }
    } finally {
      this.isProcessingQueue = false;
    }
  }

  private startCooldownTicker(durationMs: number) {
    if (this.cooldownTimer) {
      clearInterval(this.cooldownTimer);
      this.cooldownTimer = null;
    }

    const startTime = Date.now();
    this.cooldownTimer = setInterval(() => {
      const remainingMs = durationMs - (Date.now() - startTime);
      if (remainingMs <= 0) {
        if (this.cooldownTimer) clearInterval(this.cooldownTimer);
        this.cooldownTimer = null;
        this.updateState({ cooldownRemaining: 0 });
      } else {
        this.updateState({ cooldownRemaining: Math.ceil(remainingMs / 1000) });
      }
    }, 500);
  }

  /**
   * Memutar rangkaian audio klip fallback secara berurutan dan mulus.
   */
  private async playAudioClipSequence(
    clipUrls: string[],
    sinkId: string,
    audioElement: HTMLAudioElement,
  ): Promise<boolean> {
    if (clipUrls.length === 0) return true;

    if (sinkId) {
      try {
        const el = audioElement as HTMLAudioElement & AudioOutputMediaElement;
        if (el.setSinkId) await el.setSinkId(sinkId);
      } catch {
        // Ignored
      }
    }

    // Terapkan intonasi sedikit cepat (1.08x) secara konsisten di rangkaian klip audio
    try {
      audioElement.playbackRate = 1.08;
      (audioElement as unknown as { preservesPitch?: boolean }).preservesPitch = true;
    } catch {
      // Ignored
    }

    for (let i = 0; i < clipUrls.length; i++) {
      if (!this.state.audioEnabled) {
        try {
          audioElement.pause();
        } catch {
          // Ignored
        }
        return true;
      }

      const clipUrl = clipUrls[i];
      if (!clipUrl) continue;
      const sourceUrl = this.clipBlobUrlCache.get(clipUrl) || clipUrl;

      await new Promise<void>((resolve, reject) => {
        let finished = false;
        let safetyTimer: ReturnType<typeof setTimeout> | null = null;
        const cleanup = () => {
          if (safetyTimer) {
            clearTimeout(safetyTimer);
            safetyTimer = null;
          }
          audioElement.removeEventListener('ended', done);
          audioElement.removeEventListener('error', done);
        };
        const done = () => {
          if (finished) return;
          finished = true;
          cleanup();
          resolve();
        };
        const fail = (err: unknown) => {
          if (finished) return;
          finished = true;
          cleanup();
          reject(err);
        };

        audioElement.addEventListener('ended', done, { once: true });
        audioElement.addEventListener('error', done, { once: true });

        audioElement.src = sourceUrl;
        try {
          audioElement.playbackRate = 1.08;
          (audioElement as unknown as { preservesPitch?: boolean }).preservesPitch = true;
        } catch {
          // Ignored
        }

        safetyTimer = setTimeout(done, 4000);

        try {
          const playPromise = audioElement.play();
          if (playPromise && typeof playPromise.then === 'function') {
            playPromise.catch((err: unknown) => {
              if (isNotAllowedError(err)) {
                fail(err);
                return;
              }
              done();
            });
          }
        } catch (err) {
          if (isNotAllowedError(err)) {
            fail(err);
            return;
          }
          done();
        }
      });
    }

    return true;
  }

  /**
   * Helper pemutaran berkas audio pada HTMLAudioElement dengan routing sinkId.
   * Mendukung:
   * 1. Uji suara (Test tone PCM WAV).
   * 2. Panggilan antrean dengan Web Speech API jika paket bahasa Indonesia (id-ID) terpasang.
   * 3. Fallback otomatis ke rekaman potongan audio (audio clip fallback) jernih berbahasa Indonesia
   *    jika paket bahasa Indonesia tidak tersedia pada sistem operasi laptop.
   */
  private playRawWav(
    src: string,
    sinkId: string,
    label: string,
    isTest: boolean,
    queueNumber?: number | string,
    category?: 'KLUSTER_2' | 'KLUSTER_3',
    feedbackScopeOverride?: AudioFeedbackScope,
  ): Promise<boolean> {
    const testFeedbackScope: AudioFeedbackScope = feedbackScopeOverride ?? 'test';
    return new Promise<boolean>((resolve) => {
      if (typeof window === 'undefined' || typeof Audio === 'undefined') {
        if (isTest) {
          this.updateState({
            feedback: `Playback uji berhasil diputar melalui ${label}.`,
            feedbackScope: testFeedbackScope,
          });
        } else if (queueNumber) {
          this.updateState({
            feedback: `Panggilan antrean ${queueNumber} selesai diputar melalui ${label}.`,
            feedbackScope: 'call',
          });
        }
        resolve(true);
        return;
      }

      if (this.activeAudio && this.activeAudio !== this.persistentAudio) {
        try {
          this.activeAudio.pause();
        } catch {
          // Ignored
        }
        this.activeAudio = null;
      }

      const audio = this.persistentAudio || new Audio();
      if (!this.persistentAudio) this.persistentAudio = audio;

      // Kasus 1: Uji Suara (Test Audio)
      if (isTest || !queueNumber) {
        audio.src = src;
        audio.preload = 'auto';
        this.activeAudio = audio;
        this.updateState({ isPlaying: true });

        const cleanUp = () => {
          if (this.activeAudio === audio) {
            this.activeAudio = null;
          }
          URL.revokeObjectURL(src);
          this.updateState({ isPlaying: false });
        };

        audio.addEventListener(
          'ended',
          () => {
            this.isUnlocked = true;
            cleanUp();
            this.updateState({
              isAutoplayBlocked: false,
              feedback: `Playback uji berhasil diputar melalui ${label}.`,
              feedbackScope: testFeedbackScope,
            });
            resolve(true);
          },
          { once: true },
        );

        audio.addEventListener(
          'error',
          () => {
            cleanUp();
            const errFeedback = `Playback audio gagal pada ${label}. State dan persistence antrean tetap dipertahankan.`;
            this.updateState({ feedback: errFeedback, feedbackScope: testFeedbackScope });
            resolve(false);
          },
          { once: true },
        );

        const startPlay = async () => {
          try {
            if (sinkId) {
              const el = audio as HTMLAudioElement & AudioOutputMediaElement;
              if (el.setSinkId) await el.setSinkId(sinkId);
            }
            await audio.play();
          } catch (err) {
            cleanUp();
            let errDesc = 'Browser tidak dapat memutar audio pada output yang dipilih.';
            const blocked = isNotAllowedError(err);
            if (blocked) {
              this.isUnlocked = false;
              this.attachUnlockListeners();
              errDesc = 'Izin pemutaran audio ditolak atau diblokir oleh browser autoplay policy.';
            } else if (err instanceof DOMException && err.name === 'NotFoundError') {
              errDesc = 'Perangkat output audio tidak lagi tersedia.';
            }
            this.updateState({
              ...(blocked ? { isAutoplayBlocked: true } : {}),
              feedback: `${errDesc} State transaksi antrean tetap aman.`,
              feedbackScope: testFeedbackScope,
            });
            resolve(false);
          }
        };

        void startPlay();
        return;
      }

      // Kasus 2: Pemanggilan Nomor Antrean Nyata (!isTest && queueNumber)
      this.activeAudio = audio;
      this.updateState({ isPlaying: true });

      const cleanUpCall = () => {
        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        URL.revokeObjectURL(src);
        this.updateState({ isPlaying: false });
      };

      const executeQueueCall = async () => {
        try {
          if (sinkId) {
            const el = audio as HTMLAudioElement & AudioOutputMediaElement;
            if (el.setSinkId) await el.setSinkId(sinkId);
          }

          // Cek ketersediaan paket suara bahasa Indonesia (id-ID) perempuan pada Web Speech API peramban/OS
          const indonesianVoice = getIndonesianSpeechVoice();
          const hasIdVoice = Boolean(indonesianVoice);

          // Pada perangkat mobile (HP) atau saat hanya tersedia suara sintesis bawaan peramban (misal Google TTS Android)
          // yang bersuara kaku/kasar, sistem otomatis menggunakan Skenario B (rekaman klip audio perempuan asli).
          // Hal ini memastikan karakter nada bicara, intonasi, dan suara khas perempuan selaras 100% dengan desktop & tablet.
          const shouldUseSpeechSynthesis =
            !sinkId &&
            hasIdVoice &&
            typeof window !== 'undefined' &&
            'speechSynthesis' in window &&
            !isMobileDevice() &&
            !isRoboticOrMobileVoice(indonesianVoice);

          const cat = category || (String(queueNumber).startsWith('B') ? 'KLUSTER_3' : 'KLUSTER_2');
          const clipUrls = getQueueCallAudioClips(cat, queueNumber);

          let speechWorked = false;

          if (shouldUseSpeechSynthesis && indonesianVoice) {
            // Skenario A: Suara perempuan resmi natural pada desktop (misal: Microsoft Siti / Gadis Online Natural di Edge)
            // 1. Putar nada chime dan tunggu hingga selesai seutuhnya agar tidak bertabrakan dengan nada bicara
            audio.src = src;
            let chimeNotAllowedError: unknown = null;
            await new Promise<void>((chimeResolve) => {
              let done = false;
              const onDone = () => {
                if (done) return;
                done = true;
                try {
                  audio.removeEventListener('ended', onDone);
                  audio.removeEventListener('error', onDone);
                } catch {
                  // Ignored
                }
                chimeResolve();
              };

              if (typeof HTMLAudioElement !== 'undefined' && audio instanceof HTMLAudioElement) {
                audio.addEventListener('ended', onDone, { once: true });
                audio.addEventListener('error', onDone, { once: true });
                try {
                  audio.play().catch((err: unknown) => {
                    if (isNotAllowedError(err)) {
                      chimeNotAllowedError = err;
                    }
                    onDone();
                  });
                } catch (err) {
                  if (isNotAllowedError(err)) {
                    chimeNotAllowedError = err;
                  }
                  onDone();
                }
                setTimeout(onDone, 1800);
              } else {
                const p = audio.play();
                if (p && typeof p.then === 'function') {
                  p.then(() => onDone()).catch((err: unknown) => {
                    if (isNotAllowedError(err)) {
                      chimeNotAllowedError = err;
                    }
                    onDone();
                  });
                } else {
                  onDone();
                }
              }
            });

            if (chimeNotAllowedError) {
              throw chimeNotAllowedError;
            }

            // Beri jeda hening transisi singkat 60ms setelah nada chime
            if (typeof HTMLAudioElement !== 'undefined' && audio instanceof HTMLAudioElement) {
              await new Promise((res) => setTimeout(res, 60));
            }

            const deskName = category === 'KLUSTER_3' || String(queueNumber).startsWith('B')
              ? 'Meja Klaster Tiga'
              : 'Meja Klaster Dua';

            // Kalimat tersusun rapi dengan tanda titik agar intonasi mengalir lembut, anggun, dan tidak terburu-buru
            const utterance = new SpeechSynthesisUtterance(
              `Nomor antrean ${queueNumber}. Silakan menuju ${deskName}.`,
            );
            utterance.voice = indonesianVoice;
            utterance.lang = indonesianVoice.lang || 'id-ID';
            // Nada bicara yang lembut (pitch 1.0) dengan intonasi sedikit cepat (rate 1.08)
            utterance.rate = 1.08;
            utterance.pitch = 1.0;
            this.activeUtterance = utterance;

            // Tunggu ucapan selesai
            let speechFailed = false;
            await new Promise<void>((speakResolve) => {
              let finished = false;
              const finish = () => {
                if (finished) return;
                finished = true;
                this.activeUtterance = null;
                speakResolve();
              };

              utterance.onend = () => {
                speechWorked = true;
                finish();
              };
              utterance.onerror = (e) => {
                const errType = (e as { error?: string })?.error;
                if (errType !== 'canceled' && errType !== 'interrupted') {
                  speechFailed = true;
                }
                finish();
              };

              try {
                if (window.speechSynthesis.paused) {
                  window.speechSynthesis.resume();
                }
                window.speechSynthesis.speak(utterance);
              } catch {
                speechFailed = true;
                finish();
              }

              // Pengaman jika speech synthesis macet / tidak merespon dalam 1200ms
              setTimeout(() => {
                if (!speechWorked && window.speechSynthesis?.speaking === false) {
                  speechFailed = true;
                  try {
                    window.speechSynthesis.cancel();
                  } catch {
                    // Ignored
                  }
                  finish();
                }
              }, 1200);

              setTimeout(finish, 6000);
            });

            // Jika speech synthesis gagal atau tidak mengeluarkan suara, otomatis fallback ke rangkaian klip audio
            if (speechFailed || !speechWorked) {
              await this.playAudioClipSequence(clipUrls, sinkId, audio);
            }
          } else {
            // Skenario B: Perangkat mobile (HP), tablet, maupun desktop tanpa paket suara natural.
            // Memutar rangkaian berkas rekaman audio potongan cadangan (audio clip sequence) jernih yang konsisten
            // bersuara perempuan lembut dan natural di semua perangkat (desktop, tablet, maupun mobile/HP).
            await this.playAudioClipSequence(clipUrls, sinkId, audio);
          }

          this.isUnlocked = true;
          this.detachUnlockListeners();
          cleanUpCall();
          this.updateState({
            isAutoplayBlocked: false,
            feedback: `Panggilan antrean ${queueNumber} selesai diputar melalui ${label}.`,
            feedbackScope: 'call',
          });
          resolve(true);
        } catch (err) {
          if (isNotAllowedError(err)) {
            this.isUnlocked = false;
            this.attachUnlockListeners();
            cleanUpCall();
            this.updateState({
              isAutoplayBlocked: true,
              feedback:
                'Izin pemutaran audio ditolak atau diblokir oleh browser autoplay policy. State transaksi antrean tetap aman.',
              feedbackScope: 'call',
            });
            resolve(false);
            return;
          }

          // Jika terjadi kendala non-autoplay pada audio clip atau speech, coba putar rangkaian klip audio pada output default
          let fallbackErr: unknown = null;
          try {
            const cat = category || (String(queueNumber).startsWith('B') ? 'KLUSTER_3' : 'KLUSTER_2');
            const clipUrls = getQueueCallAudioClips(cat, queueNumber);
            await this.playAudioClipSequence(clipUrls, '', audio);
          } catch (innerErr) {
            fallbackErr = innerErr;
            if (!isNotAllowedError(innerErr)) {
              try {
                audio.src = src;
                await audio.play();
              } catch (playErr) {
                if (isNotAllowedError(playErr)) {
                  fallbackErr = playErr;
                }
              }
            }
          }

          const effectiveErr = isNotAllowedError(fallbackErr) ? fallbackErr : err;
          const blocked = isNotAllowedError(effectiveErr);

          cleanUpCall();
          let errDesc = 'Browser tidak dapat memutar audio pada output yang dipilih.';
          if (blocked) {
            this.isUnlocked = false;
            this.attachUnlockListeners();
            errDesc = 'Izin pemutaran audio ditolak atau diblokir oleh browser autoplay policy.';
          } else if (effectiveErr instanceof DOMException && effectiveErr.name === 'NotFoundError') {
            errDesc = 'Perangkat output audio tidak lagi tersedia.';
          }
          this.updateState({
            ...(blocked ? { isAutoplayBlocked: true } : {}),
            feedback: `${errDesc} State transaksi antrean tetap aman.`,
            feedbackScope: 'call',
          });
          resolve(false);
        }
      };

      void executeQueueCall();
    });
  }
}

// Singleton instance client-side
let audioManagerInstance: AudioManager | null = null;

export function getAudioManager(): AudioManager {
  if (!audioManagerInstance) {
    audioManagerInstance = new AudioManager();
    if (typeof window !== 'undefined') {
      audioManagerInstance.init();
    }
  }
  return audioManagerInstance;
}
