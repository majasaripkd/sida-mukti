"use client";

import { useEffect, useRef } from "react";
import { type QueueCallSignal } from "@/types/queue";
import { useAudioOutput } from "@/hooks/use-audio-output";

const CALL_VERSION_STORAGE_KEY = "sipm:last-played-queue-call-version";

function isNewerVersion(candidate: string, current: string): boolean {
  try {
    return BigInt(candidate) > BigInt(current);
  } catch {
    return false;
  }
}

export interface UseQueueAudioSyncOptions {
  /**
   * Menandakan snapshot awal dari backend telah diterima dan audio pada perangkat ini aktif.
   * Jika false, hook menahan inisialisasi baseline agar panggilan lama tidak berbunyi saat baru dimuat.
   */
  isReady?: boolean;
}

/**
 * Hook untuk menyinkronkan pemutaran audio panggilan antrean secara otomatis di latar belakang
 * tanpa memerlukan render kartu antarmuka visual pada dashboard (§2.5.2).
 * Mendukung recentCalls untuk antrean berurutan (FIFO) saat terjadi panggilan bersamaan antar-meja.
 */
export function useQueueAudioSync(
  latestCall: QueueCallSignal | null,
  recentCalls?: QueueCallSignal[] | null,
  options?: UseQueueAudioSyncOptions,
) {
  const { callQueueAudio } = useAudioOutput();
  const observedCallVersionRef = useRef<string | null>(null);
  const hasCalls = Boolean(latestCall || (recentCalls && recentCalls.length > 0));
  const isReady = options?.isReady ?? hasCalls;

  useEffect(() => {
    if (!isReady) {
      observedCallVersionRef.current = null;
      return;
    }

    // Kumpulkan seluruh kandidat panggilan; dahulukan recentCalls jika tersedia
    const candidateCalls = recentCalls && recentCalls.length > 0
      ? recentCalls
      : (latestCall ? [latestCall] : []);

    // Saat inisialisasi pertama kali pada tab setelah snapshot siap (observedCallVersionRef masih null),
    // catat versi tertinggi sebagai baseline (atau "0" jika belum ada panggilan hari ini)
    // tanpa memutar panggilan lama secara otomatis (§2.5.2)
    if (observedCallVersionRef.current === null) {
      let maxVersion = "0";
      for (const call of candidateCalls) {
        if (isNewerVersion(call.version, maxVersion)) {
          maxVersion = call.version;
        }
      }
      observedCallVersionRef.current = maxVersion;
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage?.setItem(CALL_VERSION_STORAGE_KEY, maxVersion);
        } catch {
          // Ignored
        }
      }
      return;
    }

    if (candidateCalls.length === 0) return;

    // Filter panggilan yang versinya lebih baru daripada baseline saat ini
    const newCalls = candidateCalls
      .filter((call) => isNewerVersion(call.version, observedCallVersionRef.current!))
      // Urutkan secara FIFO menaik (versi terlama lebih dahulu agar urutan panggilan terjaga)
      .sort((a, b) => {
        try {
          const diff = BigInt(a.version) - BigInt(b.version);
          return diff < BigInt(0) ? -1 : diff > BigInt(0) ? 1 : 0;
        } catch {
          return 0;
        }
      });

    for (const call of newCalls) {
      observedCallVersionRef.current = call.version;
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage?.setItem(CALL_VERSION_STORAGE_KEY, call.version);
        } catch {
          // Ignored
        }
      }
      void callQueueAudio(call.category, call.queueNumber);
    }
  }, [latestCall, recentCalls, isReady, callQueueAudio]);
}
