"use client";

import React from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { AlertCircle } from "lucide-react";

interface DokumentasiWarningModalProps {
  isOpen: boolean;
  onClose: () => void;
  message?: string;
}

/**
 * DokumentasiWarningModal — §4.6
 *
 * Pop-up peringatan penolakan file foto dokumentasi:
 * Ketika foto melebihi batas ukuran 1 MB (atau format salah),
 * upload ditolak dan menampilkan teks: "Batas max file 1 MB".
 */
export function DokumentasiWarningModal({
  isOpen,
  onClose,
  message = "Batas max file 1 MB",
}: DokumentasiWarningModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Peringatan Berkas"
      className="max-w-sm"
    >
      <div className="flex flex-col items-center text-center space-y-4 py-2">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-600">
          <AlertCircle className="h-7 w-7" />
        </div>

        <div>
          <p
            className="text-base font-semibold text-gray-900"
            id="dokumentasi-warning-message"
          >
            {message}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Sistem hanya menerima file foto .jpg atau .png dengan ukuran maksimal 1 MB untuk menjaga efisiensi peladen dan kecepatan muat landing page.
          </p>
        </div>

        <div className="w-full pt-2">
          <Button
            id="btn-warning-ok"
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
