"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Users, Calendar, Clock, MapPin, HeartPulse } from "lucide-react";
import { CountUpNumber } from "@/components/ui/count-up-number";
import { useCountUp } from "@/hooks/use-count-up";
import { fetchClient, isAbortError, safeAbortController } from "@/lib/fetch-client";
import type { BerandaStats } from "@/lib/validations/schema";

interface BerandaStatCardsProps {
  initialStats: BerandaStats;
}

const POLLING_INTERVAL_MS = 30000; // 30s polling interval (§1.2)
const MAX_BACKOFF_MS = 60000; // 60s max acceptable delay
const SASARAN_ANIMATION_DURATION_MS = 1600; // Konsisten dengan durasi CountUpNumber Total Warga

function sanitizeCount(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value);
}

function sanitizePercentage(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(100, value);
}

function formatAnimatedStatNumber(target: number, progress: number): string {
  const decimals = Number.isInteger(target) ? 0 : 1;
  const factor = Math.pow(10, decimals);
  const current = Math.round(target * progress * factor) / factor;
  return decimals > 0
    ? current.toLocaleString("id-ID", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })
    : current.toLocaleString("id-ID");
}

function formatIndonesianDate(isoDateString: string): string {
  if (!isoDateString) return "";
  try {
    const parts = isoDateString.split("-");
    if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
      const year = parts[0];
      const monthIndex = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const months = [
        "Januari",
        "Februari",
        "Maret",
        "April",
        "Mei",
        "Juni",
        "Juli",
        "Agustus",
        "September",
        "Oktober",
        "November",
        "Desember",
      ];
      return `${day} ${months[monthIndex] || ""} ${year}`;
    }
    const d = new Date(isoDateString);
    return d.toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return isoDateString;
  }
}

/**
 * §3.6 & §3.12 — Tiga Kartu Informasi Tepat di Bawah Hero
 * 1. Jumlah Total Warga Terdaftar (master_warga status_keaktifan_warga = 'Aktif')
 * 2. Jadwal Posyandu Terdekat (upcoming jadwal_posyandu atau fallback “Belum ada jadwal”)
 * 3. Sasaran Individu (pembagian K2 vs K3, bebas dari NaN/null)
 * Real-time sync via HTTP Polling (§1.2)
 */
