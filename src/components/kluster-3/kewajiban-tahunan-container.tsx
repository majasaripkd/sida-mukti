"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  Eye,
  ClipboardList,
  AlertCircle,
  AlertTriangle,
  Loader2,
  ArrowUpDown,
  X,
  ChevronDown,
  Filter,
  RotateCcw,
  CalendarClock,
  Info,
  FileText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { formatToDMY } from "@/components/ui/datepicker-dmy";
import { NikSementaraBadge } from "@/components/ui/nik-sementara-badge";
import { CardActions } from "@/components/ui/card-actions";
import { ModalPengingatSkrining } from "./modal-pengingat-skrining";
import { ModalDetailSkrining } from "./modal-detail-skrining";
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
import { cn } from "@/lib/utils";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import {
  buildRtFilterOptions,
  buildRwFilterOptions,
} from "@/lib/wilayah-config";
import type {
  KewajibanTahunanItem,
  KewajibanTahunanResponse,
  RiwayatSkriningK3Item,
} from "@/server/skrining";

const SASARAN_KEWAJIBAN_K3_OPTIONS = [
  { value: "ALL", label: "Semua Sasaran K3" },
  { value: "Dewasa", label: "Dewasa" },
  { value: "Lansia", label: "Lansia" },
] as const;

const FORM_BELUM_TUNTAS_K3_OPTIONS = [
  { value: "ALL", label: "Semua Form" },
  { value: "Form Kesehatan Jiwa", label: "Kesehatan Jiwa" },
  { value: "Form SKILAS", label: "SKILAS" },
  { value: "Form AKS", label: "AKS" },
] as const;

const SORT_KEWAJIBAN_OPTIONS = [
  { value: "A-Z", label: "Nama A-Z" },
  { value: "Z-A", label: "Nama Z-A" },
  { value: "baru-lama", label: "Kunjungan Terbaru" },
  { value: "lama-baru", label: "Kunjungan Terlama" },
] as const;

const PAGE_LIMIT = 16;
const MIN_MANUAL_REFRESH_SPIN_MS = 500;

function toDetailItemK3(item: KewajibanTahunanItem): RiwayatSkriningK3Item {
  return {
    id: item.riwayatPendaftaranId,
    hasilSkriningId: item.hasilSkriningId,
    wargaId: item.wargaId,
    nama: item.nama,
    nik: item.nik,
    no_kk: item.no_kk,
    jenis_kelamin: item.jenis_kelamin,
    tanggal_lahir: item.tanggal_lahir,
    rt_rw: item.rt_rw,
    sasaran_saat_daftar: item.sasaran_terkini,
    waktu_selesai: item.waktu_selesai_terakhir,
    tanggal_kunjungan: item.tanggal_kunjungan_terakhir,
    kategori_form_skrining: item.kategori_form_terakhir,
    payload_jawaban: {},
    kesimpulan_rujukan: false,
    indikator_tbc_positif: false,
    hasPendingAnnualScreening: true,
    pendingForms: item.pendingForms,
    pendingForm: item.pendingForm,
    activeQueue: item.activeQueue,
  };
}

function formatPendingBadgeLabel(formName: string): string {
  return formName.replace(/^Form\s+/i, "");
}

