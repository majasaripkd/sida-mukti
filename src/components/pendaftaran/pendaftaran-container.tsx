"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Search,
  UserPlus,
  Loader2,
  Users,
  CheckCircle2,
  AlertCircle,
  X,
  Filter,
  ArrowUpDown,
  MapPin,
  Home,
  ChevronDown,
  RotateCcw,
  UserRound,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DataCard, CardFieldConfig } from "@/components/ui/card";
import { CardGrid } from "@/components/ui/card-grid";
import { OperationalCardSkeleton, OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";
import { TambahWargaModal } from "@/components/pendaftaran/tambah-warga-modal";
import { DaftarPilihanGandaModal } from "@/components/pendaftaran/daftar-pilihan-ganda-modal";
import { KonfirmasiIdentitasModal } from "@/components/pendaftaran/konfirmasi-identitas-modal";
import {
  StrukAntreanModal,
  type StrukAntreanData,
} from "@/components/pendaftaran/struk-antrean-modal";
import { Modal } from "@/components/ui/modal";
import { allocateQueueReceiptAction } from "@/server/actions";
import {
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
  safeAbortController,
} from "@/lib/fetch-client";
import type { WargaWithDerived, PaginatedWargaResult } from "@/server/data";
import {
  buildSasaranFilterOptions,
  type AturanStatusUsiaItem,
} from "@/lib/status-usia-config";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import {
  buildRtFilterOptions,
  buildRwFilterOptions,
  matchesRtRwFilter,
} from "@/lib/wilayah-config";

const DOMISILI_FILTER_OPTIONS = [
  { value: "", label: "Semua Domisili" },
  { value: "Warga Asli", label: "Warga Asli" },
  { value: "Warga Luar", label: "Warga Luar" },
] as const;

const JENIS_KELAMIN_FILTER_OPTIONS = [
  { value: "", label: "Semua" },
  { value: "Laki-laki", label: "Laki-laki" },
  { value: "Perempuan", label: "Perempuan" },
] as const;

const STATUS_KEAKTIFAN_FILTER_OPTIONS = [
  { value: "Aktif", label: "Aktif" },
  { value: "Pindah", label: "Pindah" },
  { value: "Meninggal", label: "Meninggal" },
  { value: "Semua", label: "Semua Status" },
] as const;

const SORT_FILTER_OPTIONS = [
  { value: "a-z", label: "Nama A-Z" },
  { value: "z-a", label: "Nama Z-A" },
  { value: "baru-lama", label: "Terbaru Ditambahkan" },
  { value: "lama-baru", label: "Terlama Ditambahkan" },
] as const;

type PendaftaranSortValue = (typeof SORT_FILTER_OPTIONS)[number]["value"];

interface WargaFilterState {
  q: string;
  sasaran: string;
  rw: string;
  rt: string;
  domisili: string;
  jenisKelamin: string;
  statusKeaktifan: string;
  sort: PendaftaranSortValue;
}

function buildWargaFilterKey(filters: WargaFilterState): string {
  return JSON.stringify(filters);
}

function appendWargaFilterParams(
  params: URLSearchParams,
  filters: WargaFilterState,
): void {
  if (filters.q) params.set("q", filters.q);
  if (filters.sasaran) params.set("sasaran", filters.sasaran);
  if (filters.rw) params.set("rw", filters.rw);
  if (filters.rt) params.set("rt", filters.rt);
  if (filters.domisili) params.set("domisili", filters.domisili);
  if (filters.jenisKelamin) params.set("jenis_kelamin", filters.jenisKelamin);
  params.set("status", filters.statusKeaktifan || "Aktif");
  params.set("sort", filters.sort || "a-z");
}

interface PendaftaranContainerProps {
  initialWargaResult: PaginatedWargaResult;
  initialRegisteredNiks?: string[];
  initialAturanStatusUsia?: readonly AturanStatusUsiaItem[] | null;
}

/**
 * PendaftaranContainer
 *
 * Implementasi Halaman Utama Menu Pendaftaran (§2.1, §2.2)
 *
 * Menampilkan secara berurutan:
 * 1. Kolom Pencarian (Partial search: Nama, NIK, No. KK; Debounce 300-500 ms) (§2.1.1, §3.1, §3.2)
 * 2. Tombol "Tambah Warga Baru" (§2.1.2)
 * 3. Card View data master_warga dengan Infinite Scroll (§2.1.3, §2.2, _Global/03.md §13.1, §13.2)
 *    - Kartu depan 5 field: ID, NIK, No. KK, Nama, Jenis Kelamin (§2.2)
 *    - Tanpa tombol aksi pada card (§2.2)
 *    - Trigger Pemilihan: Klik nama atau area baris nama (§6.1)
 *    - Penanganan Nama Duplikat (§3.3)
 *    - Pop-up Konfirmasi Identitas (§6.2)
 */
export function PendaftaranContainer({
  initialWargaResult,
  initialRegisteredNiks,
  initialAturanStatusUsia,
}: PendaftaranContainerProps) {
  // State data warga
  const [wargaList, setWargaList] = useState<WargaWithDerived[]>(
    initialWargaResult.warga,
  );
  const [total, setTotal] = useState<number>(initialWargaResult.total);
  const [hasMore, setHasMore] = useState<number | boolean>(
    initialWargaResult.hasMore,
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);

  // State NIK warga yang sudah terdaftar antrean hari ini
  const [registeredNiks, setRegisteredNiks] = useState<Set<string>>(
    () => new Set(initialRegisteredNiks ?? []),
  );

  // Search state dengan debounce 300–500 ms (§3.2)
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [debouncedQuery, setDebouncedQuery] = useState<string>("");
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Filter dinamis menu Pendaftaran (selaras dengan default SSR: Status Keaktifan = Aktif, Sort = Nama A-Z)
  const { wilayah: wilayahOptions } = useWilayahOptions();
  const [sasaranFilter, setSasaranFilter] = useState<string>("");
  const [rwFilter, setRwFilter] = useState<string>("");
  const [rtFilter, setRtFilter] = useState<string>("");
  const [domisiliFilter, setDomisiliFilter] = useState<string>("");
  const [jenisKelaminFilter, setJenisKelaminFilter] = useState<string>("");
  const [statusKeaktifanFilter, setStatusKeaktifanFilter] = useState<string>("Aktif");
  const [sortFilter, setSortFilter] = useState<PendaftaranSortValue>("a-z");

  const sasaranOptions = useMemo(
    () => buildSasaranFilterOptions(initialAturanStatusUsia),
    [initialAturanStatusUsia],
  );
  const rwOptions = useMemo(
    () =>
      buildRwFilterOptions(wilayahOptions, {
        allValue: "",
        allLabel: "Semua RW",
      }),
    [wilayahOptions],
  );
  const rtOptions = useMemo(
    () =>
      buildRtFilterOptions(wilayahOptions, rwFilter, {
        allValue: "",
        allLabel: "Semua RT",
      }),
    [wilayahOptions, rwFilter],
  );

  const currentFilters = useMemo<WargaFilterState>(
    () => ({
      q: debouncedQuery,
      sasaran: sasaranFilter,
      rw: rwFilter,
      rt: rtFilter,
      domisili: domisiliFilter,
      jenisKelamin: jenisKelaminFilter,
      statusKeaktifan: statusKeaktifanFilter,
      sort: sortFilter,
    }),
    [
      debouncedQuery,
      sasaranFilter,
      rwFilter,
      rtFilter,
      domisiliFilter,
      jenisKelaminFilter,
      statusKeaktifanFilter,
      sortFilter,
    ],
  );
  const currentFilterKey = useMemo(
    () => buildWargaFilterKey(currentFilters),
    [currentFilters],
  );

  // Refs untuk sinkronisasi real-time adaptif & pencegahan race condition Konfirmasi Identitas
  const filtersRef = useRef<WargaFilterState>(currentFilters);
  const filterKeyRef = useRef<string>(currentFilterKey);
  const isFirstFilterFetchRef = useRef<boolean>(true);
  const wargaCountRef = useRef<number>(initialWargaResult.warga.length);
  const isTabVisibleRef = useRef<boolean>(true);
  const lastUserActivityRef = useRef<number>(Date.now());
  const retryCountRef = useRef<number>(0);
  const backoffDelayRef = useRef<number>(2000);
  const pollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pollAbortRef = useRef<AbortController | null>(null);
  const loadMoreAbortRef = useRef<AbortController | null>(null);
  const konfirmasiAbortRef = useRef<AbortController | null>(null);
  const konfirmasiFetchSeqRef = useRef<number>(0);
  const isKonfirmasiOpenRef = useRef<boolean>(false);

  // Modal states
  const [isTambahModalOpen, setIsTambahModalOpen] = useState<boolean>(false);
  const [konfirmasiWarga, setKonfirmasiWarga] =
    useState<WargaWithDerived | null>(null);

  // Duplicate name disambiguation state (§3.3)
  const [duplicateModalOpen, setDuplicateModalOpen] = useState<boolean>(false);
  const [duplicateNama, setDuplicateNama] = useState<string>("");
  const [duplicateList, setDuplicateList] = useState<WargaWithDerived[]>([]);
  const [isCheckingDuplicate, setIsCheckingDuplicate] =
    useState<boolean>(false);

  // Struk Antrean state (§11.1, §11.2)
  const [strukModalOpen, setStrukModalOpen] = useState<boolean>(false);
  const [strukData, setStrukData] = useState<StrukAntreanData | null>(null);
  const [isAllocatingQueue, setIsAllocatingQueue] = useState<boolean>(false);
  const [alreadyRegisteredModalOpen, setAlreadyRegisteredModalOpen] =
    useState<boolean>(false);
  const [successModalOpen, setSuccessModalOpen] = useState<boolean>(false);
  const [registrationAlert, setRegistrationAlert] = useState<{
    type: "error";
    message: string;
  } | null>(null);


  // Debounce input pencarian: 350 ms (berada dalam rentang 300–500 ms sesuai §3.2)
  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    searchTimeoutRef.current = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 350);

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [searchQuery]);

  // Handler membersihkan teks pencarian (§18.6)
  const handleClearSearch = useCallback(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    setSearchQuery("");
    setDebouncedQuery("");
  }, []);

  // Reset pilihan RT otomatis bila RW berubah sehingga RT tidak lagi valid
  const handleRwChange = useCallback(
    (nextRw: string) => {
      setRwFilter(nextRw);
      if (!rtFilter) return;
      const validRts = buildRtFilterOptions(wilayahOptions, nextRw);
      if (!validRts.some((opt) => opt.value === rtFilter)) {
        setRtFilter("");
      }
    },
    [rtFilter, wilayahOptions],
  );

  // Jaga pilihan RW/RT tetap valid ketika daftar wilayah diperbarui
  useEffect(() => {
    if (
      rwFilter &&
      !wilayahOptions.rw_list.some(
        (item) => item.kode_rw === rwFilter && item.is_active,
      )
    ) {
      setRwFilter("");
      setRtFilter("");
      return;
    }
    if (rtFilter) {
      const validRts = buildRtFilterOptions(wilayahOptions, rwFilter);
      if (!validRts.some((opt) => opt.value === rtFilter)) {
        setRtFilter("");
      }
    }
  }, [wilayahOptions, rwFilter, rtFilter]);

  const hasActiveFilters = Boolean(
    searchQuery ||
      sasaranFilter ||
      rwFilter ||
      rtFilter ||
      domisiliFilter ||
      jenisKelaminFilter ||
      statusKeaktifanFilter !== "Aktif" ||
      sortFilter !== "a-z",
  );

  const handleResetFilters = useCallback(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    setSearchQuery("");
    setDebouncedQuery("");
    setSasaranFilter("");
    setRwFilter("");
    setRtFilter("");
    setDomisiliFilter("");
    setJenisKelaminFilter("");
    setStatusKeaktifanFilter("Aktif");
    setSortFilter("a-z");
  }, []);

  // Sinkronisasi status pendaftaran antrean warga hari ini
  useEffect(() => {
    let isCancelled = false;
    const controller = new AbortController();

    async function fetchRegisteredToday() {
      try {
        const res = await fetchClient("/api/queue/registration/history", {
          cache: "no-store",
          retries: 1,
          timeoutMs: 10_000,
          signal: controller.signal,
          errorContext: "PendaftaranContainer.fetchRegisteredToday",
        });
        if (!res.ok) return;
        const data = await readJsonSafely<Array<{ nik?: string | null }>>(res);
        if (!isCancelled && !controller.signal.aborted && Array.isArray(data)) {
          const niks = new Set<string>();
          data.forEach((item) => {
            if (item.nik) niks.add(item.nik);
          });
          setRegisteredNiks(niks);
        }
      } catch (err) {
        if (isAbortError(err)) return;
        console.warn("Gagal sinkronisasi data antrean terdaftar:", err);
      }
    }

    fetchRegisteredToday();

    return () => {
      isCancelled = true;
      safeAbortController(controller);
    };
  }, []);

  // Sinkronisasi ref untuk polling latar belakang & status modal konfirmasi
  useEffect(() => {
    filtersRef.current = currentFilters;
    filterKeyRef.current = currentFilterKey;
  }, [currentFilters, currentFilterKey]);

  useEffect(() => {
    wargaCountRef.current = wargaList.length;
  }, [wargaList.length]);

  useEffect(() => {
    isKonfirmasiOpenRef.current = konfirmasiWarga !== null;
  }, [konfirmasiWarga]);

  // Fetch data saat pencarian atau filter berubah (lewati mount pertama karena data SSR sudah sinkron)
  useEffect(() => {
    if (isFirstFilterFetchRef.current) {
      isFirstFilterFetchRef.current = false;
      return;
    }

    let isCancelled = false;
    const controller = new AbortController();
    // Batalkan request infinite scroll lama agar tidak mencampur data filter sebelumnya
    safeAbortController(loadMoreAbortRef.current);
    loadMoreAbortRef.current = null;
    setIsLoadingMore(false);

    async function fetchFilteredResults() {
      setIsLoading(true);
      try {
        const params = new URLSearchParams();
        appendWargaFilterParams(params, currentFilters);
        params.set("offset", "0");
        params.set("limit", "16");

        const res = await fetchClient(
          `/api/meja-pendaftaran/warga?${params.toString()}`,
          {
            cache: "no-store",
            retries: 1,
            timeoutMs: 10_000,
            signal: controller.signal,
            errorContext: "PendaftaranContainer.fetchFilteredResults",
          },
        );
        if (!res.ok) throw new Error("Gagal memuat data warga");
        const json = await res.json();

        if (!isCancelled && !controller.signal.aborted && json.success) {
          setWargaList(json.data);
          wargaCountRef.current = json.data.length;
          setTotal(json.total);
          setHasMore(json.hasMore);
        }
      } catch (error) {
        if (isAbortError(error)) return;
        console.warn("Error searching warga:", error);
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    fetchFilteredResults();

    return () => {
      isCancelled = true;
      safeAbortController(controller);
    };
  }, [currentFilters]);

  // Polling adaptif ringan untuk daftar warga agar perubahan status medis dari Bidan
  // langsung tersinkron otomatis (berhenti saat tab tersembunyi & resinkron saat aktif/online).
  useEffect(() => {
    let isMounted = true;
    const ACTIVE_POLL_MS = 15000;
    const IDLE_POLL_MS = 60000;
    const IDLE_THRESHOLD_MS = 60000;
    const MAX_BACKOFF = 30000;

    const refreshWargaListBackground = async () => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }
      if (isKonfirmasiOpenRef.current) {
        // Jangan menimpa state warga saat petugas sedang membuka pop-up Konfirmasi Identitas
        return;
      }

      safeAbortController(pollAbortRef.current);
      const controller = new AbortController();
      pollAbortRef.current = controller;

      try {
        const params = new URLSearchParams();
        const activeFilters = filtersRef.current;
        const activeFilterKey = filterKeyRef.current;
        appendWargaFilterParams(params, activeFilters);
        params.set("offset", "0");
        params.set("limit", String(Math.min(200, Math.max(16, wargaCountRef.current))));

        const res = await fetchClient(
          `/api/meja-pendaftaran/warga?${params.toString()}`,
          {
            cache: "no-store",
            retries: 0,
            timeoutMs: 10_000,
            signal: controller.signal,
            errorContext: "PendaftaranContainer.backgroundSync",
          },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await readJsonSafely<{
          success?: boolean;
          data?: WargaWithDerived[];
          total?: number;
          hasMore?: boolean;
        }>(res);

        if (!isMounted || controller.signal.aborted) return;
        if (json?.success && Array.isArray(json.data)) {
          // Hanya perbarui bila kombinasi pencarian & filter tidak berubah di tengah request
          if (filterKeyRef.current === activeFilterKey) {
            setWargaList(json.data);
            wargaCountRef.current = json.data.length;
            if (typeof json.total === "number") setTotal(json.total);
            if (typeof json.hasMore === "boolean") setHasMore(json.hasMore);
          }
          retryCountRef.current = 0;
          backoffDelayRef.current = 2000;
        }
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) return;
        retryCountRef.current += 1;
        backoffDelayRef.current = Math.min(backoffDelayRef.current * 1.5, MAX_BACKOFF);
      } finally {
        if (pollAbortRef.current === controller) {
          pollAbortRef.current = null;
        }
      }
    };

    const getNextDelay = () => {
      if (retryCountRef.current > 0) return backoffDelayRef.current;
      if (!isTabVisibleRef.current) return IDLE_POLL_MS;
      const isIdle = Date.now() - lastUserActivityRef.current > IDLE_THRESHOLD_MS;
      return isIdle ? IDLE_POLL_MS : ACTIVE_POLL_MS;
    };

    const scheduleNextPoll = (delay: number) => {
      if (pollTimeoutRef.current) clearTimeout(pollTimeoutRef.current);
      pollTimeoutRef.current = setTimeout(async () => {
        if (!isMounted) return;
        if (isTabVisibleRef.current) {
          await refreshWargaListBackground();
        }
        if (!isMounted) return;
        scheduleNextPoll(getNextDelay());
      }, delay);
    };

    scheduleNextPoll(ACTIVE_POLL_MS);

    const handleOnline = () => {
      retryCountRef.current = 0;
      backoffDelayRef.current = 2000;
      lastUserActivityRef.current = Date.now();
      refreshWargaListBackground();
      if (isMounted) scheduleNextPoll(ACTIVE_POLL_MS);
    };

    const handleVisibilityChange = () => {
      const visible = !document.hidden;
      isTabVisibleRef.current = visible;
      if (visible) {
        lastUserActivityRef.current = Date.now();
        refreshWargaListBackground();
        if (isMounted) scheduleNextPoll(ACTIVE_POLL_MS);
      }
    };

    const handleActivity = () => {
      const wasIdle = Date.now() - lastUserActivityRef.current > IDLE_THRESHOLD_MS;
      lastUserActivityRef.current = Date.now();
      if (wasIdle && isTabVisibleRef.current) {
        refreshWargaListBackground();
        if (isMounted) scheduleNextPoll(ACTIVE_POLL_MS);
      }
    };

    const activityEvents = ["mousedown", "keydown", "scroll", "touchstart"];
    activityEvents.forEach((ev) =>
      window.addEventListener(ev, handleActivity, { passive: true }),
    );
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isMounted = false;
      if (pollTimeoutRef.current) clearTimeout(pollTimeoutRef.current);
      safeAbortController(pollAbortRef.current);
      safeAbortController(loadMoreAbortRef.current);
      safeAbortController(konfirmasiAbortRef.current);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      activityEvents.forEach((ev) =>
        window.removeEventListener(ev, handleActivity),
      );
    };
  }, []);

  // Ambil ulang data warga terbaru dari server setiap kali membuka pop-up Konfirmasi Identitas
  const openKonfirmasiWithFreshData = useCallback(async (warga: WargaWithDerived) => {
    const seq = ++konfirmasiFetchSeqRef.current;
    safeAbortController(konfirmasiAbortRef.current);
    const controller = new AbortController();
    konfirmasiAbortRef.current = controller;

    // Tampilkan modal segera menggunakan data terkini yang tersedia
    setKonfirmasiWarga(warga);

    try {
      const res = await fetchClient(
        `/api/meja-pendaftaran/warga?id=${encodeURIComponent(String(warga.id))}`,
        {
          cache: "no-store",
          retries: 1,
          timeoutMs: 8_000,
          signal: controller.signal,
          errorContext: "PendaftaranContainer.refreshKonfirmasiWarga",
        },
      );
      if (!res.ok) return;
      const json = await readJsonSafely<{
        success?: boolean;
        data?: WargaWithDerived;
      }>(res);

      if (
        controller.signal.aborted ||
        seq !== konfirmasiFetchSeqRef.current ||
        !json?.success ||
        !json.data
      ) {
        return;
      }

      const freshWarga = json.data;
      setKonfirmasiWarga((prev) => (prev?.id === freshWarga.id ? freshWarga : prev));
      setWargaList((prev) =>
        prev.map((item) => (item.id === freshWarga.id ? freshWarga : item)),
      );
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error)) return;
      console.warn("Gagal menyegarkan data warga Konfirmasi Identitas:", error);
    } finally {
      if (konfirmasiAbortRef.current === controller) {
        konfirmasiAbortRef.current = null;
      }
    }
  }, []);

  // Load more data untuk Infinite Scroll (_Global/03.md §13.1)
  const handleLoadMore = useCallback(async () => {
    if (isLoadingMore || !hasMore) return;

    safeAbortController(loadMoreAbortRef.current);
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;
    const requestedFilterKey = filterKeyRef.current;

    setIsLoadingMore(true);
    try {
      const params = new URLSearchParams();
      appendWargaFilterParams(params, filtersRef.current);
      params.set("offset", String(wargaCountRef.current));
      params.set("limit", "16");

      const res = await fetchClient(
        `/api/meja-pendaftaran/warga?${params.toString()}`,
        {
          cache: "no-store",
          retries: 1,
          timeoutMs: 10_000,
          signal: controller.signal,
          errorContext: "PendaftaranContainer.handleLoadMore",
        },
      );
      if (!res.ok) throw new Error("Gagal memuat data tambahan");
      const json = await res.json();

      if (
        controller.signal.aborted ||
        filterKeyRef.current !== requestedFilterKey
      ) {
        return;
      }

      if (json.success && Array.isArray(json.data)) {
        setWargaList((prev) => {
          // Deduplikasi berdasarkan id data (_Global/03.md §13.1)
          const existingIds = new Set(prev.map((item) => item.id));
          const newItems = json.data.filter(
            (item: WargaWithDerived) => !existingIds.has(item.id),
          );
          const merged = [...prev, ...newItems];
          wargaCountRef.current = merged.length;
          return merged;
        });
        setTotal(json.total);
        setHasMore(json.hasMore);
      }
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error)) return;
      console.warn("Error loading more warga:", error);
    } finally {
      if (loadMoreAbortRef.current === controller) {
        loadMoreAbortRef.current = null;
        setIsLoadingMore(false);
      }
    }
  }, [isLoadingMore, hasMore]);


  /**
   * Penanganan Pemilihan Warga & Deteksi Nama Duplikat (§3.3, §6.1)
   *
   * Apabila pencarian berdasarkan Nama menghasilkan lebih dari satu warga
   * dengan nama yang sama, sistem tidak boleh langsung memilih salah satu warga.
   * Sistem wajib terlebih dahulu menampilkan daftar pilihan hasil pencarian ganda.
   */
  const handleSelectWarga = async (warga: WargaWithDerived) => {
    setIsCheckingDuplicate(true);
    try {
      // Periksa apakah ada warga lain dengan nama yang persis sama di database
      const res = await fetchClient(
        `/api/meja-pendaftaran/warga/duplicate-names?nama=${encodeURIComponent(
          warga.nama,
        )}`,
        {
          retries: 1,
          timeoutMs: 8_000,
          errorContext: "PendaftaranContainer.checkDuplicateName",
        },
      );
      const json = await readJsonSafely<{ success?: boolean; data?: WargaWithDerived[] }>(res);

      if (json?.success && Array.isArray(json.data) && json.data.length > 1) {
        // Nama duplikat ditemukan! Tampilkan modal pilihan ganda (§3.3)
        setDuplicateNama(warga.nama);
        setDuplicateList(json.data);
        setDuplicateModalOpen(true);
      } else {
        // Nama unik, langsung buka Konfirmasi Identitas dengan data terbaru dari server (§6.2)
        void openKonfirmasiWithFreshData(warga);
      }
    } catch (error) {
      if (!isAbortError(error)) {
        console.warn("Error checking duplicate name:", error);
      }
      // Fallback: buka modal konfirmasi identitas dan coba segarkan dari server
      void openKonfirmasiWithFreshData(warga);
    } finally {
      setIsCheckingDuplicate(false);
    }
  };

  // Handler saat warga dipilih dari modal hasil pencarian ganda
  const handleSelectFromDuplicateList = (warga: WargaWithDerived) => {
    setDuplicateModalOpen(false);
    void openKonfirmasiWithFreshData(warga);
  };

  // Handler setelah warga baru berhasil ditambahkan (§5.2)
  const handleWargaCreated = (newWarga: WargaWithDerived) => {
    const active = filtersRef.current;
    const matchesStatus =
      active.statusKeaktifan === "Semua" ||
      newWarga.status_keaktifan_warga.toLowerCase() ===
        active.statusKeaktifan.toLowerCase();
    const matchesSasaran =
      !active.sasaran ||
      newWarga.sasaran_individu.toLowerCase() === active.sasaran.toLowerCase();
    const matchesDomisili =
      !active.domisili ||
      newWarga.domisili.toLowerCase() === active.domisili.toLowerCase();
    const matchesJk =
      !active.jenisKelamin ||
      newWarga.jenis_kelamin.toLowerCase() ===
        active.jenisKelamin.toLowerCase();
    const matchesWilayah = matchesRtRwFilter(
      newWarga.rt_rw,
      active.rw,
      active.rt,
    );
    const qLower = active.q.trim().toLowerCase();
    const matchesQuery =
      !qLower ||
      newWarga.nama.toLowerCase().startsWith(qLower) ||
      newWarga.nik.toLowerCase().includes(qLower) ||
      newWarga.no_kk.toLowerCase().includes(qLower);

    if (
      matchesStatus &&
      matchesSasaran &&
      matchesDomisili &&
      matchesJk &&
      matchesWilayah &&
      matchesQuery
    ) {
      setWargaList((prev) => {
        const next = [newWarga, ...prev.filter((w) => w.id !== newWarga.id)];
        wargaCountRef.current = next.length;
        return next;
      });
      setTotal((prev) => prev + 1);
    }

    setIsTambahModalOpen(false);
    // Langsung buka konfirmasi identitas untuk warga baru (§5.2)
    setKonfirmasiWarga(newWarga);
  };

  // Handler saat data warga diperbarui (misal pembaruan status medis §8.4)
  const handleWargaUpdated = (updatedWarga: WargaWithDerived) => {
    // Batalkan refetch pembukaan modal yang mungkin masih berjalan agar tidak menimpa hasil update terbaru
    konfirmasiFetchSeqRef.current += 1;
    safeAbortController(konfirmasiAbortRef.current);
    setWargaList((prev) =>
      prev.map((w) => (w.id === updatedWarga.id ? updatedWarga : w)),
    );
    setKonfirmasiWarga(updatedWarga);
  };

  /**
   * Handler Pendaftaran Antrean (§11.1 Trigger)
   *
   * Dipicu saat tombol "Daftar Warga" pada pop-up Konfirmasi Identitas diklik.
   * Mengalokasikan nomor antrean secara atomik lalu membuka Pop-up Struk Antrean (§11.2).
   */
  const handleDaftarWarga = async (warga: WargaWithDerived) => {
    setIsAllocatingQueue(true);
    setRegistrationAlert(null);
    setSuccessModalOpen(false);

    try {
      // Gunakan idempotency key unik untuk request pendaftaran ini
      const idempotencyKey = `reg-${warga.id}-${Date.now()}`;
      const result = await allocateQueueReceiptAction({
        wargaId: warga.id,
        idempotencyKey,
      });

      if (!result.success || !result.data) {
        if (
          result.alreadyRegistered ||
          result.error?.includes("Warga telah didaftarkan")
        ) {
          setRegisteredNiks((prev) => new Set(prev).add(warga.nik));
          setKonfirmasiWarga(null);
          setAlreadyRegisteredModalOpen(true);
          return;
        }
        throw new Error(result.error ?? "Gagal mengalokasikan nomor antrean.");
      }

      const alloc = result.data;
      const category = alloc.category;

      // Siapkan data lengkap untuk Pop-up Struk Antrean (7 field wajib §11.2)
      setStrukData({
        allocationId: alloc.allocationId,
        wargaId: warga.id,
        idempotencyKey,
        category,
        nomorAntrean: alloc.receiptNumber,
        nama: alloc.residentName ?? warga.nama,
        tempatPosyandu: "Posyandu Sida Mukti",
        hari: alloc.hari ?? "Hari Ini",
        tanggal:
          alloc.tanggal ??
          new Date().toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" }),
        waktu:
          alloc.waktu ??
          new Date().toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta" }),
        statusUsia: alloc.statusUsia ?? `${warga.usia} tahun`,
        statusMedis: alloc.statusMedis ?? (warga.status_medis || null),
        sasaranIndividu: alloc.sasaranIndividu ?? warga.sasaran_individu,
      });

      // Tutup modal Konfirmasi Identitas dan buka Pop-up Struk Antrean
      setKonfirmasiWarga(null);
      setStrukModalOpen(true);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes("Warga telah didaftarkan")
      ) {
        setRegisteredNiks((prev) => new Set(prev).add(warga.nik));
        setKonfirmasiWarga(null);
        setAlreadyRegisteredModalOpen(true);
        return;
      }
      console.error("Error allocating queue receipt:", error);
      setRegistrationAlert({
        type: "error",
        message: getFriendlyErrorMessage(
          error,
          "Gagal mengalokasikan nomor antrean. Silakan coba lagi.",
          "PendaftaranContainer.handleDaftarWarga",
        ),
      });
    } finally {
      setIsAllocatingQueue(false);
    }
  };

  // Handler setelah konfirmasi antrean berhasil (baik cetak maupun tanpa cetak) (§12.1, §12.2, §13.1)
  const handleQueueConfirmed = () => {
    // Tandai warga yang bersangkutan sebagai telah didaftarkan
    if (strukData?.wargaId) {
      const registeredWarga = wargaList.find((w) => w.id === strukData.wargaId);
      if (registeredWarga?.nik) {
        setRegisteredNiks((prev) => new Set(prev).add(registeredWarga.nik));
      }
    }

    setSuccessModalOpen(true);

    setStrukModalOpen(false);
    setStrukData(null);
  };

  return (
    <div className="space-y-6">
      {/* Registration Error Alert Banner */}
      {registrationAlert && registrationAlert.type === "error" && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 p-4 rounded-2xl border border-red-200 bg-red-50/80 text-red-900 text-sm transition-all duration-300 animate-in fade-in"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0" />
            <p className="font-medium">{registrationAlert.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setRegistrationAlert(null)}
            className="text-xs font-semibold hover:opacity-75"
          >
            ✕
          </button>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────
          1. KOLOM PENCARIAN, TOMBOL AKSI & FILTER (§2.1.1, §2.1.2, §3.1, §3.2)
          - Partial search: Nama, NIK, No. KK (Debounce 350 ms)
          - Filter: Sasaran, RW, RT cascading, Domisili, Jenis Kelamin,
            Status Keaktifan (default: Aktif), Sorting (default: Nama A-Z)
      ───────────────────────────────────────────────────────────────── */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.banner)}
        className="op-reveal flex flex-col space-y-3.5 rounded-2xl bg-white p-4 border border-gray-100/90 shadow-sm"
      >
        {/* Top Bar: Kolom Pencarian + Tombol Tambah Warga & Reset Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0 max-w-2xl">
            <Search className="absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 stroke-[2] pointer-events-none" />
            <Input
              id="kolom-pencarian-warga"
              type="text"
              placeholder="Cari warga berdasarkan Nama, NIK, atau No. KK"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 sm:pl-10 pr-8 sm:pr-10 h-10 bg-white rounded-xl border-gray-200 text-xs sm:text-sm placeholder:text-xs sm:placeholder:text-sm focus-visible:ring-2 focus-visible:ring-green-500/20 focus-visible:border-green-500 shadow-xs transition-all [&::-webkit-search-cancel-button]:hidden"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                id="search-clear-btn-pendaftaran"
                onClick={handleClearSearch}
                className={cn(
                  "absolute right-3 sm:right-3.5 top-1/2 -translate-y-1/2",
                  "flex h-5 w-5 items-center justify-center rounded-full",
                  "text-muted-foreground",
                  "transition-all duration-300 ease-in-out",
                  "hover:bg-gray-100 hover:text-foreground",
                  "active:scale-90 focus:outline-none focus:ring-1 focus:ring-ring",
                )}
                aria-label="Hapus pencarian"
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              id="btn-tambah-warga-baru"
              type="button"
              onClick={() => setIsTambahModalOpen(true)}
              className="flex-1 sm:flex-initial bg-green-600 hover:bg-green-700 text-white font-medium text-xs sm:text-sm h-10 px-4 rounded-xl flex items-center justify-center gap-2 shadow-xs transition-colors whitespace-nowrap"
            >
              <UserPlus className="h-4 w-4 stroke-[2.5]" />
              <span>Tambah Warga</span>
            </Button>

            {hasActiveFilters && (
              <Button
                id="btn-reset-filter-pendaftaran"
                type="button"
                variant="outline"
                onClick={handleResetFilters}
                className="h-10 px-3 rounded-xl border-gray-200 text-xs font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Filter</span>
              </Button>
            )}
          </div>
        </div>

        {/* Filter & Sorting Grid (4 kolom di sm+, 2 kolom di mobile — simetris tanpa ruang kosong) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-gray-100">
          {/* 1. Filter Sasaran (dinamis dari aturanStatusUsia) */}
          <div className="flex flex-col space-y-1 min-w-0">
            <label
              htmlFor="pendaftaran-filter-sasaran"
              className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
            >
              <Users className="h-3.5 w-3.5 text-gray-400 shrink-0" />
              <span>Sasaran</span>
            </label>
            <div className="group relative w-full min-w-0">
              <Users className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 z-10" />
              <div
                className={cn(
                  "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white pl-7 pr-6 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                  "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                  sasaranFilter !== "" &&
                    "border-green-200 bg-green-50/20 text-green-800",
                )}
              >
                <span className="truncate">
                  {sasaranOptions.find((opt) => opt.value === sasaranFilter)
                    ?.label || "Semua Sasaran"}
                </span>
              </div>
              <ChevronDown
                className={cn(
                  "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 z-10",
                  sasaranFilter !== "" ? "text-green-700" : "text-gray-400",
                )}
              />
              <select
                id="pendaftaran-filter-sasaran"
                value={sasaranFilter}
                onChange={(e) => setSasaranFilter(e.target.value)}
                aria-label="Filter berdasarkan sasaran"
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

          {/* 2. Filter RW (dinamis) */}
          <div className="flex flex-col space-y-1 min-w-0">
            <label
              htmlFor="pendaftaran-filter-rw"
              className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
            >
              <MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />
              <span>Wilayah RW</span>
            </label>
            <div className="group relative w-full min-w-0">
              <MapPin className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 z-10" />
              <div
                className={cn(
                  "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white pl-7 pr-6 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                  "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                  rwFilter !== "" &&
                    "border-green-200 bg-green-50/20 text-green-800",
                )}
              >
                <span className="truncate">
                  {rwOptions.find((opt) => opt.value === rwFilter)?.label ||
                    (rwFilter ? `RW ${rwFilter}` : "Semua RW")}
                </span>
              </div>
              <ChevronDown
                className={cn(
                  "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 z-10",
                  rwFilter !== "" ? "text-green-700" : "text-gray-400",
                )}
              />
              <select
                id="pendaftaran-filter-rw"
                value={rwFilter}
                onChange={(e) => handleRwChange(e.target.value)}
                aria-label="Filter berdasarkan wilayah RW"
                style={{
                  fontFamily: "var(--font-roboto), Roboto, sans-serif",
                  fontSize: "12px",
                }}
                className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
              >
                {rwOptions.map((opt) => (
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

          {/* 3. Filter RT (berjenjang / cascading mengikuti RW) */}
          <div className="flex flex-col space-y-1 min-w-0">
            <label
              htmlFor="pendaftaran-filter-rt"
              className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
            >
              <MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />
              <span>Wilayah RT</span>
            </label>
            <div className="group relative w-full min-w-0">
              <MapPin className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 z-10" />
              <div
                className={cn(
                  "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white pl-7 pr-6 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                  "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                  rtFilter !== "" &&
                    "border-green-200 bg-green-50/20 text-green-800",
                )}
              >
                <span className="truncate">
                  {rtOptions.find((opt) => opt.value === rtFilter)?.label ||
                    (rtFilter ? `RT ${rtFilter}` : "Semua RT")}
                </span>
              </div>
              <ChevronDown
                className={cn(
                  "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 z-10",
                  rtFilter !== "" ? "text-green-700" : "text-gray-400",
                )}
              />
              <select
                id="pendaftaran-filter-rt"
                value={rtFilter}
                onChange={(e) => setRtFilter(e.target.value)}
                aria-label="Filter berdasarkan wilayah RT"
                style={{
                  fontFamily: "var(--font-roboto), Roboto, sans-serif",
                  fontSize: "12px",
                }}
                className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
              >
                {rtOptions.map((opt) => (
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

          {/* 4. Filter Domisili */}
          <div className="flex flex-col space-y-1 min-w-0">
            <label
              htmlFor="pendaftaran-filter-domisili"
              className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
            >
              <Home className="h-3.5 w-3.5 text-gray-400 shrink-0" />
              <span>Domisili</span>
            </label>
            <div className="group relative w-full min-w-0">
              <Home className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 z-10" />
              <div
                className={cn(
                  "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white pl-7 pr-6 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                  "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                  domisiliFilter !== "" &&
                    "border-green-200 bg-green-50/20 text-green-800",
                )}
              >
                <span className="truncate">
                  {DOMISILI_FILTER_OPTIONS.find(
                    (opt) => opt.value === domisiliFilter,
                  )?.label || "Semua Domisili"}
                </span>
              </div>
              <ChevronDown
                className={cn(
                  "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 z-10",
                  domisiliFilter !== "" ? "text-green-700" : "text-gray-400",
                )}
              />
              <select
                id="pendaftaran-filter-domisili"
                value={domisiliFilter}
                onChange={(e) => setDomisiliFilter(e.target.value)}
                aria-label="Filter berdasarkan domisili"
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

          {/* 5. Filter Jenis Kelamin */}
          <div className="flex flex-col space-y-1 min-w-0">
            <label
              htmlFor="pendaftaran-filter-jenis-kelamin"
              className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
            >
              <UserRound className="h-3.5 w-3.5 text-gray-400 shrink-0" />
              <span>Jenis Kelamin</span>
            </label>
            <div className="group relative w-full min-w-0">
              <UserRound className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 z-10" />
              <div
                className={cn(
                  "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white pl-7 pr-6 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                  "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                  jenisKelaminFilter !== "" &&
                    "border-green-200 bg-green-50/20 text-green-800",
                )}
              >
                <span className="truncate">
                  {JENIS_KELAMIN_FILTER_OPTIONS.find(
                    (opt) => opt.value === jenisKelaminFilter,
                  )?.label || "Semua"}
                </span>
              </div>
              <ChevronDown
                className={cn(
                  "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 z-10",
                  jenisKelaminFilter !== ""
                    ? "text-green-700"
                    : "text-gray-400",
                )}
              />
              <select
                id="pendaftaran-filter-jenis-kelamin"
                value={jenisKelaminFilter}
                onChange={(e) => setJenisKelaminFilter(e.target.value)}
                aria-label="Filter berdasarkan jenis kelamin"
                style={{
                  fontFamily: "var(--font-roboto), Roboto, sans-serif",
                  fontSize: "12px",
                }}
                className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
              >
                {JENIS_KELAMIN_FILTER_OPTIONS.map((opt) => (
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

          {/* 6. Filter Status Keaktifan (default: Aktif) */}
          <div className="flex flex-col space-y-1 min-w-0">
            <label
              htmlFor="pendaftaran-filter-status-keaktifan"
              className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
            >
              <Filter className="h-3.5 w-3.5 text-gray-400 shrink-0" />
              <span>Status Keaktifan</span>
            </label>
            <div className="group relative w-full min-w-0">
              <Filter className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 z-10" />
              <div
                className={cn(
                  "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white pl-7 pr-6 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                  "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                  statusKeaktifanFilter === "Aktif" &&
                    "border-green-200 bg-green-50/20 text-green-800",
                )}
              >
                <span className="truncate">
                  {STATUS_KEAKTIFAN_FILTER_OPTIONS.find(
                    (opt) => opt.value === statusKeaktifanFilter,
                  )?.label || statusKeaktifanFilter}
                </span>
              </div>
              <ChevronDown
                className={cn(
                  "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 z-10",
                  statusKeaktifanFilter === "Aktif"
                    ? "text-green-700"
                    : "text-gray-400",
                )}
              />
              <select
                id="pendaftaran-filter-status-keaktifan"
                value={statusKeaktifanFilter}
                onChange={(e) => setStatusKeaktifanFilter(e.target.value)}
                aria-label="Filter berdasarkan status keaktifan"
                style={{
                  fontFamily: "var(--font-roboto), Roboto, sans-serif",
                  fontSize: "12px",
                }}
                className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
              >
                {STATUS_KEAKTIFAN_FILTER_OPTIONS.map((opt) => (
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

          {/* 7. Sorting (col-span-2 agar baris kedua penuh & simetris di mobile maupun desktop) */}
          <div className="col-span-2 sm:col-span-2 flex flex-col space-y-1 min-w-0">
            <label
              htmlFor="pendaftaran-filter-sorting"
              className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
            >
              <ArrowUpDown className="h-3.5 w-3.5 text-gray-400 shrink-0" />
              <span>Urutkan</span>
            </label>
            <div className="group relative w-full min-w-0">
              <ArrowUpDown className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 z-10" />
              <div
                className={cn(
                  "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white pl-7 pr-6 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                  "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                  sortFilter !== "a-z" &&
                    "border-green-200 bg-green-50/20 text-green-800",
                )}
              >
                <span className="truncate">
                  {SORT_FILTER_OPTIONS.find((opt) => opt.value === sortFilter)
                    ?.label || "Nama A-Z"}
                </span>
              </div>
              <ChevronDown
                className={cn(
                  "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 z-10",
                  sortFilter !== "a-z" ? "text-green-700" : "text-gray-400",
                )}
              />
              <select
                id="pendaftaran-filter-sorting"
                value={sortFilter}
                onChange={(e) =>
                  setSortFilter(e.target.value as PendaftaranSortValue)
                }
                aria-label="Urutkan data warga"
                style={{
                  fontFamily: "var(--font-roboto), Roboto, sans-serif",
                  fontSize: "12px",
                }}
                className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
              >
                {SORT_FILTER_OPTIONS.map((opt) => (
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

      {/* ─────────────────────────────────────────────────────────────────
          3. CARD VIEW DATA MASTER_WARGA (§2.1.3, §2.2)
          - Tepat di bawah area pencarian
          - Sumber data master_warga
          - Kartu depan 5 field: ID, NIK, No. KK, Nama, Jenis Kelamin
          - Tidak memiliki tombol aksi pada card
          - Infinite scroll
      ───────────────────────────────────────────────────────────────── */}
      <div className="space-y-4">
        <div
          style={revealStyle(160)}
          className="op-reveal flex items-center justify-between text-xs text-gray-500"
        >
          <span>
            Menampilkan <strong>{wargaList.length}</strong> dari{" "}
            <strong>{total}</strong> warga
            {debouncedQuery && (
              <span> untuk pencarian “{debouncedQuery}”</span>
            )}
          </span>
          {isCheckingDuplicate && (
            <span className="flex items-center gap-1.5 text-green-600 font-medium">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Memeriksa kesesuaian warga...</span>
            </span>
          )}
        </div>

        {/* Loading Skeleton saat filter/pencarian aktif */}
        {isLoading ? (
          <OperationalCardSkeleton
            count={8}
            bodyRows={3}
            showFooter={false}
            baseDelayMs={20}
            gridClassName="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-4"
          />
        ) : wargaList.length === 0 ? (
          /* Empty State */
          <div
            style={revealStyle(OP_REVEAL_DELAY.content)}
            className="op-reveal rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center"
          >
            <Users className="mx-auto h-10 w-10 text-gray-400 stroke-[1.5]" />
            <h3 className="mt-3 text-sm font-bold text-gray-900">
              Tidak Ada Warga Ditemukan
            </h3>
            <p className="mt-1 text-xs text-gray-500 max-w-sm mx-auto">
              {debouncedQuery
                ? `Tidak ditemukan data warga dengan kata kunci “${debouncedQuery}”. Silakan coba kata kunci lain atau sesuaikan filter.`
                : hasActiveFilters
                  ? "Tidak ditemukan data warga yang sesuai dengan filter aktif. Coba sesuaikan atau reset filter."
                  : "Belum ada data warga pada master_warga."}
            </p>
          </div>
        ) : (
          /* Responsive Grid Card: 4 kolom Desktop, 2 kolom Tablet/Mobile (_Global/03.md §13.2) */
          <CardGrid
            onLoadMore={handleLoadMore}
            isLoading={isLoadingMore}
            hasMore={Boolean(hasMore)}
            baseDelayMs={OP_REVEAL_DELAY.content}
            batchSize={16}
          >
          {wargaList.map((warga, index) => {
            // Konfigurasi tepat 5 field kartu depan (§2.2):
            // 1. ID
            // 2. NIK
            // 3. No. KK
            // 4. Nama
            // 5. Jenis Kelamin
            const fields: CardFieldConfig[] = [
              {
                key: "id",
                label: "ID",
                value: warga.id,
                slot: "id",
              },
              {
                key: "nama",
                label: "Nama",
                value: warga.nama,
                slot: "nama",
              },
              {
                key: "nik",
                label: "NIK",
                value: warga.nik,
                slot: "nik",
                isNikSementara: warga.is_nik_sementara,
              },
              {
                key: "no_kk",
                label: "No. KK",
                value: warga.no_kk,
              },
              {
                key: "jenis_kelamin",
                label: "Jenis Kelamin",
                value: warga.jenis_kelamin,
                slot: "jenis_kelamin",
              },
            ];

            return (
              <DataCard
                key={warga.id}
                fields={fields}
                entityType="warga"
                isRegistered={registeredNiks.has(warga.nik)}
                actions={[]} // Card View tidak memiliki tombol aksi (§2.2)
                animationIndex={index % 16}
                // Trigger pemilihan: kader mengklik nama atau area baris nama / card (§6.1)
                onClick={() => handleSelectWarga(warga)}
                onNameClick={() => handleSelectWarga(warga)}
                className="hover:border-green-400/80 cursor-pointer"
                uniformTextSize
              />
            );
          })}
          </CardGrid>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────────────
          MODAL POP-UPS
      ───────────────────────────────────────────────────────────────── */}

      {/* Modal Tambah Warga Baru */}
      <TambahWargaModal
        isOpen={isTambahModalOpen}
        onClose={() => setIsTambahModalOpen(false)}
        onWargaCreated={handleWargaCreated}
        aturanStatusUsia={initialAturanStatusUsia}
      />

      {/* Pop-up Daftar Pilihan Hasil Pencarian Ganda (§3.3) */}
      <DaftarPilihanGandaModal
        isOpen={duplicateModalOpen}
        onClose={() => setDuplicateModalOpen(false)}
        nama={duplicateNama}
        pilihanWarga={duplicateList}
        onSelectWarga={handleSelectFromDuplicateList}
      />

      {/* Pop-up Konfirmasi Identitas (§6.2, §11.1) */}
      <KonfirmasiIdentitasModal
        isOpen={konfirmasiWarga !== null}
        onClose={() => {
          konfirmasiFetchSeqRef.current += 1;
          safeAbortController(konfirmasiAbortRef.current);
          setKonfirmasiWarga(null);
        }}
        warga={konfirmasiWarga}
        onWargaUpdated={handleWargaUpdated}
        isProcessing={isAllocatingQueue}
        onDaftarWarga={handleDaftarWarga}
        aturanStatusUsia={initialAturanStatusUsia}
      />

      {/* Pop-up Struk Antrean (§11.2, §12.1, §12.2, §13.1, §13.2) */}
      <StrukAntreanModal
        isOpen={strukModalOpen}
        onClose={() => {
          setStrukModalOpen(false);
          setStrukData(null);
        }}
        data={strukData}
        mode="pendaftaran"
        closeOnBackdropClick={false}
        onSuccess={handleQueueConfirmed}
      />

      {/* Pop-up Peringatan Warga Telah Didaftarkan (Active Queue Duplication Guard) */}
      <Modal
        isOpen={alreadyRegisteredModalOpen}
        onClose={() => setAlreadyRegisteredModalOpen(false)}
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        size="max-w-xs"
        className="text-center"
      >
        <div className="flex flex-col items-center justify-center p-0 space-y-3 animate-in fade-in zoom-in-95 duration-200">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 border border-amber-100 shadow-sm animate-in zoom-in-90 duration-200">
            <AlertCircle className="h-8 w-8 stroke-[2]" />
          </div>

          <div className="space-y-1">
            <h4 className="text-base font-bold text-gray-900">
              Warga Sudah Terdaftar
            </h4>
            <p className="text-xs text-gray-500 leading-relaxed max-w-xs">
              Warga telah didaftarkan, silahkan daftar warga yang lain.
            </p>
          </div>

          <div className="pt-2 w-full">
            <Button
              id="btn-tutup-sudah-terdaftar"
              type="button"
              variant="default"
              onClick={() => setAlreadyRegisteredModalOpen(false)}
              className="w-full text-xs h-10 rounded-xl font-semibold shadow-sm"
            >
              Tutup
            </Button>
          </div>
        </div>
      </Modal>

      {/* Pop-up Sukses Pendaftaran Antrean */}
      <Modal
        isOpen={successModalOpen}
        onClose={() => setSuccessModalOpen(false)}
        hideCloseButton={true}
        size="max-w-xs"
        className="text-center"
      >
        <div className="flex flex-col items-center justify-center p-0 space-y-3 text-center animate-in fade-in zoom-in-95 duration-200">
          <div className="flex items-center justify-center gap-2 text-base font-bold text-gray-900">
            <span>Pendaftaran Berhasil</span>
            <CheckCircle2 className="h-5 w-5 text-green-600 stroke-[2] shrink-0" />
          </div>
          <div className="w-full pt-1">
            <Button
              id="btn-tutup-sukses-pendaftaran"
              type="button"
              variant="default"
              onClick={() => setSuccessModalOpen(false)}
              className="w-full bg-green-600 hover:bg-green-700 text-white font-medium text-xs py-2.5 rounded-xl shadow-xs"
            >
              Tutup
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
