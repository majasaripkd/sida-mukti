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
  HelpCircle,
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
import type { RiwayatSkriningK2Item, KunjunganFormItem } from "@/server/skrining";
import {
  getAmbangUsia,
  type AturanStatusUsiaItem,
} from "@/lib/status-usia-config";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
  safeAbortController,
} from "@/lib/fetch-client";

export interface ModalEditSkriningProps {
  isOpen: boolean;
  onClose: () => void;
  initialItem: RiwayatSkriningK2Item | null;
  onSaved: () => void;
  aturanStatusUsia?: readonly AturanStatusUsiaItem[] | null;
}

/**
 * Pilihan Dropdown Jenis Form Skrining Meja Kluster 2 (§4.3).
 * Label UI adalah nama kelompok navigasi; nilai canonical adalah kategori_form_skrining.
 */
export const DROPDOWN_JENIS_FORM_K2 = [
  { label: "Ibu Hamil", canonical: "Form Ibu Hamil" },
  { label: "Ibu Nifas/Menyusui", canonical: "Form Ibu Nifas/Menyusui" },
  { label: "Bayi/Balita/Apras", canonical: "Form Bayi/Balita/Apras" },
  { label: "Anak/Remaja", canonical: "Form Anak/Remaja" },
  { label: "Kesehatan Jiwa", canonical: "Form Kesehatan Jiwa" },
] as const;

/**
 * Field identitas absolut dan snapshot terkunci yang TIDAK DAPAT DIUBAH (§2.9, §3.7, _Global/04.md §18).
 */
