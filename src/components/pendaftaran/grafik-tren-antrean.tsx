"use client";

import { useState, useRef, useCallback, useMemo } from "react";
import {
  TrendingUp,
  Calendar,
  Clock,
  Eye,
  EyeOff,
  Filter,
} from "lucide-react";
import type { QueueTrendData, QueueTrendPoint } from "@/types/queue";
import { ALL_SASARAN_K2, ALL_SASARAN_K3 } from "@/lib/skrining";
import { CountUpNumber } from "@/components/ui/count-up-number";
import { revealStyle, skeletonStaggerStyle } from "@/components/ui/stagger";

type TimeframeOption = "hari_ini" | "tujuh_hari" | "tahun_berjalan";
type KategoriFilter = "SEMUA" | "K2" | "K3";

interface GrafikTrenAntreanProps {
  trendData?: QueueTrendData;
  isLoading?: boolean;
}

// ─── Canonical Color Map per Sasaran Individu (_Global/03.md §2.2) ───────────
const SASARAN_COLOR_MAP: Record<string, { stroke: string; fill: string; bg: string; text: string }> = {
  // Kluster 2 (K2)
  Bayi: { stroke: "#16a34a", fill: "#22c55e", bg: "bg-green-50 dark:bg-green-950/40", text: "text-green-700 dark:text-green-300" },
  Balita: { stroke: "#0d9488", fill: "#14b8a6", bg: "bg-teal-50 dark:bg-teal-950/40", text: "text-teal-700 dark:text-teal-300" },
  Apras: { stroke: "#0284c7", fill: "#38bdf8", bg: "bg-sky-50 dark:bg-sky-950/40", text: "text-sky-700 dark:text-sky-300" },
  Anak: { stroke: "#6366f1", fill: "#818cf8", bg: "bg-indigo-50 dark:bg-indigo-950/40", text: "text-indigo-700 dark:text-indigo-300" },
  Remaja: { stroke: "#8b5cf6", fill: "#a78bfa", bg: "bg-purple-50 dark:bg-purple-950/40", text: "text-purple-700 dark:text-purple-300" },
  "Ibu Hamil": { stroke: "#ec4899", fill: "#f472b6", bg: "bg-pink-50 dark:bg-pink-950/40", text: "text-pink-700 dark:text-pink-300" },
  "Ibu Nifas": { stroke: "#d97706", fill: "#f59e0b", bg: "bg-amber-50 dark:bg-amber-950/40", text: "text-amber-700 dark:text-amber-300" },
  "Ibu Menyusui": { stroke: "#e11d48", fill: "#fb7185", bg: "bg-rose-50 dark:bg-rose-950/40", text: "text-rose-700 dark:text-rose-300" },

  // Kluster 3 (K3)
  Dewasa: { stroke: "#2563eb", fill: "#60a5fa", bg: "bg-blue-50 dark:bg-blue-950/40", text: "text-blue-700 dark:text-blue-300" },
  Lansia: { stroke: "#7c3aed", fill: "#a78bfa", bg: "bg-violet-50 dark:bg-violet-950/40", text: "text-violet-700 dark:text-violet-300" },

  // Summary Totals
  "Kluster 2 (Total)": { stroke: "#16a34a", fill: "#22c55e", bg: "bg-green-50 dark:bg-green-950/40", text: "text-green-700 dark:text-green-300" },
  "Kluster 3 (Total)": { stroke: "#2563eb", fill: "#3b82f6", bg: "bg-blue-50 dark:bg-blue-950/40", text: "text-blue-700 dark:text-blue-300" },
};

