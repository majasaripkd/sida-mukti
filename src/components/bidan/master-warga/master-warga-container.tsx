"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { MenuPage } from "@/components/menu-page";
import { DashboardSyncControl } from "@/components/queue/dashboard-sync-control";
import { SasaranSlider } from "./sasaran-slider";
import { AreaPengelolaan } from "./area-pengelolaan";
import { WargaCardsSection } from "./warga-cards-section";
import { TambahWargaModal } from "./tambah-warga-modal";
import { ImportWargaModal } from "./import-warga-modal";
import { DownloadSasaranModal } from "./download-sasaran-modal";
import { ModalEksporLaporan } from "./modal-ekspor-laporan";
import { fetchClient, isAbortError, safeAbortController } from "@/lib/fetch-client";
import type {
  HasilJumlahSasaranIndividu,
  WargaWithDerived,
  PaginatedWargaResult,
} from "@/server/data";

interface MasterWargaContainerProps {
  initialSasaran: HasilJumlahSasaranIndividu;
  initialWargaResult: PaginatedWargaResult;
  title?: string;
}

// ─── Konstanta Real-Time HTTP Polling Adaptif (_Global/01.md §1.2 & §23.3) ───
export const POLLING_INTERVAL_MS = 15000;
export const POLLING_INTERVAL_ACTIVE_MS = 15000; // Saat tab aktif & pengguna berinteraksi (15s)
export const POLLING_INTERVAL_IDLE_MS = 60000; // Saat tab aktif namun pengguna tidak berinteraksi / idle (60s)
export const IDLE_TIMEOUT_MS = 60000; // Ambang batas waktu interaksi untuk memasuki mode idle (60s)
export const MAX_ACCEPTABLE_DELAY_MS = 15000;
export const MAX_RETRY_COUNT = 3;
export const INITIAL_BACKOFF_MS = 1000;
export const MAX_BACKOFF_MS = 30000;
export const BACKOFF_MULTIPLIER = 1.5;
export const PAGE_SIZE = 16;

/**
 * Deduplikasi daftar warga berdasarkan identitas unik id (§23.3 & _Global/03.md §13.1).
 * Menghindari item duplikat atau terlewat saat pemuatan bertahap infinite scroll.
 */
export function deduplicateWarga(
  existing: WargaWithDerived[],
  incoming: WargaWithDerived[],
): WargaWithDerived[] {
  const map = new Map<number, WargaWithDerived>();
  for (const item of existing) {
    map.set(item.id, item);
  }
  for (const item of incoming) {
    map.set(item.id, item);
  }
  return Array.from(map.values());
}

