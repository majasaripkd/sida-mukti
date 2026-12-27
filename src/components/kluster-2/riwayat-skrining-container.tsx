"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  FileSpreadsheet,
  Eye,
  Edit,
  ClipboardList,
  AlertCircle,
  AlertTriangle,
  Loader2,
  ArrowUpDown,
  X,
  ChevronDown,
  Filter,
  Calendar,
  Lock,
  RotateCcw,
  Activity,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { DatepickerDMY, formatToDMY } from "@/components/ui/datepicker-dmy";
import { NikSementaraBadge } from "@/components/ui/nik-sementara-badge";
import { ModalEksporExcel } from "@/components/laporan/modal-ekspor-excel";
import { ModalPengingatSkrining } from "./modal-pengingat-skrining";
import { ModalDetailSkrining } from "./modal-detail-skrining";
import { ModalEditSkrining } from "./modal-edit-skrining";
import { CardActions } from "@/components/ui/card-actions";
import {
  formatHeaderSyncTimeWib,
  useRegisterHeaderSync,
} from "@/components/header-sync-provider";
import {
  OperationalCardSkeleton,
  OP_REVEAL_DELAY,
  cardStaggerStyle,
  revealStyle,
} from "@/components/ui/stagger";
import {
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  safeAbortController,
} from "@/lib/fetch-client";
import { formatTerakhirDiubah } from "@/lib/petugas-format";
import { getTodayJakartaDateString, isRecordBulanLalu, cn } from "@/lib/utils";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import {
  buildRtFilterOptions,
  buildRwFilterOptions,
} from "@/lib/wilayah-config";
import type { AturanStatusUsiaItem } from "@/lib/status-usia-config";
import type {
  RiwayatPeriodeFilter,
  RiwayatSkriningK2Item,
  RiwayatSkriningK2Response,
  RiwayatStatusKlinisFilter,
} from "@/server/skrining";

export const SASARAN_K2_OPTIONS = [
  { value: "ALL", label: "Semua Sasaran K2" },
  { value: "Bayi", label: "Bayi" },
  { value: "Balita", label: "Balita" },
  { value: "Apras", label: "Apras" },
  { value: "Anak", label: "Anak" },
  { value: "Remaja", label: "Remaja" },
  { value: "Ibu Hamil", label: "Ibu Hamil" },
  { value: "Ibu Nifas", label: "Ibu Nifas" },
  { value: "Ibu Menyusui", label: "Ibu Menyusui" },
] as const;

export const STATUS_KLINIS_OPTIONS = [
  { value: "ALL", label: "Semua Status" },
  { value: "RUJUK", label: "Wajib Rujuk" },
  { value: "TBC", label: "TBC Positif" },
  { value: "NORMAL", label: "Normal" },
] as const;

export const SORT_K2_OPTIONS = [
  { value: "A-Z", label: "Nama A-Z" },
  { value: "Z-A", label: "Nama Z-A" },
  { value: "baru-lama", label: "Terbaru Ditambahkan" },
  { value: "lama-baru", label: "Terlama Ditambahkan" },
] as const;

export const RW_K2_OPTIONS = [
  { value: "", label: "Semua RW" },
  { value: "01", label: "RW 01" },
  { value: "02", label: "RW 02" },
  { value: "03", label: "RW 03" },
  { value: "04", label: "RW 04" },
  { value: "05", label: "RW 05" },
] as const;

export const PERIODE_K2_OPTIONS = [
  { value: "HARI_INI", label: "Hari Ini" },
  { value: "MTD", label: "Bulan Ini (MTD)" },
  { value: "YTD", label: "Tahun Ini (YTD)" },
  { value: "SEMUA", label: "Semua" },
] as const;

const PAGE_LIMIT = 16;
const MAX_RELOAD_LIMIT = 100;
const MIN_MANUAL_REFRESH_SPIN_MS = 500;

function formatWaktuSelesai(timestamp: string | null): string {
  if (!timestamp) return "-";
  try {
    return (
      new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(timestamp)) + " WIB"
    );
  } catch {
    return "-";
  }
}

function getRingkasanSkriningK2(
  pendingForms?: string[],
  pendingFormFallback?: string | null,
): string[] {
  const forms =
    pendingForms && pendingForms.length > 0
      ? pendingForms
      : pendingFormFallback
        ? [pendingFormFallback]
        : [];

  const cleaned = Array.from(
    new Set(
      forms
        .map((f) => f.trim().replace(/^Form\s+/i, ""))
        .filter((f) => f.length > 0),
    ),
  );

  return cleaned;
}

export interface RiwayatSkriningKluster2ContainerProps {
  /** Periode awal saat membuka halaman Data Riwayat K2 (default: "HARI_INI"). */
  initialPeriode?: RiwayatPeriodeFilter;
  /** Disertakan untuk kompatibilitas; halaman Data Riwayat selalu tampil tanpa tab bar. */
  hideTabBar?: boolean;
  /** Opsional: aturan Status Usia aktif untuk penentuan form awal modal. */
  initialAturanStatusUsia?: readonly AturanStatusUsiaItem[] | null;
}

