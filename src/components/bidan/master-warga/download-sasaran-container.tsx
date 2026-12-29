"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Filter,
  Home,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
  Users,
} from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { useRegisterHeaderSync } from "@/components/header-sync-provider";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { CenteredFilterSelect } from "@/components/ui/centered-filter-select";
import { NikSementaraBadge } from "@/components/ui/nik-sementara-badge";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";
import { cn, formatJenisKelamin } from "@/lib/utils";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
  safeAbortController,
} from "@/lib/fetch-client";
import {
  DOMISILI_FILTER_OPTIONS,
  getSasaranOptions,
  STATUS_KEAKTIFAN_OPTIONS,
} from "./area-pengelolaan";
import {
  buildFilename,
  formatHeaderSasaranPdf,
} from "./download-sasaran-modal";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import {
  buildRtFilterOptions,
  buildRwFilterOptions,
  type WilayahOptionsPayload,
} from "@/lib/wilayah-config";
import {
  getAmbangUsia,
  type AturanStatusUsiaItem,
} from "@/lib/status-usia-config";
import type {
  PaginatedWargaResult,
  WargaWithDerived,
} from "@/server/data";

export const DOWNLOAD_SASARAN_PAGE_SIZE = 20;

type UkuranKertas = "A4" | "A5";

export interface DownloadSasaranControlledFilters {
  sasaran: string;
  statusKeaktifan: string;
  domisili: string;
  rw: string;
  rt: string;
  onSasaranChange: (value: string) => void;
  onStatusKeaktifanChange: (value: string) => void;
  onDomisiliChange: (value: string) => void;
  onRwChange: (value: string) => void;
  onRtChange: (value: string) => void;
  onResetFilters: () => void;
}

export interface DownloadSasaranContainerProps {
  initialWargaResult: PaginatedWargaResult;
  initialAturanStatusUsia?: AturanStatusUsiaItem[];
  initialSasaran?: string;
  initialStatus?: string;
  initialDomisili?: string;
  initialRw?: string;
  initialRt?: string;
  pageSize?: number;
  title?: string;
  /** Mode terintegrasi di dalam halaman Laporan Sasaran (tanpa MenuPage, MenuHeaderCard, dan sync header ganda). */
  embedded?: boolean;
  /** State filter terkontrol dari induk agar sinkron dua arah dengan SasaranSlider & URL. */
  controlledFilters?: DownloadSasaranControlledFilters;
  /** Aturan status usia terkontrol dari induk agar tetap selaras dengan polling real-time. */
  controlledAturanStatusUsia?: AturanStatusUsiaItem[];
  /** Opsi wilayah terkontrol dari induk agar tidak memanggil /api/wilayah dua kali. */
  controlledWilayah?: {
    wilayah: WilayahOptionsPayload;
    isLoading: boolean;
  };
  /** Total kartu sasaran untuk filter aktif guna mendeteksi pembaruan data saat polling. */
  expectedCardTotal?: number;
  /** Filter key yang sudah berhasil dimuat oleh polling kartu sasaran. */
  expectedCountsFilterKey?: string;
  /** Filter key aktif saat ini pada polling kartu sasaran. */
  currentCountsFilterKey?: string;
  /** Counter pemicu refresh dari tombol sync header induk. */
  externalRefreshToken?: number;
  /** Callback saat pengguna menekan "Data diperbarui — Muat ulang tabel". */
  onRequestRefreshAll?: () => void;
  /** Callback pelaporan status sync/loading tabel ke induk. */
  onTableSyncStateChange?: (state: {
    isLoading: boolean;
    isOnline: boolean;
    lastSyncTime: string;
  }) => void;
  /** ID anchor elemen tabel pratinjau untuk tautan lompat cepat mobile. */
  tableSectionId?: string;
}

