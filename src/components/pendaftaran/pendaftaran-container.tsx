"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { Search, UserPlus, Loader2, Users, CheckCircle2, AlertCircle, X } from "lucide-react";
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
import type { AturanStatusUsiaItem } from "@/lib/status-usia-config";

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

  // Refs untuk sinkronisasi real-time adaptif & pencegahan race condition Konfirmasi Identitas
  const debouncedQueryRef = useRef<string>("");
  const wargaCountRef = useRef<number>(initialWargaResult.warga.length);
  const isTabVisibleRef = useRef<boolean>(true);
  const lastUserActivityRef = useRef<number>(Date.now());
  const retryCountRef = useRef<number>(0);
  const backoffDelayRef = useRef<number>(2000);
  const pollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pollAbortRef = useRef<AbortController | null>(null);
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
    debouncedQueryRef.current = debouncedQuery;
  }, [debouncedQuery]);

  useEffect(() => {
    wargaCountRef.current = wargaList.length;
  }, [wargaList.length]);

  useEffect(() => {
    isKonfirmasiOpenRef.current = konfirmasiWarga !== null;
  }, [konfirmasiWarga]);

  // Fetch data saat debounced query berubah
  useEffect(() => {
    let isCancelled = false;
    const controller = new AbortController();

    async function fetchSearchResults() {
      setIsLoading(true);
      try {
        const params = new URLSearchParams();
        if (debouncedQuery) {
          params.set("q", debouncedQuery);
        }
        params.set("offset", "0");
        params.set("limit", "16");

        const res = await fetchClient(
          `/api/meja-pendaftaran/warga?${params.toString()}`,
          {
            cache: "no-store",
            retries: 1,
            timeoutMs: 10_000,
            signal: controller.signal,
            errorContext: "PendaftaranContainer.fetchSearchResults",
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

    fetchSearchResults();

    return () => {
      isCancelled = true;
      safeAbortController(controller);
    };
  }, [debouncedQuery]);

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
        const activeQuery = debouncedQueryRef.current;
        if (activeQuery) {
          params.set("q", activeQuery);
        }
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
          // Hanya perbarui bila query pencarian tidak berubah di tengah request
          if (debouncedQueryRef.current === activeQuery) {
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

    setIsLoadingMore(true);
    try {
      const params = new URLSearchParams();
      if (debouncedQuery) {
        params.set("q", debouncedQuery);
      }
      params.set("offset", String(wargaList.length));
      params.set("limit", "16");

      const res = await fetchClient(
        `/api/meja-pendaftaran/warga?${params.toString()}`,
        {
          retries: 1,
          timeoutMs: 10_000,
          errorContext: "PendaftaranContainer.handleLoadMore",
        },
      );
      if (!res.ok) throw new Error("Gagal memuat data tambahan");
      const json = await res.json();

      if (json.success && Array.isArray(json.data)) {
        setWargaList((prev) => {
          // Deduplikasi berdasarkan id data (_Global/03.md §13.1)
          const existingIds = new Set(prev.map((item) => item.id));
          const newItems = json.data.filter(
            (item: WargaWithDerived) => !existingIds.has(item.id),
          );
          return [...prev, ...newItems];
        });
        setTotal(json.total);
        setHasMore(json.hasMore);
      }
    } catch (error) {
      if (isAbortError(error)) return;
      console.warn("Error loading more warga:", error);
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, hasMore, debouncedQuery, wargaList.length]);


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
    // Tambahkan ke awal list warga dan langsung buka konfirmasi identitas
    setWargaList((prev) => [newWarga, ...prev.filter((w) => w.id !== newWarga.id)]);
    setTotal((prev) => prev + 1);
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
        tanggal: alloc.tanggal ?? new Date().toLocaleDateString("id-ID"),
        waktu: alloc.waktu ?? new Date().toLocaleTimeString("id-ID"),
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
          1. KOLOM PENCARIAN (§2.1.1, §3.1, §3.2)
          - Partial search: Nama, NIK, No. KK
          - Debounce 300–500 ms (350 ms)
      ───────────────────────────────────────────────────────────────── */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.banner)}
        className="op-reveal relative w-full max-w-2xl"
      >
        <div className="relative">
          <Search className="absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 stroke-[2] pointer-events-none" />
          <Input
            id="kolom-pencarian-warga"
            type="text"
            placeholder="Cari warga berdasarkan Nama, NIK, atau No. KK"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 sm:pl-10 pr-8 sm:pr-10 h-11 bg-white rounded-xl border-gray-200 text-xs sm:text-sm placeholder:text-xs sm:placeholder:text-sm focus-visible:ring-2 focus-visible:ring-green-500/20 focus-visible:border-green-500 shadow-xs transition-all [&::-webkit-search-cancel-button]:hidden"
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
      </div>

      {/* ─────────────────────────────────────────────────────────────────
          2. TOMBOL “TAMBAH WARGA BARU” (§2.1.2)
          - Ditampilkan berurutan tepat di antara pencarian dan Card View
      ───────────────────────────────────────────────────────────────── */}
      <div style={revealStyle(OP_REVEAL_DELAY.controls)} className="op-reveal">
        <Button
          id="btn-tambah-warga-baru"
          type="button"
          onClick={() => setIsTambahModalOpen(true)}
          className="bg-green-600 hover:bg-green-700 text-white font-medium text-sm px-4 py-2.5 rounded-xl flex items-center gap-2 shadow-xs transition-colors"
        >
          <UserPlus className="h-4 w-4 stroke-[2.5]" />
          <span>Tambah Warga</span>
        </Button>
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
                ? `Tidak ditemukan data warga dengan kata kunci “${debouncedQuery}”. Silakan coba kata kunci lain atau tambahkan warga baru.`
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
