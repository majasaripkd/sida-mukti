"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Image as ImageIcon, AlertCircle } from "lucide-react";
import {
  formatHeaderSyncTimeWib,
  useRegisterHeaderSync,
} from "@/components/header-sync-provider";
import { OperationalCardSkeleton, OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";
import { DokumentasiCard } from "./dokumentasi-card";
import { DokumentasiWarningModal } from "./dokumentasi-warning-modal";
import { DokumentasiNotificationModal } from "./dokumentasi-notification-modal";
import { ERROR_DOKUMENTASI_SIZE } from "@/lib/validations/schema";
import type { dokumentasi_beranda } from "@prisma/client";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
} from "@/lib/fetch-client";

const DEFAULT_SLOTS: dokumentasi_beranda[] = [
  {
    id: 1,
    slot_urutan: 1,
    foto_path: "/dokumentasi/placeholder-1.jpg",
    updated_at: null,
  },
  {
    id: 2,
    slot_urutan: 2,
    foto_path: "/dokumentasi/placeholder-2.jpg",
    updated_at: null,
  },
  {
    id: 3,
    slot_urutan: 3,
    foto_path: "/dokumentasi/placeholder-3.jpg",
    updated_at: null,
  },
  {
    id: 4,
    slot_urutan: 4,
    foto_path: "/dokumentasi/placeholder-4.jpg",
    updated_at: null,
  },
  {
    id: 5,
    slot_urutan: 5,
    foto_path: "/dokumentasi/placeholder-5.jpg",
    updated_at: null,
  },
];

/**
 * DokumentasiTab — Dokumen Spesifik §4.1–§4.7 & §5.3, _Global/03.md §13.2
 *
 * Pusat kendali visual untuk mengelola 3 slot foto dokumentasi murni carousel Beranda publik.
 * - §4.2: Tepat 3 layout Card View sejajar.
 * - §4.3: Mode penyuntingan melalui transisi card in-place.
 * - §4.4: Pemilihan file foto lokal.
 * - §4.5 & §4.6: Format .jpg/.png, batas maksimal 1 MB dengan pop-up "Batas max file 1 MB".
 * - §4.7: Tombol Simpan & Kembali di pojok kanan bawah.
 * - §5.3: Integrasi dan sinkronisasi real-time ke landing page publik.
 */
export function DokumentasiTab() {
  const [items, setItems] = useState<dokumentasi_beranda[]>(DEFAULT_SLOTS);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [lastSyncTime, setLastSyncTime] = useState("");
  const abortControllerRef = useRef<AbortController | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Modal states
  const [warningModalOpen, setWarningModalOpen] = useState(false);
  const [warningModalMessage, setWarningModalMessage] = useState<string>(ERROR_DOKUMENTASI_SIZE);
  const [successModalOpen, setSuccessModalOpen] = useState(false);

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

  // Mengambil data 3 slot dokumentasi dari backend API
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

      if (res.ok && json?.success && Array.isArray(json.data) && json.data.length > 0) {
        // Pastikan terurut berdasarkan slot_urutan 1, 2, 3 (§23.3)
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

  // Handler peringatan file (misal melebihi 1 MB) -> tampilkan pop-up §4.6
  const handleWarningSize = (message = ERROR_DOKUMENTASI_SIZE) => {
    setWarningModalMessage(message);
    setWarningModalOpen(true);
  };

  // Handler penyimpanan foto baru untuk slot tertentu (§4.7.1, §5.3)
  const handleSaveSlot = async (slot_urutan: number, file: File): Promise<boolean> => {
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

      // Update state lokal
      const updated: dokumentasi_beranda = json.data;
      setItems((prev) =>
        prev.map((item) => (item.slot_urutan === slot_urutan ? updated : item)),
      );

      // Sinkronisasi Real-Time ke Landing Page Publik (_Global/01.md §1.2, §5.3)
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("sida_mukti_dokumentasi_updated", { detail: updated }),
        );
        try {
          localStorage.setItem(
            "sida_mukti_dokumentasi_sync_ts",
            Date.now().toString(),
          );
        } catch {
          // ignore localStorage access error
        }
      }

      // Buka modal notifikasi sukses (§4.7.1, §5.3)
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

  return (
    <section
      aria-label="Panel Dokumentasi"
      className="space-y-6"
      id="panel-dokumentasi"
      role="tabpanel"
      tabIndex={0}
    >
      {/* Header Info Panel */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.banner)}
        className="op-reveal flex flex-row items-center gap-2.5 sm:gap-3 rounded-2xl border border-gray-200 bg-white p-3.5 sm:px-5 sm:py-3.5 shadow-xs"
      >
        <div className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 shadow-inner shrink-0">
          <ImageIcon className="h-4.5 w-4.5 sm:h-5 sm:w-5 stroke-[1.75]" />
        </div>
        <div className="min-w-0">
          <h2 className="text-xs sm:text-sm md:text-base font-bold text-gray-900 leading-tight whitespace-nowrap">
            Dokumentasi
          </h2>
        </div>
      </div>

      {/* Banner Error (jika ada) */}
      {errorMessage && (
        <div
          className="flex items-center justify-between rounded-xl bg-red-50 p-4 text-xs font-medium text-red-700 border border-red-200 animate-in fade-in"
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

      {/* Tampilan 3 Layout Card View Sejajar (§4.2, _Global/03.md §13.2 Responsive Grid) */}
      {isLoading ? (
        <OperationalCardSkeleton
          count={3}
          bodyRows={4}
          baseDelayMs={20}
          gridClassName="grid grid-cols-1 md:grid-cols-3 gap-6"
          cardClassName="min-h-[290px]"
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {items.map((item, idx) => (
            <DokumentasiCard
              key={item.slot_urutan}
              item={item}
              animationIndex={idx}
              onSave={handleSaveSlot}
              onWarningSize={handleWarningSize}
            />
          ))}
        </div>
      )}

      {/* Modal Peringatan Batas File 1 MB (§4.6) */}
      <DokumentasiWarningModal
        isOpen={warningModalOpen}
        onClose={() => setWarningModalOpen(false)}
        message={warningModalMessage}
      />

      {/* Modal Notifikasi Sukses Simpan (§4.7.1, §5.3) */}
      <DokumentasiNotificationModal
        isOpen={successModalOpen}
        onClose={() => setSuccessModalOpen(false)}
        message="Halaman landing page diperbarui."
      />
    </section>
  );
}