function formatTanggalId(value: Date | string | null | undefined): string {
  if (!value) return "-";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function normalizeRtCode(rt: string): string {
  const cleaned = rt.replace(/^RT\s*/i, "").trim();
  if (!cleaned) return "";
  return /^\d+$/.test(cleaned) ? cleaned.padStart(2, "0") : cleaned;
}

function buildDownloadFilenameWithRt(
  sasaran: string,
  rw: string,
  rt: string,
  format: "xlsx" | "pdf",
  status: string,
  domisili: string,
): string {
  const base = buildFilename(sasaran, rw, format, status, domisili);
  const normalizedRt = normalizeRtCode(rt);
  if (!normalizedRt) return base;
  const ext = `.${format}`;
  const rtSuffix = `_RT_${normalizedRt}`;
  return base.endsWith(ext)
    ? `${base.slice(0, -ext.length)}${rtSuffix}${ext}`
    : `${base}${rtSuffix}`;
}

function getStatusBadgeClass(status: string): string {
  if (status === "Aktif") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (status === "Pindah") {
    return "bg-amber-50 text-amber-800 border-amber-200";
  }
  return "bg-red-50 text-red-700 border-red-200";
}

function getStatusMedisBadgeClass(statusMedis: string): string {
  switch (statusMedis) {
    case "Ibu Hamil":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "Ibu Nifas":
      return "bg-purple-50 text-purple-700 border-purple-200";
    case "Ibu Menyusui":
      return "bg-sky-50 text-sky-700 border-sky-200";
    default:
      return "bg-gray-50 text-gray-600 border-gray-200";
  }
}

function StandaloneHeaderSyncBridge({
  isOnline,
  isLoading,
  lastSyncTime,
  onRefresh,
}: Readonly<{
  isOnline: boolean;
  isLoading: boolean;
  lastSyncTime: string;
  onRefresh: () => void;
}>) {
  useRegisterHeaderSync({
    buttonId: "btn-manual-sync-download-sasaran",
    connectionText: isOnline
      ? "Tersinkron dengan data sasaran & aturan usia terbaru."
      : "Terputus — Menyambungkan ulang...",
    isLoading,
    isOnline,
    lastSyncTime,
    onRefresh,
  });

  return null;
}

export function DownloadSasaranContainer(
  props: Readonly<DownloadSasaranContainerProps>,
) {
  if (props.controlledWilayah) {
    return (
      <DownloadSasaranContent
        {...props}
        wilayahOptions={props.controlledWilayah.wilayah}
        isWilayahLoading={props.controlledWilayah.isLoading}
      />
    );
  }
  return <DownloadSasaranStandaloneWilayahBridge {...props} />;
}

function DownloadSasaranStandaloneWilayahBridge(
  props: Readonly<DownloadSasaranContainerProps>,
) {
  const { wilayah: wilayahOptions, isLoading: isWilayahLoading } =
    useWilayahOptions();

  return (
    <DownloadSasaranContent
      {...props}
      wilayahOptions={wilayahOptions}
      isWilayahLoading={isWilayahLoading}
    />
  );
}

interface DownloadSasaranContentProps extends DownloadSasaranContainerProps {
  wilayahOptions: WilayahOptionsPayload;
  isWilayahLoading: boolean;
}

function DownloadSasaranContent({
  initialWargaResult,
  initialAturanStatusUsia,
  initialSasaran = "",
  initialStatus = "Aktif",
  initialDomisili = "Semua Domisili",
  initialRw = "",
  initialRt = "",
  pageSize = DOWNLOAD_SASARAN_PAGE_SIZE,
  title = "Download Sasaran",
  embedded = false,
  controlledFilters,
  controlledAturanStatusUsia,
  wilayahOptions,
  isWilayahLoading,
  expectedCardTotal,
  expectedCountsFilterKey,
  currentCountsFilterKey,
  externalRefreshToken,
  onRequestRefreshAll,
  onTableSyncStateChange,
  tableSectionId = "pratinjau-data-sasaran",
}: Readonly<DownloadSasaranContentProps>) {
  const isControlled = Boolean(controlledFilters);
  const resolvedPageSize =
    Number.isInteger(pageSize) && pageSize > 0
      ? pageSize
      : DOWNLOAD_SASARAN_PAGE_SIZE;

  // ─── Aturan Status Usia Dinamis ───
  const [internalAturanStatusUsia, setInternalAturanStatusUsia] = useState<
    AturanStatusUsiaItem[] | undefined
  >(initialAturanStatusUsia);
  const aturanStatusUsia = controlledAturanStatusUsia ?? internalAturanStatusUsia;

  // ─── Filter States (Mendukung Mode Standalone & Terkontrol) ───
  const [internalSasaran, setInternalSasaran] = useState<string>(initialSasaran);
  const [internalStatusKeaktifan, setInternalStatusKeaktifan] =
    useState<string>(initialStatus);
  const [internalDomisili, setInternalDomisili] =
    useState<string>(initialDomisili);
  const [internalRw, setInternalRw] = useState<string>(initialRw);
  const [internalRt, setInternalRt] = useState<string>(initialRt);

  const sasaran = controlledFilters ? controlledFilters.sasaran : internalSasaran;
  const statusKeaktifan = controlledFilters
    ? controlledFilters.statusKeaktifan
    : internalStatusKeaktifan;
  const domisili = controlledFilters
    ? controlledFilters.domisili
    : internalDomisili;
  const rw = controlledFilters ? controlledFilters.rw : internalRw;
  const rt = controlledFilters ? controlledFilters.rt : internalRt;

  const filterKey = useMemo(
    () => JSON.stringify([sasaran, statusKeaktifan, domisili, rw, rt]),
    [sasaran, statusKeaktifan, domisili, rw, rt],
  );

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResetKey, setSearchResetKey] = useState<number>(0);
  const [page, setPage] = useState<number>(1);

  // ─── Data States ───
  const [rows, setRows] = useState<WargaWithDerived[]>(initialWargaResult.warga);
  const [total, setTotal] = useState<number>(initialWargaResult.total);
  const [loadedFilterKey, setLoadedFilterKey] = useState<string>(filterKey);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // ─── Export States ───
  const [ukuranKertas, setUkuranKertas] = useState<UkuranKertas>("A4");
  const [downloadingFormat, setDownloadingFormat] = useState<"xlsx" | "pdf" | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const downloadingRef = useRef<boolean>(false);

  // ─── Sync States ───
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>("");

  const abortRef = useRef<AbortController | null>(null);
  const isFirstFetchRef = useRef<boolean>(true);
  const prevFilterKeyRef = useRef<string>(filterKey);
  const prevRefreshTokenRef = useRef<number | undefined>(externalRefreshToken);
  const searchQueryRef = useRef<string>("");

  const ambangUsia = useMemo(
    () => getAmbangUsia(aturanStatusUsia),
    [aturanStatusUsia],
  );
  const sasaranOptions = useMemo(
    () => getSasaranOptions(aturanStatusUsia),
    [aturanStatusUsia],
  );
  const rwFilterOptions = useMemo(
    () =>
      buildRwFilterOptions(wilayahOptions, {
        allValue: "",
        allLabel: "Semua RW",
      }),
    [wilayahOptions],
  );
  const rtFilterOptions = useMemo(
    () =>
      buildRtFilterOptions(wilayahOptions, rw, {
        allValue: "",
        allLabel: "Semua RT",
      }),
    [wilayahOptions, rw],
  );

  // Hindari reset halaman saat re-render (mis. pindah ke halaman 2) akibat callback SearchInput baru
  const handleSearchDebouncedChange = useCallback((q: string) => {
    if (q === searchQueryRef.current) return;
    searchQueryRef.current = q;
    setSearchQuery(q);
    setPage(1);
  }, []);

  // Reset RT saat RW berubah apabila RT tidak lagi valid
  const handleRwChange = useCallback(
    (nextRw: string) => {
      if (controlledFilters) {
        controlledFilters.onRwChange(nextRw);
        setPage(1);
        return;
      }
      setInternalRw(nextRw);
      setPage(1);
      if (!rt) return;
      const validRts = buildRtFilterOptions(wilayahOptions, nextRw);
      if (!validRts.some((opt) => opt.value === rt)) {
        setInternalRt("");
      }
    },
    [controlledFilters, rt, wilayahOptions],
  );

  // Jaga konsistensi RW/RT di mode standalone saat konfigurasi wilayah aktual telah dimuat dari server
  useEffect(() => {
    if (isControlled) return;
    if (isWilayahLoading || wilayahOptions.menggunakan_default_fallback) {
      return;
    }
    if (
      rw &&
      !wilayahOptions.rw_list.some(
        (item) => item.kode_rw === rw && item.is_active,
      )
    ) {
      setInternalRw("");
      if (rt) setInternalRt("");
      setPage((prev) => (prev === 1 ? prev : 1));
      return;
    }
    if (rt) {
      const validRts = buildRtFilterOptions(wilayahOptions, rw);
      if (!validRts.some((opt) => opt.value !== "" && opt.value === rt)) {
        setInternalRt("");
        setPage((prev) => (prev === 1 ? prev : 1));
      }
    }
  }, [isControlled, isWilayahLoading, wilayahOptions, rw, rt]);

  // Sinkronkan filter ke query string URL di mode standalone (di mode embedded dikelola SasaranContainer)
  useEffect(() => {
    if (isControlled || typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (sasaran) params.set("sasaran", sasaran);
    if (statusKeaktifan && statusKeaktifan !== "Aktif") {
      params.set("status", statusKeaktifan);
    }
    if (domisili && domisili !== "Semua Domisili") {
      params.set("domisili", domisili);
    }
    if (rw) params.set("rw", rw);
    if (rt) params.set("rt", rt);

    const queryString = params.toString();
    const { pathname, search, hash } = window.location;
    const currentUrl = `${pathname}${search}${hash}`;
    const nextUrl = queryString
      ? `${pathname}?${queryString}${hash}`
      : `${pathname}${hash}`;

    if (nextUrl !== currentUrl) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, [isControlled, sasaran, statusKeaktifan, domisili, rw, rt]);

  const fetchAturanStatusUsia = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (domisili && domisili !== "Semua Domisili" && domisili !== "SEMUA") {
        params.set("domisili", domisili);
      }
      if (rw) params.set("rw", rw);
      if (rt) params.set("rt", rt);
      if (statusKeaktifan) params.set("status", statusKeaktifan);

      const res = await fetchClient(
        `/api/bidan/master-warga/sasaran?${params.toString()}`,
        {
          cache: "no-store",
          retries: 0,
          timeoutMs: 15_000,
          errorContext: "DownloadSasaran.fetchAturanStatusUsia",
        },
      );
      if (!res.ok) return;
      const json = await readJsonSafely<{
        aturan_status_usia?: AturanStatusUsiaItem[];
      }>(res);
      if (
        Array.isArray(json?.aturan_status_usia) &&
        json.aturan_status_usia.length === 7
      ) {
        setInternalAturanStatusUsia(json.aturan_status_usia);
      }
    } catch {
      // Tetap gunakan label aturan terakhir yang tersedia bila gagal sinkronisasi label
    }
  }, [domisili, rw, rt, statusKeaktifan]);

  const fetchPreviewPage = useCallback(
    async (targetPage: number, isSyncAction = false) => {
      safeAbortController(abortRef.current);
      const controller = new AbortController();
      abortRef.current = controller;
      const requestFilterKey = filterKey;

      try {
        setLoadError(null);
        setIsLoading(true);
        if (isSyncAction) {
          setIsSyncing(true);
        }

        const offset = Math.max(0, (targetPage - 1) * resolvedPageSize);
        const params = new URLSearchParams();
        if (domisili && domisili !== "Semua Domisili" && domisili !== "SEMUA") {
          params.set("domisili", domisili);
        }
        if (rw) params.set("rw", rw);
        if (rt) params.set("rt", rt);
        if (statusKeaktifan) params.set("status", statusKeaktifan);
        if (sasaran) params.set("sasaran", sasaran);
        if (searchQuery.trim()) params.set("q", searchQuery.trim());
        params.set("sort", "a-z");
        params.set("offset", String(offset));
        params.set("limit", String(resolvedPageSize));

        const res = await fetchClient(
          `/api/bidan/master-warga/warga?${params.toString()}`,
          {
            cache: "no-store",
            retries: 1,
            timeoutMs: 15_000,
            signal: controller.signal,
            errorContext: "DownloadSasaran.fetchPreviewPage",
          },
        );

        const json = await readJsonSafely<{
          success?: boolean;
          data?: WargaWithDerived[];
          total?: number;
          error?: string;
          message?: string;
        }>(res);
        if (controller.signal.aborted) return;

        if (!res.ok || !json?.success || !Array.isArray(json.data)) {
          throw new Error(
            extractResponseErrorMessage(json, `Gagal memuat pratinjau data (Status ${res.status}).`),
          );
        }

        setRows(json.data);
        setTotal(typeof json.total === "number" ? json.total : json.data.length);
        setLoadedFilterKey(requestFilterKey);
        setIsOnline(true);
        setLastSyncTime(
          new Date().toLocaleTimeString("id-ID", {
            timeZone: "Asia/Jakarta",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          }),
        );
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        setIsOnline(false);
        setLoadError(
          getFriendlyErrorMessage(
            err,
            "Gagal memuat tabel pratinjau sasaran.",
            "DownloadSasaran.fetchPreviewPage",
          ),
        );
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setIsLoading(false);
          setIsSyncing(false);
        }
      }
    },
    [domisili, rw, rt, statusKeaktifan, sasaran, searchQuery, resolvedPageSize, filterKey],
  );

  useEffect(() => {
    setLastSyncTime(
      new Date().toLocaleTimeString("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    );

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      safeAbortController(abortRef.current);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    if (isFirstFetchRef.current) {
      isFirstFetchRef.current = false;
      prevFilterKeyRef.current = filterKey;
      return;
    }

    // Jika filter berubah saat berada di halaman > 1, reset ke halaman 1 dahulu
    // agar tidak mengirim request ganda (halaman lama lalu halaman 1).
    if (prevFilterKeyRef.current !== filterKey) {
      prevFilterKeyRef.current = filterKey;
      if (page !== 1) {
        setPage(1);
        return;
      }
    }

    void fetchPreviewPage(page);
  }, [filterKey, searchQuery, page, fetchPreviewPage]);

  // Trigger refresh halaman tabel aktif dari tombol sync header induk (mode embedded)
  useEffect(() => {
    if (externalRefreshToken === undefined) return;
    if (prevRefreshTokenRef.current === undefined) {
      prevRefreshTokenRef.current = externalRefreshToken;
      return;
    }
    if (externalRefreshToken !== prevRefreshTokenRef.current) {
      prevRefreshTokenRef.current = externalRefreshToken;
      void fetchPreviewPage(page, true);
    }
  }, [externalRefreshToken, fetchPreviewPage, page]);

  // Laporkan status sync/loading tabel ke komponen induk (mode embedded)
  useEffect(() => {
    onTableSyncStateChange?.({
      isLoading: isSyncing || isLoading,
      isOnline,
      lastSyncTime,
    });
  }, [onTableSyncStateChange, isSyncing, isLoading, isOnline, lastSyncTime]);

  const handleManualSync = useCallback(() => {
    void Promise.all([fetchPreviewPage(page, true), fetchAturanStatusUsia()]);
  }, [fetchPreviewPage, fetchAturanStatusUsia, page]);

  const handleResetFilters = () => {
    searchQueryRef.current = "";
    setSearchQuery("");
    setSearchResetKey((prev) => prev + 1);
    setPage(1);
    setDownloadError(null);
    if (controlledFilters) {
      controlledFilters.onResetFilters();
      return;
    }
    setInternalSasaran("");
    setInternalStatusKeaktifan("Aktif");
    setInternalDomisili("Semua Domisili");
    setInternalRw("");
    setInternalRt("");
  };

  // ─── Parameter canonical untuk endpoint download-sasaran ───
  const apiSasaran = sasaran || "SEMUA";
  const apiStatus = statusKeaktifan || "Semua";
  const apiDomisili =
    !domisili || domisili === "Semua Domisili" ? "SEMUA" : domisili;
  const apiRw = rw || "SEMUA";
  const apiRt = normalizeRtCode(rt);

  const previewXlsxFilename = buildDownloadFilenameWithRt(
    apiSasaran,
    apiRw,
    apiRt,
    "xlsx",
    apiStatus,
    apiDomisili,
  );
  const previewPdfFilename = buildDownloadFilenameWithRt(
    apiSasaran,
    apiRw,
    apiRt,
    "pdf",
    apiStatus,
    apiDomisili,
  );

  const handleDownloadExcel = async () => {
    if (downloadingRef.current || downloadingFormat) return;
    downloadingRef.current = true;
    setDownloadingFormat("xlsx");
    setDownloadError(null);

    try {
      const params = new URLSearchParams({
        sasaran: apiSasaran,
        status_keaktifan: apiStatus,
        domisili: apiDomisili,
        rw: apiRw,
        format: "xlsx",
      });
      if (apiRt) {
        params.set("rt", apiRt);
      }

      const res = await fetchClient(
        `/api/bidan/master-warga/download-sasaran?${params.toString()}`,
        {
          cache: "no-store",
          retries: 1,
          timeoutMs: 45_000,
          errorContext: "bidan/download-sasaran-page-xlsx",
        },
      );
      if (!res.ok) {
        const errJson = await readJsonSafely<{ error?: string; message?: string }>(res);
        throw new Error(
          extractResponseErrorMessage(errJson, `Gagal mengunduh file Excel (Status ${res.status}).`),
        );
      }

      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = previewXlsxFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      setDownloadError(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat mengunduh file Excel.",
          "bidan/download-sasaran-page-xlsx",
        ),
      );
    } finally {
      downloadingRef.current = false;
      setDownloadingFormat(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (downloadingRef.current || downloadingFormat) return;
    downloadingRef.current = true;
    setDownloadingFormat("pdf");
    setDownloadError(null);

    try {
      const params = new URLSearchParams({
        sasaran: apiSasaran,
        status_keaktifan: apiStatus,
        domisili: apiDomisili,
        rw: apiRw,
        format: "json",
      });
      if (apiRt) {
        params.set("rt", apiRt);
      }

      const res = await fetchClient(
        `/api/bidan/master-warga/download-sasaran?${params.toString()}`,
        {
          cache: "no-store",
          retries: 1,
          timeoutMs: 45_000,
          errorContext: "bidan/download-sasaran-page-pdf",
        },
      );
      if (!res.ok) {
        const errJson = await readJsonSafely<{ error?: string; message?: string }>(res);
        throw new Error(
          extractResponseErrorMessage(errJson, `Gagal mengambil data PDF (Status ${res.status}).`),
        );
      }

      const json = await readJsonSafely<{
        success?: boolean;
        error?: string;
        message?: string;
        data?: Array<{
          nama: string;
          nik: string;
          jenis_kelamin: string;
          rt_rw: string;
          domisili?: string;
          no_kk: string;
          tanggal_lahir: string;
          status_keaktifan_warga: string;
        }>;
      }>(res);
      if (!json?.success || !Array.isArray(json.data)) {
        throw new Error(
          extractResponseErrorMessage(json, "Gagal memuat data warga untuk PDF."),
        );
      }

      const { default: jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;

      const isA4 = ukuranKertas === "A4";
      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: isA4 ? "a4" : "a5",
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const marginLeft = isA4 ? 14 : 8;
      const marginRight = isA4 ? 14 : 8;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(isA4 ? 16 : 13);
      doc.setTextColor(17, 24, 39);
      doc.text("POSYANDU SIDA MUKTI", pageWidth / 2, isA4 ? 16 : 13, {
        align: "center",
      });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(isA4 ? 9.5 : 8);
      doc.setTextColor(55, 65, 81);
      doc.text(
        "Majasari, Bukateja, Purbalingga, 53382",
        pageWidth / 2,
        isA4 ? 22 : 18,
        { align: "center" },
      );

      doc.setDrawColor(31, 41, 55);
      doc.setLineWidth(isA4 ? 0.65 : 0.5);
      doc.line(
        marginLeft,
        isA4 ? 26.5 : 22,
        pageWidth - marginRight,
        isA4 ? 26.5 : 22,
      );

      doc.setFont("helvetica", "bold");
      doc.setFontSize(isA4 ? 13 : 10.5);
      doc.setTextColor(17, 24, 39);
      doc.text("Data Sasaran Warga", pageWidth / 2, isA4 ? 34.5 : 28, {
        align: "center",
      });

      const baseSubheader = formatHeaderSasaranPdf(
        apiSasaran,
        apiRw,
        apiStatus,
        apiDomisili,
      );
      const rwLabelPart =
        apiRw === "SEMUA"
          ? "Semua RW"
          : `RW ${apiRw.replace(/^RW\s*/i, "").trim().padStart(2, "0")}`;
      const subheaderParts = baseSubheader.split(" | ");
      if (apiRt && subheaderParts.length >= 2) {
        subheaderParts[1] = `${rwLabelPart} / RT ${apiRt}`;
      }
      const subheaderTeks = subheaderParts.join(" | ");

      doc.setFont("helvetica", "normal");
      doc.setFontSize(isA4 ? 9.5 : 8);
      doc.setTextColor(75, 85, 99);
      doc.text(subheaderTeks, pageWidth / 2, isA4 ? 40 : 33, {
        align: "center",
      });

      const tableHeaders = [
        "No.",
        "Nama",
        "NIK",
        "Jenis\nKelamin",
        "RT/RW",
        "Domisili",
        "No. KK",
        "Tgl. Lahir",
        "Status\nKeaktifan",
      ];

      const tableRows = json.data.map((w, i) => [
        String(i + 1),
        w.nama,
        w.nik,
        formatJenisKelamin(w.jenis_kelamin),
        w.rt_rw,
        w.domisili || "Warga Asli",
        w.no_kk,
        formatTanggalId(w.tanggal_lahir),
        w.status_keaktifan_warga,
      ]);

      autoTable(doc, {
        head: [tableHeaders],
        body: tableRows,
        startY: isA4 ? 46 : 38,
        styles: {
          fontSize: isA4 ? 7.5 : 5.2,
          cellPadding: isA4
            ? { top: 1.5, right: 1, bottom: 1.5, left: 1 }
            : { top: 1, right: 0.8, bottom: 1, left: 0.8 },
          font: "helvetica",
          textColor: [10, 10, 10],
          lineColor: [60, 60, 60],
          lineWidth: isA4 ? 0.35 : 0.25,
          fillColor: [255, 255, 255],
          halign: "center",
          valign: "middle",
          overflow: "visible",
        },
        headStyles: {
          fillColor: [243, 244, 246],
          textColor: [10, 10, 10],
          fontStyle: "bold",
          fontSize: isA4 ? 7.5 : 5.2,
          halign: "center",
          valign: "middle",
          lineColor: [30, 30, 30],
          lineWidth: isA4 ? 0.5 : 0.35,
          overflow: "linebreak",
        },
        alternateRowStyles: {
          fillColor: [255, 255, 255],
        },
        columnStyles: isA4
          ? {
              0: { cellWidth: 9, halign: "center", valign: "middle", overflow: "visible" },
              1: { cellWidth: 38, halign: "center", valign: "middle", overflow: "linebreak" },
              2: { cellWidth: 26.5, halign: "center", valign: "middle", overflow: "visible" },
              3: { cellWidth: 18, halign: "center", valign: "middle", overflow: "visible" },
              4: { cellWidth: 12, cellPadding: { top: 1.5, right: 0.8, bottom: 1.5, left: 0.8 }, halign: "center", valign: "middle", overflow: "visible" },
              5: { cellWidth: 17, halign: "center", valign: "middle", overflow: "visible" },
              6: { cellWidth: 26.5, halign: "center", valign: "middle", overflow: "visible" },
              7: { cellWidth: 17.5, halign: "center", valign: "middle", overflow: "visible" },
              8: { cellWidth: 17.5, halign: "center", valign: "middle", overflow: "visible" },
            }
          : {
              0: { cellWidth: 6.5, halign: "center", valign: "middle", overflow: "visible" },
              1: { cellWidth: 28.5, halign: "center", valign: "middle", overflow: "linebreak" },
              2: { cellWidth: 18.5, halign: "center", valign: "middle", overflow: "visible" },
              3: { cellWidth: 13, halign: "center", valign: "middle", overflow: "visible" },
              4: { cellWidth: 8.5, cellPadding: { top: 1, right: 0.5, bottom: 1, left: 0.5 }, halign: "center", valign: "middle", overflow: "visible" },
              5: { cellWidth: 12.5, halign: "center", valign: "middle", overflow: "visible" },
              6: { cellWidth: 18.5, halign: "center", valign: "middle", overflow: "visible" },
              7: { cellWidth: 13, halign: "center", valign: "middle", overflow: "visible" },
              8: { cellWidth: 13, halign: "center", valign: "middle", overflow: "visible" },
            },
        didParseCell: (data) => {
          if (data.section === "body") {
            if (data.column.index === 1) {
              data.cell.styles.overflow = "linebreak";
            } else {
              data.cell.styles.overflow = "visible";
            }
          }
        },
        margin: { top: 20, left: marginLeft, right: marginRight },
      });

      doc.save(previewPdfFilename);
    } catch (err) {
      setDownloadError(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat mengunduh file PDF.",
          "bidan/download-sasaran-page-pdf",
        ),
      );
    } finally {
      downloadingRef.current = false;
      setDownloadingFormat(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / resolvedPageSize));
  const displayPage = Math.min(page, totalPages);
  const startItem =
    total === 0 ? 0 : (displayPage - 1) * resolvedPageSize + 1;
  const endItem = Math.min(total, displayPage * resolvedPageSize);

  // Penjepitan nomor halaman otomatis agar tidak tertahan di halaman kosong saat data berkurang
  useEffect(() => {
    if (!isLoading && page > totalPages) {
      setPage(totalPages);
    }
  }, [isLoading, page, totalPages]);

  const hasCountsTableMismatch =
    embedded &&
    !searchQuery.trim() &&
    !isLoading &&
    !loadError &&
    loadedFilterKey === filterKey &&
    typeof expectedCardTotal === "number" &&
    (currentCountsFilterKey === undefined ||
      expectedCountsFilterKey === currentCountsFilterKey) &&
    expectedCardTotal !== total;

  const content = (
    <div className={cn("flex flex-col space-y-5", !embedded && "pb-8")}>
      {!embedded && (
        <>
          <StandaloneHeaderSyncBridge
            isOnline={isOnline}
            isLoading={isSyncing || isLoading}
            lastSyncTime={lastSyncTime}
            onRefresh={handleManualSync}
          />
          <MenuHeaderCard
            icon={FileDown}
            title="Download Sasaran"
            description="Saring dan pratinjau data sasaran dalam tabel, lalu unduh dalam format Excel (.xlsx) atau PDF (A4/A5)."
          />
        </>
      )}

      {/* ── Panel Filter & Kontrol Unduhan ── */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.controls)}
        className="op-reveal flex flex-col space-y-4 rounded-2xl border border-gray-100/90 bg-white p-4 shadow-sm"
      >
        {/* Baris Atas: Pencarian Opsional + Reset Filter */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="w-full sm:flex-1 sm:max-w-md lg:max-w-lg min-w-0">
            <SearchInput
              key={searchResetKey}
              id="download-sasaran-search-input"
              onDebouncedChange={handleSearchDebouncedChange}
              placeholder="Cari nama, NIK, atau No. KK pada pratinjau (opsional)"
              className="h-9 text-xs md:text-xs placeholder:text-xs w-full"
            />
          </div>

          <Button
            type="button"
            id="download-sasaran-reset-filter-btn"
            variant="outline"
            size="sm"
            onClick={handleResetFilters}
            className="flex items-center justify-center gap-1.5 text-gray-700 hover:text-green-700 hover:border-green-300 shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Filter</span>
          </Button>
        </div>

        {searchQuery.trim() && (
          <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            Kata kunci pencarian hanya menyaring tabel pratinjau
            {embedded ? " (bukan angka kartu sasaran)" : ""}. File Excel dan
            PDF yang diunduh memuat seluruh data sesuai filter Sasaran, Status
            Keaktifan, Domisili, Wilayah RW, dan Wilayah RT.
          </p>
        )}

        {/* 5 Filter Berjenjang */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-5 gap-2.5 pt-2 border-t border-gray-100">
          <CenteredFilterSelect
            id="download-sasaran-filter-sasaran"
            label="Sasaran"
            labelIcon={<Users className="h-3.5 w-3.5 text-gray-400 shrink-0" />}
            value={sasaran}
            options={sasaranOptions}
            isActive={Boolean(sasaran)}
            ariaLabel="Filter berdasarkan sasaran"
            onChange={(val) => {
              if (controlledFilters) {
                controlledFilters.onSasaranChange(val);
              } else {
                setInternalSasaran(val);
              }
              setPage(1);
            }}
          />

          <CenteredFilterSelect
            id="download-sasaran-filter-status"
            label="Status Keaktifan"
            labelIcon={<Filter className="h-3.5 w-3.5 text-gray-400 shrink-0" />}
            value={statusKeaktifan}
            options={STATUS_KEAKTIFAN_OPTIONS}
            isActive={statusKeaktifan === "Aktif"}
            ariaLabel="Filter berdasarkan status keaktifan"
            onChange={(val) => {
              if (controlledFilters) {
                controlledFilters.onStatusKeaktifanChange(val);
              } else {
                setInternalStatusKeaktifan(val);
              }
              setPage(1);
            }}
          />

          <CenteredFilterSelect
            id="download-sasaran-filter-domisili"
            label="Domisili"
            labelIcon={<Home className="h-3.5 w-3.5 text-gray-400 shrink-0" />}
            value={domisili}
            options={DOMISILI_FILTER_OPTIONS}
            isActive={domisili === "Warga Asli"}
            ariaLabel="Filter berdasarkan domisili"
            onChange={(val) => {
              if (controlledFilters) {
                controlledFilters.onDomisiliChange(val);
              } else {
                setInternalDomisili(val);
              }
              setPage(1);
            }}
          />

          <CenteredFilterSelect
            id="download-sasaran-filter-rw"
            label="Wilayah RW"
            labelIcon={<MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />}
            value={rw}
            options={rwFilterOptions}
            isActive={Boolean(rw)}
            ariaLabel="Filter berdasarkan wilayah RW"
            onChange={handleRwChange}
          />

          <CenteredFilterSelect
            id="download-sasaran-filter-rt"
            label="Wilayah RT"
            labelIcon={<MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />}
            value={rt}
            options={rtFilterOptions}
            isActive={Boolean(rt)}
            ariaLabel="Filter berdasarkan wilayah RT"
            className="col-span-2 sm:col-span-2 md:col-span-1"
            onChange={(val) => {
              if (controlledFilters) {
                controlledFilters.onRtChange(val);
              } else {
                setInternalRt(val);
              }
              setPage(1);
            }}
          />
        </div>

        {/* Baris Aksi Unduh Excel & PDF (A4/A5) */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-3 border-t border-gray-100">
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-medium text-gray-500">
              Total data sesuai filter:{" "}
              <strong className="text-gray-900 tabular-nums">
                {total.toLocaleString("id-ID")} warga
              </strong>
            </p>
            <div className="space-y-0.5 text-[10px] sm:text-[11px] text-gray-500 font-mono min-w-0">
              <p className="truncate" title={previewXlsxFilename}>
                <span className="font-sans font-medium text-gray-500">Excel:</span>{" "}
                <span className="text-gray-400">{previewXlsxFilename}</span>
              </p>
              <p className="truncate" title={previewPdfFilename}>
                <span className="font-sans font-medium text-gray-500">
                  PDF ({ukuranKertas}):
                </span>{" "}
                <span className="text-gray-400">{previewPdfFilename}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              id="download-sasaran-export-xlsx-btn"
              variant="default"
              size="sm"
              onClick={handleDownloadExcel}
              disabled={Boolean(downloadingFormat)}
              isLoading={downloadingFormat === "xlsx"}
              loadingLabel="Menyiapkan Excel..."
              className="flex items-center justify-center gap-1.5 whitespace-nowrap flex-1 sm:flex-initial shadow-sm"
            >
              <FileSpreadsheet className="h-4 w-4 stroke-[2]" />
              <span>Download Excel (.xlsx)</span>
            </Button>

            <div className="inline-flex items-center rounded-lg border border-gray-200 bg-gray-50 p-0.5 shrink-0">
              {(["A4", "A5"] as const).map((ukuran) => {
                const active = ukuranKertas === ukuran;
                return (
                  <button
                    key={ukuran}
                    type="button"
                    id={`download-sasaran-paper-${ukuran.toLowerCase()}`}
                    onClick={() => setUkuranKertas(ukuran)}
                    disabled={Boolean(downloadingFormat)}
                    aria-pressed={active}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer",
                      active
                        ? "bg-white text-green-700 shadow-xs border border-green-200"
                        : "text-gray-600 hover:text-gray-900 border border-transparent",
                    )}
                  >
                    {ukuran}
                  </button>
                );
              })}
            </div>

            <Button
              type="button"
              id="download-sasaran-export-pdf-btn"
              variant="outline"
              size="sm"
              onClick={handleDownloadPdf}
              disabled={Boolean(downloadingFormat)}
              isLoading={downloadingFormat === "pdf"}
              loadingLabel="Menyiapkan PDF..."
              className="flex items-center justify-center gap-1.5 text-gray-700 hover:text-green-700 hover:border-green-300 whitespace-nowrap flex-1 sm:flex-initial"
            >
              <FileText className="h-4 w-4 stroke-[1.75]" />
              <span>Download PDF ({ukuranKertas})</span>
            </Button>
          </div>
        </div>

        {downloadError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
          >
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
            <span>{downloadError}</span>
          </div>
        )}
      </div>

      {/* ── Tabel Pratinjau Data Sasaran Terpaginasi (Tanpa Kartu Warga) ── */}
      <div
        id={tableSectionId}
        style={revealStyle(OP_REVEAL_DELAY.content)}
        className="op-reveal scroll-mt-4 overflow-hidden rounded-2xl border border-gray-100/90 bg-white shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-gray-50/60 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Download className="h-4 w-4 text-green-700 shrink-0" />
            <h3 className="text-xs sm:text-sm font-bold text-gray-900 truncate">
              Pratinjau Data Sasaran
            </h3>
            {hasCountsTableMismatch && (
              <button
                type="button"
                id="sasaran-table-reload-updated-btn"
                onClick={() => {
                  if (onRequestRefreshAll) {
                    onRequestRefreshAll();
                  } else {
                    void fetchPreviewPage(page, true);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer"
              >
                <RefreshCw className="h-3 w-3 shrink-0" />
                <span>Data diperbarui — Muat ulang tabel</span>
              </button>
            )}
          </div>
          <span className="text-[11px] font-medium text-gray-500 tabular-nums">
            {total === 0
              ? "0 data"
              : `Menampilkan ${startItem}–${endItem} dari ${total.toLocaleString("id-ID")} warga`}
          </span>
        </div>

        {loadError ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
            <AlertCircle className="h-8 w-8 text-red-500" />
            <p className="text-xs text-red-700 max-w-md">{loadError}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void fetchPreviewPage(page)}
            >
              Coba Lagi
            </Button>
          </div>
        ) : (
          <div className="relative overflow-x-auto">
            {isLoading && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/70 backdrop-blur-[1px]">
                <div className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-4 py-2 text-xs font-medium text-gray-700 shadow-sm">
                  <Loader2 className="h-4 w-4 animate-spin text-green-600" />
                  <span>Memuat data...</span>
                </div>
              </div>
            )}

            <table className="w-full text-left text-xs border-collapse">
              <thead className="border-b border-gray-200 bg-gray-50/90 text-[10px] font-bold uppercase tracking-wider text-gray-600">
                <tr>
                  <th className="px-3 py-3 text-center w-12">No.</th>
                  <th className="px-3 py-3 min-w-[180px]">Nama</th>
                  <th className="px-3 py-3 min-w-[155px]">NIK</th>
                  <th className="px-3 py-3 min-w-[105px]">Jenis Kelamin</th>
                  <th className="px-3 py-3 min-w-[75px] text-center">RT/RW</th>
                  <th className="px-3 py-3 min-w-[100px]">Domisili</th>
                  <th className="px-3 py-3 min-w-[150px]">No. KK</th>
                  <th className="px-3 py-3 min-w-[100px]">Tgl. Lahir</th>
                  <th className="px-3 py-3 min-w-[130px]">Sasaran</th>
                  <th className="px-3 py-3 min-w-[90px] text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="px-4 py-12 text-center text-xs text-gray-500"
                    >
                      Tidak ada data warga yang cocok dengan kombinasi filter ini.
                    </td>
                  </tr>
                ) : (
                  rows.map((w, idx) => {
                    const showActiveStatusMedisBadge =
                      Boolean(w.status_medis) &&
                      w.usia >= ambangUsia.statusMedisMinTahun &&
                      w.usia <= ambangUsia.statusMedisMaxTahun;

                    return (
                      <tr
                        key={w.id}
                        className="hover:bg-gray-50/70 transition-colors"
                      >
                        <td className="px-3 py-2.5 text-center font-medium text-gray-500 tabular-nums">
                          {startItem + idx}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-gray-900">
                          {w.nama}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-gray-700 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <span>{w.nik}</span>
                            {w.is_nik_sementara && <NikSementaraBadge />}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-gray-700 whitespace-nowrap">
                          {formatJenisKelamin(w.jenis_kelamin)}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-center text-gray-700 whitespace-nowrap">
                          {w.rt_rw}
                        </td>
                        <td className="px-3 py-2.5 text-gray-700 whitespace-nowrap">
                          {w.domisili || "Warga Asli"}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-gray-700 whitespace-nowrap">
                          {w.no_kk}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-gray-700 whitespace-nowrap">
                          {formatTanggalId(w.tanggal_lahir)}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="inline-flex items-center rounded-md border border-green-200 bg-green-50 px-2 py-0.5 text-[11px] font-medium text-green-800 whitespace-nowrap">
                              {w.sasaran_individu}
                            </span>
                            {showActiveStatusMedisBadge && w.status_medis && (
                              <span
                                className={cn(
                                  "inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-medium whitespace-nowrap",
                                  getStatusMedisBadgeClass(w.status_medis),
                                )}
                              >
                                {w.status_medis}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap",
                              getStatusBadgeClass(w.status_keaktifan_warga),
                            )}
                          >
                            {w.status_keaktifan_warga}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Kontrol Paginasi */}
        {total > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 border-t border-gray-100 bg-gray-50/50 px-4 py-3">
            <p className="text-[11px] text-gray-500 tabular-nums">
              Halaman <strong className="text-gray-800">{displayPage}</strong> dari{" "}
              <strong className="text-gray-800">{totalPages}</strong> (maks.{" "}
              {resolvedPageSize} baris per halaman)
            </p>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                id="download-sasaran-prev-page-btn"
                variant="outline"
                size="sm"
                disabled={page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-8 px-3 text-xs flex items-center gap-1"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Sebelumnya</span>
              </Button>

              <Button
                type="button"
                id="download-sasaran-next-page-btn"
                variant="outline"
                size="sm"
                disabled={page >= totalPages || isLoading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-8 px-3 text-xs flex items-center gap-1"
              >
                <span>Berikutnya</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (embedded) {
    return content;
  }

  return <MenuPage title={title}>{content}</MenuPage>;
}
