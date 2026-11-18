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
  message = "Halaman landing page diperbarui.",
}: DokumentasiNotificationModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Informasi Pembaruan"
      className="max-w-sm"
    >
      <div className="flex flex-col items-center text-center space-y-4 py-2">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
          <CheckCircle2 className="h-7 w-7" />
        </div>

        <div>
          <p
            className="text-base font-semibold text-gray-900"
            id="dokumentasi-notification-message"
          >
            {message}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Foto dokumentasi carousel Beranda telah berhasil disimpan dan disinkronkan ke halaman utama.
          </p>
        </div>

        <div className="w-full pt-2">
          <Button
            id="btn-dokumentasi-notification-ok"
            type="button"
            variant="default"
            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
            onClick={onClose}
          >
            OK
          </Button>
        </div>
      </div>
    </Modal>
  );
}
