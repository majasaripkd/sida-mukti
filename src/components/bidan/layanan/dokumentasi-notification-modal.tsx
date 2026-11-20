"use client";

import React from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { CheckCircle2 } from "lucide-react";

interface DokumentasiNotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  message?: string;
}

/**
 * DokumentasiNotificationModal — §4.7.1, §5.3
 * Pop-up notifikasi pembaruan foto dokumentasi beranda berhasil.
 */
export function DokumentasiNotificationModal({
  isOpen,
  onClose,
}: DokumentasiNotificationModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      hideCloseButton={true}
      closeOnBackdropClick={false}
      closeOnEsc={false}
      size="max-w-xs"
      className="text-center"
    >
      <div className="flex flex-col items-center justify-center p-0 space-y-3 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-sm animate-in zoom-in-90 duration-200">
          <CheckCircle2 className="h-8 w-8 stroke-[2]" />
        </div>

        <div className="space-y-1">
          <h4
            id="dokumentasi-notification-message"
            className="text-base font-bold text-gray-900"
          >
            Data telah berhasil diperbarui
          </h4>
          <p className="text-xs text-gray-500 leading-relaxed max-w-xs">
            Foto dokumentasi carousel Beranda telah berhasil disimpan dan disinkronkan ke halaman utama.
          </p>
        </div>

        <div className="pt-2 w-full">
          <Button
            id="btn-dokumentasi-notification-ok"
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
