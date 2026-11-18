import React from "react";
import { $Enums } from "@prisma/client";

interface StatusIconProps {
  /** §22.1 Field log_aktivitas.jenis_ikon_status menentukan warna outline icon */
  status: $Enums.jenis_ikon_status;
  className?: string;
  icon?: React.ReactNode;
}

export function StatusIcon({ status, className = "", icon }: StatusIconProps) {
  // §22.2 Mapping Warna Status
  const colorMap: Record<$Enums.jenis_ikon_status, string> = {
    SUCCESS: "text-primary",  // Hijau Daun Segar
    INFO: "text-blue-500",    // Biru
    WARNING: "text-yellow-500", // Kuning
    DANGER: "text-red-500",   // Merah
  };

  const defaultIcon = (
    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );

  return (
    <div className={`${colorMap[status]} ${className}`}>
      {icon || defaultIcon}
    </div>
  );
}
