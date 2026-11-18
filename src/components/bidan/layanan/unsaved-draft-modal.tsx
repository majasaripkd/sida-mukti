"use client";

import React from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { AlertCircle } from "lucide-react";

interface UnsavedDraftModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLanjutkan: () => void;
  onTidak: () => void;
}

/**
 * UnsavedDraftModal — §2.8 Konfirmasi terhadap Perubahan Belum Disimpan
 *
 * - Dialog menampilkan teks: "Anda memiliki perubahan yang belum disimpan" (§2.8).
 * - Dialog wajib menyediakan pilihan:
 *   1. Lanjutkan (§2.8.2): memuat kembali draft yang belum disimpan.
 *   2. Tidak (§2.8.1): menghapus draft sebelumnya dan mengetik ulang dari awal.
 */
export function UnsavedDraftModal({
  isOpen,
  onClose,
  onLanjutkan,
  onTidak,
}: UnsavedDraftModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Perubahan Belum Disimpan"
      className="max-w-md"
    >
      <div className="flex flex-col space-y-5 py-1">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
            <AlertCircle className="h-5 w-5" />
          </div>
          <div>
            <h4 className="text-base font-semibold text-gray-900">
              Anda memiliki perubahan yang belum disimpan
            </h4>
            <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
              Apakah Anda ingin melanjutkan pengeditan dari perubahan sebelumnya, atau membuang draft dan mengetik ulang dari awal?
            </p>
          </div>
        </div>

        {/* Action Buttons: Tidak & Lanjutkan (§2.8.1, §2.8.2) */}
        <div className="flex justify-end gap-2.5 pt-3 border-t border-border/60">
          <Button
            id="btn-draft-tidak"
            type="button"
            variant="outline"
            onClick={onTidak}
            className="hover:border-red-300 hover:text-red-600"
          >
            Tidak
          </Button>

          <Button
            id="btn-draft-lanjutkan"
            type="button"
            variant="default"
            onClick={onLanjutkan}
          >
            Lanjutkan
          </Button>
        </div>
      </div>
    </Modal>
  );
}
