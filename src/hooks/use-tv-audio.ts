'use client';

import { useCallback, useSyncExternalStore } from 'react';

export const TV_AUDIO_STORAGE_KEY = 'sipm:tv-audio-enabled';
export const TV_AUDIO_EVENT = 'sipm:tv-audio-change';

let listeners: Array<() => void> = [];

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
  if (typeof window === 'undefined') return false;
  try {
    const localVal = window.localStorage?.getItem(TV_AUDIO_STORAGE_KEY);
    if (localVal !== null && localVal !== undefined) return localVal === 'true';
    const sessionVal = window.sessionStorage?.getItem(TV_AUDIO_STORAGE_KEY);
    if (sessionVal !== null && sessionVal !== undefined) return sessionVal === 'true';
    return false;
  } catch {
    return false;
  }
}

function getServerSnapshot(): boolean {
  return false;
}

if (typeof window !== 'undefined') {
  window.addEventListener(TV_AUDIO_EVENT, emitChange);
  window.addEventListener('storage', (e) => {
    if (e.key === TV_AUDIO_STORAGE_KEY) {
      if (e.newValue !== null) {
        try {
          window.sessionStorage?.setItem(TV_AUDIO_STORAGE_KEY, e.newValue);
        } catch {
          // Abaikan pembatasan akses storage
        }
      }
      emitChange();
    }
  });
}

/**
 * Memperbarui status audio TV ruang tunggu / Layar Publik dan menyinkronkannya
 * ke storage (sessionStorage & localStorage) dan semua subscriber aktif.
 */
export function setTvAudioEnabled(enabled: boolean): void {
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
 * Hook reaktif untuk sinkronisasi preferensi Suara TV Ruang Tunggu / Layar Publik.
 *
 * - Default: `false` (mematuhi browser autoplay policy sampai diaktifkan operator).
 * - Tersimpan di `sessionStorage` & `localStorage` dengan key `sipm:tv-audio-enabled`.
 * - Reaktif di seluruh komponen peramban (TopHeader dialog & Layar Publik).
 */
export function useTvAudio(): [boolean, (value: boolean | ((prev: boolean) => boolean)) => void] {
  const isTvAudioEnabled = useSyncExternalStore(
    subscribe,
    getTvAudioSnapshot,
    getServerSnapshot,
  );

  const updateTvAudio = useCallback((value: boolean | ((prev: boolean) => boolean)) => {
    const current = getTvAudioSnapshot();
    const next = typeof value === 'function' ? value(current) : value;
    setTvAudioEnabled(next);
  }, []);

  return [isTvAudioEnabled, updateTvAudio];
}

