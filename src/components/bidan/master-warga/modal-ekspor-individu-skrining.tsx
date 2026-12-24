"use client";

import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  Loader2,
  Lock,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { NikSementaraBadge } from "@/components/ui/nik-sementara-badge";
import { cn, formatJenisKelamin } from "@/lib/utils";
import { HASIL_SKRINING_FORMS } from "@/lib/screening-form-definitions";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
  safeAbortController,
} from "@/lib/fetch-client";
import type { WargaWithDerived } from "@/server/data";
import type { IndividualFormAvailabilityItem } from "@/server/hasil-skrining";
import {
  getAmbangUsia,
  type AturanStatusUsiaItem,
} from "@/lib/status-usia-config";

export interface ModalEksporIndividuSkriningProps {
  isOpen: boolean;
  onClose: () => void;
  warga: WargaWithDerived | null;
  aturanStatusUsia?: readonly AturanStatusUsiaItem[] | null;
}

interface ActiveCardTooltip {
  formCanonical: string;
  text: string;
  anchorEl: HTMLElement;
}

/**
 * Menentukan apakah kartu form maternal (Ibu Hamil & Ibu Nifas/Menyusui)
 * perlu ditampilkan untuk warga yang dipilih.
 * Hanya ditampilkan untuk warga berjenis kelamin Perempuan sesuai batas bawah Status Medis aktif.
 */
export function shouldShowMaternalExportForms(
  warga: Pick<WargaWithDerived, "jenis_kelamin" | "usia">,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): boolean {
  const jk = (warga.jenis_kelamin || "").trim().toLowerCase();
  const isMale = jk.includes("laki") || jk === "l" || jk === "pria" || jk === "male";
  if (isMale) return false;
  const isFemale =
    jk.includes("perempuan") || jk === "p" || jk === "wanita" || jk === "female";
  if (!isFemale) return false;
  const ambang = getAmbangUsia(aturan);
  return typeof warga.usia === "number" && warga.usia >= ambang.statusMedisMinTahun;
}

/**
 * Menyaring daftar formulir ekspor Excel individu:
 * - 6 form untuk Laki-laki (semua usia) dan Perempuan di bawah batas bawah Status Medis aktif
 * - 8 form untuk Perempuan yang memenuhi batas bawah Status Medis aktif
 */
export function getVisibleIndividualExportForms(
  warga: Pick<WargaWithDerived, "jenis_kelamin" | "usia">,
  aturan?: readonly AturanStatusUsiaItem[] | null,
) {
  if (shouldShowMaternalExportForms(warga, aturan)) {
    return HASIL_SKRINING_FORMS;
  }
  return HASIL_SKRINING_FORMS.filter(
    (form) =>
      form.canonical !== "Form Ibu Hamil" &&
      form.canonical !== "Form Ibu Nifas/Menyusui",
  );
}

