"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FilePenLine,
  FolderOpen,
  Info,
  Loader2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  UserCheck,
  Users,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import {
  formatHeaderSyncTimeWib,
  useRegisterHeaderSync,
} from "@/components/header-sync-provider";
import {
  OP_REVEAL_DELAY,
  revealStyle,
} from "@/components/ui/stagger";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
  safeAbortController,
} from "@/lib/fetch-client";
import {
  compareRekapPetugas,
  formatKategoriKaderBadge,
  formatRwBadgeLabel,
  formatWaktuWibLengkap,
  formatWaktuWibRingkas,
  getPreviousMonthRangeWib,
  getTodayWibDateString,
  shiftDateYmd,
  type RekapPetugasSortDir,
  type RekapPetugasSortField,
} from "@/lib/petugas-format";
import { JENIS_FORM_SKRINING_VALUES } from "@/lib/skrining";
import { cn } from "@/lib/utils";
import type {
  RekapKaderItem,
  RiwayatPetugasAktivitasItem,
  RiwayatPetugasFormFilter,
  RiwayatPetugasJenisAksi,
  RiwayatPetugasJenisAksiFilter,
  RiwayatPetugasKategoriFilter,
  RiwayatPetugasPeranFilter,
  RiwayatPetugasResult,
  RiwayatPetugasStatusKaderFilter,
} from "@/server/riwayat-petugas";

interface RiwayatPetugasTabProps {
  initialData: RiwayatPetugasResult;
}

const PERAN_OPTIONS: ReadonlyArray<{
  value: RiwayatPetugasPeranFilter;
  label: string;
}> = [
  { value: "SEMUA", label: "Semua Meja / Peran" },
  { value: "MEJA_PENDAFTARAN", label: "Meja Pendaftaran" },
  { value: "MEJA_KLUSTER_2", label: "Meja Kluster 2" },
  { value: "MEJA_KLUSTER_3", label: "Meja Kluster 3" },
  { value: "BIDAN_EDIT", label: "Bidan / Edit" },
] as const;

const JENIS_AKSI_OPTIONS: ReadonlyArray<{
  value: RiwayatPetugasJenisAksiFilter;
  label: string;
}> = [
  { value: "SEMUA", label: "Semua Aksi" },
  { value: "PENDAFTARAN", label: "Pendaftaran" },
  { value: "PENCATATAN", label: "Pencatatan Skrining" },
  { value: "KOREKSI", label: "Koreksi Skrining" },
] as const;

const KATEGORI_OPTIONS: ReadonlyArray<{
  value: RiwayatPetugasKategoriFilter;
  label: string;
}> = [
  { value: "SEMUA", label: "Semua Kategori" },
  { value: "K2", label: "K2" },
  { value: "K3", label: "K3" },
  { value: "BIDAN", label: "Bidan" },
] as const;

const STATUS_KADER_OPTIONS: ReadonlyArray<{
  value: RiwayatPetugasStatusKaderFilter;
  label: string;
}> = [
  { value: "SEMUA", label: "Semua Status" },
  { value: "AKTIF", label: "Aktif" },
  { value: "NONAKTIF", label: "Nonaktif" },
  { value: "TERHAPUS", label: "Terhapus / Tanpa ID" },
] as const;

const SORT_OPTIONS: ReadonlyArray<{
  value: string;
  field: RekapPetugasSortField;
  dir: RekapPetugasSortDir;
  label: string;
}> = [
  {
    value: "terakhirBertugas:desc",
    field: "terakhirBertugas",
    dir: "desc",
    label: "Terakhir Bertugas (Terbaru)",
  },
  {
    value: "terakhirBertugas:asc",
    field: "terakhirBertugas",
    dir: "asc",
    label: "Terakhir Bertugas (Terlama)",
  },
  {
    value: "totalAksi:desc",
    field: "totalAksi",
    dir: "desc",
    label: "Total Aktivitas (Terbanyak)",
  },
  {
    value: "totalAksi:asc",
    field: "totalAksi",
    dir: "asc",
    label: "Total Aktivitas (Tersedikit)",
  },
  {
    value: "jumlahPendaftaran:desc",
    field: "jumlahPendaftaran",
    dir: "desc",
    label: "Pendaftaran Terbanyak",
  },
  {
    value: "jumlahSkriningDicatat:desc",
    field: "jumlahSkriningDicatat",
    dir: "desc",
    label: "Skrining Dicatat Terbanyak",
  },
  {
    value: "jumlahEdit:desc",
    field: "jumlahEdit",
    dir: "desc",
    label: "Koreksi / Edit Terbanyak",
  },
  {
    value: "nama:asc",
    field: "nama",
    dir: "asc",
    label: "Nama Petugas (A–Z)",
  },
] as const;

const ALTERNATE_SORT_LABELS: Readonly<Record<string, string>> = {
  "jumlahPendaftaran:asc": "Pendaftaran (Tersedikit)",
  "jumlahSkriningDicatat:asc": "Skrining Dicatat (Tersedikit)",
  "jumlahEdit:asc": "Koreksi / Edit (Tersedikit)",
  "nama:desc": "Nama Petugas (Z–A)",
};

const ACUAN_TANGGAL_TOOLTIP =
  "Pendaftaran & Pencatatan Skrining mengikuti tanggal kunjungan, sedangkan Koreksi Skrining mengikuti tanggal waktu koreksi (WIB). Sistem saat ini mencatat pengedit terakhir per baris skrining.";

const DEFAULT_SORT_FIELD: RekapPetugasSortField = "terakhirBertugas";
const DEFAULT_SORT_DIR: RekapPetugasSortDir = "desc";
const PAGE_LIMIT = 20;

