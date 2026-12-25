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
  Loader2,
  ArrowUpDown,
  X,
  ChevronDown,
  Filter,
  Calendar,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { DatepickerDMY, formatToDMY } from "@/components/ui/datepicker-dmy";
import { ModalEksporExcel } from "@/components/laporan/modal-ekspor-excel";
import { ModalPengingatSkrining } from "./modal-pengingat-skrining";
import { ModalDetailSkrining } from "./modal-detail-skrining";
import { ModalEditSkrining } from "./modal-edit-skrining";
import { CardActions } from "@/components/ui/card-actions";
import { TabNavigation } from "@/components/tab-navigation";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import {
  buildRtFilterOptions,
  buildRwFilterOptions,
} from "@/lib/wilayah-config";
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
import { isRecordBulanLalu, cn } from "@/lib/utils";
import type { RiwayatSkriningK3Item, RiwayatSkriningK3Response } from "@/server/skrining";

export const RIWAYAT_SKRINING_K3_TABS = [
  { id: "riwayat-hari-ini", label: "Riwayat Hari Ini" },
  { id: "arsip-k3", label: "Arsip K3" },
] as const;

export type RiwayatSkriningTabId = (typeof RIWAYAT_SKRINING_K3_TABS)[number]["id"];

export const SASARAN_K3_OPTIONS = [
  { value: "ALL", label: "Semua Sasaran K3" },
  { value: "Dewasa", label: "Dewasa" },
  { value: "Lansia", label: "Lansia" },
] as const;

export const SORT_K3_OPTIONS = [
  { value: "A-Z", label: "Nama A-Z" },
  { value: "Z-A", label: "Nama Z-A" },
  { value: "baru-lama", label: "Terbaru Ditambahkan" },
  { value: "lama-baru", label: "Terlama Ditambahkan" },
] as const;

export const RW_K3_OPTIONS = [
  { value: "", label: "Semua RW" },
  { value: "01", label: "RW 01" },
  { value: "02", label: "RW 02" },
  { value: "03", label: "RW 03" },
  { value: "04", label: "RW 04" },
  { value: "05", label: "RW 05" },
] as const;

export const PERIODE_K3_OPTIONS = [
  { value: "MTD", label: "MTD (Month-to-Date)" },
  { value: "YTD", label: "YTD (Year-to-Date)" },
  { value: "SEMUA", label: "Semua" },
] as const;

const MIN_MANUAL_REFRESH_SPIN_MS = 500;

/**
 * Format timestamp ISO ke waktu WIB ("HH:mm WIB")
 */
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

/**
 * Helper untuk memetakan nama form kewajiban tahunan Kluster 3
 * menjadi ringkas: "AKS", "SKILAS", "Kesehatan Jiwa" (§10, §11)
 */
function getRingkasanSkriningK3(pendingForms?: string[], pendingFormFallback?: string | null): string[] {
  const forms =
    pendingForms && pendingForms.length > 0
      ? pendingForms
      : pendingFormFallback
        ? [pendingFormFallback]
        : [];

  const formOrder = [
    { key: "Form AKS", label: "AKS" },
    { key: "Form SKILAS", label: "SKILAS" },
    { key: "Form Kesehatan Jiwa", label: "Kesehatan Jiwa" },
  ];

  const pendingSet = new Set(forms.map((f) => f.trim()));
  const result: string[] = [];

  for (const item of formOrder) {
    if (pendingSet.has(item.key) || pendingSet.has(item.label)) {
      result.push(item.label);
      pendingSet.delete(item.key);
      pendingSet.delete(item.label);
    }
  }

  for (const remaining of pendingSet) {
    result.push(remaining.replace(/^Form\s+/, ""));
  }

  if (result.length === 0) {
    result.push("Kesehatan Jiwa");
  }

  return result;
}

/**
 * Ekstrak kode nomor RW (2 digit) dari string rt_rw (mis. "001/003" -> "03")
 */
function extractRw(rtRw?: string | null): string | undefined {
  if (!rtRw) return undefined;
  const trimmed = rtRw.trim();
  const part = trimmed.includes("/") ? trimmed.split("/")[1] : trimmed;
  if (!part) return undefined;
  const num = parseInt(part, 10);
  if (isNaN(num)) return undefined;
  return String(num).padStart(2, "0");
}

