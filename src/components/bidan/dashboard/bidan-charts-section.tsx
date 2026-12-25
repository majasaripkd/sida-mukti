'use client';

import { useState, useRef, useCallback } from 'react';
import { TrendingUp, BarChart3, Users } from 'lucide-react';
import type { TrenKehadiranBulanan, KehadiranPerRw } from '@/server/bidan-dashboard';
import { ALL_SASARAN_K2, ALL_SASARAN_K3 } from '@/lib/skrining';
import { revealStyle } from '@/components/ui/stagger';

interface BidanChartsSectionProps {
  trenKehadiran: TrenKehadiranBulanan[];
  kehadiranPerRw: KehadiranPerRw[];
}

interface TooltipData {
  title: string;
  subtitle: string;
  k2Count: number;
  k3Count: number;
  rincianK2: Record<string, number>;
  rincianK3: Record<string, number>;
}

export function BidanChartsSection({
  trenKehadiran,
  kehadiranPerRw
}: Readonly<BidanChartsSectionProps>) {
  // State interaksi hover / tap tooltip (§8.1 & _Global/03.md §4.3)
  const [activeTooltip, setActiveTooltip] = useState<TooltipData | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);
  const [hoveredRwKey, setHoveredRwKey] = useState<string | null>(null);

  const leftCardRef = useRef<HTMLElement>(null);
  const rightCardRef = useRef<HTMLElement>(null);

  // ─── 1. Dimensi & Skala Grafik Kiri (Multi-Line Chart) (§6) ───────────────────
  const svgWidth = 600;
  const svgHeight = 270;
  const padLeft = 44;
  const padRight = 24;
  const padTop = 26;
  const padBottom = 42;
  const chartW = svgWidth - padLeft - padRight;
  const chartH = svgHeight - padTop - padBottom;

  const maxLineVal = Math.max(
    5,
    ...trenKehadiran.map((m) => Math.max(m.k2Count, m.k3Count))
  );

  const getLineX = (index: number) =>
    padLeft + (index / (trenKehadiran.length - 1 || 1)) * chartW;
  const getLineY = (val: number) =>
    padTop + chartH - (val / maxLineVal) * chartH;

  const pointsK2 = trenKehadiran
    .map((m, i) => `${getLineX(i)},${getLineY(m.k2Count)}`)
    .join(' ');
  const pointsK3 = trenKehadiran
    .map((m, i) => `${getLineX(i)},${getLineY(m.k3Count)}`)
    .join(' ');

  // Gradient area fill paths
  const areaK2Path =
    trenKehadiran.length > 0
      ? `M ${getLineX(0)},${padTop + chartH} L ${trenKehadiran
        .map((m, i) => `${getLineX(i)},${getLineY(m.k2Count)}`)
        .join(' L ')} L ${getLineX(trenKehadiran.length - 1)},${padTop + chartH
      } Z`
      : '';

  const areaK3Path =
    trenKehadiran.length > 0
      ? `M ${getLineX(0)},${padTop + chartH} L ${trenKehadiran
        .map((m, i) => `${getLineX(i)},${getLineY(m.k3Count)}`)
        .join(' L ')} L ${getLineX(trenKehadiran.length - 1)},${padTop + chartH
      } Z`
      : '';

  // ─── 2. Dimensi & Skala Grafik Kanan (Grouped Bar Chart) (§7) ─────────────────
  const maxBarVal = Math.max(
    5,
    ...kehadiranPerRw.map((r) => Math.max(r.k2Count, r.k3Count))
  );

  const rwCount = Math.max(1, kehadiranPerRw.length);
  const barSvgWidth = Math.max(svgWidth, padLeft + padRight + rwCount * 76);
  const barChartW = barSvgWidth - padLeft - padRight;
  const rwBandWidth = barChartW / rwCount;
  const barWidth = Math.min(26, Math.max(8, (rwBandWidth - 16) / 2));

  // Handler positioning relative to article container
  const handleMouseMoveLeft = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      if (!leftCardRef.current) return;
      const rect = leftCardRef.current.getBoundingClientRect();
      setTooltipPos({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
      });
    },
    []
  );

  const handleMouseMoveRight = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      if (!rightCardRef.current) return;
      const rect = rightCardRef.current.getBoundingClientRect();
      setTooltipPos({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
      });
    },
    []
  );

  return (
    <section
      aria-label="Area Grafik Utama"
      className="grid grid-cols-1 lg:grid-cols-2 gap-5"
    >
      {/* ─── KARTU GRAFIK KIRI: Tren Kehadiran Tahun Berjalan (Multi-line Chart) (§6 & §8.1) ─── */}
      <article
        ref={leftCardRef}
        style={revealStyle(150)}
        className="op-reveal relative rounded-xl border border-border/80 bg-card p-5 sm:p-6 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:shadow-md"
        onMouseLeave={() => {
          setHoveredMonthIdx(null);
          setActiveTooltip(null);
        }}
      >
        {/* Header Kartu Grafik Kiri */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <TrendingUp size={20} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-foreground tracking-tight">
                {`Tren Kehadiran (Tahun ${new Intl.DateTimeFormat('id-ID', { year: 'numeric' }).format(new Date())})`}
              </h3>
              <p className="text-xs text-muted-foreground">
                Januari–Desember • Kategori Pelayanan K2 & K3
              </p>
            </div>
          </div>

          {/* Legenda Canonical */}
          <div className="flex items-center gap-3 text-xs bg-muted/40 px-3 py-1.5 rounded-md border border-border/50">
            <div className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600 ring-2 ring-emerald-200 dark:ring-emerald-900" />
              <span>Kluster 2 (K2)</span>
            </div>
            <div className="flex items-center gap-1.5 font-medium text-blue-700 dark:text-blue-400">
              <span className="h-2.5 w-2.5 rounded-full bg-blue-600 ring-2 ring-blue-200 dark:ring-blue-900" />
              <span>Kluster 3 (K3)</span>
            </div>
          </div>
        </div>

        {/* SVG Canvas Multi-Line Chart */}
        <div
          className="relative w-full overflow-x-auto"
          onMouseLeave={() => {
            setHoveredMonthIdx(null);
            setActiveTooltip(null);
          }}
        >
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full h-auto min-w-[340px] select-none"
            role="img"
            aria-label="Grafik Multi-line Tren Kehadiran Tahun Berjalan Kategori K2 dan K3"
            onMouseMove={handleMouseMoveLeft}
            onMouseLeave={() => {
              setHoveredMonthIdx(null);
              setActiveTooltip(null);
            }}
          >
            <defs>
              {/* Soft Gradient Hijau Daun Segar (K2) */}
              <linearGradient id="gradient-k2" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#16a34a" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#16a34a" stopOpacity="0.0" />
              </linearGradient>
              {/* Soft Gradient Biru (K3) */}
              <linearGradient id="gradient-k3" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563eb" stopOpacity="0.20" />
                <stop offset="100%" stopColor="#2563eb" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Gridlines & Y-Axis Numeric Labels */}
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = padTop + chartH * (1 - ratio);
              const label = Math.round(maxLineVal * ratio);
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

            {/* Translucent Area Fills */}
            {areaK2Path && (
              <path d={areaK2Path} fill="url(#gradient-k2)" className="transition-all" />
            )}
            {areaK3Path && (
              <path d={areaK3Path} fill="url(#gradient-k3)" className="transition-all" />
            )}

            {/* Active Vertical Guide Line */}
            {hoveredMonthIdx !== null && (
              <line
                x1={getLineX(hoveredMonthIdx)}
                y1={padTop}
                x2={getLineX(hoveredMonthIdx)}
                y2={padTop + chartH}
                stroke="#64748b"
                strokeWidth="1.5"
                strokeDasharray="3 3"
                className="opacity-75"
              />
            )}

            {/* Polyline K2 (Hijau Daun Segar #16a34a) */}
            <polyline
              fill="none"
              stroke="#16a34a"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={pointsK2}
              className="drop-shadow-xs"
            />

            {/* Polyline K3 (Biru #2563eb) */}
            <polyline
              fill="none"
              stroke="#2563eb"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={pointsK3}
              className="drop-shadow-xs"
            />

            {/* Data Points, Interactive Hitbox, and X-Axis Labels */}
            {trenKehadiran.map((m, i) => {
              const cx = getLineX(i);
              const cyK2 = getLineY(m.k2Count);
              const cyK3 = getLineY(m.k3Count);
              const isHovered = hoveredMonthIdx === m.bulanIndex;

              const handleEnterOrClick = () => {
                setHoveredMonthIdx(m.bulanIndex);
                setActiveTooltip({
                  title: `Bulan ${m.bulanNama}`,
                  subtitle: 'Tahun Berjalan (Januari–Desember)',
                  k2Count: m.k2Count,
                  k3Count: m.k3Count,
                  rincianK2: m.rincianK2,
                  rincianK3: m.rincianK3
                });
              };

              return (
                <g key={m.bulanIndex}>
                  {/* Broad hitbox for responsive hover & touch tap (§8.1 & _Global/03.md §4.3) */}
                  <rect
                    x={cx - 18}
                    y={padTop}
                    width="36"
                    height={chartH + padBottom}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={handleEnterOrClick}
                    onClick={handleEnterOrClick}
                    onTouchStart={handleEnterOrClick}
                  />

                  {/* K2 Dot Ring & Center */}
                  {isHovered && (
                    <circle
                      cx={cx}
                      cy={cyK2}
                      r="9"
                      fill="#16a34a"
                      fillOpacity="0.25"
                      className="animate-pulse"
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cyK2}
                    r={isHovered ? 5.5 : 3.8}
                    fill="#16a34a"
                    stroke="#ffffff"
                    strokeWidth="2"
                    className="transition-all duration-200 ease-in-out"
                  />

                  {/* K3 Dot Ring & Center */}
                  {isHovered && (
                    <circle
                      cx={cx}
                      cy={cyK3}
                      r="9"
                      fill="#2563eb"
                      fillOpacity="0.25"
                      className="animate-pulse"
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cyK3}
                    r={isHovered ? 5.5 : 3.8}
                    fill="#2563eb"
                    stroke="#ffffff"
                    strokeWidth="2"
                    className="transition-all duration-200 ease-in-out"
                  />

                  {/* Month Label (X Axis) */}
                  <text
                    x={cx}
                    y={svgHeight - 16}
                    textAnchor="middle"
                    className={`text-[11px] transition-colors ${isHovered
                      ? 'font-bold fill-foreground'
                      : 'fill-muted-foreground'
                      }`}
                  >
                    {m.bulanNama}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Interactive Hover Tooltip untuk Grafik Kiri (§8.1) */}
        {activeTooltip && hoveredMonthIdx !== null && (
          <TooltipDetailView
            tooltip={activeTooltip}
            pos={tooltipPos}
            containerWidth={leftCardRef.current?.offsetWidth ?? 500}
            containerHeight={leftCardRef.current?.offsetHeight ?? 350}
            onClose={() => {
              setHoveredMonthIdx(null);
              setActiveTooltip(null);
            }}
          />
        )}
      </article>

      {/* ─── KARTU GRAFIK KANAN: Kehadiran Berdasarkan RW Bulan Berjalan (Grouped Bar Chart) (§7 & §8.1) ─── */}
      <article
        ref={rightCardRef}
        style={revealStyle(205)}
        className="op-reveal relative rounded-xl border border-border/80 bg-card p-5 sm:p-6 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:shadow-md"
        onMouseLeave={() => {
          setHoveredRwKey(null);
          setActiveTooltip(null);
        }}
      >
        {/* Header Kartu Grafik Kanan */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              <BarChart3 size={20} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-foreground tracking-tight">
                {`Kehadiran per RW (Bulan ${new Intl.DateTimeFormat('id-ID', { month: 'long' }).format(new Date())})`}
              </h3>
              <p className="text-xs text-muted-foreground">
                Diagram Batang Berdampingan K2 & K3 per RW
              </p>
            </div>
          </div>

          {/* Legenda Canonical */}
          <div className="flex items-center gap-3 text-xs bg-muted/40 px-3 py-1.5 rounded-md border border-border/50">
            <div className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
              <span>K2</span>
            </div>
            <div className="flex items-center gap-1.5 font-medium text-blue-700 dark:text-blue-400">
              <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" />
              <span>K3</span>
            </div>
          </div>
        </div>

        {/* SVG Canvas Grouped Bar Chart */}
        <div
          className="relative w-full overflow-x-auto pt-[42px]"
          onMouseLeave={() => {
            setHoveredRwKey(null);
            setActiveTooltip(null);
          }}
        >
          <svg
            viewBox={`0 0 ${barSvgWidth} ${svgHeight}`}
            className="w-full h-auto min-w-[340px] select-none"
            role="img"
            aria-label="Diagram Batang Berdampingan Kehadiran Berdasarkan RW Bulan Berjalan"
            onMouseMove={handleMouseMoveRight}
            onMouseLeave={() => {
              setHoveredRwKey(null);
              setActiveTooltip(null);
            }}
          >
            {/* Gridlines & Y-Axis Numeric Labels */}
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = padTop + chartH * (1 - ratio);
              const label = Math.round(maxBarVal * ratio);
              return (
                <g key={ratio}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={barSvgWidth - padRight}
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

            {/* Grouped Bars per RW */}
            {kehadiranPerRw.map((item, idx) => {
              const bandCenter = padLeft + idx * rwBandWidth + rwBandWidth / 2;
              const barK2X = bandCenter - barWidth - 3;
              const barK3X = bandCenter + 3;

              const heightK2 = (item.k2Count / maxBarVal) * chartH;
              const heightK3 = (item.k3Count / maxBarVal) * chartH;
              const yK2 = padTop + chartH - heightK2;
              const yK3 = padTop + chartH - heightK3;

              const isHovered = hoveredRwKey === item.rw;

              const handleEnterOrClick = () => {
                setHoveredRwKey(item.rw);
                setActiveTooltip({
                  title: `Wilayah: ${item.rw}`,
                  subtitle: '1 Bulan Berjalan (Snapshot saat daftar)',
                  k2Count: item.k2Count,
                  k3Count: item.k3Count,
                  rincianK2: item.rincianK2,
                  rincianK3: item.rincianK3
                });
              };

              return (
                <g
                  key={item.rw}
                  className="cursor-pointer"
                  onMouseEnter={handleEnterOrClick}
                  onClick={handleEnterOrClick}
                  onTouchStart={handleEnterOrClick}
                >
                  {/* Invisible broad hitbox covering entire column height */}
                  <rect
                    x={bandCenter - rwBandWidth / 2}
                    y={padTop}
                    width={rwBandWidth}
                    height={chartH + padBottom}
                    fill="transparent"
                  />

                  {/* Background column highlight on hover/tap */}
                  {isHovered && (
                    <rect
                      x={bandCenter - rwBandWidth / 2 + 4}
                      y={padTop}
                      width={rwBandWidth - 8}
                      height={chartH}
                      rx="8"
                      className="fill-muted/40 transition-colors"
                    />
                  )}

                  {/* Batang K2 (Hijau Daun Segar #16a34a) */}
                  <rect
                    x={barK2X}
                    y={yK2}
                    width={barWidth}
                    height={Math.max(3, heightK2)}
                    rx="4"
                    fill="#16a34a"
                    className={`transition-all duration-300 ease-in-out ${isHovered ? 'filter drop-shadow-sm opacity-95' : 'hover:opacity-90'
                      }`}
                  />

                  {/* Batang K3 (Biru #2563eb) */}
                  <rect
                    x={barK3X}
                    y={yK3}
                    width={barWidth}
                    height={Math.max(3, heightK3)}
                    rx="4"
                    fill="#2563eb"
                    className={`transition-all duration-300 ease-in-out ${isHovered ? 'filter drop-shadow-sm opacity-95' : 'hover:opacity-90'
                      }`}
                  />

                  {/* RW X-Axis Label */}
                  <text
                    x={bandCenter}
                    y={svgHeight - 16}
                    textAnchor="middle"
                    className={`text-[11px] transition-colors ${isHovered
                      ? 'font-bold fill-foreground'
                      : 'fill-muted-foreground'
                      }`}
                  >
                    {item.rw}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Interactive Hover Tooltip untuk Grafik Kanan (§8.1) */}
        {activeTooltip && hoveredRwKey !== null && (
          <TooltipDetailView
            tooltip={activeTooltip}
            pos={tooltipPos}
            containerWidth={rightCardRef.current?.offsetWidth ?? 500}
            containerHeight={rightCardRef.current?.offsetHeight ?? 350}
            onClose={() => {
              setHoveredRwKey(null);
              setActiveTooltip(null);
            }}
          />
        )}
      </article>
    </section>
  );
}

/**
 * Komponen Presentasi Hover Tooltip (§8.1 & _Global/03.md §2.6)
 * Menampilkan rincian jumlah kehadiran untuk SETIAP Sasaran Individu
 * pada periode atau wilayah yang di-hover.
 */
interface TooltipDetailViewProps {
  tooltip: TooltipData;
  pos: { x: number; y: number };
  containerWidth: number;
  containerHeight?: number;
  onClose: () => void;
}

function TooltipDetailView({
  tooltip,
  pos,
  containerWidth,
  containerHeight,
  onClose
}: Readonly<TooltipDetailViewProps>) {
  // Boundary-aware positioning yang kompak: mencegah tooltip menutupi grafik
  const tooltipWidth = 240;
  const tooltipHeight = 205;

  const rawLeft = pos.x + 14;
  const left =
    rawLeft + tooltipWidth > containerWidth - 14
      ? Math.max(10, pos.x - tooltipWidth - 14)
      : Math.max(10, rawLeft);

  const isLowerHalf = containerHeight ? pos.y > containerHeight * 0.5 : pos.y > 150;
  const maxTop = containerHeight ? Math.max(10, containerHeight - tooltipHeight - 10) : 10;
  const top = isLowerHalf
    ? Math.max(10, Math.min(pos.y - tooltipHeight - 10, maxTop))
    : Math.max(10, pos.y + 10);

  const totalKehadiran = tooltip.k2Count + tooltip.k3Count;

  return (
    <div
      role="tooltip"
      className="pointer-events-none select-none absolute z-30 w-60 rounded-xl border border-border/80 bg-popover/95 p-3 shadow-lg backdrop-blur-md text-popover-foreground transition-all duration-150 ease-in-out text-xs"
      style={{ left: `${left}px`, top: `${top}px` }}
    >
      {/* Header Tooltip */}
      <div className="flex items-center justify-between border-b border-border/60 pb-1.5 mb-2">
        <div className="flex items-center gap-1.5">
          <Users size={13} className="text-emerald-600 shrink-0" />
          <h4 className="text-xs font-bold text-foreground">
            {tooltip.title}
          </h4>
        </div>
        <span className="text-[10px] font-semibold text-primary">
          Total: {totalKehadiran} Warga
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup tooltip"
          className="pointer-events-auto text-muted-foreground hover:text-foreground text-[10px] p-0.5 rounded-sm hover:bg-muted/50 transition-colors sm:hidden"
        >
          ✕
        </button>
      </div>

      {/* Ringkasan Total Kehadiran K2 & K3 */}
      <div className="grid grid-cols-2 gap-1.5 mb-2 pb-2 border-b border-border/40 text-[11px]">
        <div className="flex items-center justify-between rounded-md bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-900/40 px-2 py-1">
          <span className="flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
            K2:
          </span>
          <span className="font-bold text-emerald-800 dark:text-emerald-200">
            {tooltip.k2Count} <span className="text-[9px] font-normal text-emerald-600 dark:text-emerald-400">warga</span>
          </span>
        </div>

        <div className="flex items-center justify-between rounded-md bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/60 dark:border-blue-900/40 px-2 py-1">
          <span className="flex items-center gap-1 font-medium text-blue-700 dark:text-blue-300">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
            K3:
          </span>
          <span className="font-bold text-blue-800 dark:text-blue-200">
            {tooltip.k3Count} <span className="text-[9px] font-normal text-blue-600 dark:text-blue-400">warga</span>
          </span>
        </div>
      </div>

      {/* Rincian Jumlah Kehadiran untuk SETIAP Sasaran Individu (§8.1) */}
      <div className="space-y-1.5">
        {/* Kluster 2: 8 Sasaran Individu */}
        <div>
          <div className="flex items-center justify-between text-[10px] font-bold text-emerald-800 dark:text-emerald-300 mb-0.5">
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
              <span>Kluster 2 (8 Sasaran):</span>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
            {ALL_SASARAN_K2.map((sasaran) => {
              const count = tooltip.rincianK2[sasaran] ?? 0;
              const hasData = count > 0;
              return (
                <div
                  key={sasaran}
                  className={`flex items-center justify-between rounded px-1 py-0.5 text-[10px] ${hasData
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 font-semibold text-emerald-900 dark:text-emerald-100'
                    : 'text-muted-foreground/70'
                    }`}
                >
                  <span className="truncate pr-1">{sasaran}</span>
                  <span
                    className={`font-mono ${hasData
                      ? 'text-emerald-700 dark:text-emerald-300 font-bold'
                      : 'text-muted-foreground/60'
                      }`}
                  >
                    {count}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Kluster 3: 2 Sasaran Individu */}
        <div className="pt-1 border-t border-border/30">
          <div className="flex items-center justify-between text-[10px] font-bold text-blue-800 dark:text-blue-300 mb-0.5">
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
              <span>Kluster 3 (2 Sasaran):</span>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
            {ALL_SASARAN_K3.map((sasaran) => {
              const count = tooltip.rincianK3[sasaran] ?? 0;
              const hasData = count > 0;
              return (
                <div
                  key={sasaran}
                  className={`flex items-center justify-between rounded px-1 py-0.5 text-[10px] ${hasData
                    ? 'bg-blue-50 dark:bg-blue-950/50 font-semibold text-blue-900 dark:text-blue-100'
                    : 'text-muted-foreground/70'
                    }`}
                >
                  <span className="truncate pr-1">{sasaran}</span>
                  <span
                    className={`font-mono ${hasData
                      ? 'text-blue-700 dark:text-blue-300 font-bold'
                      : 'text-muted-foreground/60'
                      }`}
                  >
                    {count}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
