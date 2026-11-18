"use client";

import React from "react";
import { useCountUp } from "@/hooks/use-count-up";
import { cn } from "@/lib/utils";

interface CountUpNumberProps {
  /** Target number to animate to */
  target: number;
  /** Optional suffix (e.g. "+", "%", " orang") */
  suffix?: string;
  /** Optional prefix (e.g. "Rp") */
  prefix?: string;
  /** Animation duration in ms (default 1500) */
  duration?: number;
  /** Decimal places (default 0) */
  decimals?: number;
  className?: string;
}

/**
 * CountUpNumber — §18.3 Count Up Animation
 *
 * Renders a numeric value that animates from 0 → target
 * when the element enters the viewport.
 *
 * Usage:
 *   <CountUpNumber target={1234} suffix="+" className="text-4xl font-bold" />
 */
export function CountUpNumber({
  target,
  suffix = "",
  prefix = "",
  duration = 1500,
  decimals = 0,
  className,
}: CountUpNumberProps) {
  const { value, elementRef } = useCountUp({ target, duration, decimals });

  return (
    <span
      ref={elementRef as React.RefObject<HTMLSpanElement>}
      className={cn("tabular-nums", className)}
      aria-label={`${prefix}${target}${suffix}`}
    >
      {prefix}
      {decimals > 0 ? value.toFixed(decimals) : value.toLocaleString("id-ID")}
      {suffix}
    </span>
  );
}
