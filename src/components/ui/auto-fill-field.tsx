"use client";

import React, { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/utils";

export interface AutoFillFieldProps {
  label: string;
  /** True only after the cadre has actually changed an enabled field value. */
  isOverridden: boolean;
  /** Called after [YA], when the previously locked field becomes editable. */
  onOverrideConfirm: () => void;
  /** Called on a real manual input; the parent records the visual audit state. */
  onManualChange: () => void;
  /**
   * The field must use isEditable to stay read-only/disabled until [YA].
   * This contract keeps automatic conclusions locked by default.
   */
  children: (state: { isEditable: boolean; isOverridden: boolean }) => React.ReactNode;
  className?: string;
  /** Only automatic screening result/conclusion fields may opt in. */
  allowOverride?: boolean;
}

/**
 * Locked automatic field with the mandated manual-override confirmation and
 * visual audit badge. Absolute identity and mathematical fields must keep the
 * default `allowOverride={false}`.
 */
export function AutoFillField({
  label,
  isOverridden,
  onOverrideConfirm,
  onManualChange,
  children,
  className,
  allowOverride = false,
}: AutoFillFieldProps) {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isEditEnabled, setIsEditEnabled] = useState(isOverridden);
  const previousOverride = useRef(isOverridden);
  const isEditable = allowOverride && (isEditEnabled || isOverridden);

  // A changed source field resets the parent audit state. Re-lock the derived
  // field at the same time so the new automatic calculation is authoritative.
  useEffect(() => {
    if (previousOverride.current && !isOverridden) {
      setIsEditEnabled(false);
    }
    previousOverride.current = isOverridden;
  }, [isOverridden]);

  function declineOverride() {
    setIsDialogOpen(false);
  }

  function confirmOverride() {
    setIsDialogOpen(false);
    setIsEditEnabled(true);
    onOverrideConfirm();
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-center justify-between gap-3">
        <label className="text-sm font-semibold text-foreground">{label}</label>
        <Badge
          data-badge="auto-fill"
          variant={isOverridden ? "warning" : "info"}
          className={cn("text-[10px] font-bold", !isOverridden && "text-black")}
        >
          {isOverridden ? "Diubah Manual" : "Terisi Otomatis"}
        </Badge>
      </div>

      <div className="relative w-full" onInput={isEditable ? onManualChange : undefined}>
        {children({ isEditable, isOverridden })}
        {allowOverride && !isEditable ? (
          <button
            type="button"
            className="absolute inset-0 z-10 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Ubah manual nilai ${label}`}
            onClick={() => setIsDialogOpen(true)}
          />
        ) : null}
      </div>

      <Modal
        isOpen={isDialogOpen}
        onClose={declineOverride}
        title="LAKUKAN PERUBAHAN OPSI?"
        hideCloseButton
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Nilai otomatis pada {label} akan dibuka untuk disesuaikan dengan kondisi aktual sasaran.
          </p>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={declineOverride}>
              TIDAK
            </Button>
            <Button type="button" onClick={confirmOverride}>
              YA
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}