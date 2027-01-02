"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  FileSpreadsheet,
  FileText,
  Download,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Calendar,
  MapPin,
  Smile,
  Sparkles,
  HeartPulse,
  User,
  Layers,
  Info,
  type LucideIcon,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { ModalSnapshotBelumTersedia } from "@/components/laporan/modal-snapshot-belum-tersedia";
import { cn } from "@/lib/utils";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import { buildRwFilterOptions } from "@/lib/wilayah-config";
import {
  buildStatusUsiaLabels,
  type AturanStatusUsiaItem,
} from "@/lib/status-usia-config";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
} from "@/lib/fetch-client";

// ─── Types & Konfigurasi ──────────────────────────────────────────────────────

export type JenisLaporan = "Tabel_Rekapitulasi" | "Data_Register";

export interface SasaranLaporanOption {
  id: string;
  label: string;
  kategori: "K2" | "K3";
  slug: string;
  desc: string;
  icon: LucideIcon;
}

export const SASARAN_LAPORAN_OPTIONS: SasaranLaporanOption[] = [
  {
    id: "Bayi/Balita/Apras",
    label: "Bayi / Balita / Apras",
    kategori: "K2",
    slug: "bayi-balita-apras",
    desc: "Mencakup Sasaran Gabungan Bayi (0-11 bln), Balita (12-59 bln), Apras (60-71 bln)",
    icon: Smile,
  },
  {
    id: "Anak/Remaja",
    label: "Anak / Remaja",
    kategori: "K2",
    slug: "anak-remaja",
    desc: "Mencakup sasaran usia 6-9 tahun dan 10-17 tahun serta skrining kesehatan",
    icon: Sparkles,
  },
  {
    id: "Ibu Hamil/Nifas/Menyusui",
    label: "Ibu Hamil / Nifas / Menyusui",
    kategori: "K2",
    slug: "ibu hamil-nifas-menyusui",
    desc: "Mencakup Sasaran Individu Ibu Hamil & Sasaran Gabungan Ibu Nifas/Menyusui",
    icon: HeartPulse,
  },
  {
    id: "Dewasa/Lansia",
    label: "Dewasa / Lansia",
    kategori: "K3",
    slug: "dewasa-lansia",
    desc: "Mencakup Usia Produktif, Lansia, PUMA/PPOK, SKILAS, AKS, & Kesehatan Jiwa",
    icon: User,
  },
];

/**
 * Menghasilkan opsi grup sasaran laporan dengan deskripsi rentang usia dinamis
 * mengikuti aturan Status Usia aktif.
 */
export function getSasaranLaporanOptions(
  aturan?: readonly AturanStatusUsiaItem[] | null,
): SasaranLaporanOption[] {
  const labels = buildStatusUsiaLabels(aturan);
  return SASARAN_LAPORAN_OPTIONS.map((opt) => {
    if (opt.id === "Bayi/Balita/Apras") {
      return { ...opt, desc: labels.bayiBalitaAprasDesc };
    }
    if (opt.id === "Anak/Remaja") {
      return { ...opt, desc: labels.anakRemajaDesc };
    }
    if (opt.id === "Dewasa/Lansia") {
      return { ...opt, desc: labels.dewasaLansiaDesc };
    }
    return opt;
  });
}

export const RW_LAPORAN_OPTIONS = [
  { value: "SEMUA", label: "Semua RW" },
  { value: "01", label: "RW 01" },
  { value: "02", label: "RW 02" },
  { value: "03", label: "RW 03" },
  { value: "04", label: "RW 04" },
  { value: "05", label: "RW 05" },
];

export const BULAN_LAPORAN_OPTIONS = [
  { value: "all", label: "Semua Bulan (Tahunan)" },
  { value: "1", label: "Januari" },
  { value: "2", label: "Februari" },
  { value: "3", label: "Maret" },
  { value: "4", label: "April" },
  { value: "5", label: "Mei" },
  { value: "6", label: "Juni" },
  { value: "7", label: "Juli" },
  { value: "8", label: "Agustus" },
  { value: "9", label: "September" },
  { value: "10", label: "Oktober" },
  { value: "11", label: "November" },
  { value: "12", label: "Desember" },
];

