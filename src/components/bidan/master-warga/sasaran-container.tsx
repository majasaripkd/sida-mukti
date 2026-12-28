"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  ArrowUpDown,
  ChevronDown,
  FileDown,
  Filter,
  Home,
  MapPin,
  Target,
  Users,
} from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { useRegisterHeaderSync } from "@/components/header-sync-provider";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";
import { cn } from "@/lib/utils";
import { fetchClient, isAbortError, safeAbortController } from "@/lib/fetch-client";
import { SasaranSlider } from "./sasaran-slider";
import { WargaCardsSection } from "./warga-cards-section";
import { DownloadSasaranModal } from "./download-sasaran-modal";
import {
  DOMISILI_FILTER_OPTIONS,
  getSasaranOptions,
  STATUS_KEAKTIFAN_OPTIONS,
  SORT_OPTIONS,
} from "./area-pengelolaan";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import {
  buildRtFilterOptions,
  buildRwFilterOptions,
} from "@/lib/wilayah-config";
import type { AturanStatusUsiaItem } from "@/lib/status-usia-config";
import {
  deduplicateWarga,
  POLLING_INTERVAL_ACTIVE_MS,
  POLLING_INTERVAL_IDLE_MS,
  IDLE_TIMEOUT_MS,
  MAX_ACCEPTABLE_DELAY_MS,
  INITIAL_BACKOFF_MS,
  MAX_BACKOFF_MS,
  BACKOFF_MULTIPLIER,
  PAGE_SIZE,
} from "./master-warga-container";
import type {
  HasilJumlahSasaranIndividu,
  WargaWithDerived,
  PaginatedWargaResult,
} from "@/server/data";

interface SasaranContainerProps {
  initialSasaran: HasilJumlahSasaranIndividu;
  initialWargaResult: PaginatedWargaResult;
  initialAturanStatusUsia?: AturanStatusUsiaItem[];
  title?: string;
}

