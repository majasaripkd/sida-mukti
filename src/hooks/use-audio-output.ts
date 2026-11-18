'use client';

import { useSyncExternalStore, useCallback } from 'react';
import {
  getAudioManager,
  INITIAL_AUDIO_MANAGER_STATE,
  type AudioManagerState,
} from '@/lib/audio-manager';

export interface UseAudioOutputResult extends AudioManagerState {
  setAudioEnabled: (enabled: boolean) => void;
  setBluetoothToggle: (toggle: boolean) => void;
  chooseBluetoothOutput: () => Promise<boolean>;
  disconnectOutput: () => Promise<void>;
  testAudio: () => Promise<boolean>;
  callQueueAudio: (category: 'KLUSTER_2' | 'KLUSTER_3', queueNumber: number | string) => Promise<boolean>;
  recallQueueAudio: (category: 'KLUSTER_2' | 'KLUSTER_3', queueNumber: number | string) => Promise<boolean>;
  clearAudioQueue: () => void;
}

const getServerSnapshot = (): AudioManagerState => INITIAL_AUDIO_MANAGER_STATE;

/**
 * React Hook untuk terhubung dengan Audio Manager Sentral Meja Kluster.
 *
 * Mengelola:
 * 1. Status aktif/nonaktif suara global (§2.5.2)
 * 2. Status dan pemilihan output Bluetooth / perangkat eksternal (§2.5.1, §2.5.3)
 * 3. Uji Suara nyata (§2.5.4)
 * 4. Error handling & fallback aman (§2.5.5)
 * 5. Integrasi pemanggilan suara via audio queue dengan cooldown 5 detik (§2.5.6)
 * 6. Pemanggilan ulang audio di form skrining dengan queue clearing dan anti-overlap (§4.4)
 */
export function useAudioOutput(): UseAudioOutputResult {
  const manager = getAudioManager();
  const managerState = useSyncExternalStore(
    manager.subscribe,
    manager.getState,
    getServerSnapshot,
  );

  const setAudioEnabled = useCallback((enabled: boolean) => {
    getAudioManager().setAudioEnabled(enabled);
  }, []);

  const setBluetoothToggle = useCallback((toggle: boolean) => {
    getAudioManager().setBluetoothToggle(toggle);
  }, []);

  const chooseBluetoothOutput = useCallback(async () => {
    return await getAudioManager().chooseBluetoothOutput();
  }, []);

  const disconnectOutput = useCallback(async () => {
    await getAudioManager().disconnectOutput();
  }, []);

  const testAudio = useCallback(async () => {
    return await getAudioManager().testAudio();
  }, []);

  const callQueueAudio = useCallback(
    async (category: 'KLUSTER_2' | 'KLUSTER_3', queueNumber: number | string) => {
      return await getAudioManager().enqueueCall(category, queueNumber);
    },
    [],
  );

  const recallQueueAudio = useCallback(
    async (category: 'KLUSTER_2' | 'KLUSTER_3', queueNumber: number | string) => {
      return await getAudioManager().recallQueueAudio(category, queueNumber);
    },
    [],
  );

  const clearAudioQueue = useCallback(() => {
    getAudioManager().clearAudioQueue();
  }, []);

  return {
    ...managerState,
    setAudioEnabled,
    setBluetoothToggle,
    chooseBluetoothOutput,
    disconnectOutput,
    testAudio,
    callQueueAudio,
    recallQueueAudio,
    clearAudioQueue,
  };
}