export function BerandaStatCards({ initialStats }: BerandaStatCardsProps) {
  const [stats, setStats] = useState<BerandaStats>(initialStats);
  const [backoffDelay, setBackoffDelay] = useState(POLLING_INTERVAL_MS);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  const fetchUpdatedStats = useCallback(async () => {
    if (typeof document !== "undefined" && document.visibilityState !== "visible") {
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return;
    }
    safeAbortController(abortControllerRef.current);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const res = await fetchClient("/api/v1/beranda-stats", {
        method: "GET",
        headers: { Accept: "application/json" },
        retries: 0,
        timeoutMs: 8_000,
        signal: controller.signal,
        errorContext: "BerandaStatCards.fetchUpdatedStats",
      });
      if (!res.ok) {
        throw new Error(`HTTP error ${res.status}`);
      }
      const data: BerandaStats = await res.json();
      if (isMountedRef.current && !controller.signal.aborted) {
        setStats(data);
        setBackoffDelay(POLLING_INTERVAL_MS); // Reset backoff on success
      }
    } catch (err) {
      if (!isMountedRef.current || controller.signal.aborted || isAbortError(err)) {
        return;
      }
      console.warn("Real-time polling sync error:", err);
      // Exponential backoff up to max delay (§1.2.6)
      setBackoffDelay((prev) => Math.min(prev * 1.5, MAX_BACKOFF_MS));
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, []);

  // §1.2.6 & §1.2.7 Real-time polling with reconnect & window focus listener
  useEffect(() => {
    isMountedRef.current = true;
    let timeoutId: NodeJS.Timeout | null = null;

    const schedulePoll = () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }

      timeoutId = setTimeout(async () => {
        if (isMountedRef.current && typeof document !== "undefined" && document.visibilityState === "visible") {
          await fetchUpdatedStats();
          if (isMountedRef.current) {
            schedulePoll();
          }
        }
      }, backoffDelay);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void fetchUpdatedStats();
        schedulePoll();
      } else {
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
      }
    };

    const handleOnline = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        setBackoffDelay(POLLING_INTERVAL_MS);
        void fetchUpdatedStats();
      }
    };

    if (typeof document !== "undefined" && document.visibilityState === "visible") {
      schedulePoll();
    }

    window.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);

    return () => {
      isMountedRef.current = false;
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      safeAbortController(abortControllerRef.current);
      abortControllerRef.current = null;
      window.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
    };
  }, [fetchUpdatedStats, backoffDelay]);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Gunakan satu progres animasi (0 -> 1) yang terikat ke kartu #card-sasaran-individu
  // agar angka jumlah jiwa, persentase, dan progress bar selalu bergerak sinkron.
  const { value: sasaranAnimProgress, elementRef: sasaranCardRef } = useCountUp({
    target: 1,
    duration: SASARAN_ANIMATION_DURATION_MS,
    decimals: 4,
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mediaQuery.matches);

    const handleMotionChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };

    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", handleMotionChange);
      return () => mediaQuery.removeEventListener("change", handleMotionChange);
    }
  }, []);

  const { totalWarga, jadwalTerdekat, sasaranSummary } = stats;
  const effectiveSasaranProgress = prefersReducedMotion ? 1 : sasaranAnimProgress;
  const sasaranRows = [
    {
      key: "k2",
      label: "Kluster 2 (Ibu & Anak)",
      textColorClass: "text-primary",
      barColorClass: "bg-primary",
      count: sanitizeCount(sasaranSummary?.k2Count ?? 0),
      percentage: sanitizePercentage(sasaranSummary?.k2Percentage ?? 0),
    },
    {
      key: "k3",
      label: "Kluster 3 (Dewasa & Lansia)",
      textColorClass: "text-emerald-800",
      barColorClass: "bg-emerald-600",
      count: sanitizeCount(sasaranSummary?.k3Count ?? 0),
      percentage: sanitizePercentage(sasaranSummary?.k3Percentage ?? 0),
    },
  ];

  return (
    <div
      className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 w-full"
      data-testid="beranda-stat-cards"
    >
      {/* ── KARTU 1: Total Warga Terdaftar (§3.6 & §3.12) ──────────────── */}
      <div
        className="p-5 sm:p-6 rounded-2xl bg-white soft-shadow border border-gray-100/90 micro-hover magic-bento-hover flex flex-col justify-between"
        id="card-total-warga"
      >
        <div className="flex items-center justify-center gap-2.5 sm:gap-3 mb-2.5 sm:mb-3">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-gray-500">
            Total Warga Terdaftar
          </span>
          <div className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-xl bg-green-50 text-primary">
            <Users className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
        </div>

        {/* §3.12: Menampilkan 0 jika data belum ada record; §18.3 count-up */}
        <div className="flex-1 flex items-center justify-center py-2 sm:py-3">
          <div className="flex items-baseline justify-center gap-2">
            <CountUpNumber
              target={totalWarga}
              className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-primary tracking-tight"
              duration={1600}
            />
            <span className="text-xs sm:text-sm font-semibold text-gray-500">Jiwa</span>
          </div>
        </div>
      </div>

      {/* ── KARTU 2: Jadwal Posyandu Terdekat (§3.6 & §3.12) ───────────── */}
      <div
        className="p-5 sm:p-6 rounded-2xl bg-white soft-shadow border border-gray-100/90 micro-hover magic-bento-hover flex flex-col justify-between"
        id="card-jadwal-terdekat"
      >
        <div className="flex items-center justify-center gap-2.5 sm:gap-3 mb-2.5 sm:mb-3">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-gray-500">
            Jadwal Posyandu Terdekat
          </span>
          <div className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-xl bg-green-50 text-primary">
            <Calendar className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
        </div>

        {/* §3.12: Menampilkan fallback “Belum ada jadwal” jika tidak ada record */}
        {jadwalTerdekat ? (
          <div className="flex-1 flex flex-col justify-center space-y-1.5 sm:space-y-2 text-center py-1">
            <div className="text-base sm:text-lg lg:text-xl font-extrabold text-gray-900 leading-snug">
              {jadwalTerdekat.hari},{" "}
              <span className="text-primary">
                {formatIndonesianDate(jadwalTerdekat.tanggal)}
              </span>
            </div>

            <div className="flex flex-col items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs text-gray-600 pt-0.5">
              <div className="flex items-center justify-center gap-2">
                <Clock className="h-3.5 w-3.5 text-primary shrink-0" />
                <span>
                  {jadwalTerdekat.jam_buka} – {jadwalTerdekat.jam_tutup} WIB
                </span>
              </div>
              <div className="flex items-center justify-center gap-2">
                <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                <span className="font-semibold text-gray-800">
                  Wilayah RW {jadwalTerdekat.rw}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col justify-center py-2 text-center">
            <span className="inline-block text-lg sm:text-xl font-bold text-gray-700">
              Belum ada jadwal
            </span>
            <p className="text-[11px] sm:text-xs text-gray-500 mt-1">
              Agenda posyandu terdekat akan diumumkan segera.
            </p>
          </div>
        )}
      </div>

      {/* ── KARTU 3: Sasaran Individu (§3.6 & §3.12) ──────────────────── */}
      <div
        ref={sasaranCardRef as React.RefObject<HTMLDivElement>}
        className="p-5 sm:p-6 rounded-2xl bg-white soft-shadow border border-gray-100/90 micro-hover magic-bento-hover flex flex-col justify-between"
        id="card-sasaran-individu"
      >
        <div className="flex items-center justify-center gap-2.5 sm:gap-3 mb-2.5 sm:mb-3">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-gray-500">
            Sasaran Individu
          </span>
          <div className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-xl bg-green-50 text-primary">
            <HeartPulse className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
        </div>

        {/* Breakdown Kluster 2 vs Kluster 3 (§3.6 & _Spesifik/Bidan_Dashboard.md §3.1.2) */}
        <div className="flex-1 flex flex-col justify-center space-y-2.5 sm:space-y-3 py-1">
          {sasaranRows.map((row) => {
            const barWidth = Number((row.percentage * effectiveSasaranProgress).toFixed(2));
            const targetCountText = formatAnimatedStatNumber(row.count, 1);
            const targetPercentageText = formatAnimatedStatNumber(row.percentage, 1);
            const displayedCount = formatAnimatedStatNumber(row.count, effectiveSasaranProgress);
            const displayedPercentage = formatAnimatedStatNumber(
              row.percentage,
              effectiveSasaranProgress
            );

            return (
              <div key={row.key}>
                <div className="flex justify-between text-[11px] sm:text-xs font-bold text-gray-800 mb-1">
                  <span>{row.label}</span>
                  <span className={`${row.textColorClass} font-extrabold`}>
                    <span className="tabular-nums" aria-label={targetCountText}>
                      {displayedCount}
                    </span>{" "}
                    jiwa (
                    <span className="tabular-nums" aria-label={targetPercentageText}>
                      {displayedPercentage}
                    </span>
                    %)
                  </span>
                </div>
                <div
                  className="w-full bg-gray-100 rounded-full h-1.5 sm:h-2 overflow-hidden"
                  role="progressbar"
                  aria-label={`Persentase ${row.label}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Number(row.percentage.toFixed(1))}
                >
                  <div
                    className={`${row.barColorClass} h-1.5 sm:h-2 rounded-full`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
