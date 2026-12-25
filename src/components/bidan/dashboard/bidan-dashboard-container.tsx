'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type {
  BidanDashboardRingkasanSekunder,
  BidanDashboardSnapshot,
} from '@/server/bidan-dashboard';
import { fetchClient, isAbortError, safeAbortController } from '@/lib/fetch-client';
import { MenuPage } from '@/components/menu-page';
import { useRegisterHeaderSync } from '@/components/header-sync-provider';
import { BidanStatCards } from './bidan-stat-cards';
import { BidanChartsSection } from './bidan-charts-section';
import { BidanInfoCardsSection } from './bidan-info-cards-section';

interface BidanDashboardContainerProps {
  initialSnapshot: BidanDashboardSnapshot;
  initialRingkasanSekunder?: BidanDashboardRingkasanSekunder;
}

// ─── Konstanta Real-Time HTTP Polling (_Global/01.md §1.2 & _Spesifik/Bidan_Dashboard.md §13) ───
export const POLLING_INTERVAL_MS = 6000;
export const SECONDARY_POLLING_INTERVAL_MS = 60000;
export const BACKGROUND_POLLING_INTERVAL_MS = 20000;
export const MAX_ACCEPTABLE_DELAY_MS = 15000;
export const MAX_RETRY_COUNT = 3;
export const INITIAL_BACKOFF_MS = 1000;
export const MAX_BACKOFF_MS = 30000;
export const BACKOFF_MULTIPLIER = 1.5;

