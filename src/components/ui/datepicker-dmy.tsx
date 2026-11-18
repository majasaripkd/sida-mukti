"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DatepickerDMYProps {
  id?: string;
  name?: string;
  value?: string; // Format canonical database: "YYYY-MM-DD"
  onChange: (newValue: string) => void; // Emits "YYYY-MM-DD" or ""
  min?: string; // Format "YYYY-MM-DD"
  max?: string; // Format "YYYY-MM-DD"
  placeholder?: string;
  disabled?: boolean;
  hasError?: boolean;
  className?: string;
  triggerClassName?: string;
  ariaLabel?: string;
  align?: "left" | "right";
  centered?: boolean;
}

const NAMA_BULAN = [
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

const NAMA_HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

/**
 * Mendapatkan tanggal hari ini dalam timezone Asia/Jakarta (WIB)
 */
function getTodayJakarta(): { year: number; month: number; day: number; dateStr: string } {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const dateStr = formatter.format(now); // "YYYY-MM-DD"
  const parts = dateStr.split("-");
  const y = Number(parts[0]) || now.getFullYear();
  const m = Number(parts[1]) || now.getMonth() + 1;
  const d = Number(parts[2]) || now.getDate();
  return { year: y, month: m, day: d, dateStr };
}

/**
 * Format string "YYYY-MM-DD" menjadi "DD/MM/YYYY" (tanggal/bulan/tahun)
 */
export function formatToDMY(dateStr?: string | null): string {
  if (!dateStr || dateStr.trim() === "") return "";
  const parts = dateStr.trim().split("-");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return dateStr;
  const [y, m, d] = parts;
  return `${d.padStart(2, "0")}/${m.padStart(2, "0")}/${y}`;
}

/**
 * DatepickerDMY — Komponen Datepicker dengan format resmi tampilan tanggal/bulan/tahun (DD/MM/YYYY)
 *
 * Sesuai Dokumen Spesifik Kluster 2 (§3.5):
 * "Filter tanggal menggunakan Datepicker dengan format: tanggal/bulan/tahun.
 *  Nilai filter berasal dari tanggal yang diekstrak dari field database waktu_selesai.
 *  Label UI: 'Tanggal Selesai Skrining', nama canonical backend: 'waktu_selesai'."
 */
export function DatepickerDMY({
  id,
  name,
  value = "",
  onChange,
  min,
  max,
  placeholder = "HH/BB/TTTT",
  disabled = false,
  hasError = false,
  className,
  triggerClassName,
  ariaLabel = "Pilih tanggal (tanggal/bulan/tahun)",
  align = "left",
  centered = false,
}: DatepickerDMYProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Parse current value for calendar view
  const today = getTodayJakarta();
  let initialYear = today.year;
  let initialMonth = today.month; // 1-indexed (1 - 12)
  let initialDay = today.day;

  if (value && value.includes("-")) {
    const parts = value.split("-");
    if (parts.length === 3) {
      const y = Number(parts[0]);
      const m = Number(parts[1]);
      const d = Number(parts[2]);
      if (!isNaN(y) && !isNaN(m) && y > 0 && m >= 1 && m <= 12) {
        initialYear = y;
        initialMonth = m;
      }
      if (!isNaN(d) && d >= 1 && d <= 31) {
        initialDay = d;
      }
    }
  }

  const [viewYear, setViewYear] = useState(initialYear);
  const [viewMonth, setViewMonth] = useState(initialMonth);
  const [selectedDay, setSelectedDay] = useState<number>(initialDay);

  // Sync view when value changes
  useEffect(() => {
    if (value && value.includes("-")) {
      const parts = value.split("-");
      if (parts.length === 3) {
        const y = Number(parts[0]);
        const m = Number(parts[1]);
        const d = Number(parts[2]);
        if (!isNaN(y) && !isNaN(m) && y > 0 && m >= 1 && m <= 12) {
          setViewYear(y);
          setViewMonth(m);
        }
        if (!isNaN(d) && d >= 1 && d <= 31) {
          setSelectedDay(d);
        }
      }
    }
  }, [value]);

  const [effectiveAlign, setEffectiveAlign] = useState<"left" | "right">(align);

  useEffect(() => {
    if (align === "right") {
      setEffectiveAlign("right");
      return;
    }
    if (isOpen && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const parent =
        containerRef.current.closest("[role='dialog'], .overflow-y-auto") ||
        containerRef.current.parentElement;
      const parentRight = parent ? parent.getBoundingClientRect().right : window.innerWidth;
      // Lebar kalender w-72 adalah 288px. Jika align=left akan meluap melewati batas kanan parent, gunakan right-0
      if (rect.left + 288 > parentRight - 8) {
        setEffectiveAlign("right");
      } else {
        setEffectiveAlign("left");
      }
    } else {
      setEffectiveAlign(align);
    }
  }, [isOpen, align]);

  // Close popover when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  const handleConfirm = useCallback(
    (e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      const daysInCurrentMonth = new Date(viewYear, viewMonth, 0).getDate();
      const dayToUse = Math.min(selectedDay || today.day, daysInCurrentMonth);
      const yStr = String(viewYear);
      const mStr = String(viewMonth).padStart(2, "0");
      const dStr = String(dayToUse).padStart(2, "0");
      const isoDate = `${yStr}-${mStr}-${dStr}`;
      if (min && isoDate < min) return;
      if (max && isoDate > max) return;
      onChange(isoDate);
      setIsOpen(false);
    },
    [viewYear, viewMonth, selectedDay, today.day, min, max, onChange]
  );

  // Close on Escape key, confirm on Enter key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.key === "Escape") {
        setIsOpen(false);
      } else if (e.key === "Enter") {
        const target = e.target as HTMLElement;
        if (target && (target.tagName === "SELECT" || target.tagName === "BUTTON")) {
          return;
        }
        e.preventDefault();
        handleConfirm();
      }
    };
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, handleConfirm]);

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((prev) => prev - 1);
    } else {
      setViewMonth((prev) => prev - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((prev) => prev + 1);
    } else {
      setViewMonth((prev) => prev + 1);
    }
  };

  // Calendar calculations
  // First day of month (0 = Sun, 1 = Mon, ..., 6 = Sat)
  const firstDayOfMonth = new Date(viewYear, viewMonth - 1, 1).getDay();
  // Total days in month
  const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();

  const handleSelectDay = (day: number) => {
    const yStr = String(viewYear);
    const mStr = String(viewMonth).padStart(2, "0");
    const dStr = String(day).padStart(2, "0");
    const isoDate = `${yStr}-${mStr}-${dStr}`;
    if (min && isoDate < min) return;
    if (max && isoDate > max) return;
    setSelectedDay(day);
  };

  const handleClear = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    onChange("");
    setSelectedDay(today.day);
    setIsOpen(false);
  };

  const isTodayDisabled = Boolean((min && today.dateStr < min) || (max && today.dateStr > max));
  const handleToday = () => {
    if (isTodayDisabled) return;
    setViewYear(today.year);
    setViewMonth(today.month);
    setSelectedDay(today.day);
  };

  const displayDMY = formatToDMY(value);

  // Year options for fast select: dynamic range respecting min/max or covering up to 100 years back for birth dates
  const yearOptions: number[] = [];
  const minLimitYear = min
    ? Number(min.split("-")[0]) || (today.year - 100)
    : today.year - 100;
  const maxLimitYear = max
    ? Number(max.split("-")[0]) || (today.year + 10)
    : today.year + 10;
  const startYear = Math.min(minLimitYear, viewYear);
  const endYear = Math.max(maxLimitYear, viewYear);
  for (let y = startYear; y <= endYear; y++) {
    yearOptions.push(y);
  }

  return (
    <div ref={containerRef} className={cn("relative inline-block w-full", className)}>
      {name && <input type="hidden" name={name} value={value} />}
      {/* Input / Trigger Button */}
      <div
        id={id}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (!disabled && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            setIsOpen((prev) => !prev);
          }
        }}
        className={cn(
          "relative flex h-9 w-full items-center rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-800 transition-colors cursor-pointer",
          centered ? "justify-center" : "justify-between",
          "hover:border-gray-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500",
          isOpen && "border-emerald-500 ring-1 ring-emerald-500",
          hasError && "border-red-400 bg-red-50/30 text-red-900 focus:border-red-500 focus:ring-red-500",
          disabled && "cursor-not-allowed bg-gray-100 opacity-60 text-gray-400",
          triggerClassName
        )}
      >
        <div className={cn("flex items-center gap-2 overflow-hidden", centered && "justify-center text-center")}>
          <CalendarIcon className="h-4 w-4 shrink-0 text-gray-400" />
          {displayDMY ? (
            <span className="font-medium text-gray-900 tracking-wide">{displayDMY}</span>
          ) : (
            <span className="text-gray-400">{placeholder}</span>
          )}
        </div>

        <div className={cn("flex items-center gap-1", centered && "absolute right-2 top-1/2 -translate-y-1/2")}>
          {value && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              title="Hapus tanggal"
              aria-label="Hapus tanggal"
              className="rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 focus:outline-none"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Popover Calendar */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Kalender Pemilih Tanggal"
          className={cn(
            "absolute z-50 mt-1 w-72 rounded-xl border border-gray-200 bg-white p-3 shadow-xl ring-1 ring-black/5 animate-in fade-in-50 zoom-in-95 duration-150",
            effectiveAlign === "right" ? "right-0" : "left-0"
          )}
        >
          {/* Header Kalender: Bulan, Tahun, Prev/Next */}
          <div className="flex items-center justify-between pb-2 border-b border-gray-100">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Bulan sebelumnya"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-1.5">
              {/* Dropdown Bulan */}
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="filter-dropdown-select rounded bg-transparent px-1.5 py-0.5 text-xs font-semibold text-gray-800 hover:bg-gray-100 focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer text-center [text-align-last:center]"
              >
                {NAMA_BULAN.map((nama, idx) => (
                  <option key={nama} value={idx + 1} className="text-center" style={{ textAlign: "center" }}>
                    {nama}
                  </option>
                ))}
              </select>

              {/* Dropdown Tahun */}
              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="filter-dropdown-select rounded bg-transparent px-1.5 py-0.5 text-xs font-semibold text-gray-800 hover:bg-gray-100 focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer text-center [text-align-last:center]"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y} className="text-center" style={{ textAlign: "center" }}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={nextMonth}
              aria-label="Bulan berikutnya"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Baris Nama Hari */}
          <div className="grid grid-cols-7 gap-1 pt-2 pb-1 text-center">
            {NAMA_HARI.map((hari, idx) => (
              <span
                key={hari}
                className={cn(
                  "text-[10px] font-semibold",
                  idx === 0 ? "text-red-500" : "text-gray-400"
                )}
              >
                {hari}
              </span>
            ))}
          </div>

          {/* Grid Hari Kalender */}
          <div className="grid grid-cols-7 gap-1 pt-1">
            {/* Slot kosong sebelum tanggal 1 */}
            {Array.from({ length: firstDayOfMonth }).map((_, idx) => (
              <div key={`empty-${idx}`} className="h-7 w-7" />
            ))}

            {/* Tanggal-tanggal dalam bulan */}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const dayNum = idx + 1;
              const yStr = String(viewYear);
              const mStr = String(viewMonth).padStart(2, "0");
              const dStr = String(dayNum).padStart(2, "0");
              const dateStr = `${yStr}-${mStr}-${dStr}`;

              const isBeforeMin = min ? dateStr < min : false;
              const isAfterMax = max ? dateStr > max : false;
              const isDayDisabled = disabled || isBeforeMin || isAfterMax;

              const isSelectedDay = dayNum === Math.min(selectedDay, daysInMonth);
              const isToday =
                today.year === viewYear && today.month === viewMonth && today.day === dayNum;

              return (
                <button
                  key={`day-${dayNum}`}
                  type="button"
                  disabled={isDayDisabled}
                  onClick={() => !isDayDisabled && handleSelectDay(dayNum)}
                  onDoubleClick={() => {
                    if (!isDayDisabled) {
                      handleSelectDay(dayNum);
                      handleConfirm();
                    }
                  }}
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-full text-xs font-medium transition-colors cursor-pointer",
                    isDayDisabled
                      ? "opacity-25 cursor-not-allowed text-gray-400 hover:bg-transparent"
                      : isSelectedDay
                      ? "bg-emerald-600 font-bold text-white shadow-xs hover:bg-emerald-700"
                      : isToday
                      ? "border border-dashed border-emerald-400 font-bold text-emerald-700 hover:bg-emerald-50"
                      : "text-gray-700 hover:bg-gray-100"
                  )}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>

          {/* Footer Kalender: Tombol Aksi Cepat (Clear, Enter, Today) */}
          <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-2 text-[11px]">
            <button
              type="button"
              onClick={handleClear}
              className="text-gray-500 hover:text-red-600 font-medium transition-colors focus:outline-none cursor-pointer"
              title="Hapus tanggal (Clear)"
              aria-label="Hapus tanggal (Clear)"
            >
              Clear
            </button>

            <button
              type="button"
              disabled={Boolean(
                (min && `${String(viewYear)}-${String(viewMonth).padStart(2, "0")}-${String(Math.min(selectedDay || today.day, daysInMonth)).padStart(2, "0")}` < min) ||
                (max && `${String(viewYear)}-${String(viewMonth).padStart(2, "0")}-${String(Math.min(selectedDay || today.day, daysInMonth)).padStart(2, "0")}` > max)
              )}
              onClick={handleConfirm}
              className={cn(
                "rounded-full bg-emerald-600 px-4 py-1 font-semibold text-white shadow-xs hover:bg-emerald-700 active:scale-95 transition-all focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer",
                Boolean(
                  (min && `${String(viewYear)}-${String(viewMonth).padStart(2, "0")}-${String(Math.min(selectedDay || today.day, daysInMonth)).padStart(2, "0")}` < min) ||
                  (max && `${String(viewYear)}-${String(viewMonth).padStart(2, "0")}-${String(Math.min(selectedDay || today.day, daysInMonth)).padStart(2, "0")}` > max)
                ) && "opacity-40 cursor-not-allowed hover:bg-emerald-600 active:scale-100"
              )}
              title="Konfirmasi tanggal terpilih (Enter)"
              aria-label="Konfirmasi tanggal terpilih (Enter)"
            >
              Enter
            </button>

            <button
              type="button"
              disabled={isTodayDisabled}
              onClick={handleToday}
              className={cn(
                "text-emerald-700 hover:text-emerald-800 font-medium hover:underline transition-colors focus:outline-none",
                isTodayDisabled && "opacity-40 cursor-not-allowed hover:no-underline"
              )}
              title="Pilih hari ini (Today)"
              aria-label="Pilih hari ini (Today)"
            >
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
