"use client";

import React, { useState, useRef, useEffect } from "react";
import { FileDown, ChevronDown, Check, Info, Download, AlertTriangle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  LABEL_PEMICU_EKSPOR,
  type UkuranKertasPdf,
  type ItemAksiDropdownEkspor,
  type NilaiRwValid,
  ID_AKSI_WHATSAPP,
  ID_AKSI_UNDUH,
  DEFAULT_AKSI_DROPDOWN_EKSPOR,
  formatCanonicalPdfFilename,
  resolveRwFromJadwalPosyandu,
  distribusikanDokumenPdfWhatsAppWithFallback,
  isShareAbortError,
  PESAN_PEMBATALAN_PENGGUNA,
  type HasilDistribusiPdfWithFallback,
} from "@/lib/pdf";

export interface PemicuEksporPdfProps {
  /** Ukuran kertas yang dipilih (mode controlled) */
  ukuranKertas?: UkuranKertasPdf;
  /** Ukuran kertas default (mode uncontrolled, default "A4" sesuai §2.1) */
  defaultUkuranKertas?: UkuranKertasPdf;
  /** Callback saat ukuran kertas berubah */
  onUkuranKertasChange?: (ukuran: UkuranKertasPdf) => void;

  /** Status tampilan panel pilihan ekspor (mode controlled) */
  isOpen?: boolean;
  /** Status tampilan awal panel pilihan ekspor (default false) */
  defaultOpen?: boolean;
  /** Callback saat status tampilan panel berubah */
  onOpenChange?: (open: boolean) => void;

  /** Daftar aksi untuk tombol aksi dropdown (§6.2, §7.1, §7.2) */
  aksiItems?: ItemAksiDropdownEkspor[];
  /** Callback saat item aksi pada dropdown dipilih */
  onSelectAksi?: (aksiId: string, ukuranKertas: UkuranKertasPdf) => void;

  /** Callback saat aksi membagikan ke WhatsApp dipilih (§7.1) */
  onBagikanWhatsApp?: (ukuranKertas: UkuranKertasPdf) => void | Promise<void>;
  /** Callback saat aksi mengunduh file PDF dipilih (§7.2) */
  onUnduhPdf?: (ukuranKertas: UkuranKertasPdf) => void | Promise<void>;

  /** Nilai RW jadwal posyandu untuk pembentukan canonical filename (§10, default "01") */
  jadwalRw?: string | NilaiRwValid;
  /** Nama file PDF kustom (opsional, default jika tidak ditentukan: format canonical Posyandu_Sida_Mukti_RW_{rw}.pdf) */
  filename?: string;
  /** Fungsi pembuat konten PDF (Blob/File/string) untuk proses pembagian otomatis (§8 & §9) */
  generatePdfBlob?: (ukuran: UkuranKertasPdf) => Promise<Blob | File | string | BlobPart[] | Uint8Array> | Blob | File | string | BlobPart[] | Uint8Array;
  /** Status feedback terkontrol (opsional) */
  feedback?: HasilDistribusiPdfWithFallback | null;
  /** Callback saat status feedback proses distribusi / fallback berubah (§8.1, §9.1, §9.2, §9.3) */
  onFeedbackChange?: (feedback: HasilDistribusiPdfWithFallback | null) => void;
  /** Apakah fallback otomatis aktif saat aksi WhatsApp dipilih (default true) */
  enableAutomaticFallback?: boolean;

  /** Apakah pemicu dinonaktifkan */
  disabled?: boolean;
  /** Class kustom tambahan pada container */
  className?: string;
  /** Label pada tombol aksi dropdown */
  dropdownLabel?: string;
}

/**
 * Komponen Pemicu & Pilihan Ekspor PDF Posyandu
 * Sesuai Dokumen Sumber _Global/06.md:
 * - §6.1 Pemicu Ekspor: Proses ekspor PDF dilakukan melalui tombol: “Ekspor PDF”
 * - §6.2 Pilihan Ekspor: Ketika tombol “Ekspor PDF” diklik, sistem harus menampilkan:
 *     1. pilihan ukuran kertas A4;
 *     2. pilihan ukuran kertas A5; dan
 *     3. tombol aksi berbentuk dropdown.
 * - §7.1 Opsi WhatsApp: Dropdown aksi menyediakan opsi membagikan dokumen ke WhatsApp
 * - §7.2 Opsi Unduh: Dropdown aksi menyediakan opsi mengunduh dokumen sebagai file PDF
 * - §8.1 Fallback Web Share API: Otomatis mengunduh lokal & memunculkan instruksi manual share
 * - §9.1, §9.2, §9.3 Penanganan Gagal & Pembatalan:
 *     - Pembatalan pengguna diperlakukan secara terpisah (tanpa fallback otomatis)
 *     - Kegagalan native share memicu download lokal & instruksi manual
 *     - Kegagalan unduh lokal menampilkan feedback error
 *     - Dilarang menyimpulkan WhatsApp tidak terpasang
 */
