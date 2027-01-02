"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Plus,
  Calendar,
  CalendarDays,
  AlertCircle,
  FileDown,
  Check,
  ArrowLeft,
  MessageSquare,
  Download,
} from "lucide-react";
import {
  formatHeaderSyncTimeWib,
  useRegisterHeaderSync,
} from "@/components/header-sync-provider";
import { Button } from "@/components/ui/button";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { ActionDeleteModal } from "@/components/ui/action-delete-modal";
import { OperationalCardSkeleton, revealStyle } from "@/components/ui/stagger";
import { JadwalPosyanduCard } from "./jadwal-posyandu-card";
import { JadwalPosyanduForm } from "./jadwal-posyandu-form";
import {
  JadwalNotificationModal,
  type JadwalNotificationAction,
} from "./jadwal-notification-modal";
import { cn } from "@/lib/utils";
import {
  generateHtmlDokumenPdf,
  generatePdfBinary,
  isMobileOrTabletDevice,
  unduhDokumenPdfLokal,
  type UkuranKertasPdf,
  type DokumenPdfPosyandu,
} from "@/lib/pdf";
import type { JadwalPosyanduItem, RwSasaran } from "@/lib/validations/schema";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
} from "@/lib/fetch-client";

const MODAL_UKURAN_OPTIONS: UkuranKertasPdf[] = ["A4", "A5"];

/**
 * Pengurutan Otomatis Canonical (§3.7):
 * tanggal ASC -> jam_buka ASC -> created_at ASC
 */
function sortJadwalList(list: JadwalPosyanduItem[]): JadwalPosyanduItem[] {
  return [...list].sort((a, b) => {
    // 1. Urutan utama: tanggal ASC
    if (a.tanggalRaw !== b.tanggalRaw) {
      return a.tanggalRaw.localeCompare(b.tanggalRaw);
    }
    // 2. Jika tanggal sama: jam_buka ASC
    if (a.jamBuka !== b.jamBuka) {
      return a.jamBuka.localeCompare(b.jamBuka);
    }
    // 3. Jika tanggal dan jam_buka sama: created_at ASC
    const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return dateA - dateB;
  });
}

/**
 * JadwalPosyanduTab — §3. TAB JADWAL POSYANDU
 *
 * Pusat kendali pengelolaan jadwal operasional Posyandu Sida Mukti:
 * - §3.1: Kontrol panel jadwal aktif, terintegrasi ke Landing Page publik.
 * - §3.2: Tampilan Card View jadwal aktif dengan tombol Edit dan Hapus.
 * - §3.3: Tombol Tambah Jadwal di sudut kanan atas.
 * - §3.4 & §3.5: Formulir tambah/edit dengan Datepicker, read-only Hari, Spinner Time Picker, Dropdown RW.
 * - §3.6: Penyimpanan, persistensi draft gagal simpan, dan sinkronisasi real-time.
 * - §3.7: Auto-sort deterministik (tanggal ASC -> jam_buka ASC -> created_at ASC).
 * - §3.8: Auto-delete jadwal kedaluwarsa.
 * - §3.10: Ekspor PDF tepat di sebelah Tambah Jadwal, status disabled saat tanpa jadwal aktif, pilihan A4/A5, dropdown aksi.
 * - _Global/03.md §13.2: Grid responsif 4 kolom desktop (>= 1024px), 1 kolom mobile/tablet (< 1024px).
 */
export interface JadwalPosyanduTabProps {
  /** Tampilkan MenuHeaderCard terintegrasi dengan tombol aksi (default: true). */
  showMenuHeader?: boolean;
}

