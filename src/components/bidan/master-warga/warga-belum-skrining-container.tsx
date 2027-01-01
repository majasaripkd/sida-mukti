'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { FileDown, UserX } from 'lucide-react';
import type { BidanDashboardSnapshot } from '@/server/bidan-dashboard';
import { fetchClient, isAbortError, safeAbortController } from '@/lib/fetch-client';
import { MenuPage } from '@/components/menu-page';
import { MenuHeaderCard } from '@/components/ui/menu-header-card';
import { Button } from '@/components/ui/button';
import { useRegisterHeaderSync } from '@/components/header-sync-provider';
import { BidanUnscreenedCitizens } from '@/components/bidan/dashboard/bidan-unscreened-citizens';
import { cn } from '@/lib/utils';
import {
  POLLING_INTERVAL_MS,
  BACKGROUND_POLLING_INTERVAL_MS,
  MAX_ACCEPTABLE_DELAY_MS,
  INITIAL_BACKOFF_MS,
  MAX_BACKOFF_MS,
  BACKOFF_MULTIPLIER,
} from '@/components/bidan/dashboard/bidan-dashboard-container';

interface WargaBelumSkriningContainerProps {
  initialSnapshot: BidanDashboardSnapshot;
}

/**
 * Container khusus submenu "Warga Belum Skrining" di bawah menu Master Warga.
 * Membungkus komponen `BidanUnscreenedCitizens` dengan sinkronisasi real-time
 * (polling `/api/bidan/dashboard`, kontrol sinkronisasi manual, indikator online/offline,
 * serta rekonsiliasi `version`).
 */
