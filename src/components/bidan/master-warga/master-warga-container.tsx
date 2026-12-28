"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Database } from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { useRegisterHeaderSync } from "@/components/header-sync-provider";
import { revealStyle } from "@/components/ui/stagger";
import { AreaPengelolaan } from "./area-pengelolaan";
import { WargaCardsSection } from "./warga-cards-section";
import { TambahWargaModal } from "./tambah-warga-modal";
import { ImportWargaModal } from "./import-warga-modal";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import { buildRtFilterOptions } from "@/lib/wilayah-config";
import { fetchClient, isAbortError, safeAbortController } from "@/lib/fetch-client";
import type {
  WargaWithDerived,
  PaginatedWargaResult,
} from "@/server/data";

interface MasterWargaContainerProps {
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
  initialWargaResult,
  title = "Master Warga",
}: MasterWargaContainerProps) {
  // ─── Filter States ───
  const { wilayah: wilayahOptions } = useWilayahOptions();
  const [domisili, setDomisili] = useState<string>("Semua Domisili");
  const [rw, setRw] = useState<string>("");
  const [rt, setRt] = useState<string>("");
  // Nilai default filter status keaktifan wajib 'Aktif' (§5.2)
  const [statusKeaktifan, setStatusKeaktifan] = useState<string>("Aktif");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sort, setSort] = useState<string>("a-z");

  // ─── Data States ───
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

  // ─── Real-Time Sync & Online/Offline States (§1.2, §23.3) ───
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>("");

  const lastVersionRef = useRef<number>(initialWargaResult.version || Date.now());
  const retryCountRef = useRef<number>(0);
  const backoffDelayRef = useRef<number>(INITIAL_BACKOFF_MS);
  const timeoutIdRef = useRef<NodeJS.Timeout | null>(null);
  const wargaAbortControllerRef = useRef<AbortController | null>(null);
  const wargaCountRef = useRef<number>(initialWargaResult.warga.length);
  const lastUserActivityRef = useRef<number>(Date.now());
  const isTabVisibleRef = useRef<boolean>(true);
  const isFirstFilterRenderRef = useRef<boolean>(true);

  // ─── Fetch Warga Data (Initial / Filter Changed / Real-Time Polling) ───
  const fetchWargaData = useCallback(
    async (resetOffset = true, isBackground = false) => {
      if (isBackground && typeof navigator !== "undefined" && navigator.onLine === false) {
        setIsOnline(false);
        return;
      }

      if (resetOffset) {
        safeAbortController(wargaAbortControllerRef.current);
      }
      const controller = new AbortController();
      if (resetOffset) {
        wargaAbortControllerRef.current = controller;
      }

      try {
        if (resetOffset) {
          setIsSyncing(true);
          if (!isBackground) {
            setIsRefreshing(true);
          }
        } else {
          setIsLoadingMore(true);
        }

        const currentOffset = resetOffset ? 0 : wargaCountRef.current;
        const limit =
          resetOffset && isBackground
            ? Math.max(PAGE_SIZE, wargaCountRef.current)
            : PAGE_SIZE;
        const params = new URLSearchParams();
        if (domisili && domisili !== "Semua Domisili" && domisili !== "SEMUA") params.set("domisili", domisili);
        if (rw) params.set("rw", rw);
        if (rt) params.set("rt", rt);
        if (statusKeaktifan) params.set("status", statusKeaktifan);
        if (searchQuery) params.set("q", searchQuery);
        if (sort) params.set("sort", sort);
        params.set("offset", currentOffset.toString());
        params.set("limit", limit.toString());

        const res = await fetchClient(`/api/bidan/master-warga/warga?${params.toString()}`, {
          cache: "no-store",
          retries: isBackground ? 0 : 1,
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
            wargaCountRef.current = incomingWarga.length;
            lastVersionRef.current = incomingVersion;
          } else {
            setWargaList((prev) => {
              const merged = deduplicateWarga(prev, incomingWarga);
              wargaCountRef.current = merged.length;
              return merged;
            });
          }

          setTotalWarga(json.total);
          setHasMore(json.hasMore);
        }

        if (resetOffset) {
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
        }
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        if (resetOffset) {
          setIsOnline(false);
          retryCountRef.current += 1;
          backoffDelayRef.current = Math.min(
            backoffDelayRef.current * BACKOFF_MULTIPLIER,
            MAX_BACKOFF_MS,
          );
        }
        console.warn("[MasterWarga.fetchWargaData] Gagal memuat daftar warga:", error);
      } finally {
        if (resetOffset) {
          if (wargaAbortControllerRef.current === controller) {
            wargaAbortControllerRef.current = null;
            setIsRefreshing(false);
            setIsSyncing(false);
          }
        } else {
          setIsLoadingMore(false);
        }
      }
    },
    [domisili, rw, rt, statusKeaktifan, searchQuery, sort],
  );

  // Reset pilihan RT otomatis bila RW berubah sehingga RT tidak valid lagi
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

  // Jaga pilihan RW/RT tetap valid ketika daftar wilayah diperbarui dari modal Kelola RT/RW
  useEffect(() => {
    if (rw && !wilayahOptions.rw_list.some((item) => item.kode_rw === rw && item.is_active)) {
      setRw("");
      setRt("");
      return;
    }
    if (rt) {
      const validRts = buildRtFilterOptions(wilayahOptions, rw);
      if (!validRts.some((opt) => opt.value === rt)) {
        setRt("");
      }
    }
  }, [wilayahOptions, rw, rt]);

  // Re-fetch data whenever filters change
  useEffect(() => {
    if (isFirstFilterRenderRef.current) {
      isFirstFilterRenderRef.current = false;
      return;
    }
    fetchWargaData(true);
  }, [domisili, rw, rt, statusKeaktifan, searchQuery, sort]); // eslint-disable-line react-hooks/exhaustive-deps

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
          await fetchWargaData(true, true);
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
      fetchWargaData(true, true);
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
        fetchWargaData(true, true);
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
        fetchWargaData(true, true);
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
      safeAbortController(wargaAbortControllerRef.current);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      activityEvents.forEach((ev) =>
        window.removeEventListener(ev, handleUserActivity),
      );
    };
  }, [fetchWargaData]);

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
    // Sinkronkan kembali daftar bila perubahan memengaruhi filter aktif
    fetchWargaData(true, true);
  };

  // Callback when a new citizen is created (§10, §1.2)
  const handleWargaCreated = (newWarga: WargaWithDerived) => {
    // Add to list and recalculate
    setWargaList((prev) => {
      const next = [newWarga, ...prev.filter((w) => w.id !== newWarga.id)];
      wargaCountRef.current = next.length;
      return next;
    });
    setTotalWarga((prev) => prev + 1);
    fetchWargaData(true);
  };

  // Handler sinkronisasi manual tombol outline sinkronisasi (§1.2 & §23.3)
  const handleManualSync = useCallback(() => {
    retryCountRef.current = 0;
    backoffDelayRef.current = INITIAL_BACKOFF_MS;
    lastUserActivityRef.current = Date.now();
    fetchWargaData(true);
  }, [fetchWargaData]);

  const connectionText = isOnline
    ? "Tersinkron dengan data master warga terbaru secara real-time."
    : "Terputus — Menyambungkan ulang...";

  useRegisterHeaderSync({
    buttonId: "btn-manual-sync-master-warga",
    connectionText,
    isLoading: isSyncing || isRefreshing,
    isOnline,
    lastSyncTime,
    onRefresh: handleManualSync,
  });

  return (
    <MenuPage title={title}>
      <div className="flex flex-col space-y-5">
        {/* ── Header Judul & Keterangan Ringkas ── */}
        <div
          style={revealStyle(0)}
          className="op-reveal flex items-center gap-3 rounded-2xl border border-gray-100/90 bg-white px-4 py-3 shadow-sm"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-green-100 bg-green-50 text-green-700">
            <Database className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-gray-900 leading-tight">
              Data Warga
            </h2>
            <p className="mt-0.5 text-[11px] sm:text-xs text-gray-500 leading-snug">
              Kelola biodata seluruh warga melalui input manual, impor Excel, atau pembaruan data.
            </p>
          </div>
        </div>

        {/* ── 1. Area Pengelolaan Data Warga (§4.1, §5.1, §5.2) ── */}
        <AreaPengelolaan
          domisili={domisili}
          onDomisiliChange={setDomisili}
          rw={rw}
          onRwChange={handleRwChange}
          rt={rt}
          onRtChange={setRt}
          wilayahOptions={wilayahOptions}
          statusKeaktifan={statusKeaktifan}
          onStatusKeaktifanChange={setStatusKeaktifan}
          sort={sort}
          onSortChange={setSort}
          onSearchChange={setSearchQuery}
          onTambahWargaClick={() => setIsTambahModalOpen(true)}
          onImportWargaClick={() => {
            setIsImportModalOpen(true);
          }}
        />

        {/* ── 2. Data Warga — Card View & Infinite Scroll (§6.1, §6.2, §6.3, §6.4) ── */}
        <WargaCardsSection
          wargaList={wargaList}
          total={totalWarga}
          isLoading={isLoadingMore || isRefreshing}
          hasMore={hasMore}
          onLoadMore={handleLoadMore}
          onWargaUpdated={handleWargaUpdated}
        />

        {/* ── 3. Pop-Up Form Tambah Warga (§10.1, §10.2) ── */}
        <TambahWargaModal
          isOpen={isTambahModalOpen}
          onClose={() => setIsTambahModalOpen(false)}
          onWargaCreated={handleWargaCreated}
        />

        {/* ── 4. Pop-Up Form Import Warga Excel (§12.1–§12.4, §13.1–§13.5) ── */}
        <ImportWargaModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          onImportSuccess={async () => {
            // Pembaruan data real-time tanpa refresh halaman (§3.2, §23.3)
            await fetchWargaData(true);
          }}
        />
      </div>
    </MenuPage>
  );
}
