"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronDown,
  FileDown,
  Filter,
  Home,
  MapPin,
  Target,
} from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { useRegisterHeaderSync } from "@/components/header-sync-provider";
import { Button } from "@/components/ui/button";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";
import { cn } from "@/lib/utils";
import { fetchClient, isAbortError, safeAbortController } from "@/lib/fetch-client";
import { SasaranSlider } from "./sasaran-slider";
import {
  DOMISILI_FILTER_OPTIONS,
  STATUS_KEAKTIFAN_OPTIONS,
} from "./area-pengelolaan";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import {
  buildRtFilterOptions,
  buildRwFilterOptions,
} from "@/lib/wilayah-config";
import type { AturanStatusUsiaItem } from "@/lib/status-usia-config";
import {
  POLLING_INTERVAL_ACTIVE_MS,
  POLLING_INTERVAL_IDLE_MS,
  IDLE_TIMEOUT_MS,
  MAX_ACCEPTABLE_DELAY_MS,
  INITIAL_BACKOFF_MS,
  MAX_BACKOFF_MS,
  BACKOFF_MULTIPLIER,
} from "./master-warga-container";
import type {
  HasilJumlahSasaranIndividu,
  PaginatedWargaResult,
} from "@/server/data";

interface SasaranContainerProps {
  initialSasaran: HasilJumlahSasaranIndividu;
  /** @deprecated Daftar kartu warga telah dipindahkan dari Rekap Sasaran ke halaman Download Sasaran (tabel terpaginasi). */
  initialWargaResult?: PaginatedWargaResult;
  initialAturanStatusUsia?: AturanStatusUsiaItem[];
  title?: string;
}