export function SasaranContainer({
  initialSasaran,
  initialWargaResult,
  initialAturanStatusUsia,
  title = "Rekap Sasaran",
}: SasaranContainerProps) {
  // ─── Aturan Status Usia Dinamis ───
  const [aturanStatusUsia, setAturanStatusUsia] = useState<
    AturanStatusUsiaItem[] | undefined
  >(initialAturanStatusUsia);

  // ─── Filter States ───
  const { wilayah: wilayahOptions } = useWilayahOptions();
  const [domisili, setDomisili] = useState<string>("Semua Domisili");
  const [rw, setRw] = useState<string>("");
  const [rt, setRt] = useState<string>("");
  const [sasaran, setSasaran] = useState<string>("");
  // Default status keaktifan selaras dengan perhitungan kartu statistik ('Aktif')
  const [statusKeaktifan, setStatusKeaktifan] = useState<string>("Aktif");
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
  const [isDownloadSasaranModalOpen, setIsDownloadSasaranModalOpen] =
    useState<boolean>(false);

  // ─── Real-Time Sync & Online/Offline States ───
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>("");

  const retryCountRef = useRef<number>(0);
  const backoffDelayRef = useRef<number>(INITIAL_BACKOFF_MS);
  const timeoutIdRef = useRef<NodeJS.Timeout | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const wargaAbortControllerRef = useRef<AbortController | null>(null);
  const wargaCountRef = useRef<number>(initialWargaResult.warga.length);
  const lastUserActivityRef = useRef<number>(Date.now());
  const isTabVisibleRef = useRef<boolean>(true);
  const isFirstWargaRenderRef = useRef<boolean>(true);
  const isFirstSasaranRenderRef = useRef<boolean>(true);

  // ─── Fetch Pratinjau Daftar Warga (Terpaginasi 16 data/batch) ───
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

        const currentOffset = resetOffset ? 0 : wargaCountRef.current;
        const params = new URLSearchParams();
        if (domisili && domisili !== "Semua Domisili" && domisili !== "SEMUA") {
          params.set("domisili", domisili);
        }
        if (rw) params.set("rw", rw);
        if (rt) params.set("rt", rt);
        if (statusKeaktifan) params.set("status", statusKeaktifan);
        if (sasaran) params.set("sasaran", sasaran);
        if (searchQuery) params.set("q", searchQuery);
        if (sort) params.set("sort", sort);
        params.set("offset", currentOffset.toString());
        params.set("limit", PAGE_SIZE.toString());

        const res = await fetchClient(
          `/api/bidan/master-warga/warga?${params.toString()}`,
          {
            cache: "no-store",
            retries: 1,
            timeoutMs: MAX_ACCEPTABLE_DELAY_MS,
            signal: controller.signal,
            errorContext: "Sasaran.fetchWargaData",
          },
        );

        if (!res.ok) {
          throw new Error(`HTTP Error ${res.status}`);
        }

        const json = await res.json();
        if (controller.signal.aborted) return;

        if (json.success) {
          const incomingWarga: WargaWithDerived[] = json.data;

          if (resetOffset) {
            setWargaList(incomingWarga);
            wargaCountRef.current = incomingWarga.length;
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
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        console.warn("[Sasaran.fetchWargaData] Gagal memuat daftar warga:", error);
      } finally {
        if (resetOffset) {
          if (wargaAbortControllerRef.current === controller) {
            wargaAbortControllerRef.current = null;
            setIsRefreshing(false);
          }
        } else {
          setIsLoadingMore(false);
        }
      }
    },
    [domisili, rw, rt, statusKeaktifan, sasaran, searchQuery, sort],
  );

  // ─── Fetch Sasaran Counts Real-Time (Termasuk Filter Domisili) ───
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
      }
      if (Array.isArray(json.aturan_status_usia) && json.aturan_status_usia.length === 7) {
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
  }, [domisili, rw, rt, statusKeaktifan]);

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

  // Perbarui daftar pratinjau saat filter daftar berubah
  useEffect(() => {
    if (isFirstWargaRenderRef.current) {
      isFirstWargaRenderRef.current = false;
      return;
    }
    fetchWargaData(true);
  }, [domisili, rw, rt, statusKeaktifan, sasaran, searchQuery, sort]); // eslint-disable-line react-hooks/exhaustive-deps

  // Perbarui angka 10 kartu statistik saat domisili, RW, RT, atau status keaktifan berubah
  useEffect(() => {
    if (isFirstSasaranRenderRef.current) {
      isFirstSasaranRenderRef.current = false;
      return;
    }
    fetchSasaranCounts();
  }, [domisili, rw, rt, statusKeaktifan]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Real-Time Polling Loop Adaptif ───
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
      fetchSasaranCounts();
      fetchWargaData(true);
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
        fetchSasaranCounts();
        if (isMounted) scheduleNextPoll(POLLING_INTERVAL_ACTIVE_MS);
      }
    };

    const handleUserActivity = () => {
      const wasIdle =
        Date.now() - lastUserActivityRef.current > IDLE_TIMEOUT_MS;
      lastUserActivityRef.current = Date.now();
      if (wasIdle && isTabVisibleRef.current) {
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

  // Sinkronisasi manual
  const handleManualSync = useCallback(() => {
    retryCountRef.current = 0;
    backoffDelayRef.current = INITIAL_BACKOFF_MS;
    lastUserActivityRef.current = Date.now();
    fetchSasaranCounts();
    fetchWargaData(true);
  }, [fetchSasaranCounts, fetchWargaData]);

  const rwFilterOptions = buildRwFilterOptions(wilayahOptions, {
    allValue: "",
    allLabel: "Semua RW",
  });
  const rtFilterOptions = buildRtFilterOptions(wilayahOptions, rw, {
    allValue: "",
    allLabel: "Semua RT",
  });

  // Label terpusat simetris untuk tombol pemicu filter
  const selectedDomisiliLabel =
    DOMISILI_FILTER_OPTIONS.find((opt) => opt.value === domisili)?.label ||
    domisili;
  const selectedRwLabel =
    rwFilterOptions.find((opt) => opt.value === rw)?.label ||
    (rw ? `RW ${rw}` : "Semua RW");
  const selectedRtLabel =
    rtFilterOptions.find((opt) => opt.value === rt)?.label ||
    (rt ? `RT ${rt}` : "Semua RT");
  const sasaranOptions = getSasaranOptions(aturanStatusUsia);
  const selectedSasaranLabel =
    sasaranOptions.find((opt) => opt.value === sasaran)?.label ||
    "Semua Sasaran";
  const selectedStatusKeaktifanLabel =
    STATUS_KEAKTIFAN_OPTIONS.find((opt) => opt.value === statusKeaktifan)
      ?.label || statusKeaktifan;
  const selectedSortLabel =
    SORT_OPTIONS.find((opt) => opt.value === sort)?.label || "Nama A-Z";

  const connectionText = isOnline
    ? "Tersinkron dengan data sasaran terbaru secara real-time."
    : "Terputus — Menyambungkan ulang...";

  useRegisterHeaderSync({
    buttonId: "btn-manual-sync-sasaran",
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
            <Target className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-gray-900 leading-tight">
              Rekap Sasaran
            </h2>
            <p className="mt-0.5 text-[11px] sm:text-xs text-gray-500 leading-snug">
              Ringkasan jumlah warga per sasaran, daftar pratinjau baca-saja, dan unduh data sasaran (Excel/PDF).
            </p>
          </div>
        </div>

        {/* ── 1. 10 Card View Sasaran Individu (Slider Interaktif) ── */}
        <SasaranSlider
          counts={sasaranData.counts}
          total={sasaranData.total}
          selectedSasaran={sasaran}
          onSelectSasaran={(s) => setSasaran(s || "")}
          aturanStatusUsia={aturanStatusUsia}
        />

        {/* ── 2. Bar Kontrol Pencarian, Download Sasaran & 5 Filter ── */}
        <div
          style={revealStyle(OP_REVEAL_DELAY.controls)}
          className={cn(
            "op-reveal flex flex-col space-y-4 rounded-2xl bg-white p-4 border border-gray-100/90 shadow-sm",
            "transition-[box-shadow,border-color] duration-300 ease-in-out",
          )}
        >
          {/* Baris Atas: Search + Download Sasaran */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="w-full sm:flex-1 sm:max-w-md lg:max-w-lg min-w-0">
              <SearchInput
                id="sasaran-search-input"
                onDebouncedChange={setSearchQuery}
                placeholder="Cari nama, NIK, atau No. KK"
                className="h-9 text-xs md:text-xs placeholder:text-xs w-full"
              />
            </div>

            <div className="flex items-center shrink-0">
              <Button
                type="button"
                id="download-sasaran-btn"
                variant="outline"
                size="sm"
                onClick={() => setIsDownloadSasaranModalOpen(true)}
                className="flex items-center justify-center gap-1.5 text-gray-700 hover:text-green-700 hover:border-green-300 whitespace-nowrap w-full sm:w-[168px]"
              >
                <FileDown className="h-4 w-4 stroke-[1.75]" />
                <span>Download Sasaran</span>
              </Button>
            </div>
          </div>

          {/* Baris Bawah: 6 Kontrol Filter & Pengurutan (Domisili | Wilayah RW | Wilayah RT | Sasaran | Status Keaktifan | Urutkan) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-gray-100">
            {/* 1. Filter Domisili */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="sasaran-dropdown-domisili"
                className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
              >
                <Home className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Domisili</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                    "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                    domisili === "Warga Asli" &&
                      "border-green-200 bg-green-50/20 text-green-800 font-medium",
                  )}
                >
                  <span className="truncate">{selectedDomisiliLabel}</span>
                </div>
                <ChevronDown
                  className={cn(
                    "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 transition-colors z-10",
                    domisili === "Warga Asli" ? "text-green-700" : "text-gray-400",
                  )}
                />
                <select
                  id="sasaran-dropdown-domisili"
                  value={domisili}
                  aria-label="Filter berdasarkan domisili"
                  onChange={(e) => setDomisili(e.target.value)}
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {DOMISILI_FILTER_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                      style={{
                        fontFamily: "var(--font-roboto), Roboto, sans-serif",
                        fontSize: "12px",
                        textAlign: "center",
                      }}
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 2. Dropdown Wilayah RW */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="sasaran-dropdown-rw"
                className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
              >
                <MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Wilayah RW</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                    "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                    rw !== "" &&
                      "border-green-200 bg-green-50/20 text-green-800 font-medium",
                  )}
                >
                  <span className="truncate">{selectedRwLabel}</span>
                </div>
                <ChevronDown
                  className={cn(
                    "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 z-10",
                    rw !== "" ? "text-green-700" : "text-gray-400",
                  )}
                />
                <select
                  id="sasaran-dropdown-rw"
                  value={rw}
                  aria-label="Filter berdasarkan wilayah RW"
                  onChange={(e) => handleRwChange(e.target.value)}
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {rwFilterOptions.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                      style={{
                        fontFamily: "var(--font-roboto), Roboto, sans-serif",
                        fontSize: "12px",
                        textAlign: "center",
                      }}
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 3. Dropdown Wilayah RT (Berjenjang mengikuti Wilayah RW) */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="sasaran-dropdown-rt"
                className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
              >
                <MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Wilayah RT</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                    "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                    rt !== "" &&
                      "border-green-200 bg-green-50/20 text-green-800 font-medium",
                  )}
                >
                  <span className="truncate">{selectedRtLabel}</span>
                </div>
                <ChevronDown
                  className={cn(
                    "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 z-10",
                    rt !== "" ? "text-green-700" : "text-gray-400",
                  )}
                />
                <select
                  id="sasaran-dropdown-rt"
                  value={rt}
                  aria-label="Filter berdasarkan wilayah RT"
                  onChange={(e) => setRt(e.target.value)}
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {rtFilterOptions.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                      style={{
                        fontFamily: "var(--font-roboto), Roboto, sans-serif",
                        fontSize: "12px",
                        textAlign: "center",
                      }}
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 3. Dropdown Sasaran Individu (sinkron dua arah dengan SasaranSlider) */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="sasaran-dropdown-sasaran"
                className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
              >
                <Users className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Sasaran</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                    "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                    sasaran &&
                      "border-green-200 bg-green-50/20 text-green-800 font-medium",
                  )}
                >
                  <span className="truncate">{selectedSasaranLabel}</span>
                </div>
                <ChevronDown
                  className={cn(
                    "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 transition-colors z-10",
                    sasaran ? "text-green-700" : "text-gray-400",
                  )}
                />
                <select
                  id="sasaran-dropdown-sasaran"
                  value={sasaran}
                  aria-label="Filter berdasarkan sasaran"
                  onChange={(e) => setSasaran(e.target.value)}
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {sasaranOptions.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                      style={{
                        fontFamily: "var(--font-roboto), Roboto, sans-serif",
                        fontSize: "12px",
                        textAlign: "center",
                      }}
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 4. Filter Status Keaktifan Warga */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="sasaran-filter-status-keaktifan"
                className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
              >
                <Filter className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Status Keaktifan</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                    "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                    statusKeaktifan === "Aktif" &&
                      "border-green-200 bg-green-50/20 text-green-800 font-medium",
                  )}
                >
                  <span className="truncate">{selectedStatusKeaktifanLabel}</span>
                </div>
                <ChevronDown
                  className={cn(
                    "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 transition-colors z-10",
                    statusKeaktifan === "Aktif"
                      ? "text-green-700"
                      : "text-gray-400",
                  )}
                />
                <select
                  id="sasaran-filter-status-keaktifan"
                  value={statusKeaktifan}
                  aria-label="Filter berdasarkan status keaktifan"
                  onChange={(e) => setStatusKeaktifan(e.target.value)}
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {STATUS_KEAKTIFAN_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                      style={{
                        fontFamily: "var(--font-roboto), Roboto, sans-serif",
                        fontSize: "12px",
                        textAlign: "center",
                      }}
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 5. Sorting */}
            <div className="col-span-2 sm:col-span-1 flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="sasaran-dropdown-sorting"
                className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
              >
                <ArrowUpDown className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Urutkan</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                    "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                  )}
                >
                  <span className="truncate">{selectedSortLabel}</span>
                </div>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 text-gray-400 z-10" />
                <select
                  id="sasaran-dropdown-sorting"
                  value={sort}
                  aria-label="Urutkan data warga"
                  onChange={(e) => setSort(e.target.value)}
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                      style={{
                        fontFamily: "var(--font-roboto), Roboto, sans-serif",
                        fontSize: "12px",
                        textAlign: "center",
                      }}
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* ── 3. Pratinjau Daftar Warga (Read-Only: hanya aksi Lihat Detail) ── */}
        <WargaCardsSection
          wargaList={wargaList}
          total={totalWarga}
          isLoading={isLoadingMore || isRefreshing}
          hasMore={hasMore}
          onLoadMore={handleLoadMore}
          readOnly={true}
        />

        {/* ── 4. Pop-Up Download Sasaran Wizard Mandiri (Opsi B, 5 Langkah) ── */}
        <DownloadSasaranModal
          isOpen={isDownloadSasaranModalOpen}
          onClose={() => setIsDownloadSasaranModalOpen(false)}
          aturanStatusUsia={aturanStatusUsia}
        />
      </div>
    </MenuPage>
  );
}