/**
 * Kluster3_Riwayat_Skrining.md & Kluster3_Form_Skrining.md (§13, §14, §15)
 * Container Menu Riwayat Skrining Meja Kluster 3
 *
 * Mengimplementasikan:
 * - 2 Tab Baku: "Riwayat Hari Ini" dan "Arsip K3" (§1.1)
 * - Source of truth kewajiban skrining backend-driven dari hasil_skrining (§15.2)
 * - Identifikasi form dengan kategori_form_skrining (§1.2)
 * - Kontrol aksi "Skrining" bersifat dinamis, hanya muncul bila kewajiban tahunan belum tuntas (§13.1, §13.2, §15.1)
 * - Mekanisme pengingat jika antrean tidak berstatus Dipanggil/Sedang Diperiksa (§13.3)
 * - Kolom pencarian debounce 350 ms, filter sasaran (Dewasa/Lansia), RW, tanggal selesai, sorting (§5)
 * - Infinite scroll / pemuatan bertahap (§6.3)
 * - 5 field utama Card View (§6.1)
 * - Aksi "Lihat" dengan pagination kunjungan
 * - Aksi "Edit" dengan field locked dan tombol Simpan/Kembali di pojok kanan bawah (§8.3)
 */
export interface RiwayatSkriningKluster3ContainerProps {
  /** Tab awal saat mode tidak terkontrol (default: "riwayat-hari-ini"). */
  initialTab?: RiwayatSkriningTabId;
  /** Tab aktif saat mode terkontrol oleh rute submenu. */
  activeTab?: RiwayatSkriningTabId;
  /** Sembunyikan bar tab horizontal saat dirender sebagai halaman submenu. */
  hideTabBar?: boolean;
}

