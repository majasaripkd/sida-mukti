"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Search,
  X,
  History,
  CheckCircle2,
  Info,
  AlertTriangle,
  AlertCircle,
  Clock,
  User,
  ShieldCheck,
  Database,
  Cpu,
  Loader2,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { fetchLogAktivitasAction } from "@/server/actions";
import {
  OP_REVEAL_DELAY,
  cardStaggerStyle,
  revealStyle,
  skeletonStaggerStyle,
} from "@/components/ui/stagger";
import type {
  LogAktivitasItem,
  KategoriFilterOption,
  PaginatedLogResult,
} from "@/server/log-aktivitas";

interface LogAktivitasTabProps {
  initialLogResult?: PaginatedLogResult;
}

const KATEGORI_OPTIONS: readonly KategoriFilterOption[] = [
  "Semua",
  "Autentikasi",
  "Data Warga",
  "Sistem",
] as const;

/**
 * Format tanggal & jam ke zona waktu Asia/Jakarta (WIB)
 * Dokumen Spesifik §6.6, _Global/02.md §17.1.
 */
function formatWaktuAktivitas(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return "-";
    const dateFormatted = new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
    }).format(d);
    return `${dateFormatted} WIB`;
  } catch {
    return "-";
  }
}

/**
 * Mapping outline icon dan background adaptif sesuai jenis_ikon_status
 * Dokumen Spesifik §6.7, _Global/02.md §13.3, _Global/03.md §22.
 * - Success: Hijau Daun Segar (border-emerald-500 bg-emerald-50 text-emerald-600)
 * - Info: Biru (border-blue-500 bg-blue-50 text-blue-600)
 * - Warning: Kuning (border-amber-500 bg-amber-50 text-amber-600)
 * - Danger: Merah (border-red-500 bg-red-50 text-red-600)
 */
