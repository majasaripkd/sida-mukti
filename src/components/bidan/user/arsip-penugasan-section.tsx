"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Archive,
  ArrowRight,
  ChevronDown,
  Clock,
  Info,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { CenteredFilterSelect } from "@/components/ui/centered-filter-select";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import { Input } from "@/components/ui/input";
import { revealStyle, skeletonStaggerStyle } from "@/components/ui/stagger";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
  safeAbortController,
} from "@/lib/fetch-client";
import { getTodayWibDateString } from "@/lib/petugas-format";
import { cn } from "@/lib/utils";
import {
  formatRwLabel,
  normalizeRwFilterValue,
  sortKodeWilayah,
} from "@/lib/wilayah-config";
import type {
  ArsipFormasiGroup,
  ArsipFormasiGroupedResult,
  ArsipSumberFilter,
} from "@/server/penugasan";

interface ArsipPenugasanSectionProps {
  /**
   * Data awal dari Server Component:
   * - object: langsung ditampilkan tanpa waterfall klien
   * - null: gagal memuat saat SSR (tampilkan error state terisolasi + tombol coba lagi)
   * - undefined: belum dimuat dari server (ambil otomatis di klien)
   */
  initialData?: ArsipFormasiGroupedResult | null;
  /** Increment setiap kali Rolling / Revisi berhasil agar arsip langsung diperbarui */
  refreshKey?: number;
}

const PAGE_LIMIT = 8;
const SSR_ERROR_MESSAGE =
  "Gagal memuat arsip formasi penugasan. Tombol Rolling dan Formasi Aktif tetap dapat digunakan.";

const SUMBER_OPTIONS: ReadonlyArray<{
  value: ArsipSumberFilter;
  label: string;
}> = [
  { value: "SEMUA", label: "Semua Sumber" },
  { value: "ROLLING", label: "Rolling" },
  { value: "REVISI", label: "Revisi" },
] as const;

const JAKARTA_DATE_FORMATTER = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  weekday: "short",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

function formatTanggalWibDisplay(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return JAKARTA_DATE_FORMATTER.format(parsed);
}

function getTaskBadgeClass(task: string): string {
  switch (task) {
    case "Meja Pendaftaran":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Meja Kluster 2":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "Meja Kluster 3":
      return "bg-purple-50 text-purple-700 border-purple-200";
    case "Pemeriksaan 1":
      return "bg-teal-50 text-teal-700 border-teal-200";
    case "Pemeriksaan 2":
      return "bg-indigo-50 text-indigo-700 border-indigo-200";
    case "Status Cadangan":
    default:
      return "bg-amber-50 text-amber-700 border-amber-200";
  }
}

function getSumberBadge(sumber: ArsipFormasiGroup["sumber_formasi"]): {
  label: string;
  className: string;
} {
  switch (sumber) {
    case "ROLLING":
      return {
        label: "Rolling",
        className: "border-emerald-200 bg-emerald-50 text-emerald-700",
      };
    case "REVISI":
      return {
        label: "Revisi",
        className: "border-amber-200 bg-amber-50 text-amber-800",
      };
    default:
      return {
        label: "Data Sebelumnya",
        className: "border-slate-200 bg-slate-100 text-slate-600",
      };
  }
}

function mergeUniqueGroups(
  existing: ArsipFormasiGroup[],
  incoming: ArsipFormasiGroup[],
): ArsipFormasiGroup[] {
  const seen = new Set(existing.map((g) => g.groupKey));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(item.groupKey)) {
      seen.add(item.groupKey);
      merged.push(item);
    }
  }
  return merged;
}

