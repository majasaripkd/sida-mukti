"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  FileSpreadsheet,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  X,
  Plus,
  RotateCcw,
  Loader2,
  Download,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PanduanImportWarga } from "./panduan-import-warga";
import {
  MAX_IMPORT_DATA_ROWS,
  MAX_IMPORT_FILE_SIZE_BYTES,
  type ImportWargaPreviewRow,
  type ImportWargaValidationResult,
  type ImportWargaRowInput,
} from "@/lib/validations/schema";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  readJsonSafely,
} from "@/lib/fetch-client";

interface ImportWargaModalProps {
  isOpen: boolean;
  onClose?: () => void;
  onImportSuccess?: (count: number) => void;
  onDownloadTemplate?: () => Promise<void> | void;
  /** Mode tampilan: "modal" (default) atau "page" untuk halaman submenu penuh. */
  variant?: "modal" | "page";
  /** Callback status berkas sudah divalidasi namun belum disimpan ke database. */
  onDirtyStateChange?: (hasUnsavedData: boolean) => void;
}

export function ImportWargaModal({
  isOpen,
  onClose,
  onImportSuccess,
  onDownloadTemplate,
  variant = "modal",
  onDirtyStateChange,
}: ImportWargaModalProps) {
  const isPage = variant === "page";
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState<boolean>(false);
  const [validationResult, setValidationResult] =
    useState<ImportWargaValidationResult | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    "semua" | "bermasalah" | "duplikat"
  >("semua");
  const [showSuccessModal, setShowSuccessModal] = useState<boolean>(false);
  const [importedCount, setImportedCount] = useState<number>(0);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef<boolean>(false);

  // Reset state saat modal dibuka/ditutup
  useEffect(() => {
    if (isOpen) {
      setSelectedFile(null);
      setFileError(null);
      setValidationResult(null);
      setIsSaving(false);
      savingRef.current = false;
      setSaveError(null);
      setActiveTab("semua");
      setShowSuccessModal(false);
      setImportedCount(0);
      setIsDownloadingTemplate(false);
    }
  }, [isOpen]);

  // Beri tahu parent bila berkas sudah divalidasi namun belum disimpan
  useEffect(() => {
    const hasUnsaved = Boolean(
      isOpen && validationResult && !showSuccessModal,
    );
    onDirtyStateChange?.(hasUnsaved);
    return () => {
      onDirtyStateChange?.(false);
    };
  }, [isOpen, validationResult, showSuccessModal, onDirtyStateChange]);

  const resetFormState = () => {
    setSelectedFile(null);
    setFileError(null);
    setValidationResult(null);
    setIsSaving(false);
    savingRef.current = false;
    setSaveError(null);
    setActiveTab("semua");
    setShowSuccessModal(false);
    setImportedCount(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleCloseSuccessModal = () => {
    setShowSuccessModal(false);
    if (isPage) {
      resetFormState();
      return;
    }
    onClose?.();
  };

  const handleDownloadTemplate = async () => {
    if (onDownloadTemplate) {
      try {
        setIsDownloadingTemplate(true);
        await onDownloadTemplate();
      } catch (err) {
        console.error("[ImportWargaModal] Error calling onDownloadTemplate:", err);
      } finally {
        setIsDownloadingTemplate(false);
      }
      return;
    }

    try {
      setIsDownloadingTemplate(true);
      setFileError(null);
      const res = await fetchClient("/api/bidan/master-warga/template", {
        cache: "no-store",
        retries: 1,
        timeoutMs: 30_000,
        errorContext: "bidan/import-warga-template",
      });
      if (!res.ok) {
        const json = await readJsonSafely<{ error?: string; message?: string }>(res);
        throw new Error(
          extractResponseErrorMessage(json, `Gagal mengunduh template (Status ${res.status}).`),
        );
      }
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = "Template_Import_Warga.xlsx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.error("[ImportWargaModal] Gagal mengunduh template:", err);
      setFileError(
        getFriendlyErrorMessage(
          err,
          "Gagal mengunduh template import warga.",
          "bidan/import-warga-template",
        ),
      );
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  /**
   * Pemilihan Berkas (§12.1, §12.3)
   */
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileError(null);
    setSaveError(null);
    setValidationResult(null);

    // §12.1 Validasi Ekstensi Berkas (.xlsx)
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      setFileError(
        "Format file tidak valid. Berkas wajib berformat .xlsx sesuai ketentuan template.",
      );
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    // §12.1 Validasi Batas Ukuran Berkas (Maksimal 5 MB)
    if (file.size > MAX_IMPORT_FILE_SIZE_BYTES) {
      setFileError(
        `Ukuran file melebihi batas maksimal 5 MB (${(file.size / (1024 * 1024)).toFixed(2)} MB). Berkas ditolak sebelum preview.`,
      );
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    // §12.3 Interaksi Pemilihan File: Nama file otomatis menggantikan tanda (+)
    setSelectedFile(file);

    // Lanjutkan ke tahap 2 (Preview) & tahap 3 (Validasi) otomatis (§12.2)
    await processFileValidation(file);
  };

  /**
   * Alur Validasi Berkas (§12.2, §13.1)
   */
  const processFileValidation = async (file: File) => {
    setIsValidating(true);
    setFileError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetchClient("/api/bidan/master-warga/import", {
        method: "POST",
        body: formData,
        retries: 0,
        timeoutMs: 45_000,
        errorContext: "bidan/import-warga-validate",
      });

      const json = await readJsonSafely<{
        success?: boolean;
        message?: string;
        error?: string;
        result?: ImportWargaValidationResult;
      }>(res);

      if (!res.ok || !json?.success || !json.result) {
        setFileError(
          extractResponseErrorMessage(json, "Gagal memproses validasi berkas import warga."),
        );
        setValidationResult(null);
        return;
      }

      setValidationResult(json.result);

      // Jika ada error berkas global (misal melebihi 1.000 baris atau format rusak)
      if (!json.result.isValid && json.result.rows.length === 0) {
        const firstErr = json.result.errors[0]?.message;
        setFileError(
          firstErr ||
          "Berkas ditolak sebelum tahap preview karena tidak memenuhi batasan import.",
        );
      }
    } catch (err) {
      console.error("[ImportWarga] Validation Error:", err);
      setFileError(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan internal saat memvalidasi berkas.",
          "bidan/import-warga-validate",
        ),
      );
    } finally {
      setIsValidating(false);
    }
  };

  /**
   * Reset Berkas yang dipilih untuk Unggah Ulang dari Awal (§13.5)
   */
  const handleResetFile = () => {
    setSelectedFile(null);
    setFileError(null);
    setValidationResult(null);
    setSaveError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  /**
   * Eksekusi Penyimpanan Import Warga (§12.4, §13.4, §24.2)
   */
  const handleExecuteImport = async () => {
    if (!validationResult || !validationResult.isValid) return;
    if (savingRef.current || isSaving) return;

    savingRef.current = true;
    setIsSaving(true);
    setSaveError(null);

    try {
      // Siapkan payload baris valid
      const payloadRows: ImportWargaRowInput[] = validationResult.rows.map(
        (r) => ({
          nama: r.nama,
          nik: r.nik,
          jenis_kelamin: r.jenis_kelamin as "Laki-Laki" | "Perempuan",
          rt_rw: r.rt_rw,
          domisili: (r.domisili as "Warga Asli" | "Warga Luar") || "Warga Asli",
          no_kk: r.no_kk,
          tanggal_lahir: r.tanggal_lahir,
          status_keluarga: r.status_keluarga as ImportWargaRowInput["status_keluarga"],
          status_keaktifan_warga: r.status_keaktifan_warga as ImportWargaRowInput["status_keaktifan_warga"],
          status_pernikahan: r.status_pernikahan as ImportWargaRowInput["status_pernikahan"],
          no_hp: r.no_hp,
          nama_ayah: r.nama_ayah,
          nama_ibu: r.nama_ibu,
          nama_pasangan: r.nama_pasangan,
        }),
      );

      const res = await fetchClient("/api/bidan/master-warga/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save", rows: payloadRows }),
        retries: 0,
        timeoutMs: 45_000,
        errorContext: "bidan/import-warga-execute",
      });

      const json = await readJsonSafely<{
        success?: boolean;
        message?: string;
        error?: string;
        count?: number;
      }>(res);

      if (!res.ok || !json?.success) {
        setSaveError(
          extractResponseErrorMessage(json, "Gagal menyimpan data import warga."),
        );
        return;
      }

      // Berhasil import
      const count = json.count || payloadRows.length;
      setImportedCount(count);
      onImportSuccess?.(count);
      setShowSuccessModal(true);
    } catch (err) {
      console.error("[ImportWarga] Execute Error:", err);
      setSaveError(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat menyimpan data ke database.",
          "bidan/import-warga-execute",
        ),
      );
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const hasErrors = validationResult && !validationResult.isValid;

  const isDuplicateRow = (r: ImportWargaPreviewRow) =>
    r.errors.some(
      (e) =>
        e.severity === "warning" ||
        e.message.toLowerCase().includes("duplikat") ||
        e.message.toLowerCase().includes("sudah terdaftar"),
    );

  const isProblematicFormatRow = (r: ImportWargaPreviewRow) =>
    r.errors.some(
      (e) =>
        e.severity === "danger" ||
        (!e.message.toLowerCase().includes("duplikat") &&
          !e.message.toLowerCase().includes("sudah terdaftar")),
    );

  const duplicateRowsCount = validationResult
    ? validationResult.rows.filter(isDuplicateRow).length
    : 0;

  const problematicFormatRowsCount = validationResult
    ? validationResult.rows.filter(isProblematicFormatRow).length
    : 0;

  const filteredRows =
    activeTab === "duplikat" && validationResult
      ? validationResult.rows.filter(isDuplicateRow)
      : activeTab === "bermasalah" && validationResult
        ? validationResult.rows.filter(isProblematicFormatRow)
        : validationResult?.rows || [];

  const mainContent = (
    <div
      className="space-y-5 text-xs font-[family-name:var(--font-roboto)]"
      style={{ fontFamily: "var(--font-roboto), sans-serif" }}
    >
          {/* ── 1. AREA PEMILIHAN FILE DENGAN TOMBOL (+) (§12.1, §12.3) ── */}
          <div className="rounded-xl border border-gray-200 bg-gray-50/50 p-4">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              id="import-warga-file-input"
            />

            {!selectedFile ? (
              // §12.3: Pop-up menyediakan tombol (+) untuk memilih file
              <label
                htmlFor="import-warga-file-input"
                className={cn(
                  "group flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-300 bg-white p-6 text-center cursor-pointer transition-all duration-300 ease-in-out",
                  "hover:border-green-500 hover:bg-green-50/30",
                  fileError && "border-red-300 bg-red-50/20",
                )}
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-green-100/80 text-green-700 transition-transform duration-300 group-hover:scale-110 shadow-sm">
                  <Plus className="h-6 w-6 stroke-[2.5]" />
                </div>
                <span className="mt-3 text-sm font-semibold text-gray-800 group-hover:text-green-700">
                  Pilih Berkas Excel (.xlsx)
                </span>
                <p className="mt-1 text-xs text-gray-500 max-w-sm">
                  Format <strong>.xlsx</strong> • Maksimal <strong>1.000 data</strong> • Ukuran file maks <strong>5 MB</strong>
                </p>
              </label>
            ) : (
              // §12.3: Setelah file dipilih, nama file otomatis menggantikan tanda (+)
              <div className="flex items-center justify-between rounded-xl border border-green-200 bg-green-50/70 p-3.5 shadow-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-green-600 text-white shadow-sm">
                    <FileSpreadsheet className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p
                        id="import-warga-selected-filename"
                        className="text-sm font-bold text-gray-900 truncate max-w-md"
                        title={selectedFile.name}
                      >
                        {selectedFile.name}
                      </p>
                      <span className="inline-flex shrink-0 items-center rounded-md bg-green-100 px-2 py-0.5 text-[10px] font-semibold text-green-800">
                        {(selectedFile.size / 1024).toFixed(1)} KB
                      </span>
                    </div>
                    {isValidating && (
                      <p className="text-[11px] mt-0.5">
                        <span
                          id="import-warga-validating-status"
                          className="inline-flex items-center gap-1.5 text-black font-medium"
                        >
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin shrink-0 text-black"
                            aria-hidden="true"
                          />
                          Tunggu, sistem sedang memvalidasi data
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    Ganti File
                  </button>
                  <button
                    type="button"
                    onClick={handleResetFile}
                    className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-200 hover:text-gray-700 transition-colors"
                    title="Batalkan & pilih ulang"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Error Berkas / Batasan (§12.1) */}
            {fileError && (
              <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-red-900 text-xs">
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-semibold block">Batas Validasi Berkas Gagal:</strong>
                  <span>{fileError}</span>
                </div>
              </div>
            )}
          </div>

          {/* ── 2. FEEDBACK STATUS VALIDASI ALL-OR-NOTHING (§13.1–§13.5) ── */}
          {validationResult && (
            <div className="space-y-3">
              {validationResult.isValid ? (
                // Status Sukses: 100% Valid
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs text-emerald-950 flex items-start gap-3 shadow-sm">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="font-bold text-emerald-900 text-sm">
                      Validasi Menyeluruh Berhasil
                    </h4>
                    <p className="text-emerald-800 mt-0.5 leading-relaxed">
                      Seluruh <strong>{validationResult.totalRows} data</strong> dalam berkas memenuhi aturan database.
                    </p>
                  </div>
                </div>
              ) : (
                // Status Gagal: Prinsip All-or-Nothing (§13.2, §13.4, §13.5)
                <div className="rounded-xl border border-red-200 bg-white p-4 text-xs text-red-950 shadow-sm space-y-2">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-bold text-red-950 text-sm">
                        Validasi Ditolak — Prinsip All-or-Nothing
                      </h4>
                      <p className="text-red-900 mt-1 leading-relaxed">
                        Ditemukan <strong>{validationResult.errorCount} kesalahan</strong> pada berkas. Sesuai prinsip All-or-Nothing, <strong>tidak ada satu pun data yang disimpan ke database</strong> sebelum seluruh berkas diperbaiki.
                      </p>
                      <p className="text-red-800/90 mt-1 text-[11px]">
                        <strong>Tindakan Bidan:</strong> Perbaiki kesalahan pada file Excel asli, lalu lakukan unggah ulang dari awal.
                      </p>
                    </div>
                  </div>

                  {/* Ringkasan Kode Warna Penandaan Error (§13.3) */}
                  <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-red-200/60 text-[11px]">
                    <span className="font-semibold text-gray-700">Penandaan Error:</span>
                    <span className="inline-flex items-center gap-1.5 text-amber-900">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400 border border-amber-500 inline-block" />
                      <strong>Kuning:</strong> Duplikat (sudah terdaftar di DB atau ganda dalam file)
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-red-900">
                      <span className="h-2.5 w-2.5 rounded-full bg-red-500 border border-red-600 inline-block" />
                      <strong>Merah:</strong> Format tidak valid / Kolom wajib kosong
                    </span>
                  </div>
                </div>
              )}

              {/* Tab Filter Tampilan Preview: Semua vs Bermasalah vs Duplikat */}
              <div className="flex flex-wrap items-center justify-between gap-y-2 gap-x-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-gray-800 text-xs whitespace-nowrap shrink-0">
                    Pratinjau Data ({validationResult.totalRows} Baris)
                  </span>
                  <span className="text-gray-400 shrink-0">•</span>
                  <div className="inline-flex rounded-lg border border-gray-200 p-0.5 bg-gray-100 text-xs shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveTab("semua")}
                      className={cn(
                        "px-2.5 py-1 rounded-md font-medium transition-colors",
                        activeTab === "semua"
                          ? "bg-white text-gray-900 shadow-sm"
                          : "text-gray-600 hover:text-gray-900",
                      )}
                    >
                      Semua ({validationResult.totalRows})
                    </button>
                    {hasErrors && (
                      <button
                        type="button"
                        id="import-warga-tab-bermasalah"
                        onClick={() => setActiveTab("bermasalah")}
                        className={cn(
                          "px-2.5 py-1 rounded-md font-medium transition-colors",
                          activeTab === "bermasalah"
                            ? "bg-red-600 text-white shadow-sm"
                            : "text-gray-700 hover:text-red-600 hover:bg-red-50",
                        )}
                      >
                        Bermasalah ({problematicFormatRowsCount})
                      </button>
                    )}
                    {hasErrors && (
                      <button
                        type="button"
                        id="import-warga-tab-duplikat"
                        onClick={() => setActiveTab("duplikat")}
                        className={cn(
                          "px-2.5 py-1 rounded-md font-medium transition-colors",
                          activeTab === "duplikat"
                            ? "bg-amber-400 text-amber-950 font-semibold shadow-sm"
                            : "text-gray-700 hover:text-amber-800 hover:bg-amber-50",
                        )}
                      >
                        Duplikat ({duplicateRowsCount})
                      </button>
                    )}
                  </div>
                </div>

                <div className="text-[11px] text-gray-500 shrink-0">
                  Kolom <strong className="font-semibold">Sasaran Individu</strong> dihitung otomatis dari tanggal lahir
                </div>
              </div>

              {/* ── 3. TABEL PREVIEW DENGAN PENANDAAN SEL MERAH / KUNING (§12.2, §13.3) ── */}
              <div className="rounded-xl border border-gray-200 overflow-hidden bg-white shadow-sm">
                <div className="max-h-72 overflow-x-auto overflow-y-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-gray-100/90 backdrop-blur-sm z-10 border-b border-gray-200 text-gray-700 font-bold uppercase tracking-wider text-[10px]">
                      <tr>
                        <th className="px-3 py-2.5 w-12 text-center">Baris</th>
                        <th className="px-3 py-2.5 min-w-[150px]">Nama</th>
                        <th className="px-3 py-2.5 min-w-[150px]">NIK</th>
                        <th className="px-3 py-2.5 min-w-[100px]">Jenis Kelamin</th>
                        <th className="px-3 py-2.5 min-w-[80px]">RT/RW</th>
                        <th className="px-3 py-2.5 min-w-[150px]">No KK</th>
                        <th className="px-3 py-2.5 min-w-[110px]">Tgl Lahir</th>
                        <th className="px-3 py-2.5 min-w-[120px] bg-green-50/70 text-green-900 font-bold">
                          Sasaran (Auto)
                        </th>
                        <th className="px-3 py-2.5 min-w-[120px]">Status Keluarga</th>
                        <th className="px-3 py-2.5 min-w-[100px]">Status Keaktifan</th>
                        <th className="px-3 py-2.5 min-w-[110px]">Status Nikah</th>
                        <th className="px-3 py-2.5 min-w-[110px]">No HP</th>
                        <th className="px-3 py-2.5 min-w-[180px]">Keterangan Validasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {filteredRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={13}
                            className="px-4 py-8 text-center text-gray-400 text-xs"
                          >
                            Tidak ada data yang ditampilkan pada filter ini.
                          </td>
                        </tr>
                      ) : (
                        filteredRows.map((row) => {
                          const nikError = row.errors.find((e) => e.field === "nik");
                          const namaError = row.errors.find((e) => e.field === "nama");
                          const rtRwError = row.errors.find((e) => e.field === "rt_rw");
                          const noKkError = row.errors.find((e) => e.field === "no_kk");
                          const tglError = row.errors.find(
                            (e) => e.field === "tanggal_lahir",
                          );
                          const jkError = row.errors.find(
                            (e) => e.field === "jenis_kelamin",
                          );
                          const skError = row.errors.find(
                            (e) => e.field === "status_keluarga",
                          );
                          const kaError = row.errors.find(
                            (e) => e.field === "status_keaktifan_warga",
                          );
                          const spError = row.errors.find(
                            (e) => e.field === "status_pernikahan",
                          );

                          return (
                            <tr
                              key={row.rowNumber}
                              className={cn(
                                "transition-colors",
                                !row.isValid
                                  ? "bg-red-50/40 hover:bg-red-50/70"
                                  : "hover:bg-gray-50/70",
                              )}
                            >
                              {/* Baris Excel */}
                              <td className="px-3 py-2 text-center font-semibold text-gray-500">
                                {row.rowNumber}
                              </td>

                              {/* Nama */}
                              <td
                                className={cn(
                                  "px-3 py-2 font-medium",
                                  namaError
                                    ? "bg-red-100 text-red-900 font-bold border-l-2 border-red-500"
                                    : "text-gray-900",
                                )}
                                title={namaError?.message}
                              >
                                {row.nama || <span className="text-red-500 italic">(kosong)</span>}
                              </td>

                              {/* NIK — Penandaan Kuning / Merah (§13.3, §14.2) */}
                              <td
                                className={cn(
                                  "px-3 py-2 font-mono text-[11px]",
                                  nikError
                                    ? nikError.severity === "warning"
                                      ? "bg-amber-100 text-amber-900 font-bold border-l-2 border-amber-500"
                                      : "bg-red-100 text-red-900 font-bold border-l-2 border-red-500"
                                    : "text-gray-700",
                                )}
                                title={nikError?.message}
                              >
                                {row.nik || <span className="text-red-500 italic">(kosong)</span>}
                              </td>

                              {/* Jenis Kelamin */}
                              <td
                                className={cn(
                                  "px-3 py-2",
                                  jkError ? "bg-red-100 text-red-900 font-bold" : "text-gray-700",
                                )}
                              >
                                {row.jenis_kelamin || "-"}
                              </td>

                              {/* RT/RW */}
                              <td
                                className={cn(
                                  "px-3 py-2 font-mono text-[11px]",
                                  rtRwError ? "bg-red-100 text-red-900 font-bold" : "text-gray-700",
                                )}
                                title={rtRwError?.message}
                              >
                                {row.rt_rw || "-"}
                              </td>

                              {/* No KK */}
                              <td
                                className={cn(
                                  "px-3 py-2 font-mono text-[11px]",
                                  noKkError ? "bg-red-100 text-red-900 font-bold" : "text-gray-700",
                                )}
                                title={noKkError?.message}
                              >
                                {row.no_kk || "-"}
                              </td>

                              {/* Tanggal Lahir */}
                              <td
                                className={cn(
                                  "px-3 py-2 font-mono text-[11px]",
                                  tglError ? "bg-red-100 text-red-900 font-bold" : "text-gray-700",
                                )}
                                title={tglError?.message}
                              >
                                {row.tanggal_lahir || "-"}
                              </td>

                              {/* Sasaran Individu (Derived Attribute §20.2, §20.3) */}
                              <td className="px-3 py-2 bg-green-50/50 text-green-800 font-semibold">
                                <span className="inline-flex items-center rounded-md bg-green-100/80 px-2 py-0.5 text-[11px] font-medium text-green-800">
                                  {row.sasaran_individu}
                                </span>
                              </td>

                              {/* Status Keluarga */}
                              <td
                                className={cn(
                                  "px-3 py-2",
                                  skError ? "bg-red-100 text-red-900 font-bold" : "text-gray-700",
                                )}
                              >
                                {row.status_keluarga || "-"}
                              </td>

                              {/* Status Keaktifan */}
                              <td
                                className={cn(
                                  "px-3 py-2",
                                  kaError ? "bg-red-100 text-red-900 font-bold" : "text-gray-700",
                                )}
                              >
                                {row.status_keaktifan_warga || "-"}
                              </td>

                              {/* Status Pernikahan */}
                              <td
                                className={cn(
                                  "px-3 py-2",
                                  spError ? "bg-red-100 text-red-900 font-bold" : "text-gray-700",
                                )}
                              >
                                {row.status_pernikahan || "-"}
                              </td>

                              {/* No HP */}
                              <td className="px-3 py-2 text-gray-600 font-mono text-[11px]">
                                {row.no_hp || "-"}
                              </td>

                              {/* Keterangan Validasi (§13.3) */}
                              <td className="px-3 py-2">
                                {row.isValid ? (
                                  <span className="inline-flex items-center text-emerald-700 font-medium">
                                    <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                                    Valid
                                  </span>
                                ) : (
                                  <div className="space-y-1">
                                    {row.errors.map((err, i) => (
                                      <span
                                        key={i}
                                        className={cn(
                                          "block text-[10px] leading-tight font-medium rounded px-1.5 py-0.5",
                                          err.severity === "warning"
                                            ? "bg-amber-100 text-amber-900 border border-amber-300"
                                            : "bg-red-100 text-red-900 border border-red-300",
                                        )}
                                      >
                                        {err.message}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Feedback Error Simpan ke Database */}
          {saveError && (
            <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-red-900 text-xs">
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
              <div>
                <strong className="font-semibold block">Gagal Menyimpan Data:</strong>
                <span>{saveError}</span>
              </div>
            </div>
          )}

          {/* ── 4. PANDUAN IMPORT DATA WARGA (COLLAPSIBLE / ACCORDION) ── */}
          <PanduanImportWarga hasFileSelected={!!selectedFile} />
        </div>
  );

  if (isPage) {
    if (!isOpen) return null;

    if (showSuccessModal) {
      return (
        <div
          className="flex flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-white px-6 py-12 text-center shadow-sm space-y-4 font-[family-name:var(--font-roboto)]"
          style={{ fontFamily: "var(--font-roboto), sans-serif" }}
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-sm animate-in zoom-in-90 duration-200">
            <CheckCircle2 className="h-9 w-9 stroke-[2]" />
          </div>

          <div className="space-y-1.5 max-w-md">
            <h3
              id="import-warga-success-title"
              className="text-lg font-bold text-gray-900"
            >
              Import Warga telah sukses
            </h3>
            <p className="text-xs sm:text-sm text-gray-500 leading-relaxed">
              {importedCount > 0
                ? `Sebanyak ${importedCount} data warga baru telah berhasil disimpan ke dalam sistem.`
                : "Seluruh data warga baru telah berhasil disimpan ke dalam sistem."}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2 w-full sm:w-auto">
            <Button
              id="import-warga-success-tutup-btn"
              type="button"
              variant="outline"
              onClick={handleCloseSuccessModal}
              className="w-full sm:w-auto text-xs h-10 px-5 rounded-xl font-semibold"
            >
              <RotateCcw className="h-4 w-4 mr-1.5" />
              Import Berkas Lain
            </Button>
            <Button
              asChild
              variant="default"
              className="w-full sm:w-auto text-xs h-10 px-5 rounded-xl font-semibold shadow-sm"
            >
              <Link href="/bidan/master-warga/data-warga">Lihat Data Warga</Link>
            </Button>
          </div>
        </div>
      );
    }

    return (
      <div
        className="flex w-full flex-col overflow-hidden rounded-2xl border border-gray-100/90 bg-white shadow-sm font-[family-name:var(--font-roboto)]"
        style={{ fontFamily: "var(--font-roboto), sans-serif" }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 bg-gray-50/70 px-3 py-3 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-green-50 text-green-700 border border-green-200">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-gray-900 leading-tight">
                Unggah &amp; Validasi Berkas Excel
              </p>
              <p className="text-[11px] text-gray-500 leading-snug">
                Format wajib .xlsx • Maks. {MAX_IMPORT_DATA_ROWS.toLocaleString("id-ID")} data • Maks. 5 MB
              </p>
            </div>
          </div>

          <Button
            type="button"
            id="download-template-btn"
            variant="outline"
            size="sm"
            onClick={handleDownloadTemplate}
            disabled={isDownloadingTemplate || isSaving}
            isLoading={isDownloadingTemplate}
            loadingLabel="Mengunduh..."
            className="flex items-center justify-center gap-1.5 text-gray-700 hover:text-green-700 hover:border-green-300 whitespace-nowrap w-full sm:w-auto"
          >
            <Download className="h-4 w-4 stroke-[1.75]" />
            <span>Download Template</span>
          </Button>
        </div>

        <div className="p-3 sm:p-6">{mainContent}</div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-gray-100 bg-gray-50/70 px-3 py-3 sm:px-6">
          <p className="text-[11px] text-gray-500">
            {validationResult && !showSuccessModal
              ? validationResult.isValid
                ? `Siap menyimpan ${validationResult.totalRows} data warga valid ke database.`
                : "Perbaiki kesalahan pada file Excel lalu unggah ulang."
              : "Pastikan data menggunakan template resmi agar validasi berjalan lancar."}
          </p>

          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 sm:gap-2.5 w-full sm:w-auto shrink-0">
            <Button
              type="button"
              id="import-warga-reset-btn"
              variant="outline"
              size="sm"
              onClick={handleResetFile}
              disabled={!selectedFile || isSaving || isValidating}
              className="flex items-center justify-center !gap-1.5 w-full sm:w-auto !h-auto min-h-9 py-2 !px-2.5 sm:!px-3 !whitespace-normal text-center leading-tight"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Berkas</span>
            </Button>

            <Button
              type="button"
              id="import-warga-submit-btn"
              variant="default"
              size="sm"
              onClick={handleExecuteImport}
              disabled={
                !validationResult ||
                !validationResult.isValid ||
                isSaving ||
                isValidating
              }
              isLoading={isSaving}
              loadingLabel="Menyimpan"
              className="w-full sm:w-auto !h-auto min-h-9 py-2 !px-2.5 sm:!px-3 !whitespace-normal text-center leading-tight"
            >
              Import Data
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <Modal
        isOpen={isOpen && !showSuccessModal}
        onClose={() => onClose?.()}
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
            <div>
              <h2 className="text-base font-bold text-gray-900 leading-tight">
                Import Warga
              </h2>
            </div>
          </div>
        }
        size="xl"
        className="max-w-5xl xl:max-w-6xl w-full font-[family-name:var(--font-roboto)]"
        footer={
          <div
            className="flex flex-wrap justify-end items-center gap-3 font-[family-name:var(--font-roboto)]"
            style={{ fontFamily: "var(--font-roboto), sans-serif" }}
          >
            {/* Tombol Kembali mendampingi tombol Import */}
            <Button
              type="button"
              id="import-warga-kembali-btn"
              variant="outline"
              onClick={() => onClose?.()}
              disabled={isSaving || isValidating}
            >Kembali</Button>

            {/* Tombol Import di pojok kanan bawah */}
            <Button
              type="button"
              id="import-warga-submit-btn"
              variant="default"
              onClick={handleExecuteImport}
              disabled={
                !validationResult ||
                !validationResult.isValid ||
                isSaving ||
                isValidating
              }
              isLoading={isSaving}
              loadingLabel="Menyimpan"
            >
              Import
            </Button>

            {/* Tombol Download Template di sebelah kanan tombol Import */}
            <Button
              type="button"
              id="download-template-btn"
              variant="outline"
              onClick={handleDownloadTemplate}
              disabled={isDownloadingTemplate || isSaving}
              isLoading={isDownloadingTemplate}
              loadingLabel="Mengunduh..."
              className="flex items-center gap-1.5 text-gray-700 hover:text-green-700 hover:border-green-300 whitespace-nowrap"
            >
              <Download className="h-4 w-4 stroke-[1.75]" />
              <span>Download Template</span>
            </Button>
          </div>
        }
      >
        {mainContent}
      </Modal>

      {/* ── Pop-Up Sukses Import Data Warga ── */}
      <Modal
        isOpen={isOpen && showSuccessModal}
        onClose={handleCloseSuccessModal}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        hideCloseButton={true}
        size="max-w-xs"
        className="text-center font-[family-name:var(--font-roboto)]"
      >
        <div
          className="flex flex-col items-center justify-center p-0 space-y-3 font-[family-name:var(--font-roboto)]"
          style={{ fontFamily: "var(--font-roboto), sans-serif" }}
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-sm animate-in zoom-in-90 duration-200">
            <CheckCircle2 className="h-8 w-8 stroke-[2]" />
          </div>

          <div className="space-y-1 text-center">
            <h4
              id="import-warga-success-title"
              className="text-base font-bold text-gray-900"
            >
              Import Warga telah sukses
            </h4>
            <p className="text-xs text-gray-500 leading-relaxed max-w-xs">
              {importedCount > 0
                ? `Sebanyak ${importedCount} data warga baru telah berhasil disimpan ke dalam sistem.`
                : "Seluruh data warga baru telah berhasil disimpan ke dalam sistem."}
            </p>
          </div>

          <div className="pt-2 w-full">
            <Button
              id="import-warga-success-tutup-btn"
              type="button"
              variant="default"
              onClick={handleCloseSuccessModal}
              className="w-full text-xs h-10 rounded-xl font-semibold shadow-sm bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              Tutup
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
