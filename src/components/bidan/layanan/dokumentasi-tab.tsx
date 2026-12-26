"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Plus,
  Upload,
  RotateCcw,
  Check,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Image as ImageIcon,
} from "lucide-react";
import {
  formatHeaderSyncTimeWib,
  useRegisterHeaderSync,
} from "@/components/header-sync-provider";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ActionDeleteModal } from "@/components/ui/action-delete-modal";
import { OperationalCardSkeleton, revealStyle } from "@/components/ui/stagger";
import { DokumentasiCard } from "./dokumentasi-card";
import { DokumentasiWarningModal } from "./dokumentasi-warning-modal";
import { DokumentasiNotificationModal } from "./dokumentasi-notification-modal";
import {
  validateDokumentasiFile,
  MAX_DOKUMENTASI_FILE_SIZE,
  MAX_DOKUMENTASI_ITEMS,
  ERROR_DOKUMENTASI_SIZE,
} from "@/lib/validations/schema";
import type { dokumentasi_beranda } from "@prisma/client";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
} from "@/lib/fetch-client";

function notifyDokumentasiPublicSync(detail?: unknown): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("sida_mukti_dokumentasi_updated", { detail }),
  );
  try {
    localStorage.setItem("sida_mukti_dokumentasi_sync_ts", Date.now().toString());
  } catch {
    // ignore localStorage access error
  }
}

/**
 * DokumentasiTab — Manajemen Dinamis Foto Dokumentasi Beranda.
 * - Tanpa card banner memanjang di atas grid.
 * - Mendukung Tambah Foto baru (slot_urutan otomatis MAX + 1), Update Foto, dan Hapus Foto dengan konfirmasi.
 * - Tidak memakai fallback DEFAULT_SLOTS saat DB mengembalikan 0 data.
 */