export function ArsipPenugasanSection({
  initialData,
  refreshKey = 0,
}: Readonly<ArsipPenugasanSectionProps>) {
  const { wilayah: wilayahOptions } = useWilayahOptions();
  const todayWib = useMemo(() => getTodayWibDateString(), []);

  // State data arsip
  const [items, setItems] = useState<ArsipFormasiGroup[]>(
    () => initialData?.items ?? [],
  );
  const [total, setTotal] = useState<number>(() => initialData?.total ?? 0);
  const [hasMore, setHasMore] = useState<boolean>(
    () => initialData?.hasMore ?? false,
  );
  const [offset, setOffset] = useState<number>(() => initialData?.offset ?? 0);
  const [availableRw, setAvailableRw] = useState<string[]>(
    () => initialData?.availableRw ?? [],
  );

  // State UI loading & error terisolasi
  const [isLoadingInitial, setIsLoadingInitial] = useState<boolean>(
    initialData === undefined,
  );
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialData === null ? SSR_ERROR_MESSAGE : null,
  );

  // State filter
  const [searchInput, setSearchInput] = useState<string>(
    initialData?.filters.q ?? "",
  );
  const [debouncedQuery, setDebouncedQuery] = useState<string>(
    initialData?.filters.q ?? "",
  );
  const [rwFilter, setRwFilter] = useState<string>(
    initialData?.filters.rw ?? "",
  );
  const [sumberFilter, setSumberFilter] = useState<ArsipSumberFilter>(
    initialData?.filters.sumber ?? "SEMUA",
  );
  const [startDate, setStartDate] = useState<string>(
    initialData?.filters.startDate ?? "",
  );
  const [endDate, setEndDate] = useState<string>(
    initialData?.filters.endDate ?? "",
  );
  const [onlyLatestPerDay, setOnlyLatestPerDay] = useState<boolean>(
    initialData?.filters.onlyLatestPerDay ?? false,
  );

  // Accordion terbuka (kunci: groupKey)
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());

  // AbortController & ref kontrol agar bebas race condition dan waterfall
  const activeAbortRef = useRef<AbortController | null>(null);
  const isFirstFilterRunRef = useRef<boolean>(true);
  const prevRefreshKeyRef = useRef<number>(refreshKey);

  const isInvalidDateRange = Boolean(
    startDate && endDate && startDate > endDate,
  );

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      rwFilter ||
      sumberFilter !== "SEMUA" ||
      startDate ||
      endDate ||
      onlyLatestPerDay,
  );

  // Opsi RW gabungan: wilayah aktif + RW historis yang ada di arsip
  const rwSelectOptions = useMemo(() => {
    const codeSet = new Set<string>();
    for (const code of wilayahOptions.active_rw_codes) {
      const normalized = normalizeRwFilterValue(code);
      if (normalized) codeSet.add(normalized);
    }
    for (const label of availableRw) {
      const normalized = normalizeRwFilterValue(label);
      if (normalized) codeSet.add(normalized);
    }
    if (rwFilter) {
      const normalized = normalizeRwFilterValue(rwFilter);
      if (normalized) codeSet.add(normalized);
    }

    const sortedCodes = sortKodeWilayah(codeSet);
    return [
      { value: "", label: "Semua RW" },
      ...sortedCodes.map((code) => ({
        value: formatRwLabel(code),
        label: formatRwLabel(code),
      })),
    ];
  }, [wilayahOptions.active_rw_codes, availableRw, rwFilter]);

  // Debounce pencarian nama kader 300ms
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Pembersihan AbortController saat komponen dilepas
  useEffect(() => {
    return () => {
      safeAbortController(activeAbortRef.current);
      activeAbortRef.current = null;
    };
  }, []);

  const fetchArsip = useCallback(
    async (options: {
      nextOffset: number;
      append: boolean;
      silent?: boolean;
    }) => {
      if (isInvalidDateRange) {
        return;
      }

      safeAbortController(activeAbortRef.current);
      const controller = new AbortController();
      activeAbortRef.current = controller;

      if (options.append) {
        setIsLoadingMore(true);
      } else if (options.silent) {
        setIsRefreshing(true);
      } else {
        setIsLoadingInitial(true);
      }
      setErrorMessage(null);

      try {
        const params = new URLSearchParams();
        if (debouncedQuery) params.set("q", debouncedQuery);
        if (rwFilter) params.set("rw", rwFilter);
        if (sumberFilter !== "SEMUA") params.set("sumber", sumberFilter);
        if (startDate) params.set("startDate", startDate);
        if (endDate) params.set("endDate", endDate);
        if (onlyLatestPerDay) params.set("onlyLatestPerDay", "true");
        params.set("limit", String(PAGE_LIMIT));
        params.set("offset", String(options.nextOffset));

        const response = await fetchClient(
          `/api/bidan/user/riwayat-penugasan?${params.toString()}`,
          {
            method: "GET",
            signal: controller.signal,
            headers: { Accept: "application/json" },
            cache: "no-store",
          },
        );

        if (!response.ok) {
          const errorPayload = await readJsonSafely(response);
          const serverMsg = extractResponseErrorMessage(
            errorPayload,
            "Gagal memuat arsip formasi penugasan.",
          );
          if (controller.signal.aborted) return;
          setErrorMessage(serverMsg);
          return;
        }

        const data = await readJsonSafely<ArsipFormasiGroupedResult>(response);

        if (controller.signal.aborted) return;

        if (!data || !Array.isArray(data.items)) {
          setErrorMessage(
            "Respons arsip formasi penugasan tidak valid. Silakan coba lagi.",
          );
          return;
        }

        setItems((prev) =>
          options.append ? mergeUniqueGroups(prev, data.items) : data.items,
        );
        setTotal(data.total);
        setHasMore(data.hasMore);
        setOffset(data.offset);
        setAvailableRw(data.availableRw);
      } catch (err) {
        if (isAbortError(err) || controller.signal.aborted) {
          return;
        }
        setErrorMessage(
          getFriendlyErrorMessage(
            err,
            "Gagal memuat arsip formasi penugasan.",
            "bidan/user/arsip-penugasan",
          ),
        );
      } finally {
        if (activeAbortRef.current === controller) {
          activeAbortRef.current = null;
          setIsLoadingInitial(false);
          setIsRefreshing(false);
          setIsLoadingMore(false);
        }
      }
    },
    [
      debouncedQuery,
      rwFilter,
      sumberFilter,
      startDate,
      endDate,
      onlyLatestPerDay,
      isInvalidDateRange,
    ],
  );

  // Fetch ulang saat filter berubah (lewati render pertama bila initialData sudah ada dari SSR)
  useEffect(() => {
    if (isFirstFilterRunRef.current) {
      isFirstFilterRunRef.current = false;
      if (initialData === undefined) {
        void fetchArsip({ nextOffset: 0, append: false });
      }
      return;
    }

    if (isInvalidDateRange) {
      safeAbortController(activeAbortRef.current);
      activeAbortRef.current = null;
      return;
    }

    void fetchArsip({
      nextOffset: 0,
      append: false,
      silent: items.length > 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    debouncedQuery,
    rwFilter,
    sumberFilter,
    startDate,
    endDate,
    onlyLatestPerDay,
    isInvalidDateRange,
  ]);

  // Auto-refresh arsip setelah Rolling atau Revisi berhasil disimpan
  useEffect(() => {
    if (refreshKey === prevRefreshKeyRef.current) return;
    prevRefreshKeyRef.current = refreshKey;
    if (isInvalidDateRange) return;

    void fetchArsip({
      nextOffset: 0,
      append: false,
      silent: items.length > 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  const handleToggleAccordion = (groupKey: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) {
        next.delete(groupKey);
      } else {
        next.add(groupKey);
      }
      return next;
    });
  };

  const handleResetFilters = () => {
    setSearchInput("");
    setDebouncedQuery("");
    setRwFilter("");
    setSumberFilter("SEMUA");
    setStartDate("");
    setEndDate("");
    setOnlyLatestPerDay(false);
  };

  const handleLoadMore = () => {
    if (isLoadingMore || isRefreshing || !hasMore || isInvalidDateRange) return;
    void fetchArsip({
      nextOffset: offset + PAGE_LIMIT,
      append: true,
    });
  };

  const handleRetry = () => {
    void fetchArsip({
      nextOffset: 0,
      append: false,
      silent: items.length > 0,
    });
  };

  return (
    <section
      id="section-arsip-formasi-penugasan"
      aria-labelledby="heading-arsip-formasi-penugasan"
      style={revealStyle(90)}
      className="op-reveal space-y-4 pt-2"
    >
      {/* ─── Header Section Arsip Formasi Penugasan ────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-0.5">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 mt-0.5">
            <Archive className="h-4.5 w-4.5 stroke-[1.9]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3
                id="heading-arsip-formasi-penugasan"
                className="text-sm sm:text-base font-bold text-gray-900"
              >
                Arsip Formasi Penugasan
              </h3>
              {isRefreshing && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Memperbarui
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">
              Riwayat rencana pembagian tugas dari{" "}
              <span className="font-medium text-gray-700">Rolling Tugas</span>{" "}
              dan{" "}
              <span className="font-medium text-gray-700">Revisi Rolling</span>{" "}
              (terpisah dari rekap realisasi aktivitas petugas).
            </p>
          </div>
        </div>

        <Link
          href="/bidan/user/riwayat-petugas"
          className="inline-flex items-center gap-1.5 self-start sm:self-center text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline whitespace-nowrap shrink-0 pl-12 sm:pl-0"
        >
          <span>Lihat realisasi aktivitas</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0" />
          <span className="underline decoration-emerald-300 underline-offset-2">
            Riwayat Petugas
          </span>
        </Link>
      </div>

      {/* ─── Panel Filter Ringkas & Responsif ──────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3.5 sm:p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 sm:gap-3 items-end">
          {/* Pencarian nama kader */}
          <div className="lg:col-span-4 space-y-1">
            <label
              htmlFor="arsip-search-kader"
              className="block text-[11px] font-medium text-gray-500 px-0.5"
            >
              Cari Nama Kader
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
              <Input
                id="arsip-search-kader"
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Ketik nama kader..."
                maxLength={100}
                className="h-9 pl-8 pr-8 text-xs rounded-lg border-gray-200 focus-visible:ring-emerald-500/25 focus-visible:border-emerald-500"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Filter RW */}
          <div className="lg:col-span-2">
            <CenteredFilterSelect
              id="arsip-filter-rw"
              label="Wilayah RW"
              value={rwFilter}
              onChange={setRwFilter}
              options={rwSelectOptions}
              isActive={Boolean(rwFilter)}
              ariaLabel="Filter wilayah RW arsip formasi"
              labelClassName="justify-start text-[11px] text-left px-0.5"
            />
          </div>

          {/* Filter Sumber */}
          <div className="lg:col-span-2">
            <CenteredFilterSelect
              id="arsip-filter-sumber"
              label="Sumber"
              value={sumberFilter}
              onChange={(val) => setSumberFilter(val as ArsipSumberFilter)}
              options={SUMBER_OPTIONS}
              isActive={sumberFilter !== "SEMUA"}
              ariaLabel="Filter sumber pembentukan formasi"
              labelClassName="justify-start text-[11px] text-left px-0.5"
            />
          </div>

          {/* Filter Tanggal Mulai (WIB) */}
          <div className="lg:col-span-2 space-y-1">
            <label
              htmlFor="arsip-start-date"
              className="block text-[11px] font-medium text-gray-500 px-0.5"
            >
              Dari Tanggal (WIB)
            </label>
            <DatepickerDMY
              id="arsip-start-date"
              value={startDate}
              onChange={setStartDate}
              max={endDate && endDate < todayWib ? endDate : todayWib}
              placeholder="HH/BB/TTTT"
              ariaLabel="Tanggal mulai arsip formasi (WIB)"
              triggerClassName="rounded-lg border-gray-200"
            />
          </div>

          {/* Filter Tanggal Akhir (WIB) */}
          <div className="lg:col-span-2 space-y-1">
            <label
              htmlFor="arsip-end-date"
              className="block text-[11px] font-medium text-gray-500 px-0.5"
            >
              Sampai Tanggal (WIB)
            </label>
            <DatepickerDMY
              id="arsip-end-date"
              value={endDate}
              onChange={setEndDate}
              min={startDate || undefined}
              max={todayWib}
              placeholder="HH/BB/TTTT"
              ariaLabel="Tanggal akhir arsip formasi (WIB)"
              align="right"
              triggerClassName="rounded-lg border-gray-200"
            />
          </div>
        </div>

        {/* Baris Kontrol Kedua: Toggle Versi Akhir + Reset + Ringkasan Jumlah */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-gray-100">
          <div className="flex flex-wrap items-center gap-2">
            <button
              id="arsip-toggle-latest-per-day"
              type="button"
              aria-pressed={onlyLatestPerDay}
              onClick={() => setOnlyLatestPerDay((prev) => !prev)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer",
                onlyLatestPerDay
                  ? "border-emerald-500 bg-emerald-50 text-emerald-800 shadow-xs"
                  : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-gray-800",
              )}
            >
              <Sparkles
                className={cn(
                  "h-3.5 w-3.5 shrink-0",
                  onlyLatestPerDay ? "text-emerald-600" : "text-gray-400",
                )}
              />
              <span>Versi akhir per hari</span>
            </button>

            {hasActiveFilters && (
              <Button
                id="arsip-btn-reset-filter"
                type="button"
                variant="outline"
                onClick={handleResetFilters}
                className="h-8 rounded-full border-gray-200 px-3 text-xs font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3 shrink-0" />
                <span>Reset</span>
              </Button>
            )}
          </div>

          <p className="text-[11px] font-medium text-gray-500">
            {isLoadingInitial
              ? "Memuat arsip..."
              : `Menampilkan ${items.length} dari ${total} arsip formasi`}
          </p>
        </div>

        {isInvalidDateRange && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Tanggal mulai tidak boleh melebihi tanggal akhir. Silakan sesuaikan rentang tanggal.
            </span>
          </div>
        )}
      </div>

      {/* ─── State: Loading Awal (Skeleton Accordion) ──────────────────────── */}
      {isLoadingInitial && (
        <div
          className="space-y-2.5"
          aria-busy="true"
          aria-label="Memuat arsip formasi penugasan"
        >
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              style={skeletonStaggerStyle(i * 45)}
              className="skeleton-stagger rounded-2xl border border-gray-100 bg-white p-4 shadow-sm flex items-center justify-between gap-3"
            >
              <div className="space-y-2 flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="h-4 w-28 rounded shimmer-soft" />
                  <div className="h-4 w-16 rounded-full shimmer-soft" />
                  <div className="h-4 w-14 rounded-full shimmer-soft" />
                </div>
                <div className="h-3 w-40 rounded shimmer-soft" />
              </div>
              <div className="h-5 w-5 rounded shimmer-soft shrink-0" />
            </div>
          ))}
        </div>
      )}

      {/* ─── State: Error Terisolasi (Tidak Mengganggu Tombol Rolling) ──────── */}
      {!isLoadingInitial && errorMessage && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/70 p-4 text-red-800"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs sm:text-sm font-semibold">
                {errorMessage}
              </p>
              <p className="text-[11px] text-red-700/90">
                Fitur Rolling Tugas dan Formasi Aktif tetap dapat digunakan seperti biasa.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={handleRetry}
            className="self-start sm:self-center h-8 rounded-full border-red-300 bg-white text-red-700 hover:bg-red-50 text-xs font-semibold px-3.5 shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
            Coba Lagi
          </Button>
        </div>
      )}

      {/* ─── State: Empty State ────────────────────────────────────────────── */}
      {!isLoadingInitial && !errorMessage && items.length === 0 && (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-white/80 px-5 py-8 text-center">
          <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-gray-50 border border-gray-100 text-gray-400">
            <Archive className="h-5 w-5 stroke-[1.6]" />
          </div>
          <p className="text-sm font-semibold text-gray-800">
            {hasActiveFilters
              ? "Tidak ada arsip formasi yang sesuai dengan filter."
              : "Belum ada arsip formasi penugasan."}
          </p>
          <p className="text-xs text-gray-500 mt-1 max-w-md mx-auto leading-relaxed">
            {hasActiveFilters
              ? "Coba ubah kata kunci pencarian, pilihan RW, sumber, atau rentang tanggal."
              : "Formasi dari hari sebelumnya maupun versi yang digantikan hari ini akan otomatis tersimpan dan tampil di sini."}
          </p>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              onClick={handleResetFilters}
              className="mt-3.5 h-8 rounded-full border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 px-4 cursor-pointer"
            >
              Reset Filter
            </Button>
          )}
        </div>
      )}

      {/* ─── Daftar Accordion Arsip Formasi ────────────────────────────────── */}
      {!isLoadingInitial && !errorMessage && items.length > 0 && (
        <div
          className={cn(
            "space-y-2.5 transition-opacity duration-200",
            isRefreshing && "opacity-70",
          )}
        >
          {items.map((group) => {
            const isExpanded = expandedKeys.has(group.groupKey);
            const sumberBadge = getSumberBadge(group.sumber_formasi);
            const panelId = `arsip-panel-${encodeURIComponent(group.groupKey)}`;

            return (
              <div
                key={group.groupKey}
                className={cn(
                  "rounded-2xl border bg-white transition-all duration-200 overflow-hidden",
                  isExpanded
                    ? "border-emerald-200 shadow-sm"
                    : "border-gray-100 shadow-xs hover:border-emerald-200/70",
                )}
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={panelId}
                  onClick={() => handleToggleAccordion(group.groupKey)}
                  className="w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-gray-50/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500/40"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {/* Baris atas: Tanggal & Jam WIB + Badges */}
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span
                        className="text-xs sm:text-sm font-bold text-gray-900 whitespace-nowrap"
                        title={group.waktuWibLengkap}
                      >
                        {formatTanggalWibDisplay(group.created_at)}
                      </span>

                      <span
                        className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] sm:text-[11px] font-semibold text-gray-600 whitespace-nowrap"
                        title={group.waktuWibLengkap}
                      >
                        <Clock className="h-3 w-3 shrink-0 text-gray-500" />
                        {group.jamWib}
                      </span>

                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap",
                          sumberBadge.className,
                        )}
                      >
                        {sumberBadge.label}
                      </span>

                      {group.rw_snapshot ? (
                        <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800 whitespace-nowrap">
                          {group.rw_snapshot}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 whitespace-nowrap">
                          Tidak tercatat
                        </span>
                      )}

                      {group.campuranRw && (
                        <span
                          title={
                            group.rw_snapshot
                              ? `Terdapat kader dari RW berbeda dibanding snapshot ${group.rw_snapshot}.`
                              : "Kader dalam formasi ini berasal dari lebih dari satu RW."
                          }
                          className="inline-flex items-center rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700 whitespace-nowrap"
                        >
                          Campuran
                        </span>
                      )}

                      {!group.isVersiAkhirHari && group.isHariIni && (
                        <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50/80 px-2 py-0.5 text-[10px] font-medium text-amber-800 whitespace-nowrap">
                          Terganti Hari Ini
                        </span>
                      )}

                      {group.isVersiAkhirHari && group.totalFormasiHari > 1 && (
                        <span
                          title="Versi terakhir yang tersimpan pada tanggal ini"
                          className="inline-flex items-center rounded-full border border-emerald-200/80 bg-emerald-50/70 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 whitespace-nowrap"
                        >
                          Versi Akhir
                        </span>
                      )}

                      {group.totalFormasiHari > 1 && (
                        <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-500 whitespace-nowrap">
                          Batch {group.urutanPadaHari}/{group.totalFormasiHari}
                        </span>
                      )}
                    </div>

                    {/* Baris bawah: ringkasan jumlah slot & penanda jujur */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
                      <span>
                        <strong className="font-semibold text-gray-700">
                          {group.jumlahTerisi}
                        </strong>{" "}
                        / {group.jumlahSlot} slot terisi
                      </span>
                      {group.jumlahKosong > 0 && (
                        <span className="text-amber-700 font-medium">
                          {group.jumlahKosong} kosong
                        </span>
                      )}
                      {group.jumlahNonaktif > 0 && (
                        <span className="text-slate-600 font-medium">
                          {group.jumlahNonaktif} nonaktif
                        </span>
                      )}
                      {group.jumlahTerhapus > 0 && (
                        <span className="text-rose-600 font-medium">
                          {group.jumlahTerhapus} terhapus
                        </span>
                      )}
                      {group.rw_filter_fallback && (
                        <span className="text-sky-700 italic">
                          Cocok via RW kader saat ini (snapshot lama belum tercatat)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gray-50 border border-gray-100 text-gray-500">
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 transition-transform duration-200",
                        isExpanded && "rotate-180 text-emerald-600",
                      )}
                    />
                  </div>
                </button>

                {isExpanded && (
                  <div
                    id={panelId}
                    className="border-t border-gray-100 bg-gray-50/40 px-4 py-3.5 space-y-3"
                  >
                    {!group.rw_snapshot && group.rw_terdeteksi_kader.length > 0 && (
                      <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600">
                        <Info className="h-3.5 w-3.5 shrink-0 text-slate-400 mt-0.5" />
                        <span>
                          Label RW saat formasi dibentuk tidak tercatat pada data lama. RW kader terdaftar saat ini:{" "}
                          <strong className="font-semibold text-slate-800">
                            {group.rw_terdeteksi_kader.join(", ")}
                          </strong>
                          .
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {group.slots.map((slot, idx) => {
                        const isKosong = slot.status_kader === "KOSONG";
                        const nameChanged = Boolean(
                          slot.nama_kader_terkini &&
                            slot.nama_kader_terkini !== slot.nama_kader_snapshot,
                        );

                        return (
                          <div
                            key={slot.id}
                            className={cn(
                              "flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 bg-white",
                              isKosong
                                ? "border-dashed border-gray-200 bg-gray-50/60"
                                : slot.is_lintas_rw
                                  ? "border-violet-200/80 bg-violet-50/20"
                                  : "border-gray-100",
                            )}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-gray-100 text-[10px] font-bold text-gray-500">
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <p
                                  className={cn(
                                    "text-xs font-semibold truncate",
                                    isKosong
                                      ? "italic font-medium text-gray-400"
                                      : "text-gray-900",
                                  )}
                                >
                                  {isKosong
                                    ? "Slot Kosong"
                                    : slot.nama_kader_snapshot}
                                </p>
                                {nameChanged && !isKosong && (
                                  <p className="text-[10px] text-gray-500 truncate">
                                    Nama terkini: {slot.nama_kader_terkini}
                                  </p>
                                )}
                                <div className="flex flex-wrap items-center gap-1 mt-1">
                                  <span
                                    className={cn(
                                      "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                                      getTaskBadgeClass(slot.tugas),
                                    )}
                                  >
                                    {slot.tugas}
                                  </span>
                                  {slot.status_kader === "NONAKTIF" && (
                                    <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                      Nonaktif
                                    </span>
                                  )}
                                  {slot.status_kader === "TERHAPUS" && (
                                    <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
                                      Terhapus
                                    </span>
                                  )}
                                  {slot.is_lintas_rw && (
                                    <span
                                      title={`RW kader saat ini (${slot.rw_kader ?? "-"}) berbeda dari snapshot formasi (${group.rw_snapshot ?? "-"}).`}
                                      className="inline-flex items-center rounded-full border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700"
                                    >
                                      {slot.rw_kader ?? "Lintas RW"}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Tombol Paginasi Per Formasi */}
          {hasMore && (
            <div className="flex justify-center pt-1">
              <Button
                id="btn-arsip-muat-lebih-banyak"
                type="button"
                variant="outline"
                onClick={handleLoadMore}
                disabled={isLoadingMore || isRefreshing}
                className="h-9 rounded-full border-emerald-200 bg-white px-5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 hover:border-emerald-300 shadow-xs cursor-pointer"
              >
                {isLoadingMore ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    Memuat arsip...
                  </>
                ) : (
                  `Muat Lebih Banyak (${total - items.length} tersisa)`
                )}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* ─── Catatan Retensi Arsip 2 Tahun ─────────────────────────────────── */}
      <div className="flex items-start gap-2 rounded-xl bg-gray-50/90 border border-gray-100 px-3.5 py-2.5 text-[11px] text-gray-500">
        <Info className="h-3.5 w-3.5 shrink-0 text-gray-400 mt-0.5" />
        <p className="leading-relaxed">
          Arsip formasi penugasan disimpan selama{" "}
          <strong className="font-semibold text-gray-700">2 tahun</strong>{" "}
          (formasi terakhir selalu dipertahankan agar urutan rotasi tetap berkelanjutan).
        </p>
      </div>
    </section>
  );
}
