"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FilePenLine,
  FolderOpen,
  Loader2,
  Search,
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
  formatKategoriKaderBadge,
  formatRwBadgeLabel,
  formatWaktuWibRingkas,
  getTodayWibDateString,
} from "@/lib/petugas-format";
import { cn } from "@/lib/utils";
import type {
  RiwayatPetugasJenisAksi,
  RiwayatPetugasPeranFilter,
  RiwayatPetugasResult,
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

export function RiwayatPetugasTab({ initialData }: Readonly<RiwayatPetugasTabProps>) {
  const [data, setData] = useState<RiwayatPetugasResult>(initialData);
  const [startDate, setStartDate] = useState<string>(initialData.filters.startDate);
  const [endDate, setEndDate] = useState<string>(initialData.filters.endDate);
  const [peran, setPeran] = useState<RiwayatPetugasPeranFilter>(initialData.filters.peran);
  const [searchInput, setSearchInput] = useState<string>(initialData.filters.q);
  const [debouncedQuery, setDebouncedQuery] = useState<string>(initialData.filters.q);

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [lastSyncTime, setLastSyncTime] = useState<string>(() =>
    formatHeaderSyncTimeWib(new Date()),
  );

  const abortRef = useRef<AbortController | null>(null);
  const isFirstRender = useRef<boolean>(true);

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
      setDebouncedQuery(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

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
        if (debouncedQuery) {
          params.set("q", debouncedQuery);
        }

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
        const payload = await readJsonSafely<RiwayatPetugasResult & { message?: string }>(res);
        if (controller.signal.aborted) return;

        if (!res.ok || !payload) {
          throw new Error(
            extractResponseErrorMessage(payload, "Gagal memuat riwayat petugas kader."),
          );
        }

        if (append) {
          setData((prev) => ({
            ...payload,
            aktivitas: {
              ...payload.aktivitas,
              items: [...prev.aktivitas.items, ...payload.aktivitas.items],
            },
          }));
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
    [startDate, endDate, peran, debouncedQuery],
  );

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    void fetchRiwayat({ append: false, offsetOverride: 0 });
  }, [startDate, endDate, peran, debouncedQuery, fetchRiwayat]);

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

  const handleShortcutToday = () => {
    const today = getTodayWibDateString();
    setStartDate(today);
    setEndDate(today);
  };

  const handleShortcutThisMonth = () => {
    const today = getTodayWibDateString();
    const [year, month] = today.split("-");
    setStartDate(`${year}-${month}-01`);
    setEndDate(today);
  };

  const handleSelectKaderFilter = (nama: string) => {
    if (searchInput.trim().toLowerCase() === nama.trim().toLowerCase()) {
      setSearchInput("");
    } else {
      setSearchInput(nama);
    }
  };

  const handleLoadMore = () => {
    if (!data.aktivitas.hasMore || isLoadingMore) return;
    void fetchRiwayat({
      append: true,
      offsetOverride: data.aktivitas.items.length,
    });
  };

  const todayWib = getTodayWibDateString();
  const [curYear, curMonth] = todayWib.split("-");
  const monthStartWib = `${curYear}-${curMonth}-01`;
  const isTodayActive = startDate === todayWib && endDate === todayWib;
  const isMonthActive = startDate === monthStartWib && endDate === todayWib;

  return (
    <div className="space-y-5">
      {/* ── Panel Filter ── */}
      <section
        style={revealStyle(OP_REVEAL_DELAY.controls)}
        className="op-reveal rounded-2xl border border-gray-100/90 bg-white p-4 sm:p-5 shadow-sm space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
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

          <div className="flex items-center gap-1.5">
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
          </div>
        </div>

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
              max={endDate || todayWib}
              onChange={(val) => {
                if (val) setStartDate(val);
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
              onChange={(val) => {
                if (val) setEndDate(val);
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
              onChange={(e) => setPeran(e.target.value as RiwayatPetugasPeranFilter)}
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
                  onClick={() => setSearchInput("")}
                  aria-label="Hapus pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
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
          <p className="text-[11px] font-semibold text-amber-700">
            Koreksi / Edit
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
        </article>
      </section>

      {/* ── Ringkasan per Kader / Petugas ── */}
      <section
        style={revealStyle(OP_REVEAL_DELAY.content)}
        className="op-reveal rounded-2xl border border-gray-100/90 bg-white shadow-sm overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-4 py-3 sm:px-5">
          <div>
            <h3 className="text-sm font-bold text-gray-900">
              Ringkasan per Kader / Petugas
            </h3>
            <p className="text-[11px] text-gray-500">
              Klik nama petugas untuk menyaring rincian aktivitas di bawah.
            </p>
          </div>
          {isLoading && <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />}
        </div>

        {data.rekapPerKader.length === 0 ? (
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
                    <th className="border-b border-gray-200 px-4 py-2.5">Nama Petugas</th>
                    <th className="border-b border-gray-200 px-3 py-2.5 text-center">Kategori / RW</th>
                    <th className="border-b border-gray-200 px-3 py-2.5 text-center">Pendaftaran</th>
                    <th className="border-b border-gray-200 px-3 py-2.5 text-center">Skrining Dicatat</th>
                    <th className="border-b border-gray-200 px-3 py-2.5 text-center">Koreksi / Edit</th>
                    <th className="border-b border-gray-200 px-3 py-2.5 text-center">Total</th>
                    <th className="border-b border-gray-200 px-4 py-2.5 text-right">Terakhir Bertugas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.rekapPerKader.map((row) => {
                    const katBadge = row.isBidan
                      ? "Bidan"
                      : formatKategoriKaderBadge(row.kategoriKader);
                    const isActiveFilter =
                      searchInput.trim().toLowerCase() === row.nama.trim().toLowerCase();

                    return (
                      <tr
                        key={row.key}
                        onClick={() => handleSelectKaderFilter(row.nama)}
                        className={cn(
                          "cursor-pointer transition-colors",
                          isActiveFilter ? "bg-primary/5" : "hover:bg-gray-50/80",
                        )}
                      >
                        <td className="px-4 py-2.5 font-semibold text-gray-900">
                          {row.nama}
                        </td>
                        <td className="px-3 py-2.5 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <span
                              className={cn(
                                "inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-bold border",
                                row.isBidan
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : katBadge === "K3"
                                    ? "border-purple-200 bg-purple-50 text-purple-700"
                                    : "border-blue-200 bg-blue-50 text-blue-700",
                              )}
                            >
                              {katBadge}
                            </span>
                            {!row.isBidan && row.rtRw && (
                              <span className="inline-flex items-center rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">
                                {formatRwBadgeLabel(row.rtRw)}
                              </span>
                            )}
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
                        <td className="px-4 py-2.5 text-right whitespace-nowrap text-gray-600 tabular-nums">
                          {formatWaktuWibRingkas(row.terakhirBertugas) || "-"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Kartu Mobile */}
            <div className="divide-y divide-gray-100 md:hidden">
              {data.rekapPerKader.map((row) => {
                const katBadge = row.isBidan
                  ? "Bidan"
                  : formatKategoriKaderBadge(row.kategoriKader);
                const isActiveFilter =
                  searchInput.trim().toLowerCase() === row.nama.trim().toLowerCase();

                return (
                  <button
                    key={row.key}
                    type="button"
                    onClick={() => handleSelectKaderFilter(row.nama)}
                    className={cn(
                      "w-full p-4 text-left space-y-2 transition-colors",
                      isActiveFilter ? "bg-primary/5" : "bg-white hover:bg-gray-50",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-bold text-gray-900 leading-snug">
                        {row.nama}
                      </span>
                      <div className="inline-flex items-center gap-1 shrink-0">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-bold border",
                            row.isBidan
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : katBadge === "K3"
                                ? "border-purple-200 bg-purple-50 text-purple-700"
                                : "border-blue-200 bg-blue-50 text-blue-700",
                          )}
                        >
                          {katBadge}
                        </span>
                        {!row.isBidan && row.rtRw && (
                          <span className="inline-flex items-center rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">
                            {formatRwBadgeLabel(row.rtRw)}
                          </span>
                        )}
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

                    <p className="flex items-center gap-1 text-[11px] text-gray-500">
                      <Clock className="h-3 w-3 shrink-0" />
                      Terakhir bertugas: {formatWaktuWibRingkas(row.terakhirBertugas) || "-"}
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3 sm:px-5">
          <div>
            <h3 className="text-sm font-bold text-gray-900">
              Rincian Aktivitas Petugas
            </h3>
            <p className="text-[11px] text-gray-500">
              Menampilkan {data.aktivitas.items.length} dari {data.aktivitas.total} catatan
            </p>
          </div>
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
                    <th className="border-b border-gray-200 px-4 py-2.5">Tanggal &amp; Jam (WIB)</th>
                    <th className="border-b border-gray-200 px-3 py-2.5">Meja / Peran</th>
                    <th className="border-b border-gray-200 px-3 py-2.5">Jenis Aksi</th>
                    <th className="border-b border-gray-200 px-3 py-2.5">Petugas / Kader</th>
                    <th className="border-b border-gray-200 px-3 py-2.5">Warga</th>
                    <th className="border-b border-gray-200 px-4 py-2.5">Form Skrining</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.aktivitas.items.map((item) => (
                    <tr key={item.id} className="hover:bg-gray-50/70 transition-colors">
                      <td className="px-4 py-2.5 whitespace-nowrap text-gray-600 tabular-nums">
                        {formatWaktuWibRingkas(item.waktu) || "-"}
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
                      <td className="px-3 py-2.5 text-gray-800">{item.namaWarga}</td>
                      <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">
                        {item.kategoriForm || "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Kartu Mobile */}
            <div className="divide-y divide-gray-100 md:hidden">
              {data.aktivitas.items.map((item) => (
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
                    <span className="text-[11px] text-gray-500 tabular-nums whitespace-nowrap">
                      {formatWaktuWibRingkas(item.waktu) || "-"}
                    </span>
                  </div>
                  <div className="space-y-0.5 text-xs">
                    <p className="font-bold text-gray-900">{item.namaPetugas}</p>
                    <p className="text-gray-600">
                      {item.meja} • Warga: <strong className="text-gray-800">{item.namaWarga}</strong>
                    </p>
                    {item.kategoriForm && (
                      <p className="text-[11px] text-gray-500">{item.kategoriForm}</p>
                    )}
                  </div>
                </div>
              ))}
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
