"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Plus, AlertCircle, CheckCircle2, HeartPulse, Stethoscope } from "lucide-react";
import {
  formatHeaderSyncTimeWib,
  useRegisterHeaderSync,
} from "@/components/header-sync-provider";
import { Button } from "@/components/ui/button";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { ActionDeleteModal } from "@/components/ui/action-delete-modal";
import { LayananKesehatanCard } from "./layanan-kesehatan-card";
import { skeletonStaggerStyle } from "@/components/ui/stagger";
import {
  LayananKesehatanEditModal,
  type LayananFormValues,
} from "./layanan-kesehatan-edit-modal";
import { UnsavedDraftModal } from "./unsaved-draft-modal";
import { LayananNotificationModal } from "./layanan-notification-modal";
import { useLayananDrafts, isDraftDiffers } from "./use-layanan-drafts";
import { MAX_LAYANAN_KESEHATAN_ITEMS } from "@/lib/validations/schema";
import type { layanan_kesehatan } from "@prisma/client";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
} from "@/lib/fetch-client";

function notifyLayananPublicSync(detail?: unknown): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("sida_mukti_layanan_updated", { detail }),
  );
  try {
    localStorage.setItem("sida_mukti_layanan_sync_ts", Date.now().toString());
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
}

export interface LayananKesehatanTabProps {
  /** Tampilkan MenuHeaderCard terintegrasi dengan tombol aksi (default: true). */
  showMenuHeader?: boolean;
}

