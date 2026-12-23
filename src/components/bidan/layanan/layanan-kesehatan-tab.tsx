"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { HeartPulse } from "lucide-react";
import {
  formatHeaderSyncTimeWib,
  useRegisterHeaderSync,
} from "@/components/header-sync-provider";
import { LayananKesehatanCard } from "./layanan-kesehatan-card";
import { OP_REVEAL_DELAY, revealStyle, skeletonStaggerStyle } from "@/components/ui/stagger";
import { LayananKesehatanEditModal } from "./layanan-kesehatan-edit-modal";
import { UnsavedDraftModal } from "./unsaved-draft-modal";
import { LayananNotificationModal } from "./layanan-notification-modal";
import { useLayananDrafts, isDraftDiffers, type LayananDraftData } from "./use-layanan-drafts";
import type { layanan_kesehatan } from "@prisma/client";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
} from "@/lib/fetch-client";

// Data canonical fallback jika data DB sedang dimuat atau kosong
const DEFAULT_SERVICES: layanan_kesehatan[] = [
  {
    id: 1,
    kategori_layanan: "KESEHATAN_IBU_DAN_ANAK",
    judul_layanan: "Kesehatan Ibu & Anak",
    deskripsi_layanan:
      "Layanan pemeriksaan kesehatan ibu hamil, ibu nifas, ibu menyusui, bayi, balita, dan anak prasekolah di posyandu.",
    updated_at: null,
  },
  {
    id: 2,
    kategori_layanan: "LAYANAN_IMUNISASI_DASAR",
    judul_layanan: "Layanan Imunisasi Dasar",
    deskripsi_layanan:
      "Layanan imunisasi dasar lengkap bagi bayi dan balita sesuai jadwal imunisasi nasional untuk mencegah penyakit berbahaya.",
    updated_at: null,
  },
  {
    id: 3,
    kategori_layanan: "SKRINING_KESEHATAN_USIA_PRODUKTIF",
    judul_layanan: "Skrining Kesehatan Usia Produktif",
    deskripsi_layanan:
      "Skrining kesehatan rutin bagi remaja dan dewasa usia produktif untuk deteksi dini penyakit tidak menular dan gangguan kesehatan jiwa.",
    updated_at: null,
  },
  {
    id: 4,
    kategori_layanan: "KESEHATAN_LANSIA",
    judul_layanan: "Kesehatan Lansia",
    deskripsi_layanan:
      "Pelayanan kesehatan, pemantauan kebugaran, dan pendampingan lansia untuk menjaga kesehatan di usia lanjut.",
    updated_at: null,
  },
];

