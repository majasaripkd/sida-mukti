import React from "react";
import { cn } from "@/lib/utils";

export interface NikSementaraBadgeProps {
  className?: string;
  children?: React.ReactNode;
}

export function NikSementaraBadge({
  className,
  children = "Sementara",
}: NikSementaraBadgeProps = {}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full bg-yellow-100 text-yellow-800 px-1.5 py-0.5 text-[10px] font-medium leading-none whitespace-nowrap shrink-0",
        className
      )}
    >
      {children}
    </span>
  );
}