export function SasaranContainer({
  initialSasaran,
  initialAturanStatusUsia,
  title = "Rekap Sasaran",
}: SasaranContainerProps) {
  // ─── Aturan Status Usia Dinamis ───
  const [aturanStatusUsia, setAturanStatusUsia] = useState<
    AturanStatusUsiaItem[] | undefined
  >(initialAturanStatusUsia);

  // ─── Filter States ───
  const { wilayah: wilayahOptions } = useWilayahOptions();
  const [domisili, setDomisili] = useState<string>("Semua Domisili");
  const [rw, setRw] = useState<string>("");
  const [rt, setRt] = useState<string>("");
  const [sasaran, setSasaran] = useState<string>("");
  // Default status keaktifan selaras dengan perhitungan kartu statistik ('Aktif')
  const [statusKeaktifan, setStatusKeaktifan] = useState<string>("Aktif");

  // ─── Data States ───
  const [sasaranData, setSasaranData] =
    useState<HasilJumlahSasaranIndividu>(initialSasaran);

  // ─── Real-Time Sync & Online/Offline States ───
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>("");

  const retryCountRef = useRef<number>(0);
  const backoffDelayRef = useRef<number>(INITIAL_BACKOFF_MS);
  const timeoutIdRef = useRef<NodeJS.Timeout | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastUserActivityRef = useRef<number>(Date.now());
  const isTabVisibleRef = useRef<boolean>(true);
  const isFirstSasaranRenderRef = useRef<boolean>(true);

  // ─── Fetch Sasaran Counts Real-Time (Termasuk Filter Domisili) ───
  const fetchSasaranCounts = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setIsOnline(false);
      return;
    }

    safeAbortController(abortControllerRef.current);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      setIsSyncing(true);
      const params = new URLSearchParams();
      params.set("domisili", domisili);
      if (rw) params.set("rw", rw);
      if (rt) params.set("rt", rt);
      if (statusKeaktifan) params.set("status", statusKeaktifan);

      const res = await fetchClient(
        `/api/bidan/master-warga/sasaran?${params.toString()}`,
        {
          cache: "no-store",
          retries: 0,
          timeoutMs: MAX_ACCEPTABLE_DELAY_MS,
          signal: controller.signal,
          errorContext: "Sasaran.fetchSasaranCounts",
        },
      );

      if (!res.ok) {
        throw new Error(`Sync error status: ${res.status}`);
      }

      const json = await res.json();
      if (controller.signal.aborted) return;

      if (json.success && json.data) {
        setSasaranData(json.data);
      }
      if (
        Array.isArray(json.aturan_status_usia) &&
        json.aturan_status_usia.length === 7
      ) {
        setAturanStatusUsia(json.aturan_status_usia);
      }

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
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) {
        return;
      }
      setIsOnline(false);
      retryCountRef.current += 1;
      backoffDelayRef.current = Math.min(
        backoffDelayRef.current * BACKOFF_MULTIPLIER,
        MAX_BACKOFF_MS,
      );
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsSyncing(false);
      }
    }
  }, [domisili, rw, rt, statusKeaktifan]);

  // Reset RT saat RW berubah apabila RT tidak lagi valid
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

  // Perbarui angka 10 kartu statistik saat domisili, RW, RT, atau status keaktifan berubah
  useEffect(() => {
    if (isFirstSasaranRenderRef.current) {
      isFirstSasaranRenderRef.current = false;
      return;
    }
    fetchSasaranCounts();
  }, [domisili, rw, rt, statusKeaktifan]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Real-Time Polling Loop Adaptif ───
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
      if (retryCountRef.current > 0) {
        return backoffDelayRef.current;
      }
      if (!isTabVisibleRef.current) {
        return POLLING_INTERVAL_IDLE_MS;
      }
      const isIdle = Date.now() - lastUserActivityRef.current > IDLE_TIMEOUT_MS;
      return isIdle ? POLLING_INTERVAL_IDLE_MS : POLLING_INTERVAL_ACTIVE_MS;
    };

    const scheduleNextPoll = (delay: number) => {
      if (timeoutIdRef.current) clearTimeout(timeoutIdRef.current);
      timeoutIdRef.current = setTimeout(async () => {
        if (!isMounted) return;
        if (isTabVisibleRef.current) {
          await fetchSasaranCounts();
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
      fetchSasaranCounts();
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
        fetchSasaranCounts();
        if (isMounted) scheduleNextPoll(POLLING_INTERVAL_ACTIVE_MS);
      }
    };

    const handleUserActivity = () => {
      const wasIdle =
        Date.now() - lastUserActivityRef.current > IDLE_TIMEOUT_MS;
      lastUserActivityRef.current = Date.now();
      if (wasIdle && isTabVisibleRef.current) {
        fetchSasaranCounts();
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
  }, [fetchSasaranCounts]);

  // Sinkronisasi manual
  const handleManualSync = useCallback(() => {
    retryCountRef.current = 0;
    backoffDelayRef.current = INITIAL_BACKOFF_MS;
    lastUserActivityRef.current = Date.now();
    fetchSasaranCounts();
  }, [fetchSasaranCounts]);

  const rwFilterOptions = buildRwFilterOptions(wilayahOptions, {
    allValue: "",
    allLabel: "Semua RW",
  });
  const rtFilterOptions = buildRtFilterOptions(wilayahOptions, rw, {
    allValue: "",
    allLabel: "Semua RT",
  });

  // Label terpusat simetris untuk tombol pemicu filter
  const selectedDomisiliLabel =
    DOMISILI_FILTER_OPTIONS.find((opt) => opt.value === domisili)?.label ||
    domisili;
  const selectedRwLabel =
    rwFilterOptions.find((opt) => opt.value === rw)?.label ||
    (rw ? `RW ${rw}` : "Semua RW");
  const selectedRtLabel =
    rtFilterOptions.find((opt) => opt.value === rt)?.label ||
    (rt ? `RT ${rt}` : "Semua RT");
  const selectedStatusKeaktifanLabel =
    STATUS_KEAKTIFAN_OPTIONS.find((opt) => opt.value === statusKeaktifan)
      ?.label || statusKeaktifan;

  // Tautan cepat kontekstual menuju halaman Download Sasaran membawa filter yang sedang dipilih
  const downloadQuery = new URLSearchParams();
  if (sasaran) downloadQuery.set("sasaran", sasaran);
  if (statusKeaktifan && statusKeaktifan !== "Aktif") {
    downloadQuery.set("status", statusKeaktifan);
  }
  if (domisili && domisili !== "Semua Domisili") {
    downloadQuery.set("domisili", domisili);
  }
  if (rw) downloadQuery.set("rw", rw);
  if (rt) downloadQuery.set("rt", rt);
  const downloadQueryString = downloadQuery.toString();
  const downloadSasaranHref = downloadQueryString
    ? `/bidan/master-warga/download-sasaran?${downloadQueryString}`
    : "/bidan/master-warga/download-sasaran";

  const selectedCount = sasaran
    ? (sasaranData.counts[sasaran as keyof typeof sasaranData.counts] ?? 0)
    : sasaranData.total;

  const connectionText = isOnline
    ? "Tersinkron dengan data sasaran terbaru secara real-time."
    : "Terputus — Menyambungkan ulang...";

  useRegisterHeaderSync({
    buttonId: "btn-manual-sync-sasaran",
    connectionText,
    isLoading: isSyncing,
    isOnline,
    lastSyncTime,
    onRefresh: handleManualSync,
  });

  return (
    <MenuPage title={title}>
      <div className="flex flex-col space-y-5">
        {/* ── Header Judul & Keterangan Ringkas ── */}
        <MenuHeaderCard
          icon={Target}
          title="Rekap Sasaran"
          description="Ringkasan jumlah warga per kategori sasaran dan filter wilayah. Klik sasaran lalu lanjutkan ke halaman Download Sasaran untuk pratinjau tabel atau unduh file."
        />

        {/* ── 1. 10 Card View Sasaran Individu (Slider Interaktif) ── */}
        <SasaranSlider
          counts={sasaranData.counts}
          total={sasaranData.total}
          selectedSasaran={sasaran}
          onSelectSasaran={(s) => setSasaran(s || "")}
          aturanStatusUsia={aturanStatusUsia}
        />

        {/* ── 2. Filter Ringkasan (Domisili | Wilayah RW | Wilayah RT | Status Keaktifan) ── */}
        <div
          style={revealStyle(OP_REVEAL_DELAY.controls)}
          className={cn(
            "op-reveal flex flex-col space-y-4 rounded-2xl bg-white p-4 border border-gray-100/90 shadow-sm",
            "transition-[box-shadow,border-color] duration-300 ease-in-out",
          )}
        >
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {/* 1. Filter Domisili */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="sasaran-dropdown-domisili"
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
                    domisili === "Warga Asli" &&
                      "border-green-200 bg-green-50/20 text-green-800 font-medium",
                  )}
                >
                  <span className="truncate">{selectedDomisiliLabel}</span>
                </div>
                <ChevronDown
                  className={cn(
                    "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 transition-colors z-10",
                    domisili === "Warga Asli" ? "text-green-700" : "text-gray-400",
                  )}
                />
                <select
                  id="sasaran-dropdown-domisili"
                  value={domisili}
                  aria-label="Filter berdasarkan domisili"
                  onChange={(e) => setDomisili(e.target.value)}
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

            {/* 2. Dropdown Wilayah RW */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="sasaran-dropdown-rw"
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
                    rw !== "" &&
                      "border-green-200 bg-green-50/20 text-green-800 font-medium",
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
                  id="sasaran-dropdown-rw"
                  value={rw}
                  aria-label="Filter berdasarkan wilayah RW"
                  onChange={(e) => handleRwChange(e.target.value)}
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {rwFilterOptions.map((opt) => (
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

            {/* 3. Dropdown Wilayah RT (Berjenjang mengikuti Wilayah RW) */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="sasaran-dropdown-rt"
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
                    rt !== "" &&
                      "border-green-200 bg-green-50/20 text-green-800 font-medium",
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
                  id="sasaran-dropdown-rt"
                  value={rt}
                  aria-label="Filter berdasarkan wilayah RT"
                  onChange={(e) => setRt(e.target.value)}
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {rtFilterOptions.map((opt) => (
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

            {/* 4. Filter Status Keaktifan Warga */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="sasaran-filter-status-keaktifan"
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
                    statusKeaktifan === "Aktif" &&
                      "border-green-200 bg-green-50/20 text-green-800 font-medium",
                  )}
                >
                  <span className="truncate">{selectedStatusKeaktifanLabel}</span>
                </div>
                <ChevronDown
                  className={cn(
                    "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 transition-colors z-10",
                    statusKeaktifan === "Aktif"
                      ? "text-green-700"
                      : "text-gray-400",
                  )}
                />
                <select
                  id="sasaran-filter-status-keaktifan"
                  value={statusKeaktifan}
                  aria-label="Filter berdasarkan status keaktifan"
                  onChange={(e) => setStatusKeaktifan(e.target.value)}
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {STATUS_KEAKTIFAN_OPTIONS.map((opt) => (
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

          {/* ── Tautan Cepat Kontekstual ke Halaman Download Sasaran ── */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-green-100 bg-green-50/50 px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-gray-900">
                {sasaran
                  ? `Sasaran terpilih: ${sasaran}`
                  : "Semua Kategori Sasaran"}
                <span className="ml-2 inline-flex items-center rounded-full bg-white border border-green-200 px-2 py-0.5 text-[11px] font-bold text-green-700 tabular-nums">
                  {selectedCount.toLocaleString("id-ID")} warga
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-gray-600 leading-snug">
                Ingin melihat daftar tabel atau mengunduh berkas Excel (.xlsx) / PDF (A4/A5)?
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {sasaran && (
                <button
                  type="button"
                  onClick={() => setSasaran("")}
                  className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-50 transition-colors cursor-pointer"
                >
                  Hapus Pilihan
                </button>
              )}

              <Button
                asChild
                id="btn-rekap-lihat-unduh-sasaran"
                variant="default"
                size="sm"
                className="flex items-center justify-center gap-1.5 shadow-sm whitespace-nowrap"
              >
                <Link href={downloadSasaranHref}>
                  <FileDown className="h-4 w-4 stroke-[2]" />
                  <span>{sasaran ? `Lihat & Unduh ${sasaran}` : "Lihat & Unduh"}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </MenuPage>
  );
}
