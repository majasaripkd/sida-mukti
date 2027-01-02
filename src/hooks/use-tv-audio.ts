'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';

export const TV_AUDIO_STORAGE_KEY = 'sipm:tv-audio-enabled';
export const TV_AUDIO_EVENT = 'sipm:tv-audio-change';

const TV_AUDIO_SETTLING_WINDOW_MS = 2500;

let listeners: Array<() => void> = [];
let cachedTvAudioState = true;
let isInitialized = false;

// State mutasi dan pengendali pembatalan global untuk mencegah race condition / bounce
let isMutatingTvGlobal = false;
let lastTvMutationTime = 0;
let activeTvRefreshController: AbortController | null = null;

export interface ToggleTvAudioResult {
  ok: boolean;
  isTvAudioEnabled: boolean;
  isAudioMasterEnabled?: boolean;
}

function emitChange() {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // Abaikan error pada listener
    }
  }
}

function subscribe(listener: () => void): () => void {
  listeners.push(listener);
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
}

function getTvAudioSnapshot(): boolean {
  if (typeof window === 'undefined') return true;
  if (!isInitialized) {
    try {
      const localVal = window.localStorage?.getItem(TV_AUDIO_STORAGE_KEY);
      if (localVal !== null && localVal !== undefined) {
        cachedTvAudioState = localVal === 'true';
      } else {
        const sessionVal = window.sessionStorage?.getItem(TV_AUDIO_STORAGE_KEY);
        if (sessionVal !== null && sessionVal !== undefined) {
          cachedTvAudioState = sessionVal === 'true';
        }
      }
    } catch {
      // Abaikan pembatasan akses storage
    }
    isInitialized = true;
  }
  return cachedTvAudioState;
}

function getServerSnapshot(): boolean {
  return true;
}

const TV_AUDIO_FETCH_TIMEOUT_MS = 8000;

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === TV_AUDIO_STORAGE_KEY && e.newValue !== null) {
      const next = e.newValue === 'true';
      cachedTvAudioState = next;
      isInitialized = true;
      try {
        window.sessionStorage?.setItem(TV_AUDIO_STORAGE_KEY, e.newValue);
      } catch {
        // Abaikan pembatasan akses storage
      }
      emitChange();
    }
  });
}

/**
 * Memperbarui state lokal Audio 1 (Layar Publik) dan menyinkronkannya ke storage
 * serta seluruh subscriber aktif dan tab peramban lain.
 *
 * Parameter `options.isRemoteSync` digunakan saat update dipicu oleh polling/snapshot
 * latar belakang agar respons usang tidak memantulkan balik aksi klik pengguna.
 */
export function setTvAudioEnabled(
  enabled: boolean,
  options?: { isRemoteSync?: boolean },
): void {
  if (options?.isRemoteSync) {
    if (
      isMutatingTvGlobal ||
      (Date.now() - lastTvMutationTime < TV_AUDIO_SETTLING_WINDOW_MS &&
        enabled !== cachedTvAudioState)
    ) {
      return;
    }
  }

  cachedTvAudioState = enabled;
  isInitialized = true;
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage?.setItem(TV_AUDIO_STORAGE_KEY, String(enabled));
      window.localStorage?.setItem(TV_AUDIO_STORAGE_KEY, String(enabled));
    }
  } catch {
    // Abaikan pembatasan akses storage pada browser tertentu
  }
  emitChange();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TV_AUDIO_EVENT, { detail: enabled }));
  }
}

/**
 * Hook reaktif untuk status global Audio 1 (Layar Publik / TV ruang tunggu).
 *
 * - Default bila record belum ada di database: `true` (aktif).
 * - Tersimpan di server/database melalui `/api/queue/audio-master-switch` (`id = "global-tv-audio"`),
 *   berlaku lintas perangkat dari Meja Pendaftaran ke Smart TV / Layar Publik terpisah.
 * - Dilengkapi proteksi anti-race condition: flag mutasi global, pembatalan GET usang
 *   dengan AbortController, settling window 2500ms, optimistic UI update, dan rollback otomatis.
 */