export function KewajibanTahunanKluster3Container() {
  const router = useRouter();
  const { wilayah: wilayahOptions } = useWilayahOptions();

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [sasaranFilter, setSasaranFilter] = useState<string>("ALL");
  const [formFilter, setFormFilter] = useState<string>("ALL");
  const [rwFilter, setRwFilter] = useState<string>("");
  const [rtFilter, setRtFilter] = useState<string>("");
  const [sortOrder, setSortOrder] = useState<"A-Z" | "Z-A" | "baru-lama" | "lama-baru">("A-Z");

  const [items, setItems] = useState<KewajibanTahunanItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [tahunBerjalan, setTahunBerjalan] = useState<number>(new Date().getFullYear());
  const [hasMore, setHasMore] = useState<boolean>(false);
  const pageRef = useRef<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [lastSyncTime, setLastSyncTime] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [pengingatModalOpen, setPengingatModalOpen] = useState<boolean>(false);
  const [selectedPengingatWarga, setSelectedPengingatWarga] = useState<{
    nama: string;
    nik: string;
    sasaran: string;
    pendingForms: string[];
    pendingForm: string | null;
    canOpenForm?: boolean;
    antreanId?: string | null;
  } | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);

  const [detailModalOpen, setDetailModalOpen] = useState<boolean>(false);
  const [selectedDetailItem, setSelectedDetailItem] = useState<RiwayatSkriningK3Item | null>(null);

  const isLoadingRef = useRef(isLoading);
  isLoadingRef.current = isLoading;
  const isLoadingMoreRef = useRef(isLoadingMore);
  isLoadingMoreRef.current = isLoadingMore;
  const isRefreshingRef = useRef(isRefreshing);
  isRefreshingRef.current = isRefreshing;

  const abortControllerRef = useRef<AbortController | null>(null);
  const latestRequestIdRef = useRef<number>(0);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const clearRefreshTimer = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      isMountedRef.current = false;
      clearRefreshTimer();
      safeAbortController(abortControllerRef.current);
      abortControllerRef.current = null;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [clearRefreshTimer]);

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

  useEffect(() => {
    pageRef.current = 1;
  }, [sasaranFilter, formFilter, rwFilter, rtFilter, sortOrder]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    sasaranFilter !== "ALL" ||
    formFilter !== "ALL" ||
    rwFilter !== "" ||
    rtFilter !== "" ||
    sortOrder !== "A-Z";

  const handleResetFilters = useCallback(() => {
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    setSearchQuery("");
    setDebouncedSearch("");
    setSasaranFilter("ALL");
    setFormFilter("ALL");
    setRwFilter("");
    setRtFilter("");
    setSortOrder("A-Z");
    pageRef.current = 1;
  }, []);

  const fetchData = useCallback(
    async (currentPage = 1, append = false, isManualRefresh = false) => {
      const requestId = ++latestRequestIdRef.current;
      const refreshStartedAt = isManualRefresh ? Date.now() : 0;

      if (isManualRefresh) {
        clearRefreshTimer();
        isRefreshingRef.current = true;
        setIsRefreshing(true);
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
        const params = new URLSearchParams({
          page: String(currentPage),
          limit: String(PAGE_LIMIT),
          sort: sortOrder,
        });
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (sasaranFilter !== "ALL") params.set("sasaran", sasaranFilter);
        if (formFilter !== "ALL") params.set("form", formFilter);
        if (rwFilter) params.set("rw", rwFilter);
        if (rtFilter) params.set("rt", rtFilter);

        const res = await fetchClient(
          `/api/skrining/kluster-3/kewajiban-tahunan?${params.toString()}`,
          {
            cache: "no-store",
            retries: 1,
            timeoutMs: 12_000,
            signal: requestController.signal,
            errorContext: "KewajibanTahunanK3.fetchData",
          },
        );
        if (!res.ok) {
          throw new Error("Gagal memuat daftar kewajiban tahunan Kluster 3.");
        }

        const data = (await res.json()) as KewajibanTahunanResponse;
        if (!isLatestActiveRequest()) return;

        if (append) {
          setItems((prev) => {
            const existingIds = new Set(prev.map((i) => i.wargaId));
            const newItems = data.items.filter((i) => !existingIds.has(i.wargaId));
            return [...prev, ...newItems];
          });
        } else {
          setItems(data.items);
        }
        setTotal(data.total);
        setHasMore(data.hasMore);
        setTahunBerjalan(data.tahunBerjalan);
        setErrorMessage(null);
        setIsOnline(true);
        setLastSyncTime(formatHeaderSyncTimeWib());
      } catch (err: unknown) {
        if (!isLatestActiveRequest() || isAbortError(err)) return;
        setIsOnline(false);
        setErrorMessage(
          getFriendlyErrorMessage(
            err,
            "Terjadi kesalahan saat memuat daftar kewajiban tahunan.",
            "KewajibanTahunanK3.fetchData",
          ),
        );
      } finally {
        const isCurrent = isLatestActiveRequest();
        if (abortControllerRef.current === requestController) {
          abortControllerRef.current = null;
        }
        if (isCurrent) {
          isLoadingRef.current = false;
          isLoadingMoreRef.current = false;
          setIsLoading(false);
          setIsLoadingMore(false);
          if (isManualRefresh) {
            const remainingSpinMs = Math.max(0, MIN_MANUAL_REFRESH_SPIN_MS - (Date.now() - refreshStartedAt));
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
    [clearRefreshTimer, debouncedSearch, sasaranFilter, formFilter, rwFilter, rtFilter, sortOrder],
  );

  const handleManualRefresh = useCallback(() => {
    pageRef.current = 1;
    void fetchData(1, false, true);
  }, [fetchData]);

  useRegisterHeaderSync({
    buttonId: "btn-segarkan-kewajiban-k3",
    connectionText: !isOnline
      ? "Terputus — Menyambungkan ulang..."
      : "Tersinkron dengan daftar kewajiban tahunan Kluster 3.",
    isLoading: isRefreshing,
    isOnline,
    lastSyncTime,
    refreshLabel: "Segarkan",
    onRefresh: handleManualRefresh,
  });

  useEffect(() => {
    void fetchData(1, false);
  }, [fetchData]);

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

  const handleAksiSkrining = async (item: KewajibanTahunanItem) => {
    try {
      const res = await fetchClient(
        `/api/skrining/kluster-3/kewajiban?warga_id=${item.wargaId}&riwayat_pendaftaran_id=${item.riwayatPendaftaranId}`,
        {
          cache: "no-store",
          retries: 1,
          timeoutMs: 8_000,
          errorContext: "KewajibanTahunanK3.kewajiban",
        },
      );
      if (res.ok) {
        const data = await res.json();
        if (!data.canOpenForm && data.conflictMessage) {
          setConflictMessage(String(data.conflictMessage));
          return;
        }
        if (data.canOpenForm && data.antreanId) {
          router.push(`/meja-kluster-3/form-skrining?antrean=${data.antreanId}`);
          return;
        }
        setSelectedPengingatWarga({
          nama: data.nama || item.nama,
          nik: data.nik || item.nik,
          sasaran: data.sasaran || item.sasaran_terkini,
          pendingForms: data.pendingForms || item.pendingForms || [],
          pendingForm: data.pendingForm || item.pendingForm || null,
          canOpenForm: Boolean(data.canOpenForm),
          antreanId: data.canOpenForm ? (data.antreanId ?? null) : null,
        });
        setPengingatModalOpen(true);
        return;
      }
    } catch (err) {
      console.warn("Live validation warning:", err);
    }

    setSelectedPengingatWarga({
      nama: item.nama,
      nik: item.nik,
      sasaran: item.sasaran_terkini,
      pendingForms: item.pendingForms || [],
      pendingForm: item.pendingForm,
      canOpenForm: false,
      antreanId: null,
    });
    setPengingatModalOpen(true);
  };

  const rwOptions = buildRwFilterOptions(wilayahOptions, {
    allValue: "",
    allLabel: "Semua RW",
  });
  const rtOptions = buildRtFilterOptions(wilayahOptions, rwFilter, {
    allValue: "",
    allLabel: "Semua RT",
  });

  const activeSasaranLabel =
    SASARAN_KEWAJIBAN_K3_OPTIONS.find((opt) => opt.value === sasaranFilter)?.label ||
    "Semua Sasaran K3";
  const activeFormLabel =
    FORM_BELUM_TUNTAS_K3_OPTIONS.find((opt) => opt.value === formFilter)?.label || "Semua Form";
  const activeRwLabel = rwFilter
    ? rwOptions.find((opt) => opt.value === rwFilter)?.label || `RW ${rwFilter}`
    : "Semua RW";
  const activeRtLabel = rtFilter
    ? rtOptions.find((opt) => opt.value === rtFilter)?.label || `RT ${rtFilter}`
    : "Semua RT";
  const activeSortLabel =
    SORT_KEWAJIBAN_OPTIONS.find((opt) => opt.value === sortOrder)?.label || "Nama A-Z";

  return (
    <div className="space-y-5">
      {/* Banner Informasi Ringkas (Read-Only) */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.banner)}
        className="op-reveal flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/60 px-4 py-3 text-xs text-amber-900"
      >
        <Info className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          Daftar unik per warga (1 kartu = 1 warga) yang pernah tercatat di Meja Kluster 3 dan masih
          memiliki kewajiban skrining tahunan (<strong>Kesehatan Jiwa</strong>, <strong>SKILAS</strong>,
          atau <strong>AKS</strong>) belum tuntas pada tahun <strong>{tahunBerjalan}</strong> (hanya
          pengingat/baca saja). Pembukaan form susulan hanya diizinkan bila antrean warga sedang
          berstatus <strong>Dipanggil</strong> atau <strong>Sedang Diperiksa</strong>.
        </p>
      </div>

      {/* Toolbar Pencarian & Filter */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.banner)}
        className="op-reveal rounded-xl border bg-white p-3.5 shadow-sm space-y-2.5"
      >
        <div className="flex items-center gap-2 sm:gap-2.5">
          <div className="relative flex-1 min-w-0">
            <label htmlFor="search-kewajiban-k3" className="sr-only">
              Pencarian Warga
            </label>
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="search-kewajiban-k3"
              type="search"
              placeholder="Cari nama, NIK, atau No. KK"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-9 text-xs placeholder:text-xs h-9 w-full rounded-lg border-input bg-background text-foreground focus:ring-primary focus:border-primary transition-all [&::-webkit-search-cancel-button]:hidden"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                id="search-clear-btn-kewajiban-k3"
                onClick={handleClearSearch}
                className="absolute right-3 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-all"
                aria-label="Hapus pencarian"
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>

          {hasActiveFilters && (
            <Button
              type="button"
              id="btn-reset-filter-kewajiban-k3"
              variant="outline"
              onClick={handleResetFilters}
              className="flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 text-xs font-medium rounded-lg border-gray-300 text-gray-700 hover:bg-gray-50 shrink-0 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Reset Filter</span>
            </Button>
          )}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2 items-center">
          {/* Sasaran */}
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
              id="filter-sasaran-kewajiban-k3"
              value={sasaranFilter}
              aria-label="Filter Sasaran Kewajiban Tahunan K3"
              onChange={(e) => setSasaranFilter(e.target.value)}
              className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none text-xs"
            >
              {SASARAN_KEWAJIBAN_K3_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Jenis Form Belum Tuntas (Khusus K3) */}
          <div className="group relative w-full min-w-0">
            <FileText
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-10"
            />
            <div
              className={cn(
                "flex items-center justify-center h-9 w-full rounded-lg border border-input bg-background px-7 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                formFilter !== "ALL" && "border-amber-200 bg-amber-50/40 text-amber-800",
              )}
            >
              <span className="truncate">{activeFormLabel}</span>
            </div>
            <ChevronDown
              size={14}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-10"
            />
            <select
              id="filter-form-kewajiban-k3"
              value={formFilter}
              aria-label="Filter Form Belum Tuntas K3"
              onChange={(e) => setFormFilter(e.target.value)}
              className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none text-xs"
            >
              {FORM_BELUM_TUNTAS_K3_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* RW */}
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
              id="filter-rw-kewajiban-k3"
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
              className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none text-xs"
            >
              {rwOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* RT */}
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
              id="filter-rt-kewajiban-k3"
              value={rtFilter}
              aria-label="Filter RT"
              onChange={(e) => setRtFilter(e.target.value)}
              className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none text-xs"
            >
              {rtOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Urutkan */}
          <div className="group relative w-full min-w-0 col-span-2 md:col-span-1">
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
              id="sort-kewajiban-k3"
              value={sortOrder}
              aria-label="Urutkan Data"
              onChange={(e) =>
                setSortOrder(e.target.value as "A-Z" | "Z-A" | "baru-lama" | "lama-baru")
              }
              className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none text-xs"
            >
              {SORT_KEWAJIBAN_OPTIONS.map((opt) => (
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

      {/* Card Grid */}
      <div className="space-y-3 min-h-[360px]">
        <div
          style={revealStyle(20)}
          className="op-reveal flex items-center justify-between text-xs text-gray-500 px-1"
        >
          <span>
            Menampilkan <strong className="text-gray-900">{items.length}</strong> dari{" "}
            <strong className="text-gray-900">{total}</strong> warga belum tuntas tahun{" "}
            <strong className="text-gray-900">{tahunBerjalan}</strong>
            {isRefreshing && (
              <Loader2
                size={12}
                className="inline animate-spin text-emerald-600 ml-1.5 align-middle"
                aria-label="Menyinkronkan data"
              />
            )}
          </span>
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
            <CalendarClock className="h-10 w-10 text-emerald-500 mb-3" />
            <h3 className="text-sm font-semibold text-gray-900 mb-1">
              Tidak Ada Kewajiban Tahunan Tertunda
            </h3>
            <p className="text-xs text-gray-500 max-w-sm">
              Seluruh warga Kluster 3 yang memenuhi kriteria dan sesuai filter saat ini telah
              menuntaskan kewajiban skrining tahunan tahun {tahunBerjalan}.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {items.map((item, cardIdx) => (
              <div
                key={item.wargaId}
                style={cardStaggerStyle(cardIdx, {
                  baseDelayMs: 30,
                  stepMs: 32,
                  maxDelayMs: 256,
                  batchSize: 16,
                })}
                className="op-reveal group relative flex flex-col justify-between rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-amber-300 hover:shadow-md"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/20">
                      Belum Tuntas
                    </span>
                    <Badge variant="outline" className="text-[10px] font-medium shrink-0">
                      {item.sasaran_terkini}
                    </Badge>
                  </div>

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

                  <div className="space-y-1 rounded-lg bg-gray-50 p-2.5 text-xs text-gray-600">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-gray-400">RT / RW:</span>
                      <span className="font-medium text-gray-800">{item.rt_rw}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-gray-400">Kunjungan Terakhir:</span>
                      <span className="font-medium text-gray-700">
                        {formatToDMY(item.tanggal_kunjungan_terakhir)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Form Belum Tuntas:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {item.pendingForms.map((form) => (
                        <span
                          key={form}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50/70 px-2 py-0.5 text-[10px] font-semibold text-amber-800"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" />
                          {formatPendingBadgeLabel(form)}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-end border-t border-gray-100 pt-3">
                  <CardActions
                    idPrefix={`kewajiban-k3-${item.wargaId}`}
                    actions={[
                      {
                        type: "lihat",
                        label: "Lihat Riwayat Skrining Warga",
                        icon: <Eye className="h-4 w-4" />,
                        onClick: () => {
                          setSelectedDetailItem(toDetailItemK3(item));
                          setDetailModalOpen(true);
                        },
                        className:
                          "border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:bg-gray-50 hover:text-gray-900 rounded-lg shadow-xs",
                      },
                      {
                        type: "skrining",
                        label: "Cek Status Antrean / Pengingat Skrining",
                        icon: <ClipboardList className="h-4 w-4" />,
                        onClick: () => handleAksiSkrining(item),
                        className:
                          "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 hover:border-emerald-700 rounded-lg shadow-xs",
                      },
                    ]}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        <div ref={sentinelRef} className="h-4 w-full" />
        {isLoadingMore && (
          <div className="flex justify-center py-4">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
          </div>
        )}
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

      <ModalPengingatSkrining
        isOpen={pengingatModalOpen}
        onClose={() => {
          setPengingatModalOpen(false);
          setSelectedPengingatWarga(null);
        }}
        warga={selectedPengingatWarga}
        onLanjutkanSkrining={(antreanId) => {
          setPengingatModalOpen(false);
          setSelectedPengingatWarga(null);
          router.push(`/meja-kluster-3/form-skrining?antrean=${antreanId}`);
        }}
      />

      <ModalDetailSkrining
        isOpen={detailModalOpen}
        onClose={() => {
          setDetailModalOpen(false);
          setSelectedDetailItem(null);
        }}
        initialItem={selectedDetailItem}
      />
    </div>
  );
}
