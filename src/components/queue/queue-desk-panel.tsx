"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PhoneCall, Play } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
  safeAbortController,
} from "@/lib/fetch-client";
import { cn } from "@/lib/utils";
import {
  OperationalCardSkeleton,
  OP_REVEAL_DELAY,
  cardStaggerStyle,
  revealStyle,
} from "@/components/ui/stagger";
import type { QueueCategory, QueueStatus } from "@/types/queue";

interface QueueDeskEntry {
  id: string;
  queueNumber: number;
  receiptNumber: string;
  registrationId: number | null;
  residentName: string | null;
  sasaranIndividu: string | null;
  status: QueueStatus;
  waktuDaftar?: string | null;
}

const statusLabel: Record<QueueStatus, string> = {
  MENUNGGU: "Menunggu",
  DIPANGGIL: "Dipanggil",
  SEDANG_DIPERIKSA: "Sedang Diperiksa",
  SELESAI: "Selesai",
  DILEWATI: "Dilewati",
};

const statusBadgeStyle: Record<QueueStatus, string> = {
  MENUNGGU:
    "border-amber-200 bg-amber-100/80 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300",
  DIPANGGIL:
    "border-blue-200 bg-blue-100/80 text-blue-800 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300 animate-pulse",
  SEDANG_DIPERIKSA:
    "border-purple-200 bg-purple-100/80 text-purple-800 dark:border-purple-800 dark:bg-purple-950 dark:text-purple-300",
  SELESAI:
    "border-emerald-200 bg-emerald-100/80 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  DILEWATI:
    "border-slate-200 bg-slate-100/80 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400",
};

function formatWaktuDaftar(waktuDaftar?: string | null): string {
  if (!waktuDaftar) return "-";
  try {
    const d = new Date(waktuDaftar);
    if (isNaN(d.getTime())) return "-";
    const timeStr = d.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
    });
    return `${timeStr}\u00A0WIB`;
  } catch {
    return "-";
  }
}

function formPath(category: QueueCategory, queueId: string): string {
  const deskSlug = category === "KLUSTER_2" ? "meja-kluster-2" : "meja-kluster-3";
  return `/${deskSlug}/form-skrining?antrean=${encodeURIComponent(queueId)}`;
}

const INITIAL_VISIBLE_COUNT = 8;
const LOAD_MORE_STEP = 8;
const DESK_POLLING_INTERVAL_MS = 5_000;
const DESK_BACKGROUND_INTERVAL_MS = 20_000;
const DESK_MAX_BACKOFF_MS = 30_000;
const DESK_SILENT_ERROR_THRESHOLD = 3;

const deskCache = new Map<QueueCategory, QueueDeskEntry[]>();

