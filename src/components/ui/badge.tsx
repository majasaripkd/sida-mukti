import React from "react";
import { cn } from "@/lib/utils";

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "success" | "warning" | "danger" | "info" | "outline";
}

export function Badge({
  className,
  variant = "default",
  ...props
}: BadgeProps) {
  const variantBgs = {
    default: "bg-gray-100",
    success: "bg-green-100",
    warning: "bg-yellow-100",
    danger: "bg-red-100",
    info: "bg-blue-100",
    outline: "border border-gray-200 bg-transparent",
  };

  const variantTexts = {
    default: "text-gray-800",
    success: "text-green-800",
    warning: "text-yellow-800",
    danger: "text-red-800",
    info: "text-blue-800",
    outline: "text-gray-800",
  };

  const hasCustomSize = Boolean(className && /\btext-(xs|sm|base|lg|xl|\[)/.test(className));
  const hasCustomWeight = Boolean(className && /\bfont-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black)/.test(className));
  const hasCustomColor = Boolean(
    className && /\btext-(black|white|gray|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|destructive|foreground)/.test(className)
  );

  return (
    <div
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5",
        !hasCustomSize && "text-xs",
        !hasCustomWeight && "font-medium",
        variantBgs[variant],
        !hasCustomColor && variantTexts[variant],
        className
      )}
      {...props}
    />
  );
}
