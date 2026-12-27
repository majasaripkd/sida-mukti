"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type PublicDisplayAudioStatusSummary } from "@/types/queue";
import {
  getFriendlyErrorMessage,
  isAbortError,
  isNetworkError,
  NetworkRequestError,
  RequestTimeoutError,
  safeAbortController,
} from "@/lib/fetch-client";

/**
 * Explicit HTTP-polling contract:
 * - normal interval: 2 seconds (responsif untuk antrean dan hemat daya CPU server);
 * - maximum acceptable stale/response delay: 15 seconds (toleran untuk jaringan lambat);
 * - reconnecting threshold: 2 consecutive failures (cegah kedip pada gangguan sesaat);
 * - exponential backoff: 1s, 2s, 4s, capped at 6s untuk pemulihan cepat.
 *
 * A successful response is always a full backend snapshot, not a client-side
 * patch. This is the reconciliation mechanism after reconnect and retries.
 */
export const QUEUE_HTTP_POLLING_POLICY = {
  intervalMs: 2_000,
  maximumAcceptableDelayMs: 15_000,
  reconnectingFailureThreshold: 2,
  retry: {
    backoffMultiplier: 2,
    initialDelayMs: 1_000,
    maximumDelayMs: 6_000,
    maximumRetryAttempts: 4
  }
} as const;

/**
 * Interval polling saat tab berada di latar belakang (background / document.hidden).
 * Diperlambat ke 20 detik (rentang 15–30 detik) untuk menghemat koneksi PostgreSQL Neon.
 */
export const BACKGROUND_POLLING_INTERVAL_MS = 20_000;

interface VersionedSnapshot {
  version: string;
}

interface UseVersionedPollingOptions<T extends VersionedSnapshot> {
  enabled: boolean;
  fetchSnapshot: (signal: AbortSignal) => Promise<T>;
  isTerminalError?: (error: unknown) => boolean;
  onTerminalError?: (error: unknown) => void;
  cacheKey?: string;
  intervalMs?: number;
}

export interface VersionedPollingState<T> {
  data: T | null;
  error: Error | null;
  isLoading: boolean;
  isOnline: boolean;
  isReconnecting: boolean;
  refresh: () => void;
  lastSyncTime?: string;
}

function toError(error: unknown): Error {
  if (isNetworkError(error)) {
    const msg = getFriendlyErrorMessage(
      error,
      "Sinkronisasi data terputus.",
      "useVersionedPolling",
    );
    return new NetworkRequestError(msg, error);
  }
  return error instanceof Error ? error : new Error("Sinkronisasi data gagal.");
}

function isNewerVersion(candidate: string, current: string | null): boolean {
  if (current === null) {
    return true;
  }

  try {
    return BigInt(candidate) > BigInt(current);
  } catch {
    // A malformed version must never replace an already reconciled state.
    return false;
  }
}

interface CacheEntry<T> {
  data: T;
  version: string;
  timestamp: number;
}

const snapshotCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

