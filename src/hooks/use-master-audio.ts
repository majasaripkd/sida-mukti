'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';
import { setDeskAudioEnabled } from '@/hooks/use-desk-audio';
import { setTvAudioEnabled } from '@/hooks/use-tv-audio';
import { getAudioManager } from '@/lib/audio-manager';

export const MASTER_AUDIO_STORAGE_KEY = 'sipm:global-audio-master-enabled';
export const MASTER_AUDIO_EVENT = 'sipm:global-audio-master-change';

let masterListeners: Array<() => void> = [];
let cachedMasterState = true;
let isInitialized = false;

// State mutasi dan pengendali pembatalan global untuk mencegah race condition
let isMutatingGlobal = false;
let lastMutationTime = 0;
let activeRefreshController: AbortController | null = null;

function emitMasterChange() {
  for (const listener of masterListeners) {
    try {
      listener();
    } catch {
      // Abaikan error pada listener
    }
  }
}

function subscribeMaster(listener: () => void): () => void {
  masterListeners.push(listener);
  return () => {
    masterListeners = masterListeners.filter((l) => l !== listener);
  };
}

function getMasterAudioSnapshot(): boolean {
  if (typeof window === 'undefined') return true;
  if (!isInitialized) {
    try {
      const val = window.localStorage.getItem(MASTER_AUDIO_STORAGE_KEY);
      if (val !== null) {
        cachedMasterState = val === 'true';
      }
    } catch {
      // Abaikan jika akses localStorage dibatasi
    }
    isInitialized = true;
  }
  return cachedMasterState;
}

function getServerSnapshot(): boolean {
  return true;
}

const MASTER_AUDIO_FETCH_TIMEOUT_MS = 8000;

function createTimeoutAbortController(timeoutMs = MASTER_AUDIO_FETCH_TIMEOUT_MS): {
  controller: AbortController;
  clear: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return {
    controller,
    clear: () => clearTimeout(timer),
  };
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === MASTER_AUDIO_STORAGE_KEY && e.newValue !== null) {
      const next = e.newValue === 'true';
      cachedMasterState = next;
      isInitialized = true;
      if (!next) {
        try {
          getAudioManager().setAudioEnabled(false);
        } catch {
          // Abaikan jika audioManager belum siap
        }
      }
      emitMasterChange();
    }
  });
}

/**
 * Memperbarui state saklar induk global di memori lokal dan menyinkronkannya
 * ke seluruh subscriber dan tab peramban.
 *
 * Parameter `options.isRemoteSync` digunakan saat update dipicu oleh background sync
 * (polling atau snapshot) agar respon tertunda/usang tidak menimpa aksi toggle pengguna
 * dan tidak mematikan preferensi lokal Audio 1 / Audio 2 secara sepihak pada alur baru.
 */
export function setMasterAudioLocalState(
  enabled: boolean,
  options?: { isRemoteSync?: boolean; skipChildReset?: boolean }
): void {
  if (options?.isRemoteSync) {
    // Abaikan sinkronisasi latar belakang jika ada mutasi pengguna yang sedang berlangsung
    // atau baru saja selesai dalam jeda settling (2500ms) dengan nilai yang berlawanan.
    if (isMutatingGlobal || (Date.now() - lastMutationTime < 2500 && enabled !== cachedMasterState)) {
      return;
    }
  }

  cachedMasterState = enabled;
  isInitialized = true;
  if (!enabled && !options?.isRemoteSync && !options?.skipChildReset) {
    setDeskAudioEnabled(false);
    setTvAudioEnabled(false);
  }
  if (!enabled) {
    try {
      getAudioManager().setAudioEnabled(false);
    } catch {
      // Abaikan jika audioManager belum siap
    }
  } else if (!options?.isRemoteSync) {
    try {
      getAudioManager().setAudioEnabled(true);
    } catch {
      // Abaikan jika audioManager belum siap
    }
  }
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(MASTER_AUDIO_STORAGE_KEY, String(enabled));
    }
  } catch {
    // Abaikan jika localStorage dibatasi
  }
  emitMasterChange();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MASTER_AUDIO_EVENT, { detail: enabled }));
  }
}

/**
 * Helper aman untuk memastikan state legacy "global-audio-master" bernilai true
 * saat Audio 2 (Meja Pendaftaran) diaktifkan pada kondisi legacy (master masih false),
 * TANPA mengubah "global-tv-audio" (sehingga Layar Publik / TV tetap hening bila Audio 1 nonaktif).
 */
