"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  User,
  Save,
  ArrowLeft,
  Loader2,
  AlertCircle,
  FolderOpen,
  AlertTriangle,
  Lock,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatToDMY } from "@/components/ui/datepicker-dmy";
import { NikSementaraBadge } from "@/components/ui/nik-sementara-badge";
import { formatJenisKelamin } from "@/lib/utils";
import { formatTerakhirDiubah, PETUGAS_REQUIRED_CODE } from "@/lib/petugas-format";
import { usePetugasAktifOptional } from "@/components/petugas-aktif-provider";
import { ScreeningEditSections } from "@/components/forms/screening-edit-sections";
import type { RiwayatSkriningK3Item, KunjunganFormItem } from "@/server/skrining";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
  safeAbortController,
} from "@/lib/fetch-client";

export interface ModalEditSkriningK3Props {
  isOpen: boolean;
  onClose: () => void;
  initialItem: RiwayatSkriningK3Item | null;
  onSaved: () => void;
}

export const DROPDOWN_JENIS_FORM_K3 = [
  { label: "Dewasa/Lansia", canonical: "Form Dewasa/Lansia" },
  { label: "SKILAS", canonical: "Form SKILAS" },
  { label: "AKS", canonical: "Form AKS" },
  { label: "Kesehatan Jiwa", canonical: "Form Kesehatan Jiwa" },
] as const;

const LOCKED_KEYS = new Set([
  "usia",
  "usia_bulan",
  "nama",
  "nik",
  "tanggal_lahir",
  "jenis_kelamin",
  "rt_rw",
  "no_kk",
  "waktu_ke_posyandu",
]);

/**
 * Memeriksa apakah tanggal kunjungan berada pada periode bulan/tahun sebelum bulan berjalan (Asia/Jakarta / WIB).
 */
function isPastPeriodVisit(tanggalKunjungan: string | Date | null | undefined): boolean {
  if (!tanggalKunjungan) return false;

  const now = new Date();
  const currentParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);

  const currentYear = parseInt(currentParts.find((p) => p.type === "year")!.value, 10);
  const currentMonth = parseInt(currentParts.find((p) => p.type === "month")!.value, 10);

  let visitYear: number;
  let visitMonth: number;

  if (typeof tanggalKunjungan === "string" && /^\d{4}-\d{2}/.test(tanggalKunjungan)) {
    const [partYear, partMonth] = tanggalKunjungan.split("-");
    if (!partYear || !partMonth) return false;
    visitYear = parseInt(partYear, 10);
    visitMonth = parseInt(partMonth, 10);
  } else {
    const d = typeof tanggalKunjungan === "string" ? new Date(tanggalKunjungan) : tanggalKunjungan;
    if (isNaN(d.getTime())) return false;
    const visitParts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
    }).formatToParts(d);
    visitYear = parseInt(visitParts.find((p) => p.type === "year")!.value, 10);
    visitMonth = parseInt(visitParts.find((p) => p.type === "month")!.value, 10);
  }

  return visitYear < currentYear || (visitYear === currentYear && visitMonth < currentMonth);
}

