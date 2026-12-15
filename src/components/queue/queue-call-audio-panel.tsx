"use client";

import { useEffect, useRef, useState } from "react";
import { Bluetooth, Play, RotateCw, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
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

export function QueueCallAudioPanel({
  latestCall,
  isReady = true,
}: {
  latestCall: QueueCallSignal | null;
  isReady?: boolean;
}) {
  const {
    activeOutputLabel,
    isCustomOutputActive,
    bluetoothAvailable,
    bluetoothToggle,
    isOutputSelectionSupported,
    isPlaying,
    feedback,
    cooldownRemaining,
    lastCallItem,
    chooseBluetoothOutput,
    disconnectOutput,
    testAudio,
    callQueueAudio,
    setBluetoothToggle,
  } = useAudioOutput();

  const [isSelecting, setIsSelecting] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const observedCallVersionRef = useRef<string | null>(null);

  // Peroleh referensi panggilan antrean terbaru dari prop ataupun lastCallItem sentral (§2.4)
  const effectiveLatestCall = latestCall ?? (lastCallItem ? {
    category: lastCallItem.category,
    queueNumber: lastCallItem.queueNumber,
    version: String(lastCallItem.timestamp),
  } : null);

  // Auto-play latestCall dari backend synchronization jika benar-benar baru (§2.5.2)
  useEffect(() => {
    if (!isReady) {
      observedCallVersionRef.current = null;
      return;
    }

    // Saat inisialisasi pertama kali pada tab setelah snapshot siap (observedCallVersionRef masih null),
    // catat versi sebagai baseline (atau "0" jika belum ada panggilan) tanpa memutar panggilan lama (§2.5.2)
    if (observedCallVersionRef.current === null) {
      const baselineVersion = latestCall?.version ?? "0";
      observedCallVersionRef.current = baselineVersion;
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage?.setItem(CALL_VERSION_STORAGE_KEY, baselineVersion);
        } catch {
          // Ignored
        }
      }
      return;
    }

    if (!latestCall) return;

    if (isNewerVersion(latestCall.version, observedCallVersionRef.current)) {
      observedCallVersionRef.current = latestCall.version;
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage?.setItem(CALL_VERSION_STORAGE_KEY, latestCall.version);
        } catch {
          // Ignored
        }
      }
      void callQueueAudio(latestCall.category, latestCall.queueNumber);
    }
  }, [latestCall, isReady, callQueueAudio]);

  const handleSelectBluetooth = async () => {
    if (!bluetoothToggle) {
      setBluetoothToggle(true);
    }
    setIsSelecting(true);
    try {
      await chooseBluetoothOutput();
    } finally {
      setIsSelecting(false);
    }
  };

  const handleTestAudio = async () => {
    setIsTesting(true);
    try {
      await testAudio();
    } finally {
      setIsTesting(false);
    }
  };

  const handleReplayLatestCall = async () => {
    if (!effectiveLatestCall) return;
    setIsTesting(true);
    try {
      await callQueueAudio(effectiveLatestCall.category, effectiveLatestCall.queueNumber);
    } finally {
      setIsTesting(false);
    }
  };

  const bluetoothStatus =
    bluetoothAvailable === true
      ? "Tersedia pada sistem. Ini belum membuktikan perangkat menjadi output audio aktif."
      : bluetoothAvailable === false
        ? "Tidak tersedia atau belum aktif. Aktifkan Bluetooth pada perangkat."
        : "Browser tidak dapat melaporkan ketersediaan Bluetooth. Periksa Bluetooth pada sistem operasi.";

  return (
    <section
      aria-labelledby="queue-audio-heading"
      className="rounded-xl border border-border/70 bg-card p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground" id="queue-audio-heading">
            Audio Panggilan &amp; Output Device
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Playback audio berlangsung di browser client ini dan tidak mengubah status transaksi antrean.
          </p>
        </div>
        <span
          className={`rounded-full border px-3 py-1 text-xs font-medium ${
            isCustomOutputActive
              ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/20 dark:text-emerald-300"
              : "border-border bg-muted/40 text-muted-foreground"
          }`}
          data-output-active={isCustomOutputActive}
        >
          {isCustomOutputActive ? "Output audio pilihan aktif" : "Output sistem default"}
        </span>
      </div>

      <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
        <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
          <dt className="font-medium text-foreground">Koneksi Bluetooth</dt>
          <dd className="mt-1 text-muted-foreground">{bluetoothStatus}</dd>
        </div>
        <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
          <dt className="font-medium text-foreground">Output Audio Aktual</dt>
          <dd className="mt-1 text-muted-foreground">
            <span className="font-medium text-foreground">{activeOutputLabel}</span>
            {isCustomOutputActive
              ? " — telah diverifikasi melalui playback uji."
              : " — digunakan sebagai fallback audio."}
          </dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button
          id="btn-panel-pilih-bluetooth"
          disabled={isSelecting || !isOutputSelectionSupported}
          isLoading={isSelecting}
          loadingLabel="Memilih perangkat…"
          onClick={() => void handleSelectBluetooth()}
          type="button"
          size="sm"
          className="transition-all duration-300 ease-in-out"
        >
          <Bluetooth size={15} className="mr-1.5 stroke-[1.75]" aria-hidden="true" />
          Pilih Output Bluetooth
        </Button>
        <Button
          id="btn-panel-putar-ulang"
          disabled={isPlaying || cooldownRemaining > 0 || !effectiveLatestCall}
          onClick={() => void handleReplayLatestCall()}
          type="button"
          variant="outline"
          size="sm"
          className="transition-all duration-300 ease-in-out"
        >
          <RotateCw size={15} className="mr-1.5 stroke-[1.75]" aria-hidden="true" />
          {isPlaying
            ? "Memutar audio…"
            : effectiveLatestCall
              ? `Putar Ulang Antrean ${effectiveLatestCall.queueNumber}`
              : "Putar Ulang Panggilan"}
        </Button>
        <Button
          id="btn-panel-uji-audio"
          disabled={isPlaying}
          isLoading={isTesting && !effectiveLatestCall}
          loadingLabel="Menguji suara…"
          onClick={() => void handleTestAudio()}
          type="button"
          variant="outline"
          size="sm"
          className="transition-all duration-300 ease-in-out"
        >
          <Play size={15} className="mr-1.5 stroke-[1.75]" aria-hidden="true" />
          Uji Audio Nyata
        </Button>
        {isCustomOutputActive ? (
          <Button
            id="btn-panel-disconnect-output"
            onClick={() => void disconnectOutput()}
            type="button"
            variant="outline"
            size="sm"
            className="transition-all duration-300 ease-in-out"
          >
            <Unplug size={15} className="mr-1.5 stroke-[1.75]" aria-hidden="true" />
            Disconnect Output
          </Button>
        ) : null}
      </div>

      {cooldownRemaining > 0 && (
        <p className="mt-2 text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
          Cooldown panggilan: {cooldownRemaining} detik tersisa.
        </p>
      )}

      {!isOutputSelectionSupported ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Pemilihan perangkat tidak tersedia pada browser ini. Gunakan pengaturan sistem operasi untuk
          memilih speaker/headset default.
        </p>
      ) : null}

      {feedback && (
        <p aria-live="polite" className="mt-3 text-xs text-muted-foreground" role="status">
          {feedback}
        </p>
      )}
    </section>
  );
}