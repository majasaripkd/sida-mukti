"use client";

import * as React from "react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, Pencil, Save, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  readJsonSafely,
} from "@/lib/fetch-client";
import { PETUGAS_REQUIRED_CODE } from "@/lib/petugas-format";
import { cn } from "@/lib/utils";
import type {
  RiwayatDataAwalPatchInput,
  RiwayatDataAwalSavedPayload,
} from "@/lib/validations/riwayat-data-awal";

export type RiwayatDataAwalFeedback = {
  type: "success" | "error";
  message: string;
};

export interface SaveRiwayatDataAwalResponse {
  ok: true;
  payload: RiwayatDataAwalSavedPayload;
}

export interface SaveRiwayatDataAwalError {
  ok: false;
  message: string;
  requiresPetugas?: boolean;
}

/**
 * Helper client untuk memanggil endpoint khusus PATCH /api/queue/[queueId]/riwayat-data-awal
 * dengan timeout aman, penanganan error ramah pengguna, dan deteksi petugas aktif.
 */
export async function saveRiwayatDataAwalClient(
  queueId: string,
  body: RiwayatDataAwalPatchInput,
): Promise<SaveRiwayatDataAwalResponse | SaveRiwayatDataAwalError> {
  try {
    const response = await fetchClient(
      `/api/queue/${queueId}/riwayat-data-awal`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        retries: 0,
        timeoutMs: 20_000,
        errorContext: "screening/riwayat-data-awal",
      },
    );

    const json = await readJsonSafely<
      Partial<RiwayatDataAwalSavedPayload> & {
        success?: boolean;
        code?: string;
        message?: string;
        error?: string;
      }
    >(response);

    if (!response.ok || !json?.blok || !json?.data || !json?.updatedAt) {
      return {
        ok: false,
        requiresPetugas: json?.code === PETUGAS_REQUIRED_CODE,
        message: extractResponseErrorMessage(
          json,
          "Gagal menyimpan perubahan riwayat atau data awal.",
        ),
      };
    }

    return {
      ok: true,
      payload: {
        blok: json.blok,
        updatedAt: json.updatedAt,
        data: json.data,
      } as RiwayatDataAwalSavedPayload,
    };
  } catch (error) {
    return {
      ok: false,
      message: getFriendlyErrorMessage(
        error,
        "Gagal menyimpan perubahan riwayat atau data awal.",
        "screening/riwayat-data-awal",
      ),
    };
  }
}

export interface RiwayatDataAwalControlsProps {
  /** ID unik prefix untuk elemen tombol/dialog. */
  idPrefix: string;
  /** true bila data sudah tersimpan sebelumnya (kunjungan ke-2+); false bila kunjungan ke-1. */
  isPersisted: boolean;
  /** true bila blok sedang dalam mode edit. */
  isEditing: boolean;
  /** true bila permintaan simpan ke server sedang berlangsung. */
  isSaving: boolean;
  /** Bila true (untuk 3 form historis), tampilkan dialog konfirmasi saat koreksi data awal disimpan. */
  requireConfirmation?: boolean;
  /** Label tombol saat terkunci (mis. "Edit Riwayat" / "Edit Data Awal"). */
  editLabel: string;
  /** Label tombol simpan (mis. "Simpan Riwayat" / "Simpan Data Awal"). */
  saveLabel: string;
  /** Label tombol batal (default "Batal"). */
  cancelLabel?: string;
  /** Judul dialog konfirmasi koreksi data awal. */
  confirmTitle?: string;
  /** Teks penjelas non-teknis di dialog konfirmasi koreksi data awal. */
  confirmDescription?: string;
  /** Label tombol konfirmasi di dialog. */
  confirmActionLabel?: string;
  /** Pesan status sukses / error di bawah blok. */
  feedback?: RiwayatDataAwalFeedback | null;
  /** Nonaktifkan tombol simpan jika ada error lokal. */
  disableSave?: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => Promise<void> | void;
}

/**
 * Kontrol pojok kanan bawah yang reusable untuk blok Riwayat/Perilaku dan Data Awal 1x.
 * - Kunjungan ke-2+ (read-only): menampilkan tombol Edit.
 * - Saat mode Edit: menampilkan tombol Batal dan Simpan.
 * - Kunjungan ke-1 (belum tersimpan): input sudah terbuka, tombol Simpan opsional tampil di pojok kanan bawah.
 * - Untuk 3 form historis saat koreksi: menampilkan dialog konfirmasi singkat sebelum menyimpan.
 */