export function WargaBelumSkriningContainer({
  initialSnapshot,
}: Readonly<WargaBelumSkriningContainerProps>) {
  const [snapshot, setSnapshot] = useState<BidanDashboardSnapshot>(initialSnapshot);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>('');
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);

  const lastVersionRef = useRef<number>(Number(initialSnapshot.version) || 0);
  const retryCountRef = useRef<number>(0);
  const backoffDelayRef = useRef<number>(INITIAL_BACKOFF_MS);
  const timeoutIdRef = useRef<NodeJS.Timeout | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef<boolean>(true);

  const fetchLatestSnapshot = useCallback(async (isBackground = false) => {
    if (isBackground && typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (isMountedRef.current) {
        setIsOnline(false);
      }
      return;
    }

    safeAbortController(abortControllerRef.current);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      setIsSyncing(true);
      const res = await fetchClient('/api/bidan/dashboard', {
        cache: 'no-store',
        retries: isBackground ? 0 : 1,
        timeoutMs: MAX_ACCEPTABLE_DELAY_MS,
        signal: controller.signal,
        errorContext: 'WargaBelumSkrining.fetchSnapshot',
      });

      if (!res.ok) {
        throw new Error(`Sync error with status ${res.status}`);
      }

      const data: BidanDashboardSnapshot = await res.json();
      if (!isMountedRef.current || controller.signal.aborted) {
        return;
      }

      // Rekonsiliasi state berdasarkan penanda urutan/version numerik
      const incomingVersion = Number(data?.version) || 0;
      if (data && incomingVersion > lastVersionRef.current) {
        lastVersionRef.current = incomingVersion;
        setSnapshot(data);
      }

      setIsOnline(true);
      retryCountRef.current = 0;
      backoffDelayRef.current = INITIAL_BACKOFF_MS;

      setLastSyncTime(
        new Date().toLocaleTimeString('id-ID', {
          timeZone: 'Asia/Jakarta',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    } catch (err: unknown) {
      if (!isMountedRef.current || controller.signal.aborted || isAbortError(err)) {
        return;
      }

      setIsOnline(false);
      retryCountRef.current += 1;
      backoffDelayRef.current = Math.min(
        backoffDelayRef.current * BACKOFF_MULTIPLIER,
        MAX_BACKOFF_MS
      );
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      if (isMountedRef.current) {
        setIsSyncing(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);

    setLastSyncTime(
      new Date().toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    );

    const getNextDelay = () => {
      const baseDelay =
        retryCountRef.current > 0 ? backoffDelayRef.current : POLLING_INTERVAL_MS;
      const isHidden = typeof document !== 'undefined' && document.hidden;
      return isHidden ? Math.max(baseDelay, BACKGROUND_POLLING_INTERVAL_MS) : baseDelay;
    };

    const scheduleNextPoll = (delay: number) => {
      if (timeoutIdRef.current) clearTimeout(timeoutIdRef.current);
      timeoutIdRef.current = setTimeout(async () => {
        if (!isMountedRef.current) return;
        await fetchLatestSnapshot(true);
        if (!isMountedRef.current) return;
        scheduleNextPoll(getNextDelay());
      }, delay);
    };

    scheduleNextPoll(getNextDelay());

    const handleOnline = () => {
      if (!isMountedRef.current) return;
      setIsOnline(true);
      retryCountRef.current = 0;
      backoffDelayRef.current = INITIAL_BACKOFF_MS;
      void fetchLatestSnapshot(true).then(() => {
        if (isMountedRef.current) scheduleNextPoll(getNextDelay());
      });
    };

    const handleOffline = () => {
      if (!isMountedRef.current) return;
      setIsOnline(false);
    };

    const handleVisibilityChange = () => {
      if (!isMountedRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        retryCountRef.current = 0;
        backoffDelayRef.current = INITIAL_BACKOFF_MS;
        void fetchLatestSnapshot(true).then(() => {
          if (isMountedRef.current) scheduleNextPoll(getNextDelay());
        });
      } else {
        scheduleNextPoll(getNextDelay());
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isMountedRef.current = false;
      if (timeoutIdRef.current) clearTimeout(timeoutIdRef.current);
      safeAbortController(abortControllerRef.current);
      abortControllerRef.current = null;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [fetchLatestSnapshot]);

  const handleManualSync = () => {
    retryCountRef.current = 0;
    backoffDelayRef.current = INITIAL_BACKOFF_MS;
    void fetchLatestSnapshot(false);
  };

  const connectionText = isOnline
    ? 'Tersinkron dengan state backend terbaru secara real-time.'
    : 'Terputus — Menyambungkan ulang...';

  useRegisterHeaderSync({
    buttonId: 'btn-manual-sync-warga-belum-skrining',
    connectionText,
    isLoading: isSyncing,
    isOnline,
    lastSyncTime,
    onRefresh: handleManualSync,
  });

  const totalBelumSkrining = snapshot.daftarWargaBelumSkrining.length;
  const formattedTotalBelumSkrining = totalBelumSkrining.toLocaleString('id-ID');
  const isExportDisabled = totalBelumSkrining === 0;

  const totalBadge = (
    <span
      data-testid="badge-total-warga-belum-skrining"
      className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 tabular-nums whitespace-nowrap"
    >
      {formattedTotalBelumSkrining} warga
    </span>
  );

  const exportAction = (
    <div
      id="ekspor-pdf-wrapper"
      data-testid="pemicu-ekspor-pdf-root"
      title={
        isExportDisabled
          ? 'Tidak ada warga belum skrining untuk diekspor'
          : undefined
      }
      className="w-full sm:w-auto shrink-0"
    >
      <Button
        type="button"
        variant="default"
        size="sm"
        disabled={isExportDisabled}
        onClick={() => setIsExportModalOpen(true)}
        className={cn(
          'flex items-center justify-center gap-2 font-medium shadow-sm transition-all h-9 w-full sm:w-auto rounded-lg px-3.5 text-xs sm:text-xs whitespace-nowrap',
          isExportDisabled ? 'cursor-not-allowed' : 'cursor-pointer',
        )}
        data-testid="tombol-ekspor-pdf"
        aria-haspopup="dialog"
        aria-expanded={isExportModalOpen}
      >
        <FileDown className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Ekspor PDF</span>
      </Button>
    </div>
  );

  return (
    <MenuPage title="Warga Belum Skrining">
      <div className="space-y-5 pb-8">
        <MenuHeaderCard
          icon={UserX}
          title="Warga Belum Skrining"
          titleBadge={totalBadge}
          description="Pantau daftar warga yang belum memiliki riwayat skrining dalam 1 tahun terakhir."
          actions={exportAction}
        />
        <BidanUnscreenedCitizens
          daftarWarga={snapshot.daftarWargaBelumSkrining}
          daftarRw={snapshot.daftarRw}
          wilayahOptions={snapshot.wilayahOptions}
          namaBidan={snapshot.namaBidan}
          isExportModalOpen={isExportModalOpen}
          onExportModalOpenChange={setIsExportModalOpen}
          hideExportButton
        />
      </div>
    </MenuPage>
  );
}