export function LayananKesehatanTab() {
  const [items, setItems] = useState<layanan_kesehatan[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [lastSyncTime, setLastSyncTime] = useState("");
  const abortControllerRef = useRef<AbortController | null>(null);
  const [editingItem, setEditingItem] = useState<layanan_kesehatan | null>(null);
  const [activeDraftValues, setActiveDraftValues] = useState<{
    judul_layanan: string;
    deskripsi_layanan: string;
  } | null>(null);

  // Modal States
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDraftModalOpen, setIsDraftModalOpen] = useState(false);
  const [pendingDraftItem, setPendingDraftItem] = useState<layanan_kesehatan | null>(null);
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);

  const { draftsMap, getDraft, saveDraft, clearDraft, refreshDrafts } =
    useLayananDrafts("bidan");

  // Sinkronisasi status online/offline browser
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

  // Fetch data dari API (quiet=true untuk refresh manual agar kartu tidak berubah menjadi skeleton)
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

      const res = await fetchClient("/api/bidan/layanan/kesehatan", {
        cache: "no-store",
        retries: 1,
        timeoutMs: 12_000,
        signal,
        errorContext: "bidan/layanan/kesehatan-list",
      });
      const data = await readJsonSafely<{ success?: boolean; data?: layanan_kesehatan[] }>(res);
      if (signal?.aborted) return;

      if (res.ok && data?.success && Array.isArray(data.data) && data.data.length > 0) {
        setItems(data.data);
        setIsOnline(true);
        setLastSyncTime(formatHeaderSyncTimeWib());
      } else {
        setIsOnline(false);
        setItems((prev) => (prev.length > 0 ? prev : DEFAULT_SERVICES));
      }
    } catch (e) {
      if (isAbortError(e) || signal?.aborted) return;
      console.warn("Failed to fetch layanan kesehatan:", e);
      setIsOnline(false);
      setItems((prev) => (prev.length > 0 ? prev : DEFAULT_SERVICES));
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

  // Handle Klik Edit pada Card (§2.2, §2.8)
  const handleEditClick = (item: layanan_kesehatan) => {
    const existingDraft = getDraft(item.id);
    const differs = isDraftDiffers(existingDraft, item);

    if (existingDraft && differs) {
      // Ada draft belum disimpan -> Tampilkan Dialog Konfirmasi (§2.8)
      setPendingDraftItem(item);
      setIsDraftModalOpen(true);
    } else {
      // Tidak ada draft -> Buka modal edit dengan data database asli
      setEditingItem(item);
      setActiveDraftValues(null);
      setIsEditModalOpen(true);
    }
  };

  // Pilihan "Lanjutkan" pada dialog perubahan belum disimpan (§2.8.2)
  const handleDraftLanjutkan = () => {
    if (!pendingDraftItem) return;
    const existingDraft = getDraft(pendingDraftItem.id);
    setIsDraftModalOpen(false);
    setEditingItem(pendingDraftItem);
    setActiveDraftValues(
      existingDraft
        ? {
            judul_layanan: existingDraft.judul_layanan,
            deskripsi_layanan: existingDraft.deskripsi_layanan,
          }
        : null
    );
    setIsEditModalOpen(true);
    setPendingDraftItem(null);
  };

  // Pilihan "Tidak" pada dialog perubahan belum disimpan (§2.8.1)
  const handleDraftTidak = () => {
    if (!pendingDraftItem) return;
    // Hapus draft sebelumnya (§2.8.1)
    clearDraft(pendingDraftItem.id);
    setIsDraftModalOpen(false);
    // Buka modal edit dengan data DB asli (mengetik ulang dari awal)
    setEditingItem(pendingDraftItem);
    setActiveDraftValues(null);
    setIsEditModalOpen(true);
    setPendingDraftItem(null);
  };

  // Simpan perubahan ke Backend (§2.4)
  const handleSaveEdit = async (
    id: number,
    formData: { judul_layanan: string; deskripsi_layanan: string }
  ): Promise<boolean> => {
    try {
      const res = await fetchClient("/api/bidan/layanan/kesehatan", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          judul_layanan: formData.judul_layanan,
          deskripsi_layanan: formData.deskripsi_layanan,
        }),
        retries: 0,
        timeoutMs: 15_000,
        errorContext: "bidan/layanan/kesehatan-save",
      });

      const json = await readJsonSafely<{
        success?: boolean;
        data?: layanan_kesehatan;
        error?: string;
        message?: string;
      }>(res);

      if (!res.ok || !json?.success || !json.data) {
        throw new Error(
          extractResponseErrorMessage(json, "Gagal menyimpan perubahan."),
        );
      }

      // 1. Bersihkan draft yang tersimpan di storage (§2.4 point 3)
      clearDraft(id);

      const savedItem = json.data;

      // 2. Perbarui state lokal
      setItems((prev) =>
        prev.map((it) => (it.id === id ? savedItem : it))
      );

      // 3. Tutup modal edit
      setIsEditModalOpen(false);
      setEditingItem(null);
      setActiveDraftValues(null);

      // 4. Tampilkan pop-up notifikasi (§2.4 point 5)
      setIsSuccessModalOpen(true);

      // 5. Trigger event sinkronisasi real-time lintas-tab/landing page (§1.2, §5.1)
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("sida_mukti_layanan_updated", {
            detail: json.data,
          })
        );
      }

      return true;
    } catch (error) {
      const friendly = getFriendlyErrorMessage(
        error,
        "Terjadi kesalahan saat menyimpan data.",
        "bidan/layanan/kesehatan-save",
      );
      throw new Error(friendly);
    }
  };

  // Bidan meninggalkan penyuntingan via Kembali atau Tutup (§2.7)
  const handleCloseEdit = (currentValues?: {
    judul_layanan: string;
    deskripsi_layanan: string;
  }) => {
    if (editingItem && currentValues) {
      // Simpan perubahan sebagai draft jika berbeda dari nilai tersimpan (§2.7)
      const hasDiff =
        currentValues.judul_layanan !== editingItem.judul_layanan ||
        currentValues.deskripsi_layanan !== editingItem.deskripsi_layanan;

      if (hasDiff) {
        saveDraft(editingItem.id, currentValues);
      }
    }
    setIsEditModalOpen(false);
    setEditingItem(null);
    setActiveDraftValues(null);
  };

  return (
    <section
      aria-label="Panel Layanan Kesehatan"
      className="space-y-6"
      id="panel-layanan-kesehatan"
      role="tabpanel"
      tabIndex={0}
    >
      {/* Top Banner Info Layanan Kesehatan */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.banner)}
        className="op-reveal flex flex-row items-center gap-2.5 sm:gap-3 rounded-2xl border bg-card p-3.5 sm:px-5 sm:py-3.5 shadow-xs"
      >
        <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <HeartPulse className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
        </div>
        <div className="min-w-0">
          <h2 className="text-xs sm:text-sm md:text-base font-bold text-foreground leading-tight whitespace-nowrap">
            Layanan Kesehatan Posyandu
          </h2>
        </div>
      </div>

      {/* Grid Card View — §2.2, _Global/03.md §13.2
          Desktop: 4 kolom horizontal (lg:grid-cols-4)
          Tablet/Mobile: 2 kolom (sm:grid-cols-2)
          Fluid scale & uniform height per row (items-stretch) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 items-stretch">
        {isLoading && items.length === 0
          ? Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                style={skeletonStaggerStyle(index * 45)}
                className="skeleton-stagger flex flex-col justify-between h-[230px] rounded-2xl bg-card p-5 sm:p-6 border border-border/80 shadow-xs"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="h-12 w-12 rounded-xl shimmer-soft" />
                    <div className="h-5 w-24 rounded-full shimmer-soft" />
                  </div>
                  <div className="h-5 w-3/4 rounded shimmer-soft" />
                  <div className="space-y-2">
                    <div className="h-3.5 w-full rounded shimmer-soft" />
                    <div className="h-3.5 w-4/5 rounded shimmer-soft" />
                  </div>
                </div>
                <div className="mt-5 pt-3 border-t border-border/50 flex items-center justify-between">
                  <div className="h-3 w-24 rounded shimmer-soft" />
                  <div className="h-8 w-8 rounded-full shimmer-soft" />
                </div>
              </div>
            ))
          : items.map((item, index) => {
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
                />
              );
            })}
      </div>

      {/* Modal Penyuntingan (§2.3, §2.5, §2.6) */}
      <LayananKesehatanEditModal
        isOpen={isEditModalOpen}
        item={editingItem}
        initialValues={activeDraftValues}
        onClose={handleCloseEdit}
        onSave={handleSaveEdit}
        onDraftChange={(id, data) => saveDraft(id, data)}
      />

      {/* Modal Konfirmasi Perubahan Belum Disimpan (§2.8) */}
      <UnsavedDraftModal
        isOpen={isDraftModalOpen}
        onClose={() => {
          setIsDraftModalOpen(false);
          setPendingDraftItem(null);
        }}
        onLanjutkan={handleDraftLanjutkan}
        onTidak={handleDraftTidak}
      />

      {/* Pop-up Notifikasi Sukses Simpan (§2.4 point 5) */}
      <LayananNotificationModal
        isOpen={isSuccessModalOpen}
        onClose={() => setIsSuccessModalOpen(false)}
        message="Halaman landing page diperbarui."
      />
    </section>
  );
}