export function QueueDeskPanel({
  category,
  syncVersion,
  manualSyncTrigger,
}: Readonly<{ category: QueueCategory; syncVersion?: string; manualSyncTrigger?: number }>) {
  const router = useRouter();
  const cachedQueues = deskCache.get(category);
  const [queues, setQueues] = useState<QueueDeskEntry[]>(() => cachedQueues ?? []);
  const [isLoading, setIsLoading] = useState(() => !cachedQueues);
  const [message, setMessage] = useState<string | null>(null);
  const [pendingQueueId, setPendingQueueId] = useState<string | null>(null);

  // §13.1: Infinite Scroll state & sentinel
  const [visibleCount, setVisibleCount] = useState<number>(INITIAL_VISIBLE_COUNT);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const inFlightRef = useRef(false);
  const isMountedRef = useRef(true);
  const abortControllerRef = useRef<AbortController | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const consecutiveErrorsRef = useRef(0);

  const refresh = useCallback(
    async (options?: { isBackground?: boolean }) => {
      const isBackground = options?.isBackground ?? false;

      if (isBackground && typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }

      if (inFlightRef.current) {
        if (isBackground) {
          return;
        }
        safeAbortController(abortControllerRef.current);
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      inFlightRef.current = true;

      try {
        const response = await fetchClient(`/api/queue/desk/${category}`, {
          cache: "no-store",
          retries: isBackground ? 0 : 1,
          timeoutMs: 10_000,
          signal: controller.signal,
          errorContext: "QueueDeskPanel.refresh",
        });
        if (!response.ok) {
          const errorPayload = await readJsonSafely<{ message?: string; error?: string }>(response);
          throw new Error(
            extractResponseErrorMessage(errorPayload, "Antrean tidak dapat dimuat."),
          );
        }
        const payload = (await response.json()) as QueueDeskEntry[];

        // Deduplikasi berdasarkan ID saat rekonsiliasi data (§13.1)
        const seen = new Set<string>();
        const deduped: QueueDeskEntry[] = [];
        for (const item of payload) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            deduped.push(item);
          }
        }
        deskCache.set(category, deduped);
        consecutiveErrorsRef.current = 0;
        if (isMountedRef.current && !controller.signal.aborted) {
          setQueues(deduped);
          setMessage(null);
        }
      } catch (error) {
        if (!isMountedRef.current || controller.signal.aborted || isAbortError(error)) {
          return;
        }

        consecutiveErrorsRef.current += 1;
        const friendlyMsg = getFriendlyErrorMessage(
          error,
          "Antrean tidak dapat dimuat.",
          "QueueDeskPanel.refresh",
        );

        // Pertahankan daftar antrean terakhir pada gangguan polling sesaat;
        // baru tampilkan peringatan setelah beberapa kali gagal berturut-turut atau saat refresh manual.
        if (!isBackground || consecutiveErrorsRef.current >= DESK_SILENT_ERROR_THRESHOLD) {
          setMessage(friendlyMsg);
        }
      } finally {
        if (abortControllerRef.current === controller) {
          inFlightRef.current = false;
          abortControllerRef.current = null;
        }
        if (isMountedRef.current) {
          setIsLoading(false);
        }
      }
    },
    [category],
  );

  useEffect(() => {
    isMountedRef.current = true;

    const clearPollTimer = () => {
      if (pollTimerRef.current !== null) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };

    const getNextDelay = () => {
      const isHidden = typeof document !== "undefined" && document.hidden;
      if (consecutiveErrorsRef.current > 0) {
        const backoff = Math.min(
          DESK_POLLING_INTERVAL_MS * 2 ** (consecutiveErrorsRef.current - 1),
          DESK_MAX_BACKOFF_MS,
        );
        return isHidden ? Math.max(backoff, DESK_BACKGROUND_INTERVAL_MS) : backoff;
      }
      return isHidden ? DESK_BACKGROUND_INTERVAL_MS : DESK_POLLING_INTERVAL_MS;
    };

    const scheduleNextPoll = () => {
      clearPollTimer();
      if (!isMountedRef.current) return;
      pollTimerRef.current = setTimeout(async () => {
        if (!isMountedRef.current) return;
        await refresh({ isBackground: true });
        if (isMountedRef.current) {
          scheduleNextPoll();
        }
      }, getNextDelay());
    };

    void refresh().then(() => {
      if (isMountedRef.current) {
        scheduleNextPoll();
      }
    });

    const handleVisibilityChange = () => {
      if (!isMountedRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        consecutiveErrorsRef.current = 0;
        clearPollTimer();
        void refresh({ isBackground: true }).then(() => {
          if (isMountedRef.current) {
            scheduleNextPoll();
          }
        });
      } else {
        scheduleNextPoll();
      }
    };

    const handleOnline = () => {
      if (!isMountedRef.current) return;
      consecutiveErrorsRef.current = 0;
      clearPollTimer();
      void refresh({ isBackground: true }).then(() => {
        if (isMountedRef.current) {
          scheduleNextPoll();
        }
      });
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);

    return () => {
      isMountedRef.current = false;
      clearPollTimer();
      safeAbortController(abortControllerRef.current);
      abortControllerRef.current = null;
      inFlightRef.current = false;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
    };
  }, [refresh]);

  // Real-time synchronization trigger whenever syncVersion updates (§8.1, §8.2)
  const lastSyncVersionRef = useRef<string | undefined>(syncVersion);
  useEffect(() => {
    if (syncVersion && lastSyncVersionRef.current !== syncVersion) {
      lastSyncVersionRef.current = syncVersion;
      void refresh();
    }
  }, [syncVersion, refresh]);

  // Efek sinkronisasi manual saat tombol refresh header diklik
  useEffect(() => {
    if (manualSyncTrigger !== undefined && manualSyncTrigger > 0) {
      void refresh();
    }
  }, [manualSyncTrigger, refresh]);

  // §13.1: Infinite Scroll IntersectionObserver
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry?.isIntersecting && queues.length > visibleCount) {
          setVisibleCount((prev) => Math.min(prev + LOAD_MORE_STEP, queues.length));
        }
      },
      { rootMargin: "150px", threshold: 0 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [queues.length, visibleCount]);

  // §5.5 & §6.1: Cek apakah terdapat sesi skrining aktif (DIPANGGIL atau SEDANG_DIPERIKSA)
  const hasActiveScreening = queues.some(
    (q) => q.status === "DIPANGGIL" || q.status === "SEDANG_DIPERIKSA",
  );

  // Aturan Antrean Berurutan: Hanya kartu teratas (antrean MENUNGGU pertama) yang aktif dipanggil
  const firstWaitingQueue = queues.find((q) => q.status === "MENUNGGU");

  /**
   * Alur Integrasi Panggil Warga (§2.5.6, §6.1):
   * 1. Memproses perubahan status antrean menjadi DIPANGGIL di backend dan mentrigger pemanggilan terpusat ke Meja Pendaftaran.
   * 2. Membuka Form Skrining hanya setelah perubahan status berhasil.
   */
  async function callQueue(queue: QueueDeskEntry) {
    setPendingQueueId(queue.id);
    setMessage(null);

    try {
      // Ubah status antrean di backend dan trigger event panggilan terpusat (§2.5.6, §6.1)
      const response = await fetchClient(`/api/queue/${queue.id}/call`, {
        body: JSON.stringify({ category }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
        errorContext: "QueueDeskPanel.callQueue",
      });
      if (!response.ok) {
        const payload = await readJsonSafely<{ message?: string; error?: string }>(response);
        throw new Error(extractResponseErrorMessage(payload, "Antrean tidak dapat dipanggil."));
      }

      // Jeda transisi aman (1.2 detik) agar audio panggilan antrean di perangkat lokal
      // sempat berbunyi secara mulus sebelum layar berpindah ke form pemeriksaan
      await new Promise((resolve) => setTimeout(resolve, 1200));

      // 3. Buka Form Skrining setelah status berhasil menjadi DIPANGGIL (§2.5.6 butir 4, §6.1 butir 3)
      router.push(formPath(category, queue.id));
    } catch (error) {
      setMessage(
        getFriendlyErrorMessage(error, "Antrean tidak dapat dipanggil.", "QueueDeskPanel.callQueue"),
      );
      await refresh();
    } finally {
      setPendingQueueId(null);
    }
  }

  const visibleQueues = queues.slice(0, visibleCount);
  const hasMore = queues.length > visibleCount;

  return (
    <section
      aria-labelledby="queue-desk-heading"
      style={revealStyle(OP_REVEAL_DELAY.controls)}
      className="op-reveal space-y-4 rounded-2xl border border-border/70 bg-card p-3.5 sm:p-5 shadow-sm"
    >
      {/* ─── Header Panel ─── */}
      <div className="border-b border-border/60 pb-3">
        <h2 id="queue-desk-heading" className="text-base font-bold text-foreground">
          Antrean Hari Ini
        </h2>
      </div>

      {message ? (
        <p
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive"
        >
          {message}
        </p>
      ) : null}

      {isLoading && queues.length === 0 ? (
        <OperationalCardSkeleton
          count={4}
          bodyRows={3}
          showFooter={true}
          baseDelayMs={20}
          gridClassName="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
        />
      ) : null}

      {!isLoading && queues.length === 0 ? (
        <p
          style={revealStyle(40)}
          className="op-reveal rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground"
        >
          Belum ada antrean terkonfirmasi hari ini.
        </p>
      ) : null}

      {/* ─── §13.2: Responsive Grid Card (4 kolom desktop, 2 kolom tablet/mobile) ─── */}
      {visibleQueues.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {visibleQueues.map((queue, idx) => {
            // Aturan Antrean Berurutan: Hanya kartu antrean MENUNGGU pertama yang aktif dipanggil.
            // Kartu berikutnya otomatis disabled sampai antrean pertama diproses/dilewati.
            const isFirstWaiting = queue.id === firstWaitingQueue?.id;
            const isCallDisabled = Boolean(pendingQueueId) || hasActiveScreening || !isFirstWaiting;

            return (
              <article
                key={queue.id}
                id={`queue-card-${queue.id}`}
                style={cardStaggerStyle(idx, { baseDelayMs: 30, stepMs: 35, maxDelayMs: 245, batchSize: 8 })}
                className="op-reveal group relative flex flex-col justify-between rounded-2xl border border-border/80 bg-background p-3.5 sm:p-4 shadow-xs transition-[box-shadow,transform,border-color,background-color] duration-300 ease-in-out hover:z-20 hover:border-emerald-500/40 hover:shadow-[0_0_0_2px_rgba(34,197,94,0.30),0_8px_32px_rgba(34,197,94,0.15)] hover:-translate-y-1 h-full"
              >
                {/* ─── CARD HEADER: Field 1 (nomor_antrean) & Field 2 (nama) (§4.2 & §14.1) ─── */}
                <div className="flex items-start justify-between gap-2 border-b border-border/50 pb-2.5 min-h-[58px] sm:min-h-[62px]">
                  <div className="min-w-0 flex-1">
                    {/* Field 1: nomor_antrean pojok kiri atas */}
                    <span className="text-xs font-bold uppercase tracking-wider text-primary">
                      {queue.receiptNumber}
                    </span>
                    {/* Field 2: Nama tengah atas, font lebih tebal, tanpa pemotongan titik-titik */}
                    <h3
                      className="mt-0.5 text-xs sm:text-sm font-bold text-foreground leading-snug break-words whitespace-normal"
                      title={queue.residentName ?? "Warga"}
                    >
                      {queue.residentName ?? "Warga"}
                    </h3>
                  </div>
                </div>

                {/* ─── CARD BODY: Field 3, 4, 5 (§4.2 & §14.1) ─── */}
                <div className="my-2.5 sm:my-3 flex-1 flex flex-col justify-center space-y-2 text-xs">
                  {/* Field 3: waktu_daftar */}
                  <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                    <span className="text-muted-foreground whitespace-nowrap text-[11px] sm:text-xs">
                      Waktu Daftar
                    </span>
                    <span className="font-medium text-foreground text-right text-[11px] sm:text-xs tabular-nums whitespace-nowrap">
                      {formatWaktuDaftar(queue.waktuDaftar)}
                    </span>
                  </div>

                  {/* Field 4: sasaran_saat_daftar (snapshot mati saat daftar, §4.3) */}
                  <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                    <span className="text-muted-foreground whitespace-nowrap text-[11px] sm:text-xs">
                      Sasaran
                    </span>
                    <span
                      className="font-medium text-foreground text-right text-[11px] sm:text-xs break-words max-w-[65%]"
                      title={queue.sasaranIndividu ?? "-"}
                    >
                      {queue.sasaranIndividu ?? "-"}
                    </span>
                  </div>

                  {/* Field 5: status_antrean */}
                  <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                    <span className="text-muted-foreground whitespace-nowrap text-[11px] sm:text-xs">
                      Status
                    </span>
                    <span
                      className={`inline-flex items-center rounded-md border px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold shrink-0 ${statusBadgeStyle[queue.status]}`}
                    >
                      {statusLabel[queue.status]}
                    </span>
                  </div>
                </div>

                {/* ─── CARD FOOTER: Action Buttons pojok kanan bawah (§16.1, §16.2) ─── */}
                <div className="flex items-center justify-end pt-2 border-t border-border/50 h-[44px] shrink-0">
                  {queue.status === "MENUNGGU" && (
                    <div className={`relative group/tooltip ${isCallDisabled ? "cursor-not-allowed" : ""}`}>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        id={`btn-call-${queue.id}`}
                        disabled={isCallDisabled}
                        isLoading={pendingQueueId === queue.id}
                        loadingLabelClassName="hidden"
                        onClick={() => void callQueue(queue)}
                        aria-label={pendingQueueId === queue.id ? "Memanggil…" : "Panggil Warga"}
                        className={cn(
                          "inline-flex items-center justify-center rounded-lg border-primary/40 text-primary hover:bg-primary/10 hover:border-primary transition-all duration-300 ease-in-out hover:scale-105 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed shrink-0 gap-0",
                          pendingQueueId === queue.id
                            ? "h-8 w-8 sm:h-9 sm:w-9 p-0"
                            : "h-8 w-8 sm:h-9 sm:w-9 p-0"
                        )}
                      >
                        {pendingQueueId !== queue.id && (
                          <PhoneCall className="h-4 w-4 stroke-[1.75]" />
                        )}
                        <span className="sr-only">Panggil Warga</span>
                      </Button>

                      {/* Tooltip Hover/Touch (§5.5, §16.1, _Global/03.md §4.3) */}
                      {hasActiveScreening ? (
                        <div
                          role="tooltip"
                          className="pointer-events-none absolute bottom-full right-0 mb-2 hidden group-hover/tooltip:block z-50 w-64 max-w-[calc(100vw-2rem)] whitespace-normal rounded-md bg-foreground px-2.5 py-1.5 text-xs text-background shadow-md animate-in fade-in leading-snug"
                        >
                          Selesaikan atau lewati form skrining saat ini untuk memanggil warga selanjutnya
                        </div>
                      ) : !isFirstWaiting ? (
                        <div
                          role="tooltip"
                          className="pointer-events-none absolute bottom-full right-0 mb-2 hidden group-hover/tooltip:block z-50 w-64 max-w-[calc(100vw-2rem)] whitespace-normal rounded-md bg-foreground px-2.5 py-1.5 text-xs text-background shadow-md animate-in fade-in leading-snug"
                        >
                          Panggilan antrean harus berurutan. Panggil antrean sebelumnya terlebih dahulu
                        </div>
                      ) : pendingQueueId === queue.id ? null : (
                        <div
                          role="tooltip"
                          className="pointer-events-none absolute bottom-full right-0 mb-2 hidden group-hover/tooltip:block z-50 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs text-background shadow-md animate-in fade-in"
                        >
                          Panggil Warga
                        </div>
                      )}
                    </div>
                  )}

                  {(queue.status === "DIPANGGIL" || queue.status === "SEDANG_DIPERIKSA") && (
                    <div className="relative group/tooltip">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        id={`btn-continue-${queue.id}`}
                        onClick={() => router.push(formPath(category, queue.id))}
                        aria-label="Lanjutkan Skrining"
                        className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center p-0 rounded-lg border-primary/40 text-primary hover:bg-primary/10 hover:border-primary transition-all duration-300 ease-in-out hover:scale-105 active:scale-95 shrink-0"
                      >
                        <Play className="h-4 w-4 stroke-[1.75]" />
                        <span className="sr-only">
                          Lanjutkan Skrining
                        </span>
                      </Button>
                      <div
                        role="tooltip"
                        className="pointer-events-none absolute bottom-full right-0 mb-2 hidden group-hover/tooltip:block z-50 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs text-background shadow-md animate-in fade-in"
                      >
                        Lanjutkan Skrining
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ─── §13.1: Sentinel Infinite Scroll ─── */}
      <div ref={sentinelRef} className="h-2 w-full" aria-hidden="true" />

      {hasMore && (
        <div className="flex items-center justify-center py-2">
          <span className="text-xs text-muted-foreground animate-pulse">
            Memuat antrean selanjutnya…
          </span>
        </div>
      )}
    </section>
  );
}