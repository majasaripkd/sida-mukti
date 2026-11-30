"use client";

import React from "react";
import { Modal } from "./modal";
import { Button } from "./button";
import { Trash2 } from "lucide-react";

interface ActionDeleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  /** §18.5 — ketika true, tombol menampilkan spinner loading tak henti */
  isDeleting?: boolean;
}

/**
 * Pop-up Konfirmasi Hapus — §17.3
 * Teks "Hapus data ini?", pilihan "Ya hapus" dan "Tidak".
 *
 * §18.5: Tombol "Ya hapus" (danger variant) memiliki spinner loading
 *         tak henti ketika isDeleting=true.
 * §18.4: Semua tombol menggunakan ease-in-out 300ms (via Button).
 * §18.6: Tombol hapus termasuk dalam daftar tombol wajib mendapat efek animasi.
 */
export function ActionDeleteModal({
  isOpen,
  onClose,
  onConfirm,
  isDeleting = false,
}: ActionDeleteModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Konfirmasi Hapus"
      size="max-w-xs"
      hideCloseButton={true}
      closeOnBackdropClick={false}
      closeOnEsc={false}
    >
      <div className="flex flex-col p-0 space-y-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100">
            <Trash2 className="h-5 w-5 text-red-600" />
          </div>
          <p className="text-sm font-medium text-gray-900">Hapus data ini?</p>
        </div>

        {/* §16.1 / §17.3 Actions */}
        <div className="flex justify-end gap-2 pt-1">
          {/* §18.4 ease-in-out, §18.6 tombol hapus */}
          <Button
            id="delete-modal-tidak-btn"
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={isDeleting}
            className="text-xs"
          >
            Tidak
          </Button>

          {/* §18.5 danger variant dengan spinner loading */}
          <Button
            id="delete-modal-hapus-btn"
            type="button"
            variant="danger"
            size="sm"
            onClick={onConfirm}
            isLoading={isDeleting}
            loadingLabel="Menghapus..."
            className="text-xs"
          >
            Ya hapus
          </Button>
        </div>
      </div>
    </Modal>
  );
}
