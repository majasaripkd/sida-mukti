'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { BidanDashboardSnapshot } from '@/server/bidan-dashboard';
import { MenuPage } from '@/components/menu-page';
import { DashboardSyncControl } from '@/components/queue/dashboard-sync-control';
import { CollapsibleStatSection } from '@/components/queue/collapsible-stat-section';
import { BidanStatCards } from './bidan-stat-cards';
import { BidanChartsSection } from './bidan-charts-section';
import { BidanUnscreenedCitizens } from './bidan-unscreened-citizens';

interface BidanDashboardContainerProps {
  initialSnapshot: BidanDashboardSnapshot;
}

// ─── Konstanta Real-Time HTTP Polling (_Global/01.md §1.2 & _Spesifik/Bidan_Dashboard.md §13) ───
export const POLLING_INTERVAL_MS = 6000;
export const MAX_ACCEPTABLE_DELAY_MS = 15000;
export const MAX_RETRY_COUNT = 3;
export const INITIAL_BACKOFF_MS = 1000;
export const MAX_BACKOFF_MS = 30000;
export const BACKOFF_MULTIPLIER = 1.5;

export function BidanDashboardContainer({
  initialSnapshot
}: Readonly<BidanDashboardContainerProps>) {
  const [snapshot, setSnapshot] = useState<BidanDashboardSnapshot>(initialSnapshot);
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

  // Fungsi pengambilan data snapshot terbaru dengan AbortController & State Reconciliation (§1.2 & §13)
  const fetchLatestSnapshot = useCallback(async () => {
    // Batalkan request sebelumnya yang masih berjalan jika ada
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Timeout signal dengan MAX_ACCEPTABLE_DELAY_MS (§1.2)
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, MAX_ACCEPTABLE_DELAY_MS);

    try {
      setIsSyncing(true);
      const res = await fetch('/api/bidan/dashboard', {
        cache: 'no-store',
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        throw new Error(`Sync error with status ${res.status}`);
      }

      const data: BidanDashboardSnapshot = await res.json();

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
      clearTimeout(timeoutId);

      // Abaikan jika pembatalan terjadi karena component unmount atau new request
      if (err instanceof DOMException && err.name === 'AbortError') {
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
      setIsSyncing(false);
    }
  }, []);

  // Lifecycle Real-time Polling, Exponential Backoff, Reconnect, dan Resynchronization (§1.2 & §13)
  useEffect(() => {
    let isMounted = true;

    setLastSyncTime(
      new Date().toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      })
    );

    const scheduleNextPoll = (delay: number) => {
      if (timeoutIdRef.current) clearTimeout(timeoutIdRef.current);
      timeoutIdRef.current = setTimeout(async () => {
        if (!isMounted) return;
        await fetchLatestSnapshot();
        if (!isMounted) return;
        const nextDelay =
          retryCountRef.current > 0 ? backoffDelayRef.current : POLLING_INTERVAL_MS;
        scheduleNextPoll(nextDelay);
      }, delay);
    };

    // Mulai loop polling
    scheduleNextPoll(POLLING_INTERVAL_MS);

    // Reconnect & Resynchronization saat koneksi kembali terhubung (§1.2 & §13)
    const handleOnline = () => {
      setIsOnline(true);
      retryCountRef.current = 0;
      backoffDelayRef.current = INITIAL_BACKOFF_MS;
      fetchLatestSnapshot().then(() => {
        if (isMounted) scheduleNextPoll(POLLING_INTERVAL_MS);
      });
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      isMounted = false;
      if (timeoutIdRef.current) clearTimeout(timeoutIdRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [fetchLatestSnapshot]);

  // Handler sinkronisasi manual tombol "Sinkronkan"
  const handleManualSync = () => {
    retryCountRef.current = 0;
    backoffDelayRef.current = INITIAL_BACKOFF_MS;
    fetchLatestSnapshot();
  };

  const connectionText = isOnline
    ? "Tersinkron dengan state backend terbaru secara real-time."
    : "Terputus — Menyambungkan ulang...";

  return (
    <MenuPage
      title="Dashboard"
      titleSuffix={
        <DashboardSyncControl
          buttonId="btn-manual-sync-bidan"
          connectionText={connectionText}
          isLoading={isSyncing}
          isOnline={isOnline}
          onRefresh={handleManualSync}
          suffixText={
            lastSyncTime ? (
              <span>
                • <span className="hidden sm:inline">Diperbarui: </span>{lastSyncTime} WIB
              </span>
            ) : undefined
          }
        />
      }
    >
      <div className="space-y-6 pb-8">
        {/* ─── 2. EMPAT STAT CARD UTAMA (§17.2) ─── */}
        <CollapsibleStatSection>
          <BidanStatCards statistik={snapshot.statistik} />
        </CollapsibleStatSection>

        {/* ─── 3. DUA KARTU GRAFIK UTAMA (§17.3) ─── */}
        <BidanChartsSection
          trenKehadiran={snapshot.trenKehadiranTahunBerjalan}
          kehadiranPerRw={snapshot.kehadiranPerRwBulanBerjalan}
        />

        {/* ─── 4 & 5. DAFTAR WARGA BELUM SKRINING & ZERO-STATE (§17.4 & §17.5) ─── */}
        <BidanUnscreenedCitizens
          daftarWarga={snapshot.daftarWargaBelumSkrining}
          daftarRw={snapshot.daftarRw}
          namaBidan={snapshot.namaBidan}
        />
      </div>
    </MenuPage>
  );
}

