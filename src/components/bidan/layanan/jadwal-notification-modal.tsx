"use client";

import React from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { CheckCircle2 } from "lucide-react";

export type JadwalNotificationAction = "add" | "edit";

interface JadwalNotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  actionType?: JadwalNotificationAction;
}

const NOTIFICATION_COPY: Record<
  JadwalNotificationAction,
  { title: string; description: string }
> = {
  add: {
    title: "Jadwal berhasil ditambahkan",
    description:
      "Jadwal posyandu baru telah berhasil disimpan dan disinkronkan ke halaman utama.",
  },
  edit: {
    title: "Jadwal berhasil diperbarui",
    description:
      "Perubahan jadwal posyandu telah berhasil disimpan dan disinkronkan ke halaman utama.",
  },
};

/**
 * JadwalNotificationModal — §3.6, §5.2
 * Pop-up konfirmasi keberhasilan setelah menambah atau memperbarui jadwal posyandu.
 */
export function JadwalNotificationModal({
  isOpen,
  onClose,
  actionType = "add",
}: JadwalNotificationModalProps) {
  const { title, description } = NOTIFICATION_COPY[actionType];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      panelKey={actionType}
      panelAnimationClassName="modal-confirm-pop-in"
      hideCloseButton={true}
      closeOnBackdropClick={false}
      closeOnEsc={false}
      size="max-w-xs"
      className="text-center"
    >
      <div className="flex flex-col items-center justify-center p-0 space-y-3">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-sm modal-confirm-icon-in">
          <CheckCircle2 className="h-8 w-8 stroke-[2]" aria-hidden="true" />
        </div>

        <div className="space-y-1">
          <h4
            id="jadwal-notification-message"
            className="text-base font-bold text-gray-900"
          >
            {title}
          </h4>
          <p className="text-xs text-gray-500 leading-relaxed max-w-xs">
            {description}
          </p>
        </div>

        <div className="pt-2 w-full">
          <Button
            id="btn-jadwal-notification-ok"
            type="button"
            variant="default"
            onClick={onClose}
            className="w-full text-xs h-10 rounded-xl font-semibold shadow-sm"
          >
            Tutup
          </Button>
        </div>
      </div>
    </Modal>
  );
}