function renderStatusIcon(
  status: LogAktivitasItem["jenis_ikon_status"],
  kategori: LogAktivitasItem["kategori_aktivitas"]
) {
  let styleClasses = "";
  let IconComponent = CheckCircle2;

  switch (status) {
    case "Success":
      // Hijau Daun Segar (§6.7, §22.2)
      styleClasses = "border-emerald-500/60 bg-emerald-50 text-emerald-600";
      IconComponent = CheckCircle2;
      break;
    case "Info":
      // Biru (§6.7, §22.2)
      styleClasses = "border-blue-500/60 bg-blue-50 text-blue-600";
      IconComponent = Info;
      break;
    case "Warning":
      // Kuning (§6.7, §22.2)
      styleClasses = "border-amber-500/60 bg-amber-50 text-amber-600";
      IconComponent = AlertTriangle;
      break;
    case "Danger":
      // Merah (§6.7, §22.2)
      styleClasses = "border-red-500/60 bg-red-50 text-red-600";
      IconComponent = AlertCircle;
      break;
    default:
      styleClasses = "border-gray-400 bg-gray-50 text-gray-600";
      IconComponent = Info;
  }

  return (
    <div
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 transition-transform duration-200 group-hover:scale-105 ${styleClasses}`}
    >
      <IconComponent className="h-5 w-5 stroke-[2]" />
    </div>
  );
}

/**
 * Badge Kategori Aktivitas untuk penanda visual
 */
function renderKategoriBadge(kategori: LogAktivitasItem["kategori_aktivitas"]) {
  switch (kategori) {
    case "Autentikasi":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-purple-50 text-purple-700 border border-purple-200 shrink-0 whitespace-nowrap">
          <ShieldCheck className="h-3 w-3 shrink-0" />
          Autentikasi
        </span>
      );
    case "Data Warga":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-teal-50 text-teal-700 border border-teal-200 shrink-0 whitespace-nowrap">
          <Database className="h-3 w-3 shrink-0" />
          Data Warga
        </span>
      );
    case "Sistem":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 shrink-0 whitespace-nowrap">
          <Cpu className="h-3 w-3 shrink-0" />
          Sistem
        </span>
      );
    default:
      return null;
  }
}

/**
 * LogAktivitasTab — Tab 5 Modul Bidan Menu User
 * Sesuai Dokumen Spesifik §6.1–§6.11, _Global/01.md §14.5, _Global/02.md §13, _Global/03.md §6, §13.1, §22.
 */
export function LogAktivitasTab({ initialLogResult }: LogAktivitasTabProps) {
  // State data list & pagination
  const [logs, setLogs] = useState<LogAktivitasItem[]>(
    initialLogResult?.items ?? []
  );
  const [nextCursor, setNextCursor] = useState<string | null>(
    initialLogResult?.nextCursor ?? null
  );
  const [hasMore, setHasMore] = useState<boolean>(
    initialLogResult?.hasMore ?? false
  );
  const [totalCount, setTotalCount] = useState<number>(
    initialLogResult?.totalCount ?? 0
  );

  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedKategori, setSelectedKategori] =
    useState<KategoriFilterOption>("Semua");

  // Loading states (hindari flash empty-state saat data awal belum disiapkan dari server)
  const [isLoadingInitial, setIsLoadingInitial] = useState<boolean>(!initialLogResult);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // Sentinel ref untuk Infinite Scroll IntersectionObserver (§6.10, _Global/03.md §13.1)
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Debounce query pencarian 350 ms (_Global/03.md §6.2)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Eksekusi reload saat filter kategori atau debouncedQuery berubah
  const fetchLogsFiltered = useCallback(
    async (query: string, kategori: KategoriFilterOption) => {
      setIsLoadingInitial(true);
      try {
        const result = await fetchLogAktivitasAction({
          search: query,
          kategori,
          limit: 15,
        });

        setLogs(result.items);
        setNextCursor(result.nextCursor);
        setHasMore(result.hasMore);
        setTotalCount(result.totalCount);
      } catch (error) {
        console.error("Gagal memuat log aktivitas:", error);
      } finally {
        setIsLoadingInitial(false);
      }
    },
    []
  );

  // Trigger fetch ketika filter atau search query berubah (setelah mount)
  const isFirstMount = useRef(true);
  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      // Jika initialLogResult belum ada, muat data pertama
      if (!initialLogResult) {
        fetchLogsFiltered(debouncedQuery, selectedKategori);
      }
      return;
    }
    fetchLogsFiltered(debouncedQuery, selectedKategori);
  }, [debouncedQuery, selectedKategori, fetchLogsFiltered, initialLogResult]);

  // Load more function untuk Infinite Scroll
  const loadMoreLogs = useCallback(async () => {
    if (!hasMore || isLoadingMore || !nextCursor) return;

    setIsLoadingMore(true);
    try {
      const result = await fetchLogAktivitasAction({
        search: debouncedQuery,
        kategori: selectedKategori,
        cursor: nextCursor,
        limit: 15,
      });

      // Deduplikasi berbasis id canonical (_Global/03.md §13.1)
      setLogs((prev) => {
        const existingIds = new Set(prev.map((l) => l.id));
        const newUnique = result.items.filter((l) => !existingIds.has(l.id));
        return [...prev, ...newUnique];
      });

      setNextCursor(result.nextCursor);
      setHasMore(result.hasMore);
      setTotalCount(result.totalCount);
    } catch (error) {
      console.error("Gagal memuat data log lanjutan:", error);
    } finally {
      setIsLoadingMore(false);
    }
  }, [hasMore, isLoadingMore, nextCursor, debouncedQuery, selectedKategori]);

  // IntersectionObserver untuk memicu infinite scroll
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry && entry.isIntersecting && hasMore && !isLoadingMore && !isLoadingInitial) {
          loadMoreLogs();
        }
      },
      {
        rootMargin: "200px",
        threshold: 0.1,
      }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, isLoadingMore, isLoadingInitial, loadMoreLogs]);

  return (
    <div className="space-y-6">
      {/* ── AREA HEADER TAB LOG AKTIVITAS ── */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.banner)}
        className="op-reveal flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-gray-100"
      >
        <div>
          <h3 className="text-base font-bold text-gray-900 leading-tight">
            Riwayat Log Aktivitas
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Pusat rekam jejak audit (audit trail) aktivitas operasional sistem secara kronologis
          </p>
        </div>

        {/* Counter Badge */}
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-50 border border-gray-200 text-xs font-medium text-gray-700 self-start sm:self-auto">
          <History className="h-3.5 w-3.5 text-gray-500 shrink-0" />
          <span>
            {totalCount.toLocaleString("id-ID")} aktivitas tercatat
          </span>
        </div>
      </div>

      {/* ── SEARCH & FILTER CONTROLS ── */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.controls)}
        className="op-reveal flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4"
      >
        {/* Bilah Pencarian — Partial Search (§6.8, _Global/03.md §6.1, §6.2) */}
        <div className="relative flex-1 max-w-md">
          <Input
            id="input-search-log"
            type="text"
            placeholder="Cari berdasarkan nama aktor atau aktivitas"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 pr-8 text-xs md:text-xs placeholder:text-xs h-9 rounded-xl [&::-webkit-search-cancel-button]:hidden"
          />
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 rounded-md"
              title="Hapus pencarian"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Filter Kategori — Choice Chips Berbentuk Kapsul (§6.9, _Global/03.md §7.3) */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {KATEGORI_OPTIONS.map((kategori) => {
            const isSelected = selectedKategori === kategori;
            return (
              <button
                key={kategori}
                id={`chip-kategori-${kategori.toLowerCase().replace(/\s+/g, "-")}`}
                type="button"
                onClick={() => setSelectedKategori(kategori)}
                className={`px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs font-medium transition-all duration-200 select-none whitespace-nowrap ${
                  isSelected
                    ? "bg-gray-800 text-white shadow-xs font-semibold"
                    : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-50 hover:border-gray-300"
                }`}
              >
                {kategori}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── VERTICAL CARD STACK LAYOUT (§6.2, §6.6) ── */}
      {isLoadingInitial ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat riwayat log aktivitas">
          {[0, 1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              style={skeletonStaggerStyle(idx * 45)}
              className="skeleton-stagger flex flex-col sm:flex-row items-start sm:items-center gap-3.5 sm:gap-4 p-4 sm:p-5 bg-white rounded-2xl border border-gray-200 shadow-sm"
            >
              <div className="h-10 w-10 rounded-xl shimmer-soft shrink-0" />
              <div className="flex-1 w-full space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="h-4 w-28 rounded shimmer-soft" />
                  <div className="h-5 w-20 rounded-md shimmer-soft" />
                  <div className="h-5 w-24 rounded-full shimmer-soft" />
                  <div className="h-3.5 w-24 rounded shimmer-soft sm:ml-auto" />
                </div>
                <div className="h-3.5 w-5/6 rounded shimmer-soft" />
              </div>
            </div>
          ))}
        </div>
      ) : logs.length === 0 ? (
        <div
          style={revealStyle(30)}
          className="op-reveal flex flex-col items-center justify-center p-14 bg-white rounded-2xl border border-dashed border-gray-200 text-center"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-50 text-gray-400 mb-3 border border-gray-100">
            <History className="h-6 w-6 stroke-[1.5]" />
          </div>
          <p className="text-sm font-semibold text-gray-800">
            Tidak ada riwayat aktivitas ditemukan
          </p>
          <p className="text-xs text-gray-400 mt-1 max-w-sm">
            {searchQuery || selectedKategori !== "Semua"
              ? "Tidak ada aktivitas yang sesuai dengan kata kunci atau filter kategori yang dipilih."
              : "Belum ada catatan aktivitas sistem yang terekam dalam periode retensi audit."}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {logs.map((log, idx) => (
            <div
              key={log.id}
              style={cardStaggerStyle(idx, { baseDelayMs: 25, stepMs: 32, maxDelayMs: 220, batchSize: 15 })}
              className="op-reveal group relative flex flex-col sm:flex-row items-start sm:items-center gap-3.5 sm:gap-4 p-4 sm:p-5 bg-white rounded-2xl border border-gray-200 shadow-sm hover:shadow-md hover:border-gray-300 transition-[box-shadow,border-color] duration-200"
            >
              {/* Outline Icon dengan Latar Adaptif sesuai jenis_ikon_status (§6.6, §6.7, §22) */}
              <div className="self-start sm:self-center shrink-0">
                {renderStatusIcon(log.jenis_ikon_status, log.kategori_aktivitas)}
              </div>

              {/* Konten Log Baris */}
              <div className="flex-1 min-w-0 w-full space-y-1.5">
                {/* Baris Atas: Nama Aktor, Jabatan Snapshot, Kategori, dan Waktu */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 min-w-0">
                  {/* Snapshot Identitas Aktor (§6.4, §6.6) */}
                  <span className="inline-flex items-start sm:items-center gap-1.5 text-xs font-bold text-gray-900 min-w-0 max-w-full">
                    <User className="h-3.5 w-3.5 text-gray-400 shrink-0 mt-0.5 sm:mt-0" />
                    <span className="min-w-0 break-words whitespace-normal leading-snug">
                      {log.nama_aktor_snapshot}
                    </span>
                  </span>

                  {/* Snapshot Jabatan Aktor */}
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-gray-100 text-gray-600 border border-gray-200 shrink-0 whitespace-nowrap">
                    {log.jabatan_aktor_snapshot}
                  </span>

                  {/* Badge Kategori Aktivitas */}
                  {renderKategoriBadge(log.kategori_aktivitas)}

                  {/* Tanggal dan Waktu Aktivitas (§6.6) */}
                  <div className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-400 shrink-0 whitespace-nowrap sm:ml-auto">
                    <Clock className="h-3 w-3 shrink-0" />
                    <span>{formatWaktuAktivitas(log.waktu_aktivitas)}</span>
                  </div>
                </div>

                {/* Deskripsi Singkat Aktivitas (§6.6) */}
                <p className="text-xs text-gray-700 leading-relaxed font-normal break-words pt-0.5">
                  {log.deskripsi_aktivitas}
                </p>
              </div>
            </div>
          ))}

          {/* Sentinel Elemen untuk Infinite Scroll IntersectionObserver (§6.10) */}
          <div ref={sentinelRef} className="h-4 w-full" />

          {/* Indikator Memuat Batch Tambahan */}
          {isLoadingMore && (
            <div className="flex items-center justify-center gap-2 py-4 text-xs text-gray-500 font-medium">
              <Loader2 className="h-4 w-4 text-primary animate-spin shrink-0" />
              <span>Memuat riwayat lebih lama...</span>
            </div>
          )}

          {/* Indikator Akhir Riwayat Log */}
          {!hasMore && logs.length > 0 && (
            <div className="py-5 text-center text-xs text-gray-400 font-medium border-t border-gray-100 mt-2">
              Seluruh riwayat aktivitas telah ditampilkan
            </div>
          )}
        </div>
      )}
    </div>
  );
}