export function ModalEditSkrining({
  isOpen,
  onClose,
  initialItem,
  onSaved,
}: ModalEditSkriningK3Props) {
  const [mounted, setMounted] = useState(false);
  const [selectedForm, setSelectedForm] = useState<string>("Form Dewasa/Lansia");
  const [historyList, setHistoryList] = useState<KunjunganFormItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const [originalFields, setOriginalFields] = useState<Record<string, unknown>>({});
  const [formFields, setFormFields] = useState<Record<string, unknown>>({});
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [confirmSaveOpen, setConfirmSaveOpen] = useState<boolean>(false);
  const [confirmNavOpen, setConfirmNavOpen] = useState<boolean>(false);
  const [pendingNavAction, setPendingNavAction] = useState<(() => void) | null>(null);
  const [showSuccessModal, setShowSuccessModal] = useState<boolean>(false);
  const petugasCtx = usePetugasAktifOptional();

  const isDirty = useMemo(() => {
    const keys = Array.from(new Set([...Object.keys(originalFields), ...Object.keys(formFields)]));
    return keys.some((k) => {
      if (LOCKED_KEYS.has(k)) return false;
      return JSON.stringify(originalFields[k] ?? "") !== JSON.stringify(formFields[k] ?? "");
    });
  }, [originalFields, formFields]);

  const historyAbortRef = useRef<AbortController | null>(null);

  const fetchFormHistory = useCallback(
    async (wargaId: number, canonicalForm: string) => {
      safeAbortController(historyAbortRef.current);
      const controller = new AbortController();
      historyAbortRef.current = controller;

      setIsLoadingHistory(true);
      try {
        const res = await fetchClient(
          `/api/skrining/warga/${wargaId}/riwayat-form?kategori_form=${encodeURIComponent(canonicalForm)}`,
          {
            cache: "no-store",
            retries: 1,
            timeoutMs: 15_000,
            signal: controller.signal,
            errorContext: "kluster-3/edit-skrining-history",
          }
        );
        if (res.ok) {
          const parsed = await readJsonSafely<KunjunganFormItem[]>(res);
          const data = Array.isArray(parsed) ? parsed : [];
          setHistoryList(data);
          setCurrentIndex(0);

          const activeRecord = data[0];
          const payload = (activeRecord?.payloadJawaban ?? {}) as Record<string, unknown>;
          setOriginalFields(payload);
          setFormFields(payload);
        } else {
          setHistoryList([]);
          setCurrentIndex(0);
          setOriginalFields({});
          setFormFields({});
        }
      } catch (err) {
        if (isAbortError(err)) return;
        console.warn("Gagal memuat histori kunjungan per form:", err);
        setHistoryList([]);
        setCurrentIndex(0);
        setOriginalFields({});
        setFormFields({});
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingHistory(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!isOpen) {
      safeAbortController(historyAbortRef.current);
    }
    return () => {
      safeAbortController(historyAbortRef.current);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && initialItem) {
      const formAwal =
        DROPDOWN_JENIS_FORM_K3.find((f) => f.canonical === initialItem.kategori_form_skrining)
          ?.canonical ?? "Form Dewasa/Lansia";
      setSelectedForm(formAwal);
      fetchFormHistory(initialItem.wargaId, formAwal);
      setShowSuccessModal(false);
      setConfirmSaveOpen(false);
      setConfirmNavOpen(false);
      setPendingNavAction(null);
    } else {
      setHistoryList([]);
      setCurrentIndex(0);
      setOriginalFields({});
      setFormFields({});
      setConfirmSaveOpen(false);
      setConfirmNavOpen(false);
      setPendingNavAction(null);
      setShowSuccessModal(false);
    }
  }, [isOpen, initialItem, fetchFormHistory]);

  const handleGuardedAction = useCallback(
    (action: () => void) => {
      if (isDirty) {
        setPendingNavAction(() => action);
        setConfirmNavOpen(true);
      } else {
        action();
      }
    },
    [isDirty]
  );

  const handleDropdownChange = (newForm: string) => {
    handleGuardedAction(() => {
      if (!initialItem) return;
      setSelectedForm(newForm);
      fetchFormHistory(initialItem.wargaId, newForm);
    });
  };

  const handlePaginationChange = (newIdx: number) => {
    handleGuardedAction(() => {
      setCurrentIndex(newIdx);
      const activeRecord = historyList[newIdx];
      const payload = (activeRecord?.payloadJawaban ?? {}) as Record<string, unknown>;
      setOriginalFields(payload);
      setFormFields(payload);
    });
  };

  const handleCloseModal = useCallback(() => {
    handleGuardedAction(() => {
      onClose();
    });
  }, [handleGuardedAction, onClose]);

  const handleCloseSuccess = useCallback(() => {
    setShowSuccessModal(false);
    onClose();
    onSaved();
  }, [onClose, onSaved]);

  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showSuccessModal) {
          handleCloseSuccess();
          return;
        }
        if (confirmSaveOpen) {
          setConfirmSaveOpen(false);
          return;
        }
        if (confirmNavOpen) {
          setConfirmNavOpen(false);
          setPendingNavAction(null);
          return;
        }
        handleCloseModal();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, showSuccessModal, confirmSaveOpen, confirmNavOpen, handleCloseModal, handleCloseSuccess]);

  const currentRecord = historyList[currentIndex] || null;
  const isNoData = !isLoadingHistory && (!currentRecord || historyList.length === 0);
  const activeTanggal = currentRecord ? currentRecord.tanggalKunjungan : (initialItem ? initialItem.tanggal_kunjungan : null);
  const activeSelesai = currentRecord ? currentRecord.waktuSelesai : null;
  const activeSasaran = currentRecord?.sasaranSaatDaftar || initialItem?.sasaran_saat_daftar;
  const activePetugasDaftar = currentRecord?.petugasPendaftaranNama ?? null;
  const activePencatat = currentRecord?.pencatatNamaSnapshot ?? null;
  const activeTerakhirDiubah = formatTerakhirDiubah(
    currentRecord?.pengeditNamaSnapshot,
    currentRecord?.pengeditModul,
    currentRecord?.diperbaruiPada,
  );
  const isLockedPastPeriod = isPastPeriodVisit(activeTanggal);

  const handleFieldChange = (
    key: string,
    value: unknown,
    extraUpdates?: Record<string, unknown>
  ) => {
    if (isLockedPastPeriod || LOCKED_KEYS.has(key)) return;
    setFormFields((prev) => ({
      ...prev,
      [key]: value,
      ...(extraUpdates || {}),
    }));
  };

  const executeSave = async () => {
    if (!initialItem || isLockedPastPeriod) return;
    const activeRecord = historyList[currentIndex];
    const targetHasilId = activeRecord ? activeRecord.hasilSkriningId : initialItem.hasilSkriningId;

    setIsSaving(true);
    setErrorMessage(null);

    try {
      const res = await fetchClient("/api/skrining/kluster-3/riwayat", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hasilSkriningId: targetHasilId,
          updatedFields: formFields,
        }),
        retries: 0,
        timeoutMs: 20_000,
        errorContext: "kluster-3/edit-skrining-save",
      });

      if (!res.ok) {
        const errorData = await readJsonSafely<{ code?: string; message?: string; error?: string }>(res);
        if (errorData?.code === PETUGAS_REQUIRED_CODE) {
          petugasCtx?.openModal();
        }
        throw new Error(
          extractResponseErrorMessage(errorData, "Gagal memperbarui riwayat hasil skrining."),
        );
      }

      setOriginalFields(formFields);
      setConfirmSaveOpen(false);
      setShowSuccessModal(true);
    } catch (err) {
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat menyimpan.",
          "kluster-3/edit-skrining-save",
        ),
      );
      setConfirmSaveOpen(false);
    } finally {
      setIsSaving(false);
    }
  };

  if (!mounted || !isOpen || !initialItem) return null;

  const formatValue = (val: unknown): string => {
    if (val === null || val === undefined || val === "") return "-";
    if (typeof val === "boolean") return val ? "Ya" : "Tidak";
    if (Array.isArray(val)) {
      if (val.length === 0) return "-";
      return val.map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v))).join(", ");
    }
    if (typeof val === "object") return JSON.stringify(val);
    return String(val);
  };

  const formatLabel = (key: string): string => {
    return key
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  };

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-md animate-in fade-in duration-200"
        role="dialog"
        aria-modal="true"
        aria-label="Edit Hasil Skrining"
        onClick={(e) => {
          if (e.target === e.currentTarget) handleCloseModal();
        }}
      >
        <div className="relative flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl ring-1 ring-gray-200">
          {/* Header Modal with Top Navigation Controls */}
          <div className="flex items-center justify-between gap-2.5 border-b border-gray-100 p-4 sm:p-5">
            {/* Sudut Kiri Atas: Dropdown Kontrol Navigasi Induk */}
            <div className="flex items-center gap-2 min-w-0">
              <label
                htmlFor="select-kategori-form-k3-edit"
                className="hidden lg:inline text-xs font-semibold text-gray-500 shrink-0"
              >
                Form Skrining:
              </label>
              <select
                id="select-kategori-form-k3-edit"
                value={selectedForm}
                onChange={(e) => handleDropdownChange(e.target.value)}
                className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-800 shadow-xs focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 max-w-[175px] sm:max-w-none truncate"
                aria-label="Pilih Jenis Form Skrining"
              >
                {DROPDOWN_JENIS_FORM_K3.map((form) => (
                  <option key={form.canonical} value={form.canonical}>
                    {form.label}
                  </option>
                ))}
              </select>
              {isLoadingHistory && <Loader2 className="h-4 w-4 animate-spin text-emerald-600 shrink-0" />}
            </div>

            {/* Sudut Kanan Atas: Pagination Navigasi Turunan */}
            <div className="flex items-center gap-2 shrink-0">
              {!isNoData && historyList.length > 0 && (
                <div className="flex items-center gap-1.5 sm:gap-2 rounded-lg bg-gray-50 px-2 py-1 text-xs font-medium text-gray-600 border border-gray-200">
                  <span className="hidden lg:inline text-gray-500">Kunjungan:</span>
                  <span className="font-semibold text-gray-900">
                    {currentIndex + 1} dari {historyList.length}
                  </span>
                  <div className="flex items-center gap-0.5 ml-0.5 sm:ml-1">
                    <button
                      type="button"
                      disabled={currentIndex <= 0}
                      onClick={() => handlePaginationChange(currentIndex - 1)}
                      className="rounded p-1 text-gray-500 hover:bg-gray-200 disabled:opacity-30"
                      aria-label="Kunjungan lebih baru"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={currentIndex >= historyList.length - 1}
                      onClick={() => handlePaginationChange(currentIndex + 1)}
                      className="rounded p-1 text-gray-500 hover:bg-gray-200 disabled:opacity-30"
                      aria-label="Kunjungan lebih lama"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Modal Body / Edit Content */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            {errorMessage && (
              <div className="flex items-center gap-2 rounded-xl bg-red-50 p-3.5 text-xs font-medium text-red-700 border border-red-200">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                <span>{errorMessage}</span>
              </div>
            )}

            {isNoData ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-gray-200 bg-gray-50/50 py-16 px-4 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gray-100 text-gray-400 mb-3">
                  <FolderOpen className="h-7 w-7 stroke-[1.5]" />
                </div>
                <h4 className="text-sm font-bold text-gray-800">No Data</h4>
                <p className="mt-1 text-xs text-gray-500 max-w-sm">
                  Warga ini belum memiliki riwayat pengisian untuk <strong className="text-gray-700">{selectedForm}</strong>.
                </p>
              </div>
            ) : (
              <>
                {/* Banner Peringatan Periode Lalu (Data Terkunci) */}
                {isLockedPastPeriod && (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs font-medium text-amber-800 shadow-xs">
                    <Lock className="h-4 w-4 shrink-0 text-amber-600" />
                    <span>
                      Data Terkunci, pemeriksaan ini tercatat pada periode laporan yang telah ditutup dan tidak dapat diubah kembali!
                    </span>
                  </div>
                )}

                {/* Identitas Warga */}
                <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
                    <User className="h-4 w-4 text-emerald-600" />
                    Identitas Warga
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                    <div>
                      <span className="text-gray-500">Nama:</span>
                      <p className="font-semibold text-gray-900">{formatValue(initialItem.nama)}</p>
                    </div>
                    <div>
                      <span className="text-gray-500">NIK:</span>
                      <div className="flex items-center">
                        <p className="font-mono font-medium text-gray-900">{formatValue(initialItem.nik)}</p>
                        {initialItem.nik?.startsWith("99") && <NikSementaraBadge />}
                      </div>
                    </div>
                    <div>
                      <span className="text-gray-500">No. KK:</span>
                      <p className="font-mono font-medium text-gray-900">{formatValue(initialItem.no_kk)}</p>
                    </div>
                    <div>
                      <span className="text-gray-500">Jenis Kelamin:</span>
                      <p className="font-medium text-gray-900">{formatJenisKelamin(initialItem.jenis_kelamin)}</p>
                    </div>
                    <div>
                      <span className="text-gray-500">Tanggal Lahir:</span>
                      <p className="font-medium text-gray-900">{formatValue(initialItem.tanggal_lahir)}</p>
                    </div>
                    <div>
                      <span className="text-gray-500">RT / RW:</span>
                      <p className="font-medium text-gray-900">{formatValue(initialItem.rt_rw)}</p>
                    </div>
                    <div>
                      <span className="text-gray-500">Sasaran Saat Daftar:</span>
                      <p className="font-medium text-emerald-700">{formatValue(activeSasaran)}</p>
                    </div>
                    <div>
                      <span className="text-gray-500">Tanggal Kunjungan:</span>
                      <p className="font-medium text-gray-900">
                        {activeTanggal ? formatToDMY(activeTanggal) : "-"}
                      </p>
                    </div>
                    <div>
                      <span className="text-gray-500">Waktu Selesai:</span>
                      <p className="font-medium text-gray-900">
                        {activeSelesai
                          ? new Intl.DateTimeFormat("id-ID", {
                            timeZone: "Asia/Jakarta",
                            hour: "2-digit",
                            minute: "2-digit",
                          }).format(new Date(activeSelesai)) + " WIB"
                          : "-"}
                      </p>
                    </div>
                    <div>
                      <span className="text-gray-500">Didaftarkan oleh:</span>
                      <p className="font-medium text-gray-900">{activePetugasDaftar || "-"}</p>
                    </div>
                    <div>
                      <span className="text-gray-500">Dicatat oleh:</span>
                      <p className="font-medium text-gray-900">{activePencatat || "-"}</p>
                    </div>
                    {activeTerakhirDiubah && (
                      <div className="col-span-2 sm:col-span-3">
                        <span className="text-gray-500">Terakhir diubah oleh:</span>
                        <p className="font-medium text-gray-900">{activeTerakhirDiubah}</p>
                      </div>
                    )}
                  </div>
                  {!isLockedPastPeriod && (
                    <p className="border-t border-gray-200/80 pt-2 text-[11px] text-gray-500">
                      Perubahan akan tercatat atas nama:{" "}
                      <strong className="text-gray-800">
                        {petugasCtx?.petugasAktif?.namaSnapshot || "Pilih petugas aktif terlebih dahulu"}
                      </strong>
                      {petugasCtx?.petugasAktif ? ` (${petugasCtx.module})` : ""}
                    </p>
                  )}
                </div>

                {/* Form Input Editable Hasil Skrining dengan Format Section & Pertanyaan Lengkap */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                      Parameter Hasil Skrining yang Dapat Diubah
                    </h4>
                    {isDirty ? (
                      <span className="inline-flex items-center rounded-md bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200">
                        Ada Perubahan Belum Disimpan
                      </span>
                    ) : (
                      <span className="text-[11px] text-gray-400">
                        Tersusun urut sesuai section formulir
                      </span>
                    )}
                  </div>

                  <ScreeningEditSections
                    formName={selectedForm}
                    formFields={formFields}
                    onFieldChange={handleFieldChange}
                    lockedKeys={LOCKED_KEYS}
                    readOnly={isLockedPastPeriod}
                  />
                </div>
              </>
            )}
          </div>

          {/* Footer: Tombol "Kembali" dan "Simpan" pada POJOK KANAN BAWAH (§8.3) */}
          <div className="flex items-center justify-end gap-2.5 border-t border-gray-100 p-4">
            <Button
              type="button"
              variant="outline"
              onClick={handleCloseModal}
              disabled={isSaving}
              className="text-xs font-semibold flex items-center gap-1.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (isLockedPastPeriod) return;
                if (isDirty) {
                  setConfirmSaveOpen(true);
                } else {
                  onClose();
                }
              }}
              disabled={isSaving || isNoData || !isDirty || isLockedPastPeriod}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSaving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : isLockedPastPeriod ? (
                <Lock className="h-3.5 w-3.5" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Simpan
            </Button>
          </div>
        </div>
      </div>

      {/* Pop-up Konfirmasi Penyimpanan (§8.5 & §8.6) */}
      {confirmSaveOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-md animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-gray-200">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Save className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-gray-900">Konfirmasi Simpan</h4>
                <p className="text-xs text-gray-500">Pembaruan Riwayat Skrining</p>
              </div>
            </div>
            <p className="mt-3 text-xs text-gray-600 font-medium">
              Yakin ingin mengubah data riwayat skrining ini?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmSaveOpen(false)}
                disabled={isSaving}
                className="text-xs min-w-16"
              >
                Tidak
              </Button>
              <Button
                type="button"
                onClick={executeSave}
                disabled={isSaving}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs min-w-16"
              >
                {isSaving ? "Menyimpan…" : "Ya"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Pop-up Perlindungan Perubahan Belum Disimpan (§12.2 & §12.3) */}
      {confirmNavOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-md animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-gray-200">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-gray-900">Perubahan Belum Disimpan</h4>
                <p className="text-xs text-gray-500">Peringatan Navigasi</p>
              </div>
            </div>
            <p className="mt-3 text-xs text-gray-600 font-medium">
              Ada perubahan yang belum disimpan. Yakin ingin berpindah halaman?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setConfirmNavOpen(false);
                  setPendingNavAction(null);
                }}
                className="text-xs min-w-16"
              >
                Tidak
              </Button>
              <Button
                type="button"
                variant="danger"
                onClick={() => {
                  setFormFields(originalFields);
                  setConfirmNavOpen(false);
                  if (pendingNavAction) pendingNavAction();
                  setPendingNavAction(null);
                }}
                className="text-xs font-semibold shadow-xs min-w-16"
              >
                Ya
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Pop-up Konfirmasi Keberhasilan */}
      {showSuccessModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-md animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xs rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-gray-200 text-center animate-in fade-in zoom-in-95 duration-200">
            <div className="flex flex-col items-center justify-center space-y-3">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-sm animate-in zoom-in-90 duration-200">
                <CheckCircle2 className="h-8 w-8 stroke-[2]" />
              </div>

              <div className="space-y-1">
                <h4 className="text-base font-bold text-gray-900">
                  Hasil Skrining Telah Diperbarui
                </h4>
                <p className="text-xs text-gray-500 leading-relaxed max-w-xs">
                  Perubahan hasil skrining berhasil disimpan ke dalam sistem.
                </p>
              </div>

              <div className="pt-2 w-full">
                <Button
                  type="button"
                  onClick={handleCloseSuccess}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white w-full h-10 rounded-xl font-semibold text-xs shadow-sm"
                >
                  Tutup
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>,
    document.body
  );
}
