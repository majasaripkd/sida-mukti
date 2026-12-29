"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { ArrowDown, Target } from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { useRegisterHeaderSync } from "@/components/header-sync-provider";
import { fetchClient, isAbortError, safeAbortController } from "@/lib/fetch-client";
import { SasaranSlider } from "./sasaran-slider";
import {
  DownloadSasaranContainer,
  type DownloadSasaranControlledFilters,
} from "./download-sasaran-container";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import { buildRtFilterOptions } from "@/lib/wilayah-config";
import type { AturanStatusUsiaItem } from "@/lib/status-usia-config";
import {
  POLLING_INTERVAL_ACTIVE_MS,
  POLLING_INTERVAL_IDLE_MS,
  IDLE_TIMEOUT_MS,
  MAX_ACCEPTABLE_DELAY_MS,
  INITIAL_BACKOFF_MS,
  MAX_BACKOFF_MS,
  BACKOFF_MULTIPLIER,
} from "./master-warga-container";
import type {
  HasilJumlahSasaranIndividu,
  PaginatedWargaResult,
} from "@/server/data";

const EMPTY_WARGA_RESULT: PaginatedWargaResult = {
  warga: [],
  total: 0,
  hasMore: false,
  version: 0,
};

interface SasaranContainerProps {
  initialSasaran: HasilJumlahSasaranIndividu;
  initialWargaResult?: PaginatedWargaResult;
  initialAturanStatusUsia?: AturanStatusUsiaItem[];
  initialSasaranFilter?: string;
  initialStatus?: string;
  initialDomisili?: string;
  initialRw?: string;
  initialRt?: string;
  pageSize?: number;
  title?: string;
}

