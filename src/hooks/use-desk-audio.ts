'use client';

import { useCallback, useSyncExternalStore } from 'react';

export const DESK_AUDIO_STORAGE_KEY = 'sipm:desk-audio-enabled';
export const DESK_AUDIO_EVENT = 'sipm:desk-audio-change';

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

function getDeskAudioSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const sessionVal = window.sessionStorage?.getItem(DESK_AUDIO_STORAGE_KEY);
    if (sessionVal !== null && sessionVal !== undefined) return sessionVal === 'true';
    const localVal = window.localStorage?.getItem(DESK_AUDIO_STORAGE_KEY);
    if (localVal !== null && localVal !== undefined) return localVal === 'true';
    return false;
  } catch {
    return false;
  }
}

function getServerSnapshot(): boolean {
  return false;
}

if (typeof window !== 'undefined') {
  window.addEventListener(DESK_AUDIO_EVENT, emitChange);
  window.addEventListener('storage', (e) => {
    if (e.key === DESK_AUDIO_STORAGE_KEY) {
      if (e.newValue !== null) {
        try {
          window.sessionStorage?.setItem(DESK_AUDIO_STORAGE_KEY, e.newValue);
        } catch {
          // Abaikan jika sessionStorage dibatasi
        }
      }
      emitChange();
    }
  });
}

/**
 * Memperbarui status audio meja pendaftaran dan menyinkronkannya
 * ke storage (sessionStorage & localStorage) dan semua subscriber aktif di browser.
 */
export function setDeskAudioEnabled(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage?.setItem(DESK_AUDIO_STORAGE_KEY, String(enabled));
      window.localStorage?.setItem(DESK_AUDIO_STORAGE_KEY, String(enabled));
    }
  } catch {
    // Abaikan pembatasan akses storage pada browser tertentu
  }
  emitChange();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DESK_AUDIO_EVENT, { detail: enabled }));
  }
}

/**
 * Hook reaktif untuk sinkronisasi preferensi Audio Meja Pendaftaran (§2.5.2).
 *
 * - Default: `false` (audio meja nonaktif untuk mencegah gema/echo dengan TV ruang tunggu).
 * - Tersimpan di `sessionStorage` dengan key `sipm:desk-audio-enabled`.
 * - Reaktif di seluruh komponen peramban (TopHeader dialog & Dashboard page).
 */
export function useDeskAudio(): [boolean, (value: boolean | ((prev: boolean) => boolean)) => void] {
  const isDeskAudioEnabled = useSyncExternalStore(
    subscribe,
    getDeskAudioSnapshot,
    getServerSnapshot,
  );

  const updateDeskAudio = useCallback((value: boolean | ((prev: boolean) => boolean)) => {
    const current = getDeskAudioSnapshot();
    const next = typeof value === 'function' ? value(current) : value;
    setDeskAudioEnabled(next);
  }, []);

  return [isDeskAudioEnabled, updateDeskAudio];
}