const NAMA_BULAN_MAP: Record<string, string> = {
  "1": "Januari",
  "2": "Februari",
  "3": "Maret",
  "4": "April",
  "5": "Mei",
  "6": "Juni",
  "7": "Juli",
  "8": "Agustus",
  "9": "September",
  "10": "Oktober",
  "11": "November",
  "12": "Desember",
};

interface ModalEksporLaporanProps {
  isOpen: boolean;
  onClose: () => void;
  aturanStatusUsia?: readonly AturanStatusUsiaItem[] | null;
}

// ─── Helper Preview Nama File ────────────────────────────────────────────────

function generatePreviewFilename(
  jenisFile: JenisLaporan,
  sasaranId: string,
  rw: string,
  bulan: string,
  tahun: number,
): string {
  const sasaranMap: Record<string, string> = {
    "Bayi/Balita/Apras": "Bayi-Balita-Apras",
    "Anak/Remaja": "Anak-Remaja",
    "Ibu Hamil/Nifas/Menyusui": "Ibu-Hamil-Nifas-Menyusui",
    "Dewasa/Lansia": "Dewasa-Lansia",
  };
  const sasaranClean = sasaranMap[sasaranId] || sasaranId.replace(/\//g, "-");

  const rwPart =
    rw === "SEMUA" || !rw ? "Semua_RW" : `RW_${rw.trim().padStart(2, "0")}`;

  let bulanPart = "Tahunan";
  if (jenisFile === "Tabel_Rekapitulasi" && bulan !== "all") {
    bulanPart = NAMA_BULAN_MAP[bulan] || `Bulan_${bulan}`;
  }

  return `${jenisFile}_${sasaranClean}_${rwPart}_${bulanPart}_${tahun}.xlsx`;
}

// ─── Component Stepper Indicator ─────────────────────────────────────────────

function StepperHeader({ currentStep }: { currentStep: number }) {
  const steps = [
    { num: 1, label: "Jenis Laporan" },
    { num: 2, label: "Pilih Sasaran" },
    { num: 3, label: "Wilayah & Waktu" },
  ];

  return (
    <div className="flex items-center justify-between border-b border-gray-100 pt-1.5 pb-3 text-xs">
      {steps.map((s, idx) => {
        const isDone = currentStep > s.num;
        const isActive = currentStep === s.num;

        return (
          <React.Fragment key={s.num}>
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold transition-all duration-200",
                  isDone
                    ? "bg-green-600 text-white"
                    : isActive
                      ? "bg-green-600 text-white ring-4 ring-green-100"
                      : "bg-gray-100 text-gray-500",
                )}
              >
                {isDone ? <CheckCircle2 className="h-4 w-4" /> : s.num}
              </span>
              <span
                className={cn(
                  "font-medium whitespace-nowrap",
                  isActive
                    ? "text-green-800 font-semibold"
                    : isDone
                      ? "text-green-700"
                      : "text-gray-400",
                )}
              >
                {s.label}
              </span>
            </div>

            {idx < steps.length - 1 && (
              <ChevronRight className="h-4 w-4 text-gray-300 shrink-0" />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ─── Main Component: ModalEksporLaporan ──────────────────────────────────────

export function ModalEksporLaporan({
  isOpen,
  onClose,
  aturanStatusUsia,
}: ModalEksporLaporanProps) {
  const currentYear = new Date().getFullYear();
  const sasaranLaporanOptions = getSasaranLaporanOptions(aturanStatusUsia);

  // ── Form States ──
  const [step, setStep] = useState<number>(1);
  const [jenisFile, setJenisFile] = useState<JenisLaporan>("Tabel_Rekapitulasi");
  const [selectedSasaran, setSelectedSasaran] = useState<SasaranLaporanOption>(
    sasaranLaporanOptions[0]!,
  );
  const [rw, setRw] = useState<string>("SEMUA");
  const [tahun, setTahun] = useState<number>(currentYear);
  const [bulan, setBulan] = useState<string>("all");

  // ── Async & Year States ──
  const [availableYears, setAvailableYears] = useState<number[]>([currentYear]);
  const [isLoadingYears, setIsLoadingYears] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // ── Snapshot States ──
  const { wilayah: wilayahOptions } = useWilayahOptions({ includeHistorical: true });
  const dynamicRwLaporanOptions = buildRwFilterOptions(wilayahOptions, {
    allValue: "SEMUA",
    allLabel: "Semua RW",
    includeInactive: true,
  });
  const [isCheckingSnapshot, setIsCheckingSnapshot] = useState<boolean>(false);
  const [isSnapshotAvailable, setIsSnapshotAvailable] = useState<boolean | null>(null);
  const [isCreatingSnapshot, setIsCreatingSnapshot] = useState<boolean>(false);
  const [snapshotSuccessMessage, setSnapshotSuccessMessage] = useState<string | null>(null);
  const [isSnapshotMissingModalOpen, setIsSnapshotMissingModalOpen] = useState<boolean>(false);
  const [snapshotModalError, setSnapshotModalError] = useState<string | null>(null);

  // Lapis 1 — Status teks berjalan: 0=awal, 1=menghubungkan, 2=mengolah, 3=merakit
  const [downloadStep, setDownloadStep] = useState<0 | 1 | 2 | 3>(0);
  const progressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const downloadStartTimeRef = useRef<number>(0);

  const clearProgressTimer = useCallback(() => {
    if (progressIntervalRef.current !== null) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
    setDownloadStep(0);
  }, []);

  const startProgressTimer = useCallback(() => {
    clearProgressTimer();
    downloadStartTimeRef.current = Date.now();
    setDownloadStep(1);
    progressIntervalRef.current = setInterval(() => {
      const elapsed = (Date.now() - downloadStartTimeRef.current) / 1000;
      if (elapsed >= 13) {
        setDownloadStep(3);
      } else if (elapsed >= 5) {
        setDownloadStep(2);
      } else {
        setDownloadStep(1);
      }
    }, 500);
  }, [clearProgressTimer]);

  // Reset state saat modal dibuka
  const handleReset = () => {
    clearProgressTimer();
    setStep(1);
    setJenisFile("Tabel_Rekapitulasi");
    setSelectedSasaran(sasaranLaporanOptions[0]!);
    setRw("SEMUA");
    setTahun(new Date().getFullYear());
    setBulan("all");
    setIsDownloading(false);
    setErrorMessage(null);
    setIsCheckingSnapshot(false);
    setIsSnapshotAvailable(null);
    setIsCreatingSnapshot(false);
    setSnapshotSuccessMessage(null);
    setIsSnapshotMissingModalOpen(false);
    setSnapshotModalError(null);
  };

  const handleClose = () => {
    handleReset();
    onClose();
  };

  // Muat tahun dinamis dari database saat modal dibuka atau saat sasaran berubah
  useEffect(() => {
    if (!isOpen) return;

    const controller = new AbortController();
    async function loadYears() {
      setIsLoadingYears(true);
      try {
        const res = await fetchClient(
          `/api/v1/laporan/years?kategori=${selectedSasaran.kategori}`,
          {
            cache: "no-store",
            retries: 1,
            timeoutMs: 12_000,
            signal: controller.signal,
            errorContext: "bidan/ekspor-laporan-years",
          },
        );
        if (res.ok) {
          const data = await readJsonSafely<{ years?: number[] }>(res);
          const years = Array.isArray(data?.years) ? data.years : [];
          const firstYear = years[0];
          if (!controller.signal.aborted && firstYear !== undefined) {
            setAvailableYears(years);
            // Jika tahun yang dipilih saat ini tidak ada di daftar data riil, sesuaikan ke tahun terbaru
            setTahun((prev) => (years.includes(prev) ? prev : firstYear));
          }
        }
      } catch (err) {
        if (isAbortError(err)) return;
        console.warn("[ModalEksporLaporan] Gagal memuat daftar tahun:", err);
      } finally {
        if (!controller.signal.aborted) setIsLoadingYears(false);
      }
    }

    loadYears();

    return () => {
      controller.abort();
    };
  }, [isOpen, selectedSasaran.kategori]);

  // Daftar tahun yang ditampilkan: descending (terbaru di atas)
  const displayYears = Array.from(
    new Set([...availableYears, currentYear]),
  ).sort((a, b) => b - a);

  // Periksa ketersediaan snapshot saat berada di langkah 3 dengan bulan tertentu
  useEffect(() => {
    if (!isOpen || step !== 3 || bulan === "all") {
      setIsSnapshotAvailable(null);
      setIsCheckingSnapshot(false);
      return;
    }

    const controller = new AbortController();
    async function checkSnapshot() {
      setIsCheckingSnapshot(true);
      try {
        const res = await fetchClient(
          `/api/v1/laporan/snapshot?bulan=${bulan}&tahun=${tahun}&rw=${encodeURIComponent(rw)}`,
          {
            cache: "no-store",
            retries: 1,
            timeoutMs: 12_000,
            signal: controller.signal,
            errorContext: "bidan/ekspor-laporan-snapshot-check",
          },
        );
        if (res.ok) {
          const data = await readJsonSafely<{ tersedia?: boolean }>(res);
          if (!controller.signal.aborted && data) {
            setIsSnapshotAvailable(Boolean(data.tersedia));
          }
        }
      } catch (err) {
        if (isAbortError(err)) return;
        console.warn("[ModalEksporLaporan] Gagal memeriksa status snapshot:", err);
      } finally {
        if (!controller.signal.aborted) setIsCheckingSnapshot(false);
      }
    }

    checkSnapshot();

    return () => {
      controller.abort();
    };
  }, [isOpen, step, bulan, tahun, rw]);

  // Eksekusi Download File Excel
  const executeDownload = async () => {
    setIsDownloading(true);
    setErrorMessage(null);
    startProgressTimer();

    try {
      const params = new URLSearchParams();
      params.set("jenis_file", jenisFile);
      params.set("kategori", selectedSasaran.kategori);
      params.set("output", selectedSasaran.id);
      params.set("rw", rw);
      params.set("tahun", String(tahun));

      // Bulan hanya disertakan untuk Tabel Rekapitulasi jika spesifik dipilih (bukan "all")
      if (jenisFile === "Tabel_Rekapitulasi" && bulan !== "all") {
        params.set("bulan", bulan);
      }

      const exportUrl = `/api/v1/laporan/export?${params.toString()}`;

      const response = await fetchClient(exportUrl, {
        retries: 1,
        timeoutMs: 60_000,
        errorContext: "bidan/ekspor-laporan-download",
      });
      if (!response.ok) {
        const errJson = await readJsonSafely<{
          snapshot_tersedia?: boolean;
          error?: string;
          message?: string;
        }>(response);
        const isSnapshotMissing =
          errJson?.snapshot_tersedia === false ||
          errJson?.error?.includes("Snapshot periode") ||
          errJson?.error?.includes("belum tersedia") ||
          errJson?.message?.includes("Snapshot periode") ||
          errJson?.message?.includes("belum tersedia");

        if (isSnapshotMissing && bulan !== "all") {
          setIsSnapshotAvailable(false);
          setIsSnapshotMissingModalOpen(true);
          setIsDownloading(false);
          setErrorMessage(null);
          return;
        }

        setErrorMessage(
          extractResponseErrorMessage(
            errJson,
            `Gagal mengunduh file laporan (Status ${response.status}).`,
          ),
        );
        setIsDownloading(false);
        return;
      }

      // Ambil nama file resmi dari header Content-Disposition
      const disposition = response.headers.get("Content-Disposition");
      let filename = generatePreviewFilename(
        jenisFile,
        selectedSasaran.id,
        rw,
        bulan,
        tahun,
      );
      if (disposition && disposition.includes("filename=")) {
        const match = disposition.match(/filename="?([^"]+)"?/);
        if (match?.[1]) filename = match[1];
      }

      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000);

      // Tutup modal setelah unduhan berhasil
      handleClose();
    } catch (err: unknown) {
      console.warn("[ModalEksporLaporan] Download notice:", err);
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat mengunduh laporan Excel.",
          "bidan/ekspor-laporan-download",
        ),
      );
    } finally {
      clearProgressTimer();
      setIsDownloading(false);
    }
  };

  useEffect(() => {
    return () => {
      clearProgressTimer();
    };
  }, [clearProgressTimer]);

  const handleDownload = async () => {
    await executeDownload();
  };

  // Fungsi Pembentukan Snapshot Mandiri Periode Historis
  const handleBentukSnapshot = async () => {
    if (bulan === "all") return;
    const bulanNum = parseInt(bulan, 10);

    setIsCreatingSnapshot(true);
    setSnapshotModalError(null);
    setErrorMessage(null);
    setSnapshotSuccessMessage(null);

    try {
      const res = await fetchClient("/api/v1/laporan/snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bulan: bulanNum,
          tahun,
        }),
        retries: 0,
        timeoutMs: 45_000,
        errorContext: "bidan/ekspor-laporan-snapshot-create",
      });

      const data = await readJsonSafely<{ count?: number; error?: string; message?: string }>(res);
      if (!res.ok) {
        const errorMsg = extractResponseErrorMessage(
          data,
          "Gagal membentuk snapshot periode.",
        );
        setSnapshotModalError(errorMsg);
        setErrorMessage(errorMsg);
        setIsCreatingSnapshot(false);
        return;
      }

      setIsSnapshotAvailable(true);
      setIsSnapshotMissingModalOpen(false);
      setSnapshotModalError(null);
      setSnapshotSuccessMessage(
        `Snapshot periode ${NAMA_BULAN_MAP[bulan] || bulan} ${tahun} berhasil dibentuk (${data?.count ?? 0} warga). Mengunduh laporan otomatis...`,
      );

      // Pastikan laporan langsung otomatis terisi / diekspor setelah tombol tersebut diklik
      await executeDownload();
    } catch (err: unknown) {
      console.warn("[ModalEksporLaporan] Bentuk snapshot notice:", err);
      const msg = getFriendlyErrorMessage(
        err,
        "Terjadi kesalahan saat membentuk snapshot periode.",
        "bidan/ekspor-laporan-snapshot-create",
      );
      setSnapshotModalError(msg);
      setErrorMessage(msg);
    } finally {
      setIsCreatingSnapshot(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={handleClose}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        hideCloseButton={true}
        title={
          <div
            className="flex items-center gap-2.5 font-[family-name:var(--font-roboto)]"
            style={{ fontFamily: "var(--font-roboto), sans-serif" }}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-green-50 text-green-600 border border-green-200">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <h2 className="text-base font-bold text-gray-900 leading-tight">
              Laporan Posyandu
            </h2>
          </div>
        }
        className="max-w-xl font-[family-name:var(--font-roboto)]"
      >
        <div
          className="space-y-4 text-xs font-[family-name:var(--font-roboto)]"
          style={{ fontFamily: "var(--font-roboto), sans-serif" }}
        >
          {/* Stepper Header (3 Langkah) */}
          <StepperHeader currentStep={step} />

          {/* Error Alert */}
          {errorMessage && (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700 animate-in fade-in duration-200"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-500 mt-0.5" />
                <div>
                  <p className="font-semibold text-red-800">Gagal Mengunduh</p>
                  <p className="text-red-700 mt-0.5 leading-relaxed">{errorMessage}</p>
                </div>
              </div>

              {/* Jika error terkait snapshot belum tersedia, tampilkan tombol tindakan "Bentuk Snapshot Periode Ini" */}
              {(errorMessage.includes("Snapshot periode") || errorMessage.includes("belum tersedia") || isSnapshotAvailable === false) && bulan !== "all" && (
                <div className="pt-2 border-t border-red-200/80 flex items-center justify-between">
                  <p className="text-[11px] text-red-600 font-medium">
                    Bentuk data snapshot agar rekapitulasi dapat diproses:
                  </p>
                  <Button
                    type="button"
                    id="btn-bentuk-snapshot-error"
                    size="sm"
                    onClick={() => handleBentukSnapshot()}
                    disabled={isCreatingSnapshot || isDownloading}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs h-7 px-3 flex items-center gap-1.5 shadow-sm"
                  >
                    {isCreatingSnapshot ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Membentuk Snapshot...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Bentuk Snapshot Periode Ini</span>
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Snapshot Success Message */}
          {snapshotSuccessMessage && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 animate-in fade-in duration-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <p className="font-medium">{snapshotSuccessMessage}</p>
            </div>
          )}

          {/* ── LANGKAH 1: PILIH JENIS LAPORAN ── */}
          {step === 1 && (
            <div className="animate-in fade-in duration-200">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* Opsi: Tabel Rekapitulasi */}
                <button
                  type="button"
                  id="btn-pilih-tabel-rekapitulasi"
                  onClick={() => setJenisFile("Tabel_Rekapitulasi")}
                  className={cn(
                    "flex items-center justify-between p-3.5 rounded-xl border-2 transition-all duration-200 cursor-pointer",
                    jenisFile === "Tabel_Rekapitulasi"
                      ? "border-green-600 bg-green-50/60 ring-2 ring-green-500/20 shadow-sm"
                      : "border-gray-200 bg-white hover:border-green-300 hover:bg-green-50/30",
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors",
                        jenisFile === "Tabel_Rekapitulasi"
                          ? "bg-green-600 text-white"
                          : "bg-gray-100 text-gray-600",
                      )}
                    >
                      <FileSpreadsheet className="h-4 w-4" />
                    </div>
                    <span className="font-semibold text-gray-900 text-sm">
                      Tabel Rekapitulasi
                    </span>
                  </div>
                  {jenisFile === "Tabel_Rekapitulasi" && (
                    <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0 ml-2" />
                  )}
                </button>

                {/* Opsi: Data Register */}
                <button
                  type="button"
                  id="btn-pilih-data-register"
                  onClick={() => setJenisFile("Data_Register")}
                  className={cn(
                    "flex items-center justify-between p-3.5 rounded-xl border-2 transition-all duration-200 cursor-pointer",
                    jenisFile === "Data_Register"
                      ? "border-green-600 bg-green-50/60 ring-2 ring-green-500/20 shadow-sm"
                      : "border-gray-200 bg-white hover:border-green-300 hover:bg-green-50/30",
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors",
                        jenisFile === "Data_Register"
                          ? "bg-green-600 text-white"
                          : "bg-gray-100 text-gray-600",
                      )}
                    >
                      <FileText className="h-4 w-4" />
                    </div>
                    <span className="font-semibold text-gray-900 text-sm">
                      Data Register
                    </span>
                  </div>
                  {jenisFile === "Data_Register" && (
                    <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0 ml-2" />
                  )}
                </button>
              </div>
            </div>
          )}

          {/* ── LANGKAH 2: PILIH SASARAN ── */}
          {step === 2 && (
            <div className="space-y-2 animate-in fade-in duration-200">
              {sasaranLaporanOptions.map((opt) => {
                const isSelected = selectedSasaran.id === opt.id;
                const IconComponent = opt.icon;

                return (
                  <button
                    key={opt.id}
                    type="button"
                    id={`btn-sasaran-${opt.slug}`}
                    onClick={() => setSelectedSasaran(opt)}
                    className={cn(
                      "w-full flex items-center justify-between p-3 rounded-xl border-2 text-left transition-all duration-200 cursor-pointer",
                      isSelected
                        ? "border-green-600 bg-green-50/60 ring-2 ring-green-500/20 shadow-sm"
                        : "border-gray-200 bg-white hover:border-green-300 hover:bg-green-50/30",
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={cn(
                          "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors",
                          isSelected
                            ? "bg-green-600 text-white"
                            : "bg-gray-100 text-gray-600",
                        )}
                      >
                        <IconComponent className="h-4 w-4" />
                      </div>
                      <span className="font-semibold text-gray-900 text-sm">
                        {opt.label}
                      </span>
                    </div>
                    {isSelected && (
                      <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0 ml-2" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* ── LANGKAH 3: TENTUKAN WILAYAH & WAKTU ── */}
          {step === 3 && (
            <div className="space-y-3.5 animate-in fade-in duration-200">
              {/* Lapis 1 — Banner estimasi waktu: hanya muncul saat tombol unduh diklik & kombinasi terberat */}
              {isDownloading && rw === "SEMUA" && jenisFile === "Tabel_Rekapitulasi" && bulan === "all" && (
                <div
                  role="note"
                  className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-3 text-xs text-blue-800 animate-in fade-in duration-200"
                >
                  <Info className="h-4 w-4 shrink-0 text-blue-500 mt-0.5" />
                  <p className="leading-relaxed">
                    <span className="font-semibold">Catatan:</span> Ekspor data tahunan seluruh RW
                    memerlukan waktu pemrosesan sekitar{" "}
                    <span className="font-semibold">15–30 detik</span> untuk mengolah 12 bulan
                    sekaligus. Mohon tetap buka jendela ini hingga unduhan dimulai.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* Filter Wilayah RW */}
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-green-600" />
                    Wilayah RW
                  </label>
                  <select
                    id="select-laporan-rw"
                    value={rw}
                    onChange={(e) => setRw(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-800 focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500 cursor-pointer shadow-sm"
                  >
                    {dynamicRwLaporanOptions.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-gray-400 mt-1">
                    Pilih semua RW atau wilayah RW posyandu tertentu sesuai data wilayah aktif &amp; historis.
                  </p>
                </div>

                {/* Filter Tahun (Dinamis dari data database, descending) */}
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-green-600" />
                    Tahun Pelaporan
                    {isLoadingYears && (
                      <Loader2 className="h-3 w-3 animate-spin text-green-600 ml-1" />
                    )}
                  </label>
                  <select
                    id="select-laporan-tahun"
                    value={tahun}
                    onChange={(e) => setTahun(parseInt(e.target.value, 10))}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-800 focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500 cursor-pointer shadow-sm"
                  >
                    {displayYears.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-gray-400 mt-1">
                    Daftar tahun terdaftar secara dinamis mengikuti ketersediaan data.
                  </p>
                </div>
              </div>

              {/* Filter Bulan */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-green-600" />
                  Bulan Pelaporan
                </label>
                {jenisFile === "Tabel_Rekapitulasi" ? (
                  <>
                    <select
                      id="select-laporan-bulan"
                      value={bulan}
                      onChange={(e) => setBulan(e.target.value)}
                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-800 focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500 cursor-pointer shadow-sm"
                    >
                      {BULAN_LAPORAN_OPTIONS.map((b) => (
                        <option key={b.value} value={b.value}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-[10px] text-gray-400 mt-1">
                      Pilih &ldquo;Semua Bulan&rdquo; untuk rekapan tahunan penuh atau
                      pilih bulan tertentu (Januari s.d. Desember).
                    </p>

                    {/* Status & Tindakan Pembentukan Snapshot Mandiri */}
                    {isCheckingSnapshot && (
                      <div className="flex items-center gap-1.5 text-[11px] text-gray-500 mt-1.5">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-green-600" />
                        <span>Memeriksa ketersediaan snapshot periode...</span>
                      </div>
                    )}

                    {!isCheckingSnapshot && isSnapshotAvailable === false && (
                      <div
                        id="banner-snapshot-belum-tersedia"
                        className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-900 flex flex-col gap-2.5 animate-in fade-in duration-200"
                      >
                        <div className="flex items-start gap-2">
                          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                          <div>
                            <span className="font-semibold text-amber-900 block">
                              Data belum tersedia
                            </span>
                            <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                              Data snapshot sasaran untuk periode{" "}
                              <strong>
                                {NAMA_BULAN_MAP[bulan]} {tahun}
                              </strong>{" "}
                              belum terbentuk. Bentuk snapshot mandiri sekarang agar laporan rekapitulasi dapat langsung dicetak.
                            </p>
                          </div>
                        </div>
                        <div className="flex justify-end pt-1">
                          <Button
                            type="button"
                            id="btn-bentuk-snapshot-periode-ini"
                            size="sm"
                            onClick={() => handleBentukSnapshot()}
                            disabled={isCreatingSnapshot || isDownloading}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs h-7 px-3 flex items-center gap-1.5 shadow-sm"
                          >
                            {isCreatingSnapshot ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Membentuk Snapshot...</span>
                              </>
                            ) : (
                              <>
                                <Sparkles className="h-3.5 w-3.5" />
                                <span>Bentuk Snapshot Periode Ini</span>
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    )}

                    {!isCheckingSnapshot && isSnapshotAvailable === true && (
                      <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 mt-1.5 font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Snapshot periode {NAMA_BULAN_MAP[bulan]} {tahun} telah tersedia.</span>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-600 flex items-center justify-between">
                    <span className="font-medium text-gray-700">
                      Semua Bulan (Januari s.d. Desember)
                    </span>
                    <span className="text-[10px] bg-green-100 text-green-800 font-semibold px-2 py-0.5 rounded-full">
                      Otomatis 12 Bulan
                    </span>
                  </div>
                )}
              </div>

              {/* Kotak Ringkasan & Preview Nama File */}
              <div className="rounded-xl border border-gray-200 bg-gray-50/80 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-gray-600">
                  <span className="flex items-center gap-1.5 text-gray-700">
                    <Layers className="h-3.5 w-3.5 text-green-600" />
                    Ringkasan Ekspor:
                  </span>
                  <span className="text-gray-500 font-mono text-[11px]">
                    Format .xlsx (1 Lembar)
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center rounded-md bg-white px-2 py-1 text-[11px] font-medium text-gray-700 border border-gray-200">
                    {jenisFile === "Tabel_Rekapitulasi"
                      ? "Tabel Rekapitulasi"
                      : "Data Register"}
                  </span>
                  <span className="inline-flex items-center rounded-md bg-white px-2 py-1 text-[11px] font-medium text-gray-700 border border-gray-200">
                    {selectedSasaran.label}
                  </span>
                  <span className="inline-flex items-center rounded-md bg-white px-2 py-1 text-[11px] font-medium text-gray-700 border border-gray-200">
                    {rw === "SEMUA" ? "Semua RW" : `RW ${rw}`}
                  </span>
                  <span className="inline-flex items-center rounded-md bg-white px-2 py-1 text-[11px] font-medium text-gray-700 border border-gray-200">
                    {jenisFile === "Tabel_Rekapitulasi" && bulan !== "all"
                      ? `${NAMA_BULAN_MAP[bulan]} ${tahun}`
                      : `Semua Bulan ${tahun}`}
                  </span>
                </div>

                <div className="pt-2 border-t border-gray-200/80 flex flex-col gap-0.5">
                  <span className="text-[10px] text-gray-400 font-medium">
                    Nama File Keluaran:
                  </span>
                  <span className="font-mono text-[11px] text-gray-800 font-semibold break-all">
                    {generatePreviewFilename(
                      jenisFile,
                      selectedSasaran.id,
                      rw,
                      bulan,
                      tahun,
                    )}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* ── Footer Navigation Buttons ── */}
          <div className="flex items-center justify-between border-t border-gray-100 pt-4">
            <div>
              {step > 1 ? (
                <Button
                  type="button"
                  id="btn-laporan-kembali"
                  variant="outline"
                  size="sm"
                  onClick={() => setStep((s) => s - 1)}
                  disabled={isDownloading}
                  className="flex items-center gap-1 text-gray-600 hover:text-gray-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Kembali</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  id="btn-laporan-batal"
                  variant="outline"
                  size="sm"
                  onClick={handleClose}
                  disabled={isDownloading}
                  className="text-gray-600 hover:text-gray-800"
                >
                  <span>Batal</span>
                </Button>
              )}
            </div>

            <div>
              {step < 3 ? (
                <Button
                  type="button"
                  id="btn-laporan-lanjut"
                  size="sm"
                  onClick={() => setStep((s) => s + 1)}
                  className="bg-green-600 hover:bg-green-700 text-white flex items-center gap-1 shadow-sm"
                >
                  <span>Lanjut</span>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  type="button"
                  id="btn-laporan-unduh-excel"
                  size="sm"
                  onClick={handleDownload}
                  disabled={isDownloading || isCreatingSnapshot}
                  className="bg-green-600 hover:bg-green-700 text-white flex items-center gap-1.5 shadow-sm"
                >
                  {isDownloading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>
                        {downloadStep === 3
                          ? "3/3 Menyusun berkas"
                          : downloadStep === 2
                            ? "2/3 Mengolah Data"
                            : "1/3 Menghubungkan"}
                      </span>
                    </>
                  ) : isCreatingSnapshot ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Membentuk Snapshot...</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4" />
                      <span>Unduh File Excel</span>
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* Pop-up Card Khusus Penanganan Snapshot Belum Tersedia */}
      <ModalSnapshotBelumTersedia
        isOpen={isSnapshotMissingModalOpen}
        onClose={() => {
          setIsSnapshotMissingModalOpen(false);
          setSnapshotModalError(null);
        }}
        onBentukSnapshot={handleBentukSnapshot}
        isCreatingSnapshot={isCreatingSnapshot}
        bulan={bulan}
        tahun={tahun}
        rw={rw}
        errorMessage={snapshotModalError}
      />
    </>
  );
}