export async function ensureMasterAudioEnabledForDesk(): Promise<boolean> {
  if (getMasterAudioSnapshot()) {
    return true;
  }
  if (isMutatingGlobal) {
    return false;
  }

  isMutatingGlobal = true;
  lastMutationTime = Date.now();

  if (activeRefreshController) {
    activeRefreshController.abort();
    activeRefreshController = null;
  }

  const previousState = getMasterAudioSnapshot();
  setMasterAudioLocalState(true, { skipChildReset: true });

  const timeoutGuard = createTimeoutAbortController();
  try {
    const response = await fetch('/api/queue/audio-master-switch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      credentials: 'same-origin',
      signal: timeoutGuard.controller.signal,
      body: JSON.stringify({
        enabled: true,
        isAudioMasterEnabled: true,
      }),
    });

    if (!response.ok) {
      throw new Error('Gagal mengaktifkan izin audio master.');
    }

    const data = await response.json();
    const confirmed =
      typeof data?.isAudioMasterEnabled === 'boolean'
        ? data.isAudioMasterEnabled
        : typeof data?.enabled === 'boolean'
          ? data.enabled
          : true;
    setMasterAudioLocalState(confirmed, { skipChildReset: true });
    lastMutationTime = Date.now();
    return confirmed;
  } catch {
    setMasterAudioLocalState(previousState, { skipChildReset: true });
    lastMutationTime = Date.now();
    return false;
  } finally {
    timeoutGuard.clear();
    isMutatingGlobal = false;
  }
}

/**
 * Hook reaktif untuk status Saklar Induk Global Audio Panggilan Antrean ("Suara Panggilan Antrean").
 *
 * Aturan Arsitektur:
 * 1. Saklar master HANYA bertugas menonaktifkan kedua sub-kontrol (Audio Meja & Suara TV)
 *    secara bersamaan ketika dimatikan. Saat saklar master diaktifkan kembali, kedua sub-kontrol
 *    TIDAK diaktifkan secara serentak (keduanya tetap nonaktif sampai diaktifkan manual oleh operator).
 * 2. Kedua sub-kontrol (Audio Meja & Suara TV) sama sekali TIDAK BOLEH memicu perubahan status
 *    baik mengaktifkan maupun menonaktifkan pada saklar master.
 */
export function useMasterAudio() {
  const isMasterAudioEnabled = useSyncExternalStore(
    subscribeMaster,
    getMasterAudioSnapshot,
    getServerSnapshot,
  );

  const [isUpdatingMaster, setIsUpdatingMaster] = useState(false);
  const [masterError, setMasterError] = useState<string | null>(null);

  const refreshMasterAudio = useCallback(async () => {
    if (isMutatingGlobal) return;

    if (activeRefreshController) {
      activeRefreshController.abort();
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), MASTER_AUDIO_FETCH_TIMEOUT_MS);
    activeRefreshController = controller;

    try {
      const response = await fetch('/api/queue/audio-master-switch', {
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal,
      });
      if (response.ok) {
        const data = await response.json();
        const remoteEnabled =
          typeof data.isAudioMasterEnabled === 'boolean'
            ? data.isAudioMasterEnabled
            : typeof data.enabled === 'boolean'
              ? data.enabled
              : null;
        if (remoteEnabled !== null && !isMutatingGlobal) {
          setMasterAudioLocalState(remoteEnabled, { isRemoteSync: true });
        }
      }
    } catch {
      // Abaikan kegagalan jaringan atau pembatalan saat fetching latar belakang
    } finally {
      clearTimeout(timer);
      if (activeRefreshController === controller) {
        activeRefreshController = null;
      }
    }
  }, []);

  const toggleMasterAudio = useCallback(async () => {
    if (isMutatingGlobal) return;
    isMutatingGlobal = true;
    lastMutationTime = Date.now();

    // Batalkan segera refresh in-flight agar respon GET lama tidak menimpa state baru
    if (activeRefreshController) {
      activeRefreshController.abort();
      activeRefreshController = null;
    }

    const previousState = cachedMasterState;
    const nextState = !previousState;

    // Optimistic UI update seketika agar transisi switch mulus tanpa glitch
    setMasterAudioLocalState(nextState);
    setMasterError(null);
    setIsUpdatingMaster(true);

    const timeoutGuard = createTimeoutAbortController();
    try {
      const response = await fetch('/api/queue/audio-master-switch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'same-origin',
        signal: timeoutGuard.controller.signal,
        body: JSON.stringify({
          enabled: nextState,
          isAudioMasterEnabled: nextState,
        }),
      });

      if (!response.ok) {
        throw new Error('Gagal memperbarui saklar induk audio.');
      }

      const data = await response.json();
      const confirmed =
        typeof data.isAudioMasterEnabled === 'boolean'
          ? data.isAudioMasterEnabled
          : typeof data.enabled === 'boolean'
            ? data.enabled
            : nextState;
      setMasterAudioLocalState(confirmed);
      lastMutationTime = Date.now();
    } catch {
      // Revert jika request gagal
      setMasterAudioLocalState(previousState);
      setMasterError('Gagal mengubah saklar audio master. Periksa koneksi ke server.');
      lastMutationTime = Date.now();
    } finally {
      timeoutGuard.clear();
      isMutatingGlobal = false;
      setIsUpdatingMaster(false);
    }
  }, []);

  return {
    isMasterAudioEnabled,
    toggleMasterAudio,
    ensureMasterAudioEnabledForDesk,
    isUpdatingMaster,
    masterError,
    refreshMasterAudio,
  };
}