export function ModalEksporIndividuSkrining({
  isOpen,
  onClose,
  warga,
  aturanStatusUsia,
}: ModalEksporIndividuSkriningProps) {
  const [exportAvailability, setExportAvailability] = useState<IndividualFormAvailabilityItem[]>([]);
  const [isLoadingAvailability, setIsLoadingAvailability] = useState<boolean>(false);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [exportingFormName, setExportingFormName] = useState<string | null>(null);
  const [exportFormError, setExportFormError] = useState<string | null>(null);

  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const [activeTooltip, setActiveTooltip] = useState<ActiveCardTooltip | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ top: number; left: number } | null>(null);

  const availabilityAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const wargaId = warga?.id ?? null;
  const isDownloading = exportingFormName !== null;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const hideTooltip = useCallback(() => {
    setActiveTooltip(null);
    setTooltipPos(null);
  }, []);

  const hideTooltipForForm = useCallback((formCanonical: string) => {
    setActiveTooltip((prev) => {
      if (prev?.formCanonical !== formCanonical) return prev;
      setTooltipPos(null);
      return null;
    });
  }, []);

  const showTooltip = useCallback(
    (formCanonical: string, text: string, anchorEl: HTMLElement) => {
      setActiveTooltip((prev) => {
        if (
          prev &&
          prev.formCanonical === formCanonical &&
          prev.text === text &&
          prev.anchorEl === anchorEl
        ) {
          return prev;
        }
        setTooltipPos(null);
        return { formCanonical, text, anchorEl };
      });
    },
    [],
  );

  // Tutup tooltip saat scroll (termasuk scroll di dalam modal), resize, atau Escape.
  // Catatan: Modal memakai closeOnEsc={false}, sehingga Esc hanya menutup tooltip aktif.
  useEffect(() => {
    if (!activeTooltip) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        hideTooltip();
      }
    };
    window.addEventListener("scroll", hideTooltip, true);
    window.addEventListener("resize", hideTooltip);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("scroll", hideTooltip, true);
      window.removeEventListener("resize", hideTooltip);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeTooltip, hideTooltip]);

  // Bersihkan tooltip ketika pop-up ditutup atau warga berganti
  useEffect(() => {
    if (!isOpen || wargaId === null) {
      hideTooltip();
    }
  }, [isOpen, wargaId, hideTooltip]);

  // Hitung posisi tooltip di lapisan portal agar tidak terpotong batas area pop-up/layar
  useLayoutEffect(() => {
    if (!activeTooltip || !tooltipRef.current) return;
    const anchorRect = activeTooltip.anchorEl.getBoundingClientRect();
    const tooltipRect = tooltipRef.current.getBoundingClientRect();
    const padding = 8;
    const gap = 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = anchorRect.left + anchorRect.width / 2 - tooltipRect.width / 2;
    if (left + tooltipRect.width > vw - padding) {
      left = vw - tooltipRect.width - padding;
    }
    if (left < padding) {
      left = padding;
    }

    const spaceAbove = anchorRect.top - padding - gap;
    const spaceBelow = vh - anchorRect.bottom - padding - gap;
    const placeBelow = spaceAbove < tooltipRect.height && spaceBelow >= tooltipRect.height;

    let top = placeBelow
      ? anchorRect.bottom + gap
      : anchorRect.top - tooltipRect.height - gap;

    if (top + tooltipRect.height > vh - padding) {
      top = vh - tooltipRect.height - padding;
    }
    if (top < padding) {
      top = padding;
    }

    setTooltipPos({ top, left });
  }, [activeTooltip]);

  const fetchExportAvailability = useCallback(async (targetWargaId: number) => {
    safeAbortController(availabilityAbortRef.current);
    const controller = new AbortController();
    availabilityAbortRef.current = controller;

    setIsLoadingAvailability(true);
    setAvailabilityError(null);
    setExportFormError(null);
    try {
      const res = await fetchClient(
        `/api/bidan/master-warga/hasil-skrining/individu?warga_id=${targetWargaId}`,
        {
          cache: "no-store",
          retries: 1,
          timeoutMs: 15_000,
          signal: controller.signal,
          errorContext: "bidan/ekspor-individu-availability",
        },
      );
      const json = await readJsonSafely<{
        success?: boolean;
        error?: string;
        forms?: IndividualFormAvailabilityItem[];
      }>(res);
      if (controller.signal.aborted) return;

      if (!res.ok || !json?.success || !Array.isArray(json.forms)) {
        setExportAvailability([]);
        setAvailabilityError(
          extractResponseErrorMessage(json, "Gagal memuat status ketersediaan ekspor form individu."),
        );
        return;
      }

      setExportAvailability(json.forms);
    } catch (err) {
      if (controller.signal.aborted || isAbortError(err)) return;
      setExportAvailability([]);
      setAvailabilityError(
        getFriendlyErrorMessage(
          err,
          "Gagal memuat status ketersediaan ekspor form individu.",
          "bidan/ekspor-individu-availability",
        ),
      );
    } finally {
      if (!controller.signal.aborted) {
        setIsLoadingAvailability(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      safeAbortController(availabilityAbortRef.current);
      setExportAvailability([]);
      setAvailabilityError(null);
      setExportFormError(null);
      setExportingFormName(null);
    }
    return () => {
      safeAbortController(availabilityAbortRef.current);
    };
  }, [isOpen]);

  // Pemicu hanya bereaksi saat pop-up dibuka atau ID warga berubah (bukan referensi objek warga)
  useEffect(() => {
    if (!isOpen || wargaId === null) return;
    setExportAvailability([]);
    hideTooltip();
    fetchExportAvailability(wargaId);
  }, [isOpen, wargaId, fetchExportAvailability, hideTooltip]);

  const handleExportIndividualForm = async (formItem: IndividualFormAvailabilityItem) => {
    if (!warga || !formItem.canExport || exportingFormName !== null) return;
    hideTooltip();
    setExportingFormName(formItem.canonical);
    setExportFormError(null);
    try {
      const params = new URLSearchParams();
      params.set("warga_id", String(warga.id));
      params.set("kategori_form", formItem.canonical);

      const res = await fetchClient(
        `/api/bidan/master-warga/hasil-skrining/individu/export?${params.toString()}`,
        {
          cache: "no-store",
          retries: 0,
          timeoutMs: 60_000,
          errorContext: "bidan/ekspor-individu-download",
        },
      );

      if (!res.ok) {
        const errJson = await readJsonSafely<{ error?: string; message?: string }>(res);
        throw new Error(
          extractResponseErrorMessage(errJson, `Gagal mengunduh ${formItem.canonical}.`),
        );
      }

      const disposition = res.headers.get("Content-Disposition") ?? "";
      const filenameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const safeName = warga.nama.replace(/[^a-zA-Z0-9]+/g, "_");
      const filename =
        filenameMatch?.[1] ||
        `Hasil_Skrining_Individu_${formItem.fileSlug}_${safeName}.xlsx`;

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      if (isMountedRef.current) {
        setExportFormError(
          getFriendlyErrorMessage(
            err,
            `Terjadi kesalahan saat mengunduh Excel ${formItem.canonical}.`,
            "bidan/ekspor-individu-download",
          ),
        );
      }
    } finally {
      if (isMountedRef.current) {
        setExportingFormName(null);
      }
    }
  };

  const visibleForms = useMemo(
    () => (warga ? getVisibleIndividualExportForms(warga, aturanStatusUsia) : []),
    [warga, aturanStatusUsia],
  );

  if (!isOpen || !warga) return null;

  const isSixForms = visibleForms.length === 6;
  const usiaLabel =
    typeof warga.usia === "number"
      ? warga.usia < 1
        ? `${warga.usia} tahun (${warga.usia_bulan} bulan)`
        : `${warga.usia} tahun`
      : "-";

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={() => {
          if (!isDownloading) onClose();
        }}
        hideCloseButton
        closeOnBackdropClick={false}
        closeOnEsc={false}
        size="max-w-3xl"
        title={
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200/80">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-gray-900 leading-tight">
                Ekspor Excel Individu ({visibleForms.length} Form Skrining)
              </h2>
              <p className="text-xs font-normal text-gray-500 mt-0.5">
                Pilih formulir skrining yang memiliki riwayat untuk diunduh dalam format Excel (.xlsx)
              </p>
            </div>
          </div>
        }
        footer={
          <div className="flex justify-center">
            <Button
              type="button"
              id="btn-kembali-ekspor-individu"
              onClick={() => {
                if (!isDownloading) onClose();
              }}
              disabled={isDownloading}
              className="min-w-28 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs rounded-xl disabled:opacity-60 disabled:cursor-not-allowed"
            >
              Kembali
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Identitas singkat warga terpilih */}
          <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
              <User className="h-4 w-4 text-emerald-600" />
              Identitas Warga
            </div>
            <div className="grid grid-cols-1 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
              <div className="min-w-0">
                <span className="text-gray-500">Nama:</span>
                <p className="font-semibold text-gray-900 break-words">{warga.nama || "-"}</p>
              </div>
              <div className="min-w-0">
                <span className="text-gray-500">NIK:</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <p className="font-mono font-medium text-gray-900">{warga.nik || "-"}</p>
                  {(warga.is_nik_sementara || warga.nik?.startsWith("99")) && (
                    <NikSementaraBadge />
                  )}
                </div>
              </div>
              <div className="min-w-0">
                <span className="text-gray-500">Jenis Kelamin / Usia:</span>
                <p className="font-medium text-gray-900">
                  {formatJenisKelamin(warga.jenis_kelamin)} • {usiaLabel}
                </p>
              </div>
            </div>
          </div>

          {/* Daftar Kartu Form Ekspor Excel Individu */}
          <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-gray-700">
                <FileSpreadsheet className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>Daftar Formulir ({visibleForms.length} Form)</span>
              </div>
              {isLoadingAvailability && (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-gray-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                  Memeriksa riwayat...
                </span>
              )}
            </div>

            {availabilityError && (
              <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{availabilityError}</span>
              </div>
            )}

            {exportFormError && (
              <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{exportFormError}</span>
              </div>
            )}

            <div
              className={cn(
                "grid grid-cols-1 sm:grid-cols-2 gap-2",
                isSixForms ? "lg:grid-cols-3" : "lg:grid-cols-4",
              )}
            >
              {visibleForms.map((def) => {
                const status = exportAvailability.find((f) => f.canonical === def.canonical);
                const canExport = Boolean(status?.canExport);
                const isDownloadingThis = exportingFormName === def.canonical;
                const recordCount = status?.recordCount ?? 0;
                const tooltipText = isLoadingAvailability
                  ? "Memeriksa ketersediaan riwayat..."
                  : status?.tooltip ??
                    availabilityError ??
                    `Warga belum memiliki riwayat hasil skrining ${def.label} yang dapat diunduh.`;
                const tooltipId = `export-card-tooltip-${def.fileSlug.toLowerCase()}`;
                const isTooltipActive = activeTooltip?.formCanonical === def.canonical;

                return (
                  <div
                    key={def.canonical}
                    className="relative"
                    onMouseEnter={(e) =>
                      showTooltip(def.canonical, tooltipText, e.currentTarget)
                    }
                    onMouseLeave={() => hideTooltipForForm(def.canonical)}
                  >
                    <button
                      type="button"
                      id={`btn-ekspor-individu-${def.fileSlug.toLowerCase()}`}
                      disabled={!canExport || isDownloading || isLoadingAvailability}
                      onClick={() => status && handleExportIndividualForm(status)}
                      onFocus={(e) => {
                        const anchor = e.currentTarget.parentElement ?? e.currentTarget;
                        showTooltip(def.canonical, tooltipText, anchor);
                      }}
                      onBlur={() => hideTooltipForForm(def.canonical)}
                      aria-describedby={isTooltipActive ? tooltipId : undefined}
                      aria-label={
                        isLoadingAvailability
                          ? `Memeriksa ketersediaan ekspor ${def.canonical}`
                          : canExport
                            ? `Unduh Excel individu ${def.canonical} (${recordCount} kunjungan)`
                            : `Ekspor ${def.canonical} tidak tersedia: ${tooltipText}`
                      }
                      className={cn(
                        "w-full flex flex-col justify-between gap-1.5 rounded-xl border p-2.5 text-left transition-all min-h-[68px]",
                        canExport
                          ? "border-emerald-200 bg-white text-emerald-900 shadow-2xs hover:border-emerald-400 hover:bg-emerald-50/70 disabled:opacity-60 disabled:cursor-wait"
                          : "border-gray-200 bg-gray-100/80 text-gray-400 cursor-not-allowed",
                      )}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span
                          className={cn(
                            "text-[11px] font-semibold leading-tight",
                            canExport ? "text-gray-900" : "text-gray-500",
                          )}
                        >
                          {def.label}
                        </span>
                        {isDownloadingThis ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600 shrink-0 mt-0.5" />
                        ) : canExport ? (
                          <Download className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <Lock className="h-3.5 w-3.5 text-gray-400 shrink-0 mt-0.5" />
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 text-[9px] font-bold uppercase",
                            canExport
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                              : "bg-gray-200/70 text-gray-500",
                          )}
                        >
                          {def.kategori}
                        </span>
                        <span
                          className={cn(
                            "text-[10px] font-medium tabular-nums",
                            canExport ? "text-emerald-700" : "text-gray-400",
                          )}
                        >
                          {isLoadingAvailability
                            ? "..."
                            : canExport
                              ? `${recordCount} data`
                              : "0 data"}
                        </span>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </Modal>

      {activeTooltip &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={tooltipRef}
            id={`export-card-tooltip-${
              visibleForms
                .find((f) => f.canonical === activeTooltip.formCanonical)
                ?.fileSlug.toLowerCase() ?? "form"
            }`}
            role="tooltip"
            style={{
              top: tooltipPos ? `${tooltipPos.top}px` : "0px",
              left: tooltipPos ? `${tooltipPos.left}px` : "0px",
              visibility: tooltipPos ? "visible" : "hidden",
            }}
            className="pointer-events-none fixed z-[100] w-56 max-w-[calc(100vw-1rem)] rounded-md bg-gray-900 px-2.5 py-1.5 text-[11px] font-medium leading-snug text-white shadow-lg whitespace-normal text-left"
          >
            {activeTooltip.text}
          </div>,
          document.body,
        )}
    </>
  );
}
