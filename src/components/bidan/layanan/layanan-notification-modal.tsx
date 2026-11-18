"use client";

import React from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { CheckCircle2 } from "lucide-react";

interface LayananNotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  message?: string;
}

/**
 * LayananNotificationModal — §2.4 point 5
 * Pop-up notifikasi bertuliskan: "Halaman landing page diperbarui."
 */
export function LayananNotificationModal({
  isOpen,
  onClose,
  message = "Halaman landing page diperbarui.",
}: LayananNotificationModalProps) {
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
          <p className="text-base font-semibold text-gray-900" id="notification-message">
            {message}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Perubahan layanan kesehatan telah tersimpan dan diterapkan pada halaman utama.
          </p>
        </div>

        <div className="w-full pt-2">
          <Button
            id="btn-notification-ok"
            type="button"
            variant="default"
            className="w-full"
            onClick={onClose}
          >
            OK
          </Button>
        </div>
      </div>
    </Modal>
  );
}