function getAksiBadgeClass(aksi: RiwayatPetugasJenisAksi): string {
  switch (aksi) {
    case "Pendaftaran":
      return "border-blue-200 bg-blue-50 text-blue-700";
    case "Pencatatan Skrining":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "Koreksi Skrining":
      return "border-amber-200 bg-amber-50 text-amber-800";
  }
}

function getPetugasKeyFallbackLabel(key: string): string {
  if (key.startsWith("kader-snap:")) return key.slice("kader-snap:".length);
  if (key.startsWith("bidan:")) return key.slice("bidan:".length);
  if (key.startsWith("kader:")) return `Petugas #${key.slice("kader:".length)}`;
  return key;
}

function renderPetugasBadges(row: RekapKaderItem): React.ReactNode {
  if (row.isBidan) {
    return (
      <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
        Bidan
      </span>
    );
  }

  if (!row.kategoriKader) {
    return (
      <span className="inline-flex items-center rounded-md border border-gray-200 bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-600">
        {row.statusKeaktifan === "TERHAPUS" ? "Terhapus" : "-"}
      </span>
    );
  }

  const katBadge = formatKategoriKaderBadge(row.kategoriKader);
  const katColor =
    katBadge === "K3"
      ? "border-purple-200 bg-purple-50 text-purple-700"
      : katBadge === "K2"
        ? "border-blue-200 bg-blue-50 text-blue-700"
        : "border-gray-200 bg-gray-100 text-gray-700";

  return (
    <>
      <span
        className={cn(
          "inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold",
          katColor,
        )}
      >
        {katBadge}
      </span>
      {row.statusKeaktifan === "NONAKTIF" && (
        <span className="inline-flex items-center rounded-md border border-gray-300 bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">
          Nonaktif
        </span>
      )}
      {row.statusKeaktifan === "TERHAPUS" && (
        <span className="inline-flex items-center rounded-md border border-gray-300 bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">
          Terhapus
        </span>
      )}
      {row.rtRw && (
        <span className="inline-flex items-center rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">
          {formatRwBadgeLabel(row.rtRw)}
        </span>
      )}
    </>
  );
}

function renderSortIcon(
  field: RekapPetugasSortField,
  activeField: RekapPetugasSortField,
  activeDir: RekapPetugasSortDir,
): React.ReactNode {
  if (field !== activeField) {
    return <ArrowUpDown className="h-3 w-3 shrink-0 text-gray-400" />;
  }
  return activeDir === "asc" ? (
    <ArrowUp className="h-3 w-3 shrink-0 text-primary" />
  ) : (
    <ArrowDown className="h-3 w-3 shrink-0 text-primary" />
  );
}

function hasInitialAdvancedFilter(filters: RiwayatPetugasResult["filters"]): boolean {
  return (
    filters.jenisAksi !== "SEMUA" ||
    filters.kategori !== "SEMUA" ||
    filters.rw !== "SEMUA" ||
    filters.form !== "SEMUA" ||
    filters.statusKader !== "SEMUA" ||
    !filters.includeBidan
  );
}