export function useTvAudio() {
  const isTvAudioEnabled = useSyncExternalStore(
    subscribe,
    getTvAudioSnapshot,
    getServerSnapshot,
  );

  const [isUpdatingTvAudio, setIsUpdatingTvAudio] = useState(false);
  const [tvAudioError, setTvAudioError] = useState<string | null>(null);

  const refreshTvAudio = useCallback(async () => {
    if (isMutatingTvGlobal) return;

    if (activeTvRefreshController) {
      activeTvRefreshController.abort();
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TV_AUDIO_FETCH_TIMEOUT_MS);
    activeTvRefreshController = controller;

    try {
      const response = await fetch('/api/queue/audio-master-switch', {
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal,
      });
      if (response.ok) {
        const data = await response.json();
        const remoteEnabled =
          typeof data?.isTvAudioEnabled === 'boolean' ? data.isTvAudioEnabled : null;
        if (remoteEnabled !== null && !isMutatingTvGlobal) {
          setTvAudioEnabled(remoteEnabled, { isRemoteSync: true });
        }
      }
    } catch {
      // Abaikan kegagalan jaringan atau pembatalan saat fetching latar belakang
    } finally {
      clearTimeout(timer);
      if (activeTvRefreshController === controller) {
        activeTvRefreshController = null;
      }
    }
  }, []);

  const toggleTvAudio = useCallback(
    async (desiredState?: boolean): Promise<ToggleTvAudioResult> => {
      if (isMutatingTvGlobal) {
        return { ok: false, isTvAudioEnabled: getTvAudioSnapshot() };
      }

      isMutatingTvGlobal = true;
      lastTvMutationTime = Date.now();

      // Batalkan segera refresh GET in-flight agar respons usang tidak menimpa state baru
      if (activeTvRefreshController) {
        activeTvRefreshController.abort();
        activeTvRefreshController = null;
      }

      const previousState = getTvAudioSnapshot();
      const nextState = typeof desiredState === 'boolean' ? desiredState : !previousState;

      // Optimistic UI update seketika agar transisi switch mulus tanpa glitch
      setTvAudioEnabled(nextState);
      setTvAudioError(null);
      setIsUpdatingTvAudio(true);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TV_AUDIO_FETCH_TIMEOUT_MS);
      try {
        const response = await fetch('/api/queue/audio-master-switch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'same-origin',
          signal: controller.signal,
          body: JSON.stringify({
            isTvAudioEnabled: nextState,
          }),
        });

        if (!response.ok) {
          throw new Error('Gagal memperbarui status Audio 1 (Layar Publik).');
        }

        const data = await response.json();
        const confirmed =
          typeof data?.isTvAudioEnabled === 'boolean' ? data.isTvAudioEnabled : nextState;
        const confirmedMaster =
          typeof data?.isAudioMasterEnabled === 'boolean'
            ? data.isAudioMasterEnabled
            : undefined;

        setTvAudioEnabled(confirmed);
        lastTvMutationTime = Date.now();
        return {
          ok: true,
          isTvAudioEnabled: confirmed,
          isAudioMasterEnabled: confirmedMaster,
        };
      } catch {
        // Rollback otomatis jika request ke server gagal
        setTvAudioEnabled(previousState);
        setTvAudioError('Gagal mengubah status Audio 1 (Layar Publik). Periksa koneksi ke server.');
        lastTvMutationTime = Date.now();
        return {
          ok: false,
          isTvAudioEnabled: previousState,
        };
      } finally {
        clearTimeout(timer);
        isMutatingTvGlobal = false;
        setIsUpdatingTvAudio(false);
      }
    },
    [],
  );

  return {
    isTvAudioEnabled,
    toggleTvAudio,
    isUpdatingTvAudio,
    tvAudioError,
    refreshTvAudio,
  };
}