export function DokumentasiTab() {
  const [items, setItems] = useState<dokumentasi_beranda[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [lastSyncTime, setLastSyncTime] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Modal states
  const [warningModalOpen, setWarningModalOpen] = useState(false);
  const [warningModalMessage, setWarningModalMessage] = useState<string>(ERROR_DOKUMENTASI_SIZE);
  const [successModalOpen, setSuccessModalOpen] = useState(false);

  // Delete states
  const [deletingItem, setDeletingItem] = useState<dokumentasi_beranda | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Inline Add Foto states
  const [isAddingPhoto, setIsAddingPhoto] = useState(false);
  const [newFile, setNewFile] = useState<File | null>(null);
  const [newPreviewUrl, setNewPreviewUrl] = useState<string | null>(null);
  const [newCardError, setNewCardError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const addFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (newPreviewUrl && newPreviewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(newPreviewUrl);
      }
    };
  }, [newPreviewUrl]);

  useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const fetchDokumentasi = useCallback(async (quiet = false, externalSignal?: AbortSignal) => {
    let localController: AbortController | null = null;
    if (!externalSignal) {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      localController = new AbortController();
      abortControllerRef.current = localController;
    }
    const signal = externalSignal ?? localController?.signal;

    try {
      if (!quiet) setIsLoading(true);
      else setIsRefreshing(true);
      setErrorMessage(null);

      const res = await fetchClient("/api/bidan/layanan/dokumentasi", {
        cache: "no-store",
        retries: 1,
        timeoutMs: 12_000,
        signal,
        errorContext: "bidan/layanan/dokumentasi-list",
      });
      const json = await readJsonSafely<{
        success?: boolean;
        data?: dokumentasi_beranda[];
        error?: string;
        message?: string;
      }>(res);
      if (signal?.aborted) return;

      if (res.ok && json?.success && Array.isArray(json.data)) {
        const sorted = [...json.data].sort((a, b) => a.slot_urutan - b.slot_urutan);
        setItems(sorted);
        setIsOnline(true);
        setLastSyncTime(formatHeaderSyncTimeWib());
      } else {
        setIsOnline(false);
        setErrorMessage(
          extractResponseErrorMessage(json, "Gagal memuat dokumentasi beranda."),
        );
      }
    } catch (err) {
      if (isAbortError(err) || signal?.aborted) return;
      console.error("Error fetching dokumentasi:", err);
      setIsOnline(false);
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Koneksi gagal saat memuat foto dokumentasi.",
          "bidan/layanan/dokumentasi-list",
        ),
      );
    } finally {
      if (localController && abortControllerRef.current === localController) {
        abortControllerRef.current = null;
      }
      if (!signal?.aborted) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchDokumentasi(false, controller.signal);
    return () => {
      controller.abort();
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, [fetchDokumentasi]);

  const handleManualRefresh = useCallback(() => {
    void fetchDokumentasi(true);
  }, [fetchDokumentasi]);

  useRegisterHeaderSync({
    buttonId: "btn-refresh-dokumentasi",
    connectionText: isOnline
      ? "Tersinkron dengan data dokumentasi terbaru."
      : "Terputus — Periksa koneksi internet Anda.",
    isLoading: isRefreshing,
    isOnline,
    lastSyncTime,
    refreshLabel: "Segarkan",
    onRefresh: handleManualRefresh,
  });

  const isAtLimit = items.length >= MAX_DOKUMENTASI_ITEMS;

  const handleWarningSize = (message = ERROR_DOKUMENTASI_SIZE) => {
    setWarningModalMessage(message);
    setWarningModalOpen(true);
  };

  // Update foto pada record yang sudah ada
  const handleSaveSlot = async (slot_urutan: number, file: File): Promise<boolean> => {
    setFeedbackNotice(null);
    try {
      const formData = new FormData();
      formData.append("slot_urutan", slot_urutan.toString());
      formData.append("file", file);

      const res = await fetchClient("/api/bidan/layanan/dokumentasi", {
        method: "POST",
        body: formData,
        retries: 0,
        timeoutMs: 30_000,
        errorContext: "bidan/layanan/dokumentasi-save",
      });

      const json = await readJsonSafely<{
        success?: boolean;
        data?: dokumentasi_beranda;
        error?: string;
        message?: string;
      }>(res);

      if (!res.ok || !json?.success || !json.data) {
        const errorText = extractResponseErrorMessage(json, "Gagal menyimpan foto ke server.");
        if (errorText.includes(ERROR_DOKUMENTASI_SIZE)) {
          handleWarningSize(ERROR_DOKUMENTASI_SIZE);
        } else {
          setErrorMessage(errorText);
        }
        return false;
      }

      const updated: dokumentasi_beranda = json.data;
      setItems((prev) =>
        prev.map((item) => (item.slot_urutan === slot_urutan ? updated : item)),
      );
      notifyDokumentasiPublicSync({ action: "update", item: updated });
      setSuccessModalOpen(true);
      return true;
    } catch (err) {
      console.error("Error in handleSaveSlot:", err);
      const friendly = getFriendlyErrorMessage(
        err,
        "Gagal menyimpan foto ke server.",
        "bidan/layanan/dokumentasi-save",
      );
      setErrorMessage(friendly);
      throw new Error(friendly);
    }
  };

  // Tambah foto baru
  const handleOpenAddPhoto = () => {
    if (isAtLimit) return;
    setFeedbackNotice(null);
    setErrorMessage(null);
    setNewFile(null);
    setNewPreviewUrl(null);
    setNewCardError(null);
    setIsAddingPhoto(true);
  };

  const handleCancelAddPhoto = () => {
    setIsAddingPhoto(false);
    setNewFile(null);
    setNewPreviewUrl(null);
    setNewCardError(null);
  };

  const handleNewFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const validation = validateDokumentasiFile({
      name: file.name,
      size: file.size,
      type: file.type,
    });

    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      const sizeError = fieldErrors.size?.[0];
      if (file.size > MAX_DOKUMENTASI_FILE_SIZE || sizeError) {
        handleWarningSize(ERROR_DOKUMENTASI_SIZE);
      } else {
        handleWarningSize("Hanya file format .jpg dan .png yang diizinkan.");
      }
      return;
    }

    setNewFile(file);
    setNewPreviewUrl(URL.createObjectURL(file));
    setNewCardError(null);
  };

  const handleCreateNewPhoto = async () => {
    if (!newFile) {
      setNewCardError("Silakan pilih berkas foto terlebih dahulu.");
      return;
    }

    try {
      setIsCreating(true);
      setNewCardError(null);
      setErrorMessage(null);

      const formData = new FormData();
      formData.append("file", newFile);

      const res = await fetchClient("/api/bidan/layanan/dokumentasi", {
        method: "POST",
        body: formData,
        retries: 0,
        timeoutMs: 30_000,
        errorContext: "bidan/layanan/dokumentasi-create",
      });

      const json = await readJsonSafely<{
        success?: boolean;
        data?: dokumentasi_beranda;
        error?: string;
        message?: string;
      }>(res);

      if (!res.ok || !json?.success || !json.data) {
        const errorText = extractResponseErrorMessage(json, "Gagal menambahkan foto ke server.");
        if (errorText.includes(ERROR_DOKUMENTASI_SIZE)) {
          handleWarningSize(ERROR_DOKUMENTASI_SIZE);
        } else {
          setNewCardError(errorText);
        }
        return;
      }

      const created = json.data;
      setItems((prev) =>
        [...prev, created].sort((a, b) => a.slot_urutan - b.slot_urutan),
      );
      handleCancelAddPhoto();
      notifyDokumentasiPublicSync({ action: "create", item: created });
      setSuccessModalOpen(true);
    } catch (err) {
      console.error("Error in handleCreateNewPhoto:", err);
      setNewCardError(
        getFriendlyErrorMessage(
          err,
          "Gagal menambahkan foto ke server.",
          "bidan/layanan/dokumentasi-create",
        ),
      );
    } finally {
      setIsCreating(false);
    }
  };

  // Konfirmasi hapus foto
  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    setIsDeleting(true);
    setErrorMessage(null);
    setFeedbackNotice(null);

    try {
      const res = await fetchClient(
        `/api/bidan/layanan/dokumentasi?id=${encodeURIComponent(deletingItem.id)}`,
        {
          method: "DELETE",
          retries: 0,
          timeoutMs: 15_000,
          errorContext: "bidan/layanan/dokumentasi-delete",
        },
      );

      const json = await readJsonSafely<{
        success?: boolean;
        error?: string;
        message?: string;
      }>(res);

      if (!res.ok || !json?.success) {
        setErrorMessage(
          extractResponseErrorMessage(json, "Gagal menghapus foto dokumentasi."),
        );
        return;
      }

      const deletedId = deletingItem.id;
      setItems((prev) => prev.filter((item) => item.id !== deletedId));
      setDeletingItem(null);
      setFeedbackNotice("Foto dokumentasi berhasil dihapus dan halaman utama telah disinkronkan.");
      notifyDokumentasiPublicSync({ action: "delete", id: deletedId });
    } catch (err) {
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat menghapus foto dokumentasi.",
          "bidan/layanan/dokumentasi-delete",
        ),
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const renderAddPhotoCard = () => (
    <div
      style={revealStyle(0)}
      className={cn(
        "op-reveal relative flex flex-col justify-between rounded-2xl border-2 border-emerald-500/70 bg-white p-5 shadow-lg",
        "transition-[border-color,box-shadow] duration-300 ease-in-out hover:border-emerald-500",
      )}
      data-testid="dokumentasi-add-card"
    >
      <input
        ref={addFileInputRef}
        id="file-input-tambah-foto"
        type="file"
        accept=".jpg,.jpeg,.png,image/jpeg,image/png"
        className="hidden"
        onChange={handleNewFileChange}
      />

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 whitespace-nowrap">
            <Plus className="h-3.5 w-3.5" />
            Tambah Foto Baru
          </span>
        </div>

        <div className="relative h-48 w-full overflow-hidden rounded-xl border border-gray-200 bg-gray-50 shadow-inner">
          {newPreviewUrl ? (
            <div className="relative h-full w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={newPreviewUrl}
                alt="Preview Foto Baru"
                className="h-full w-full object-cover"
              />
              <div className="absolute top-2 left-2 rounded bg-emerald-600/90 px-2 py-0.5 text-[10px] font-medium text-white shadow">
                Foto Baru Terpilih
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => addFileInputRef.current?.click()}
              className="flex h-full w-full flex-col items-center justify-center p-4 text-center text-gray-500 hover:bg-emerald-50/40 hover:text-emerald-700 transition-colors"
            >
              <Upload className="h-8 w-8 mb-2 text-emerald-500/80" />
              <span className="text-xs font-semibold">Klik untuk pilih foto</span>
              <span className="text-[11px] text-muted-foreground mt-0.5">
                Format .jpg / .png • Maks 1 MB
              </span>
            </button>
          )}
        </div>

        <div>
          <Button
            id="btn-choose-file-tambah-foto"
            type="button"
            variant="outline"
            size="sm"
            className={cn(
              "w-full border-dashed border-gray-300 hover:border-emerald-500 hover:bg-emerald-50/50 hover:text-emerald-700",
              "transition-all duration-300 ease-in-out",
              newFile && "border-emerald-400 bg-emerald-50/30 text-emerald-800 font-medium",
            )}
            onClick={() => addFileInputRef.current?.click()}
            disabled={isCreating}
          >
            <Upload className="mr-1.5 h-4 w-4 stroke-[2]" />
            {newFile ? "Ganti Berkas Terpilih" : "Pilih Berkas Foto"}
          </Button>
          <p className="mt-1.5 text-[11px] text-muted-foreground text-center">
            Format: <strong>.jpg</strong> atau <strong>.png</strong> • Ukuran maks: <strong>1 MB</strong>
          </p>
        </div>

        {newCardError && (
          <div
            className="flex items-start gap-1.5 rounded-md bg-red-50 p-2 text-xs text-red-700 animate-in fade-in duration-200"
            role="alert"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-red-500 mt-0.5" />
            <span>{newCardError}</span>
          </div>
        )}
      </div>

      <div className="mt-5 flex items-center justify-end gap-2 border-t border-gray-100 pt-3">
        <Button
          id="btn-kembali-tambah-foto"
          type="button"
          variant="ghost"
          size="sm"
          className="text-gray-600 hover:bg-gray-100 hover:text-gray-900"
          onClick={handleCancelAddPhoto}
          disabled={isCreating}
        >
          <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
          Kembali
        </Button>

        <Button
          id="btn-simpan-tambah-foto"
          type="button"
          variant="default"
          size="sm"
          className="bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs"
          onClick={handleCreateNewPhoto}
          disabled={isCreating || !newFile}
        >
          {isCreating ? (
            <>
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin duration-500" />
              Menyimpan...
            </>
          ) : (
            <>
              <Check className="mr-1.5 h-3.5 w-3.5 stroke-[2.5]" />
              Simpan
            </>
          )}
        </Button>
      </div>
    </div>
  );

  return (
    <section
      aria-label="Panel Dokumentasi"
      className="space-y-4"
      id="panel-dokumentasi"
      role="tabpanel"
      tabIndex={0}
    >
      {/* Baris Aksi Tipis Kanan Atas (Tanpa Card Banner Memanjang) */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {isAtLimit && (
          <span className="text-xs font-medium text-muted-foreground">
            Maksimal {MAX_DOKUMENTASI_ITEMS} foto tercapai
          </span>
        )}
        <Button
          id="btn-tambah-foto"
          type="button"
          size="sm"
          onClick={handleOpenAddPhoto}
          disabled={isAtLimit || isAddingPhoto}
          className="h-9 rounded-xl px-4 text-xs font-semibold shadow-xs"
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Tambah Foto
        </Button>
      </div>

      {/* Feedback Hapus Sukses */}
      {feedbackNotice && (
        <div
          className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 animate-in fade-in"
          role="status"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{feedbackNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 underline text-xs"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Banner Error */}
      {errorMessage && (
        <div
          className="flex items-center justify-between rounded-xl bg-red-50 px-4 py-3 text-xs font-medium text-red-700 border border-red-200 animate-in fade-in"
          role="alert"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-red-500 hover:text-red-700 text-xs underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Grid Card Foto Dokumentasi Dinamis */}
      {isLoading ? (
        <OperationalCardSkeleton
          count={3}
          bodyRows={4}
          baseDelayMs={20}
          gridClassName="grid grid-cols-1 md:grid-cols-3 gap-6"
          cardClassName="min-h-[290px]"
        />
      ) : items.length === 0 && !isAddingPhoto ? (
        <div
          data-testid="dokumentasi-empty-state"
          className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-emerald-200 bg-white/80 px-6 py-12 text-center shadow-xs"
        >
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <ImageIcon className="h-6 w-6" />
          </div>
          <h3 className="text-sm sm:text-base font-bold text-gray-900">
            Belum ada foto dokumentasi
          </h3>
          <p className="mt-1 max-w-md text-xs sm:text-sm text-muted-foreground">
            Tambahkan foto kegiatan pertama untuk ditampilkan pada carousel Hero di halaman utama Posyandu Sida Mukti.
          </p>
          <Button
            id="btn-tambah-foto-empty"
            type="button"
            size="sm"
            onClick={handleOpenAddPhoto}
            className="mt-4 h-9 rounded-xl px-4 text-xs font-semibold"
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Tambah Foto Pertama
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {items.map((item, idx) => (
            <DokumentasiCard
              key={item.id}
              item={item}
              displayOrder={idx + 1}
              animationIndex={idx}
              onSave={handleSaveSlot}
              onDelete={setDeletingItem}
              onWarningSize={handleWarningSize}
            />
          ))}

          {isAddingPhoto && renderAddPhotoCard()}

          {!isAddingPhoto && !isAtLimit && items.length > 0 && (
            <button
              type="button"
              id="btn-card-tambah-foto"
              onClick={handleOpenAddPhoto}
              className={cn(
                "group flex min-h-[290px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-emerald-200 bg-white/60 p-6 text-center",
                "transition-all duration-300 ease-in-out",
                "hover:border-emerald-500 hover:bg-emerald-50/40 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1",
              )}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 transition-transform duration-300 group-hover:scale-105 group-hover:bg-primary group-hover:text-white">
                <Plus className="h-6 w-6" />
              </div>
              <span className="text-sm font-bold text-gray-800 group-hover:text-emerald-700">
                Tambah Foto
              </span>
              <span className="text-xs text-muted-foreground">
                .jpg / .png • Maks 1 MB
              </span>
            </button>
          )}
        </div>
      )}

      {/* Modal Konfirmasi Hapus */}
      <ActionDeleteModal
        isOpen={Boolean(deletingItem)}
        onClose={() => {
          if (!isDeleting) setDeletingItem(null);
        }}
        onConfirm={handleConfirmDelete}
        isDeleting={isDeleting}
      />

      {/* Modal Peringatan Batas File 1 MB */}
      <DokumentasiWarningModal
        isOpen={warningModalOpen}
        onClose={() => setWarningModalOpen(false)}
        message={warningModalMessage}
      />

      {/* Modal Notifikasi Sukses Simpan */}
      <DokumentasiNotificationModal
        isOpen={successModalOpen}
        onClose={() => setSuccessModalOpen(false)}
        message="Halaman landing page diperbarui."
      />
    </section>
  );
}
