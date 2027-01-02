"use client";

import React, { useState, useRef, useCallback } from "react";
import {
  FileSpreadsheet,
  Download,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Calendar,
  MapPin,
  Info,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { ModalSnapshotBelumTersedia } from "./modal-snapshot-belum-tersedia";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import { buildRwFilterOptions } from "@/lib/wilayah-config";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
} from "@/lib/fetch-client";

export type KategoriLaporanUI = "K2" | "K3";
export type JenisFileLaporanUI = "Tabel_Rekapitulasi" | "Data_Register";

interface ModalEksporExcelProps {
  isOpen: boolean;
  onClose: () => void;
  kategori: KategoriLaporanUI;
  mode: "riwayat-hari-ini" | "arsip";
  defaultRw?: string;
  availableYears?: number[];
}

const OUTPUT_OPTIONS_K2 = [
  {
    id: "Ibu Hamil/Nifas/Menyusui",
    label: "Ibu Hamil / Nifas / Menyusui",
  },
  {
    id: "Bayi/Balita/Apras",
    label: "Bayi / Balita / Apras",
  },
  {
    id: "Anak/Remaja",
    label: "Anak / Remaja",
  },
];

const OUTPUT_OPTIONS_K3 = [
  {
    id: "Dewasa/Lansia",
    label: "Dewasa / Lansia",
  },
];