export function RiwayatSkriningKluster3Container({
  initialTab = "riwayat-hari-ini",
  activeTab: controlledActiveTab,
  hideTabBar = false,
}: Readonly<RiwayatSkriningKluster3ContainerProps> = {}) {
  const router = useRouter();
  const [internalActiveTab, setInternalActiveTab] = useState<RiwayatSkriningTabId>(initialTab);
  const activeTab = controlledActiveTab ?? internalActiveTab;

  // Filter & Search State
  const { wilayah: wilayahOptions } = useWilayahOptions();
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [sasaranFilter, setSasaranFilter] = useState<string>("ALL");
  const [rwFilter, setRwFilter] = useState<string>("");
  const [rtFilter, setRtFilter] = useState<string>("");
  const [periodeFilter, setPeriodeFilter] = useState<"MTD" | "YTD" | "SEMUA">("MTD");
  const [tanggalSelesaiFilter, setTanggalSelesaiFilter] = useState<string>("");
  const [sortOrder, setSortOrder] = useState<"baru-lama" | "lama-baru" | "A-Z" | "Z-A">("A-Z");

  // Data State
  const [items, setItems] = useState<RiwayatSkriningK3Item[]>([]);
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
    pendingForms: string[];
    pendingForm: string | null;
    canOpenForm?: boolean;
    antreanId?: string | null;
  } | null>(null);

  const [detailModalOpen, setDetailModalOpen] = useState<boolean>(false);
  const [selectedDetailItem, setSelectedDetailItem] = useState<RiwayatSkriningK3Item | null>(null);

  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [selectedEditItem, setSelectedEditItem] = useState<RiwayatSkriningK3Item | null>(null);

  // Dropdown State untuk daftar kewajiban skrining tahunan belum selesai
  const [openDropdownId, setOpenDropdownId] = useState<number | null>(null);

  // Tutup dropdown saat klik di luar atau menekan tombol Escape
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

  // Status Refs untuk memutus siklus re-render/teardown interval polling
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  const isLoadingRef = useRef(isLoading);
  isLoadingRef.current = isLoading;
  const isLoadingMoreRef = useRef(isLoadingMore);
  isLoadingMoreRef.current = isLoadingMore;
  const isRefreshingRef = useRef(isRefreshing);
  isRefreshingRef.current = isRefreshing;

  const isAnyModalOpen = isExportOpen || pengingatModalOpen || detailModalOpen || editModalOpen;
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

  // Debounce search query 350 ms (§5.1)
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

  // Handler membersihkan teks pencarian (§18.6)
  const handleClearSearch = useCallback(() => {
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    setSearchQuery("");
    setDebouncedSearch("");
    pageRef.current = 1;
  }, []);

  // Reset page saat filter berubah
  useEffect(() => {
    pageRef.current = 1;
  }, [activeTab, sasaranFilter, rwFilter, rtFilter, periodeFilter, tanggalSelesaiFilter, sortOrder]);

  // Fetch Data Function
  const fetchData = useCallback(
    async (currentPage = 1, append = false, isManualRefresh = false, isSilent = false) => {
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
        // Polling background diam-diam: jangan pernah memicu isLoading agar card tidak hilang / re-render spinner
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

      const targetTab = activeTab;

      // Batalkan request sebelumnya agar tidak terjadi race condition saat pergantian tab, filter, atau refresh
      safeAbortController(abortControllerRef.current);
      const requestController = new AbortController();
      abortControllerRef.current = requestController;

      const isLatestActiveRequest = () =>
        isMountedRef.current &&
        latestRequestIdRef.current === requestId &&
        abortControllerRef.current === requestController &&
        !requestController.signal.aborted &&
        activeTabRef.current === targetTab;

      try {
        const params = new URLSearchParams({
          tab: targetTab,
          page: String(currentPage),
          limit: "16",
          sort: sortOrder,
        });

        if (debouncedSearch) params.set("search", debouncedSearch);
        if (sasaranFilter !== "ALL") params.set("sasaran", sasaranFilter);
        if (targetTab === "arsip-k3") {
          if (rwFilter) params.set("rw", rwFilter);
          if (rtFilter) params.set("rt", rtFilter);
          if (periodeFilter) params.set("periode", periodeFilter);
          if (tanggalSelesaiFilter) params.set("tanggal_selesai", tanggalSelesaiFilter);
        }

        const res = await fetchClient(`/api/skrining/kluster-3/riwayat?${params.toString()}`, {
          cache: "no-store",
          retries: isSilent ? 0 : 1,
          timeoutMs: 12_000,
          signal: requestController.signal,
          errorContext: "RiwayatSkriningK3.fetchData",
        });

        if (!res.ok) {
          throw new Error("Gagal memuat data riwayat skrining Kluster 3.");
        }

        const data = (await res.json()) as RiwayatSkriningK3Response;

        // Cegah race condition: abaikan jika komponen unmount, dibatalkan, atau pindah tab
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
        // Jangan tampilkan banner error ke user jika kegagalan terjadi saat polling diam-diam di background
        setErrorMessage(
          getFriendlyErrorMessage(
            err,
            "Terjadi kesalahan saat memuat data.",
            "RiwayatSkriningK3.fetchData",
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
      activeTab,
      clearRefreshTimer,
      debouncedSearch,
      sasaranFilter,
      rwFilter,
      rtFilter,
      periodeFilter,
      tanggalSelesaiFilter,
      sortOrder,
    ]
  );

  // Handler refresh manual agar posisi halaman selalu reset ke 1 sebelum memuat ulang
  const handleManualRefresh = useCallback(() => {
    pageRef.current = 1;
    void fetchData(1, false, true);
  }, [fetchData]);

  useRegisterHeaderSync({
    buttonId: "btn-segarkan-k3",
    connectionText: !isOnline
      ? "Terputus — Menyambungkan ulang..."
      : activeTab === "riwayat-hari-ini"
        ? "Tersinkron dengan data riwayat skrining Kluster 3 terbaru secara real-time."
        : "Tersinkron dengan data arsip skrining Kluster 3 terbaru.",
    isLoading: isRefreshing,
    isOnline,
    lastSyncTime,
    refreshLabel: "Segarkan",
    onRefresh: handleManualRefresh,
  });

  // Trigger fetch saat tab/filter berubah
  useEffect(() => {
    fetchData(1, false);
  }, [fetchData]);

  // Sinkronisasi Real-Time berkala HANYA pada tab Riwayat Hari Ini
  useEffect(() => {
    if (activeTab !== "riwayat-hari-ini") return;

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
        !isRefreshingRef.current
      ) {
        await fetchData(1, false, false, true); // isSilent = true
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
  }, [activeTab, fetchData]);

  // Infinite scroll observer (§6.3)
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
          pageRef.current += 1;
          void fetchData(pageRef.current, true);
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, isLoading, isLoadingMore, isRefreshing, fetchData]);

  // Handler Aksi "Skrining" (§13.1, §13.2, §13.3)
  const handleAksiSkrining = async (item: RiwayatSkriningK3Item) => {
    try {
      const res = await fetchClient(
        `/api/skrining/kluster-3/kewajiban?warga_id=${item.wargaId}&riwayat_pendaftaran_id=${item.id}`,
        { cache: "no-store", retries: 1, timeoutMs: 8_000, errorContext: "RiwayatSkriningK3.kewajiban" }
      );
      if (res.ok) {
        const data = await res.json();

        if (!data.canOpenForm && data.conflictMessage) {
          // Pesan ramah jika ada antrean lain yang sedang dilayani di meja
          alert(data.conflictMessage);
          return;
        }

        // Pembukaan Form Skrining susulan
        if (data.canOpenForm && data.antreanId) {
          router.push(`/meja-kluster-3/form-skrining?antrean=${data.antreanId}`);
          return;
        }

        // Apabila kondisi tidak terpenuhi, buka modal pengingat (§13.3)
        setSelectedPengingatWarga({
          nama: data.nama || item.nama,
          nik: data.nik || item.nik,
          sasaran: data.sasaran || item.sasaran_saat_daftar,
          pendingForms: data.pendingForms || item.pendingForms || ["Form Kesehatan Jiwa"],
          pendingForm: data.pendingForm || item.pendingForm || "Form Kesehatan Jiwa",
          canOpenForm: data.canOpenForm,
          antreanId: data.antreanId,
        });
        setPengingatModalOpen(true);
        return;
      }
    } catch (err) {
      console.warn("Live validation warning, falling back to cached queue state:", err);
    }

    // Fallback: Jika antrean warga sedang aktif dengan status Dipanggil atau Sedang Diperiksa
    if (
      item.activeQueue &&
      (item.activeQueue.status === "DIPANGGIL" || item.activeQueue.status === "SEDANG_DIPERIKSA")
    ) {
      router.push(`/meja-kluster-3/form-skrining?antrean=${item.activeQueue.id}`);
    } else {
      setSelectedPengingatWarga({
        nama: item.nama,
        nik: item.nik,
        sasaran: item.sasaran_saat_daftar,
        pendingForms: item.pendingForms || ["Form Kesehatan Jiwa"],
        pendingForm: item.pendingForm,
        canOpenForm: Boolean(
          item.activeQueue &&
          (item.activeQueue.status === "DIPANGGIL" || item.activeQueue.status === "SEDANG_DIPERIKSA")
        ),
        antreanId: item.activeQueue?.id ?? null,
      });
      setPengingatModalOpen(true);
    }
  };

  const rwK3Options = buildRwFilterOptions(wilayahOptions, {
    allValue: "",
    allLabel: "Semua RW",
  });
  const rtK3Options = buildRtFilterOptions(wilayahOptions, rwFilter, {
    allValue: "",
    allLabel: "Semua RT",
  });

  // Label terpilih untuk pemicu visual dropdown filter (§2)
  const activeSasaranLabel =
    SASARAN_K3_OPTIONS.find((opt) => opt.value === sasaranFilter)?.label || "Semua Sasaran K3";
  const activeSortLabel =
    SORT_K3_OPTIONS.find((opt) => opt.value === sortOrder)?.label || "Nama A-Z";
  const activeRwLabel = rwFilter
    ? rwK3Options.find((opt) => opt.value === rwFilter)?.label || `RW ${rwFilter}`
    : "Semua RW";
  const activeRtLabel = rtFilter
    ? rtK3Options.find((opt) => opt.value === rtFilter)?.label || `RT ${rtFilter}`
    : "Semua RT";
  const activePeriodeLabel =
    PERIODE_K3_OPTIONS.find((opt) => opt.value === periodeFilter)?.label || "MTD (Month-to-Date)";

  return (
    <div className="space-y-6">
      {/* 1. Navigation Tabs (§1.1, _Global/03.md §4.1, §5.4) — disembunyikan bila dirender sebagai submenu */}
      {!hideTabBar && (
        <TabNavigation
          activeTab={activeTab}
          label="Navigasi Riwayat Skrining Kluster 3"
          onTabChange={(id) => {
            if (id !== activeTab) {
              setInternalActiveTab(id as RiwayatSkriningTabId);
              setSortOrder("A-Z");
              setOpenDropdownId(null);
            }
          }}
          tabs={RIWAYAT_SKRINING_K3_TABS}
        />
      )}

      {/* 2. Filter, Search & Sorting Bar (§5) */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.banner)}
        className="op-reveal rounded-xl border bg-white p-3.5 shadow-sm space-y-2.5"
      >
        {activeTab === "arsip-k3" ? (
          <>
            {/* Baris 1: Kolom Pencarian & Tombol Ekspor Excel */}
            <div className="flex items-center gap-2 sm:gap-2.5">
              {/* Kolom Pencarian (Tetap Rata Kiri) */}
              <div className="relative flex-1 min-w-0">
                <label htmlFor="search-k3-arsip" className="sr-only">
                  Pencarian Warga
                </label>
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  id="search-k3-arsip"
                  type="search"
                  placeholder="Cari nama, NIK, atau No. KK"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 pr-9 text-xs placeholder:text-xs h-9 w-full rounded-lg border-input bg-background text-foreground focus:ring-primary focus:border-primary transition-all [&::-webkit-search-cancel-button]:hidden"
                />
                {searchQuery.length > 0 && (
                  <button
                    type="button"
                    id="search-clear-btn-k3-arsip"
                    onClick={handleClearSearch}
                    className={cn(
                      "absolute right-3 top-1/2 -translate-y-1/2",
                      "flex h-5 w-5 items-center justify-center rounded-full",
                      "text-muted-foreground",
                      "transition-all duration-300 ease-in-out",
                      "hover:bg-muted hover:text-foreground",
                      "active:scale-90 focus:outline-none focus:ring-1 focus:ring-ring",
                    )}
                    aria-label="Hapus pencarian"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Tombol Ekspor Excel */}
              <div className="relative inline-flex shrink-0">
                <Button
                  type="button"
                  id="btn-ekspor-excel"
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

            {/* Baris 2: 6 Filter Spesifik Sejajar Rapi Tanpa Terpotong */}
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 items-center">
              {/* 1. Filter Sasaran Spesifik K3 (§5.2) */}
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
                  id="filter-sasaran-k3"
                  value={sasaranFilter}
                  aria-label="Filter Sasaran K3"
                  onChange={(e) => setSasaranFilter(e.target.value)}
                  style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px' }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {SASARAN_K3_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                      style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px', textAlign: 'center' }}
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. Sorting (§5.3) */}
              <div className="group relative w-full min-w-0">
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
                  id="sort-k3-arsip"
                  value={sortOrder}
                  aria-label="Urutkan Data"
                  onChange={(e) =>
                    setSortOrder(e.target.value as "baru-lama" | "lama-baru" | "A-Z" | "Z-A")
                  }
                  style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px' }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {SORT_K3_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                      style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px', textAlign: 'center' }}
                    >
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
                  id="filter-rw-k3"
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
                  style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px' }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {rwK3Options.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                      style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px', textAlign: 'center' }}
                    >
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
                  id="filter-rt-k3"
                  value={rtFilter}
                  aria-label="Filter RT"
                  onChange={(e) => setRtFilter(e.target.value)}
                  style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px' }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {rtK3Options.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                      style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px', textAlign: 'center' }}
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 4. Filter Periode (MTD / YTD / Semua) */}
              <div className="group relative w-full min-w-0">
                <Calendar
                  size={14}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-10"
                />
                <div className="flex items-center justify-center h-9 w-full rounded-lg border border-input bg-background px-7 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all">
                  <span className="truncate">{activePeriodeLabel}</span>
                </div>
                <ChevronDown
                  size={14}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none z-10"
                />
                <select
                  id="filter-periode-k3"
                  value={periodeFilter}
                  aria-label="Filter Periode Skrining"
                  onChange={(e) => setPeriodeFilter(e.target.value as "MTD" | "YTD" | "SEMUA")}
                  style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px' }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {PERIODE_K3_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                      style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px', textAlign: 'center' }}
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 5. Filter Tanggal Selesai Skrining */}
              <div className="w-full min-w-0">
                <label htmlFor="filter-tanggal-selesai-k3" className="sr-only">
                  Tanggal Selesai Skrining
                </label>
                <DatepickerDMY
                  id="filter-tanggal-selesai-k3"
                  value={tanggalSelesaiFilter}
                  onChange={(newVal) => setTanggalSelesaiFilter(newVal)}
                  placeholder="Tanggal Selesai"
                  ariaLabel="Filter Tanggal Selesai Skrining K3 (tanggal/bulan/tahun)"
                  align="right"
                  centered
                  triggerClassName="rounded-lg border-input bg-background text-xs font-roboto font-medium text-foreground px-7 h-9 focus:border-primary focus:ring-primary"
                />
              </div>
            </div>
          </>
        ) : (
          /* Tab Riwayat Hari Ini: Flex Toolbar Proporsional & Seimbang */
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            {/* 1. Kolom Pencarian (Memanjang fleksibel di sisi kiri, tetap rata kiri) */}
            <div className="relative flex-1 min-w-0 sm:min-w-[240px]">
              <label htmlFor="search-k3-today" className="sr-only">
                Pencarian Warga
              </label>
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="search-k3-today"
                type="search"
                placeholder="Cari nama, NIK, atau No. KK"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-9 text-xs placeholder:text-xs h-9 w-full rounded-lg border-input bg-background text-foreground focus:ring-primary focus:border-primary transition-all [&::-webkit-search-cancel-button]:hidden"
              />
              {searchQuery.length > 0 && (
                <button
                  type="button"
                  id="search-clear-btn-k3-today"
                  onClick={handleClearSearch}
                  className={cn(
                    "absolute right-3 top-1/2 -translate-y-1/2",
                    "flex h-5 w-5 items-center justify-center rounded-full",
                    "text-muted-foreground",
                    "transition-all duration-300 ease-in-out",
                    "hover:bg-muted hover:text-foreground",
                    "active:scale-90 focus:outline-none focus:ring-1 focus:ring-ring",
                  )}
                  aria-label="Hapus pencarian"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </div>

            {/* 2. Filter Sasaran Spesifik K3 (Lebar kompak dan proporsional) */}
            <div className="group relative w-full sm:w-[180px] shrink-0 min-w-0">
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
                id="filter-sasaran-k3-today"
                value={sasaranFilter}
                aria-label="Filter Sasaran K3"
                onChange={(e) => setSasaranFilter(e.target.value)}
                style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px' }}
                className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
              >
                {SASARAN_K3_OPTIONS.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                    className="text-center font-roboto text-xs"
                    style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px', textAlign: 'center' }}
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* 3. Sorting (Lebar kompak dan proporsional berdampingan dengan filter sasaran) */}
            <div className="group relative w-full sm:w-[165px] shrink-0 min-w-0">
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
                id="sort-k3-today"
                value={sortOrder}
                aria-label="Urutkan Data"
                onChange={(e) =>
                  setSortOrder(e.target.value as "baru-lama" | "lama-baru" | "A-Z" | "Z-A")
                }
                style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px' }}
                className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
              >
                {SORT_K3_OPTIONS.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                    className="text-center font-roboto text-xs"
                    style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px', textAlign: 'center' }}
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* 4. Error State */}
      {errorMessage && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* 5. Card View Utama (§6.1, §6.2, §6.3 & _Global/03.md §13.1, §13.2, §14.1, §15.2, §16.1) */}
      <div key={activeTab} className="space-y-3 min-h-[360px]">
        <div
          style={revealStyle(20)}
          className="op-reveal flex items-center justify-between text-xs text-gray-500 px-1"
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
              {activeTab === "riwayat-hari-ini"
                ? "Belum ada data skrining yang diselesaikan pada hari operasional ini."
                : "Tidak ada data arsip skrining yang sesuai dengan parameter filter pencarian."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {items.map((item, cardIdx) => {
              const cardId = item.hasilSkriningId || item.id;
              const isDropdownOpen = openDropdownId === cardId;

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
                  isDropdownOpen ? "z-30" : "z-0"
                )}
              >
                {/* Header Card: Sasaran & Badge (ID disembunyikan dari tampilan) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-end">
                    <Badge variant="outline" className="text-[10px] font-medium">
                      {item.sasaran_saat_daftar}
                    </Badge>
                  </div>

                  {/* Nama Warga */}
                  <div>
                    <h4 className="text-sm font-bold text-gray-900 line-clamp-1 group-hover:text-emerald-700" title={item.nama}>
                      {item.nama}
                    </h4>
                    <p className="font-mono text-xs text-gray-500">{item.nik}</p>
                  </div>

                  {/* Form Skrining & Tanggal */}
                  <div className="space-y-1 rounded-lg bg-gray-50 p-2.5 text-xs text-gray-600">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-gray-400">Form:</span>
                      <span className="font-medium text-gray-800 text-right truncate max-w-[140px]">
                        {(item.kategori_form_skrining || "").replace(/^Form\s+/, "") || "-"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-gray-400">Tgl Kunjungan:</span>
                      <span className="font-medium text-gray-700">{formatToDMY(item.tanggal_kunjungan)}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-gray-400">Waktu Selesai:</span>
                      <span className="font-medium text-gray-700">
                        {formatWaktuSelesai(item.waktu_selesai)}
                      </span>
                    </div>
                  </div>

                  {/* Status Kewajiban Tahunan (§10, §11) */}
                  {item.hasPendingAnnualScreening && (
                    <div
                      className="relative inline-block text-left pt-1"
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
                            isDropdownOpen && "rotate-180"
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
                            {getRingkasanSkriningK3(item.pendingForms, item.pendingForm).map((namaSkrining) => (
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

                {/* Tombol Aksi di Pojok Kanan Bawah (§7.1, §7.2, _Global/03.md §16.1, §16.2) */}
                <div className="mt-4 flex items-center justify-end border-t border-gray-100 pt-3">
                  {(() => {
                    const isBulanLalu = item.isBulanLalu ?? isRecordBulanLalu(item.tanggal_kunjungan);
                    return (
                      <CardActions
                        idPrefix={String(item.hasilSkriningId || item.id)}
                        actions={[
                          {
                            type: "edit",
                            label: "Edit Hasil Skrining",
                            icon: <Edit className="h-4 w-4" />,
                            disabled: isBulanLalu,
                            tooltip: isBulanLalu
                              ? "Hasil skrining bulan lalu tidak dapat diubah"
                              : "Edit Hasil Skrining",
                            onClick: () => {
                              setSelectedEditItem(item);
                              setEditModalOpen(true);
                            },
                            className: "border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:bg-gray-50 hover:text-gray-900 rounded-lg shadow-xs",
                          },
                          {
                            type: "lihat",
                            label: "Lihat Rincian Skrining",
                            icon: <Eye className="h-4 w-4" />,
                            onClick: () => {
                              setSelectedDetailItem(item);
                              setDetailModalOpen(true);
                            },
                            className: "border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:bg-gray-50 hover:text-gray-900 rounded-lg shadow-xs",
                          },
                          {
                            type: "skrining",
                            label: "Lakukan Skrining Susulan Tahunan",
                            icon: <ClipboardList className="h-4 w-4" />,
                            show: item.hasPendingAnnualScreening && activeTab === "riwayat-hari-ini",
                            onClick: () => handleAksiSkrining(item),
                            className: "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 hover:border-emerald-700 rounded-lg shadow-xs",
                          },
                        ]}
                      />
                    );
                  })()}
                </div>
              </div>
              );
            })}
          </div>
        )}

        {/* Infinite Scroll Sentinel (§6.3) */}
        <div ref={sentinelRef} className="h-4 w-full" />

        {isLoadingMore && (
          <div className="flex justify-center py-4">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
          </div>
        )}
      </div>

      {/* Modal Ekspor Excel */}
      <ModalEksporExcel
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        kategori="K3"
        mode={activeTab === "riwayat-hari-ini" ? "riwayat-hari-ini" : "arsip"}
        defaultRw={
          activeTab === "riwayat-hari-ini"
            ? extractRw(items[0]?.rt_rw)
            : undefined
        }
      />

      {/* Modal Pengingat Skrining Tahunan (§13.3) */}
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

      {/* Modal Detail Skrining ("Lihat") */}
      <ModalDetailSkrining
        isOpen={detailModalOpen}
        onClose={() => {
          setDetailModalOpen(false);
          setSelectedDetailItem(null);
        }}
        initialItem={selectedDetailItem}
      />

      {/* Modal Edit Skrining ("Edit") */}
      <ModalEditSkrining
        isOpen={editModalOpen}
        onClose={() => {
          setEditModalOpen(false);
          setSelectedEditItem(null);
        }}
        initialItem={selectedEditItem}
        onSaved={() => fetchData(pageRef.current, false, true)}
      />
    </div>
  );
}
