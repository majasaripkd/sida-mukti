'use client';

import { useMasterAudio, setMasterAudioLocalState } from '@/hooks/use-master-audio';

/**
 * Shared hook untuk state aktif/nonaktif suara panggilan antrean terpusat.
 * Terhubung ke Saklar Induk Global Audio Posyandu (Suara Panggilan Antrean).
 */
export function useAudioEnabled(): [boolean, (value: boolean) => void] {
  const { isMasterAudioEnabled } = useMasterAudio();
  return [isMasterAudioEnabled, setMasterAudioLocalState];
}