export function RiwayatDataAwalControls({
  idPrefix,
  isPersisted,
  isEditing,
  isSaving,
  requireConfirmation = false,
  editLabel,
  saveLabel,
  cancelLabel = "Batal",
  confirmTitle = "Konfirmasi Koreksi Data Awal",
  confirmDescription = "Perubahan ini akan memperbarui data awal yang dipakai sebagai acuan pada kunjungan berikutnya. Arsip hasil skrining kunjungan sebelumnya tidak akan berubah.",
  confirmActionLabel = "Ya, Simpan Koreksi",
  feedback,
  disableSave = false,
  onEdit,
  onCancel,
  onSave,
}: Readonly<RiwayatDataAwalControlsProps>) {
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!showConfirmModal) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSaving) {
        setShowConfirmModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showConfirmModal, isSaving]);

  function handleSaveClick() {
    if (isSaving || disableSave) return;
    if (requireConfirmation && isPersisted && isEditing) {
      setShowConfirmModal(true);
      return;
    }
    void onSave();
  }

  async function handleConfirmSave() {
    if (isSaving) return;
    setShowConfirmModal(false);
    await onSave();
  }

  return (
    <div
      data-riwayat-controls
      data-riwayat-block-editing={isPersisted && isEditing ? "true" : "false"}
      className="flex flex-col items-end gap-2 pt-2"
    >
      {feedback ? (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={cn(
            "flex w-full sm:w-auto sm:max-w-md items-start gap-2 rounded-md border px-2.5 py-1.5 text-xs leading-snug",
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
              : "border-destructive/40 bg-destructive/10 text-destructive",
          )}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          )}
          <span className="break-words">{feedback.message}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto">
        {isPersisted && !isEditing ? (
          <Button
            id={`${idPrefix}-btn-edit`}
            type="button"
            variant="outline"
            size="sm"
            onClick={onEdit}
            className="h-8 gap-1.5 px-3 text-xs w-full sm:w-auto justify-center"
          >
            <Pencil className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{editLabel}</span>
          </Button>
        ) : null}

        {isPersisted && isEditing ? (
          <>
            <Button
              id={`${idPrefix}-btn-batal`}
              type="button"
              variant="outline"
              size="sm"
              disabled={isSaving}
              onClick={onCancel}
              className="h-8 gap-1.5 px-3 text-xs flex-1 sm:flex-none justify-center"
            >
              <X className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{cancelLabel}</span>
            </Button>
            <Button
              id={`${idPrefix}-btn-simpan`}
              type="button"
              variant="default"
              size="sm"
              disabled={isSaving || disableSave}
              isLoading={isSaving}
              loadingLabel="Menyimpan…"
              onClick={handleSaveClick}
              className="h-8 gap-1.5 px-3 text-xs flex-1 sm:flex-none justify-center"
            >
              <Save className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{saveLabel}</span>
            </Button>
          </>
        ) : null}

        {!isPersisted ? (
          <Button
            id={`${idPrefix}-btn-simpan-awal`}
            type="button"
            variant="outline"
            size="sm"
            disabled={isSaving || disableSave}
            isLoading={isSaving}
            loadingLabel="Menyimpan…"
            onClick={handleSaveClick}
            className="h-8 gap-1.5 px-3 text-xs w-full sm:w-auto justify-center"
          >
            <Save className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{saveLabel}</span>
          </Button>
        ) : null}
      </div>

      {mounted && showConfirmModal
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${idPrefix}-confirm-modal-title`}
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-md p-4 animate-in fade-in duration-200"
              onClick={(e) => {
                if (e.target === e.currentTarget && !isSaving) {
                  setShowConfirmModal(false);
                }
              }}
            >
              <div className="w-full max-w-sm rounded-xl bg-card p-5 sm:p-6 shadow-xl border border-border animate-in zoom-in-95 duration-200">
                <h2
                  id={`${idPrefix}-confirm-modal-title`}
                  className="text-base font-semibold text-foreground"
                >
                  {confirmTitle}
                </h2>
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                  {confirmDescription}
                </p>
                <div className="mt-5 grid grid-cols-2 gap-2.5 sm:flex sm:justify-end">
                  <Button
                    id={`${idPrefix}-confirm-batal`}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSaving}
                    onClick={() => setShowConfirmModal(false)}
                    className="w-full sm:w-auto"
                  >
                    Batal
                  </Button>
                  <Button
                    id={`${idPrefix}-confirm-ya`}
                    type="button"
                    variant="default"
                    size="sm"
                    isLoading={isSaving}
                    loadingLabel="Menyimpan…"
                    onClick={() => void handleConfirmSave()}
                    className="w-full sm:w-auto"
                  >
                    {confirmActionLabel}
                  </Button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
