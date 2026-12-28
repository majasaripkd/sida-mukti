"use client";

import React, {
  useMemo,
  useRef,
  useEffect,
  useLayoutEffect,
  useState,
  useCallback,
} from "react";
import { createPortal } from "react-dom";
import { ClipboardList, Download, Edit, Eye, Lock, Loader2, FolderOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatToDMY } from "@/components/ui/datepicker-dmy";
import { NikSementaraBadge } from "@/components/ui/nik-sementara-badge";
import { Button } from "@/components/ui/button";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";
import {
  extractScreeningFieldValue,
  formatScreeningFieldValue,
  getScreeningFormColumns,
  getScreeningFormMeta,
  type ScreeningTableColumnDef,
} from "@/lib/screening-form-definitions";
import type { HasilSkriningRowItem } from "@/server/hasil-skrining";
import { formatTerakhirDiubah } from "@/lib/petugas-format";

export type HasilSkriningColumnMode = "compact" | "full";

interface HasilSkriningTableProps {
  kategoriForm: string;
  items: HasilSkriningRowItem[];
  total: number;
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  columnMode: HasilSkriningColumnMode;
  onColumnModeChange: (mode: HasilSkriningColumnMode) => void;
  onLoadMore: () => void;
  onViewRow: (row: HasilSkriningRowItem) => void;
  onEditRow: (row: HasilSkriningRowItem) => void;
  onExportRow: (row: HasilSkriningRowItem) => void;
  getExportDisabledReason?: (row: HasilSkriningRowItem) => string | null;
}

/**
 * Mengecek apakah tanggal kunjungan berada pada bulan/tahun sebelum bulan berjalan (WIB).
 */
function isPastPeriodVisit(tanggalIso: string): boolean {
  if (!tanggalIso || !/^\d{4}-\d{2}/.test(tanggalIso)) return false;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const curYear = parseInt(parts.find((p) => p.type === "year")?.value ?? "0", 10);
  const curMonth = parseInt(parts.find((p) => p.type === "month")?.value ?? "0", 10);
  const [yStr, mStr] = tanggalIso.split("-");
  const vYear = parseInt(yStr ?? "0", 10);
  const vMonth = parseInt(mStr ?? "0", 10);
  return vYear < curYear || (vYear === curYear && vMonth < curMonth);
}

type ActionTooltipKey = "view" | "edit" | "export";

interface ActiveActionTooltip {
  rowId: number;
  action: ActionTooltipKey;
  text: string;
  anchorEl: HTMLElement;
  preferBelow: boolean;
}

interface SectionGroupHeader {
  title: string;
  span: number;
}

function getColumnWidthClass(col: ScreeningTableColumnDef): string {
  if (col.type === "textarea") {
    return "min-w-[260px] max-w-[380px]";
  }
  const len = col.label.length;
  if (len > 45) {
    return "min-w-[180px] max-w-[280px]";
  }
  if (len > 20) {
    return "min-w-[140px] max-w-[260px]";
  }
  return "min-w-[100px] max-w-[240px]";
}