export function SasaranContainer({
  initialSasaran,
  initialWargaResult,
  initialAturanStatusUsia,
  initialSasaranFilter = "",
  initialStatus = "Aktif",
  initialDomisili = "Semua Domisili",
  initialRw = "",
  initialRt = "",
  pageSize = 20,
  title = "Laporan Sasaran",
}: Readonly<SasaranContainerProps>) {
  // ─── Aturan Status Usia Dinamis ───
  const [aturanStatusUsia, setAturanStatusUsia] = useState<
    AturanStatusUsiaItem[] | undefined
  >(initialAturanStatusUsia);

  // ─── Filter States (Sumber Kebenaran Tunggal: Kartu ↔ Dropdown ↔ URL) ───
  const { wilayah: wilayahOptions, isLoading: isWilayahLoading } =
    useWilayahOptions();
  const [domisili, setDomisili] = useState<string>(initialDomisili);
  const [rw, setRw] = useState<string>(initialRw);
  const [rt, setRt] = useState<string>(initialRt);
  const [sasaran, setSasaran] = useState<string>(initialSasaranFilter);
  // Default status keaktifan selaras dengan perhitungan kartu statistik ('Aktif')
  const [statusKeaktifan, setStatusKeaktifan] = useState<string>(initialStatus);

  const countsFilterKey = useMemo(
    () => JSON.stringify([statusKeaktifan, domisili, rw, rt]),
    [statusKeaktifan, domisili, rw, rt],
  );

  // ─── Data States ───
  const [sasaranData, setSasaranData] =
    useState<HasilJumlahSasaranIndividu>(initialSasaran);
  const [loadedCountsFilterKey, setLoadedCountsFilterKey] =
    useState<string>(countsFilterKey);

  // ─── Real-Time Sync & Online/Offline States ───
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>("");
  const [tableRefreshToken, setTableRefreshToken] = useState<number>(0);
  const [tableSyncState, setTableSyncState] = useState<{
    isLoading: boolean;
    isOnline: boolean;
    lastSyncTime: string;
  }>({
    isLoading: false,
    isOnline: true,
    lastSyncTime: "",
  });

  const retryCountRef = useRef<number>(0);
  const backoffDelayRef = useRef<number>(INITIAL_BACKOFF_MS);
  const timeoutIdRef = useRef<NodeJS.Timeout | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastUserActivityRef = useRef<number>(Date.now());
  const isTabVisibleRef = useRef<boolean>(true);
  const isFirstSasaranRenderRef = useRef<boolean>(true);

  // Jaga konsistensi RW/RT saat konfigurasi wilayah aktual telah dimuat dari server
  useEffect(() => {
    if (isWilayahLoading || wilayahOptions.menggunakan_default_fallback) {
      return;
    }
    if (
      rw &&
      !wilayahOptions.rw_list.some(
        (item) => item.kode_rw === rw && item.is_active,
      )
    ) {
      setRw("");
      if (rt) setRt("");
      return;
    }
    if (rt) {
      const validRts = buildRtFilterOptions(wilayahOptions, rw);
      if (!validRts.some((opt) => opt.value !== "" && opt.value === rt)) {
        setRt("");
      }
    }
  }, [isWilayahLoading, wilayahOptions, rw, rt]);

  // Sinkronkan filter aktif ke query string URL tanpa reload penuh (kecuali pencarian pratinjau `q`)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (sasaran) params.set("sasaran", sasaran);
    if (statusKeaktifan && statusKeaktifan !== "Aktif") {
      params.set("status", statusKeaktifan);
    }
    if (domisili && domisili !== "Semua Domisili") {
      params.set("domisili", domisili);
    }
    if (rw) params.set("rw", rw);
    if (rt) params.set("rt", rt);

    const queryString = params.toString();
    const { pathname, search, hash } = window.location;
    const currentUrl = `${pathname}${search}${hash}`;
    const nextUrl = queryString
      ? `${pathname}?${queryString}${hash}`
      : `${pathname}${hash}`;

    if (nextUrl !== currentUrl) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, [sasaran, statusKeaktifan, domisili, rw, rt]);

  // ─── Fetch Sasaran Counts Real-Time (Termasuk Filter Domisili) ───
  const fetchSasaranCounts = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setIsOnline(false);
      return;
    }

    safeAbortController(abortControllerRef.current);
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestCountsKey = countsFilterKey;

    try {
      setIsSyncing(true);
      const params = new URLSearchParams();
      params.set("domisili", domisili);
      if (rw) params.set("rw", rw);
      if (rt) params.set("rt", rt);
      if (statusKeaktifan) params.set("status", statusKeaktifan);

      const res = await fetchClient(
        `/api/bidan/master-warga/sasaran?${params.toString()}`,
        {
          cache: "no-store",
          retries: 0,
          timeoutMs: MAX_ACCEPTABLE_DELAY_MS,
          signal: controller.signal,
          errorContext: "Sasaran.fetchSasaranCounts",
        },
      );

      if (!res.ok) {
        throw new Error(`Sync error status: ${res.status}`);
      }

      const json = await res.json();
      if (controller.signal.aborted) return;

      if (json.success && json.data) {
        setSasaranData(json.data);
        setLoadedCountsFilterKey(requestCountsKey);
      }
      if (
        Array.isArray(json.aturan_status_usia) &&
        json.aturan_status_usia.length === 7
      ) {
        setAturanStatusUsia(json.aturan_status_usia);
      }

      setIsOnline(true);
      retryCountRef.current = 0;
      backoffDelayRef.current = INITIAL_BACKOFF_MS;

      setLastSyncTime(
        new Date().toLocaleTimeString("id-ID", {
          timeZone: "Asia/Jakarta",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      );
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) {
        return;
      }
      setIsOnline(false);
      retryCountRef.current += 1;
      backoffDelayRef.current = Math.min(
        backoffDelayRef.current * BACKOFF_MULTIPLIER,
        MAX_BACKOFF_MS,
      );
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsSyncing(false);
      }
    }
  }, [domisili, rw, rt, statusKeaktifan, countsFilterKey]);

  // Reset RT saat RW berubah apabila RT tidak lagi valid
  const handleRwChange = useCallback(
    (nextRw: string) => {
      setRw(nextRw);
      if (!rt) return;
      const validRts = buildRtFilterOptions(wilayahOptions, nextRw);
      if (!validRts.some((opt) => opt.value === rt)) {
        setRt("");
      }
    },
    [rt, wilayahOptions],
  );

  const handleResetFilters = useCallback(() => {
    setSasaran("");
    setStatusKeaktifan("Aktif");
    setDomisili("Semua Domisili");
    setRw("");
    setRt("");
  }, []);

  // Perbarui angka 10 kartu statistik saat domisili, RW, RT, atau status keaktifan berubah
  useEffect(() => {
    if (isFirstSasaranRenderRef.current) {
      isFirstSasaranRenderRef.current = false;
      return;
    }
    void fetchSasaranCounts();
  }, [domisili, rw, rt, statusKeaktifan]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Real-Time Polling Loop Adaptif (Senyap: Tidak Mengganggu Tabel) ───
  useEffect(() => {
    let isMounted = true;

    setLastSyncTime(
      new Date().toLocaleTimeString("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    );

    const getNextDelay = () => {
      if (retryCountRef.current > 0) {
        return backoffDelayRef.current;
      }
      if (!isTabVisibleRef.current) {
        return POLLING_INTERVAL_IDLE_MS;
      }
      const isIdle = Date.now() - lastUserActivityRef.current > IDLE_TIMEOUT_MS;
      return isIdle ? POLLING_INTERVAL_IDLE_MS : POLLING_INTERVAL_ACTIVE_MS;
    };

    const scheduleNextPoll = (delay: number) => {
      if (timeoutIdRef.current) clearTimeout(timeoutIdRef.current);
      timeoutIdRef.current = setTimeout(async () => {
        if (!isMounted) return;
        if (isTabVisibleRef.current) {
          await fetchSasaranCounts();
        }
        if (!isMounted) return;
        scheduleNextPoll(getNextDelay());
      }, delay);
    };

    scheduleNextPoll(POLLING_INTERVAL_ACTIVE_MS);

    const handleOnline = () => {
      setIsOnline(true);
      retryCountRef.current = 0;
      backoffDelayRef.current = INITIAL_BACKOFF_MS;
      lastUserActivityRef.current = Date.now();
      void fetchSasaranCounts();
      if (isMounted) scheduleNextPoll(POLLING_INTERVAL_ACTIVE_MS);
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleVisibilityChange = () => {
      const isVisible = !document.hidden;
      isTabVisibleRef.current = isVisible;
      if (isVisible) {
        lastUserActivityRef.current = Date.now();
        void fetchSasaranCounts();
        if (isMounted) scheduleNextPoll(POLLING_INTERVAL_ACTIVE_MS);
      }
    };

    const handleUserActivity = () => {
      const wasIdle =
        Date.now() - lastUserActivityRef.current > IDLE_TIMEOUT_MS;
      lastUserActivityRef.current = Date.now();
      if (wasIdle && isTabVisibleRef.current) {
        void fetchSasaranCounts();
        if (isMounted) scheduleNextPoll(POLLING_INTERVAL_ACTIVE_MS);
      }
    };

    const activityEvents = ["mousedown", "keydown", "scroll", "touchstart"];
    activityEvents.forEach((ev) =>
      window.addEventListener(ev, handleUserActivity, { passive: true }),
    );

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isMounted = false;
      if (timeoutIdRef.current) clearTimeout(timeoutIdRef.current);
      safeAbortController(abortControllerRef.current);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      activityEvents.forEach((ev) =>
        window.removeEventListener(ev, handleUserActivity),
      );
    };
  }, [fetchSasaranCounts]);

  // Sinkronisasi manual: segarkan angka kartu sasaran, aturan usia, dan tabel aktif sekaligus
  const handleManualSync = useCallback(() => {
    retryCountRef.current = 0;
    backoffDelayRef.current = INITIAL_BACKOFF_MS;
    lastUserActivityRef.current = Date.now();
    void fetchSasaranCounts();
    setTableRefreshToken((prev) => prev + 1);
  }, [fetchSasaranCounts]);

  const handleTableSyncStateChange = useCallback(
    (next: { isLoading: boolean; isOnline: boolean; lastSyncTime: string }) => {
      setTableSyncState((prev) => {
        if (
          prev.isLoading === next.isLoading &&
          prev.isOnline === next.isOnline &&
          prev.lastSyncTime === next.lastSyncTime
        ) {
          return prev;
        }
        return next;
      });
    },
    [],
  );

  const controlledFilters: DownloadSasaranControlledFilters = useMemo(
    () => ({
      sasaran,
      statusKeaktifan,
      domisili,
      rw,
      rt,
      onSasaranChange: setSasaran,
      onStatusKeaktifanChange: setStatusKeaktifan,
      onDomisiliChange: setDomisili,
      onRwChange: handleRwChange,
      onRtChange: setRt,
      onResetFilters: handleResetFilters,
    }),
    [
      sasaran,
      statusKeaktifan,
      domisili,
      rw,
      rt,
      handleRwChange,
      handleResetFilters,
    ],
  );

  const controlledWilayah = useMemo(
    () => ({
      wilayah: wilayahOptions,
      isLoading: isWilayahLoading,
    }),
    [wilayahOptions, isWilayahLoading],
  );

  const expectedCardTotal = sasaran
    ? (sasaranData.counts[sasaran as keyof typeof sasaranData.counts] ?? 0)
    : sasaranData.total;

  const combinedIsOnline = isOnline && tableSyncState.isOnline;
  const combinedLastSyncTime = tableSyncState.lastSyncTime || lastSyncTime;
  const connectionText = combinedIsOnline
    ? "Tersinkron dengan data sasaran & aturan usia terbaru secara real-time."
    : "Terputus — Menyambungkan ulang...";

  useRegisterHeaderSync({
    buttonId: "btn-manual-sync-sasaran",
    connectionText,
    isLoading: isSyncing || tableSyncState.isLoading,
    isOnline: combinedIsOnline,
    lastSyncTime: combinedLastSyncTime,
    onRefresh: handleManualSync,
  });

  return (
    <MenuPage title={title}>
      <div className="flex flex-col space-y-5 pb-8">
        {/* ── 1. Satu Header Judul & Keterangan Ringkas ── */}
        <MenuHeaderCard
          icon={Target}
          title="Laporan Sasaran"
          description="Ringkasan jumlah warga per kategori sasaran, filter wilayah, pratinjau tabel, serta unduh data dalam format Excel (.xlsx) atau PDF (A4/A5)."
        />

        {/* ── 2. Satu Slider 10 Kartu Sasaran Individu ── */}
        <SasaranSlider
          counts={sasaranData.counts}
          total={sasaranData.total}
          selectedSasaran={sasaran}
          onSelectSasaran={(s) => setSasaran(s || "")}
          aturanStatusUsia={aturanStatusUsia}
        />

        {/* Tautan lompat cepat ringkas khusus mobile/tablet menuju tabel pratinjau */}
        <div className="flex justify-end lg:hidden -mt-2">
          <a
            href="#pratinjau-data-sasaran"
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-green-700 hover:bg-green-50 transition-colors"
          >
            <span>Lihat tabel pratinjau</span>
            <ArrowDown className="h-3 w-3" />
          </a>
        </div>

        {/* ── 3 & 4. Satu Blok Filter/Unduh Terpadu + Satu Tabel Pratinjau Terpaginasi ── */}
        <DownloadSasaranContainer
          embedded
          pageSize={pageSize}
          initialWargaResult={initialWargaResult ?? EMPTY_WARGA_RESULT}
          initialAturanStatusUsia={initialAturanStatusUsia}
          initialSasaran={initialSasaranFilter}
          initialStatus={initialStatus}
          initialDomisili={initialDomisili}
          initialRw={initialRw}
          initialRt={initialRt}
          controlledFilters={controlledFilters}
          controlledAturanStatusUsia={aturanStatusUsia}
          controlledWilayah={controlledWilayah}
          expectedCardTotal={expectedCardTotal}
          expectedCountsFilterKey={loadedCountsFilterKey}
          currentCountsFilterKey={countsFilterKey}
          externalRefreshToken={tableRefreshToken}
          onRequestRefreshAll={handleManualSync}
          onTableSyncStateChange={handleTableSyncStateChange}
          tableSectionId="pratinjau-data-sasaran"
        />
      </div>
    </MenuPage>
  );
}
