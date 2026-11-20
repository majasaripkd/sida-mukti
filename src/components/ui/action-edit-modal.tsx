"use client";

import React from "react";
import { Modal } from "./modal";
import { Button } from "./button";

interface ActionEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  onSave: () => void;
  /** §18.5 — ketika true, tombol Simpan menampilkan spinner loading tak henti */
  isSaving?: boolean;
  isSaveDisabled?: boolean;
}

/**
 * Pop-up Edit — §17.2
 *
 * §18.5: Tombol Simpan (primary variant) memiliki spinner loading tak henti
 *         ketika isSaving=true. Durasi transisi 300ms (§18.4).
 * §18.6: Tombol simpan dan kembali termasuk daftar tombol wajib mendapat efek.
 * §17.2: Simpan & Kembali di pojok kanan bawah.
 */
export function ActionEditModal({
  isOpen,
  onClose,
  title = "Edit Data",
  children,
  onSave,
  isSaving = false,
  isSaveDisabled = false,
}: ActionEditModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      footer={
        <div className="flex justify-end space-x-3">
          {/* §18.6 tombol kembali */}
          <Button
            id="edit-modal-kembali-btn"
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isSaving}
          >
            Kembali
          </Button>

          {/* §18.5 primary variant dengan spinner loading + §18.6 simpan */}
          <Button
            id="edit-modal-simpan-btn"
            type="button"
            variant="default"
            onClick={onSave}
            disabled={isSaving || isSaveDisabled}
            isLoading={isSaving}
            loadingLabel="Menyimpan..."
          >
            Simpan
          </Button>
        </div>
      }
    >
      <div className="py-2">{children}</div>
    </Modal>
  );
}
