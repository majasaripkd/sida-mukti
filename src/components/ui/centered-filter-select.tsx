"use client";

import React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CenteredFilterSelectOption {
  value: string;
  label: string;
}

export interface CenteredFilterSelectProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<CenteredFilterSelectOption>;
  label?: string;
  labelIcon?: React.ReactNode;
  displayLabel?: string;
  ariaLabel?: string;
  isActive?: boolean;
  theme?: "primary" | "green";
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  labelClassName?: string;
}

const THEME_CLASSES: Record<
  NonNullable<CenteredFilterSelectProps["theme"]>,
  {
    focus: string;
    activeTrigger: string;
    activeChevron: string;
  }
> = {
  green: {
    focus:
      "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
    activeTrigger: "border-green-200 bg-green-50/20 text-green-800",
    activeChevron: "text-green-700",
  },
  primary: {
    focus:
      "group-focus-within:border-primary group-focus-within:ring-2 group-focus-within:ring-primary/20",
    activeTrigger: "border-primary/30 bg-primary/5 text-accent-foreground",
    activeChevron: "text-primary",
  },
};

const ROBOTO_SELECT_STYLE: React.CSSProperties = {
  fontFamily: "var(--font-roboto), Roboto, sans-serif",
  fontSize: "12px",
};

const ROBOTO_OPTION_STYLE: React.CSSProperties = {
  fontFamily: "var(--font-roboto), Roboto, sans-serif",
  fontSize: "12px",
  textAlign: "center",
};

/**
 * CenteredFilterSelect — Dropdown filter reusable bergaya Data Warga.
 *
 * Menggunakan pola overlay `<select opacity-0 className="filter-select-options">`
 * di atas kotak visual simetris berteks rata tengah (Roboto 12px) dengan ikon
 * panah kanan serta indikator fokus keyboard (`group-focus-within`).
 */
export function CenteredFilterSelect({
  id,
  value,
  onChange,
  options,
  label,
  labelIcon,
  displayLabel,
  ariaLabel,
  isActive = false,
  theme = "green",
  disabled = false,
  className,
  triggerClassName,
  labelClassName,
}: Readonly<CenteredFilterSelectProps>) {
  const themeStyle = THEME_CLASSES[theme];
  const resolvedLabel =
    displayLabel ??
    options.find((opt) => opt.value === value)?.label ??
    value;

  return (
    <div className={cn("flex flex-col space-y-1 min-w-0", className)}>
      {label && (
        <label
          htmlFor={id}
          className={cn(
            "flex items-center justify-center gap-1.5 text-xs font-medium text-gray-500 text-center w-full",
            labelClassName,
          )}
        >
          {labelIcon}
          <span>{label}</span>
        </label>
      )}

      <div className="group relative w-full min-w-0">
        <div
          title={resolvedLabel}
          className={cn(
            "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
            !disabled && themeStyle.focus,
            !disabled && isActive && themeStyle.activeTrigger,
            disabled && "border-gray-200 bg-gray-100 text-gray-400 opacity-70",
            triggerClassName,
          )}
        >
          <span className="truncate">{resolvedLabel}</span>
        </div>

        <ChevronDown
          className={cn(
            "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 transition-colors z-10",
            disabled
              ? "text-gray-300"
              : isActive
                ? themeStyle.activeChevron
                : "text-gray-400",
          )}
        />

        <select
          id={id}
          value={value}
          disabled={disabled}
          aria-label={ariaLabel}
          title={resolvedLabel}
          onChange={(e) => onChange(e.target.value)}
          style={ROBOTO_SELECT_STYLE}
          className={cn(
            "filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs",
            disabled && "cursor-not-allowed",
          )}
        >
          {options.map((opt) => (
            <option
              key={opt.value}
              value={opt.value}
              className="text-center font-roboto text-xs"
              style={ROBOTO_OPTION_STYLE}
            >
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