export function BidanDashboardContainer({
  initialSnapshot,
  initialRingkasanSekunder
}: Readonly<BidanDashboardContainerProps>) {
  const [snapshot, setSnapshot] = useState<BidanDashboardSnapshot>(initialSnapshot);
  const [ringkasanSekunder, setRingkasanSekunder] =
    useState<BidanDashboardRingkasanSekunder | null>(initialRingkasanSekunder ?? null);
  const [isLoadingSekunder, setIsLoadingSekunder] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>('');

  // Penanda urutan/version untuk mengabaikan event/data yang lebih lama dari state aktif (§1.2 & §13)
  const lastVersionRef = useRef<number>(Number(initialSnapshot.version) || 0);

  // Status retry dan exponential backoff untuk HTTP Polling (§1.2)
  const retryCountRef = useRef<number>(0);
  const backoffDelayRef = useRef<number>(INITIAL_BACKOFF_MS);
  const timeoutIdRef = useRef<NodeJS.Timeout | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const secondaryAbortControllerRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef<boolean>(true);

  const fetchRingkasanSekunder = useCallback(async (isBackground = false) => {
    if (isBackground && typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }

    safeAbortController(secondaryAbortControllerRef.current);
    const controller = new AbortController();
    secondaryAbortControllerRef.current = controller;

    try {
      if (!isBackground && isMountedRef.current) {
        setIsLoadingSekunder(true);
      }

      const res = await fetchClient('/api/bidan/dashboard/ringkasan-sekunder', {
        cache: 'no-store',
        retries: isBackground ? 0 : 1,
        timeoutMs: MAX_ACCEPTABLE_DELAY_MS,
        signal: controller.signal,
        errorContext: 'BidanDashboard.fetchRingkasanSekunder'
      });

      if (!res.ok) {
        throw new Error(`Secondary summary error with status ${res.status}`);
      }

      const data: BidanDashboardRingkasanSekunder = await res.json();
      if (!isMountedRef.current || controller.signal.aborted) {
        return;
      }

      if (data && Array.isArray(data.jadwalTerdekat) && Array.isArray(data.aktivitasTerbaru)) {
        setRingkasanSekunder(data);
      }
    } catch (err: unknown) {
      if (!isMountedRef.current || controller.signal.aborted || isAbortError(err)) {
        return;
      }
      // Kegagalan ringkasan sekunder tidak mengganggu snapshot utama dashboard
    } finally {
      if (secondaryAbortControllerRef.current === controller) {
        secondaryAbortControllerRef.current = null;
      }
      if (isMountedRef.current && !isBackground) {
        setIsLoadingSekunder(false);
      }
    }
  }, []);

  // Fungsi pengambilan data snapshot terbaru dengan AbortController & State Reconciliation (§1.2 & §13)
  const fetchLatestSnapshot = useCallback(async (isBackground = false) => {
    if (isBackground && typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (isMountedRef.current) {
        setIsOnline(false);
      }
      return;
    }

    // Batalkan request sebelumnya yang masih berjalan jika ada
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
        errorContext: 'BidanDashboard.fetchSnapshot'
      });

      if (!res.ok) {
        throw new Error(`Sync error with status ${res.status}`);
      }

      const data: BidanDashboardSnapshot = await res.json();
      if (!isMountedRef.current || controller.signal.aborted) {
        return;
      }

      // State reconciliation berdasarkan penanda urutan/version numerik (§13 & _Global/01.md §1.2)
      // Client wajib mengabaikan event atau data yang lebih lama daripada state yang telah diterapkan
      const incomingVersion = Number(data?.version) || 0;
      if (data && incomingVersion > lastVersionRef.current) {
        lastVersionRef.current = incomingVersion;
        setSnapshot(data);
      }

      // Reset retry count dan backoff delay setelah request berhasil
      setIsOnline(true);
      retryCountRef.current = 0;
      backoffDelayRef.current = INITIAL_BACKOFF_MS;

      setLastSyncTime(
        new Date().toLocaleTimeString('id-ID', {
          timeZone: 'Asia/Jakarta',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        })
      );
    } catch (err: unknown) {
      // Abaikan jika pembatalan terjadi karena component unmount atau new request
      if (!isMountedRef.current || controller.signal.aborted || isAbortError(err)) {
        return;
      }

      setIsOnline(false);
      retryCountRef.current += 1;

      // Mekanisme exponential backoff (§1.2)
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

  // Lifecycle Real-time Polling, Exponential Backoff, Reconnect, dan Resynchronization (§1.2 & §13)
  useEffect(() => {
    isMountedRef.current = true;
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);

    setLastSyncTime(
      new Date().toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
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

    // Mulai loop polling
    scheduleNextPoll(getNextDelay());

    // Reconnect & Resynchronization saat koneksi kembali terhubung (§1.2 & §13)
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
      safeAbortController(secondaryAbortControllerRef.current);
      secondaryAbortControllerRef.current = null;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [fetchLatestSnapshot]);

  // Polling terpisah ±60 detik hanya saat tab aktif untuk ringkasan sekunder
  // (Jadwal Posyandu terdekat & 5 Log Aktivitas terbaru)
  useEffect(() => {
    if (!initialRingkasanSekunder) {
      void fetchRingkasanSekunder(true);
    }

    const intervalId = setInterval(() => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible'
      ) {
        void fetchRingkasanSekunder(true);
      }
    }, SECONDARY_POLLING_INTERVAL_MS);

    return () => {
      clearInterval(intervalId);
      safeAbortController(secondaryAbortControllerRef.current);
      secondaryAbortControllerRef.current = null;
    };
  }, [fetchRingkasanSekunder, initialRingkasanSekunder]);

  // Handler sinkronisasi manual tombol "Sinkronkan"
  const handleManualSync = () => {
    retryCountRef.current = 0;
    backoffDelayRef.current = INITIAL_BACKOFF_MS;
    void fetchLatestSnapshot(false);
    void fetchRingkasanSekunder(false);
  };

  const connectionText = isOnline
    ? "Tersinkron dengan state backend terbaru secara real-time."
    : "Terputus — Menyambungkan ulang...";

  useRegisterHeaderSync({
    buttonId: "btn-manual-sync-bidan",
    connectionText,
    isLoading: isSyncing,
    isOnline,
    lastSyncTime,
    onRefresh: handleManualSync,
  });

  return (
    <MenuPage title="Dashboard">
      <div className="space-y-6 pb-8">
        {/* ─── 2. EMPAT STAT CARD UTAMA (§17.2) ─── */}
        <BidanStatCards statistik={snapshot.statistik} />

        {/* ─── 3. DUA KARTU GRAFIK UTAMA (§17.3) ─── */}
        <BidanChartsSection
          trenKehadiran={snapshot.trenKehadiranTahunBerjalan}
          kehadiranPerRw={snapshot.kehadiranPerRwBulanBerjalan}
        />

        {/* ─── 4. KARTU INFORMASI TAMBAHAN DASHBOARD BIDAN ─── */}
        <BidanInfoCardsSection
          risikoKlinis={snapshot.risikoKlinisBulanBerjalan}
          sebaranSasaranAktif={snapshot.sebaranSasaranAktif}
          kualitasData={snapshot.kualitasData}
          ringkasanSekunder={ringkasanSekunder}
          isLoadingSekunder={isLoadingSekunder}
        />
      </div>
    </MenuPage>
  );
}