export function HasilSkriningTable({
  kategoriForm,
  items,
  total,
  isLoading,
  isLoadingMore,
  hasMore,
  columnMode,
  onColumnModeChange,
  onLoadMore,
  onViewRow,
  onEditRow,
  onExportRow,
  getExportDisabledReason,
}: HasilSkriningTableProps) {
  const meta = getScreeningFormMeta(kategoriForm);
  const hasTbcIndicator = meta?.hasTbcIndicator ?? false;
  const sentinelRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const [activeTooltip, setActiveTooltip] = useState<ActiveActionTooltip | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ top: number; left: number } | null>(null);
  const [selectedRowId, setSelectedRowId] = useState<number | null>(null);

  const handleToggleRowHighlight = useCallback((rowId: number) => {
    setSelectedRowId((prev) => (prev === rowId ? null : rowId));
  }, []);

  // Reset baris yang ter-highlight ketika form skrining berganti
  useEffect(() => {
    setSelectedRowId(null);
  }, [kategoriForm]);

  // Reset baris yang ter-highlight bila baris tersebut sudah tidak ada pada daftar terbaru
  useEffect(() => {
    if (
      selectedRowId !== null &&
      !items.some((r) => r.hasilSkriningId === selectedRowId)
    ) {
      setSelectedRowId(null);
    }
  }, [items, selectedRowId]);

  const hideTooltip = useCallback(() => {
    setActiveTooltip(null);
    setTooltipPos(null);
  }, []);

  const hideTooltipForAction = useCallback((rowId: number, action: ActionTooltipKey) => {
    setActiveTooltip((prev) => {
      if (prev?.rowId !== rowId || prev?.action !== action) return prev;
      setTooltipPos(null);
      return null;
    });
  }, []);

  const showTooltip = useCallback(
    (
      rowId: number,
      action: ActionTooltipKey,
      text: string,
      anchorEl: HTMLElement,
      preferBelow: boolean,
    ) => {
      setActiveTooltip((prev) => {
        if (
          prev &&
          prev.rowId === rowId &&
          prev.action === action &&
          prev.text === text &&
          prev.anchorEl === anchorEl &&
          prev.preferBelow === preferBelow
        ) {
          return prev;
        }
        setTooltipPos(null);
        return { rowId, action, text, anchorEl, preferBelow };
      });
    },
    [],
  );

  // Tutup tooltip saat scroll (termasuk scroll di dalam tabel), resize, atau Escape
  useEffect(() => {
    if (!activeTooltip) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") hideTooltip();
    };
    window.addEventListener("scroll", hideTooltip, true);
    window.addEventListener("resize", hideTooltip);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("scroll", hideTooltip, true);
      window.removeEventListener("resize", hideTooltip);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeTooltip, hideTooltip]);

  // Tutup tooltip bila barisnya sudah tidak ada pada daftar terbaru
  useEffect(() => {
    if (activeTooltip && !items.some((r) => r.hasilSkriningId === activeTooltip.rowId)) {
      hideTooltip();
    }
  }, [items, activeTooltip, hideTooltip]);

  // Hitung posisi tooltip di lapisan paling atas (portal) agar tidak keluar dari batas layar
  useLayoutEffect(() => {
    if (!activeTooltip || !tooltipRef.current) return;
    const anchorRect = activeTooltip.anchorEl.getBoundingClientRect();
    const tooltipRect = tooltipRef.current.getBoundingClientRect();
    const padding = 8;
    const gap = 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = anchorRect.right - tooltipRect.width;
    if (left + tooltipRect.width > vw - padding) {
      left = vw - tooltipRect.width - padding;
    }
    if (left < padding) {
      left = padding;
    }

    const spaceAbove = anchorRect.top - padding - gap;
    const spaceBelow = vh - anchorRect.bottom - padding - gap;
    const fitsAbove = spaceAbove >= tooltipRect.height;
    const fitsBelow = spaceBelow >= tooltipRect.height;

    const placeBelow = activeTooltip.preferBelow
      ? fitsBelow || !fitsAbove
      : !fitsAbove && fitsBelow;

    let top = placeBelow
      ? anchorRect.bottom + gap
      : anchorRect.top - tooltipRect.height - gap;

    if (top + tooltipRect.height > vh - padding) {
      top = vh - tooltipRect.height - padding;
    }
    if (top < padding) {
      top = padding;
    }

    setTooltipPos({ top, left });
  }, [activeTooltip]);

  const visibleColumns: ScreeningTableColumnDef[] = useMemo(() => {
    const allCols = getScreeningFormColumns(kategoriForm);
    if (columnMode === "compact") {
      const compact = allCols.filter((c) => c.isCompact);
      return compact.length > 0 ? compact : allCols.slice(0, 8);
    }
    return allCols;
  }, [kategoriForm, columnMode]);

  const sectionGroups: SectionGroupHeader[] = useMemo(() => {
    const groups: SectionGroupHeader[] = [];
    for (const col of visibleColumns) {
      const title = col.sectionTitle || col.sectionBadge;
      const last = groups[groups.length - 1];
      if (last && last.title === title) {
        last.span += 1;
      } else {
        groups.push({ title, span: 1 });
      }
    }
    return groups;
  }, [visibleColumns]);

  // Infinite scroll otomatis saat pengguna menggulir ke bawah
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || isLoading || isLoadingMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onLoadMore();
        }
      },
      { rootMargin: "120px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, isLoading, isLoadingMore, onLoadMore]);

  const contextColSpan = hasTbcIndicator ? 8 : 7;

  return (
    <div
      style={revealStyle(OP_REVEAL_DELAY.content)}
      className="op-reveal rounded-2xl border border-gray-100/90 bg-white shadow-sm overflow-hidden"
    >
      {/* ── Toolbar Atas Tabel ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-green-600 shrink-0" />
            <h2 className="text-sm font-semibold text-gray-900">
              Pratinjau {kategoriForm}
            </h2>
          </div>
          <span className="text-xs font-medium text-gray-500">
            ({total} kunjungan)
          </span>

          <div
            className="inline-flex rounded-lg border border-gray-200 bg-gray-100 p-0.5 text-xs"
            role="group"
            aria-label="Mode kolom tabel hasil skrining"
          >
            <button
              type="button"
              id="btn-kolom-ringkas"
              onClick={() => onColumnModeChange("compact")}
              className={cn(
                "px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap",
                columnMode === "compact"
                  ? "bg-white text-gray-900 shadow-sm"
                  : "text-gray-600 hover:text-gray-900",
              )}
            >
              Ringkas
            </button>
            <button
              type="button"
              id="btn-kolom-lengkap"
              onClick={() => onColumnModeChange("full")}
              className={cn(
                "px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap",
                columnMode === "full"
                  ? "bg-white text-gray-900 shadow-sm"
                  : "text-gray-600 hover:text-gray-900",
              )}
            >
              Lengkap (Semua Kolom)
            </button>
          </div>
        </div>

        {/* Legenda Warna (selaras dengan ImportWargaModal) */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500 border border-red-600 inline-block" />
            Dirujuk
          </span>
          {hasTbcIndicator && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400 border border-amber-500 inline-block" />
              Gejala TBC ≥ 2
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 border border-emerald-600 inline-block" />
            Normal
          </span>
          <span className="inline font-medium text-gray-600 whitespace-nowrap">
            ← Geser kanan/kiri →
          </span>
        </div>
      </div>

      {/* ── Isi Tabel Horizontal + Sticky Header Atas ── */}
      {isLoading && items.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-green-600 mb-2" />
          <p className="text-xs text-gray-500">
            Memuat data {kategoriForm}...
          </p>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-50 text-gray-400 mb-3">
            <FolderOpen className="h-6 w-6 stroke-[1.5]" />
          </div>
          <p className="text-sm font-semibold text-gray-800">
            Belum ada hasil skrining ditemukan
          </p>
          <p className="text-xs text-gray-400 mt-1 max-w-sm">
            Coba ubah pilihan bulan, tahun, wilayah RW, tindak lanjut, atau kata kunci pencarian.
          </p>
        </div>
      ) : (
        <div className="relative overflow-x-auto max-h-[540px] overflow-y-auto">
          <table className="w-full text-left text-xs border-collapse">
            {/* Header 2 Baris Sticky Atas */}
            <thead className="sticky top-0 z-30">
              {/* Tier 1: Pengelompokan Section */}
              <tr className="text-[10px] font-bold uppercase tracking-wider text-gray-700">
                <th
                  rowSpan={2}
                  className="bg-gray-100 border-b border-r border-gray-200 px-2.5 py-2.5 text-center w-12 min-w-[48px]"
                >
                  No
                </th>
                <th
                  rowSpan={2}
                  className="bg-gray-100 border-b border-r border-gray-200 px-3 py-2.5 min-w-[200px]"
                >
                  Nama Warga / NIK
                </th>
                <th
                  colSpan={contextColSpan}
                  className="bg-gray-100 border-b border-r border-gray-200 px-3 py-1.5 text-center whitespace-nowrap"
                >
                  Konteks Kunjungan &amp; Status
                </th>
                {sectionGroups.map((group, idx) => (
                  <th
                    key={`${group.title}-${idx}`}
                    colSpan={group.span}
                    className="bg-green-100/90 text-green-900 border-b border-r border-green-200/80 px-3 py-1.5 text-center whitespace-nowrap"
                  >
                    {group.title}
                  </th>
                ))}
                <th
                  rowSpan={2}
                  className="bg-gray-100 border-b border-l border-gray-200 px-3 py-2.5 text-center min-w-[136px]"
                >
                  Aksi
                </th>
              </tr>

              {/* Tier 2: Nama Parameter (Teks pertanyaan penuh) */}
              <tr className="text-[11px] font-semibold text-gray-700 bg-gray-50">
                <th className="bg-gray-50 border-b border-r border-gray-200 px-3 py-2 whitespace-nowrap text-center">
                  Tgl Kunjungan
                </th>
                <th className="bg-gray-50 border-b border-r border-gray-200 px-3 py-2 whitespace-nowrap text-center">
                  RT/RW
                </th>
                <th className="bg-gray-50 border-b border-r border-gray-200 px-3 py-2 whitespace-nowrap text-center">
                  Sasaran
                </th>
                <th className="bg-gray-50 border-b border-r border-gray-200 px-3 py-2 whitespace-nowrap text-center">
                  Rujukan
                </th>
                {hasTbcIndicator && (
                  <th className="bg-gray-50 border-b border-r border-gray-200 px-3 py-2 whitespace-nowrap text-center">
                    TBC
                  </th>
                )}
                <th className="bg-gray-50 border-b border-r border-gray-200 px-3 py-2 whitespace-nowrap text-center">
                  Petugas Pendaftaran
                </th>
                <th className="bg-gray-50 border-b border-r border-gray-200 px-3 py-2 whitespace-nowrap text-center">
                  Kader Pencatat
                </th>
                <th className="bg-gray-50 border-b border-r border-gray-200 px-3 py-2 whitespace-nowrap text-center min-w-[180px]">
                  Terakhir Diubah Oleh
                </th>
                {visibleColumns.map((col) => (
                  <th
                    key={col.key}
                    className={cn(
                      "bg-emerald-50/90 border-b border-r border-gray-200 px-3 py-2.5 whitespace-normal break-words align-middle text-center leading-snug text-gray-800",
                      getColumnWidthClass(col),
                    )}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-200">
              {items.map((row, idx) => {
                const isRujuk = row.kesimpulanRujukan;
                const isTbc = row.indikatorTbcPositif;
                const isLockedPast = isPastPeriodVisit(row.tanggalKunjungan);
                const isSelected = selectedRowId === row.hasilSkriningId;
                const rowBg = isRujuk
                  ? isSelected
                    ? "bg-rose-100 hover:bg-rose-100"
                    : "bg-rose-50/60 hover:bg-rose-100/70"
                  : isTbc
                    ? isSelected
                      ? "bg-amber-100 hover:bg-amber-100"
                      : "bg-amber-50/60 hover:bg-amber-100/70"
                    : isSelected
                      ? "bg-green-100/80 hover:bg-green-100/80"
                      : "bg-white hover:bg-green-50/60";

                return (
                  <tr
                    key={row.hasilSkriningId}
                    onClick={() => handleToggleRowHighlight(row.hasilSkriningId)}
                    data-row-selected={isSelected ? "true" : undefined}
                    className={cn("cursor-pointer transition-colors", rowBg)}
                  >
                    {/* No */}
                    <td className="border-r border-gray-200 px-2.5 py-2.5 text-center font-medium text-gray-500 tabular-nums">
                      {idx + 1}
                    </td>

                    {/* Nama Warga & NIK */}
                    <td className="border-r border-gray-200 px-3 py-2.5">
                      <div className="font-semibold text-gray-900 whitespace-nowrap">
                        {row.warga.nama}
                      </div>
                      <div className="flex items-center gap-1 mt-0.5 whitespace-nowrap">
                        <span className="font-mono text-[11px] text-gray-500">
                          {row.warga.nik}
                        </span>
                        {row.warga.is_nik_sementara && <NikSementaraBadge />}
                      </div>
                    </td>

                    {/* Tgl Kunjungan */}
                    <td className="border-r border-gray-200 px-3 py-2.5 text-center whitespace-nowrap tabular-nums">
                      <span className="font-medium text-gray-800">
                        {formatToDMY(row.tanggalKunjungan)}
                      </span>
                      {isLockedPast && (
                        <span
                          title="Periode bulan lalu — edit terkunci"
                          className="ml-1 inline-flex items-center text-amber-600 align-middle"
                        >
                          <Lock className="h-3 w-3" />
                        </span>
                      )}
                    </td>

                    {/* RT/RW */}
                    <td className="border-r border-gray-200 px-3 py-2.5 text-center font-mono text-[11px] text-gray-700 whitespace-nowrap">
                      {row.warga.rt_rw}
                    </td>

                    {/* Sasaran Saat Daftar */}
                    <td className="border-r border-gray-200 px-3 py-2.5 text-center whitespace-nowrap">
                      <span className="inline-flex items-center rounded-md bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-700">
                        {row.sasaranSaatDaftar ?? row.warga.sasaran_individu}
                      </span>
                    </td>

                    {/* Badge Rujukan */}
                    <td className="border-r border-gray-200 px-3 py-2.5 text-center whitespace-nowrap">
                      {isRujuk ? (
                        <span className="inline-flex items-center rounded-md border border-red-200 bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                          Dirujuk
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          Tidak
                        </span>
                      )}
                    </td>

                    {/* Badge TBC (khusus form yang memiliki indikator TBC) */}
                    {hasTbcIndicator && (
                      <td className="border-r border-gray-200 px-3 py-2.5 text-center whitespace-nowrap">
                        {isTbc ? (
                          <span className="inline-flex items-center rounded-md border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                            Positif (≥ 2)
                          </span>
                        ) : (
                          <span className="text-[11px] text-gray-500">Negatif</span>
                        )}
                      </td>
                    )}

                    {/* Petugas Pendaftaran */}
                    <td className="border-r border-gray-200 px-3 py-2.5 text-center whitespace-nowrap text-gray-700">
                      {row.petugasPendaftaranNama || "-"}
                    </td>

                    {/* Kader Pencatat */}
                    <td className="border-r border-gray-200 px-3 py-2.5 text-center whitespace-nowrap text-gray-700">
                      {row.pencatatNamaSnapshot || "-"}
                    </td>

                    {/* Terakhir Diubah Oleh */}
                    <td className="border-r border-gray-200 px-3 py-2.5 text-center whitespace-nowrap text-[11px] text-gray-700">
                      {formatTerakhirDiubah(
                        row.pengeditNamaSnapshot,
                        row.pengeditModul,
                        row.diperbaruiPada,
                      ) || "-"}
                    </td>

                    {/* Sel Parameter Jawaban Skrining */}
                    {visibleColumns.map((col) => {
                      const raw = extractScreeningFieldValue(row.payloadJawaban, col);
                      const formatted = formatScreeningFieldValue(raw, col);
                      const isTextarea = col.type === "textarea";
                      const isLongValue = !isTextarea && formatted.length > 28;
                      const isCriticalRujuk =
                        (col.key === "rujuk" && formatted === "Ya") ||
                        (col.key === "q15" && (raw === 1 || String(raw) === "1" || formatted.startsWith("Ya")));
                      const isWarnTbc =
                        (col.key.includes("batuk_terus") ||
                          col.key.includes("demam_lebih") ||
                          col.key.includes("bb_tidak_naik") ||
                          col.key.includes("kontak_erat")) &&
                        formatted === "Ya";

                      return (
                        <td
                          key={col.key}
                          className={cn(
                            "border-r border-gray-200 px-3 py-2.5 align-middle",
                            getColumnWidthClass(col),
                            isTextarea
                              ? "text-left whitespace-normal break-words"
                              : isLongValue
                                ? "text-center whitespace-normal break-words"
                                : "text-center whitespace-nowrap",
                            isCriticalRujuk && "bg-red-100 font-semibold text-red-900",
                            !isCriticalRujuk && isWarnTbc && "bg-amber-100 font-semibold text-amber-900",
                            !isCriticalRujuk && !isWarnTbc && "text-gray-800",
                          )}
                        >
                          <span
                            className={cn(
                              isTextarea && "whitespace-pre-line break-words leading-normal",
                              isLongValue && "break-words leading-snug",
                            )}
                          >
                            {formatted}
                          </span>
                        </td>
                      );
                    })}

                    {/* Kolom Aksi Kanan */}
                    <td className="border-l border-gray-200 px-2.5 py-2.5 text-center">
                      {(() => {
                        const disabledReason = getExportDisabledReason?.(row) ?? null;
                        const isExportDisabled = Boolean(disabledReason);
                        const viewTooltipText = "Lihat Rincian Skrining";
                        const editTooltipText = isLockedPast
                          ? "Lihat (Edit terkunci — periode bulan lalu)"
                          : "Edit Hasil Skrining";
                        const exportTooltipText = disabledReason || "Ekspor Form Individu";
                        const viewTooltipId = `action-tooltip-${row.hasilSkriningId}-view`;
                        const editTooltipId = `action-tooltip-${row.hasilSkriningId}-edit`;
                        const exportTooltipId = `action-tooltip-${row.hasilSkriningId}-export`;
                        const isViewTooltipActive =
                          activeTooltip?.rowId === row.hasilSkriningId &&
                          activeTooltip?.action === "view";
                        const isEditTooltipActive =
                          activeTooltip?.rowId === row.hasilSkriningId &&
                          activeTooltip?.action === "edit";
                        const isExportTooltipActive =
                          activeTooltip?.rowId === row.hasilSkriningId &&
                          activeTooltip?.action === "export";

                        return (
                          <div
                            className="inline-flex items-center justify-center gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div
                              className="relative inline-flex"
                              onMouseEnter={(e) =>
                                showTooltip(
                                  row.hasilSkriningId,
                                  "view",
                                  viewTooltipText,
                                  e.currentTarget,
                                  idx === 0,
                                )
                              }
                              onMouseLeave={() =>
                                hideTooltipForAction(row.hasilSkriningId, "view")
                              }
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  hideTooltip();
                                  onViewRow(row);
                                }}
                                onFocus={(e) => {
                                  const anchor = e.currentTarget.parentElement ?? e.currentTarget;
                                  showTooltip(
                                    row.hasilSkriningId,
                                    "view",
                                    viewTooltipText,
                                    anchor,
                                    idx === 0,
                                  );
                                }}
                                onBlur={() =>
                                  hideTooltipForAction(row.hasilSkriningId, "view")
                                }
                                aria-describedby={isViewTooltipActive ? viewTooltipId : undefined}
                                aria-label={`Lihat rincian skrining ${row.warga.nama}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 hover:border-green-400 hover:bg-green-50 hover:text-green-700 transition-colors"
                              >
                                <Eye className="h-4 w-4" />
                              </button>
                            </div>
                            <div
                              className="relative inline-flex"
                              onMouseEnter={(e) =>
                                showTooltip(
                                  row.hasilSkriningId,
                                  "edit",
                                  editTooltipText,
                                  e.currentTarget,
                                  idx === 0,
                                )
                              }
                              onMouseLeave={() =>
                                hideTooltipForAction(row.hasilSkriningId, "edit")
                              }
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  hideTooltip();
                                  onEditRow(row);
                                }}
                                onFocus={(e) => {
                                  const anchor = e.currentTarget.parentElement ?? e.currentTarget;
                                  showTooltip(
                                    row.hasilSkriningId,
                                    "edit",
                                    editTooltipText,
                                    anchor,
                                    idx === 0,
                                  );
                                }}
                                onBlur={() =>
                                  hideTooltipForAction(row.hasilSkriningId, "edit")
                                }
                                aria-describedby={isEditTooltipActive ? editTooltipId : undefined}
                                aria-label={
                                  isLockedPast
                                    ? `Lihat hasil skrining ${row.warga.nama} (edit terkunci — periode bulan lalu)`
                                    : `Edit hasil skrining ${row.warga.nama}`
                                }
                                className={cn(
                                  "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white transition-colors",
                                  isLockedPast
                                    ? "text-amber-600 hover:border-amber-300 hover:bg-amber-50"
                                    : "text-gray-600 hover:border-green-400 hover:bg-green-50 hover:text-green-700",
                                )}
                              >
                                {isLockedPast ? (
                                  <Lock className="h-3.5 w-3.5" />
                                ) : (
                                  <Edit className="h-4 w-4" />
                                )}
                              </button>
                            </div>
                            <div
                              className="relative inline-flex"
                              onMouseEnter={(e) =>
                                showTooltip(
                                  row.hasilSkriningId,
                                  "export",
                                  exportTooltipText,
                                  e.currentTarget,
                                  idx === 0,
                                )
                              }
                              onMouseLeave={() =>
                                hideTooltipForAction(row.hasilSkriningId, "export")
                              }
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  hideTooltip();
                                  if (!isExportDisabled) onExportRow(row);
                                }}
                                onFocus={(e) => {
                                  const anchor = e.currentTarget.parentElement ?? e.currentTarget;
                                  showTooltip(
                                    row.hasilSkriningId,
                                    "export",
                                    exportTooltipText,
                                    anchor,
                                    idx === 0,
                                  );
                                }}
                                onBlur={() =>
                                  hideTooltipForAction(row.hasilSkriningId, "export")
                                }
                                disabled={isExportDisabled}
                                aria-describedby={isExportTooltipActive ? exportTooltipId : undefined}
                                aria-label={
                                  disabledReason
                                    ? `Ekspor Form Individu ${row.warga.nama} nonaktif: ${disabledReason}`
                                    : `Ekspor Form Individu untuk ${row.warga.nama}`
                                }
                                className={cn(
                                  "inline-flex h-8 w-8 items-center justify-center rounded-lg border bg-white transition-colors",
                                  disabledReason
                                    ? "border-gray-200 text-gray-300 cursor-not-allowed opacity-60"
                                    : "border-gray-200 text-emerald-700 hover:border-green-400 hover:bg-green-50 hover:text-green-800",
                                )}
                              >
                                <Download className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div ref={sentinelRef} className="h-1" aria-hidden="true" />
        </div>
      )}

      {/* ── Footer Paginasi / Pemuatan Bertahap ── */}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-gray-100 bg-gray-50/70 px-4 py-3 text-xs text-gray-600">
          <span>
            Menampilkan <strong>{items.length}</strong> dari <strong>{total}</strong> kunjungan
          </span>

          <div className="flex items-center gap-2">
            {isLoadingMore && (
              <span className="inline-flex items-center gap-1.5 text-gray-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-green-600" />
                Memuat...
              </span>
            )}
            {hasMore && !isLoadingMore && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onLoadMore}
                className="h-8 px-3 text-xs"
              >
                Muat lebih banyak
              </Button>
            )}
          </div>
        </div>
      )}

      {activeTooltip &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={tooltipRef}
            id={`action-tooltip-${activeTooltip.rowId}-${activeTooltip.action}`}
            role="tooltip"
            style={{
              top: tooltipPos ? `${tooltipPos.top}px` : "0px",
              left: tooltipPos ? `${tooltipPos.left}px` : "0px",
              visibility: tooltipPos ? "visible" : "hidden",
            }}
            className="pointer-events-none fixed z-[100] w-max max-w-[240px] rounded-md bg-gray-900 px-2.5 py-1.5 text-[11px] font-medium leading-snug text-white shadow-lg whitespace-normal text-left"
          >
            {activeTooltip.text}
          </div>,
          document.body,
        )}
    </div>
  );
}