export function RiwayatSkriningKluster2Container({
  initialPeriode = "HARI_INI",
  initialAturanStatusUsia,
}: Readonly<RiwayatSkriningKluster2ContainerProps> = {}) {
  const router = useRouter();
  const todayWib = getTodayJakartaDateString();

  // Filter & Search State
  const { wilayah: wilayahOptions } = useWilayahOptions();
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [sasaranFilter, setSasaranFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<RiwayatStatusKlinisFilter>("ALL");
  const [rwFilter, setRwFilter] = useState<string>("");
  const [rtFilter, setRtFilter] = useState<string>("");
  const [periodeFilter, setPeriodeFilter] = useState<RiwayatPeriodeFilter>(initialPeriode);
  const [tanggalSelesaiFilter, setTanggalSelesaiFilter] = useState<string>("");
  const [sortOrder, setSortOrder] = useState<"baru-lama" | "lama-baru" | "A-Z" | "Z-A">("A-Z");

  // Data State
  const [items, setItems] = useState<RiwayatSkriningK2Item[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const pageRef = useRef<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [lastSyncTime, setLastSyncTime] = useState<string>("");
  const [showExportTooltip, setShowExportTooltip] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Modal States
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const [pengingatModalOpen, setPengingatModalOpen] = useState<boolean>(false);
  const [selectedPengingatWarga, setSelectedPengingatWarga] = useState<{
    nama: string;
    nik: string;
    sasaran: string;
    pendingForm: string | null;
  } | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);

  const [detailModalOpen, setDetailModalOpen] = useState<boolean>(false);
  const [selectedDetailItem, setSelectedDetailItem] = useState<RiwayatSkriningK2Item | null>(null);

  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [selectedEditItem, setSelectedEditItem] = useState<RiwayatSkriningK2Item | null>(null);

  // Dropdown State untuk daftar kewajiban skrining tahunan belum selesai
  const [openDropdownId, setOpenDropdownId] = useState<number | null>(null);

  useEffect(() => {
    if (openDropdownId === null) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest(`[data-dropdown-container="${openDropdownId}"]`)) {
        setOpenDropdownId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenDropdownId(null);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openDropdownId]);

  const isLoadingRef = useRef(isLoading);
  isLoadingRef.current = isLoading;
  const isLoadingMoreRef = useRef(isLoadingMore);
  isLoadingMoreRef.current = isLoadingMore;
  const isRefreshingRef = useRef(isRefreshing);
  isRefreshingRef.current = isRefreshing;

  const isAnyModalOpen =
    isExportOpen ||
    pengingatModalOpen ||
    detailModalOpen ||
    editModalOpen ||
    Boolean(conflictMessage);
  const isAnyModalOpenRef = useRef(isAnyModalOpen);
  isAnyModalOpenRef.current = isAnyModalOpen;

  const abortControllerRef = useRef<AbortController | null>(null);
  const latestRequestIdRef = useRef<number>(0);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const consecutiveSilentErrorsRef = useRef<number>(0);

  const clearRefreshTimer = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const handleOnlineStatus = () => setIsOnline(true);
    const handleOfflineStatus = () => setIsOnline(false);
    window.addEventListener("online", handleOnlineStatus);
    window.addEventListener("offline", handleOfflineStatus);

    return () => {
      isMountedRef.current = false;
      clearRefreshTimer();
      safeAbortController(abortControllerRef.current);
      abortControllerRef.current = null;
      window.removeEventListener("online", handleOnlineStatus);
      window.removeEventListener("offline", handleOfflineStatus);
    };
  }, [clearRefreshTimer]);

  // Infinite Scroll Sentinel
  const sentinelRef = useRef<HTMLDivElement>(null);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Debounce search query 350 ms
  useEffect(() => {
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      pageRef.current = 1;
    }, 350);
    return () => {
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    };
  }, [searchQuery]);

  const handleClearSearch = useCallback(() => {
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    setSearchQuery("");
    setDebouncedSearch("");
    pageRef.current = 1;
  }, []);

  // Reset page saat filter berubah
  useEffect(() => {
    pageRef.current = 1;
  }, [
    sasaranFilter,
    statusFilter,
    rwFilter,
    rtFilter,
    periodeFilter,
    tanggalSelesaiFilter,
    sortOrder,
  ]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    sasaranFilter !== "ALL" ||
    statusFilter !== "ALL" ||
    rwFilter !== "" ||
    rtFilter !== "" ||
    periodeFilter !== "HARI_INI" ||
    tanggalSelesaiFilter !== "" ||
    sortOrder !== "A-Z";

  const handleResetFilters = useCallback(() => {
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    setSearchQuery("");
    setDebouncedSearch("");
    setSasaranFilter("ALL");
    setStatusFilter("ALL");
    setRwFilter("");
    setRtFilter("");
    setPeriodeFilter("HARI_INI");
    setTanggalSelesaiFilter("");
    setSortOrder("A-Z");
    setOpenDropdownId(null);
    pageRef.current = 1;
  }, []);

  const shouldPollRealtime = !tanggalSelesaiFilter && periodeFilter === "HARI_INI";
  const isTodayExportMode =
    tanggalSelesaiFilter === todayWib ||
    (!tanggalSelesaiFilter && periodeFilter === "HARI_INI");

  // Fetch Data Function
  const fetchData = useCallback(
    async (
      currentPage = 1,
      append = false,
      isManualRefresh = false,
      isSilent = false,
      overrideLimit?: number,
    ) => {
      if (isSilent && typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }

      const requestId = ++latestRequestIdRef.current;
      const refreshStartedAt = isManualRefresh ? Date.now() : 0;

      if (isManualRefresh) {
        clearRefreshTimer();
        isRefreshingRef.current = true;
        setIsRefreshing(true);
      } else if (isSilent) {
        // Polling background diam-diam: jangan memicu isLoading agar kartu tidak berkedip
      } else {
        if (!append) {
          clearRefreshTimer();
          if (isRefreshingRef.current) {
            isRefreshingRef.current = false;
            setIsRefreshing(false);
          }
        }
        if (currentPage === 1 && !append) {
          isLoadingRef.current = true;
          setIsLoading(true);
        } else {
          isLoadingMoreRef.current = true;
          setIsLoadingMore(true);
        }
      }

      safeAbortController(abortControllerRef.current);
      const requestController = new AbortController();
      abortControllerRef.current = requestController;

      const isLatestActiveRequest = () =>
        isMountedRef.current &&
        latestRequestIdRef.current === requestId &&
        abortControllerRef.current === requestController &&
        !requestController.signal.aborted;

      try {
        const effectiveLimit = overrideLimit ?? PAGE_LIMIT;
        const params = new URLSearchParams({
          page: String(currentPage),
          limit: String(effectiveLimit),
          sort: sortOrder,
        });

        if (debouncedSearch) params.set("search", debouncedSearch);
        if (sasaranFilter !== "ALL") params.set("sasaran", sasaranFilter);
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (rwFilter) params.set("rw", rwFilter);
        if (rtFilter) params.set("rt", rtFilter);
        if (tanggalSelesaiFilter) {
          params.set("tanggal_selesai", tanggalSelesaiFilter);
        } else {
          params.set("periode", periodeFilter);
        }

        const res = await fetchClient(`/api/skrining/kluster-2/riwayat?${params.toString()}`, {
          cache: "no-store",
          retries: isSilent ? 0 : 1,
          timeoutMs: 12_000,
          signal: requestController.signal,
          errorContext: "RiwayatSkriningK2.fetchData",
        });

        if (!res.ok) {
          throw new Error("Gagal memuat data riwayat skrining.");
        }

        const data = (await res.json()) as RiwayatSkriningK2Response;

        if (!isLatestActiveRequest()) {
          return;
        }

        if (append) {
          setItems((prev) => {
            const existingIds = new Set(prev.map((i) => i.hasilSkriningId));
            const newItems = data.items.filter((i) => !existingIds.has(i.hasilSkriningId));
            return [...prev, ...newItems];
          });
        } else {
          setItems(data.items);
        }
        setTotal(data.total);
        setHasMore(data.hasMore);
        setErrorMessage(null);
        setIsOnline(true);
        setLastSyncTime(formatHeaderSyncTimeWib());
        consecutiveSilentErrorsRef.current = 0;
      } catch (err: unknown) {
        if (!isLatestActiveRequest() || isAbortError(err)) {
          return;
        }
        setIsOnline(false);
        if (isSilent) {
          consecutiveSilentErrorsRef.current += 1;
          return;
        }
        setErrorMessage(
          getFriendlyErrorMessage(
            err,
            "Terjadi kesalahan saat memuat data.",
            "RiwayatSkriningK2.fetchData",
          ),
        );
      } finally {
        const isCurrentActiveRequest = isLatestActiveRequest();
        if (abortControllerRef.current === requestController) {
          abortControllerRef.current = null;
        }
        if (isCurrentActiveRequest) {
          if (!isSilent) {
            isLoadingRef.current = false;
            isLoadingMoreRef.current = false;
            setIsLoading(false);
            setIsLoadingMore(false);
          }
          if (isManualRefresh) {
            const elapsedMs = Date.now() - refreshStartedAt;
            const remainingSpinMs = Math.max(0, MIN_MANUAL_REFRESH_SPIN_MS - elapsedMs);
            if (remainingSpinMs > 0) {
              clearRefreshTimer();
              refreshTimerRef.current = setTimeout(() => {
                refreshTimerRef.current = null;
                if (isMountedRef.current && latestRequestIdRef.current === requestId) {
                  isRefreshingRef.current = false;
                  setIsRefreshing(false);
                }
              }, remainingSpinMs);
            } else {
              isRefreshingRef.current = false;
              setIsRefreshing(false);
            }
          }
        }
      }
    },
    [
      clearRefreshTimer,
      debouncedSearch,
      sasaranFilter,
      statusFilter,
      rwFilter,
      rtFilter,
      periodeFilter,
      tanggalSelesaiFilter,
      sortOrder,
    ],
  );

  // Refresh manual reset ke halaman 1
  const handleManualRefresh = useCallback(() => {
    pageRef.current = 1;
    void fetchData(1, false, true);
  }, [fetchData]);

  // Reload aman setelah Edit tanpa menghapus halaman 1..N-1 yang sudah dimuat
  const handleAfterEditSaved = useCallback(() => {
    const desiredLimit = pageRef.current * PAGE_LIMIT;
    if (desiredLimit <= MAX_RELOAD_LIMIT) {
      void fetchData(1, false, true, false, desiredLimit);
    } else {
      pageRef.current = 1;
      void fetchData(1, false, true, false, PAGE_LIMIT);
    }
  }, [fetchData]);

  useRegisterHeaderSync({
    buttonId: "btn-segarkan-k2",
    connectionText: !isOnline
      ? "Terputus — Menyambungkan ulang..."
      : shouldPollRealtime
        ? "Tersinkron dengan data riwayat skrining Kluster 2 terbaru secara real-time."
        : "Tersinkron dengan data riwayat skrining Kluster 2 terbaru.",
    isLoading: isRefreshing,
    isOnline,
    lastSyncTime,
    refreshLabel: "Segarkan",
    onRefresh: handleManualRefresh,
  });

  // Fetch awal & saat filter berubah
  useEffect(() => {
    void fetchData(1, false);
  }, [fetchData]);

  // Polling Real-Time bersyarat HANYA saat periode aktif mencakup hari ini (HARI_INI tanpa tanggal selesai spesifik)
  useEffect(() => {
    if (!shouldPollRealtime) return;

    let timerId: ReturnType<typeof setTimeout> | null = null;
    let isEffectActive = true;

    const clearTimer = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    };

    const getPollDelay = () => {
      const isHidden = typeof document !== "undefined" && document.hidden;
      const errCount = consecutiveSilentErrorsRef.current;
      const baseOrBackoff =
        errCount > 0 ? Math.min(5_000 * 2 ** (errCount - 1), 30_000) : 5_000;
      return isHidden ? Math.max(baseOrBackoff, 20_000) : baseOrBackoff;
    };

    const runBackgroundSyncIfAllowed = async () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "visible" &&
        (typeof navigator === "undefined" || navigator.onLine !== false) &&
        !isAnyModalOpenRef.current &&
        !isLoadingRef.current &&
        !isLoadingMoreRef.current &&
        !isRefreshingRef.current &&
        pageRef.current === 1
      ) {
        await fetchData(1, false, false, true);
      }
    };

    const scheduleNext = () => {
      clearTimer();
      if (!isEffectActive) return;
      timerId = setTimeout(async () => {
        if (!isEffectActive) return;
        await runBackgroundSyncIfAllowed();
        if (isEffectActive) {
          scheduleNext();
        }
      }, getPollDelay());
    };

    scheduleNext();

    const handleVisibilityChange = () => {
      if (!isEffectActive) return;
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        consecutiveSilentErrorsRef.current = 0;
        clearTimer();
        void runBackgroundSyncIfAllowed().then(() => {
          if (isEffectActive) scheduleNext();
        });
      } else {
        scheduleNext();
      }
    };

    const handleOnline = () => {
      if (!isEffectActive) return;
      consecutiveSilentErrorsRef.current = 0;
      clearTimer();
      void runBackgroundSyncIfAllowed().then(() => {
        if (isEffectActive) scheduleNext();
      });
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);

    return () => {
      isEffectActive = false;
      clearTimer();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
    };
  }, [shouldPollRealtime, fetchData]);

  // Infinite scroll observer
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || isLoading || isLoadingMore || isRefreshing) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const firstEntry = entries[0];
        if (
          firstEntry &&
          firstEntry.isIntersecting &&
          hasMore &&
          !isLoadingRef.current &&
          !isLoadingMoreRef.current &&
          !isRefreshingRef.current
        ) {
          const nextPage = pageRef.current + 1;
          pageRef.current = nextPage;
          void fetchData(nextPage, true);
        }
      },
      { threshold: 0.1 },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, isLoading, isLoadingMore, isRefreshing, fetchData]);

  // Handler Aksi "Skrining" (peringatan konflik memakai Modal UI)
  const handleAksiSkrining = async (item: RiwayatSkriningK2Item) => {
    try {
      const res = await fetchClient(
        `/api/skrining/kluster-2/kewajiban?warga_id=${item.wargaId}&riwayat_pendaftaran_id=${item.id}`,
        {
          cache: "no-store",
          retries: 1,
          timeoutMs: 8_000,
          errorContext: "RiwayatSkriningK2.kewajiban",
        },
      );
      if (res.ok) {
        const data = await res.json();

        if (!data.canOpenForm && data.conflictMessage) {
          setConflictMessage(String(data.conflictMessage));
          return;
        }

        if (data.canOpenForm && data.antreanId) {
          router.push(`/meja-kluster-2/form-skrining?antrean=${data.antreanId}`);
          return;
        }

        setSelectedPengingatWarga({
          nama: data.nama || item.nama,
          nik: data.nik || item.nik,
          sasaran: data.sasaran || item.sasaran_saat_daftar,
          pendingForm: data.pendingForm || item.pendingForm || null,
        });
        setPengingatModalOpen(true);
        return;
      }
    } catch (err) {
      console.warn("Live validation warning, falling back to cached queue state:", err);
    }

    if (
      item.activeQueue &&
      (item.activeQueue.status === "DIPANGGIL" || item.activeQueue.status === "SEDANG_DIPERIKSA")
    ) {
      router.push(`/meja-kluster-2/form-skrining?antrean=${item.activeQueue.id}`);
    } else {
      setSelectedPengingatWarga({
        nama: item.nama,
        nik: item.nik,
        sasaran: item.sasaran_saat_daftar,
        pendingForm: item.pendingForm,
      });
      setPengingatModalOpen(true);
    }
  };

  const rwK2Options = buildRwFilterOptions(wilayahOptions, {
    allValue: "",
    allLabel: "Semua RW",
  });
  const rtK2Options = buildRtFilterOptions(wilayahOptions, rwFilter, {
    allValue: "",
    allLabel: "Semua RT",
  });

  const activeSasaranLabel =
    SASARAN_K2_OPTIONS.find((opt) => opt.value === sasaranFilter)?.label || "Semua Sasaran K2";
  const activeStatusLabel =
    STATUS_KLINIS_OPTIONS.find((opt) => opt.value === statusFilter)?.label || "Semua Status";
  const activeSortLabel =
    SORT_K2_OPTIONS.find((opt) => opt.value === sortOrder)?.label || "Nama A-Z";
  const activeRwLabel = rwFilter
    ? rwK2Options.find((opt) => opt.value === rwFilter)?.label || `RW ${rwFilter}`
    : "Semua RW";
  const activeRtLabel = rtFilter
    ? rtK2Options.find((opt) => opt.value === rtFilter)?.label || `RT ${rtFilter}`
    : "Semua RT";
  const activePeriodeLabel = tanggalSelesaiFilter
    ? "Mengikuti Tanggal Dipilih"
    : PERIODE_K2_OPTIONS.find((opt) => opt.value === periodeFilter)?.label || "Hari Ini";

  return (
    <div className="space-y-5">
      {/* Toolbar Terpadu (0 Tab): Pencarian, Aksi Ekspor, Reset & Filter */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.banner)}
        className="op-reveal rounded-xl border bg-white p-3.5 shadow-sm space-y-2.5"
      >
        {/* Baris 1: Pencarian, Reset Filter (kondisional), & Ekspor Excel */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          <div className="relative flex-1 min-w-0">
            <label htmlFor="search-k2-riwayat" className="sr-only">
              Pencarian Warga
            </label>
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="search-k2-riwayat"
              type="search"
              placeholder="Cari nama, NIK, atau No. KK"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-9 text-xs placeholder:text-xs h-9 w-full rounded-lg border-input bg-background text-foreground focus:ring-primary focus:border-primary transition-all [&::-webkit-search-cancel-button]:hidden"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                id="search-clear-btn-k2"
                onClick={handleClearSearch}
                className={cn(
                  "absolute right-3 top-1/2 -translate-y-1/2",
                  "flex h-5 w-5 items-center justify-center rounded-full",
                  "text-muted-foreground transition-all duration-300 ease-in-out",
                  "hover:bg-muted hover:text-foreground",
                  "active:scale-90 focus:outline-none focus:ring-1 focus:ring-ring",
                )}
                aria-label="Hapus pencarian"
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>

          {hasActiveFilters && (
            <Button
              type="button"
              id="btn-reset-filter-k2"
              variant="outline"
              onClick={handleResetFilters}
              aria-label="Reset Filter"
              title="Kembalikan filter ke kondisi awal (Hari Ini)"
              className="flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 text-xs font-medium rounded-lg border-gray-300 text-gray-700 hover:bg-gray-50 shrink-0 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Reset Filter</span>
            </Button>
          )}

          {/* Tombol Ekspor Excel (selalu tersedia) */}
          <div className="relative inline-flex shrink-0">
            <Button
              type="button"
              id="btn-ekspor-excel-k2"
              data-testid="btn-ekspor-excel"
              aria-label="Ekspor Excel"
              onClick={() => {
                setShowExportTooltip(false);
                setIsExportOpen(true);
              }}
              onMouseEnter={() => setShowExportTooltip(true)}
              onMouseLeave={() => setShowExportTooltip(false)}
              onFocus={() => setShowExportTooltip(true)}
              onBlur={() => setShowExportTooltip(false)}
              onTouchStart={() => setShowExportTooltip((prev) => !prev)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-1.5 sm:gap-2 text-xs font-semibold shadow-sm h-9 w-9 p-0 sm:w-auto sm:px-3 rounded-lg shrink-0 whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Ekspor Excel</span>
            </Button>
            {showExportTooltip && (
              <div
                role="tooltip"
                className="pointer-events-none absolute bottom-full right-0 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 z-50 mb-1.5 whitespace-nowrap rounded-md bg-gray-800 px-2 py-1 text-xs font-medium text-white shadow-lg animate-in fade-in zoom-in-95 duration-150"
              >
                Ekspor Excel
                <span className="absolute top-full right-2.5 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 border-4 border-transparent border-t-gray-800" />
              </div>
            )}
          </div>
        </div>

        {/* Baris 2: 7 Filter Sejajar Responsif */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-7 gap-2 items-center">
          {/* 1. Filter Sasaran */}
          <div className="group relative w-full min-w-0">
            <Filter
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-10"
            />
            <div className="flex items-center justify-center h-9 w-full rounded-lg border border-input bg-background px-7 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all">
              <span className="truncate">{activeSasaranLabel}</span>
            </div>
            <ChevronDown
              size={14}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-10"
            />
            <select
              id="filter-sasaran-k2"
              value={sasaranFilter}
              aria-label="Filter Sasaran K2"
              onChange={(e) => setSasaranFilter(e.target.value)}
              style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px" }}
              className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
            >
              {SASARAN_K2_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Filter Status Klinis */}
          <div className="group relative w-full min-w-0">
            <Activity
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-10"
            />
            <div
              className={cn(
                "flex items-center justify-center h-9 w-full rounded-lg border border-input bg-background px-7 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                statusFilter === "RUJUK" && "border-rose-200 bg-rose-50/40 text-rose-800",
                statusFilter === "TBC" && "border-blue-200 bg-blue-50/40 text-blue-800",
                statusFilter === "NORMAL" && "border-emerald-200 bg-emerald-50/40 text-emerald-800",
              )}
            >
              <span className="truncate">{activeStatusLabel}</span>
            </div>
            <ChevronDown
              size={14}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-10"
            />
            <select
              id="filter-status-k2"
              value={statusFilter}
              aria-label="Filter Status Klinis K2"
              onChange={(e) => setStatusFilter(e.target.value as RiwayatStatusKlinisFilter)}
              style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px" }}
              className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
            >
              {STATUS_KLINIS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* 3. Filter RW */}
          <div className="group relative w-full min-w-0">
            <Filter
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-10"
            />
            <div className="flex items-center justify-center h-9 w-full rounded-lg border border-input bg-background px-7 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all">
              <span className="truncate">{activeRwLabel}</span>
            </div>
            <ChevronDown
              size={14}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-10"
            />
            <select
              id="filter-rw-k2"
              value={rwFilter}
              aria-label="Filter RW"
              onChange={(e) => {
                const nextRw = e.target.value;
                setRwFilter(nextRw);
                if (rtFilter) {
                  const validRts = buildRtFilterOptions(wilayahOptions, nextRw);
                  if (!validRts.some((opt) => opt.value === rtFilter)) {
                    setRtFilter("");
                  }
                }
              }}
              style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px" }}
              className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
            >
              {rwK2Options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* 4. Filter RT (Berjenjang mengikuti RW) */}
          <div className="group relative w-full min-w-0">
            <Filter
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-10"
            />
            <div
              className={cn(
                "flex items-center justify-center h-9 w-full rounded-lg border border-input bg-background px-7 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                rtFilter && "border-green-200 bg-green-50/20 text-green-800",
              )}
            >
              <span className="truncate">{activeRtLabel}</span>
            </div>
            <ChevronDown
              size={14}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-10"
            />
            <select
              id="filter-rt-k2"
              value={rtFilter}
              aria-label="Filter RT"
              onChange={(e) => setRtFilter(e.target.value)}
              style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px" }}
              className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
            >
              {rtK2Options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* 5. Filter Periode (dinonaktifkan sementara bila Tanggal Selesai dipilih) */}
          <div
            className="group relative w-full min-w-0"
            title={
              tanggalSelesaiFilter
                ? "Mengikuti Tanggal Dipilih — hapus Tanggal Selesai untuk mengaktifkan filter Periode"
                : "Filter Periode Skrining"
            }
          >
            <Calendar
              size={14}
              className={cn(
                "absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none z-10",
                tanggalSelesaiFilter ? "text-gray-400" : "text-muted-foreground",
              )}
            />
            <div
              className={cn(
                "flex items-center justify-center h-9 w-full rounded-lg border px-7 text-xs font-roboto font-medium text-center pointer-events-none transition-all",
                tanggalSelesaiFilter
                  ? "border-dashed border-gray-300 bg-gray-100 text-gray-500"
                  : "border-input bg-background text-foreground group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary",
              )}
            >
              <span className="truncate">{activePeriodeLabel}</span>
            </div>
            <ChevronDown
              size={14}
              className={cn(
                "absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none z-10",
                tanggalSelesaiFilter ? "text-gray-400" : "text-muted-foreground",
              )}
            />
            <select
              id="filter-periode-k2"
              value={periodeFilter}
              disabled={Boolean(tanggalSelesaiFilter)}
              aria-label="Filter Periode Skrining"
              onChange={(e) => setPeriodeFilter(e.target.value as RiwayatPeriodeFilter)}
              style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px" }}
              className={cn(
                "filter-select-options absolute inset-0 w-full h-full opacity-0 rounded-lg focus:outline-none font-roboto text-xs",
                tanggalSelesaiFilter ? "cursor-not-allowed" : "cursor-pointer",
              )}
            >
              {PERIODE_K2_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* 6. Filter Tanggal Selesai */}
          <div className="w-full min-w-0">
            <label htmlFor="filter-tanggal-selesai" className="sr-only">
              Tanggal Selesai Skrining
            </label>
            <DatepickerDMY
              id="filter-tanggal-selesai"
              value={tanggalSelesaiFilter}
              onChange={(newVal) => setTanggalSelesaiFilter(newVal)}
              placeholder="Tanggal Selesai"
              ariaLabel="Filter Tanggal Selesai Skrining (tanggal/bulan/tahun)"
              align="right"
              centered
              triggerClassName="rounded-lg border-input bg-background text-xs font-roboto font-medium text-foreground px-7 h-9 focus:border-primary focus:ring-primary"
            />
          </div>

          {/* 7. Sorting */}
          <div className="group relative w-full min-w-0 col-span-2 sm:col-span-1">
            <ArrowUpDown
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-10"
            />
            <div className="flex items-center justify-center h-9 w-full rounded-lg border border-input bg-background px-7 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all">
              <span className="truncate">{activeSortLabel}</span>
            </div>
            <ChevronDown
              size={14}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-10"
            />
            <select
              id="sort-k2"
              value={sortOrder}
              aria-label="Urutkan Data"
              onChange={(e) =>
                setSortOrder(e.target.value as "baru-lama" | "lama-baru" | "A-Z" | "Z-A")
              }
              style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px" }}
              className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
            >
              {SORT_K2_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Error State */}
      {errorMessage && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Card View Utama */}
      <div className="space-y-3 min-h-[360px]">
        <div
          style={revealStyle(20)}
          className="op-reveal flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 px-1"
        >
          <span>
            Menampilkan <strong className="text-gray-900">{items.length}</strong> dari{" "}
            <strong className="text-gray-900">{total}</strong> riwayat skrining
            {isRefreshing && (
              <Loader2
                size={12}
                className="inline animate-spin text-emerald-600 ml-1.5 align-middle"
                aria-label="Menyinkronkan data"
              />
            )}
          </span>
          {tanggalSelesaiFilter ? (
            <span className="text-[11px] font-medium text-emerald-700">
              Difilter berdasarkan tanggal selesai {formatToDMY(tanggalSelesaiFilter)}
            </span>
          ) : (
            <span className="text-[11px] text-gray-400">
              Periode: {activePeriodeLabel}
            </span>
          )}
        </div>

        {isLoading ? (
          <OperationalCardSkeleton
            count={8}
            bodyRows={3}
            showFooter={true}
            baseDelayMs={20}
            gridClassName="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
          />
        ) : items.length === 0 ? (
          <div
            style={revealStyle(45)}
            className="op-reveal flex flex-col items-center justify-center rounded-2xl border border-dashed border-gray-300 bg-gray-50/50 p-12 text-center"
          >
            <ClipboardList className="h-10 w-10 text-gray-400 mb-3" />
            <h3 className="text-sm font-semibold text-gray-900 mb-1">
              Tidak Ada Data Riwayat Skrining
            </h3>
            <p className="text-xs text-gray-500 max-w-sm">
              {!tanggalSelesaiFilter && periodeFilter === "HARI_INI"
                ? "Belum ada data skrining Kluster 2 yang diselesaikan hari ini. Ubah filter Periode untuk melihat data sebelumnya."
                : "Tidak ada data riwayat skrining Kluster 2 yang sesuai dengan filter pencarian."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {items.map((item, cardIdx) => {
              const cardId = item.hasilSkriningId || item.id;
              const isDropdownOpen = openDropdownId === cardId;
              const isBulanLalu = item.isBulanLalu ?? isRecordBulanLalu(item.tanggal_kunjungan);
              const isTodayVisit = item.tanggal_kunjungan === todayWib;
              const pendingLabels = getRingkasanSkriningK2(item.pendingForms, item.pendingForm);
              const auditText =
                item.pengeditNamaSnapshot && item.diperbaruiPada
                  ? formatTerakhirDiubah(
                      item.pengeditNamaSnapshot,
                      item.pengeditModul,
                      item.diperbaruiPada,
                    )
                  : null;

              return (
                <div
                  key={cardId}
                  style={cardStaggerStyle(cardIdx, {
                    baseDelayMs: 30,
                    stepMs: 32,
                    maxDelayMs: 256,
                    batchSize: 16,
                  })}
                  className={cn(
                    "op-reveal group relative flex flex-col justify-between rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-emerald-300 hover:shadow-md hover:z-20 focus-within:z-20",
                    isDropdownOpen ? "z-30" : "z-0",
                  )}
                >
                  <div className="space-y-2">
                    {/* Header Card: Lock indicator periode lalu & Sasaran */}
                    <div className="flex items-center justify-between gap-2">
                      {isBulanLalu ? (
                        <span
                          className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600"
                          title="Data periode bulan lalu terkunci dan tidak dapat diubah"
                        >
                          <Lock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                          <span>Terkunci</span>
                        </span>
                      ) : (
                        <span />
                      )}
                      <Badge variant="outline" className="text-[10px] font-medium shrink-0">
                        {item.sasaran_saat_daftar}
                      </Badge>
                    </div>

                    {/* Nama Warga & NIK + Badge NIK Sementara */}
                    <div>
                      <h4
                        className="text-sm font-bold text-gray-900 line-clamp-1 group-hover:text-emerald-700"
                        title={item.nama}
                      >
                        {item.nama}
                      </h4>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-mono text-xs text-gray-500">{item.nik}</p>
                        {item.nik?.startsWith("99") && <NikSementaraBadge />}
                      </div>
                    </div>

                    {/* Badge Klinis Ringkas: Wajib Rujuk & TBC Positif */}
                    {(item.kesimpulan_rujukan || item.indikator_tbc_positif) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.kesimpulan_rujukan && (
                          <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                            Wajib Rujuk
                          </span>
                        )}
                        {item.indikator_tbc_positif && (
                          <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                            TBC Positif
                          </span>
                        )}
                      </div>
                    )}

                    {/* Form Skrining & Tanggal */}
                    <div className="space-y-1 rounded-lg bg-gray-50 p-2.5 text-xs text-gray-600">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-gray-400">Form:</span>
                        <span className="font-medium text-gray-800 text-right truncate max-w-[140px]">
                          {item.kategori_form_skrining.replace("Form ", "")}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-gray-400">Tgl Kunjungan:</span>
                        <span className="font-medium text-gray-700">
                          {formatToDMY(item.tanggal_kunjungan)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-gray-400">Waktu Selesai:</span>
                        <span className="font-medium text-gray-700">
                          {formatWaktuSelesai(item.waktu_selesai)}
                        </span>
                      </div>
                    </div>

                    {/* Ringkasan Audit Perubahan (proporsional, hanya jika pernah diubah) */}
                    {auditText && (
                      <p
                        className="text-[10px] text-gray-400 truncate"
                        title={`Terakhir diubah: ${auditText}`}
                      >
                        Diubah: {auditText}
                      </p>
                    )}

                    {/* Status Kewajiban Tahunan (dinamis dari item.pendingForms) */}
                    {item.hasPendingAnnualScreening && pendingLabels.length > 0 && (
                      <div
                        className="relative inline-block text-left pt-0.5"
                        data-dropdown-container={cardId}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenDropdownId((prev) => (prev === cardId ? null : cardId));
                          }}
                          className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/20 hover:bg-amber-100/80 transition-colors focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer select-none"
                          aria-expanded={isDropdownOpen}
                          aria-haspopup="true"
                          title="Daftar skrining tahunan yang belum dilakukan"
                        >
                          <span>Kewajiban Tahunan</span>
                          <ChevronDown
                            className={cn(
                              "h-3 w-3 text-amber-700 transition-transform duration-200",
                              isDropdownOpen && "rotate-180",
                            )}
                            aria-hidden="true"
                          />
                        </button>

                        {isDropdownOpen && (
                          <div
                            className="absolute left-0 top-full mt-1.5 min-w-[170px] rounded-lg border border-gray-200 bg-white py-1 shadow-lg ring-1 ring-black/5 z-30 animate-in fade-in zoom-in-95 duration-150"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="px-3 py-1.5 text-[10px] font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100 bg-gray-50/75 rounded-t-lg">
                              Belum Dilakukan
                            </div>
                            <ul className="py-1" role="list">
                              {pendingLabels.map((namaSkrining) => (
                                <li
                                  key={namaSkrining}
                                  className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                                >
                                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" />
                                  <span className="truncate">{namaSkrining}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Tombol Aksi */}
                  <div className="mt-4 flex items-center justify-end border-t border-gray-100 pt-3">
                    <CardActions
                      idPrefix={String(item.hasilSkriningId || item.id)}
                      actions={[
                        {
                          type: "edit",
                          label: isBulanLalu
                            ? "Terkunci — hasil skrining bulan lalu tidak dapat diubah"
                            : "Edit Hasil Skrining",
                          icon: isBulanLalu ? (
                            <Lock className="h-3.5 w-3.5" />
                          ) : (
                            <Edit className="h-4 w-4" />
                          ),
                          disabled: isBulanLalu,
                          tooltip: isBulanLalu
                            ? "Terkunci — hasil skrining bulan lalu tidak dapat diubah"
                            : "Edit Hasil Skrining",
                          onClick: () => {
                            setSelectedEditItem(item);
                            setEditModalOpen(true);
                          },
                          className:
                            "border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:bg-gray-50 hover:text-gray-900 rounded-lg shadow-xs",
                        },
                        {
                          type: "lihat",
                          label: "Lihat Rincian Skrining",
                          icon: <Eye className="h-4 w-4" />,
                          onClick: () => {
                            setSelectedDetailItem(item);
                            setDetailModalOpen(true);
                          },
                          className:
                            "border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:bg-gray-50 hover:text-gray-900 rounded-lg shadow-xs",
                        },
                        {
                          type: "skrining",
                          label: "Lakukan Skrining Susulan Tahunan",
                          icon: <ClipboardList className="h-4 w-4" />,
                          show: isTodayVisit && item.hasPendingAnnualScreening,
                          onClick: () => handleAksiSkrining(item),
                          className:
                            "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 hover:border-emerald-700 rounded-lg shadow-xs",
                        },
                      ]}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Infinite Scroll Sentinel */}
        <div ref={sentinelRef} className="py-2 text-center">
          {isLoadingMore && (
            <div className="flex items-center justify-center gap-2 text-xs text-gray-500">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
              <span>Memuat data berikutnya...</span>
            </div>
          )}
        </div>
      </div>

      {/* Modal Peringatan Konflik Antrean */}
      <Modal
        isOpen={Boolean(conflictMessage)}
        onClose={() => setConflictMessage(null)}
        size="sm"
        title={
          <div className="flex items-center gap-2 text-amber-800">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
            <span className="text-base font-bold">Antrean Sedang Dilayani</span>
          </div>
        }
        footer={
          <div className="flex justify-end">
            <Button
              type="button"
              onClick={() => setConflictMessage(null)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-5"
            >
              Saya Mengerti
            </Button>
          </div>
        }
      >
        <p className="text-xs sm:text-sm text-gray-700 leading-relaxed">{conflictMessage}</p>
      </Modal>

      {/* Modal Pengingat Skrining Tahunan */}
      <ModalPengingatSkrining
        isOpen={pengingatModalOpen}
        onClose={() => {
          setPengingatModalOpen(false);
          setSelectedPengingatWarga(null);
        }}
        warga={selectedPengingatWarga}
      />

      {/* Modal Lihat Detail Skrining */}
      <ModalDetailSkrining
        isOpen={detailModalOpen}
        onClose={() => {
          setDetailModalOpen(false);
          setSelectedDetailItem(null);
        }}
        initialItem={selectedDetailItem}
        aturanStatusUsia={initialAturanStatusUsia}
      />

      {/* Modal Edit Skrining */}
      <ModalEditSkrining
        isOpen={editModalOpen}
        onClose={() => {
          setEditModalOpen(false);
          setSelectedEditItem(null);
        }}
        initialItem={selectedEditItem}
        aturanStatusUsia={initialAturanStatusUsia}
        onSaved={handleAfterEditSaved}
      />

      {/* Modal Ekspor Excel */}
      <ModalEksporExcel
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        kategori="K2"
        mode={isTodayExportMode ? "riwayat-hari-ini" : "arsip"}
        defaultRw={rwFilter || "SEMUA"}
      />
    </div>
  );
}
