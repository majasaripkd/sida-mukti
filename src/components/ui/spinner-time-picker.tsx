"use client";

import React, { useState, useEffect, useCallback } from "react";
import { ChevronUp, ChevronDown, Clock } from "lucide-react";
import { cn } from "@/lib/utils";

interface SpinnerTimePickerProps {
  id?: string;
  value: string; // Format "HH:mm" (mis. "08:00")
  onChange: (newValue: string) => void;
  disabled?: boolean;
  className?: string;
  label?: string;
  error?: string;
}

/**
 * Spinner Time Picker — §3.4.3 & _Global/02.md §12.4
 *
 * Komponen pemilih waktu digital dengan kontrol spinner (chevron atas/bawah)
 * untuk Jam (00–23) dan Menit (00–59) serta input langsung.
 * Easing menggunakan ease-in-out 300ms (_Global/03.md §18.4).
 */
export function SpinnerTimePicker({
  id,
  value,
  onChange,
  disabled = false,
  className,
  label,
  error,
}: SpinnerTimePickerProps) {
  // Parse initial hour and minute
  const parseTime = useCallback((val: string) => {
    const parts = (val || "08:00").split(":");
    const h = parseInt(parts[0] || "8", 10);
    const m = parseInt(parts[1] || "0", 10);
    return {
      hour: isNaN(h) ? 8 : Math.max(0, Math.min(23, h)),
      minute: isNaN(m) ? 0 : Math.max(0, Math.min(59, m)),
    };
  }, []);

  const [time, setTime] = useState(parseTime(value));

  useEffect(() => {
    setTime(parseTime(value));
  }, [value, parseTime]);

  const updateTime = (newHour: number, newMinute: number) => {
    const h = Math.max(0, Math.min(23, (newHour + 24) % 24));
    const m = Math.max(0, Math.min(59, (newMinute + 60) % 60));
    setTime({ hour: h, minute: m });
    const formatted = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    onChange(formatted);
  };

  const handleHourStep = (delta: number) => {
    if (disabled) return;
    updateTime(time.hour + delta, time.minute);
  };

  const handleMinuteStep = (delta: number) => {
    if (disabled) return;
    // Step menit kelipatan 5 atau 1 saat spinner ditekan
    const step = delta * 5;
    updateTime(time.hour, time.minute + step);
  };

  const handleHourInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseInt(e.target.value, 10);
    if (!isNaN(val)) {
      updateTime(val, time.minute);
    }
  };

  const handleMinuteInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseInt(e.target.value, 10);
    if (!isNaN(val)) {
      updateTime(time.hour, val);
    }
  };

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && (
        <label
          htmlFor={id ? `${id}-hour` : undefined}
          className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"
        >
          <Clock className="h-3.5 w-3.5 text-primary" />
          {label}
        </label>
      )}

      <div
        id={id}
        className={cn(
          "inline-flex items-center gap-2 rounded-xl border bg-card p-2 shadow-xs",
          "transition-all duration-300 ease-in-out",
          error
            ? "border-destructive/60 ring-1 ring-destructive/30"
            : "border-input focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20",
          disabled && "opacity-50 pointer-events-none"
        )}
      >
        {/* Spinner Jam (00-23) */}
        <div className="flex flex-col items-center">
          <button
            type="button"
            aria-label="Tambah Jam"
            disabled={disabled}
            onClick={() => handleHourStep(1)}
            className="flex h-6 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground active:scale-95 transition-all duration-200 ease-in-out focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <ChevronUp className="h-4 w-4" />
          </button>

          <input
            id={id ? `${id}-hour` : undefined}
            type="number"
            min={0}
            max={23}
            disabled={disabled}
            value={String(time.hour).padStart(2, "0")}
            onChange={handleHourInput}
            className="h-8 w-11 text-center font-mono text-base font-bold bg-transparent text-foreground focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />

          <button
            type="button"
            aria-label="Kurang Jam"
            disabled={disabled}
            onClick={() => handleHourStep(-1)}
            className="flex h-6 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground active:scale-95 transition-all duration-200 ease-in-out focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>

        {/* Pemisah Titik Dua */}
        <span className="text-xl font-bold text-muted-foreground select-none">:</span>

        {/* Spinner Menit (00-59) */}
        <div className="flex flex-col items-center">
          <button
            type="button"
            aria-label="Tambah Menit"
            disabled={disabled}
            onClick={() => handleMinuteStep(1)}
            className="flex h-6 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground active:scale-95 transition-all duration-200 ease-in-out focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <ChevronUp className="h-4 w-4" />
          </button>

          <input
            id={id ? `${id}-minute` : undefined}
            type="number"
            min={0}
            max={59}
            step={5}
            disabled={disabled}
            value={String(time.minute).padStart(2, "0")}
            onChange={handleMinuteInput}
            className="h-8 w-11 text-center font-mono text-base font-bold bg-transparent text-foreground focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />

          <button
            type="button"
            aria-label="Kurang Menit"
            disabled={disabled}
            onClick={() => handleMinuteStep(-1)}
            className="flex h-6 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground active:scale-95 transition-all duration-200 ease-in-out focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>

        <span className="text-xs font-semibold text-muted-foreground pr-1 select-none">
          WIB
        </span>
      </div>

      {error && <p className="text-xs text-destructive mt-0.5">{error}</p>}
    </div>
  );
}
