"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  Calendar,
  ChevronDown,
  ClipboardList,
  Download,
  FileSpreadsheet,
  Home,
  Info,
  MapPin,
  Users,
} from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { useRegisterHeaderSync } from "@/components/header-sync-provider";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";
import { cn } from "@/lib/utils";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
  safeAbortController,
} from "@/lib/fetch-client";
import {
  HASIL_SKRINING_FORMS,
  getScreeningFormMeta,
  isAnnualScreeningForm,
} from "@/lib/screening-form-definitions";
import { DOMISILI_FILTER_OPTIONS } from "./area-pengelolaan";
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
} from "./master-warga-container";
import {
  HasilSkriningTable,
  type HasilSkriningColumnMode,
} from "./hasil-skrining-table";
import { ModalDetailSkriningBidan } from "./modal-detail-skrining-bidan";
import { ModalEditSkriningBidan } from "./modal-edit-skrining-bidan";
import { ModalEksporIndividuSkrining } from "./modal-ekspor-individu-skrining";
import type {
  HasilSkriningRowItem,
  HasilSkriningSortOption,
  HasilSkriningStatusFilter,
  HasilSkriningWargaInfo,
  ListHasilSkriningResult,
} from "@/server/hasil-skrining";
import type { WargaWithDerived } from "@/server/data";
import type { AturanStatusUsiaItem } from "@/lib/status-usia-config";

const PAGE_LIMIT = 25;

const BULAN_OPTIONS = [
  { value: "ALL", label: "Semua Bulan" },
  { value: "1", label: "Januari" },
  { value: "2", label: "Februari" },
  { value: "3", label: "Maret" },
  { value: "4", label: "April" },
  { value: "5", label: "Mei" },
  { value: "6", label: "Juni" },
  { value: "7", label: "Juli" },
  { value: "8", label: "Agustus" },
  { value: "9", label: "September" },
  { value: "10", label: "Oktober" },
  { value: "11", label: "November" },
  { value: "12", label: "Desember" },
] as const;

const TINDAK_LANJUT_OPTIONS: Array<{ value: HasilSkriningStatusFilter; label: string }> = [
  { value: "ALL", label: "Semua Hasil" },
  { value: "RUJUK", label: "Perlu Rujukan" },
  { value: "TBC", label: "Gejala TBC ≥ 2" },
  { value: "NORMAL", label: "Normal / Aman" },
];

const SORT_OPTIONS: Array<{ value: HasilSkriningSortOption; label: string }> = [
  { value: "terbaru", label: "Kunjungan Terbaru" },
  { value: "terlama", label: "Kunjungan Terlama" },
  { value: "az", label: "Nama A-Z" },
  { value: "za", label: "Nama Z-A" },
];

function getCurrentWibYearMonthClient(): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const now = new Date();
  return {
    year: parseInt(parts.find((p) => p.type === "year")?.value ?? String(now.getFullYear()), 10),
    month: parseInt(parts.find((p) => p.type === "month")?.value ?? String(now.getMonth() + 1), 10),
  };
}

function toWargaWithDerived(w: HasilSkriningWargaInfo): WargaWithDerived {
  return {
    id: w.id,
    nik: w.nik,
    nama: w.nama,
    jenis_kelamin: w.jenis_kelamin,
    tanggal_lahir: new Date(w.tanggal_lahir),
    no_kk: w.no_kk,
    status_keluarga: w.status_keluarga,
    status_pernikahan: w.status_pernikahan,
    nama_pasangan: w.nama_pasangan,
    nama_ayah: w.nama_ayah,
    nama_ibu: w.nama_ibu,
    rt_rw: w.rt_rw,
    alamat: w.alamat,
    no_hp: w.no_hp,
    domisili: w.domisili,
    status_medis: w.status_medis,
    status_keaktifan_warga: w.status_keaktifan_warga,
    tanggal_meninggal: w.tanggal_meninggal ? new Date(w.tanggal_meninggal) : null,
    created_at: new Date(w.created_at),
    updated_at: w.updated_at ? new Date(w.updated_at) : null,
    usia: w.usia,
    usia_bulan: w.usia_bulan,
    sasaran_individu: w.sasaran_individu,
    is_nik_sementara: w.is_nik_sementara,
  };
}

function deduplicateRows(
  existing: HasilSkriningRowItem[],
  incoming: HasilSkriningRowItem[],
): HasilSkriningRowItem[] {
  const map = new Map<number, HasilSkriningRowItem>();
  for (const item of existing) map.set(item.hasilSkriningId, item);
  for (const item of incoming) map.set(item.hasilSkriningId, item);
  return Array.from(map.values());
}

export interface HasilSkriningContainerProps {
  initialData: ListHasilSkriningResult;
  initialTahun: number;
  initialBulan: number;
  initialAturanStatusUsia?: readonly AturanStatusUsiaItem[] | null;
  title?: string;
}