export function JadwalPosyanduTab({
  showMenuHeader = true,
}: Readonly<JadwalPosyanduTabProps> = {}) {
  const [jadwalList, setJadwalList] = useState<JadwalPosyanduItem[]>([]);
  const [namaBidan, setNamaBidan] = useState<string>("Bidan Desa Sida Mukti");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [lastSyncTime, setLastSyncTime] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // State Ekspor PDF Modal & Ukuran Kertas
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);
  const [selectedModalUkuran, setSelectedModalUkuran] = useState<UkuranKertasPdf | null>(null);
  const [isMounted, setIsMounted] = useState<boolean>(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // View mode: "list" | "form"
  const [viewMode, setViewMode] = useState<"list" | "form">("list");
  const [editingItem, setEditingItem] = useState<JadwalPosyanduItem | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Delete modal state
  const [deletingItem, setDeletingItem] = useState<JadwalPosyanduItem | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Success notification modal state (tambah / edit jadwal)
  const [successModalAction, setSuccessModalAction] = useState<JadwalNotificationAction | null>(null);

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

  // Fetch data dari API backend
  const fetchJadwal = useCallback(async (quiet = false, externalSignal?: AbortSignal) => {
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
      const res = await fetchClient("/api/bidan/layanan/jadwal", {
        cache: "no-store",
        retries: 1,
        timeoutMs: 12_000,
        signal,
        errorContext: "bidan/layanan/jadwal-list",
      });
      const json = await readJsonSafely<{
        success?: boolean;
        data?: JadwalPosyanduItem[];
        namaBidan?: string;
        error?: string;
        message?: string;
      }>(res);
      if (signal?.aborted) return;

      if (res.ok && json?.success && Array.isArray(json.data)) {
        const sorted = sortJadwalList(json.data);
        setJadwalList(sorted);
        if (json.namaBidan) {
          setNamaBidan(json.namaBidan);
        }
        setIsOnline(true);
        setLastSyncTime(formatHeaderSyncTimeWib());
      } else {
        setIsOnline(false);
        setErrorMessage(
          extractResponseErrorMessage(json, "Gagal memuat jadwal posyandu."),
        );
      }
    } catch (err) {
      if (isAbortError(err) || signal?.aborted) return;
      console.error("Error fetching jadwal posyandu:", err);
      setIsOnline(false);
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Koneksi gagal saat memuat jadwal posyandu.",
          "bidan/layanan/jadwal-list",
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
    void fetchJadwal(false, controller.signal);
    return () => {
      controller.abort();
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, [fetchJadwal]);

  const handleManualRefresh = useCallback(() => {
    void fetchJadwal(true);
  }, [fetchJadwal]);

  useRegisterHeaderSync({
    buttonId: "btn-refresh-jadwal-posyandu",
    connectionText: isOnline
      ? "Tersinkron dengan data jadwal posyandu terbaru."
      : "Terputus — Periksa koneksi internet Anda.",
    isLoading: isRefreshing,
    isOnline,
    lastSyncTime,
    refreshLabel: "Segarkan",
    onRefresh: handleManualRefresh,
  });

  // Trigger sinkronisasi real-time ke landing page publik (§3.6, §5.2)
  const notifyPublicSync = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("sida_mukti_jadwal_updated"));
      try {
        localStorage.setItem("sida_mukti_jadwal_sync_ts", Date.now().toString());
      } catch {
        // Abaikan jika localStorage tidak tersedia
      }
    }
  };

  // Handler Buka Form Tambah Jadwal (§3.3)
  const handleOpenAddForm = () => {
    setEditingItem(null);
    setViewMode("form");
    setErrorMessage(null);
    setSuccessModalAction(null);
  };

  // Handler Buka Form Edit Jadwal (§3.2)
  const handleOpenEditForm = (item: JadwalPosyanduItem) => {
    setEditingItem(item);
    setViewMode("form");
    setErrorMessage(null);
    setSuccessModalAction(null);
  };

  // Handler Simpan Jadwal (Tambah / Edit) (§3.6)
  const handleSaveJadwal = async (formData: {
    id?: number;
    tanggal: string;
    jam_buka: string;
    jam_tutup: string;
    rw: RwSasaran;
  }) => {
    setIsSaving(true);
    try {
      const isEdit = Boolean(formData.id);
      const url = "/api/bidan/layanan/jadwal";
      const method = isEdit ? "PUT" : "POST";

      const res = await fetchClient(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
        retries: 0,
        timeoutMs: 15_000,
        errorContext: "bidan/layanan/jadwal-save",
      });

      const result = await readJsonSafely<{
        success?: boolean;
        data?: JadwalPosyanduItem;
        error?: string;
        message?: string;
      }>(res);

      if (!res.ok || !result?.success || !result.data) {
        throw new Error(
          extractResponseErrorMessage(result, "Penyimpanan pada backend gagal."),
        );
      }

      // Sukses: perbarui state lokal dengan auto-sort canonical (§3.7)
      const savedItem: JadwalPosyanduItem = result.data;
      setJadwalList((prev) => {
        let updated: JadwalPosyanduItem[];
        if (isEdit) {
          updated = prev.map((it) => (it.id === savedItem.id ? savedItem : it));
        } else {
          updated = [savedItem, ...prev];
        }
        return sortJadwalList(updated);
      });

      notifyPublicSync();
      setViewMode("list");
      setEditingItem(null);
      setSuccessModalAction(isEdit ? "edit" : "add");
    } finally {
      setIsSaving(false);
    }
  };

  // Handler Konfirmasi Hapus Jadwal (§3.2)
  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    setIsDeleting(true);
    setErrorMessage(null);
    try {
      const res = await fetchClient(`/api/bidan/layanan/jadwal?id=${deletingItem.id}`, {
        method: "DELETE",
        retries: 0,
        timeoutMs: 15_000,
        errorContext: "bidan/layanan/jadwal-delete",
      });
      const result = await readJsonSafely<{
        success?: boolean;
        error?: string;
        message?: string;
      }>(res);

      if (!res.ok || !result?.success) {
        throw new Error(
          extractResponseErrorMessage(result, "Gagal menghapus jadwal posyandu."),
        );
      }

      // Hapus dari state lokal
      setJadwalList((prev) => prev.filter((it) => it.id !== deletingItem.id));
      notifyPublicSync();
      setDeletingItem(null);
    } catch (err) {
      console.error("Error deleting jadwal:", err);
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat menghapus jadwal.",
          "bidan/layanan/jadwal-delete",
        )
      );
    } finally {
      setIsDeleting(false);
    }
  };

  // ─── LOGIKA POP-UP MODAL EKSPOR PDF JADWAL POSYANDU ───────────────────────

  // Toggle pilihan Ukuran Kertas (Langkah 1)
  const handleToggleUkuran = (ukuran: UkuranKertasPdf) => {
    if (selectedModalUkuran === ukuran) {
      // Toggle off / deselect
      setSelectedModalUkuran(null);
    } else {
      setSelectedModalUkuran(ukuran);
    }
  };

  // Tutup modal dan reset state pilihan (Tombol Kembali / Tutup)
  const handleCloseModal = () => {
    setIsExportModalOpen(false);
    setSelectedModalUkuran(null);
  };

  // Status ketersediaan tombol aksi ekspor (Wajib pilih ukuran kertas)
  const isExportEnabled = Boolean(selectedModalUkuran);

  // Helper pembentukan dokumen PDF Jadwal Posyandu (§3.10, _Global/06.md §3, §4, §5, §10)
  const buildDocument = (ukuran: UkuranKertasPdf) => {
    const filename = "Jadwal_Posyandu.pdf";

    const doc: DokumenPdfPosyandu = {
      ukuran_kertas: ukuran,
      judul_dokumen: "Jadwal Posyandu", // §3.5
      layout: "jadwal_posyandu",
      isi_utama: {
        tipe: "tabel", // §4.1 & §4.2
        headers: ["No", "Hari", "Tanggal", "Jam Operasional", "Wilayah RW"],
        rows: jadwalList.map((item, idx) => [
          idx + 1,
          item.hari,
          item.tanggalFormatted || item.tanggalRaw,
          item.jamOperasional,
          item.rw.startsWith("RW") ? item.rw : `RW ${item.rw}`,
        ]),
        alignCols: ["center", "center", "center", "center", "center"],
      },
      nama_bidan: namaBidan || "Bidan Desa Sida Mukti", // §5.2
      waktu_ekspor: new Date(),
    };

    const html = generateHtmlDokumenPdf(doc);
    const pdfBytes = generatePdfBinary(doc);
    return { doc, filename, html, pdfBytes };
  };

  // Eksekusi aksi Unduh PDF secara instan ke perangkat lokal
  const handleUnduhAction = () => {
    if (!selectedModalUkuran) return;
    const { filename, pdfBytes } = buildDocument(selectedModalUkuran);
    unduhDokumenPdfLokal({ filename, data: pdfBytes });
  };

  // Eksekusi aksi WhatsApp secara instan dengan alur yang kompatibel desktop/mobile
  const handleWhatsAppAction = async () => {
    if (!selectedModalUkuran) return;
    const { filename, pdfBytes } = buildDocument(selectedModalUkuran);

    try {
      const pdfBlob = new Blob([pdfBytes as unknown as BlobPart], { type: "application/pdf" });
      const pdfFile = new File([pdfBlob], filename, { type: "application/pdf" });

      // Gunakan Web Share API jika browser mendukung berbagi berkas PDF langsung ke WhatsApp
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [pdfFile] })
      ) {
        // Lampirkan HANYA berkas PDF tanpa teks pesan apapun
        await navigator.share({
          files: [pdfFile],
        });
        return;
      }
    } catch (err: unknown) {
      // Jika pengguna membatalkan dialog share (AbortError), hentikan tanpa error
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
    }

    // Fallback jika Web Share API tidak didukung pada browser:
    // Buka aplikasi WhatsApp di mobile/tablet atau WhatsApp Web di desktop.
    if (isMobileOrTabletDevice()) {
      window.location.href = "whatsapp://send";
    } else if (typeof window.open === "function") {
      window.open("https://web.whatsapp.com", "_blank", "noopener,noreferrer");
    }
  };

  const isExportDisabled = jadwalList.length === 0 || isLoading;
  const exportDisabledTitle = isLoading
    ? "Memuat daftar jadwal posyandu..."
    : jadwalList.length === 0
      ? "Tambahkan minimal satu jadwal aktif untuk mengekspor PDF."
      : undefined;

  const actionControls =
    viewMode === "list" ? (
      <>
        <Button
          id="btn-tambah-jadwal"
          type="button"
          variant="default"
          size="sm"
          onClick={handleOpenAddForm}
          className="h-9 flex-1 justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold shadow-xs sm:flex-initial sm:w-auto"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span>Tambah Jadwal</span>
        </Button>

        {/* Tombol Ekspor PDF Utama (Aksi Sekunder Outline) */}
        <div
          id="ekspor-pdf-jadwal-wrapper"
          data-testid="pemicu-ekspor-pdf-root"
          title={exportDisabledTitle}
          className={cn(
            "inline-flex flex-1 sm:flex-initial",
            isExportDisabled && "cursor-not-allowed",
          )}
        >
          <Button
            id="btn-ekspor-pdf-jadwal"
            type="button"
            variant="outline"
            size="sm"
            disabled={isExportDisabled}
            onClick={() => setIsExportModalOpen(true)}
            title={exportDisabledTitle}
            className="h-9 w-full justify-center gap-1.5 rounded-xl border-emerald-200 bg-white px-4 text-xs font-semibold text-emerald-700 shadow-xs transition-all hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 disabled:border-gray-200 disabled:bg-gray-50 disabled:text-gray-500 disabled:opacity-65 sm:w-auto cursor-pointer"
            data-testid="tombol-ekspor-pdf"
            aria-haspopup="dialog"
            aria-expanded={isExportModalOpen}
          >
            <FileDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Ekspor PDF</span>
          </Button>
        </div>
      </>
    ) : undefined;

  return (
    <section
      aria-label="Panel Jadwal Posyandu"
      className="space-y-4"
      id="panel-jadwal-posyandu"
      role="tabpanel"
      tabIndex={0}
    >
      {/* ─── HEADER TERINTEGRASI (MODE SUBMENU) ATAU BARIS AKSI RINGKAS (MODE TAB DEFAULT) (§3.3, §3.10) ─── */}
      {showMenuHeader ? (
        <MenuHeaderCard
          icon={CalendarDays}
          title="Jadwal Posyandu"
          description="Atur jadwal kegiatan posyandu tiap RW yang tampil di halaman beranda publik."
          actions={actionControls}
        />
      ) : (
        actionControls && (
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            {actionControls}
          </div>
        )
      )}

      {/* Pesan Error */}
      {errorMessage && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-destructive text-sm animate-in fade-in duration-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-xs font-semibold text-destructive hover:underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* ─── KONTEN: FORMULIR TAMBAH/EDIT ATAU DAFTAR CARD VIEW ─── */}
      {viewMode === "form" ? (
        /* Formulir Tambah/Edit Jadwal (§3.4) */
        <JadwalPosyanduForm
          initialData={editingItem}
          onSave={handleSaveJadwal}
          onCancel={() => {
            setViewMode("list");
            setEditingItem(null);
          }}
          isSaving={isSaving}
        />
      ) : (
        /* Tampilan Daftar Jadwal Aktif (§3.2) */
        <div className="space-y-4">
          {isLoading ? (
            <OperationalCardSkeleton
              count={4}
              bodyRows={2}
              baseDelayMs={20}
              gridClassName="grid grid-cols-1 lg:grid-cols-4 gap-4"
              cardClassName="min-h-[230px] sm:min-h-[250px]"
            />
          ) : jadwalList.length === 0 ? (
            /* Empty State Ramah Kanonikal */
            <div
              id="empty-jadwal-container"
              style={revealStyle(45)}
              className="op-reveal flex flex-col items-center justify-center p-12 text-center rounded-2xl border border-dashed bg-card/60 shadow-xs"
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary mb-4">
                <Calendar className="h-7 w-7" />
              </div>
              <h3 className="text-base font-bold text-foreground">
                Belum Ada Jadwal Posyandu Aktif
              </h3>
              <p className="text-xs text-muted-foreground max-w-md mt-1 mb-5">
                Saat ini belum ada jadwal pemeriksaan Posyandu aktif yang terdaftar di sistem.
                Klik tombol di bawah untuk membuat agenda baru.
              </p>
              <Button
                type="button"
                variant="default"
                onClick={handleOpenAddForm}
                className="gap-1.5"
              >
                <Plus className="h-4 w-4" />
                Tambah Jadwal Pertama
              </Button>
            </div>
          ) : (
            /* Card Grid 4 kolom desktop (>= 1024px), 1 kolom penuh mobile/tablet (< 1024px) */
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 items-stretch">
              {jadwalList.map((item, idx) => (
                <JadwalPosyanduCard
                  key={item.id}
                  jadwal={item}
                  animationIndex={idx}
                  animationBaseDelay={25}
                  animationBatchSize={16}
                  onEdit={handleOpenEditForm}
                  onDelete={(toDelete) => setDeletingItem(toDelete)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ─── MODAL KONFIRMASI HAPUS JADWAL (§3.2, _Global/03.md §18.5) ─── */}
      <ActionDeleteModal
        isOpen={Boolean(deletingItem)}
        onClose={() => setDeletingItem(null)}
        onConfirm={handleConfirmDelete}
        isDeleting={isDeleting}
      />

      {/* ─── MODAL NOTIFIKASI SUKSES TAMBAH / EDIT JADWAL (§3.6, §5.2) ─── */}
      <JadwalNotificationModal
        isOpen={Boolean(successModalAction)}
        actionType={successModalAction ?? "add"}
        onClose={() => setSuccessModalAction(null)}
      />

      {/* ─── MODAL POP-UP CARD EKSPOR PDF DENGAN BACKDROP BLUR ─── */}
      {isMounted && isExportModalOpen && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-ekspor-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          {/* Backdrop Blur */}
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-md transition-opacity duration-200"
            aria-hidden="true"
          />

          {/* Pop-up Card */}
          <div className="relative z-50 w-full max-w-lg rounded-2xl bg-card border border-border/80 shadow-2xl p-5 sm:p-6 space-y-4 sm:space-y-5 text-card-foreground animate-in fade-in zoom-in-95 duration-200">
            {/* Header Modal */}
            <div className="border-b border-border pb-3">
              <h3 id="modal-ekspor-title" className="text-base sm:text-lg font-bold text-foreground">
                Ekspor Dokumen PDF
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Jadwal Kegiatan Posyandu
              </p>
            </div>

            {/* Body: Sequential Steps */}
            <div className="space-y-4">
              {/* Langkah 1: Pilihan Ukuran Kertas */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs sm:text-sm font-semibold text-foreground flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold dark:bg-emerald-950 dark:text-emerald-300">
                      1
                    </span>
                    <span>Pilih Ukuran Kertas</span>
                  </label>
                  {selectedModalUkuran && (
                    <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      Terpilih: {selectedModalUkuran}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {MODAL_UKURAN_OPTIONS.map((ukuran) => {
                    const isSelected = selectedModalUkuran === ukuran;
                    return (
                      <button
                        key={ukuran}
                        type="button"
                        role="checkbox"
                        aria-checked={isSelected}
                        onClick={() => handleToggleUkuran(ukuran)}
                        className={cn(
                          "inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold transition-all duration-200 cursor-pointer select-none",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1",
                          isSelected
                            ? "bg-emerald-600 text-white border border-emerald-600 shadow-xs hover:bg-emerald-700 active:scale-95"
                            : "bg-slate-100 text-slate-700 border border-slate-200/90 hover:bg-slate-200/80 hover:text-slate-900 active:scale-95 dark:bg-muted dark:text-slate-200 dark:border-border"
                        )}
                      >
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 stroke-[2.5] shrink-0" aria-hidden="true" />
                        )}
                        <span>{ukuran}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Langkah 2: Tombol Footer & Aksi (Kembali, WhatsApp, Unduh PDF bersebelahan) */}
            <div className="pt-3.5 border-t border-border flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={handleCloseModal}
                className="w-full sm:w-auto flex items-center justify-center gap-1.5 border-input text-foreground hover:bg-muted font-medium text-xs sm:text-sm cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Kembali</span>
              </Button>

              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                <Button
                  type="button"
                  disabled={!isExportEnabled}
                  onClick={handleWhatsAppAction}
                  className={cn(
                    "flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold shadow-xs transition-all",
                    "bg-[#25D366] hover:bg-[#20ba59] text-white",
                    !isExportEnabled ? "opacity-40 cursor-not-allowed pointer-events-none" : "cursor-pointer"
                  )}
                >
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span>WhatsApp</span>
                </Button>
                <Button
                  type="button"
                  disabled={!isExportEnabled}
                  onClick={handleUnduhAction}
                  className={cn(
                    "flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold shadow-xs transition-all",
                    "bg-emerald-600 hover:bg-emerald-700 text-white",
                    !isExportEnabled ? "opacity-40 cursor-not-allowed pointer-events-none" : "cursor-pointer"
                  )}
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Unduh PDF</span>
                </Button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </section>
  );
}
