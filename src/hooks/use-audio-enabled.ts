'use client';

import { useCallback } from 'react';
import { useDeskAudio } from '@/hooks/use-desk-audio';
import { useMasterAudio, setMasterAudioLocalState } from '@/hooks/use-master-audio';
import { useTvAudio } from '@/hooks/use-tv-audio';

/**
 * Shared hook untuk state efektif aktif/nonaktif suara panggilan antrean.
 * Bernilai aktif apabila status master tidak nonaktif DAN minimal salah satu
 * dari Audio 1 (Layar Publik) atau Audio 2 (Meja Pendaftaran) aktif.
 */
export function useAudioEnabled(): [boolean, (value: boolean) => void] {
  const { isMasterAudioEnabled } = useMasterAudio();
  const { isTvAudioEnabled } = useTvAudio();
  const [isDeskAudioEnabled] = useDeskAudio();

  const isEffectiveAudioEnabled =
    isMasterAudioEnabled !== false && (isTvAudioEnabled || isDeskAudioEnabled);

  const setAudioEnabled = useCallback((value: boolean) => {
    setMasterAudioLocalState(value);
  }, []);

  return [isEffectiveAudioEnabled, setAudioEnabled];
}
