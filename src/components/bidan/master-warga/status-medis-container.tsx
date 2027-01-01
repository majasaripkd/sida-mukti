"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  ArrowUpDown,
  ChevronDown,
  Filter,
  HeartPulse,
  Home,
  MapPin,
  PencilLine,
  Search,
  Target,
  UserX,
} from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { useRegisterHeaderSync } from "@/components/header-sync-provider";
import { SearchInput } from "@/components/ui/search-input";
import { CardGrid } from "@/components/ui/card-grid";
import { FemaleAvatarIcon } from "@/components/ui/card";
import { NikSementaraBadge } from "@/components/ui/nik-sementara-badge";
import { Button } from "@/components/ui/button";
import {
  OperationalCardSkeleton,
  OP_REVEAL_DELAY,
  cardStaggerStyle,
  revealStyle,
} from "@/components/ui/stagger";
import { cn } from "@/lib/utils";
import { fetchClient, isAbortError, safeAbortController } from "@/lib/fetch-client";
import {
  DOMISILI_FILTER_OPTIONS,
  SORT_OPTIONS,
} from "./area-pengelolaan";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import {
  buildRtFilterOptions,
  buildRwFilterOptions,
} from "@/lib/wilayah-config";
import {
  POLLING_INTERVAL_ACTIVE_MS,
  POLLING_INTERVAL_IDLE_MS,
  IDLE_TIMEOUT_MS,
  MAX_ACCEPTABLE_DELAY_MS,
  INITIAL_BACKOFF_MS,
  MAX_BACKOFF_MS,
  BACKOFF_MULTIPLIER,
  PAGE_SIZE,
} from "./master-warga-container";
import { StatusMedisModal } from "./status-medis-modal";
import type {
  StatusMedisWargaItem,
  PaginatedStatusMedisResult,
} from "@/server/warga";
import type { AturanStatusUsiaItem } from "@/lib/status-usia-config";

const STATUS_MEDIS_SASARAN_OPTIONS = [
  { value: "", label: "Semua Sasaran" },
  { value: "Ibu Hamil", label: "Ibu Hamil" },
  { value: "Ibu Nifas", label: "Ibu Nifas" },
  { value: "Ibu Menyusui", label: "Ibu Menyusui" },
];

const STATUS_KEAKTIFAN_SEMUA_DEFAULT_OPTIONS = [
  { value: "Semua", label: "Semua Status" },
  { value: "Aktif", label: "Aktif" },
  { value: "Pindah", label: "Pindah" },
  { value: "Meninggal", label: "Meninggal" },
];

function deduplicateStatusMedisWarga(
  existing: StatusMedisWargaItem[],
  incoming: StatusMedisWargaItem[],
): StatusMedisWargaItem[] {
  const map = new Map<number, StatusMedisWargaItem>();
  for (const item of existing) {
    map.set(item.id, item);
  }
  for (const item of incoming) {
    map.set(item.id, item);
  }
  return Array.from(map.values());
}

const USIA_BULAN_CATEGORIES = new Set(["Bayi", "Balita", "Apras"]);

const STATUS_MEDIS_NEUTRAL_BADGE_CLASS =
  "bg-gray-100 text-gray-700 border-gray-200";

function formatUsiaByStatusUsia(
  usia: number,
  usiaBulan: number,
  statusUsia: string,
): string {
  if (USIA_BULAN_CATEGORIES.has(statusUsia)) {
    return `${usiaBulan} bulan`;
  }
  return `${usia} tahun`;
}

function getStatusMedisPillClass(statusMedis: string | null): string {
  switch (statusMedis) {
    case "Ibu Hamil":
    case "Ibu Nifas":
    case "Ibu Menyusui":
      return STATUS_MEDIS_NEUTRAL_BADGE_CLASS;
    default:
      return "bg-gray-50 text-gray-600 border-gray-200";
  }
}