export function useVersionedPolling<T extends VersionedSnapshot>({
  enabled,
  fetchSnapshot,
  isTerminalError,
  onTerminalError,
  cacheKey,
  intervalMs
}: UseVersionedPollingOptions<T>): VersionedPollingState<T> {
  const cached = cacheKey ? (snapshotCache.get(cacheKey) as CacheEntry<T> | undefined) : undefined;

  const [data, setData] = useState<T | null>(() => cached?.data ?? null);
  const [error, setError] = useState<Error | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => enabled && !cached);
  const [isOnline, setIsOnline] = useState(true);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>("");

  const enabledRef = useRef(enabled);
  const fetchSnapshotRef = useRef(fetchSnapshot);
  const isTerminalErrorRef = useRef(isTerminalError);
  const onTerminalErrorRef = useRef(onTerminalError);
  const cacheKeyRef = useRef(cacheKey);
  const intervalMsRef = useRef(intervalMs ?? QUEUE_HTTP_POLLING_POLICY.intervalMs);

  const appliedVersionRef = useRef<string | null>(cached?.version ?? null);
  const dataRef = useRef<T | null>(cached?.data ?? null);
  dataRef.current = data;

  const retryAttemptRef = useRef(0);
  const inFlightRef = useRef(false);
  const isMountedRef = useRef(true);
  const isReconnectingRef = useRef(isReconnecting);
  isReconnectingRef.current = isReconnecting;
  const timerRef = useRef<number | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const pollRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    enabledRef.current = enabled;
    fetchSnapshotRef.current = fetchSnapshot;
    isTerminalErrorRef.current = isTerminalError;
    onTerminalErrorRef.current = onTerminalError;
    cacheKeyRef.current = cacheKey;
    intervalMsRef.current = intervalMs ?? QUEUE_HTTP_POLLING_POLICY.intervalMs;
  }, [enabled, fetchSnapshot, isTerminalError, onTerminalError, cacheKey, intervalMs]);

  const clearScheduledPoll = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const schedulePoll = useCallback(
    (delay: number) => {
      clearScheduledPoll();

      if (!enabledRef.current) {
        return;
      }

      // Perlambat interval jika tab berada di latar belakang (document.hidden)
      const effectiveDelay =
        typeof document !== "undefined" && document.hidden
          ? Math.max(delay, BACKGROUND_POLLING_INTERVAL_MS)
          : delay;

      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        pollRef.current();
      }, effectiveDelay);
    },
    [clearScheduledPoll]
  );

  useEffect(() => {
    pollRef.current = () => {
      if (!enabledRef.current || inFlightRef.current) {
        return;
      }

      // Saat browser offline, tunda request ke jaringan dan tunggu event 'online' atau pengecekan berkala
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setIsOnline(false);
        setIsLoading(false);
        setIsReconnecting(dataRef.current !== null);
        const isBackgroundOffline = typeof document !== "undefined" && document.hidden;
        schedulePoll(
          isBackgroundOffline
            ? BACKGROUND_POLLING_INTERVAL_MS
            : QUEUE_HTTP_POLLING_POLICY.retry.maximumDelayMs,
        );
        return;
      }

      inFlightRef.current = true;
      const controller = new AbortController();
      controllerRef.current = controller;
      let didTimeOut = false;
      const deadlineTimer = window.setTimeout(() => {
        didTimeOut = true;
        safeAbortController(controller);
      }, QUEUE_HTTP_POLLING_POLICY.maximumAcceptableDelayMs);

      const doFetch = async (): Promise<T> => {
        const key = cacheKeyRef.current;
        if (key && inFlightRequests.has(key)) {
          return (await inFlightRequests.get(key)) as T;
        }

        const promise = fetchSnapshotRef.current(controller.signal);
        if (key) {
          inFlightRequests.set(key, promise);
          promise
            .finally(() => {
              if (inFlightRequests.get(key) === promise) {
                inFlightRequests.delete(key);
              }
            })
            .catch(() => {
              // Silently ignore rejections on the finally chain so it doesn't trigger unhandledrejection
            });
        }
        return await promise;
      };

      void doFetch()
        .then((snapshot) => {
          const key = cacheKeyRef.current;
          if (key) {
            snapshotCache.set(key, {
              data: snapshot,
              version: snapshot.version,
              timestamp: Date.now()
            });
          }

          if (!isMountedRef.current || !enabledRef.current || controller.signal.aborted) {
            return;
          }

          const isVersionNewer = isNewerVersion(snapshot.version, appliedVersionRef.current);
          const currentAudioMaster = (dataRef.current as { isAudioMasterEnabled?: boolean } | null)?.isAudioMasterEnabled;
          const nextAudioMaster = (snapshot as { isAudioMasterEnabled?: boolean }).isAudioMasterEnabled;
          const isAudioMasterChanged = nextAudioMaster !== undefined && currentAudioMaster !== nextAudioMaster;
          const currentTvAudio = (dataRef.current as { isTvAudioEnabled?: boolean } | null)?.isTvAudioEnabled;
          const nextTvAudio = (snapshot as { isTvAudioEnabled?: boolean }).isTvAudioEnabled;
          const isTvAudioChanged = nextTvAudio !== undefined && currentTvAudio !== nextTvAudio;
          const currentDisplayAudio = (
            dataRef.current as { publicDisplayAudioStatus?: PublicDisplayAudioStatusSummary } | null
          )?.publicDisplayAudioStatus;
          const nextDisplayAudio = (
            snapshot as { publicDisplayAudioStatus?: PublicDisplayAudioStatusSummary }
          ).publicDisplayAudioStatus;
          const isPublicDisplayAudioStatusChanged =
            nextDisplayAudio !== undefined &&
            (currentDisplayAudio?.connectedCount !== nextDisplayAudio.connectedCount ||
              currentDisplayAudio?.readyCount !== nextDisplayAudio.readyCount ||
              currentDisplayAudio?.blockedCount !== nextDisplayAudio.blockedCount ||
              currentDisplayAudio?.unknownCount !== nextDisplayAudio.unknownCount);

          if (
            isVersionNewer ||
            isAudioMasterChanged ||
            isTvAudioChanged ||
            isPublicDisplayAudioStatusChanged
          ) {
            appliedVersionRef.current = snapshot.version;
            setData(snapshot);
            dataRef.current = snapshot;
          }

          retryAttemptRef.current = 0;
          setIsOnline(true);
          setError(null);
          setIsLoading(false);
          setIsReconnecting(false);
          setLastSyncTime(
            new Date().toLocaleTimeString("id-ID", {
              timeZone: "Asia/Jakarta",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit"
            })
          );
          const isBackground = typeof document !== "undefined" && document.hidden;
          const nextInterval = isBackground
            ? BACKGROUND_POLLING_INTERVAL_MS
            : intervalMsRef.current;
          schedulePoll(nextInterval);
        })
        .catch((caughtError: unknown) => {
          if (
            !isMountedRef.current ||
            !enabledRef.current ||
            ((controller.signal.aborted || isAbortError(caughtError)) && !didTimeOut)
          ) {
            return;
          }

          const effectiveError =
            didTimeOut && isAbortError(caughtError)
              ? new RequestTimeoutError(undefined, caughtError)
              : caughtError;

          const nextError = toError(effectiveError);
          setError(nextError);

          if (isTerminalErrorRef.current?.(effectiveError)) {
            retryAttemptRef.current = 0;
            setIsLoading(false);
            setIsReconnecting(false);
            onTerminalErrorRef.current?.(effectiveError);
            return;
          }

          retryAttemptRef.current += 1;
          const retryAttempt = retryAttemptRef.current;

          if (retryAttempt >= QUEUE_HTTP_POLLING_POLICY.reconnectingFailureThreshold) {
            setIsLoading(false);
            setIsReconnecting(true);
          } else if (dataRef.current !== null) {
            setIsLoading(false);
          }

          const cappedAttempt = Math.min(
            retryAttempt,
            QUEUE_HTTP_POLLING_POLICY.retry.maximumRetryAttempts
          );
          const delay = Math.min(
            QUEUE_HTTP_POLLING_POLICY.retry.initialDelayMs *
              QUEUE_HTTP_POLLING_POLICY.retry.backoffMultiplier ** (cappedAttempt - 1),
            QUEUE_HTTP_POLLING_POLICY.retry.maximumDelayMs
          );
          schedulePoll(delay);
        })
        .finally(() => {
          window.clearTimeout(deadlineTimer);
          if (controllerRef.current === controller) {
            inFlightRef.current = false;
            controllerRef.current = null;
          }
        });
    };
  }, [schedulePoll]);

  const refresh = useCallback(() => {
    clearScheduledPoll();
    const key = cacheKeyRef.current;
    if (key) {
      inFlightRequests.delete(key);
    }
    if (controllerRef.current) {
      safeAbortController(controllerRef.current);
      controllerRef.current = null;
    }
    inFlightRef.current = false;
    retryAttemptRef.current = 0;
    if (dataRef.current === null && !isReconnectingRef.current) {
      setIsLoading(true);
    }
    pollRef.current();
  }, [clearScheduledPoll]);

  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    isMountedRef.current = true;

    if (!enabled) {
      clearScheduledPoll();
      if (controllerRef.current) {
        safeAbortController(controllerRef.current);
        controllerRef.current = null;
      }
      inFlightRef.current = false;
      retryAttemptRef.current = 0;
      setIsLoading(false);
      setIsReconnecting(false);
      return;
    }

    setIsOnline(navigator.onLine);
    setIsLoading(dataRef.current === null);
    setLastSyncTime(
      new Date().toLocaleTimeString("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      })
    );
    pollRef.current();

    const handleOnline = () => {
      setIsOnline(true);
      setIsReconnecting(true);
      try {
        refreshRef.current();
      } catch (error) {
        if (!isAbortError(error)) {
          throw error;
        }
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
      // Jangan clearScheduledPoll() agar polling tetap mencoba reconnect secara berkala
      setIsReconnecting(dataRef.current !== null);
    };
    const handleVisibilityChange = () => {
      try {
        if (typeof document !== "undefined" && document.visibilityState === "visible") {
          // Tab kembali aktif: picu sinkronisasi data instan (immediate refetch 0 ms)
          refreshRef.current();
        } else if (typeof document !== "undefined" && document.hidden) {
          // Tab tidak aktif / jendela diminimalkan: perlambat interval polling (15–30 detik)
          clearScheduledPoll();
          schedulePoll(BACKGROUND_POLLING_INTERVAL_MS);
        }
      } catch (error) {
        if (!isAbortError(error)) {
          throw error;
        }
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isMountedRef.current = false;
      clearScheduledPoll();
      const key = cacheKeyRef.current;
      if (key) {
        inFlightRequests.delete(key);
      }
      if (controllerRef.current) {
        safeAbortController(controllerRef.current);
        controllerRef.current = null;
      }
      inFlightRef.current = false;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [clearScheduledPoll, enabled, schedulePoll]);

  return { data, error, isLoading, isOnline, isReconnecting, refresh, lastSyncTime };
}