export function LayananKesehatanTab({
  showMenuHeader = true,
}: Readonly<LayananKesehatanTabProps> = {}) {
  const [items, setItems] = useState<layanan_kesehatan[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [lastSyncTime, setLastSyncTime] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Modal Tambah / Edit States
  const [modalMode, setModalMode] = useState<"create" | "edit">("edit");
  const [editingItem, setEditingItem] = useState<layanan_kesehatan | null>(null);
  const [activeDraftValues, setActiveDraftValues] = useState<{
    judul_layanan: string;
    deskripsi_layanan: string;
    label_fokus?: string | null;
    ikon_key?: string | null;
  } | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  // Draft & Notification States
  const [isDraftModalOpen, setIsDraftModalOpen] = useState(false);
  const [pendingDraftItem, setPendingDraftItem] = useState<layanan_kesehatan | null>(null);
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);

  // Delete States
  const [deletingItem, setDeletingItem] = useState<layanan_kesehatan | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const { draftsMap, getDraft, saveDraft, clearDraft } = useLayananDrafts("bidan");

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

  const fetchLayanan = useCallback(async (quiet = false, externalSignal?: AbortSignal) => {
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
      if (quiet) setIsRefreshing(true);
      else setIsLoading(true);
      setErrorMessage(null);

      const res = await fetchClient("/api/bidan/layanan/kesehatan", {
        cache: "no-store",
        retries: 1,
        timeoutMs: 12_000,
        signal,
        errorContext: "bidan/layanan/kesehatan-list",
      });
      const data = await readJsonSafely<{
        success?: boolean;
        data?: layanan_kesehatan[];
        error?: string;
        message?: string;
      }>(res);
      if (signal?.aborted) return;

      if (res.ok && data?.success && Array.isArray(data.data)) {
        setItems(data.data);
        setIsOnline(true);
        setLastSyncTime(formatHeaderSyncTimeWib());
      } else {
        setIsOnline(false);
        setErrorMessage(
          extractResponseErrorMessage(data, "Gagal memuat daftar layanan kesehatan."),
        );
      }
    } catch (e) {
      if (isAbortError(e) || signal?.aborted) return;
      console.warn("Failed to fetch layanan kesehatan:", e);
      setIsOnline(false);
      setErrorMessage(
        getFriendlyErrorMessage(
          e,
          "Koneksi gagal saat memuat daftar layanan kesehatan.",
          "bidan/layanan/kesehatan-list",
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
    void fetchLayanan(false, controller.signal);
    return () => {
      controller.abort();
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, [fetchLayanan]);

  const handleManualRefresh = useCallback(() => {
    void fetchLayanan(true);
  }, [fetchLayanan]);

  useRegisterHeaderSync({
    buttonId: "btn-refresh-layanan-kesehatan",
    connectionText: isOnline
      ? "Tersinkron dengan data layanan kesehatan terbaru."
      : "Terputus — Periksa koneksi internet Anda.",
    isLoading: isRefreshing,
    isOnline,
    lastSyncTime,
    refreshLabel: "Segarkan",
    onRefresh: handleManualRefresh,
  });

  const isAtLimit = items.length >= MAX_LAYANAN_KESEHATAN_ITEMS;

  // Buka modal Tambah Layanan
  const handleAddClick = () => {
    if (isAtLimit) return;
    setFeedbackNotice(null);
    setErrorMessage(null);
    setModalMode("create");
    setEditingItem(null);
    setActiveDraftValues(null);
    setIsEditModalOpen(true);
  };

  // Buka modal Edit Layanan (cek draft lokal dulu)
  const handleEditClick = (item: layanan_kesehatan) => {
    setFeedbackNotice(null);
    const existingDraft = getDraft(item.id);
    const differs = isDraftDiffers(existingDraft, item);

    if (existingDraft && differs) {
      setPendingDraftItem(item);
      setIsDraftModalOpen(true);
    } else {
      setModalMode("edit");
      setEditingItem(item);
      setActiveDraftValues(null);
      setIsEditModalOpen(true);
    }
  };

  const handleDraftLanjutkan = () => {
    if (!pendingDraftItem) return;
    const existingDraft = getDraft(pendingDraftItem.id);
    setIsDraftModalOpen(false);
    setModalMode("edit");
    setEditingItem(pendingDraftItem);
    setActiveDraftValues(
      existingDraft
        ? {
            judul_layanan: existingDraft.judul_layanan,
            deskripsi_layanan: existingDraft.deskripsi_layanan,
            label_fokus: existingDraft.label_fokus,
            ikon_key: existingDraft.ikon_key,
          }
        : null,
    );
    setIsEditModalOpen(true);
    setPendingDraftItem(null);
  };

  const handleDraftTidak = () => {
    if (!pendingDraftItem) return;
    clearDraft(pendingDraftItem.id);
    setIsDraftModalOpen(false);
    setModalMode("edit");
    setEditingItem(pendingDraftItem);
    setActiveDraftValues(null);
    setIsEditModalOpen(true);
    setPendingDraftItem(null);
  };

  // Simpan Tambah atau Edit ke backend
  const handleSave = async (
    id: number | null,
    formData: LayananFormValues,
  ): Promise<boolean> => {
    const isCreate = id === null;
    try {
      const res = await fetchClient("/api/bidan/layanan/kesehatan", {
        method: isCreate ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isCreate ? formData : { id, ...formData }),
        retries: 0,
        timeoutMs: 15_000,
        errorContext: isCreate
          ? "bidan/layanan/kesehatan-create"
          : "bidan/layanan/kesehatan-save",
      });

      const json = await readJsonSafely<{
        success?: boolean;
        data?: layanan_kesehatan;
        error?: string;
        message?: string;
      }>(res);

      if (!res.ok || !json?.success || !json.data) {
        throw new Error(
          extractResponseErrorMessage(
            json,
            isCreate ? "Gagal menambahkan layanan kesehatan." : "Gagal menyimpan perubahan.",
          ),
        );
      }

      const savedItem = json.data;
      if (isCreate) {
        setItems((prev) => [...prev, savedItem]);
      } else {
        clearDraft(id);
        setItems((prev) => prev.map((it) => (it.id === id ? savedItem : it)));
      }

      setIsEditModalOpen(false);
      setEditingItem(null);
      setActiveDraftValues(null);
      setIsSuccessModalOpen(true);
      notifyLayananPublicSync({ action: isCreate ? "create" : "update", item: savedItem });

      return true;
    } catch (error) {
      const friendly = getFriendlyErrorMessage(
        error,
        "Terjadi kesalahan saat menyimpan data.",
        isCreate ? "bidan/layanan/kesehatan-create" : "bidan/layanan/kesehatan-save",
      );
      throw new Error(friendly);
    }
  };

  const handleCloseEdit = (currentValues?: LayananFormValues) => {
    if (modalMode === "edit" && editingItem && currentValues) {
      const hasDiff =
        currentValues.judul_layanan !== editingItem.judul_layanan ||
        currentValues.deskripsi_layanan !== editingItem.deskripsi_layanan ||
        (currentValues.label_fokus ?? "") !== (editingItem.label_fokus ?? "") ||
        (currentValues.ikon_key ?? "") !== (editingItem.ikon_key ?? "");

      if (hasDiff) {
        saveDraft(editingItem.id, currentValues);
      }
    }
    setIsEditModalOpen(false);
    setEditingItem(null);
    setActiveDraftValues(null);
  };

  // Konfirmasi Hapus melalui ActionDeleteModal
  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    setIsDeleting(true);
    setErrorMessage(null);
    setFeedbackNotice(null);

    try {
      const res = await fetchClient(
        `/api/bidan/layanan/kesehatan?id=${encodeURIComponent(deletingItem.id)}`,
        {
          method: "DELETE",
          retries: 0,
          timeoutMs: 15_000,
          errorContext: "bidan/layanan/kesehatan-delete",
        },
      );

      const json = await readJsonSafely<{
        success?: boolean;
        error?: string;
        message?: string;
      }>(res);

      if (!res.ok || !json?.success) {
        setErrorMessage(
          extractResponseErrorMessage(json, "Gagal menghapus layanan kesehatan."),
        );
        return;
      }

      const deletedId = deletingItem.id;
      clearDraft(deletedId);
      setItems((prev) => prev.filter((it) => it.id !== deletedId));
      setDeletingItem(null);
      setFeedbackNotice("Layanan kesehatan berhasil dihapus dan halaman utama telah disinkronkan.");
      notifyLayananPublicSync({ action: "delete", id: deletedId });
    } catch (error) {
      setErrorMessage(
        getFriendlyErrorMessage(
          error,
          "Terjadi kesalahan saat menghapus layanan kesehatan.",
          "bidan/layanan/kesehatan-delete",
        ),
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const actionControls = (
    <>
      {isAtLimit && (
        <span className="w-full text-left text-xs font-medium text-muted-foreground sm:w-auto sm:text-right">
          Maksimal {MAX_LAYANAN_KESEHATAN_ITEMS} layanan tercapai
        </span>
      )}
      <Button
        id="btn-tambah-layanan"
        type="button"
        size="sm"
        onClick={handleAddClick}
        disabled={isAtLimit}
        className="h-9 w-full rounded-xl px-4 text-xs font-semibold shadow-xs sm:w-auto"
      >
        <Plus className="mr-1.5 h-4 w-4" />
        Tambah Layanan
      </Button>
    </>
  );

  return (
    <section
      aria-label="Panel Layanan Kesehatan"
      className="space-y-4"
      id="panel-layanan-kesehatan"
      role="tabpanel"
      tabIndex={0}
    >
      {/* Header Terintegrasi (Mode Submenu) atau Baris Aksi Ringkas (Mode Tab Default) */}
      {showMenuHeader ? (
        <MenuHeaderCard
          icon={Stethoscope}
          title="Layanan Kesehatan"
          description="Kelola kartu layanan kesehatan yang tampil di halaman beranda publik."
          actions={actionControls}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {actionControls}
        </div>
      )}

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

      {/* Grid Card View Dinamis */}
      {isLoading && items.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5 items-stretch">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              style={skeletonStaggerStyle(index * 45)}
              className="skeleton-stagger flex flex-col justify-between h-[230px] rounded-2xl bg-card p-5 sm:p-6 border border-border/80 shadow-xs"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="h-11 w-11 rounded-xl shimmer-soft" />
                  <div className="h-5 w-24 rounded-full shimmer-soft" />
                </div>
                <div className="h-5 w-3/4 rounded shimmer-soft" />
                <div className="space-y-2">
                  <div className="h-3.5 w-full rounded shimmer-soft" />
                  <div className="h-3.5 w-4/5 rounded shimmer-soft" />
                </div>
              </div>
              <div className="mt-5 pt-3 border-t border-border/50 flex items-center justify-end gap-2">
                <div className="h-8 w-8 rounded-full shimmer-soft" />
                <div className="h-8 w-8 rounded-full shimmer-soft" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div
          data-testid="layanan-empty-state"
          className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-emerald-200 bg-white/80 px-6 py-12 text-center shadow-xs"
        >
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <HeartPulse className="h-6 w-6" />
          </div>
          <h3 className="text-sm sm:text-base font-bold text-gray-900">
            Belum ada layanan kesehatan
          </h3>
          <p className="mt-1 max-w-md text-xs sm:text-sm text-muted-foreground">
            Tambahkan layanan kesehatan pertama agar informasi layanan tampil di halaman utama Posyandu Sida Mukti.
          </p>
          <Button
            id="btn-tambah-layanan-empty"
            type="button"
            size="sm"
            onClick={handleAddClick}
            className="mt-4 h-9 rounded-xl px-4 text-xs font-semibold"
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Tambah Layanan Pertama
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5 items-stretch">
          {items.map((item, index) => {
            const draft = draftsMap[item.id] || getDraft(item.id);
            const hasUnsaved = isDraftDiffers(draft, item);

            return (
              <LayananKesehatanCard
                key={item.id}
                item={item}
                focusIndex={index + 1}
                animationIndex={index}
                hasUnsavedDraft={hasUnsaved}
                onEdit={handleEditClick}
                onDelete={setDeletingItem}
              />
            );
          })}
        </div>
      )}

      {/* Modal Tambah / Edit Layanan */}
      <LayananKesehatanEditModal
        isOpen={isEditModalOpen}
        mode={modalMode}
        item={editingItem}
        initialValues={activeDraftValues}
        onClose={handleCloseEdit}
        onSave={handleSave}
        onDraftChange={(id, data) => saveDraft(id, data)}
      />

      {/* Modal Konfirmasi Perubahan Belum Disimpan */}
      <UnsavedDraftModal
        isOpen={isDraftModalOpen}
        onClose={() => {
          setIsDraftModalOpen(false);
          setPendingDraftItem(null);
        }}
        onLanjutkan={handleDraftLanjutkan}
        onTidak={handleDraftTidak}
      />

      {/* Modal Konfirmasi Hapus */}
      <ActionDeleteModal
        isOpen={Boolean(deletingItem)}
        onClose={() => {
          if (!isDeleting) setDeletingItem(null);
        }}
        onConfirm={handleConfirmDelete}
        isDeleting={isDeleting}
      />

      {/* Pop-up Notifikasi Sukses Simpan */}
      <LayananNotificationModal
        isOpen={isSuccessModalOpen}
        onClose={() => setIsSuccessModalOpen(false)}
        message="Halaman landing page diperbarui."
      />
    </section>
  );
}