export function HasilSkriningContainer({
  initialData,
  initialTahun,
  initialBulan,
  initialAturanStatusUsia,
  title = "Hasil Skrining",
}: HasilSkriningContainerProps) {
  const currentWib = getCurrentWibYearMonthClient();

  // ── Pemilih Utama Form & Filter States ──
  const [activeForm, setActiveForm] = useState<string>(initialData.kategoriForm);
  const [tahun, setTahun] = useState<string>(String(initialTahun));
  const [bulan, setBulan] = useState<string>(String(initialBulan));
  const { wilayah: wilayahOptions } = useWilayahOptions({ includeHistorical: true });
  const [rw, setRw] = useState<string>("");
  const [rt, setRt] = useState<string>("");
  const [domisili, setDomisili] = useState<string>("Semua Domisili");
  const [statusFilter, setStatusFilter] = useState<HasilSkriningStatusFilter>("ALL");
  const [sasaranFilter, setSasaranFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sort, setSort] = useState<HasilSkriningSortOption>("terbaru");
  const [columnMode, setColumnMode] = useState<HasilSkriningColumnMode>("full");

  // ── Data States ──
  const [items, setItems] = useState<HasilSkriningRowItem[]>(initialData.items);
  const [total, setTotal] = useState<number>(initialData.total);
  const [hasMore, setHasMore] = useState<boolean>(initialData.hasMore);
  const [kpi, setKpi] = useState(initialData.kpi);
  const [formCounts, setFormCounts] = useState<Record<string, number>>(initialData.formCounts);
  const [availableYears, setAvailableYears] = useState<number[]>(initialData.availableYears);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // ── Modal Detail / Edit / Ekspor Individu States ──
  const [detailTarget, setDetailTarget] = useState<HasilSkriningRowItem | null>(null);
  const [editTarget, setEditTarget] = useState<HasilSkriningRowItem | null>(null);
  const [exportTarget, setExportTarget] = useState<HasilSkriningRowItem | null>(null);

  const isAnyModalOpen =
    detailTarget !== null || editTarget !== null || exportTarget !== null;
  const detailWarga = useMemo(
    () => (detailTarget ? toWargaWithDerived(detailTarget.warga) : null),
    [detailTarget],
  );
  const editWarga = useMemo(
    () => (editTarget ? toWargaWithDerived(editTarget.warga) : null),
    [editTarget],
  );
  const exportWarga = useMemo(
    () => (exportTarget ? toWargaWithDerived(exportTarget.warga) : null),
    [exportTarget],
  );

  // ── Modal Ekspor Excel States ──
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);
  const [exportScope, setExportScope] = useState<"all" | "selected">("all");
  const [exportTahun, setExportTahun] = useState<string>(String(initialTahun));
  const [exportBulan, setExportBulan] = useState<string>("ALL");
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // ── Real-Time Sync States ──
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>("");

  const retryCountRef = useRef<number>(0);
  const backoffDelayRef = useRef<number>(INITIAL_BACKOFF_MS);
  const timeoutIdRef = useRef<NodeJS.Timeout | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const itemCountRef = useRef<number>(initialData.items.length);
  const lastUserActivityRef = useRef<number>(Date.now());
  const isTabVisibleRef = useRef<boolean>(true);
  const isFirstRenderRef = useRef<boolean>(true);
  const isAnyModalOpenRef = useRef<boolean>(isAnyModalOpen);
  isAnyModalOpenRef.current = isAnyModalOpen;

  const activeMeta = getScreeningFormMeta(activeForm);
  const isAnnual = isAnnualScreeningForm(activeForm);
  const hasTbc = activeMeta?.hasTbcIndicator ?? false;
  const showSasaranFilter = (activeMeta?.sasaranOptions.length ?? 0) > 1;

  // ── Fetch Data ──
  const fetchData = useCallback(
    async (resetOffset = true, isBackground = false) => {
      if (isBackground && isAnyModalOpenRef.current) {
        return;
      }
      if (isBackground && typeof navigator !== "undefined" && navigator.onLine === false) {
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
            setIsLoading(true);
            setErrorMessage(null);
          }
        } else {
          setIsLoadingMore(true);
        }

        const currentOffset = resetOffset ? 0 : itemCountRef.current;
        const limit =
          resetOffset && isBackground
            ? Math.max(PAGE_LIMIT, itemCountRef.current)
            : PAGE_LIMIT;

        const params = new URLSearchParams();
        params.set("kategori_form", activeForm);
        params.set("tahun", tahun);
        params.set("bulan", bulan);
        if (rw) params.set("rw", rw);
        if (rt) params.set("rt", rt);
        if (domisili && domisili !== "Semua Domisili") params.set("domisili", domisili);
        params.set("status", statusFilter);
        if (sasaranFilter) params.set("sasaran", sasaranFilter);
        if (searchQuery) params.set("q", searchQuery);
        params.set("sort", sort);
        params.set("offset", String(currentOffset));
        params.set("limit", String(limit));

        const res = await fetchClient(
          `/api/bidan/master-warga/hasil-skrining?${params.toString()}`,
          {
            cache: "no-store",
            retries: isBackground ? 0 : 1,
            timeoutMs: MAX_ACCEPTABLE_DELAY_MS,
            signal: controller.signal,
            errorContext: "bidan/hasil-skrining-fetch",
          },
        );

        const json = await readJsonSafely<ListHasilSkriningResult & { success?: boolean; error?: string }>(res);
        if (controller.signal.aborted) return;

        if (!res.ok || !json?.success) {
          throw new Error(extractResponseErrorMessage(json, "Gagal memuat data hasil skrining."));
        }

        if (resetOffset) {
          setItems(json.items);
          itemCountRef.current = json.items.length;
        } else {
          setItems((prev) => {
            const merged = deduplicateRows(prev, json.items);
            itemCountRef.current = merged.length;
            return merged;
          });
        }

        setTotal(json.total);
        setHasMore(json.hasMore);
        setKpi(json.kpi);
        setFormCounts(json.formCounts);
        if (Array.isArray(json.availableYears) && json.availableYears.length > 0) {
          setAvailableYears(json.availableYears);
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
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        if (resetOffset) {
          setIsOnline(false);
          retryCountRef.current += 1;
          backoffDelayRef.current = Math.min(
            backoffDelayRef.current * BACKOFF_MULTIPLIER,
            MAX_BACKOFF_MS,
          );
          if (!isBackground) {
            setErrorMessage(
              getFriendlyErrorMessage(
                err,
                "Gagal memuat data hasil skrining dari server.",
                "bidan/hasil-skrining-fetch",
              ),
            );
          }
        }
      } finally {
        if (resetOffset) {
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
            setIsLoading(false);
            setIsSyncing(false);
          }
        } else {
          setIsLoadingMore(false);
        }
      }
    },
    [activeForm, tahun, bulan, rw, rt, domisili, statusFilter, sasaranFilter, searchQuery, sort],
  );

  const handleRwChange = useCallback(
    (nextRw: string) => {
      setRw(nextRw);
      if (!rt) return;
      const validRts = buildRtFilterOptions(wilayahOptions, nextRw, {
        includeInactive: true,
      });
      if (!validRts.some((opt) => opt.value === rt)) {
        setRt("");
      }
    },
    [rt, wilayahOptions],
  );

  // Trigger fetch saat filter / form berubah
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    fetchData(true);
  }, [activeForm, tahun, bulan, rw, rt, domisili, statusFilter, sasaranFilter, searchQuery, sort]); // eslint-disable-line react-hooks/exhaustive-deps

  // Adaptive Polling Real-Time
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
        if (isTabVisibleRef.current && !isAnyModalOpenRef.current) {
          await fetchData(true, true);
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
      if (!isAnyModalOpenRef.current) {
        fetchData(true, true);
      }
      if (isMounted) scheduleNextPoll(POLLING_INTERVAL_ACTIVE_MS);
    };
    const handleOffline = () => setIsOnline(false);
    const handleVisibilityChange = () => {
      const visible = !document.hidden;
      isTabVisibleRef.current = visible;
      if (visible) {
        lastUserActivityRef.current = Date.now();
        if (!isAnyModalOpenRef.current) {
          fetchData(true, true);
        }
        if (isMounted) scheduleNextPoll(POLLING_INTERVAL_ACTIVE_MS);
      }
    };
    const handleUserActivity = () => {
      const wasIdle = Date.now() - lastUserActivityRef.current > IDLE_TIMEOUT_MS;
      lastUserActivityRef.current = Date.now();
      if (wasIdle && isTabVisibleRef.current) {
        if (!isAnyModalOpenRef.current) {
          fetchData(true, true);
        }
        if (isMounted) scheduleNextPoll(POLLING_INTERVAL_ACTIVE_MS);
      }
    };

    const events = ["mousedown", "keydown", "scroll", "touchstart"];
    events.forEach((ev) => window.addEventListener(ev, handleUserActivity, { passive: true }));
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isMounted = false;
      if (timeoutIdRef.current) clearTimeout(timeoutIdRef.current);
      safeAbortController(abortControllerRef.current);
      events.forEach((ev) => window.removeEventListener(ev, handleUserActivity));
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [fetchData]);

  // ── Handlers ──
  const handleSelectForm = (formName: string) => {
    setActiveForm(formName);
    setSasaranFilter("");
    const nextMeta = getScreeningFormMeta(formName);
    if (!nextMeta?.hasTbcIndicator && statusFilter === "TBC") {
      setStatusFilter("ALL");
    }
  };

  const handleLoadMore = () => {
    if (hasMore && !isLoading && !isLoadingMore) {
      fetchData(false);
    }
  };

  const handleManualSync = useCallback(() => {
    retryCountRef.current = 0;
    backoffDelayRef.current = INITIAL_BACKOFF_MS;
    lastUserActivityRef.current = Date.now();
    fetchData(true);
  }, [fetchData]);

  const handleCloseDetailModal = useCallback(() => {
    setDetailTarget(null);
  }, []);

  const handleCloseEditModal = useCallback(() => {
    setEditTarget(null);
  }, []);

  const handleCloseExportModal = useCallback(() => {
    setExportTarget(null);
  }, []);

  const handleEditSaved = useCallback(() => {
    fetchData(true);
  }, [fetchData]);

  const handleOpenExportModal = () => {
    setExportError(null);
    if (isAnnual) {
      // Default ekspor 3 form tahunan: SEMUA TAHUN TERSEDIA
      setExportScope("all");
      setExportTahun(tahun !== "ALL" ? tahun : String(currentWib.year));
      setExportBulan("ALL");
    } else {
      // Default ekspor 5 form bulanan: 12 sheet Jan-Des untuk tahun aktif
      setExportScope(bulan !== "ALL" && tahun !== "ALL" ? "selected" : "all");
      setExportTahun(tahun !== "ALL" ? tahun : String(currentWib.year));
      setExportBulan(bulan !== "ALL" ? bulan : String(currentWib.month));
    }
    setIsExportModalOpen(true);
  };

  const handleExecuteExport = async () => {
    setIsExporting(true);
    setExportError(null);
    try {
      const params = new URLSearchParams();
      params.set("kategori_form", activeForm);

      if (isAnnual) {
        params.set("tahun", exportScope === "all" ? "ALL" : exportTahun);
      } else {
        params.set("tahun", exportTahun);
        params.set("bulan", exportScope === "all" ? "ALL" : exportBulan);
      }

      if (rw) params.set("rw", rw);
      if (rt) params.set("rt", rt);
      if (domisili && domisili !== "Semua Domisili") params.set("domisili", domisili);
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (sasaranFilter) params.set("sasaran", sasaranFilter);
      if (searchQuery) params.set("q", searchQuery);

      const res = await fetchClient(
        `/api/bidan/master-warga/hasil-skrining/export?${params.toString()}`,
        {
          cache: "no-store",
          retries: 0,
          timeoutMs: 60_000,
          errorContext: "bidan/hasil-skrining-export",
        },
      );

      if (!res.ok) {
        const errJson = await readJsonSafely<{ error?: string; message?: string }>(res);
        throw new Error(extractResponseErrorMessage(errJson, "Gagal mengunduh file Excel."));
      }

      const disposition = res.headers.get("Content-Disposition") ?? "";
      const filenameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const filename =
        filenameMatch?.[1] ||
        `Hasil_Skrining_${activeMeta?.fileSlug ?? "Form"}.xlsx`;

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      setIsExportModalOpen(false);
    } catch (err) {
      setExportError(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat menyusun file Excel hasil skrining.",
          "bidan/hasil-skrining-export",
        ),
      );
    } finally {
      setIsExporting(false);
    }
  };

  const rwFilterOptions = buildRwFilterOptions(wilayahOptions, {
    allValue: "",
    allLabel: "Semua RW",
    includeInactive: true,
  });
  const rtFilterOptions = buildRtFilterOptions(wilayahOptions, rw, {
    allValue: "",
    allLabel: "Semua RT",
    includeInactive: true,
  });

  // Label Dropdown
  const selectedBulanLabel = BULAN_OPTIONS.find((o) => o.value === bulan)?.label ?? "Semua Bulan";
  const selectedTahunLabel = tahun === "ALL" ? "Semua Tahun" : tahun;
  const selectedRwLabel = rwFilterOptions.find((o) => o.value === rw)?.label ?? "Semua RW";
  const selectedRtLabel = rtFilterOptions.find((o) => o.value === rt)?.label ?? "Semua RT";
  const selectedDomisiliLabel =
    DOMISILI_FILTER_OPTIONS.find((o) => o.value === domisili)?.label ?? domisili;
  const selectedStatusLabel =
    TINDAK_LANJUT_OPTIONS.find((o) => o.value === statusFilter)?.label ?? "Semua Hasil";
  const selectedSortLabel = SORT_OPTIONS.find((o) => o.value === sort)?.label ?? "Kunjungan Terbaru";

  const k2Forms = HASIL_SKRINING_FORMS.filter((f) => f.kategori === "K2");
  const k3Forms = HASIL_SKRINING_FORMS.filter((f) => f.kategori === "K3");

  const yearChoices = Array.from(new Set([...availableYears, currentWib.year])).sort((a, b) => b - a);

  const exportPreviewPeriodLabel = isAnnual
    ? exportScope === "all"
      ? "Semua Tahun Tersedia (1 sheet per tahun)"
      : `Tahun ${exportTahun} (1 sheet)`
    : exportScope === "all"
      ? `Januari–Desember ${exportTahun} (12 sheet bulanan)`
      : `${BULAN_OPTIONS.find((o) => o.value === exportBulan)?.label ?? exportBulan} ${exportTahun} (1 sheet)`;

  const connectionText = isOnline
    ? "Tersinkron dengan data hasil skrining terbaru secara real-time."
    : "Terputus — Menyambungkan ulang...";

  useRegisterHeaderSync({
    buttonId: "btn-manual-sync-hasil-skrining",
    connectionText,
    isLoading: isSyncing || isLoading,
    isOnline,
    lastSyncTime,
    onRefresh: handleManualSync,
  });

  return (
    <MenuPage title={title}>
      <div className="flex flex-col space-y-5 pb-8">
        {/* ── Header Judul & Keterangan Ringkas ── */}
        <MenuHeaderCard
          icon={ClipboardList}
          title="Hasil Skrining"
          description="Pratinjau tabel hasil skrining per form, perbarui data, dan ekspor berkas Excel."
        />

        {/* ── 1. Pemilih Utama: 8 Jenis Form Skrining ── */}
        <div
          style={revealStyle(OP_REVEAL_DELAY.statsBase)}
          className="op-reveal rounded-2xl border border-gray-100/90 bg-white p-4 shadow-sm space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-gray-700">
              Jenis Form Skrining
            </span>

            <Button
              type="button"
              id="btn-ekspor-excel-hasil-skrining"
              variant="default"
              onClick={handleOpenExportModal}
              className="h-9 rounded-lg px-3.5 text-xs font-semibold flex items-center gap-1.5 shadow-sm whitespace-nowrap"
            >
              <FileSpreadsheet className="h-4 w-4 stroke-[2]" />
              <span>Ekspor Form Ini Untuk Semua Warga</span>
            </Button>
          </div>

          <div className="space-y-2.5 pt-1">
            {/* Baris Kluster 2 */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <span className="text-xs font-semibold text-gray-500 sm:w-[72px] shrink-0">
                Kluster 2
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 flex-1 min-w-0">
                {k2Forms.map((f) => {
                  const isActive = activeForm === f.canonical;
                  const count = formCounts[f.canonical] ?? 0;
                  return (
                    <button
                      key={f.canonical}
                      type="button"
                      id={`tab-form-${f.fileSlug.toLowerCase()}`}
                      onClick={() => handleSelectForm(f.canonical)}
                      className={cn(
                        "w-full inline-flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-all whitespace-nowrap",
                        isActive
                          ? "border-primary bg-primary text-primary-foreground shadow-sm"
                          : "border-gray-200 bg-gray-50/70 text-gray-700 hover:border-primary/40 hover:bg-primary/5",
                      )}
                    >
                      <span className="truncate">{f.label}</span>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                          isActive
                            ? "bg-white/95 text-green-800"
                            : "bg-white border border-gray-200 text-gray-600",
                        )}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Baris Kluster 3 */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-gray-100">
              <span className="text-xs font-semibold text-gray-500 sm:w-[72px] shrink-0">
                Kluster 3
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 flex-1 min-w-0">
                {k3Forms.map((f) => {
                  const isActive = activeForm === f.canonical;
                  const count = formCounts[f.canonical] ?? 0;
                  return (
                    <button
                      key={f.canonical}
                      type="button"
                      id={`tab-form-${f.fileSlug.toLowerCase()}`}
                      onClick={() => handleSelectForm(f.canonical)}
                      className={cn(
                        "w-full inline-flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-all whitespace-nowrap",
                        isActive
                          ? "border-primary bg-primary text-primary-foreground shadow-sm"
                          : "border-gray-200 bg-gray-50/70 text-gray-700 hover:border-primary/40 hover:bg-primary/5",
                      )}
                    >
                      <span className="truncate">{f.label}</span>
                      <span className="shrink-0 inline-flex items-center gap-1.5">
                        {f.frekuensi === "tahunan" && (
                          <span
                            className={cn(
                              "text-[10px] font-semibold",
                              isActive ? "text-primary-foreground/95" : "text-amber-700",
                            )}
                          >
                            1×/thn
                          </span>
                        )}
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                            isActive
                              ? "bg-white/95 text-green-800"
                              : "bg-white border border-gray-200 text-gray-600",
                          )}
                        >
                          {count}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* ── 2. Panel Pencarian & Filter ── */}
        <div
          style={revealStyle(OP_REVEAL_DELAY.controls)}
          className="op-reveal flex flex-col space-y-3 rounded-2xl bg-white p-4 border border-gray-100/90 shadow-sm"
        >
          <div className="w-full min-w-0">
            <SearchInput
              id="hasil-skrining-search-input"
              onDebouncedChange={setSearchQuery}
              placeholder="Cari nama, NIK, atau No. KK"
              className="h-9 text-xs md:text-xs placeholder:text-xs w-full"
            />
          </div>

          <div
            className={cn(
              "grid gap-3 pt-2 border-t border-gray-100",
              showSasaranFilter
                ? "grid-cols-2 lg:grid-cols-4"
                : "grid-cols-2 lg:grid-cols-4",
            )}
          >
            {/* Bulan Kunjungan */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label htmlFor="hs-filter-bulan" className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Bulan</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-medium text-gray-800 pointer-events-none",
                    bulan !== "ALL" && "border-primary/40 bg-primary/5 text-green-800",
                  )}
                >
                  <span className="truncate">{selectedBulanLabel}</span>
                </div>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 z-10" />
                <select
                  id="hs-filter-bulan"
                  value={bulan}
                  onChange={(e) => setBulan(e.target.value)}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg text-xs"
                >
                  {BULAN_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Tahun Kunjungan */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label htmlFor="hs-filter-tahun" className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Tahun</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div className="flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-medium text-gray-800 pointer-events-none">
                  <span className="truncate">{selectedTahunLabel}</span>
                </div>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 z-10" />
                <select
                  id="hs-filter-tahun"
                  value={tahun}
                  onChange={(e) => setTahun(e.target.value)}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg text-xs"
                >
                  {yearChoices.map((y) => (
                    <option key={y} value={String(y)}>
                      {y}
                    </option>
                  ))}
                  <option value="ALL">Semua Tahun</option>
                </select>
              </div>
            </div>

            {/* Wilayah RW */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label htmlFor="hs-filter-rw" className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Wilayah RW</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-medium text-gray-800 pointer-events-none",
                    rw && "border-primary/40 bg-primary/5 text-green-800",
                  )}
                >
                  <span className="truncate">{selectedRwLabel}</span>
                </div>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 z-10" />
                <select
                  id="hs-filter-rw"
                  value={rw}
                  onChange={(e) => handleRwChange(e.target.value)}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg text-xs"
                >
                  {rwFilterOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Wilayah RT (Berjenjang mengikuti Wilayah RW) */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label htmlFor="hs-filter-rt" className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Wilayah RT</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-medium text-gray-800 pointer-events-none",
                    rt && "border-primary/40 bg-primary/5 text-green-800",
                  )}
                >
                  <span className="truncate">{selectedRtLabel}</span>
                </div>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 z-10" />
                <select
                  id="hs-filter-rt"
                  value={rt}
                  onChange={(e) => setRt(e.target.value)}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg text-xs"
                >
                  {rtFilterOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div
            className={cn(
              "grid gap-3",
              showSasaranFilter
                ? "grid-cols-2 lg:grid-cols-4"
                : "grid-cols-1 sm:grid-cols-3",
            )}
          >

            {/* Domisili */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label htmlFor="hs-filter-domisili" className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5">
                <Home className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Domisili</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-medium text-gray-800 pointer-events-none",
                    domisili !== "Semua Domisili" && "border-primary/40 bg-primary/5 text-green-800",
                  )}
                >
                  <span className="truncate">{selectedDomisiliLabel}</span>
                </div>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 z-10" />
                <select
                  id="hs-filter-domisili"
                  value={domisili}
                  onChange={(e) => setDomisili(e.target.value)}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg text-xs"
                >
                  {DOMISILI_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Tindak Lanjut */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label htmlFor="hs-filter-status" className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Tindak Lanjut</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-medium text-gray-800 pointer-events-none",
                    statusFilter !== "ALL" && "border-primary/40 bg-primary/5 text-green-800",
                  )}
                >
                  <span className="truncate">{selectedStatusLabel}</span>
                </div>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 z-10" />
                <select
                  id="hs-filter-status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as HasilSkriningStatusFilter)}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg text-xs"
                >
                  {TINDAK_LANJUT_OPTIONS.filter((opt) => hasTbc || opt.value !== "TBC").map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Sasaran Individu (Kontekstual untuk form gabungan) */}
            {showSasaranFilter && activeMeta && (
              <div className="flex flex-col space-y-1 min-w-0">
                <label htmlFor="hs-filter-sasaran" className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                  <span>Sasaran</span>
                </label>
                <div className="group relative w-full min-w-0">
                  <div
                    className={cn(
                      "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-medium text-gray-800 pointer-events-none",
                      sasaranFilter && "border-primary/40 bg-primary/5 text-green-800",
                    )}
                  >
                    <span className="truncate">{sasaranFilter || "Semua Sasaran"}</span>
                  </div>
                  <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 z-10" />
                  <select
                    id="hs-filter-sasaran"
                    value={sasaranFilter}
                    onChange={(e) => setSasaranFilter(e.target.value)}
                    className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg text-xs"
                  >
                    <option value="">Semua Sasaran</option>
                    {activeMeta.sasaranOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Urutkan */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label htmlFor="hs-filter-sort" className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5">
                <ArrowUpDown className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Urutkan</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div className="flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-medium text-gray-800 pointer-events-none">
                  <span className="truncate">{selectedSortLabel}</span>
                </div>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 z-10" />
                <select
                  id="hs-filter-sort"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as HasilSkriningSortOption)}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg text-xs"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {isAnnual && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900">
              <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>{activeForm}</strong> adalah formulir tahunan (maksimal{" "}
                <strong>1× per tahun kalender</strong>). Filter Bulan tetap dapat dipakai untuk melacak bulan kedatangan, sedangkan default <strong>Ekspor Excel</strong> otomatis memuat <strong>semua tahun tersedia</strong> (1 sheet per tahun).
              </span>
            </div>
          )}

          {errorMessage && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        {/* ── 3. Ringkasan KPI Mini (rata tengah horizontal & vertikal) ── */}
        <div
          style={revealStyle(OP_REVEAL_DELAY.controls)}
          className="op-reveal grid grid-cols-2 lg:grid-cols-4 gap-3"
        >
          <article className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm flex flex-col items-center justify-center text-center">
            <div className="mb-2.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-700">
              <Activity className="h-4 w-4" />
            </div>
            <p className="text-xs font-medium text-gray-500 text-center">Total Kunjungan</p>
            <p className="mt-1 text-2xl font-bold text-gray-900 tabular-nums text-center">
              {kpi.totalKunjungan}
            </p>
            <p className="mt-0.5 text-[11px] text-gray-400 text-center">Baris pada filter aktif</p>
          </article>

          <article className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm flex flex-col items-center justify-center text-center">
            <div className="mb-2.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Users className="h-4 w-4" />
            </div>
            <p className="text-xs font-medium text-emerald-700 text-center">Warga Unik</p>
            <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums text-center">
              {kpi.wargaUnik}
            </p>
            <p className="mt-0.5 text-[11px] text-gray-400 text-center">Individu terskrining</p>
          </article>

          <article className="rounded-2xl border border-red-100 bg-white p-4 shadow-sm flex flex-col items-center justify-center text-center">
            <div className="mb-2.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
              <AlertCircle className="h-4 w-4" />
            </div>
            <p className="text-xs font-medium text-red-700 text-center">Perlu Rujukan</p>
            <p className="mt-1 text-2xl font-bold text-red-700 tabular-nums text-center">
              {kpi.perluRujukan}
            </p>
            <p className="mt-0.5 text-[11px] text-gray-400 text-center">Kesimpulan dirujuk</p>
          </article>

          {hasTbc ? (
            <article className="rounded-2xl border border-amber-100 bg-white p-4 shadow-sm flex flex-col items-center justify-center text-center">
              <div className="mb-2.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <AlertTriangle className="h-4 w-4" />
              </div>
              <p className="text-xs font-medium text-amber-700 text-center">Gejala TBC ≥ 2</p>
              <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums text-center">
                {kpi.gejalaTbcPositif}
              </p>
              <p className="mt-0.5 text-[11px] text-gray-400 text-center">Indikator gejala TBC positif</p>
            </article>
          ) : (
            <article className="rounded-2xl border border-amber-100 bg-amber-50/40 p-4 shadow-sm flex flex-col items-center justify-center text-center">
              <div className="mb-2.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white border border-amber-200 text-amber-700">
                <Calendar className="h-4 w-4" />
              </div>
              <p className="text-xs font-medium text-amber-800 text-center">Frekuensi Form</p>
              <p className="mt-1 text-2xl font-bold text-amber-800 text-center">1×/Thn</p>
              <p className="mt-0.5 text-[11px] text-amber-700 text-center">Aturan tahun kalender</p>
            </article>
          )}
        </div>

        {/* ── 4. Tabel Pratinjau Horizontal ── */}
        <HasilSkriningTable
          kategoriForm={activeForm}
          items={items}
          total={total}
          isLoading={isLoading}
          isLoadingMore={isLoadingMore}
          hasMore={hasMore}
          columnMode={columnMode}
          onColumnModeChange={setColumnMode}
          onLoadMore={handleLoadMore}
          onViewRow={(row) => setDetailTarget(row)}
          onEditRow={(row) => setEditTarget(row)}
          onExportRow={(row) => setExportTarget(row)}
        />
      </div>

      {/* ── Modal Detail Hasil Skrining Individu (komponen existing) ── */}
      {detailTarget && detailWarga && (
        <ModalDetailSkriningBidan
          isOpen={true}
          onClose={handleCloseDetailModal}
          warga={detailWarga}
          initialForm={detailTarget.kategoriForm}
          initialHasilSkriningId={detailTarget.hasilSkriningId}
          aturanStatusUsia={initialAturanStatusUsia}
        />
      )}

      {/* ── Modal Edit Hasil Skrining Individu (komponen existing) ── */}
      {editTarget && editWarga && (
        <ModalEditSkriningBidan
          isOpen={true}
          onClose={handleCloseEditModal}
          warga={editWarga}
          initialForm={editTarget.kategoriForm}
          initialHasilSkriningId={editTarget.hasilSkriningId}
          aturanStatusUsia={initialAturanStatusUsia}
          onSaved={handleEditSaved}
        />
      )}

      {/* ── Modal Ekspor Excel Individu (6/8 Form Skrining) ── */}
      {exportTarget && exportWarga && (
        <ModalEksporIndividuSkrining
          isOpen={true}
          onClose={handleCloseExportModal}
          warga={exportWarga}
          aturanStatusUsia={initialAturanStatusUsia}
        />
      )}

      {/* ── Modal Ekspor Excel Multi-Sheet (Opsi B) ── */}
      <Modal
        isOpen={isExportModalOpen}
        onClose={() => !isExporting && setIsExportModalOpen(false)}
        title={
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/25">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900 leading-tight">
                Ekspor Excel — {activeForm}
              </h2>
              <p className="text-xs font-normal text-gray-500">
                Struktur Multi-Sheet (Opsi B) • Teks pertanyaan penuh
              </p>
            </div>
          </div>
        }
        size="max-w-lg"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsExportModalOpen(false)}
              disabled={isExporting}
            >
              Batal
            </Button>
            <Button
              type="button"
              id="btn-konfirmasi-unduh-excel-hs"
              variant="default"
              onClick={handleExecuteExport}
              disabled={isExporting}
              isLoading={isExporting}
              loadingLabel="Menyusun Excel..."
              className="flex items-center gap-1.5"
            >
              <Download className="h-4 w-4" />
              <span>Unduh Excel (.xlsx)</span>
            </Button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-primary/25 bg-primary/5 p-3 text-green-900 space-y-1">
            <p className="font-semibold">Ketentuan Format Ekspor</p>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-green-800">
              <li>Horizontal: identitas + seluruh parameter hasil skrining dengan <strong>teks pertanyaan penuh</strong>.</li>
              <li>Vertikal: 1 baris = 1 kunjungan, terurut menurun berdasarkan tanggal kunjungan, RW, dan waktu selesai.</li>
              <li>
                Multi-Sheet:{" "}
                {isAnnual
                  ? "1 tab bawah per tahun (default semua tahun tersedia)."
                  : "1 tab bawah per bulan (Januari–Desember atau bulan terpilih)."}
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-gray-700">Cakupan Periode</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setExportScope("all")}
                className={cn(
                  "rounded-xl border-2 p-3 text-left transition-all",
                  exportScope === "all"
                    ? "border-primary bg-primary/5 text-green-900"
                    : "border-gray-200 bg-white text-gray-700 hover:border-primary/40",
                )}
              >
                <p className="font-semibold">
                  {isAnnual ? "Semua Tahun Tersedia" : "Semua Bulan (12 Tab)"}
                </p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  {isAnnual
                    ? "1 tab untuk tiap tahun yang memiliki data"
                    : `Tab Januari s.d. Desember ${exportTahun}`}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setExportScope("selected")}
                className={cn(
                  "rounded-xl border-2 p-3 text-left transition-all",
                  exportScope === "selected"
                    ? "border-primary bg-primary/5 text-green-900"
                    : "border-gray-200 bg-white text-gray-700 hover:border-primary/40",
                )}
              >
                <p className="font-semibold">
                  {isAnnual ? "Tahun Tertentu" : "1 Bulan Tertentu"}
                </p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  {isAnnual
                    ? "Hanya 1 tab tahun pilihan"
                    : "Hanya 1 tab bulan & tahun pilihan"}
                </p>
              </button>
            </div>
          </div>

          {(!isAnnual || exportScope === "selected") && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col space-y-1">
                <span className="font-semibold text-gray-700">Tahun</span>
                <select
                  value={exportTahun}
                  onChange={(e) => setExportTahun(e.target.value)}
                  className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-xs text-gray-800"
                >
                  {yearChoices.map((y) => (
                    <option key={y} value={String(y)}>
                      {y}
                    </option>
                  ))}
                </select>
              </label>

              {!isAnnual && exportScope === "selected" && (
                <label className="flex flex-col space-y-1">
                  <span className="font-semibold text-gray-700">Bulan</span>
                  <select
                    value={exportBulan}
                    onChange={(e) => setExportBulan(e.target.value)}
                    className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-xs text-gray-800"
                  >
                    {BULAN_OPTIONS.filter((o) => o.value !== "ALL").map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}

          <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-1 text-[11px] text-gray-600">
            <p>
              <strong>Periode Ekspor:</strong> {exportPreviewPeriodLabel}
            </p>
            <p>
              <strong>Filter Aktif:</strong> {selectedRwLabel} • {selectedDomisiliLabel} •{" "}
              {selectedStatusLabel}
              {sasaranFilter ? ` • ${sasaranFilter}` : ""}
              {searchQuery ? ` • Cari: "${searchQuery}"` : ""}
            </p>
          </div>

          {exportError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
              <span>{exportError}</span>
            </div>
          )}
        </div>
      </Modal>
    </MenuPage>
  );
}