export function GrafikTrenAntrean({
  trendData,
  isLoading = false,
}: Readonly<GrafikTrenAntreanProps>) {
  const [timeframe, setTimeframe] = useState<TimeframeOption>("hari_ini");
  const [kategoriFilter, setKategoriFilter] = useState<KategoriFilter>("SEMUA");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hiddenLines, setHiddenLines] = useState<Set<string>>(new Set());

  const cardRef = useRef<HTMLElement>(null);

  // 1. Data Points sesuai timeframe
  const points: QueueTrendPoint[] = useMemo(() => {
    if (!trendData) return [];
    if (timeframe === "hari_ini") return trendData.hourlyToday ?? [];
    if (timeframe === "tujuh_hari") return trendData.dailyLast7Days ?? [];
    return trendData.monthlyThisYear ?? [];
  }, [trendData, timeframe]);

  // 2. Daftar Sasaran Individu yang relevan berdasarkan tab kategori (§6.3)
  const activeSasaranList: string[] = useMemo(() => {
    if (kategoriFilter === "K2") {
      return [...ALL_SASARAN_K2];
    }
    if (kategoriFilter === "K3") {
      return [...ALL_SASARAN_K3];
    }
    // "SEMUA" -> Menampilkan Kluster 2 (Total) & Kluster 3 (Total) serta breakdown
    return ["Kluster 2 (Total)", "Kluster 3 (Total)"];
  }, [kategoriFilter]);

  // Toggle visibilitas garis tertentu dari legend
  const toggleLine = useCallback((name: string) => {
    setHiddenLines((prev) => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  }, []);

  // Cek apakah seluruh sasaran aktif saat ini sedang dinonaktifkan
  const isAllHidden = useMemo(() => {
    return (
      activeSasaranList.length > 0 &&
      activeSasaranList.every((name) => hiddenLines.has(name))
    );
  }, [activeSasaranList, hiddenLines]);

  // Toggle master: jika seluruh garis nonaktif -> tampilkan semua; jika aktif -> sembunyikan semua
  const handleToggleAll = useCallback(() => {
    if (isAllHidden) {
      setHiddenLines(new Set());
    } else {
      setHiddenLines(new Set(activeSasaranList));
    }
  }, [isAllHidden, activeSasaranList]);

  // Helper untuk mendapatkan nilai y untuk line tertentu pada point i
  const getLineVal = useCallback((point: QueueTrendPoint, name: string): number => {
    if (name === "Kluster 2 (Total)") return point.k2Total;
    if (name === "Kluster 3 (Total)") return point.k3Total;
    if (point.sasaranK2[name] !== undefined) return point.sasaranK2[name];
    if (point.sasaranK3[name] !== undefined) return point.sasaranK3[name];
    return 0;
  }, []);

  // 3. Dimensi Skala SVG Multi-Line
  const svgWidth = 720;
  const svgHeight = 290;
  const padLeft = 46;
  const padRight = 24;
  const padTop = 32;
  const padBottom = 42;
  const chartW = svgWidth - padLeft - padRight;
  const chartH = svgHeight - padTop - padBottom;

  // Max value calculation
  const maxVal = useMemo(() => {
    if (points.length === 0) return 5;
    let max = 0;
    for (const p of points) {
      if (kategoriFilter === "SEMUA") {
        max = Math.max(max, p.k2Total, p.k3Total, p.total);
      } else if (kategoriFilter === "K2") {
        for (const s of ALL_SASARAN_K2) {
          max = Math.max(max, p.sasaranK2[s] ?? 0);
        }
      } else {
        for (const s of ALL_SASARAN_K3) {
          max = Math.max(max, p.sasaranK3[s] ?? 0);
        }
      }
    }
    return Math.max(5, Math.ceil(max * 1.15));
  }, [points, kategoriFilter]);

  const getLineX = useCallback(
    (index: number) => {
      if (points.length <= 1) return padLeft + chartW / 2;
      return padLeft + (index / (points.length - 1)) * chartW;
    },
    [points.length, padLeft, chartW]
  );

  const getLineY = useCallback(
    (val: number) => {
      return padTop + chartH - (val / maxVal) * chartH;
    },
    [padTop, chartH, maxVal]
  );

  // Mouse move handler for tooltip positioning
  const handleMouseMove = useCallback((e: React.MouseEvent<SVGSVGElement>) => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const clientX = e.clientX - rect.left;
    const clientY = e.clientY - rect.top;

    setTooltipPos({ x: clientX, y: clientY });

    if (points.length === 0) return;
    const svgRect = e.currentTarget.getBoundingClientRect();
    const svgX = ((e.clientX - svgRect.left) / svgRect.width) * svgWidth;

    let closestIdx = 0;
    let minDistance = Infinity;
    for (let i = 0; i < points.length; i++) {
      const ptX = getLineX(i);
      const dist = Math.abs(svgX - ptX);
      if (dist < minDistance) {
        minDistance = dist;
        closestIdx = i;
      }
    }
    setHoveredIdx(closestIdx);
  }, [points.length, svgWidth, getLineX]);

  // 4. Hitung Statistik Ringkas Periode Aktif
  const summary = useMemo(() => {
    let totalQueue = 0;
    let k2Sum = 0;
    let k3Sum = 0;
    const sasaranTotals: Record<string, number> = {};

    let peakLabel = "-";
    let peakCount = 0;

    for (const p of points) {
      totalQueue += p.total;
      k2Sum += p.k2Total;
      k3Sum += p.k3Total;

      if (p.total > peakCount) {
        peakCount = p.total;
        peakLabel = p.label;
      }

      for (const [s, count] of Object.entries(p.sasaranK2)) {
        sasaranTotals[s] = (sasaranTotals[s] ?? 0) + count;
      }
      for (const [s, count] of Object.entries(p.sasaranK3)) {
        sasaranTotals[s] = (sasaranTotals[s] ?? 0) + count;
      }
    }

    let topSasaran = "-";
    let topSasaranCount = 0;
    for (const [s, count] of Object.entries(sasaranTotals)) {
      if (count > topSasaranCount) {
        topSasaranCount = count;
        topSasaran = `${s} (${count})`;
      }
    }

    return {
      totalQueue,
      k2Sum,
      k3Sum,
      topSasaran,
      peakTime: peakCount > 0 ? `${peakLabel} (${peakCount} Warga)` : "-",
    };
  }, [points]);

  const activePoint = hoveredIdx !== null && points[hoveredIdx] ? points[hoveredIdx] : null;

  if (isLoading) {
    return (
      <article
        aria-label="Memuat Grafik Tren Antrean"
        aria-busy="true"
        style={skeletonStaggerStyle(140)}
        className="skeleton-stagger rounded-xl border border-border/80 bg-card p-5 sm:p-6 shadow-xs space-y-5"
      >
        <div className="flex flex-col gap-3 border-b border-border/60 pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl shimmer-soft" />
            <div className="space-y-1.5">
              <div className="h-5 w-44 rounded shimmer-soft" />
              <div className="h-3.5 w-64 rounded shimmer-soft" />
            </div>
          </div>
          <div className="h-9 w-full sm:w-64 rounded-lg shimmer-soft" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-16 rounded-lg shimmer-soft" />
          ))}
        </div>
        <div className="h-56 w-full rounded-xl shimmer-soft" />
      </article>
    );
  }

  return (
    <article
      ref={cardRef}
      id="grafik-tren-antrean-card"
      aria-label="Grafik Tren Antrean Berdasarkan Sasaran Individu"
      style={revealStyle(225)}
      className="op-reveal relative rounded-xl border border-border/80 bg-card p-5 sm:p-6 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:shadow-md"
      onMouseLeave={() => setHoveredIdx(null)}
    >
      {/* ─── Top Header Card: Title, Timeframe Toggle, Category Tabs (§6.1, §6.2, §6.3) ─── */}
      <div className="flex flex-col gap-4 border-b border-border/60 pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3 min-w-0 flex-1 lg:mr-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 shadow-2xs dark:bg-emerald-950/60 dark:text-emerald-400">
            <TrendingUp className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold tracking-tight text-foreground whitespace-nowrap">
                Grafik Tren Antrean
              </h3>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100/80 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200 shrink-0">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Real-Time
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 whitespace-normal lg:whitespace-nowrap">
              Visualisasi tren jumlah antrean dikelompokkan berdasarkan Sasaran Individu (K2 & K3)
            </p>
          </div>
        </div>

        {/* ─── Controls: Timeframe Selector & Category Filter Tabs ─── */}
        <div className="flex w-full flex-col items-stretch sm:w-auto sm:items-end gap-2 shrink-0">
          {/* Timeframe selector */}
          <div
            role="group"
            aria-label="Pilih Skala Waktu Tren"
            className="grid w-full grid-cols-3 gap-1 rounded-lg border border-border bg-muted/40 p-1 font-medium sm:w-[340px]"
          >
            <button
              type="button"
              id="btn-timeframe-hari-ini"
              onClick={() => setTimeframe("hari_ini")}
              className={`h-8 inline-flex items-center justify-center gap-1.5 rounded-md px-2 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-all ${timeframe === "hari_ini"
                ? "bg-background font-semibold text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
                }`}
            >
              <Clock className="h-3.5 w-3.5 shrink-0 stroke-[1.75]" />
              <span>Hari Ini</span>
            </button>
            <button
              type="button"
              id="btn-timeframe-tujuh-hari"
              onClick={() => setTimeframe("tujuh_hari")}
              className={`h-8 inline-flex items-center justify-center gap-1.5 rounded-md px-2 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-all ${timeframe === "tujuh_hari"
                ? "bg-background font-semibold text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
                }`}
            >
              <Calendar className="h-3.5 w-3.5 shrink-0 stroke-[1.75]" />
              <span>7 Hari Terakhir</span>
            </button>
            <button
              type="button"
              id="btn-timeframe-tahun-berjalan"
              onClick={() => setTimeframe("tahun_berjalan")}
              className={`h-8 inline-flex items-center justify-center gap-1.5 rounded-md px-2 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-all ${timeframe === "tahun_berjalan"
                ? "bg-background font-semibold text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
                }`}
            >
              <Calendar className="h-3.5 w-3.5 shrink-0 stroke-[1.75]" />
              <span>Tahun Berjalan</span>
            </button>
          </div>

          {/* Category Tabs Filter (§6.3) */}
          <div
            role="tablist"
            aria-label="Cakupan Kategori Pelayanan Skrining"
            className="grid w-full grid-cols-3 gap-1 rounded-lg border border-border bg-muted/40 p-1 font-medium sm:w-[340px]"
          >
            <button
              type="button"
              role="tab"
              id="tab-kategori-semua"
              aria-selected={kategoriFilter === "SEMUA"}
              onClick={() => setKategoriFilter("SEMUA")}
              className={`h-8 inline-flex items-center justify-center rounded-md px-2 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-all ${kategoriFilter === "SEMUA"
                ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                : "text-muted-foreground hover:text-foreground"
                }`}
            >
              Semua (K2 & K3)
            </button>
            <button
              type="button"
              role="tab"
              id="tab-kategori-k2"
              aria-selected={kategoriFilter === "K2"}
              onClick={() => setKategoriFilter("K2")}
              className={`h-8 inline-flex items-center justify-center rounded-md px-2 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-all ${kategoriFilter === "K2"
                ? "bg-emerald-600 text-white font-semibold shadow-xs"
                : "text-muted-foreground hover:text-foreground"
                }`}
            >
              Kluster 2 (K2)
            </button>
            <button
              type="button"
              role="tab"
              id="tab-kategori-k3"
              aria-selected={kategoriFilter === "K3"}
              onClick={() => setKategoriFilter("K3")}
              className={`h-8 inline-flex items-center justify-center rounded-md px-2 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-all ${kategoriFilter === "K3"
                ? "bg-blue-600 text-white font-semibold shadow-xs"
                : "text-muted-foreground hover:text-foreground"
                }`}
            >
              Kluster 3 (K3)
            </button>
          </div>
        </div>
      </div>

      {/* ─── Summary Metrics Bar ─── */}
      <div className="my-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
          <p className="text-[11px] font-medium text-muted-foreground">Total Antrean Periode</p>
          <p className="mt-0.5 text-lg font-extrabold text-foreground">
            <CountUpNumber target={summary.totalQueue} duration={900} />{" "}
            <span className="text-xs font-normal text-muted-foreground">Warga</span>
          </p>
        </div>
        <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
          <p className="text-[11px] font-medium text-muted-foreground">Skrining K2 (Kluster 2)</p>
          <p className="mt-0.5 text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
            <CountUpNumber target={summary.k2Sum} duration={900} />{" "}
            <span className="text-xs font-normal text-muted-foreground">Warga</span>
          </p>
        </div>
        <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
          <p className="text-[11px] font-medium text-muted-foreground">Skrining K3 (Kluster 3)</p>
          <p className="mt-0.5 text-lg font-extrabold text-blue-600 dark:text-blue-400">
            <CountUpNumber target={summary.k3Sum} duration={900} />{" "}
            <span className="text-xs font-normal text-muted-foreground">Warga</span>
          </p>
        </div>
        <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
          <p className="text-[11px] font-medium text-muted-foreground">Sasaran Terbanyak</p>
          <p className="mt-0.5 text-sm font-bold text-foreground truncate" title={summary.topSasaran}>
            {summary.topSasaran}
          </p>
        </div>
      </div>

      {/* ─── Interactive Multi-Line SVG Canvas (§6.1) ─── */}
      <div
        className="relative w-full overflow-x-auto"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto min-w-[500px] select-none"
          role="img"
          aria-label={`Grafik garis berganda tren jumlah antrean berdasarkan Sasaran Individu untuk ${kategoriFilter === "SEMUA" ? "Kluster 2 dan Kluster 3" : kategoriFilter === "K2" ? "Kluster 2" : "Kluster 3"}`}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            {/* Soft Gradients for area fills */}
            <linearGradient id="grad-k2-total" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#16a34a" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#16a34a" stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id="grad-k3-total" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2563eb" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#2563eb" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontal Gridlines & Y-Axis Numeric Labels */}
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = padTop + chartH * (1 - ratio);
            const label = Math.round(maxVal * ratio);
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={svgWidth - padRight}
                  y2={y}
                  stroke="currentColor"
                  strokeDasharray="3 3"
                  className="text-border/60"
                />
                <text
                  x={padLeft - 10}
                  y={y + 3.5}
                  textAnchor="end"
                  className="text-[10px] font-mono fill-muted-foreground"
                >
                  {label}
                </text>
              </g>
            );
          })}

          {/* X-Axis Tick Labels */}
          {points.map((pt, i) => {
            const x = getLineX(i);
            const isHovered = hoveredIdx === i;
            return (
              <g key={pt.label}>
                <line
                  x1={x}
                  y1={padTop + chartH}
                  x2={x}
                  y2={padTop + chartH + 4}
                  stroke="currentColor"
                  className={isHovered ? "text-primary" : "text-border/80"}
                />
                <text
                  x={x}
                  y={padTop + chartH + 18}
                  textAnchor="middle"
                  className={`text-[11px] transition-colors ${isHovered
                    ? "fill-foreground font-bold"
                    : "fill-muted-foreground font-medium"
                    }`}
                >
                  {pt.label}
                </text>
              </g>
            );
          })}

          {/* Vertical Crosshair on Hover */}
          {hoveredIdx !== null && points[hoveredIdx] ? (
            <line
              x1={getLineX(hoveredIdx)}
              y1={padTop}
              x2={getLineX(hoveredIdx)}
              y2={padTop + chartH}
              stroke="currentColor"
              strokeDasharray="2 2"
              className="text-primary/70"
            />
          ) : null}

          {/* Render Multi-Lines for each active Sasaran Individu (§6.1, §6.2) */}
          {activeSasaranList.map((name) => {
            if (hiddenLines.has(name)) return null;

            const colorConfig = SASARAN_COLOR_MAP[name] ?? {
              stroke: "#64748b",
              fill: "#94a3b8",
              bg: "bg-slate-50",
              text: "text-slate-700",
            };

            const linePoints = points.map((p, i) => {
              const x = getLineX(i);
              const val = getLineVal(p, name);
              const y = getLineY(val);
              return `${x},${y}`;
            });

            const pathData = linePoints.length > 0 ? `M ${linePoints.join(" L ")}` : "";

            // Area fill under curve if total line
            const areaPath =
              (name === "Kluster 2 (Total)" || name === "Kluster 3 (Total)") && points.length > 0
                ? `M ${getLineX(0)},${padTop + chartH} L ${linePoints.join(" L ")} L ${getLineX(points.length - 1)},${padTop + chartH} Z`
                : null;

            return (
              <g key={name} className="transition-opacity duration-200">
                {areaPath ? (
                  <path
                    d={areaPath}
                    fill={name === "Kluster 2 (Total)" ? "url(#grad-k2-total)" : "url(#grad-k3-total)"}
                    pointerEvents="none"
                  />
                ) : null}

                <path
                  d={pathData}
                  fill="none"
                  stroke={colorConfig.stroke}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="transition-all"
                />

                {/* Data point dots */}
                {points.map((p, i) => {
                  const x = getLineX(i);
                  const val = getLineVal(p, name);
                  const y = getLineY(val);
                  const isHovered = hoveredIdx === i;

                  return (
                    <circle
                      key={`${name}-${i}`}
                      cx={x}
                      cy={y}
                      r={isHovered ? 5.5 : 3.5}
                      fill="#ffffff"
                      stroke={colorConfig.stroke}
                      strokeWidth={isHovered ? 3 : 2}
                      className="transition-all duration-150"
                    />
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>

      {/* ─── Floating Interactive Tooltip ─── */}
      {activePoint && hoveredIdx !== null ? (() => {
        const cardWidth = cardRef.current?.offsetWidth ?? 700;
        const tooltipWidth = 260;
        const tooltipHeight = 240;

        const left =
          tooltipPos.x + tooltipWidth + 16 > cardWidth
            ? Math.max(12, tooltipPos.x - tooltipWidth - 16)
            : Math.max(12, tooltipPos.x + 16);

        // Jika kursor berada di area bawah grafik, posisikan tooltip di atas kursor agar tidak menutupi legenda di bawah
        const isNearBottom = tooltipPos.y > 260;
        const top = isNearBottom
          ? Math.max(12, tooltipPos.y - tooltipHeight - 14)
          : Math.max(12, tooltipPos.y + 12);

        return (
          <div
            style={{
              left: `${left}px`,
              top: `${top}px`,
            }}
            className="pointer-events-none select-none absolute z-20 w-64 rounded-xl border border-border/80 bg-background/95 p-3.5 shadow-xl backdrop-blur-md transition-all duration-150 text-xs"
            role="tooltip"
          >
            <div className="flex items-center justify-between border-b border-border/60 pb-2 mb-2">
              <span className="font-bold text-foreground">
                {timeframe === "hari_ini" ? `Pukul ${activePoint.label}` : activePoint.label}
              </span>
              <span className="font-semibold text-primary">
                Total: {activePoint.total} Antrean
              </span>
            </div>

            {/* Kategori Totals */}
            <div className="grid grid-cols-2 gap-2 mb-2.5 pb-2 border-b border-border/40">
              <div className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span>K2: {activePoint.k2Total}</span>
              </div>
              <div className="flex items-center gap-1.5 font-medium text-blue-700 dark:text-blue-400">
                <span className="h-2 w-2 rounded-full bg-blue-500" />
                <span>K3: {activePoint.k3Total}</span>
              </div>
            </div>

            {/* Breakdown per Sasaran Individu (§6.2) */}
            <div className="space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Rincian Sasaran Individu:
              </p>
              <div className="space-y-1">
                {kategoriFilter !== "K3" && (
                  <div className="space-y-0.5">
                    <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">Skrining K2:</p>
                    {ALL_SASARAN_K2.map((s) => {
                      const count = activePoint.sasaranK2[s] ?? 0;
                      if (count === 0 && activePoint.total > 0) return null; // Sembunyikan yg 0 jika ada data lain
                      const color = SASARAN_COLOR_MAP[s]?.stroke ?? "#666";
                      return (
                        <div key={s} className="flex items-center justify-between text-[11px]">
                          <span className="flex items-center gap-1 text-muted-foreground">
                            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
                            {s}
                          </span>
                          <span className="font-semibold text-foreground">{count}</span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {kategoriFilter !== "K2" && (
                  <div className="space-y-0.5 pt-1">
                    <p className="text-[10px] font-bold text-blue-700 dark:text-blue-400">Skrining K3:</p>
                    {ALL_SASARAN_K3.map((s) => {
                      const count = activePoint.sasaranK3[s] ?? 0;
                      if (count === 0 && activePoint.total > 0) return null;
                      const color = SASARAN_COLOR_MAP[s]?.stroke ?? "#666";
                      return (
                        <div key={s} className="flex items-center justify-between text-[11px]">
                          <span className="flex items-center gap-1 text-muted-foreground">
                            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
                            {s}
                          </span>
                          <span className="font-semibold text-foreground">{count}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })() : null}

      {/* ─── Interactive Legend Strip (§6.2 & §6.3) ─── */}
      <div className="relative z-10 mt-4 border-t border-border/60 pt-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground shrink-0">
            <Filter className="h-3.5 w-3.5" />
            <span>Sasaran Individu</span>
          </p>

          <div className="flex flex-wrap items-center gap-2">
            {activeSasaranList.map((name) => {
              const isHidden = hiddenLines.has(name);
              const colorConfig = SASARAN_COLOR_MAP[name] ?? {
                stroke: "#64748b",
                bg: "bg-muted",
                text: "text-muted-foreground",
              };

              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => toggleLine(name)}
                  className={`inline-flex h-7 flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs transition-all ${isHidden
                      ? "border-dashed border-border text-muted-foreground/60 opacity-60 bg-muted/20 hover:opacity-90"
                      : `border-border/80 ${colorConfig.bg} ${colorConfig.text} font-semibold shadow-2xs hover:scale-[1.02]`
                    }`}
                  title={`Klik untuk ${isHidden ? "menampilkan" : "menyembunyikan"} garis ${name}`}
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{
                      backgroundColor: isHidden ? "#94a3b8" : colorConfig.stroke,
                    }}
                  />
                  <span className="whitespace-nowrap">{name}</span>
                </button>
              );
            })}

            <button
              type="button"
              id="btn-toggle-all-lines"
              onClick={handleToggleAll}
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-all ${isAllHidden
                  ? "border-dashed border-border text-muted-foreground/60 opacity-60 bg-muted/20 hover:opacity-100 hover:bg-muted/40"
                  : "border-border/80 bg-background text-muted-foreground hover:text-foreground hover:bg-muted/50 shadow-2xs hover:scale-[1.02]"
                }`}
              title={isAllHidden ? "Tampilkan semua garis" : "Sembunyikan semua garis"}
              aria-label={isAllHidden ? "Tampilkan semua garis" : "Sembunyikan semua garis"}
            >
              {isAllHidden ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