function getStatusKeaktifanClass(status: string): string {
  if (status === "Aktif") return "text-emerald-700";
  if (status === "Pindah") return "text-amber-700";
  return "text-red-600";
}

interface StatusMedisContainerProps {
  initialWargaResult: PaginatedStatusMedisResult;
  title?: string;
}

export function StatusMedisContainer({
  initialWargaResult,
  title = "Status Ibu",
}: StatusMedisContainerProps) {
  // ─── Filter States ───
  const { wilayah: wilayahOptions } = useWilayahOptions();
  const [domisili, setDomisili] = useState<string>("Semua Domisili");
  const [rw, setRw] = useState<string>("");
  const [rt, setRt] = useState<string>("");
  const [sasaran, setSasaran] = useState<string>("");
  // Default menampilkan seluruh warga perempuan (Aktif, Pindah, Meninggal)
  const [statusKeaktifan, setStatusKeaktifan] = useState<string>("Semua");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sort, setSort] = useState<string>("a-z");

  // ─── Data States ───
  const [wargaList, setWargaList] = useState<StatusMedisWargaItem[]>(
    initialWargaResult.warga,
  );
  const [totalWarga, setTotalWarga] = useState<number>(initialWargaResult.total);
  const [hasMore, setHasMore] = useState<boolean>(initialWargaResult.hasMore);
  const [aturanStatusUsia, setAturanStatusUsia] = useState<
    AturanStatusUsiaItem[] | undefined
  >(initialWargaResult.aturan_status_usia);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // ─── Modal State ───
  const [selectedWarga, setSelectedWarga] = useState<StatusMedisWargaItem | null>(
    null,
  );

  // ─── Real-Time Sync States ───
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>("");

  const retryCountRef = useRef<number>(0);
  const backoffDelayRef = useRef<number>(INITIAL_BACKOFF_MS);
  const timeoutIdRef = useRef<NodeJS.Timeout | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const wargaCountRef = useRef<number>(initialWargaResult.warga.length);
  const lastUserActivityRef = useRef<number>(Date.now());
  const isTabVisibleRef = useRef<boolean>(true);
  const isFirstFilterRenderRef = useRef<boolean>(true);

  const fetchStatusMedisData = useCallback(
    async (resetOffset = true, isBackground = false) => {
      if (
        isBackground &&
        typeof navigator !== "undefined" &&
        navigator.onLine === false
      ) {
        setIsOnline(false);
        return;
      }

      if (resetOffset) {
        safeAbortController(abortControllerRef.current);
      }
      const controller = new AbortController();
      if (resetOffset) {
        abortControllerRef.current = controller;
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
        if (domisili && domisili !== "Semua Domisili" && domisili !== "SEMUA") {
          params.set("domisili", domisili);
        }
        if (rw) params.set("rw", rw);
        if (rt) params.set("rt", rt);
        if (sasaran) params.set("sasaran", sasaran);
        if (statusKeaktifan) params.set("status", statusKeaktifan);
        if (searchQuery) params.set("q", searchQuery);
        if (sort) params.set("sort", sort);
        params.set("offset", currentOffset.toString());
        params.set("limit", limit.toString());

        const res = await fetchClient(
          `/api/bidan/master-warga/status-medis?${params.toString()}`,
          {
            cache: "no-store",
            retries: isBackground ? 0 : 1,
            timeoutMs: MAX_ACCEPTABLE_DELAY_MS,
            signal: controller.signal,
            errorContext: "StatusMedis.fetchStatusMedisData",
          },
        );

        if (!res.ok) {
          throw new Error(`HTTP Error ${res.status}`);
        }

        const json = await res.json();
        if (controller.signal.aborted) return;

        if (json.success && Array.isArray(json.data)) {
          const incoming: StatusMedisWargaItem[] = json.data;
          if (resetOffset) {
            setWargaList(incoming);
            wargaCountRef.current = incoming.length;
          } else {
            setWargaList((prev) => {
              const merged = deduplicateStatusMedisWarga(prev, incoming);
              wargaCountRef.current = merged.length;
              return merged;
            });
          }

          setTotalWarga(json.total);
          setHasMore(Boolean(json.hasMore));
          if (Array.isArray(json.aturan_status_usia)) {
            setAturanStatusUsia(json.aturan_status_usia);
          }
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
        console.warn("[StatusMedis.fetchStatusMedisData] Gagal memuat data:", error);
      } finally {
        if (resetOffset) {
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
            setIsRefreshing(false);
            setIsSyncing(false);
          }
        } else {
          setIsLoadingMore(false);
        }
      }
    },
    [domisili, rw, rt, sasaran, statusKeaktifan, searchQuery, sort],
  );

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

  // Re-fetch ketika filter, pencarian, atau sorting berubah
  useEffect(() => {
    if (isFirstFilterRenderRef.current) {
      isFirstFilterRenderRef.current = false;
      return;
    }
    fetchStatusMedisData(true);
  }, [domisili, rw, rt, sasaran, statusKeaktifan, searchQuery, sort]); // eslint-disable-line react-hooks/exhaustive-deps

  // Real-time adaptive polling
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
      if (retryCountRef.current > 0) return backoffDelayRef.current;
      if (!isTabVisibleRef.current) return POLLING_INTERVAL_IDLE_MS;
      const isIdle = Date.now() - lastUserActivityRef.current > IDLE_TIMEOUT_MS;
      return isIdle ? POLLING_INTERVAL_IDLE_MS : POLLING_INTERVAL_ACTIVE_MS;
    };

    const scheduleNextPoll = (delay: number) => {
      if (timeoutIdRef.current) clearTimeout(timeoutIdRef.current);
      timeoutIdRef.current = setTimeout(async () => {
        if (!isMounted) return;
        if (isTabVisibleRef.current) {
          await fetchStatusMedisData(true, true);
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
      fetchStatusMedisData(true, true);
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
        fetchStatusMedisData(true, true);
        if (isMounted) scheduleNextPoll(POLLING_INTERVAL_ACTIVE_MS);
      }
    };

    const handleUserActivity = () => {
      const wasIdle = Date.now() - lastUserActivityRef.current > IDLE_TIMEOUT_MS;
      lastUserActivityRef.current = Date.now();
      if (wasIdle && isTabVisibleRef.current) {
        fetchStatusMedisData(true, true);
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
  }, [fetchStatusMedisData]);

  const handleLoadMore = () => {
    if (hasMore && !isLoadingMore && !isRefreshing) {
      fetchStatusMedisData(false);
    }
  };

  const handleManualSync = useCallback(() => {
    retryCountRef.current = 0;
    backoffDelayRef.current = INITIAL_BACKOFF_MS;
    lastUserActivityRef.current = Date.now();
    fetchStatusMedisData(true);
  }, [fetchStatusMedisData]);

  const connectionText = isOnline
    ? "Tersinkron dengan data status medis dan antrean terbaru."
    : "Terputus — Menyambungkan ulang...";

  useRegisterHeaderSync({
    buttonId: "btn-manual-sync-status-medis",
    connectionText,
    isLoading: isSyncing || isRefreshing,
    isOnline,
    lastSyncTime,
    onRefresh: handleManualSync,
  });

  const rwFilterOptions = buildRwFilterOptions(wilayahOptions, {
    allValue: "",
    allLabel: "Semua RW",
  });
  const rtFilterOptions = buildRtFilterOptions(wilayahOptions, rw, {
    allValue: "",
    allLabel: "Semua RT",
  });

  const selectedDomisiliLabel =
    DOMISILI_FILTER_OPTIONS.find((opt) => opt.value === domisili)?.label ||
    domisili;
  const selectedRwLabel =
    rwFilterOptions.find((opt) => opt.value === rw)?.label ||
    (rw ? `RW ${rw}` : "Semua RW");
  const selectedRtLabel =
    rtFilterOptions.find((opt) => opt.value === rt)?.label ||
    (rt ? `RT ${rt}` : "Semua RT");
  const selectedSasaranLabel =
    STATUS_MEDIS_SASARAN_OPTIONS.find((opt) => opt.value === sasaran)?.label ||
    "Semua Sasaran";
  const selectedStatusKeaktifanLabel =
    STATUS_KEAKTIFAN_SEMUA_DEFAULT_OPTIONS.find(
      (opt) => opt.value === statusKeaktifan,
    )?.label || "Semua Status";
  const selectedSortLabel =
    SORT_OPTIONS.find((opt) => opt.value === sort)?.label || "Nama A-Z";

  return (
    <MenuPage title={title}>
      <div className="flex flex-col space-y-5">
        {/* ── Header Judul & Keterangan Ringkas ── */}
        <MenuHeaderCard
          icon={HeartPulse}
          title="Status Ibu"
          description="Khusus warga perempuan untuk mengelola status Ibu Hamil, Ibu Nifas, dan Ibu Menyusui beserta riwayatnya."
        />

        {/* ── Area Pencarian & Filter (selaras dengan Data Warga) ── */}
        <div
          style={revealStyle(OP_REVEAL_DELAY.controls)}
          className="op-reveal flex flex-col space-y-4 lg:grid lg:grid-cols-12 lg:gap-x-2.5 lg:gap-y-3 lg:space-y-0 lg:items-end rounded-2xl bg-white p-4 border border-gray-100/90 shadow-sm transition-[box-shadow,border-color] duration-300 ease-in-out"
        >
          <div className="w-full min-w-0 flex flex-col lg:space-y-1 lg:col-span-6 lg:order-1">
            <label
              htmlFor="status-medis-search-input"
              className="hidden lg:flex text-xs font-medium text-gray-500 items-center justify-center gap-1.5 text-center w-full"
            >
              <Search className="h-3.5 w-3.5 text-gray-400 shrink-0" />
              <span>Pencarian</span>
            </label>
            <SearchInput
              id="status-medis-search-input"
              onDebouncedChange={setSearchQuery}
              placeholder="Cari nama atau NIK warga perempuan"
              className="h-9 text-xs md:text-xs placeholder:text-xs w-full"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 border-t border-gray-100 lg:contents">
            {/* 1. Domisili */}
            <div className="flex flex-col space-y-1 min-w-0 lg:col-span-3 lg:order-4">
              <label
                htmlFor="status-medis-dropdown-domisili"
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
                    domisili !== "Semua Domisili" &&
                      "border-green-200 bg-green-50/20 text-green-800",
                  )}
                >
                  <span className="truncate">{selectedDomisiliLabel}</span>
                </div>
                <ChevronDown
                  className={cn(
                    "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 z-10",
                    domisili !== "Semua Domisili" ? "text-green-700" : "text-gray-400",
                  )}
                />
                <select
                  id="status-medis-dropdown-domisili"
                  value={domisili}
                  aria-label="Filter berdasarkan domisili"
                  onChange={(e) => setDomisili(e.target.value)}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {DOMISILI_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="text-center text-xs">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 2. Wilayah RW */}
            <div className="flex flex-col space-y-1 min-w-0 lg:col-span-3 lg:order-5">
              <label
                htmlFor="status-medis-dropdown-rw"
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
                    rw !== "" && "border-green-200 bg-green-50/20 text-green-800",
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
                  id="status-medis-dropdown-rw"
                  value={rw}
                  aria-label="Filter berdasarkan wilayah RW"
                  onChange={(e) => handleRwChange(e.target.value)}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {rwFilterOptions.map((opt) => (
                    <option key={opt.value} value={opt.value} className="text-center text-xs">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 3. Wilayah RT (Berjenjang mengikuti Wilayah RW) */}
            <div className="flex flex-col space-y-1 min-w-0 lg:col-span-3 lg:order-6">
              <label
                htmlFor="status-medis-dropdown-rt"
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
                    rt !== "" && "border-green-200 bg-green-50/20 text-green-800",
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
                  id="status-medis-dropdown-rt"
                  value={rt}
                  aria-label="Filter berdasarkan wilayah RT"
                  onChange={(e) => setRt(e.target.value)}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {rtFilterOptions.map((opt) => (
                    <option key={opt.value} value={opt.value} className="text-center text-xs">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 3. Sasaran (Semua Sasaran, Ibu Hamil, Ibu Nifas, Ibu Menyusui) */}
            <div className="flex flex-col space-y-1 min-w-0 lg:col-span-3 lg:order-7">
              <label
                htmlFor="status-medis-dropdown-sasaran"
                className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
              >
                <Target className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Sasaran</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                    "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                    sasaran !== "" && "border-green-200 bg-green-50/20 text-green-800",
                  )}
                >
                  <span className="truncate">{selectedSasaranLabel}</span>
                </div>
                <ChevronDown
                  className={cn(
                    "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 z-10",
                    sasaran !== "" ? "text-green-700" : "text-gray-400",
                  )}
                />
                <select
                  id="status-medis-dropdown-sasaran"
                  value={sasaran}
                  aria-label="Filter berdasarkan sasaran status medis"
                  onChange={(e) => setSasaran(e.target.value)}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {STATUS_MEDIS_SASARAN_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="text-center text-xs">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 4. Status Keaktifan (default: Semua Status) */}
            <div className="flex flex-col space-y-1 min-w-0 col-span-2 sm:col-span-1 lg:col-span-3 lg:order-2">
              <label
                htmlFor="status-medis-dropdown-keaktifan"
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
                    statusKeaktifan !== "Semua" &&
                      "border-green-200 bg-green-50/20 text-green-800",
                  )}
                >
                  <span className="truncate">{selectedStatusKeaktifanLabel}</span>
                </div>
                <ChevronDown
                  className={cn(
                    "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 z-10",
                    statusKeaktifan !== "Semua" ? "text-green-700" : "text-gray-400",
                  )}
                />
                <select
                  id="status-medis-dropdown-keaktifan"
                  value={statusKeaktifan}
                  aria-label="Filter berdasarkan status keaktifan"
                  onChange={(e) => setStatusKeaktifan(e.target.value)}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {STATUS_KEAKTIFAN_SEMUA_DEFAULT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="text-center text-xs">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 5. Sorting */}
            <div className="flex flex-col space-y-1 min-w-0 col-span-2 sm:col-span-1 lg:col-span-3 lg:order-3">
              <label
                htmlFor="status-medis-dropdown-sorting"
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
                  id="status-medis-dropdown-sorting"
                  value={sort}
                  aria-label="Urutkan data warga perempuan"
                  onChange={(e) => setSort(e.target.value)}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="text-center text-xs">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* ── Daftar Card Warga Perempuan ── */}
        <div className="flex flex-col space-y-4">
          <div
            style={revealStyle(175)}
            className="op-reveal flex items-center justify-between text-xs text-gray-500 px-1"
          >
            <span>
              Menampilkan {wargaList.length} dari {totalWarga} warga perempuan
            </span>
          </div>

          {wargaList.length === 0 && isRefreshing ? (
            <OperationalCardSkeleton
              count={8}
              baseDelayMs={20}
              gridClassName="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            />
          ) : wargaList.length === 0 && !isRefreshing ? (
            <div
              style={revealStyle(OP_REVEAL_DELAY.content)}
              className="op-reveal flex flex-col items-center justify-center p-12 bg-white rounded-2xl border border-dashed border-gray-200 text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-50 text-gray-400 mb-3">
                <UserX className="h-6 w-6 stroke-[1.5]" />
              </div>
              <p className="text-sm font-semibold text-gray-800">
                Tidak ada warga perempuan ditemukan
              </p>
              <p className="text-xs text-gray-400 mt-1 max-w-sm">
                Coba ubah filter domisili, wilayah RW, sasaran, status keaktifan, atau kata kunci pencarian Anda.
              </p>
            </div>
          ) : (
            <CardGrid
              isLoading={isLoadingMore || isRefreshing}
              hasMore={hasMore}
              onLoadMore={handleLoadMore}
              baseDelayMs={205}
              batchSize={16}
            >
              {wargaList.map((warga, index) => {
                const isSementara =
                  warga.is_nik_sementara || warga.nik.startsWith("99");

                return (
                  <div
                    key={warga.id}
                    style={cardStaggerStyle(index % 16, {
                      baseDelayMs: 205,
                      batchSize: 16,
                    })}
                    className={cn(
                      "op-reveal group relative flex h-full flex-col rounded-2xl bg-white border border-gray-100/80 shadow-sm",
                      "transition-[box-shadow,transform,border-color,background-color,opacity] duration-300 ease-in-out",
                      "hover:shadow-[0_0_0_2px_rgba(34,197,94,0.30),0_8px_32px_rgba(34,197,94,0.15)] hover:-translate-y-1 hover:z-10 hover:border-green-200/60",
                    )}
                  >
                    {/* Header Card */}
                    <div className="relative flex items-center gap-2.5 sm:gap-3 px-2.5 sm:px-4 py-2.5 sm:py-3 min-h-[64px] sm:min-h-[68px] border-b border-gray-100">
                      <div className="flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-gray-50 border border-gray-200 overflow-hidden shrink-0 text-pink-500">
                        <FemaleAvatarIcon className="h-5 w-5 sm:h-6 sm:w-6" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p
                          title={warga.nama}
                          className="text-xs sm:text-[13px] font-bold text-gray-900 leading-snug line-clamp-3 break-words"
                        >
                          {warga.nama}
                        </p>
                      </div>
                    </div>

                    {/* Body Card: tepat 6 baris identitas berurutan dan seragam */}
                    <div className="flex-1 flex flex-col px-2.5 py-2.5 sm:px-3.5 xl:px-4 sm:py-3 gap-y-1.5">
                      {/* 1. NIK */}
                      <div className="flex items-start sm:items-center justify-between gap-1 sm:gap-1.5">
                        <span className="text-[11px] sm:text-xs lg:text-[11px] xl:text-xs text-gray-400 whitespace-nowrap shrink-0 pt-0.5 sm:pt-0">
                          NIK
                        </span>
                        <div className="flex flex-col sm:flex-row items-end sm:items-center gap-0.5 sm:gap-1 min-w-0">
                          {isSementara && (
                            <NikSementaraBadge className="text-[9px] px-1.5 py-0.5 leading-none shrink-0" />
                          )}
                          <div className="flex items-center gap-1 justify-end shrink-0">
                            <span
                              className="text-pink-500 text-xs sm:text-sm font-bold leading-none select-none inline-flex items-center"
                              aria-label="Perempuan"
                            >
                              ♀
                            </span>
                            <span
                              className={cn(
                                "font-medium text-gray-700 text-right whitespace-nowrap tracking-tight tabular-nums",
                                isSementara
                                  ? "text-[10px] sm:text-[10.5px]"
                                  : "text-[10px] sm:text-xs lg:text-[10px] xl:text-xs",
                              )}
                            >
                              {warga.nik}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* 2. Usia */}
                      <div className="flex items-center justify-between gap-1 sm:gap-1.5">
                        <span className="text-[11px] sm:text-xs lg:text-[11px] xl:text-xs text-gray-400 whitespace-nowrap shrink-0">
                          Usia
                        </span>
                        <span className="text-[11px] sm:text-xs lg:text-[11px] xl:text-xs font-medium text-gray-700 text-right whitespace-nowrap">
                          {formatUsiaByStatusUsia(
                            warga.usia,
                            warga.usia_bulan,
                            warga.status_usia,
                          )}
                        </span>
                      </div>

                      {/* 3. Status Usia (teks biasa tanpa kapsul/border) */}
                      <div className="flex items-center justify-between gap-1 sm:gap-1.5">
                        <span className="text-[11px] sm:text-xs lg:text-[11px] xl:text-xs text-gray-400 whitespace-nowrap shrink-0">
                          Status Usia
                        </span>
                        <span className="text-[11px] sm:text-xs lg:text-[11px] xl:text-xs font-medium text-gray-700 text-right whitespace-nowrap">
                          {warga.status_usia}
                        </span>
                      </div>

                      {/* 4. Status Medis (badge abu-abu netral seragam atau "-" polos) */}
                      <div className="flex flex-col items-start gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-1.5 lg:flex-col lg:items-start lg:gap-0.5 xl:flex-row xl:items-center xl:justify-between xl:gap-1.5">
                        <span className="text-[11px] sm:text-xs lg:text-[11px] xl:text-xs text-gray-400 whitespace-nowrap shrink-0">
                          Status Medis
                        </span>
                        <div className="self-end sm:self-auto lg:self-end xl:self-auto min-h-[20px] flex items-center justify-end">
                          {warga.status_medis ? (
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] sm:text-[10.5px] font-semibold leading-tight whitespace-nowrap",
                                getStatusMedisPillClass(warga.status_medis),
                              )}
                            >
                              {warga.status_medis}
                            </span>
                          ) : (
                            <span className="text-[11px] sm:text-xs lg:text-[11px] xl:text-xs font-medium text-gray-400 text-right">
                              -
                            </span>
                          )}
                        </div>
                      </div>

                      {/* 5. Keaktifan */}
                      <div className="flex items-center justify-between gap-1 sm:gap-1.5">
                        <span className="text-[11px] sm:text-xs lg:text-[11px] xl:text-xs text-gray-400 whitespace-nowrap shrink-0">
                          Keaktifan
                        </span>
                        <span
                          className={cn(
                            "text-[11px] sm:text-xs lg:text-[11px] xl:text-xs font-semibold text-right whitespace-nowrap",
                            getStatusKeaktifanClass(warga.status_keaktifan_warga),
                          )}
                        >
                          {warga.status_keaktifan_warga}
                        </span>
                      </div>

                      {/* 6. RT/RW */}
                      <div className="flex items-center justify-between gap-1 sm:gap-1.5">
                        <span className="text-[11px] sm:text-xs lg:text-[11px] xl:text-xs text-gray-400 whitespace-nowrap shrink-0">
                          RT/RW
                        </span>
                        <span className="text-[11px] sm:text-xs lg:text-[11px] xl:text-xs font-medium text-gray-700 text-right tabular-nums whitespace-nowrap">
                          {warga.rt_rw}
                        </span>
                      </div>
                    </div>

                    {/* Footer: Tombol Edit Status Medis di pojok kanan bawah */}
                    <div className="mt-auto flex items-center justify-end px-2.5 pb-2.5 pt-2 sm:px-3.5 xl:px-4 sm:pb-3 border-t border-gray-100/80">
                      <Button
                        id={`btn-edit-status-medis-${warga.id}`}
                        type="button"
                        size="sm"
                        variant="default"
                        onClick={() => setSelectedWarga(warga)}
                        className="h-7 sm:h-8 rounded-lg px-2 sm:px-2.5 text-[10.5px] sm:text-[11px] font-semibold gap-1 shrink-0 whitespace-nowrap"
                      >
                        <PencilLine className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                        <span>Edit Status Medis</span>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </CardGrid>
          )}
        </div>

        {/* ── Pop-up Edit Status Medis & Riwayat ── */}
        <StatusMedisModal
          isOpen={selectedWarga !== null}
          warga={selectedWarga}
          aturanStatusUsia={aturanStatusUsia}
          onClose={() => setSelectedWarga(null)}
          onUpdated={() => {
            fetchStatusMedisData(true);
          }}
          onRefreshList={() => {
            fetchStatusMedisData(true, true);
          }}
        />
      </div>
    </MenuPage>
  );
}