const BULAN_OPTIONS = [
  { value: "all", label: "Tahunan (Semua Bulan / Jan–Des)" },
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

function normalizeRwInput(raw?: string): string {
  if (!raw) return "SEMUA";
  const trimmed = raw.trim();
  const upper = trimmed.toUpperCase();
  if (upper === "SEMUA" || upper === "SEMUA RW" || upper === "ALL") {
    return "SEMUA";
  }
  return trimmed.padStart(2, "0");
}

const cachedAvailableYearsMap: Record<string, number[]> = {};

export function ModalEksporExcel({
  isOpen,
  onClose,
  kategori,
  mode,
  defaultRw,
  availableYears: propAvailableYears,
}: ModalEksporExcelProps) {
  const isRiwayatHariIni = mode === "riwayat-hari-ini";
  const { wilayah: wilayahOptions } = useWilayahOptions({ includeHistorical: true });
  const dynamicRwOptions = buildRwFilterOptions(wilayahOptions, {
    allValue: "SEMUA",
    allLabel: "Semua RW",
    includeInactive: true,
  });
  const isArsip = mode === "arsip";
  const isK3 = kategori === "K3";

  // §17 & §18 Kluster3_Riwayat_Skrining.md:
  // K3 hanya memiliki satu kelompok output laporan: Dewasa/Lansia.
  // - Riwayat Hari Ini K3: 1 langkah (Pilih Jenis Laporan -> download otomatis).
  // - Arsip K3: 2 langkah (Langkah 1: Jenis File -> Langkah 2: Wilayah & Waktu -> download).
  // - K2: Riwayat Hari Ini 2 langkah (Jenis File -> Sasaran Output), Arsip 3 langkah (Jenis File -> Sasaran Output -> Wilayah & Waktu).
  const maxStep = isK3
    ? isRiwayatHariIni
      ? 1
      : 2
    : isRiwayatHariIni
      ? 2
      : 3;

  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;

  const [availableYearsState, setAvailableYearsState] = useState<number[]>(
    propAvailableYears ?? cachedAvailableYearsMap[kategori] ?? [currentYear],
  );

  React.useEffect(() => {
    if (propAvailableYears && propAvailableYears.length > 0) {
      setAvailableYearsState(propAvailableYears);
      return;
    }

    if (cachedAvailableYearsMap[kategori] && cachedAvailableYearsMap[kategori].length > 0) {
      setAvailableYearsState(cachedAvailableYearsMap[kategori]);
      return;
    }

    const controller = new AbortController();
    async function loadYears() {
      try {
        const res = await fetchClient(`/api/v1/laporan/years?kategori=${kategori}`, {
          retries: 1,
          timeoutMs: 12_000,
          signal: controller.signal,
          errorContext: "laporan/ekspor-excel-years",
        });
        if (res.ok) {
          const data = await readJsonSafely<{ years?: number[] }>(res);
          const years = Array.isArray(data?.years) ? data.years : [];
          if (!controller.signal.aborted && years.length > 0) {
            cachedAvailableYearsMap[kategori] = years;
            setAvailableYearsState(years);
          }
        }
      } catch (e) {
        if (isAbortError(e)) return;
        // Fallback tetap pada [currentYear]
      }
    }
    loadYears();

    return () => {
      controller.abort();
    };
  }, [kategori, propAvailableYears]);

  const [step, setStep] = useState<number>(1);
  const [jenisFile, setJenisFile] = useState<JenisFileLaporanUI>("Tabel_Rekapitulasi");
  const [output, setOutput] = useState<string>(
    isK3
      ? "Dewasa/Lansia"
      : (OUTPUT_OPTIONS_K2[0]?.id ?? "Ibu Hamil/Nifas/Menyusui"),
  );
  const [rw, setRw] = useState<string>(
    isArsip ? "SEMUA" : normalizeRwInput(defaultRw),
  );
  const [tahun, setTahun] = useState<number>(currentYear);
  const [bulan, setBulan] = useState<string>(
    isRiwayatHariIni ? String(currentMonth) : "all",
  );
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSnapshotMissingModalOpen, setIsSnapshotMissingModalOpen] = useState<boolean>(false);
  const [isCreatingSnapshot, setIsCreatingSnapshot] = useState<boolean>(false);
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

  React.useEffect(() => {
    return () => {
      clearProgressTimer();
    };
  }, [clearProgressTimer]);

  // Daftar opsi tahun dinamis: selalu memuat currentYear, tahun terpilih, dan data tahun historis secara descending
  const displayYears = Array.from(
    new Set([currentYear, ...availableYearsState, tahun]),
  ).sort((a, b) => b - a);

  // Reset & sync state saat modal dibuka
  React.useEffect(() => {
    if (isOpen) {
      setStep(1);
      setJenisFile("Tabel_Rekapitulasi");
      setOutput(
        isK3
          ? "Dewasa/Lansia"
          : (OUTPUT_OPTIONS_K2[0]?.id ?? "Ibu Hamil/Nifas/Menyusui"),
      );
      setRw(isArsip ? "SEMUA" : normalizeRwInput(defaultRw));
      const nowYear = new Date().getFullYear();
      const nowMonth = new Date().getMonth() + 1;
      setTahun(nowYear);
      setBulan(isRiwayatHariIni ? String(nowMonth) : "all");
      setIsDownloading(false);
      setErrorMessage(null);

      // Pastikan data tahun selalu sinkron dengan database saat modal dibuka
      if (!propAvailableYears) {
        const controller = new AbortController();
        fetchClient(`/api/v1/laporan/years?kategori=${kategori}`, {
          retries: 1,
          timeoutMs: 12_000,
          signal: controller.signal,
          errorContext: "laporan/ekspor-excel-years-open",
        })
          .then((res) => (res.ok ? readJsonSafely<{ years?: number[] }>(res) : null))
          .then((data) => {
            const years = Array.isArray(data?.years) ? data.years : [];
            if (!controller.signal.aborted && years.length > 0) {
              cachedAvailableYearsMap[kategori] = years;
              setAvailableYearsState(years);
            }
          })
          .catch(() => { });
        return () => {
          controller.abort();
        };
      }
    }
  }, [isOpen, isArsip, isK3, isRiwayatHariIni, defaultRw, kategori, propAvailableYears]);

  const outputList = isK3 ? OUTPUT_OPTIONS_K3 : OUTPUT_OPTIONS_K2;

  const handleReset = () => {
    clearProgressTimer();
    setStep(1);
    setJenisFile("Tabel_Rekapitulasi");
    setOutput(
      isK3
        ? "Dewasa/Lansia"
        : (OUTPUT_OPTIONS_K2[0]?.id ?? "Ibu Hamil/Nifas/Menyusui"),
    );
    setRw(isArsip ? "SEMUA" : normalizeRwInput(defaultRw));
    const nowYear = new Date().getFullYear();
    const nowMonth = new Date().getMonth() + 1;
    setTahun(nowYear);
    setBulan(isRiwayatHariIni ? String(nowMonth) : "all");
    setIsDownloading(false);
    setErrorMessage(null);
    setIsSnapshotMissingModalOpen(false);
    setIsCreatingSnapshot(false);
    setSnapshotModalError(null);
  };

  const handleClose = () => {
    handleReset();
    onClose();
  };

  const handleDownload = async (overrideJenisFile?: JenisFileLaporanUI, overrideRw?: string) => {
    const fileToDownload = overrideJenisFile || jenisFile;
    const targetRw = overrideRw || rw;
    setIsDownloading(true);
    setErrorMessage(null);
    startProgressTimer();

    try {
      const params = new URLSearchParams();
      params.set("jenis_file", fileToDownload);
      params.set("kategori", kategori);
      params.set("output", isK3 ? "Dewasa/Lansia" : output);

      if (!isRiwayatHariIni) {
        params.set("rw", targetRw);
        params.set("tahun", String(tahun));
        if (fileToDownload === "Tabel_Rekapitulasi" && bulan !== "all") {
          params.set("bulan", bulan);
        }
      } else {
        // Pada Riwayat Hari Ini: tahun menggunakan tahun berjalan, bulan hari ini
        params.set("tahun", String(tahun));
        if (fileToDownload === "Tabel_Rekapitulasi") {
          params.set("bulan", String(currentMonth));
        }
        // §17.3: Nilai RW yang digunakan pada proses ekspor mengikuti RW aktif pada context kegiatan
        // dan diteruskan sebagai parameter wilayah laporan ke backend.
        const effectiveRw = defaultRw || rw;
        if (effectiveRw) {
          params.set("rw", effectiveRw);
        }
      }

      const exportUrl = `/api/v1/laporan/export?${params.toString()}`;

      // Lakukan fetch untuk memeriksa status response sebelum trigger download
      const response = await fetchClient(exportUrl, {
        retries: 1,
        timeoutMs: 60_000,
        errorContext: "laporan/ekspor-excel-download",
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
          setIsDownloading(false);
          setErrorMessage(null);
          setIsSnapshotMissingModalOpen(true);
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

      // Ambil header Content-Disposition untuk nama file
      const disposition = response.headers.get("Content-Disposition");
      let filename = "Laporan_Posyandu.xlsx";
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
      console.warn("[ModalEksporExcel] Download notice:", err);
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat mengunduh laporan. Silakan coba kembali.",
          "laporan/ekspor-excel-download",
        ),
      );
    } finally {
      clearProgressTimer();
      setIsDownloading(false);
    }
  };

  const handleBentukSnapshotExcel = async () => {
    if (bulan === "all") return;
    const bulanNum = parseInt(bulan, 10);
    setIsCreatingSnapshot(true);
    setSnapshotModalError(null);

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
        errorContext: "laporan/ekspor-excel-snapshot-create",
      });

      const data = await readJsonSafely<{ error?: string; message?: string }>(res);
      if (!res.ok) {
        setSnapshotModalError(
          extractResponseErrorMessage(data, "Gagal membentuk snapshot periode."),
        );
        setIsCreatingSnapshot(false);
        return;
      }

      // Berhasil membentuk snapshot: tutup pop-up card status, lalu otomatis download laporan
      setIsSnapshotMissingModalOpen(false);
      setSnapshotModalError(null);
      await handleDownload();
    } catch (e: unknown) {
      console.warn("[ModalEksporExcel] Bentuk snapshot notice:", e);
      setSnapshotModalError(
        getFriendlyErrorMessage(
          e,
          "Terjadi kesalahan saat membentuk snapshot.",
          "laporan/ekspor-excel-snapshot-create",
        ),
      );
    } finally {
      setIsCreatingSnapshot(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={handleClose}
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        title={
          <div className="flex items-center gap-2 text-emerald-800">
            <FileSpreadsheet className="h-5 w-5 sm:h-6 sm:w-6 text-emerald-600 shrink-0" />
            <span className="text-base sm:text-lg font-bold">Ekspor Laporan</span>
          </div>
        }
        className="max-w-xl !p-4 sm:!p-6"
      >
        <div className="space-y-4 sm:space-y-6">
          {/* Step Indicator */}
          {isK3 ? (
            // Step Indicator khusus K3
            isRiwayatHariIni ? (
              <div className="flex items-center gap-2 border-b pb-3 text-xs font-medium text-emerald-700">
                <span className="flex h-[18px] w-[18px] sm:h-5 sm:w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white text-[10px] sm:text-[11px] font-bold">
                  1
                </span>
                <span className="text-[11px] sm:text-xs font-medium">Pilih Jenis Laporan (Output Baku: Dewasa/Lansia)</span>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-1.5 sm:gap-2 border-b pb-3 text-xs font-medium text-gray-500 overflow-x-auto scrollbar-hide">
                <span className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0">
                  <span
                    className={`flex h-[18px] w-[18px] sm:h-5 sm:w-5 shrink-0 items-center justify-center rounded-full text-[10px] sm:text-[11px] font-bold transition-colors ${step >= 1 ? "bg-emerald-600 text-white" : "bg-gray-200 text-gray-700"
                      }`}
                  >
                    1
                  </span>
                  <span className={`whitespace-nowrap text-[10.5px] sm:text-xs transition-colors ${step >= 1 ? "text-gray-800 font-semibold" : "text-gray-400 font-normal"}`}>
                    Jenis File
                  </span>
                </span>
                <ChevronRight className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-gray-400 shrink-0" />
                <span className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0">
                  <span
                    className={`flex h-[18px] w-[18px] sm:h-5 sm:w-5 shrink-0 items-center justify-center rounded-full text-[10px] sm:text-[11px] font-bold transition-colors ${step >= 2 ? "bg-emerald-600 text-white" : "bg-gray-200 text-gray-700"
                      }`}
                  >
                    2
                  </span>
                  <span className={`whitespace-nowrap text-[10.5px] sm:text-xs transition-colors ${step >= 2 ? "text-gray-800 font-semibold" : "text-gray-400 font-normal"}`}>
                    Wilayah & Waktu
                  </span>
                </span>
              </div>
            )
          ) : (
            // Step Indicator untuk K2
            <div className="flex items-center justify-between gap-1 sm:gap-2 border-b pb-3 text-xs font-medium text-gray-500 overflow-x-auto scrollbar-hide">
              <span className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0">
                <span
                  className={`flex h-[18px] w-[18px] sm:h-5 sm:w-5 shrink-0 items-center justify-center rounded-full text-[10px] sm:text-[11px] font-bold transition-colors ${step >= 1 ? "bg-emerald-600 text-white" : "bg-gray-200 text-gray-700"
                    }`}
                >
                  1
                </span>
                <span className={`whitespace-nowrap text-[10.5px] sm:text-xs transition-colors ${step >= 1 ? "text-gray-800 font-semibold" : "text-gray-400 font-normal"}`}>
                  Jenis File
                </span>
              </span>
              <ChevronRight className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-gray-400 shrink-0" />
              <span className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0">
                <span
                  className={`flex h-[18px] w-[18px] sm:h-5 sm:w-5 shrink-0 items-center justify-center rounded-full text-[10px] sm:text-[11px] font-bold transition-colors ${step >= 2 ? "bg-emerald-600 text-white" : "bg-gray-200 text-gray-700"
                    }`}
                >
                  2
                </span>
                <span className={`whitespace-nowrap text-[10.5px] sm:text-xs transition-colors ${step >= 2 ? "text-gray-800 font-semibold" : "text-gray-400 font-normal"}`}>
                  Sasaran Output
                </span>
              </span>
              {!isRiwayatHariIni && (
                <>
                  <ChevronRight className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-gray-400 shrink-0" />
                  <span className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0">
                    <span
                      className={`flex h-[18px] w-[18px] sm:h-5 sm:w-5 shrink-0 items-center justify-center rounded-full text-[10px] sm:text-[11px] font-bold transition-colors ${step >= 3 ? "bg-emerald-600 text-white" : "bg-gray-200 text-gray-700"
                        }`}
                    >
                      3
                    </span>
                    <span className={`whitespace-nowrap text-[10.5px] sm:text-xs transition-colors ${step >= 3 ? "text-gray-800 font-semibold" : "text-gray-400 font-normal"}`}>
                      Wilayah & Waktu
                    </span>
                  </span>
                </>
              )}
            </div>
          )}

          {/* Error Alert */}
          {errorMessage && (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 animate-in fade-in"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-500 mt-0.5" />
                <div>
                  <p className="font-semibold text-red-800">Gagal Mengunduh</p>
                  <p className="text-red-700 mt-0.5 leading-relaxed">{errorMessage}</p>
                </div>
              </div>

              {(errorMessage.includes("Snapshot periode") || errorMessage.includes("belum tersedia")) && bulan !== "all" && (
                <div className="pt-2 border-t border-red-200/80 flex items-center justify-between">
                  <span className="text-[11px] text-red-600 font-medium">
                    Bentuk snapshot periode ini agar laporan dapat diekspor:
                  </span>
                  <Button
                    type="button"
                    id="btn-bentuk-snapshot-excel-error"
                    size="sm"
                    onClick={handleBentukSnapshotExcel}
                    disabled={isCreatingSnapshot || isDownloading}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs h-7 px-3 shadow-sm"
                  >
                    {isCreatingSnapshot ? "Membentuk Snapshot..." : "Bentuk Snapshot Periode Ini"}
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* STEP 1: PILIH JENIS FILE LAPORAN (K2 & K3) */}
          {step === 1 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="block text-sm font-semibold text-gray-800">
                  {isK3 && isRiwayatHariIni
                    ? "Pilih Jenis Laporan (Unduh Otomatis):"
                    : "Langkah 1: Pilih Format File Laporan"}
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  id="btn-pilih-tabel-rekapitulasi"
                  data-testid="btn-pilih-tabel-rekapitulasi"
                  onClick={() => {
                    setJenisFile("Tabel_Rekapitulasi");
                    // §17.3: Pada Riwayat Hari Ini K3, pemilihan jenis file langsung mengunduh file otomatis
                    if (isK3 && isRiwayatHariIni) {
                      handleDownload("Tabel_Rekapitulasi");
                    }
                  }}
                  className={`w-full flex ${isK3 && isRiwayatHariIni
                    ? "flex-col text-left p-4"
                    : "items-center justify-between py-3.5 px-4 min-h-[52px]"
                    } rounded-xl border-2 transition-all ${jenisFile === "Tabel_Rekapitulasi"
                      ? "border-emerald-600 bg-emerald-50/50 ring-2 ring-emerald-500/20"
                      : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                    }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="font-semibold text-gray-900 text-sm">
                      Tabel Rekapitulasi
                    </span>
                    {jenisFile === "Tabel_Rekapitulasi" && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    )}
                  </div>
                  {isK3 && isRiwayatHariIni && (
                    <span className="text-[11px] text-emerald-700 font-medium mt-2 flex items-center gap-1">
                      <Download className="h-3.5 w-3.5" /> Klik untuk unduh .xlsx
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  id="btn-pilih-data-register"
                  data-testid="btn-pilih-data-register"
                  onClick={() => {
                    setJenisFile("Data_Register");
                    // §17.3: Pada Riwayat Hari Ini K3, pemilihan jenis file langsung mengunduh file otomatis
                    if (isK3 && isRiwayatHariIni) {
                      handleDownload("Data_Register");
                    }
                  }}
                  className={`w-full flex ${isK3 && isRiwayatHariIni
                    ? "flex-col text-left p-4"
                    : "items-center justify-between py-3.5 px-4 min-h-[52px]"
                    } rounded-xl border-2 transition-all ${jenisFile === "Data_Register"
                      ? "border-emerald-600 bg-emerald-50/50 ring-2 ring-emerald-500/20"
                      : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                    }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="font-semibold text-gray-900 text-sm">
                      Data Register
                    </span>
                    {jenisFile === "Data_Register" && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    )}
                  </div>
                  {isK3 && isRiwayatHariIni && (
                    <span className="text-[11px] text-emerald-700 font-medium mt-2 flex items-center gap-1">
                      <Download className="h-3.5 w-3.5" /> Klik untuk unduh .xlsx
                    </span>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: KHUSUS K2 = PILIH OUTPUT SASARAN */}
          {step === 2 && !isK3 && (
            <div className="space-y-3">
              <label className="block text-sm font-semibold text-gray-800">
                Langkah 2: Pilih Sasaran Output ({kategori})
              </label>
              <div className="space-y-2">
                {outputList.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setOutput(opt.id)}
                    className={`w-full flex items-center justify-between py-3.5 px-4 min-h-[52px] rounded-xl border-2 text-left transition-all ${output === opt.id
                      ? "border-emerald-600 bg-emerald-50/50 ring-2 ring-emerald-500/20"
                      : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                      }`}
                  >
                    <span className="font-semibold text-gray-900 text-sm">
                      {opt.label}
                    </span>
                    {output === opt.id && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* STEP WILAYAH & WAKTU (K3 Step 2 Arsip, K2 Step 3 Arsip) */}
          {((isK3 && step === 2) || (!isK3 && step === 3)) && !isRiwayatHariIni && (
            <div className="space-y-4">
              <label className="block text-sm font-semibold text-gray-800">
                {isK3
                  ? "Langkah 2: Tentukan Wilayah & Periode Pelaporan"
                  : "Langkah 3: Tentukan Wilayah & Periode Pelaporan"}
              </label>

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

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* RW Selector */}
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1 flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                    Wilayah RW
                  </label>
                  <select
                    id={isK3 ? "select-rw-k3" : "select-rw-k2"}
                    data-testid={isK3 ? "select-rw-k3" : "select-rw-k2"}
                    value={rw}
                    onChange={(e) => setRw(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  >
                    {dynamicRwOptions.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Tahun Selector */}
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-emerald-600" />
                    Tahun
                  </label>
                  <select
                    id={isK3 ? "select-tahun-k3" : "select-tahun-k2"}
                    data-testid={isK3 ? "select-tahun-k3" : "select-tahun-k2"}
                    value={tahun}
                    onChange={(e) => setTahun(parseInt(e.target.value, 10))}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  >
                    {displayYears.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Bulan Selector (Hanya untuk Tabel Rekapitulasi) */}
              {jenisFile === "Tabel_Rekapitulasi" && (
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-emerald-600" />
                    Bulan Laporan
                  </label>
                  <select
                    id={isK3 ? "select-bulan-k3" : "select-bulan-k2"}
                    data-testid={isK3 ? "select-bulan-k3" : "select-bulan-k2"}
                    value={bulan}
                    onChange={(e) => setBulan(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  >
                    {BULAN_OPTIONS.map((b) => (
                      <option key={b.value} value={b.value}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-gray-500 mt-1">
                    Pilih bulan spesifik untuk rekap bulanan atau tahunan penuh.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 border-t pt-4">
            <div className="w-full sm:w-auto">
              {step > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setStep((s) => s - 1)}
                  disabled={isDownloading}
                  className="w-full sm:w-auto min-h-10 sm:min-h-9 border-gray-300 text-gray-700 hover:bg-gray-50 font-medium text-xs sm:text-sm inline-flex items-center justify-center px-4"
                >
                  <span className="leading-none text-center">Kembali</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleClose}
                  disabled={isDownloading}
                  className="w-full sm:w-auto min-h-10 sm:min-h-9 border-gray-300 text-gray-700 hover:bg-gray-50 font-medium text-xs sm:text-sm inline-flex items-center justify-center px-4"
                >
                  <span className="leading-none text-center">Batal</span>
                </Button>
              )}
            </div>

            <div className="w-full sm:w-auto sm:flex sm:justify-end">
              {step < maxStep ? (
                <Button
                  type="button"
                  size="sm"
                  id="btn-ekspor-lanjut"
                  data-testid="btn-ekspor-lanjut"
                  onClick={() => setStep((s) => s + 1)}
                  className="w-full sm:w-auto min-h-10 sm:min-h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs sm:text-sm shadow-sm inline-flex items-center justify-center px-4"
                >
                  <span className="leading-none text-center">Lanjut</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  id="btn-unduh-excel"
                  data-testid="btn-unduh-excel"
                  onClick={() => handleDownload()}
                  disabled={isDownloading}
                  className="w-full sm:w-auto min-h-10 sm:min-h-9 py-2 px-4 bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center justify-center gap-2 shadow-sm font-medium text-xs sm:text-sm leading-normal"
                >
                  {isDownloading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                      <span className="text-center sm:text-right whitespace-normal sm:whitespace-nowrap leading-none">
                        {downloadStep === 3
                          ? "3/3 Menyusun berkas"
                          : downloadStep === 2
                            ? "2/3 Mengolah Data"
                            : "1/3 Menghubungkan"}
                      </span>
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4 shrink-0" />
                      <span className="leading-none">Unduh File Excel</span>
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
        onBentukSnapshot={handleBentukSnapshotExcel}
        isCreatingSnapshot={isCreatingSnapshot}
        bulan={bulan}
        tahun={tahun}
        rw={rw}
        errorMessage={snapshotModalError}
      />
    </>
  );
}