const LOCKED_KEYS = new Set([
  "usia",
  "usia_bulan",
  "nama",
  "nik",
  "tanggal_lahir",
  "jenis_kelamin",
  "rt_rw",
  "no_kk",
  "berat_badan_lahir",
  "tinggi_badan_lahir",
  "anak_ke",
  "tanggal_bersalin",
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

/**
 * §2.9, §3.7, §4.1 s.d. §4.6, §5.1 s.d. §5.4, §6.1 s.d. §6.3
 * Modal Aksi "Edit" Riwayat Skrining Meja Kluster 2
 *
 * Mengimplementasikan:
 * - Dropdown Jenis Form Skrining pada SUDUT KIRI ATAS sebagai kontrol navigasi induk (§4.3, §4.4).
 * - Pagination riwayat kunjungan pada SUDUT KANAN ATAS sebagai kontrol navigasi turunan (§4.1, §4.2, §4.4).
 * - Empty State dengan teks "No Data" bila form yang dipilih tidak memiliki riwayat (§4.6).
 * - Field identitas absolut terkunci permanen (read-only) (§2.9, §3.7).
 * - Perubahan hanya memperbarui record riwayat yang sedang diedit tanpa membuat record history baru (§5.1).
 * - Pop-up Konfirmasi Penyimpanan jika terdapat perubahan: "Yakin ingin mengubah data riwayat skrining ini?" (§5.2 s.d. §5.4).
 * - Pop-up Perlindungan Perubahan Belum Disimpan jika berpindah Dropdown/Pagination: "Ada perubahan yang belum disimpan. Yakin ingin berpindah halaman?" (§6.1 s.d. §6.3).
 * - Tombol "Simpan" dan "Kembali" pada POJOK KANAN BAWAH (§2.9, §3.7).
 */
export function ModalEditSkrining({
  isOpen,
  onClose,
  initialItem,
  onSaved,
  aturanStatusUsia,
}: ModalEditSkriningProps) {
  const [mounted, setMounted] = useState(false);
  // Kontrol Navigasi Induk: Dropdown Jenis Form Skrining (§4.3, §4.4)
  const [selectedForm, setSelectedForm] = useState<string>("Form Bayi/Balita/Apras");

  useEffect(() => {
    setMounted(true);
  }, []);

  // Kontrol Navigasi Turunan: Pagination Kunjungan (§4.1, §4.2, §4.4)
  const [historyList, setHistoryList] = useState<KunjunganFormItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);

  // Form State & Dirty State Tracking (§5.2, §6.1)
  const [originalFields, setOriginalFields] = useState<Record<string, unknown>>({});
  const [formFields, setFormFields] = useState<Record<string, unknown>>({});
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Pop-up State 1: Konfirmasi Penyimpanan (§5.2)
  const [confirmSaveOpen, setConfirmSaveOpen] = useState<boolean>(false);

  // Pop-up State 2: Perlindungan Perubahan Belum Disimpan (§6.1)
  const [confirmNavOpen, setConfirmNavOpen] = useState<boolean>(false);
  const [pendingNavAction, setPendingNavAction] = useState<(() => void) | null>(null);

  // Pop-up State 3: Konfirmasi Keberhasilan
  const [showSuccessModal, setShowSuccessModal] = useState<boolean>(false);
  const petugasCtx = usePetugasAktifOptional();

  const currentVisit = historyList[currentIndex];
  const hasData = historyList.length > 0 && Boolean(currentVisit);
  const activeTanggal = currentVisit ? currentVisit.tanggalKunjungan : null;
  const isLockedPastPeriod = isPastPeriodVisit(activeTanggal);

  // Evaluasi apakah terdapat perubahan data riwayat skrining (isDirty)
  const isDirty = useMemo(() => {
    const keys = new Set([...Object.keys(originalFields), ...Object.keys(formFields)]);
    for (const k of keys) {
      if (LOCKED_KEYS.has(k)) continue;
      const origVal = originalFields[k];
      const currVal = formFields[k];
      if (JSON.stringify(origVal ?? "") !== JSON.stringify(currVal ?? "")) {
        return true;
      }
    }
    return false;
  }, [formFields, originalFields]);

  function getInitialFormForKluster2(
    item: RiwayatSkriningK2Item,
    aturan?: readonly AturanStatusUsiaItem[] | null,
  ): string {
    if (item.kategori_form_skrining === "Form Kesehatan Jiwa") {
      return "Form Kesehatan Jiwa";
    }

    const ambang = getAmbangUsia(aturan);
    const s = (item.sasaran_saat_daftar || "").toLowerCase();
    const isMale =
      (item.jenis_kelamin || "").toLowerCase().includes("laki") ||
      (item.jenis_kelamin || "").toLowerCase() === "l";
    const isInfantOrChild = ["bayi", "balita", "apras"].some((k) => s.includes(k));
    const showMaternal = !isMale && !isInfantOrChild;

    if (showMaternal && s.includes("hamil")) {
      return "Form Ibu Hamil";
    }
    if (showMaternal && (s.includes("nifas") || s.includes("menyusui"))) {
      return "Form Ibu Nifas/Menyusui";
    }
    if (isInfantOrChild) {
      return "Form Bayi/Balita/Apras";
    }
    if (s.includes("anak") || s.includes("remaja") || s.includes("sekolah")) {
      return "Form Anak/Remaja";
    }

    let usia: number | undefined;
    if (item.tanggal_lahir) {
      const birth = new Date(item.tanggal_lahir);
      if (!isNaN(birth.getTime())) {
        const today = new Date();
        let calculatedAge = today.getFullYear() - birth.getFullYear();
        const m = today.getMonth() - birth.getMonth();
        if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
          calculatedAge--;
        }
        usia = calculatedAge;
      }
    }

    if (usia !== undefined && usia < ambang.anakMinTahun) {
      return "Form Bayi/Balita/Apras";
    }
    if (usia !== undefined && usia < ambang.dewasaMinTahun) {
      return "Form Anak/Remaja";
    }

    const found = DROPDOWN_JENIS_FORM_K2.find((f) => f.canonical === item.kategori_form_skrining);
    if (found) return found.canonical;

    return "Form Bayi/Balita/Apras";
  }

  const historyAbortRef = useRef<AbortController | null>(null);

  // Ambil riwayat kunjungan untuk Jenis Form Skrining yang dipilih (§4.2)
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
            errorContext: "kluster-2/edit-skrining-history",
          }
        );
        if (res.ok) {
          const parsed = await readJsonSafely<KunjunganFormItem[]>(res);
          const data = Array.isArray(parsed) ? parsed : [];
          setHistoryList(data);

          if (data.length > 0) {
            setCurrentIndex(0);
            const activeData = data[0]?.payloadJawaban || {};
            setOriginalFields({ ...activeData });
            setFormFields({ ...activeData });
          } else {
            setCurrentIndex(0);
            setOriginalFields({});
            setFormFields({});
          }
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

  // Inisialisasi data saat modal dibuka
  useEffect(() => {
    if (isOpen && initialItem) {
      const isMale =
        (initialItem.jenis_kelamin || "").toLowerCase().includes("laki") ||
        (initialItem.jenis_kelamin || "").toLowerCase() === "l";
      const isInfantOrChild = ["bayi", "balita", "apras"].some((s) =>
        (initialItem.sasaran_saat_daftar || "").toLowerCase().includes(s)
      );
      const showMaternal = !isMale && !isInfantOrChild;

      const availableForms = DROPDOWN_JENIS_FORM_K2.filter((f) => {
        if (
          !showMaternal &&
          (f.canonical === "Form Ibu Hamil" ||
            f.canonical === "Form Ibu Nifas/Menyusui" ||
            (f.canonical === "Form Kesehatan Jiwa" &&
              initialItem.kategori_form_skrining !== "Form Kesehatan Jiwa"))
        ) {
          return false;
        }
        return true;
      });

      const determinedForm = getInitialFormForKluster2(
        initialItem,
        aturanStatusUsia,
      );
      const formAwal =
        availableForms.find((f) => f.canonical === determinedForm)?.canonical ||
        availableForms[0]?.canonical ||
        "Form Bayi/Balita/Apras";

      setSelectedForm(formAwal);
      fetchFormHistory(initialItem.wargaId, formAwal);
      setErrorMessage(null);
      setConfirmSaveOpen(false);
      setConfirmNavOpen(false);
      setPendingNavAction(null);
      setShowSuccessModal(false);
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
  }, [isOpen, initialItem, aturanStatusUsia, fetchFormHistory]);

  // Pergantian form fields ketika indeks kunjungan berganti
  const applyVisitIndex = useCallback((idx: number, list: KunjunganFormItem[]) => {
    setCurrentIndex(idx);
    const item = list[idx];
    if (item) {
      const pl = item.payloadJawaban || {};
      setOriginalFields({ ...pl });
      setFormFields({ ...pl });
    } else {
      setOriginalFields({});
      setFormFields({});
    }
  }, []);

  // Handler Navigasi Dropdown dengan Perlindungan Unsaved Changes (§6.1 s.d. §6.3)
  const handleDropdownChange = (newCanonicalForm: string) => {
    if (!initialItem || newCanonicalForm === selectedForm) return;

    if (isDirty) {
      // Ada perubahan yang belum disimpan: WAJIB menampilkan pop-up konfirmasi (§6.1)
      setPendingNavAction(() => () => {
        setSelectedForm(newCanonicalForm);
        fetchFormHistory(initialItem.wargaId, newCanonicalForm);
      });
      setConfirmNavOpen(true);
    } else {
      setSelectedForm(newCanonicalForm);
      fetchFormHistory(initialItem.wargaId, newCanonicalForm);
    }
  };

  // Handler Navigasi Pagination dengan Perlindungan Unsaved Changes (§6.1 s.d. §6.3)
  const handlePaginationChange = (nextIndex: number) => {
    if (nextIndex === currentIndex || nextIndex < 0 || nextIndex >= historyList.length) return;

    if (isDirty) {
      // Ada perubahan yang belum disimpan: WAJIB menampilkan pop-up konfirmasi (§6.1)
      setPendingNavAction(() => () => {
        applyVisitIndex(nextIndex, historyList);
      });
      setConfirmNavOpen(true);
    } else {
      applyVisitIndex(nextIndex, historyList);
    }
  };

  // Handler Tutup Modal / Tombol Kembali dengan Perlindungan Unsaved Changes
  const handleAttemptClose = useCallback(() => {
    if (isDirty) {
      setPendingNavAction(() => () => {
        onClose();
      });
      setConfirmNavOpen(true);
    } else {
      onClose();
    }
  }, [isDirty, onClose]);

  // Handler Pilihan Pop-up Perlindungan Navigasi: Jika Memilih "Ya" (§6.2)
  const handleNavConfirmYes = () => {
    setConfirmNavOpen(false);
    if (pendingNavAction) {
      // Perubahan yang belum disimpan harus dibuang (discard) dan navigasi dilanjutkan (§6.2)
      const action = pendingNavAction;
      setPendingNavAction(null);
      action();
    }
  };

  // Handler Pilihan Pop-up Perlindungan Navigasi: Jika Memilih "Tidak" (§6.3)
  const handleNavConfirmNo = () => {
    // Navigasi dibatalkan, kader tetap berada pada form yang sedang diedit (§6.3)
    setConfirmNavOpen(false);
    setPendingNavAction(null);
  };

  // Handler Klik Tombol "Simpan" (§5.2)
  const handleAttemptSave = () => {
    if (!hasData || isLockedPastPeriod) return;

    // Apabila TIDAK terdapat perubahan pada record riwayat, sistem tidak menampilkan pop-up konfirmasi
    // dan tidak melakukan persistence terhadap perubahan (§5.2).
    if (!isDirty) {
      return;
    }

    // Apabila terdapat perubahan terhadap record riwayat, sistem WAJIB menampilkan pop-up konfirmasi (§5.2)
    setConfirmSaveOpen(true);
  };

  // Handler Pilihan Pop-up Konfirmasi Simpan: Jika Memilih "Tidak" (§5.3)
  const handleSaveConfirmNo = () => {
    // Proses penyimpanan dibatalkan; seluruh perubahan yang belum disimpan tetap dipertahankan pada state form saat ini (§5.3)
    setConfirmSaveOpen(false);
  };

  // Handler Pilihan Pop-up Konfirmasi Simpan: Jika Memilih "Ya" (§5.4)
  const handleSaveConfirmYes = async () => {
    if (isLockedPastPeriod) return;
    setConfirmSaveOpen(false);
    const currentVisit = historyList[currentIndex];
    const activeHasilId = currentVisit ? currentVisit.hasilSkriningId : initialItem?.hasilSkriningId;

    if (!activeHasilId) return;

    setIsSaving(true);
    setErrorMessage(null);

    try {
      // 1. Sistem mengirim perubahan ke backend (§5.4)
      const res = await fetchClient("/api/skrining/kluster-2/riwayat", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hasilSkriningId: activeHasilId,
          updatedFields: formFields,
        }),
        retries: 0,
        timeoutMs: 20_000,
        errorContext: "kluster-2/edit-skrining-save",
      });

      // 2. & 3. Backend melakukan validasi dan memproses perubahan (§5.4)
      const data = await readJsonSafely<{ code?: string; success?: boolean; message?: string; error?: string }>(res);
      if (!res.ok) {
        if (data?.code === PETUGAS_REQUIRED_CODE) {
          petugasCtx?.openModal();
        }
        throw new Error(
          extractResponseErrorMessage(data, "Gagal menyimpan perubahan hasil skrining."),
        );
      }

      // 4. Perubahan hanya dianggap berhasil setelah backend memberikan respons success (§5.4)
      if (data?.success) {
        setOriginalFields(formFields);
        setShowSuccessModal(true);
      } else {
        throw new Error("Penyimpanan tidak berhasil dikonfirmasi oleh backend.");
      }
    } catch (err) {
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat menyimpan.",
          "kluster-2/edit-skrining-save",
        ),
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCloseSuccess = useCallback(() => {
    setShowSuccessModal(false);
    onClose();
    onSaved();
  }, [onClose, onSaved]);

  // Listener tombol Escape (_Global/03.md §18.1)
  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showSuccessModal) {
          handleCloseSuccess();
        } else if (confirmSaveOpen) {
          handleSaveConfirmNo();
        } else if (confirmNavOpen) {
          handleNavConfirmNo();
        } else {
          handleAttemptClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, showSuccessModal, confirmSaveOpen, confirmNavOpen, handleAttemptClose, handleCloseSuccess]);

  if (!mounted || !isOpen || !initialItem) return null;

  const activeSelesai = currentVisit ? currentVisit.waktuSelesai : null;
  const activeSasaran = currentVisit?.sasaranSaatDaftar || initialItem.sasaran_saat_daftar;
  const activePetugasDaftar = currentVisit?.petugasPendaftaranNama ?? null;
  const activePencatat = currentVisit?.pencatatNamaSnapshot ?? null;
  const activeTerakhirDiubah = formatTerakhirDiubah(
    currentVisit?.pengeditNamaSnapshot,
    currentVisit?.pengeditModul,
    currentVisit?.diperbaruiPada,
  );

  const totalVisits = historyList.length;
  const displayVisitNumber = totalVisits - currentIndex;

  const formatValue = (val: unknown): string => {
    if (val === null || val === undefined || val === "") return "-";
    if (typeof val === "boolean") return val ? "Ya" : "Tidak";
    if (Array.isArray(val)) return val.length > 0 ? val.join(", ") : "-";
    if (typeof val === "object") return JSON.stringify(val);
    return String(val);
  };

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

  const formatLabel = (key: string): string => {
    return key
      .replace(/_/g, " ")
      .replace(/\b\w/g, (char) => char.toUpperCase());
  };

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-md animate-in fade-in duration-200"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-edit-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) handleAttemptClose();
        }}
      >
        <div className="relative flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl ring-1 ring-gray-200 transition-all">
          {/* Header Modal */}
          <div className="flex items-center justify-between gap-2.5 border-b border-gray-100 px-4 py-3 sm:px-6 sm:py-4">
            {/* Kontrol Navigasi Induk: Dropdown Jenis Form Skrining pada SUDUT KIRI ATAS (§4.3, §4.4) */}
            <div className="flex items-center gap-2 min-w-0">
              <label
                htmlFor="edit-form-select"
                className="hidden lg:inline text-xs font-semibold text-gray-500 shrink-0"
              >
                Form Skrining:
              </label>
              <select
                id="edit-form-select"
                value={selectedForm}
                onChange={(e) => handleDropdownChange(e.target.value)}
                className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-800 shadow-xs focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 max-w-[175px] sm:max-w-none truncate"
                aria-label="Pilih Jenis Form Skrining"
              >
                {DROPDOWN_JENIS_FORM_K2.filter((opt) => {
                  const isMale =
                    (initialItem?.jenis_kelamin || "").toLowerCase().includes("laki") ||
                    (initialItem?.jenis_kelamin || "").toLowerCase() === "l";
                  const isInfantOrChild = ["bayi", "balita", "apras"].some((s) =>
                    (initialItem?.sasaran_saat_daftar || "").toLowerCase().includes(s)
                  );
                  const showMaternal = !isMale && !isInfantOrChild;
                  if (
                    !showMaternal &&
                    (opt.canonical === "Form Ibu Hamil" ||
                      opt.canonical === "Form Ibu Nifas/Menyusui" ||
                      (opt.canonical === "Form Kesehatan Jiwa" &&
                        initialItem?.kategori_form_skrining !== "Form Kesehatan Jiwa"))
                  ) {
                    return false;
                  }
                  return true;
                }).map((opt) => (
                  <option key={opt.canonical} value={opt.canonical}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Kontrol Navigasi Turunan: Pagination Kunjungan pada SUDUT KANAN ATAS (§4.1, §4.2, §4.4) */}
            <div className="flex items-center gap-2 shrink-0">
              {totalVisits > 0 && (
                <div className="flex items-center rounded-lg border border-gray-200 bg-gray-50 px-2 sm:px-2.5 py-1 text-xs font-medium text-gray-700 shadow-xs">
                  <span className="mr-1.5 sm:mr-2 text-[11px] text-gray-500 font-medium">
                    <span className="hidden lg:inline">Kunjungan </span>
                    <span className="font-semibold text-gray-900">{displayVisitNumber} dari {totalVisits}</span>
                  </span>
                  <button
                    type="button"
                    disabled={currentIndex >= totalVisits - 1 || isLoadingHistory}
                    onClick={() => handlePaginationChange(currentIndex + 1)}
                    className="rounded p-1 text-gray-600 hover:bg-gray-200 disabled:opacity-30 disabled:hover:bg-transparent"
                    aria-label="Kunjungan tanggal sebelumnya"
                    title="Kunjungan tanggal sebelumnya"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={currentIndex <= 0 || isLoadingHistory}
                    onClick={() => handlePaginationChange(currentIndex - 1)}
                    className="rounded p-1 text-gray-600 hover:bg-gray-200 disabled:opacity-30 disabled:hover:bg-transparent"
                    aria-label="Kunjungan tanggal berikutnya"
                    title="Kunjungan tanggal berikutnya"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Scrollable Modal Content */}
          <div className="flex-1 space-y-5 overflow-y-auto p-6">
            {errorMessage && (
              <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {isLoadingHistory ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-emerald-600 mb-2" />
                <p className="text-xs text-gray-500">Memuat data riwayat skrining...</p>
              </div>
            ) : !hasData ? (
              /* Empty State: Teks wajib berupa "No Data" (§4.6) */
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-gray-300 bg-gray-50/60 py-16 px-4 text-center">
                <FolderOpen className="h-12 w-12 text-gray-300 mb-2" />
                <h4 className="text-base font-bold text-gray-800 tracking-tight">No Data</h4>
                <p className="mt-1 text-xs text-gray-500 max-w-sm">
                  Warga ini tidak memiliki riwayat pemeriksaan untuk formulir{" "}
                  <span className="font-semibold text-gray-700">
                    {DROPDOWN_JENIS_FORM_K2.find((f) => f.canonical === selectedForm)?.label ||
                      selectedForm}
                  </span>
                  .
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

                {/* Identitas Warga (§1.2, §2.9, §3.7) */}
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
                      <div className="flex items-center gap-1.5 flex-wrap">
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

                {/* Field Form Jawaban Berdasarkan Urutan Section Formulir Asli */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                      Parameter & Jawaban Pemeriksaan
                    </h4>
                    {isDirty ? (
                      <span className="text-[11px] font-semibold text-amber-600 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                        Perubahan Belum Disimpan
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

          {/* Footer: Tombol "Simpan" dan "Kembali" DITEMPATKAN PADA POJOK KANAN BAWAH (§2.9, §3.7) */}
          <div className="flex items-center justify-end gap-2.5 border-t px-6 py-4 bg-gray-50/50 rounded-b-2xl">
            <Button
              type="button"
              onClick={handleAttemptClose}
              variant="outline"
              disabled={isSaving}
              className="flex items-center gap-1.5 text-xs font-semibold px-4 shadow-xs"
            >
              <ArrowLeft className="h-4 w-4" />
              Kembali
            </Button>
            <Button
              type="button"
              onClick={handleAttemptSave}
              disabled={!isDirty || !hasData || isSaving || isLockedPastPeriod}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-5 shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isLockedPastPeriod ? (
                <Lock className="h-4 w-4" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Simpan
            </Button>
          </div>
        </div>
      </div>

      {/* Pop-up 1: Konfirmasi Penyimpanan (§5.2, §5.3, §5.4) */}
      {confirmSaveOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-md animate-in fade-in duration-150"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-save-title"
          aria-describedby="confirm-save-desc"
        >
          <div className="relative w-full max-w-xs rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-gray-200">
            <div className="flex items-center gap-3 mb-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <HelpCircle className="h-5 w-5" />
              </div>
              <div>
                <h4 id="confirm-save-title" className="text-sm font-bold text-gray-900">
                  Konfirmasi Penyimpanan
                </h4>
                <p className="text-xs text-gray-500">Perubahan data riwayat skrining</p>
              </div>
            </div>

            {/* Pesan Konfirmasi Wajib Sesuai Dokumen Spesifik §5.2 */}
            <p id="confirm-save-desc" className="text-xs font-medium text-gray-700 leading-relaxed my-3">
              Yakin ingin mengubah data riwayat skrining ini?
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
              {/* Opsi "Tidak": Penyimpanan dibatalkan, form state tetap (§5.3) */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSaveConfirmNo}
                className="text-xs font-semibold px-4"
              >
                Tidak
              </Button>
              {/* Opsi "Ya": Mengirim ke backend dan memproses perubahan (§5.4) */}
              <Button
                type="button"
                size="sm"
                onClick={handleSaveConfirmYes}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 shadow-xs"
              >
                Ya
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Pop-up 2: Perlindungan terhadap Perubahan yang Belum Disimpan (§6.1, §6.2, §6.3) */}
      {confirmNavOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-md animate-in fade-in duration-150"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-nav-title"
          aria-describedby="confirm-nav-desc"
        >
          <div className="relative w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-gray-200">
            <div className="flex items-center gap-3 mb-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h4 id="confirm-nav-title" className="text-sm font-bold text-gray-900">
                  Peringatan Navigasi
                </h4>
                <p className="text-xs text-gray-500">Perubahan belum disimpan</p>
              </div>
            </div>

            {/* Pesan Konfirmasi Wajib Sesuai Dokumen Spesifik §6.1 */}
            <p id="confirm-nav-desc" className="text-xs font-medium text-gray-700 leading-relaxed my-4">
              Ada perubahan yang belum disimpan. Yakin ingin berpindah halaman?
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
              {/* Opsi "Tidak": Navigasi dibatalkan, tetap di form (§6.3) */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleNavConfirmNo}
                className="text-xs font-semibold px-4"
              >
                Tidak
              </Button>
              {/* Opsi "Ya": Perubahan dibuang (discard), navigasi dilanjutkan (§6.2) */}
              <Button
                type="button"
                size="sm"
                onClick={handleNavConfirmYes}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold px-4 shadow-xs"
              >
                Ya
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Pop-up 3: Konfirmasi Keberhasilan */}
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