export function MasterWargaContainer({
  initialSasaran,
  initialWargaResult,
  title = "Master Warga",
}: MasterWargaContainerProps) {
  // ─── Filter States ───
  const [domisili, setDomisili] = useState<string>("Semua Domisili");
  const [rw, setRw] = useState<string>("");
  // Nilai default filter status keaktifan wajib 'Aktif' (§5.2)
  const [statusKeaktifan, setStatusKeaktifan] = useState<string>("Aktif");
  const [sasaran, setSasaran] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sort, setSort] = useState<string>("a-z");

  // ─── Data States ───
  const [sasaranData, setSasaranData] =
    useState<HasilJumlahSasaranIndividu>(initialSasaran);
  const [wargaList, setWargaList] = useState<WargaWithDerived[]>(
    initialWargaResult.warga,
  );
  const [totalWarga, setTotalWarga] = useState<number>(
    initialWargaResult.total,
  );
  const [hasMore, setHasMore] = useState<boolean>(initialWargaResult.hasMore);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isTambahModalOpen, setIsTambahModalOpen] = useState<boolean>(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [isDownloadSasaranModalOpen, setIsDownloadSasaranModalOpen] = useState<boolean>(false);
  const [isLaporanModalOpen, setIsLaporanModalOpen] = useState<boolean>(false);

  // ─── Real-Time Sync & Online/Offline States (§1.2, §23.3) ───
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>("");

  const lastVersionRef = useRef<number>(initialWargaResult.version || Date.now());
  const retryCountRef = useRef<number>(0);
  const backoffDelayRef = useRef<number>(INITIAL_BACKOFF_MS);
  const timeoutIdRef = useRef<NodeJS.Timeout | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const wargaAbortControllerRef = useRef<AbortController | null>(null);
  const lastUserActivityRef = useRef<number>(Date.now());
  const isTabVisibleRef = useRef<boolean>(true);

  // ─── Fetch Warga Data (Initial / Filter Changed) ───
  const fetchWargaData = useCallback(
    async (resetOffset = true) => {
      if (resetOffset) {
        safeAbortController(wargaAbortControllerRef.current);
      }
      const controller = new AbortController();
      if (resetOffset) {
        wargaAbortControllerRef.current = controller;
      }

      try {
        if (resetOffset) {
          setIsRefreshing(true);
        } else {
          setIsLoadingMore(true);
        }

        const currentOffset = resetOffset ? 0 : wargaList.length;
        const params = new URLSearchParams();
        if (domisili && domisili !== "Semua Domisili" && domisili !== "SEMUA") params.set("domisili", domisili);
        if (rw) params.set("rw", rw);
        if (statusKeaktifan) params.set("status", statusKeaktifan);
        if (sasaran) params.set("sasaran", sasaran);
        if (searchQuery) params.set("q", searchQuery);
        if (sort) params.set("sort", sort);
        params.set("offset", currentOffset.toString());
        params.set("limit", PAGE_SIZE.toString());

        const res = await fetchClient(`/api/bidan/master-warga/warga?${params.toString()}`, {
          cache: "no-store",
          retries: 1,
          timeoutMs: MAX_ACCEPTABLE_DELAY_MS,
          signal: controller.signal,
          errorContext: "MasterWarga.fetchWargaData",
        });

        if (!res.ok) {
          throw new Error(`HTTP Error ${res.status}`);
        }

        const json = await res.json();
        if (controller.signal.aborted) return;

        if (json.success) {
          const incomingWarga: WargaWithDerived[] = json.data;
          const incomingVersion = Number(json.version) || Date.now();

          // Versioned reconciliation & deduplication (§13.1, §23.3)
          if (resetOffset) {
            setWargaList(incomingWarga);
            lastVersionRef.current = incomingVersion;
          } else {
            setWargaList((prev) => deduplicateWarga(prev, incomingWarga));
          }

          setTotalWarga(json.total);
          setHasMore(json.hasMore);
        }
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        console.warn("[MasterWarga.fetchWargaData] Gagal memuat daftar warga:", error);
      } finally {
        if (resetOffset && wargaAbortControllerRef.current === controller) {
          wargaAbortControllerRef.current = null;
        }
        setIsRefreshing(false);
        setIsLoadingMore(false);
      }
    },
    [domisili, rw, statusKeaktifan, sasaran, searchQuery, sort, wargaList.length],
  );

  // ─── Fetch Sasaran Counts Real-Time (§1.2, §3.1, §23.3) ───
  const fetchSasaranCounts = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setIsOnline(false);
      return;
    }

    safeAbortController(abortControllerRef.current);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      setIsSyncing(true);
      const params = new URLSearchParams();
      if (rw) params.set("rw", rw);
      if (statusKeaktifan) params.set("status", statusKeaktifan);

      const res = await fetchClient(
        `/api/bidan/master-warga/sasaran?${params.toString()}`,
        {
          cache: "no-store",
          retries: 0,
          timeoutMs: MAX_ACCEPTABLE_DELAY_MS,
          signal: controller.signal,
          errorContext: "MasterWarga.fetchSasaranCounts",
        },
      );

      if (!res.ok) {
        throw new Error(`Sync error status: ${res.status}`);
      }

      const json = await res.json();
      if (controller.signal.aborted) return;

      if (json.success && json.data) {
        setSasaranData(json.data);
      }

      // Reset retry count dan backoff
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
      }
      setIsSyncing(false);
    }
  }, [rw, statusKeaktifan]);

  // Re-fetch data whenever filters change
  useEffect(() => {
    fetchWargaData(true);
    fetchSasaranCounts();
  }, [domisili, rw, statusKeaktifan, sasaran, searchQuery, sort]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Real-Time Polling Loop Adaptif (§1.2 & §23.3) ───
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
        // Hanya jalankan sync jika tab terlihat
        if (isTabVisibleRef.current) {
          await fetchSasaranCounts();
        }
        if (!isMounted) return;
        scheduleNextPoll(getNextDelay());
      }, delay);
    };

    scheduleNextPoll(POLLING_INTERVAL_ACTIVE_MS);

    // Reconnect & Resynchronization on network change (§1.2 & §23.3)
    const handleOnline = () => {
      setIsOnline(true);
      retryCountRef.current = 0;
      backoffDelayRef.current = INITIAL_BACKOFF_MS;
      lastUserActivityRef.current = Date.now();
      fetchSasaranCounts();
      fetchWargaData(true);
      if (isMounted) scheduleNextPoll(POLLING_INTERVAL_ACTIVE_MS);
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    // Page Visibility: hentikan polling saat tab tersembunyi / diminimalkan
    const handleVisibilityChange = () => {
      const isVisible = !document.hidden;
      isTabVisibleRef.current = isVisible;
      if (isVisible) {
        lastUserActivityRef.current = Date.now();
        // Lakukan sinkronisasi segera saat pengguna kembali membuka tab
        fetchSasaranCounts();
        if (isMounted) scheduleNextPoll(POLLING_INTERVAL_ACTIVE_MS);
      }
    };

    // User Activity Tracking: deteksi status aktif vs idle
    const handleUserActivity = () => {
      const wasIdle =
        Date.now() - lastUserActivityRef.current > IDLE_TIMEOUT_MS;
      lastUserActivityRef.current = Date.now();
      if (wasIdle && isTabVisibleRef.current) {
        // Pengguna kembali aktif setelah idle: sync segera dan reset interval
        fetchSasaranCounts();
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
      safeAbortController(wargaAbortControllerRef.current);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      activityEvents.forEach((ev) =>
        window.removeEventListener(ev, handleUserActivity),
      );
    };
  }, [fetchSasaranCounts, fetchWargaData]);

  // Infinite Scroll Load More trigger
  const handleLoadMore = () => {
    if (hasMore && !isLoadingMore && !isRefreshing) {
      fetchWargaData(false);
    }
  };

  // Callback when a citizen is updated from modal
  const handleWargaUpdated = (updatedWarga: WargaWithDerived) => {
    // Update local list
    setWargaList((prev) =>
      prev.map((w) => (w.id === updatedWarga.id ? updatedWarga : w)),
    );
    // Refresh sasaran counts
    fetchSasaranCounts();
  };

  // Callback when a new citizen is created (§10, §1.2)
  const handleWargaCreated = (newWarga: WargaWithDerived) => {
    // Add to list and recalculate
    setWargaList((prev) => [newWarga, ...prev.filter((w) => w.id !== newWarga.id)]);
    setTotalWarga((prev) => prev + 1);
    fetchSasaranCounts();
    fetchWargaData(true);
  };

  // Handler sinkronisasi manual tombol outline sinkronisasi (§1.2 & §23.3)
  const handleManualSync = useCallback(() => {
    retryCountRef.current = 0;
    backoffDelayRef.current = INITIAL_BACKOFF_MS;
    lastUserActivityRef.current = Date.now();
    fetchSasaranCounts();
    fetchWargaData(true);
  }, [fetchSasaranCounts, fetchWargaData]);

  const connectionText = isOnline
    ? "Tersinkron dengan data master warga terbaru secara real-time."
    : "Terputus — Menyambungkan ulang...";

  return (
    <MenuPage
      title={title}
      titleSuffix={
        <DashboardSyncControl
          buttonId="btn-manual-sync-master-warga"
          connectionText={connectionText}
          isLoading={isSyncing || isRefreshing}
          isOnline={isOnline}
          onRefresh={handleManualSync}
          suffixText={
            lastSyncTime ? (
              <span>
                • <span className="hidden sm:inline">Diperbarui: </span>
                {lastSyncTime} WIB
              </span>
            ) : undefined
          }
        />
      }
    >
      <div className="flex flex-col space-y-6">
        {/* ── 1. 10 Card View Sasaran Individu (Slider System) (§1.2, §2.1, §2.2, §2.3) ── */}
        <SasaranSlider
          counts={sasaranData.counts}
          total={sasaranData.total}
          selectedSasaran={sasaran}
          onSelectSasaran={(s) => setSasaran(s || "")}
        />

        {/* ── 2. Area Pengelolaan Data Warga (§4.1, §5.1, §5.2) ── */}
        <AreaPengelolaan
          domisili={domisili}
          onDomisiliChange={setDomisili}
          rw={rw}
          onRwChange={setRw}
          sasaran={sasaran}
          onSasaranChange={setSasaran}
          statusKeaktifan={statusKeaktifan}
          onStatusKeaktifanChange={setStatusKeaktifan}
          sort={sort}
          onSortChange={setSort}
          onSearchChange={setSearchQuery}
          onTambahWargaClick={() => setIsTambahModalOpen(true)}
          onImportWargaClick={() => {
            setIsImportModalOpen(true);
          }}
          onDownloadSasaranClick={() => {
            setIsDownloadSasaranModalOpen(true);
          }}
          onLaporanClick={() => {
            setIsLaporanModalOpen(true);
          }}
        />

        {/* ── 3. Data Warga — Card View & Infinite Scroll (§6.1, §6.2, §6.3, §6.4) ── */}
        <WargaCardsSection
          wargaList={wargaList}
          total={totalWarga}
          isLoading={isLoadingMore || isRefreshing}
          hasMore={hasMore}
          onLoadMore={handleLoadMore}
          onWargaUpdated={handleWargaUpdated}
        />

        {/* ── 4. Pop-Up Form Tambah Warga (§10.1, §10.2) ── */}
        <TambahWargaModal
          isOpen={isTambahModalOpen}
          onClose={() => setIsTambahModalOpen(false)}
          onWargaCreated={handleWargaCreated}
        />

        {/* ── 5. Pop-Up Form Import Warga Excel (§12.1–§12.4, §13.1–§13.5) ── */}
        <ImportWargaModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          onImportSuccess={async () => {
            // Pembaruan data real-time tanpa refresh halaman (§3.2, §23.3)
            await Promise.all([fetchWargaData(true), fetchSasaranCounts()]);
          }}
        />

        {/* ── 6. Pop-Up Download Sasaran Wizard (4 Langkah) ── */}
        <DownloadSasaranModal
          isOpen={isDownloadSasaranModalOpen}
          onClose={() => setIsDownloadSasaranModalOpen(false)}
        />

        {/* ── 7. Pop-Up Laporan Excel Terpadu Kluster 2 & 3 Wizard (3 Langkah) ── */}
        <ModalEksporLaporan
          isOpen={isLaporanModalOpen}
          onClose={() => setIsLaporanModalOpen(false)}
        />
      </div>
    </MenuPage>
  );
}