export function RiwayatPetugasTab({ initialData }: Readonly<RiwayatPetugasTabProps>) {
  const [data, setData] = useState<RiwayatPetugasResult>(initialData);
  const [startDate, setStartDate] = useState<string>(initialData.filters.startDate);
  const [endDate, setEndDate] = useState<string>(initialData.filters.endDate);
  const [peran, setPeran] = useState<RiwayatPetugasPeranFilter>(initialData.filters.peran);
  const [searchInput, setSearchInput] = useState<string>(initialData.filters.q);
  const [debouncedQuery, setDebouncedQuery] = useState<string>(initialData.filters.q);

  const [jenisAksi, setJenisAksi] = useState<RiwayatPetugasJenisAksiFilter>(
    initialData.filters.jenisAksi,
  );
  const [kategori, setKategori] = useState<RiwayatPetugasKategoriFilter>(
    initialData.filters.kategori,
  );
  const [rw, setRw] = useState<string>(initialData.filters.rw);
  const [form, setForm] = useState<RiwayatPetugasFormFilter>(initialData.filters.form);
  const [statusKader, setStatusKader] = useState<RiwayatPetugasStatusKaderFilter>(
    initialData.filters.statusKader,
  );
  const [includeBidan, setIncludeBidan] = useState<boolean>(
    initialData.filters.includeBidan,
  );
  const [petugasKey, setPetugasKey] = useState<string>(initialData.filters.petugasKey);

  const [sortField, setSortField] = useState<RekapPetugasSortField>(
    initialData.filters.sort,
  );
  const [sortDir, setSortDir] = useState<RekapPetugasSortDir>(initialData.filters.dir);
  const [isAdvancedOpen, setIsAdvancedOpen] = useState<boolean>(() =>
    hasInitialAdvancedFilter(initialData.filters),
  );

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [lastSyncTime, setLastSyncTime] = useState<string>(() =>
    formatHeaderSyncTimeWib(new Date()),
  );

  const abortRef = useRef<AbortController | null>(null);
  const isFirstFetchEffect = useRef<boolean>(true);

  const todayWib = getTodayWibDateString();
  const { monthStartWib, sevenDaysStartWib, thirtyDaysStartWib, prevMonthRange } =
    useMemo(() => {
      const [curYear, curMonth] = todayWib.split("-");
      return {
        monthStartWib: `${curYear}-${curMonth}-01`,
        sevenDaysStartWib: shiftDateYmd(todayWib, -6),
        thirtyDaysStartWib: shiftDateYmd(todayWib, -29),
        prevMonthRange: getPreviousMonthRangeWib(todayWib),
      };
    }, [todayWib]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    setIsOnline(typeof navigator === "undefined" ? true : navigator.onLine);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchInput.trim();
      if (next !== debouncedQuery) {
        setDebouncedQuery(next);
        setPetugasKey("");
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, debouncedQuery]);

  // Sinkronisasi filter & urutan ke URL query params tanpa menambah riwayat Back browser
  useEffect(() => {
    if (typeof window === "undefined") return;

    const params = new URLSearchParams();
    const isCustomDateRange =
      startDate !== monthStartWib || endDate !== todayWib;
    if (isCustomDateRange) {
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
    }
    if (peran !== "SEMUA") params.set("peran", peran);
    if (debouncedQuery) params.set("q", debouncedQuery);
    if (jenisAksi !== "SEMUA") params.set("jenisAksi", jenisAksi);
    if (kategori !== "SEMUA") params.set("kategori", kategori);
    if (rw !== "SEMUA") params.set("rw", rw);
    if (form !== "SEMUA") params.set("form", form);
    if (statusKader !== "SEMUA") params.set("statusKader", statusKader);
    if (!includeBidan) params.set("includeBidan", "false");
    if (petugasKey) params.set("petugas", petugasKey);
    if (sortField !== DEFAULT_SORT_FIELD || sortDir !== DEFAULT_SORT_DIR) {
      params.set("sort", sortField);
      params.set("dir", sortDir);
    }

    const qs = params.toString();
    const nextUrl = qs
      ? `${window.location.pathname}?${qs}`
      : window.location.pathname;
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [
    startDate,
    endDate,
    peran,
    debouncedQuery,
    jenisAksi,
    kategori,
    rw,
    form,
    statusKader,
    includeBidan,
    petugasKey,
    sortField,
    sortDir,
    monthStartWib,
    todayWib,
  ]);

  const fetchRiwayat = useCallback(
    async (opts?: { append?: boolean; offsetOverride?: number }) => {
      const append = Boolean(opts?.append);
      const nextOffset = opts?.offsetOverride ?? 0;

      safeAbortController(abortRef.current);
      const controller = new AbortController();
      abortRef.current = controller;

      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage(null);

      try {
        const params = new URLSearchParams({
          startDate,
          endDate,
          peran,
          limit: String(PAGE_LIMIT),
          offset: String(nextOffset),
        });
        if (debouncedQuery) params.set("q", debouncedQuery);
        if (jenisAksi !== "SEMUA") params.set("jenisAksi", jenisAksi);
        if (kategori !== "SEMUA") params.set("kategori", kategori);
        if (rw !== "SEMUA") params.set("rw", rw);
        if (form !== "SEMUA") params.set("form", form);
        if (statusKader !== "SEMUA") params.set("statusKader", statusKader);
        if (!includeBidan) params.set("includeBidan", "false");
        if (petugasKey) params.set("petugas", petugasKey);

        const res = await fetchClient(
          `/api/bidan/user/riwayat-petugas?${params.toString()}`,
          {
            cache: "no-store",
            retries: 1,
            timeoutMs: 15_000,
            signal: controller.signal,
            errorContext: "bidan/riwayat-petugas",
          },
        );
        const payload = await readJsonSafely<
          RiwayatPetugasResult & { message?: string }
        >(res);
        if (controller.signal.aborted) return;

        if (!res.ok || !payload) {
          throw new Error(
            extractResponseErrorMessage(
              payload,
              "Gagal memuat riwayat petugas kader.",
            ),
          );
        }

        if (append) {
          setData((prev) => {
            const mergedMap = new Map<string, RiwayatPetugasAktivitasItem>();
            for (const item of prev.aktivitas.items) {
              mergedMap.set(item.id, item);
            }
            for (const item of payload.aktivitas.items) {
              mergedMap.set(item.id, item);
            }
            return {
              ...payload,
              aktivitas: {
                ...payload.aktivitas,
                items: Array.from(mergedMap.values()),
              },
            };
          });
        } else {
          setData(payload);
        }
        setLastSyncTime(formatHeaderSyncTimeWib(new Date()));
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        setErrorMessage(
          getFriendlyErrorMessage(
            err,
            "Gagal memuat riwayat petugas kader.",
            "bidan/riwayat-petugas",
          ),
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
          setIsLoadingMore(false);
        }
      }
    },
    [
      startDate,
      endDate,
      peran,
      debouncedQuery,
      jenisAksi,
      kategori,
      rw,
      form,
      statusKader,
      includeBidan,
      petugasKey,
    ],
  );

  // Perubahan sortField / sortDir sengaja TIDAK memicu refetch API maupun mereset pagination
  useEffect(() => {
    if (isFirstFetchEffect.current) {
      isFirstFetchEffect.current = false;
      return;
    }
    void fetchRiwayat({ append: false, offsetOverride: 0 });
  }, [
    startDate,
    endDate,
    peran,
    debouncedQuery,
    jenisAksi,
    kategori,
    rw,
    form,
    statusKader,
    includeBidan,
    petugasKey,
    fetchRiwayat,
  ]);

  useEffect(() => {
    return () => {
      safeAbortController(abortRef.current);
    };
  }, []);

  useRegisterHeaderSync({
    buttonId: "btn-manual-sync-riwayat-petugas",
    connectionText: isOnline
      ? "Terhubung — tekan untuk menyegarkan riwayat petugas kader."
      : "Perangkat sedang offline.",
    isLoading,
    isOnline,
    isReconnecting: false,
    lastSyncTime,
    refreshLabel: "Segarkan riwayat petugas",
    onRefresh: () => void fetchRiwayat({ append: false, offsetOverride: 0 }),
  });

  // Pengurutan rekapPerKader dilakukan di klien menggunakan useMemo
  const sortedRekap = useMemo(() => {
    return [...data.rekapPerKader].sort((a, b) =>
      compareRekapPetugas(a, b, sortField, sortDir),
    );
  }, [data.rekapPerKader, sortField, sortDir]);

  const rwOptions = useMemo(() => {
    const merged = new Set<string>(data.availableRw);
    if (rw !== "SEMUA") merged.add(rw);
    return Array.from(merged);
  }, [data.availableRw, rw]);

  const activePetugasLabel = useMemo(() => {
    if (!petugasKey) return "";
    const found = data.rekapPerKader.find((r) => r.key === petugasKey);
    if (found) return found.nama;
    return getPetugasKeyFallbackLabel(petugasKey);
  }, [petugasKey, data.rekapPerKader]);

  const activeAdvancedCount =
    (jenisAksi !== "SEMUA" ? 1 : 0) +
    (kategori !== "SEMUA" ? 1 : 0) +
    (rw !== "SEMUA" ? 1 : 0) +
    (form !== "SEMUA" ? 1 : 0) +
    (statusKader !== "SEMUA" ? 1 : 0) +
    (!includeBidan ? 1 : 0);

  const hasCustomFilterOrSort =
    startDate !== monthStartWib ||
    endDate !== todayWib ||
    peran !== "SEMUA" ||
    searchInput.trim() !== "" ||
    activeAdvancedCount > 0 ||
    petugasKey !== "" ||
    sortField !== DEFAULT_SORT_FIELD ||
    sortDir !== DEFAULT_SORT_DIR;

  const isTodayActive = startDate === todayWib && endDate === todayWib;
  const is7DaysActive = startDate === sevenDaysStartWib && endDate === todayWib;
  const is30DaysActive = startDate === thirtyDaysStartWib && endDate === todayWib;
  const isMonthActive = startDate === monthStartWib && endDate === todayWib;
  const isPrevMonthActive =
    startDate === prevMonthRange.startDate && endDate === prevMonthRange.endDate;

  const handleShortcutToday = () => {
    setStartDate(todayWib);
    setEndDate(todayWib);
    setPetugasKey("");
  };

  const handleShortcut7Days = () => {
    setStartDate(sevenDaysStartWib);
    setEndDate(todayWib);
    setPetugasKey("");
  };

  const handleShortcut30Days = () => {
    setStartDate(thirtyDaysStartWib);
    setEndDate(todayWib);
    setPetugasKey("");
  };

  const handleShortcutThisMonth = () => {
    setStartDate(monthStartWib);
    setEndDate(todayWib);
    setPetugasKey("");
  };

  const handleShortcutPrevMonth = () => {
    setStartDate(prevMonthRange.startDate);
    setEndDate(prevMonthRange.endDate);
    setPetugasKey("");
  };

  const handleResetFilters = () => {
    setStartDate(monthStartWib);
    setEndDate(todayWib);
    setPeran("SEMUA");
    setSearchInput("");
    setDebouncedQuery("");
    setJenisAksi("SEMUA");
    setKategori("SEMUA");
    setRw("SEMUA");
    setForm("SEMUA");
    setStatusKader("SEMUA");
    setIncludeBidan(true);
    setPetugasKey("");
    setSortField(DEFAULT_SORT_FIELD);
    setSortDir(DEFAULT_SORT_DIR);
  };

  const handleSelectKaderFilter = (key: string) => {
    setPetugasKey((prev) => (prev === key ? "" : key));
  };

  const handleSortSelectChange = (combined: string) => {
    const matched = SORT_OPTIONS.find((opt) => opt.value === combined);
    if (matched) {
      setSortField(matched.field);
      setSortDir(matched.dir);
    }
  };

  const handleHeaderSortClick = (
    field: RekapPetugasSortField,
    defaultDir: RekapPetugasSortDir,
  ) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(defaultDir);
    }
  };

  const handleLoadMore = () => {
    if (!data.aktivitas.hasMore || isLoadingMore) return;
    void fetchRiwayat({
      append: true,
      offsetOverride: data.aktivitas.items.length,
    });
  };

  const currentSortKey = `${sortField}:${sortDir}`;
  const isAlternateSort = !SORT_OPTIONS.some((opt) => opt.value === currentSortKey);
  const startDateMax = endDate && endDate < todayWib ? endDate : todayWib;

  const getAriaSort = (
    field: RekapPetugasSortField,
  ): "ascending" | "descending" | "none" => {
    if (sortField !== field) return "none";
    return sortDir === "asc" ? "ascending" : "descending";
  };

  return (
    <div className="space-y-5">
      {/* ── Panel Filter ── */}
      <section
        style={revealStyle(OP_REVEAL_DELAY.controls)}
        className="op-reveal rounded-2xl border border-gray-100/90 bg-white p-4 sm:p-5 shadow-sm space-y-4"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
              <ClipboardCheck className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-gray-900">
                Rekap &amp; Riwayat Petugas Kader
              </h2>
              <p className="text-[11px] sm:text-xs text-gray-500">
                Pantau kader bertugas di pendaftaran, pencatatan skrining, dan koreksi data.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              id="btn-riwayat-petugas-hari-ini"
              onClick={handleShortcutToday}
              className={cn(
                "rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap",
                isTodayActive
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100",
              )}
            >
              Hari Ini
            </button>
            <button
              type="button"
              id="btn-riwayat-petugas-7-hari"
              onClick={handleShortcut7Days}
              className={cn(
                "rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap",
                is7DaysActive
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100",
              )}
            >
              7 Hari Terakhir
            </button>
            <button
              type="button"
              id="btn-riwayat-petugas-30-hari"
              onClick={handleShortcut30Days}
              className={cn(
                "rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap",
                is30DaysActive
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100",
              )}
            >
              30 Hari Terakhir
            </button>
            <button
              type="button"
              id="btn-riwayat-petugas-bulan-ini"
              onClick={handleShortcutThisMonth}
              className={cn(
                "rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap",
                isMonthActive
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100",
              )}
            >
              Bulan Ini
            </button>
            <button
              type="button"
              id="btn-riwayat-petugas-bulan-lalu"
              onClick={handleShortcutPrevMonth}
              className={cn(
                "rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap",
                isPrevMonthActive
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100",
              )}
            >
              Bulan Lalu
            </button>
          </div>
        </div>

        {/* Baris Filter Utama */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <label
              htmlFor="riwayat-petugas-start-date"
              className="block text-[11px] font-semibold text-gray-600"
            >
              Dari Tanggal
            </label>
            <DatepickerDMY
              id="riwayat-petugas-start-date"
              value={startDate}
              max={startDateMax}
              onChange={(val) => {
                if (val) {
                  setStartDate(val);
                  setPetugasKey("");
                }
              }}
              ariaLabel="Tanggal mulai"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="riwayat-petugas-end-date"
              className="block text-[11px] font-semibold text-gray-600"
            >
              Sampai Tanggal
            </label>
            <DatepickerDMY
              id="riwayat-petugas-end-date"
              value={endDate}
              min={startDate || undefined}
              max={todayWib}
              onChange={(val) => {
                if (val) {
                  setEndDate(val);
                  setPetugasKey("");
                }
              }}
              ariaLabel="Tanggal akhir"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="riwayat-petugas-peran"
              className="block text-[11px] font-semibold text-gray-600"
            >
              Meja / Peran
            </label>
            <select
              id="riwayat-petugas-peran"
              value={peran}
              onChange={(e) => {
                setPeran(e.target.value as RiwayatPetugasPeranFilter);
                setPetugasKey("");
              }}
              className="h-10 w-full rounded-xl border border-input bg-background px-3 text-xs sm:text-sm font-medium text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              {PERAN_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="riwayat-petugas-search"
              className="block text-[11px] font-semibold text-gray-600"
            >
              Cari Nama Kader / Warga
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                id="riwayat-petugas-search"
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Nama kader atau warga..."
                className="h-10 rounded-xl pl-9 pr-8 text-xs sm:text-sm"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("");
                    setDebouncedQuery("");
                    setPetugasKey("");
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Baris Kontrol Filter Lanjutan & Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
          <button
            type="button"
            id="btn-toggle-filter-lanjutan"
            aria-expanded={isAdvancedOpen}
            aria-controls="riwayat-petugas-advanced-filters"
            onClick={() => setIsAdvancedOpen((prev) => !prev)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
              isAdvancedOpen || activeAdvancedCount > 0
                ? "border-primary/30 bg-primary/5 text-primary"
                : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100",
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
            <span>Filter Lanjutan</span>
            {activeAdvancedCount > 0 && (
              <span className="inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground tabular-nums">
                {activeAdvancedCount}
              </span>
            )}
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 shrink-0 transition-transform duration-200",
                isAdvancedOpen && "rotate-180",
              )}
            />
          </button>

          {hasCustomFilterOrSort && (
            <button
              type="button"
              id="btn-riwayat-petugas-reset-filter"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-50 hover:text-gray-900"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span>Reset Filter</span>
            </button>
          )}
        </div>

        {/* Panel Lipat Filter Lanjutan */}
        {isAdvancedOpen && (
          <div
            id="riwayat-petugas-advanced-filters"
            className="grid grid-cols-1 gap-3 rounded-xl border border-gray-100 bg-gray-50/70 p-3 sm:grid-cols-2 lg:grid-cols-3 sm:p-4"
          >
            <div className="space-y-1">
              <label
                htmlFor="riwayat-petugas-jenis-aksi"
                className="block text-[11px] font-semibold text-gray-600"
              >
                Jenis Aksi
              </label>
              <select
                id="riwayat-petugas-jenis-aksi"
                value={jenisAksi}
                onChange={(e) => {
                  setJenisAksi(e.target.value as RiwayatPetugasJenisAksiFilter);
                  setPetugasKey("");
                }}
                className="h-10 w-full rounded-xl border border-input bg-white px-3 text-xs sm:text-sm font-medium text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                {JENIS_AKSI_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="riwayat-petugas-kategori"
                className="block text-[11px] font-semibold text-gray-600"
              >
                Kategori Kader
              </label>
              <select
                id="riwayat-petugas-kategori"
                value={kategori}
                onChange={(e) => {
                  setKategori(e.target.value as RiwayatPetugasKategoriFilter);
                  setPetugasKey("");
                }}
                className="h-10 w-full rounded-xl border border-input bg-white px-3 text-xs sm:text-sm font-medium text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                {KATEGORI_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="riwayat-petugas-rw"
                className="block text-[11px] font-semibold text-gray-600"
              >
                Wilayah RW
              </label>
              <select
                id="riwayat-petugas-rw"
                value={rw}
                onChange={(e) => {
                  setRw(e.target.value);
                  setPetugasKey("");
                }}
                className="h-10 w-full rounded-xl border border-input bg-white px-3 text-xs sm:text-sm font-medium text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="SEMUA">Semua RW</option>
                {rwOptions.map((rwLabel) => (
                  <option key={rwLabel} value={rwLabel}>
                    {rwLabel}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="riwayat-petugas-form"
                className="block text-[11px] font-semibold text-gray-600"
              >
                Jenis Form Skrining
              </label>
              <select
                id="riwayat-petugas-form"
                value={form}
                onChange={(e) => {
                  setForm(e.target.value as RiwayatPetugasFormFilter);
                  setPetugasKey("");
                }}
                className="h-10 w-full rounded-xl border border-input bg-white px-3 text-xs sm:text-sm font-medium text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="SEMUA">Semua Form</option>
                {JENIS_FORM_SKRINING_VALUES.map((formName) => (
                  <option key={formName} value={formName}>
                    {formName}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="riwayat-petugas-status-kader"
                className="block text-[11px] font-semibold text-gray-600"
              >
                Status Kader
              </label>
              <select
                id="riwayat-petugas-status-kader"
                value={statusKader}
                onChange={(e) => {
                  setStatusKader(e.target.value as RiwayatPetugasStatusKaderFilter);
                  setPetugasKey("");
                }}
                className="h-10 w-full rounded-xl border border-input bg-white px-3 text-xs sm:text-sm font-medium text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                {STATUS_KADER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <span className="block text-[11px] font-semibold text-gray-600">
                Cakupan Koreksi Bidan
              </span>
              <label
                htmlFor="riwayat-petugas-include-bidan"
                className="flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-input bg-white px-3 transition-colors hover:bg-gray-50"
              >
                <span className="text-xs sm:text-sm font-medium text-gray-800">
                  Sertakan Bidan
                </span>
                <input
                  id="riwayat-petugas-include-bidan"
                  type="checkbox"
                  checked={includeBidan}
                  onChange={(e) => {
                    setIncludeBidan(e.target.checked);
                    setPetugasKey("");
                  }}
                  className="h-4 w-4 rounded border-gray-300 text-primary accent-primary focus:ring-primary/20"
                />
              </label>
            </div>
          </div>
        )}
      </section>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* ── 4 Kartu Ringkasan ── */}
      <section
        style={revealStyle(OP_REVEAL_DELAY.statsBase)}
        className="op-reveal grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <article className="flex flex-col items-center justify-center rounded-2xl border border-blue-100 bg-blue-50/60 p-4 text-center shadow-xs">
          <UserCheck className="h-5 w-5 text-blue-600 mb-1" />
          <p className="text-[11px] font-semibold text-blue-700">
            Pendaftaran Tercatat
          </p>
          <p className="mt-1 text-2xl font-bold text-blue-900 tabular-nums">
            {data.summary.totalPendaftaran}
          </p>
        </article>

        <article className="flex flex-col items-center justify-center rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4 text-center shadow-xs">
          <ClipboardList className="h-5 w-5 text-emerald-600 mb-1" />
          <p className="text-[11px] font-semibold text-emerald-700">
            Skrining Dicatat
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-900 tabular-nums">
            {data.summary.totalPencatatan}
          </p>
        </article>

        <article className="flex flex-col items-center justify-center rounded-2xl border border-amber-100 bg-amber-50/60 p-4 text-center shadow-xs">
          <FilePenLine className="h-5 w-5 text-amber-600 mb-1" />
          <p className="inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-amber-700">
            <span>Koreksi / Edit</span>
            <span
              title={ACUAN_TANGGAL_TOOLTIP}
              aria-label={ACUAN_TANGGAL_TOOLTIP}
              className="inline-flex items-center text-amber-600/80 cursor-help"
            >
              <Info className="h-3.5 w-3.5 shrink-0" />
            </span>
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-900 tabular-nums">
            {data.summary.totalKoreksi}
          </p>
        </article>

        <article className="flex flex-col items-center justify-center rounded-2xl border border-gray-200 bg-white p-4 text-center shadow-xs">
          <Users className="h-5 w-5 text-primary mb-1" />
          <p className="text-[11px] font-semibold text-gray-600">
            Kader Bertugas
          </p>
          <p className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">
            {data.summary.totalKaderAktif}
          </p>
          {data.summary.totalBidanAktif > 0 && (
            <p
              title={`Angka utama hanya menghitung kader non-Bidan. Terdapat +${data.summary.totalBidanAktif} Bidan yang melakukan koreksi pada filter ini.`}
              className="mt-0.5 text-[11px] font-medium text-emerald-700 tabular-nums"
            >
              +{data.summary.totalBidanAktif} Bidan
            </p>
          )}
        </article>
      </section>

      {/* ── Ringkasan per Kader / Petugas ── */}
      <section
        style={revealStyle(OP_REVEAL_DELAY.content)}
        className="op-reveal rounded-2xl border border-gray-100/90 bg-white shadow-sm overflow-hidden"
      >
        <div className="flex flex-col gap-2.5 border-b border-gray-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-gray-900">
              Ringkasan per Kader / Petugas
            </h3>
            <p className="text-[11px] text-gray-500">
              Klik nama petugas untuk menyaring rincian aktivitas di bawah.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isLoading && (
              <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
            )}
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <label
                htmlFor="riwayat-petugas-sort"
                className="text-[11px] font-semibold text-gray-600 whitespace-nowrap"
              >
                Urutkan
              </label>
              <select
                id="riwayat-petugas-sort"
                value={currentSortKey}
                onChange={(e) => handleSortSelectChange(e.target.value)}
                className="h-9 flex-1 sm:flex-none sm:min-w-[215px] rounded-xl border border-input bg-background px-2.5 text-xs font-medium text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
                {isAlternateSort && (
                  <option value={currentSortKey}>
                    {ALTERNATE_SORT_LABELS[currentSortKey] ??
                      `${sortField} (${sortDir})`}
                  </option>
                )}
              </select>
            </div>
          </div>
        </div>

        {sortedRekap.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
            <FolderOpen className="h-8 w-8 text-gray-300 mb-2" />
            <p className="text-xs font-semibold text-gray-700">
              Belum ada catatan petugas pada periode ini
            </p>
            <p className="mt-0.5 text-[11px] text-gray-400 max-w-sm">
              Data lama sebelum fitur pencatatan petugas aktif tetap tersimpan tanpa nama petugas.
            </p>
          </div>
        ) : (
          <>
            {/* Tabel Desktop */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-gray-50 text-[11px] font-semibold text-gray-600">
                  <tr>
                    <th
                      className="border-b border-gray-200 px-4 py-2.5"
                      aria-sort={getAriaSort("nama")}
                    >
                      <button
                        type="button"
                        onClick={() => handleHeaderSortClick("nama", "asc")}
                        className="inline-flex items-center gap-1 hover:text-gray-900 focus:outline-none"
                      >
                        <span>Nama Petugas</span>
                        {renderSortIcon("nama", sortField, sortDir)}
                      </button>
                    </th>
                    <th className="border-b border-gray-200 px-3 py-2.5 text-center">
                      Kategori / RW
                    </th>
                    <th
                      className="border-b border-gray-200 px-3 py-2.5 text-center"
                      aria-sort={getAriaSort("jumlahPendaftaran")}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          handleHeaderSortClick("jumlahPendaftaran", "desc")
                        }
                        className="inline-flex items-center justify-center gap-1 hover:text-gray-900 focus:outline-none"
                      >
                        <span>Pendaftaran</span>
                        {renderSortIcon("jumlahPendaftaran", sortField, sortDir)}
                      </button>
                    </th>
                    <th
                      className="border-b border-gray-200 px-3 py-2.5 text-center"
                      aria-sort={getAriaSort("jumlahSkriningDicatat")}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          handleHeaderSortClick("jumlahSkriningDicatat", "desc")
                        }
                        className="inline-flex items-center justify-center gap-1 hover:text-gray-900 focus:outline-none"
                      >
                        <span>Skrining Dicatat</span>
                        {renderSortIcon(
                          "jumlahSkriningDicatat",
                          sortField,
                          sortDir,
                        )}
                      </button>
                    </th>
                    <th
                      className="border-b border-gray-200 px-3 py-2.5 text-center"
                      aria-sort={getAriaSort("jumlahEdit")}
                    >
                      <button
                        type="button"
                        onClick={() => handleHeaderSortClick("jumlahEdit", "desc")}
                        className="inline-flex items-center justify-center gap-1 hover:text-gray-900 focus:outline-none"
                      >
                        <span>Koreksi / Edit</span>
                        {renderSortIcon("jumlahEdit", sortField, sortDir)}
                      </button>
                    </th>
                    <th
                      className="border-b border-gray-200 px-3 py-2.5 text-center"
                      aria-sort={getAriaSort("totalAksi")}
                    >
                      <button
                        type="button"
                        onClick={() => handleHeaderSortClick("totalAksi", "desc")}
                        className="inline-flex items-center justify-center gap-1 hover:text-gray-900 focus:outline-none"
                      >
                        <span>Total</span>
                        {renderSortIcon("totalAksi", sortField, sortDir)}
                      </button>
                    </th>
                    <th
                      className="border-b border-gray-200 px-4 py-2.5 text-right"
                      aria-sort={getAriaSort("terakhirBertugas")}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          handleHeaderSortClick("terakhirBertugas", "desc")
                        }
                        className="inline-flex items-center justify-end gap-1 hover:text-gray-900 focus:outline-none"
                      >
                        <span>Terakhir Bertugas</span>
                        {renderSortIcon("terakhirBertugas", sortField, sortDir)}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {sortedRekap.map((row) => {
                    const isActiveFilter = petugasKey === row.key;
                    const waktuRingkas =
                      formatWaktuWibRingkas(row.terakhirBertugas) || "-";
                    const waktuLengkap =
                      formatWaktuWibLengkap(row.terakhirBertugas) ?? undefined;

                    return (
                      <tr
                        key={row.key}
                        onClick={() => handleSelectKaderFilter(row.key)}
                        className={cn(
                          "cursor-pointer transition-colors",
                          isActiveFilter ? "bg-primary/5" : "hover:bg-gray-50/80",
                        )}
                      >
                        <td className="px-4 py-2.5 font-semibold text-gray-900">
                          {row.nama}
                        </td>
                        <td className="px-3 py-2.5 text-center whitespace-nowrap">
                          <div className="inline-flex flex-wrap items-center justify-center gap-1">
                            {renderPetugasBadges(row)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center tabular-nums font-medium text-blue-700">
                          {row.jumlahPendaftaran}
                        </td>
                        <td className="px-3 py-2.5 text-center tabular-nums font-medium text-emerald-700">
                          {row.jumlahSkriningDicatat}
                        </td>
                        <td className="px-3 py-2.5 text-center tabular-nums font-medium text-amber-700">
                          {row.jumlahEdit}
                        </td>
                        <td className="px-3 py-2.5 text-center tabular-nums font-bold text-gray-900">
                          {row.totalAksi}
                        </td>
                        <td
                          title={waktuLengkap}
                          className="px-4 py-2.5 text-right whitespace-nowrap text-gray-600 tabular-nums"
                        >
                          {waktuRingkas}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Kartu Mobile */}
            <div className="divide-y divide-gray-100 md:hidden">
              {sortedRekap.map((row) => {
                const isActiveFilter = petugasKey === row.key;
                const waktuRingkas =
                  formatWaktuWibRingkas(row.terakhirBertugas) || "-";
                const waktuLengkap =
                  formatWaktuWibLengkap(row.terakhirBertugas) ?? undefined;

                return (
                  <button
                    key={row.key}
                    type="button"
                    onClick={() => handleSelectKaderFilter(row.key)}
                    className={cn(
                      "w-full p-4 text-left space-y-2 transition-colors",
                      isActiveFilter ? "bg-primary/5" : "bg-white hover:bg-gray-50",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-bold text-gray-900 leading-snug break-words">
                        {row.nama}
                      </span>
                      <div className="inline-flex flex-wrap items-center justify-end gap-1 shrink-0">
                        {renderPetugasBadges(row)}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-gray-50 p-2 text-center text-[11px]">
                      <div>
                        <span className="block text-gray-500">Daftar</span>
                        <span className="font-bold text-blue-700 tabular-nums">
                          {row.jumlahPendaftaran}
                        </span>
                      </div>
                      <div>
                        <span className="block text-gray-500">Catat</span>
                        <span className="font-bold text-emerald-700 tabular-nums">
                          {row.jumlahSkriningDicatat}
                        </span>
                      </div>
                      <div>
                        <span className="block text-gray-500">Koreksi</span>
                        <span className="font-bold text-amber-700 tabular-nums">
                          {row.jumlahEdit}
                        </span>
                      </div>
                    </div>

                    <p
                      title={waktuLengkap}
                      className="flex items-center gap-1 text-[11px] text-gray-500"
                    >
                      <Clock className="h-3 w-3 shrink-0" />
                      <span>Terakhir bertugas: {waktuRingkas}</span>
                    </p>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* ── Daftar Rincian Aktivitas ── */}
      <section
        style={revealStyle(OP_REVEAL_DELAY.content)}
        className="op-reveal rounded-2xl border border-gray-100/90 bg-white shadow-sm overflow-hidden"
      >
        <div className="space-y-2 border-b border-gray-100 px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-gray-900">
                Rincian Aktivitas Petugas
              </h3>
              <p className="text-[11px] text-gray-500">
                Menampilkan {data.aktivitas.items.length} dari {data.aktivitas.total} catatan
              </p>
            </div>

            {petugasKey && (
              <button
                type="button"
                id="chip-filter-petugas-aktif"
                onClick={() => setPetugasKey("")}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/15"
              >
                <span className="break-words text-left">
                  Menyaring: {activePetugasLabel}
                </span>
                <X className="h-3.5 w-3.5 shrink-0" />
              </button>
            )}
          </div>

          <p className="flex items-start gap-1.5 text-[11px] text-gray-500 leading-relaxed">
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-gray-400" />
            <span>{ACUAN_TANGGAL_TOOLTIP}</span>
          </p>
        </div>

        {data.aktivitas.items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
            <FolderOpen className="h-8 w-8 text-gray-300 mb-2" />
            <p className="text-xs font-semibold text-gray-700">
              Tidak ada rincian aktivitas ditemukan
            </p>
            <p className="mt-0.5 text-[11px] text-gray-400">
              Coba perluas rentang tanggal, ubah meja/peran, atau hapus kata kunci pencarian.
            </p>
          </div>
        ) : (
          <>
            {/* Tabel Desktop */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-gray-50 text-[11px] font-semibold text-gray-600">
                  <tr>
                    <th className="border-b border-gray-200 px-4 py-2.5">
                      Tanggal &amp; Jam (WIB)
                    </th>
                    <th className="border-b border-gray-200 px-3 py-2.5">
                      Meja / Peran
                    </th>
                    <th className="border-b border-gray-200 px-3 py-2.5">
                      Jenis Aksi
                    </th>
                    <th className="border-b border-gray-200 px-3 py-2.5">
                      Petugas / Kader
                    </th>
                    <th className="border-b border-gray-200 px-3 py-2.5">
                      Warga
                    </th>
                    <th className="border-b border-gray-200 px-4 py-2.5">
                      Form Skrining
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.aktivitas.items.map((item) => {
                    const waktuRingkas = formatWaktuWibRingkas(item.waktu) || "-";
                    const waktuLengkap =
                      formatWaktuWibLengkap(item.waktu) ?? undefined;
                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-gray-50/70 transition-colors"
                      >
                        <td
                          title={waktuLengkap}
                          className="px-4 py-2.5 whitespace-nowrap text-gray-600 tabular-nums"
                        >
                          {waktuRingkas}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-gray-700 font-medium">
                          {item.meja}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                              getAksiBadgeClass(item.aksi),
                            )}
                          >
                            {item.aksi}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-gray-900">
                          {item.namaPetugas}
                        </td>
                        <td className="px-3 py-2.5 text-gray-800">
                          {item.namaWarga}
                        </td>
                        <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">
                          {item.kategoriForm || "-"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Kartu Mobile */}
            <div className="divide-y divide-gray-100 md:hidden">
              {data.aktivitas.items.map((item) => {
                const waktuRingkas = formatWaktuWibRingkas(item.waktu) || "-";
                const waktuLengkap =
                  formatWaktuWibLengkap(item.waktu) ?? undefined;
                return (
                  <div key={item.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                          getAksiBadgeClass(item.aksi),
                        )}
                      >
                        {item.aksi}
                      </span>
                      <span
                        title={waktuLengkap}
                        className="text-[11px] text-gray-500 tabular-nums whitespace-nowrap"
                      >
                        {waktuRingkas}
                      </span>
                    </div>
                    <div className="space-y-0.5 text-xs">
                      <p className="font-bold text-gray-900 break-words">
                        {item.namaPetugas}
                      </p>
                      <p className="text-gray-600">
                        {item.meja} • Warga:{" "}
                        <strong className="text-gray-800">
                          {item.namaWarga}
                        </strong>
                      </p>
                      {item.kategoriForm && (
                        <p className="text-[11px] text-gray-500">
                          {item.kategoriForm}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer Load More */}
            {data.aktivitas.hasMore && (
              <div className="flex justify-center border-t border-gray-100 bg-gray-50/70 px-4 py-3">
                <Button
                  id="btn-load-more-riwayat-petugas"
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isLoadingMore}
                  isLoading={isLoadingMore}
                  loadingLabel="Memuat..."
                  onClick={handleLoadMore}
                >
                  Muat lebih banyak
                </Button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
