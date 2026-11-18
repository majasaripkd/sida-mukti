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

/**
 * Hook untuk menyinkronkan pemutaran audio panggilan antrean secara otomatis di latar belakang
 * tanpa memerlukan render kartu antarmuka visual pada dashboard (§2.5.2).
 * Mendukung recentCalls untuk antrean berurutan (FIFO) saat terjadi panggilan bersamaan antar-meja.
 */
export function useQueueAudioSync(
  latestCall: QueueCallSignal | null,
  recentCalls?: QueueCallSignal[] | null,
) {
  const { callQueueAudio } = useAudioOutput();
  const observedCallVersionRef = useRef<string | null>(null);

  useEffect(() => {
    // Kumpulkan seluruh kandidat panggilan; dahulukan recentCalls jika tersedia
    const candidateCalls = recentCalls && recentCalls.length > 0
      ? recentCalls
      : (latestCall ? [latestCall] : []);

    if (candidateCalls.length === 0) return;

    // Saat inisialisasi pertama kali pada tab (observedCallVersionRef masih null),
    // catat versi tertinggi sebagai baseline tanpa memutar panggilan lama secara otomatis (§2.5.2)
    if (observedCallVersionRef.current === null) {
      let maxVersion = candidateCalls[0]?.version ?? "0";
      for (const call of candidateCalls) {
        if (isNewerVersion(call.version, maxVersion)) {
          maxVersion = call.version;
        }
      }
      observedCallVersionRef.current = maxVersion;
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(CALL_VERSION_STORAGE_KEY, maxVersion);
      }
      return;
    }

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
        window.sessionStorage.setItem(CALL_VERSION_STORAGE_KEY, call.version);
      }
      void callQueueAudio(call.category, call.queueNumber);
    }
  }, [latestCall, recentCalls, callQueueAudio]);
}