export function PemicuEksporPdf({
  ukuranKertas: controlledUkuran,
  defaultUkuranKertas = "A4",
  onUkuranKertasChange,
  isOpen: controlledIsOpen,
  defaultOpen = false,
  onOpenChange,
  aksiItems,
  onSelectAksi,
  onBagikanWhatsApp,
  onUnduhPdf,
  jadwalRw = "01",
  filename,
  generatePdfBlob,
  feedback: controlledFeedback,
  onFeedbackChange,
  enableAutomaticFallback = true,
  disabled = false,
  className = "",
  dropdownLabel = "Aksi Ekspor",
}: PemicuEksporPdfProps) {
  // Gunakan aksi standar (§7.1 & §7.2) jika aksiItems tidak ditentukan secara eksplisit
  const effectiveAksiItems =
    aksiItems !== undefined ? aksiItems : DEFAULT_AKSI_DROPDOWN_EKSPOR;

  // State panel pilihan ekspor (A4, A5, dropdown)
  const isControlledOpen = controlledIsOpen !== undefined;
  const [internalIsOpen, setInternalIsOpen] = useState(defaultOpen);
  const isPilihanOpen = isControlledOpen ? controlledIsOpen : internalIsOpen;

  // State ukuran kertas terpilih (A4 / A5)
  const isControlledUkuran = controlledUkuran !== undefined;
  const [internalUkuran, setInternalUkuran] = useState<UkuranKertasPdf>(defaultUkuranKertas);
  const activeUkuran = isControlledUkuran ? controlledUkuran : internalUkuran;

  // State keterbukaan menu dropdown aksi
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  // State feedback proses distribusi & fallback (§8 & §9)
  const isControlledFeedback = controlledFeedback !== undefined;
  const [internalFeedback, setInternalFeedback] = useState<HasilDistribusiPdfWithFallback | null>(null);
  const activeFeedback = isControlledFeedback ? controlledFeedback : internalFeedback;

  const setFeedback = (fb: HasilDistribusiPdfWithFallback | null) => {
    if (!isControlledFeedback) {
      setInternalFeedback(fb);
    }
    onFeedbackChange?.(fb);
  };

  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Toggle panel pilihan ketika tombol "Ekspor PDF" diklik (§6.1 & §6.2)
  const handleTogglePemicu = () => {
    if (disabled) return;
    const nextState = !isPilihanOpen;
    if (!isControlledOpen) {
      setInternalIsOpen(nextState);
    }
    if (!nextState) {
      setIsDropdownOpen(false);
    }
    onOpenChange?.(nextState);
  };

  // Pilih ukuran kertas (A4 / A5)
  const handleSelectUkuran = (ukuran: UkuranKertasPdf) => {
    if (!isControlledUkuran) {
      setInternalUkuran(ukuran);
    }
    onUkuranKertasChange?.(ukuran);
  };

  // Toggle menu dropdown aksi
  const handleToggleDropdown = () => {
    setIsDropdownOpen((prev) => !prev);
  };

  // Klik item aksi pada dropdown (§7.1, §7.2, §8, §9)
  const handleSelectAksiItem = async (item: ItemAksiDropdownEkspor) => {
    if (item.disabled) return;
    item.onClick?.();

    if (item.id === ID_AKSI_WHATSAPP) {
      if (onBagikanWhatsApp) {
        try {
          await onBagikanWhatsApp(activeUkuran);
        } catch (err) {
          if (isShareAbortError(err)) {
            const canonicalRw = resolveRwFromJadwalPosyandu(jadwalRw || "01");
            const effectiveFilename = filename || formatCanonicalPdfFilename(canonicalRw);
            const cancelFb: HasilDistribusiPdfWithFallback = {
              status: "pembatalan_pengguna",
              sukses: false,
              pesan: PESAN_PEMBATALAN_PENGGUNA,
              isUserCancellation: true,
              isFallbackExecuted: false,
              isFileSavedLocally: false,
              fileDipertahankan: true,
              filename: effectiveFilename,
              error: err,
            };
            setFeedback(cancelFb);
          }
        }
      } else if (enableAutomaticFallback) {
        const canonicalRw = resolveRwFromJadwalPosyandu(jadwalRw || "01");
        const effectiveFilename = filename || formatCanonicalPdfFilename(canonicalRw);
        await distribusikanDokumenPdfWhatsAppWithFallback({
          filename: effectiveFilename,
          generatePdf: generatePdfBlob ? () => generatePdfBlob(activeUkuran) : undefined,
          onStatusChange: (status) => {
            setFeedback(status);
          },
        });
      }
    } else if (item.id === ID_AKSI_UNDUH) {
      if (onUnduhPdf) {
        await onUnduhPdf(activeUkuran);
      }
    }

    onSelectAksi?.(item.id, activeUkuran);
    setIsDropdownOpen(false);
  };

  // Tutup dropdown jika klik di luar
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsDropdownOpen(false);
      }
    }
    if (isDropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isDropdownOpen]);

  // Tutup dropdown dengan tombol Escape
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsDropdownOpen(false);
      }
    }
    if (isDropdownOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isDropdownOpen]);

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex flex-col items-start gap-2 ${className}`}
      data-testid="pemicu-ekspor-pdf-root"
    >
      <div className="inline-flex flex-col sm:flex-row items-start sm:items-center gap-2">
        {/* ─── §6.1 Pemicu Ekspor: Tombol “Ekspor PDF” ───────────────────────── */}
        <Button
          type="button"
          variant="default"
          disabled={disabled}
          onClick={handleTogglePemicu}
          className="flex items-center gap-2 font-medium shadow-sm transition-all cursor-pointer"
          data-testid="tombol-ekspor-pdf"
          aria-expanded={isPilihanOpen}
          aria-haspopup="true"
        >
          <FileDown className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{LABEL_PEMICU_EKSPOR}</span>
        </Button>

        {/* ─── §6.2 Pilihan Ekspor: Ditampilkan saat tombol diklik ───────────── */}
        {isPilihanOpen && (
          <div
            data-testid="panel-pilihan-ekspor"
            className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 p-1.5 rounded-lg shadow-sm animate-in fade-in duration-200"
          >
            {/* Label Ukuran Kertas */}
            <span className="text-xs font-semibold text-slate-600 px-1.5 select-none">
              Ukuran:
            </span>

            {/* 1. Pilihan Ukuran Kertas A4 (§6.2) */}
            <button
              type="button"
              data-testid="pilihan-ukuran-a4"
              data-active={activeUkuran === "A4"}
              onClick={() => handleSelectUkuran("A4")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border transition-all cursor-pointer ${
                activeUkuran === "A4"
                  ? "bg-primary text-primary-foreground border-primary shadow-xs"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900"
              }`}
              aria-pressed={activeUkuran === "A4"}
            >
              {activeUkuran === "A4" && <Check className="w-3 h-3 stroke-[2.5]" />}
              <span>A4</span>
            </button>

            {/* 2. Pilihan Ukuran Kertas A5 (§6.2) */}
            <button
              type="button"
              data-testid="pilihan-ukuran-a5"
              data-active={activeUkuran === "A5"}
              onClick={() => handleSelectUkuran("A5")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border transition-all cursor-pointer ${
                activeUkuran === "A5"
                  ? "bg-primary text-primary-foreground border-primary shadow-xs"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900"
              }`}
              aria-pressed={activeUkuran === "A5"}
            >
              {activeUkuran === "A5" && <Check className="w-3 h-3 stroke-[2.5]" />}
              <span>A5</span>
            </button>

            {/* Garis pemisah kecil */}
            <div className="h-4 w-px bg-slate-300 mx-0.5" aria-hidden="true" />

            {/* 3. Tombol Aksi Berbentuk Dropdown (§6.2) */}
            <div ref={dropdownRef} className="relative inline-block">
              <button
                type="button"
                data-testid="tombol-aksi-dropdown"
                aria-haspopup="menu"
                aria-expanded={isDropdownOpen}
                onClick={handleToggleDropdown}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium bg-white text-slate-800 border border-slate-300 rounded-md hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all shadow-xs cursor-pointer"
              >
                <span>{dropdownLabel}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-200 ${
                    isDropdownOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>

              {/* Menu Dropdown Aksi */}
              {isDropdownOpen && (
                <div
                  data-testid="menu-dropdown-aksi"
                  role="menu"
                  aria-orientation="vertical"
                  className="absolute right-0 sm:left-0 mt-1.5 w-44 bg-white border border-slate-200 rounded-md shadow-lg py-1 z-50 animate-in fade-in slide-in-from-top-1 duration-150"
                >
                  {effectiveAksiItems.length > 0 ? (
                    effectiveAksiItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        data-testid={`item-aksi-${item.id}`}
                        disabled={item.disabled}
                        onClick={() => handleSelectAksiItem(item)}
                        className={`w-full text-left px-3 py-2 text-xs font-medium transition-colors flex items-center justify-between cursor-pointer ${
                          item.disabled
                            ? "text-slate-400 cursor-not-allowed bg-slate-50"
                            : "text-slate-700 hover:bg-slate-100 hover:text-slate-900 focus:bg-slate-100"
                        }`}
                      >
                        <span>{item.label}</span>
                      </button>
                    ))
                  ) : (
                    <div
                      data-testid="dropdown-slot-kosong"
                      className="px-3 py-2 text-xs text-slate-500 italic"
                    >
                      Pilihan aksi ({activeUkuran})
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ─── §8 & §9 Feedback Fallback, Pembatalan Pengguna, & Error ───────── */}
      {activeFeedback && (
        <div
          data-testid="feedback-distribusi-pdf"
          className="w-full max-w-lg mt-1"
          role={activeFeedback.sukses ? "status" : "alert"}
        >
          {/* §9.2 Pembatalan Pengguna */}
          {activeFeedback.status === "pembatalan_pengguna" && (
            <div
              data-testid="feedback-pembatalan-pengguna"
              className="flex items-center justify-between gap-2 p-2.5 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-md shadow-xs animate-in fade-in"
            >
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                <span className="font-medium">{activeFeedback.pesan}</span>
              </div>
              <button
                type="button"
                data-testid="tombol-tutup-feedback"
                onClick={() => setFeedback(null)}
                className="text-amber-600 hover:text-amber-800 p-0.5 cursor-pointer rounded"
                aria-label="Tutup feedback pembatalan"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* §8.1 & §9.3 Instruksi Manual Share saat Fallback Berhasil */}
          {activeFeedback.status === "fallback_unduh_berhasil" && (
            <div
              data-testid="feedback-instruksi-manual"
              className="flex items-start justify-between gap-2 p-2.5 text-xs bg-blue-50 border border-blue-200 text-blue-900 rounded-md shadow-xs animate-in fade-in"
            >
              <div className="flex items-start gap-2">
                <Download className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-blue-950">File PDF Berhasil Diunduh</p>
                  <p className="mt-0.5 text-blue-800 leading-relaxed">
                    {activeFeedback.instruksiManual || activeFeedback.pesan}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="tombol-tutup-feedback"
                onClick={() => setFeedback(null)}
                className="text-blue-600 hover:text-blue-800 p-0.5 cursor-pointer rounded shrink-0"
                aria-label="Tutup instruksi manual"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* §9.1 Error Pembentukan File PDF */}
          {activeFeedback.status === "error_pembentukan_pdf" && (
            <div
              data-testid="feedback-error-pembentukan"
              className="flex items-start justify-between gap-2 p-2.5 text-xs bg-red-50 border border-red-200 text-red-900 rounded-md shadow-xs animate-in fade-in"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-red-950">Terjadi Kesalahan</p>
                  <p className="mt-0.5 text-red-800 leading-relaxed">
                    {activeFeedback.pesan}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="tombol-tutup-feedback"
                onClick={() => setFeedback(null)}
                className="text-red-600 hover:text-red-800 p-0.5 cursor-pointer rounded shrink-0"
                aria-label="Tutup feedback error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* §9.3 Error Saat Unduh Lokal Gagal */}
          {activeFeedback.status === "fallback_unduh_gagal" && (
            <div
              data-testid="feedback-error-unduh-lokal"
              className="flex items-start justify-between gap-2 p-2.5 text-xs bg-red-50 border border-red-200 text-red-900 rounded-md shadow-xs animate-in fade-in"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-red-950">Gagal Mengunduh</p>
                  <p className="mt-0.5 text-red-800 leading-relaxed">
                    {activeFeedback.pesan}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="tombol-tutup-feedback"
                onClick={() => setFeedback(null)}
                className="text-red-600 hover:text-red-800 p-0.5 cursor-pointer rounded shrink-0"
                aria-label="Tutup feedback error unduh"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default PemicuEksporPdf;

