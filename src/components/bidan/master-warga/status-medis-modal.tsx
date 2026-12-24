"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  HeartPulse,
  History,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { NikSementaraBadge } from "@/components/ui/nik-sementara-badge";
import { cn } from "@/lib/utils";
import {
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
  safeAbortController,
} from "@/lib/fetch-client";
import { updateStatusMedisAction } from "@/server/actions";
import type {
  StatusMedisWargaItem,
  RiwayatStatusMedisItem,
} from "@/server/warga";
import {
  getAmbangUsia,
  type AturanStatusUsiaItem,
} from "@/lib/status-usia-config";

const NONE_VALUE = "__NONE__";

const STATUS_MEDIS_SELECT_OPTIONS = [
  { value: "Ibu Hamil", label: "Ibu Hamil" },
  { value: "Ibu Nifas", label: "Ibu Nifas" },
  { value: "Ibu Menyusui", label: "Ibu Menyusui" },
  { value: NONE_VALUE, label: "None (Kembali ke status Usia)" },
] as const;

interface StatusMedisModalProps {
  isOpen: boolean;
  warga: StatusMedisWargaItem | null;
  aturanStatusUsia?: readonly AturanStatusUsiaItem[] | null;
  onClose: () => void;
  onUpdated: () => void;
  onRefreshList?: () => void;
}

function formatStatusLabel(status: string | null | undefined): string {
  return status && status.trim() !== "" ? status : "None (Status Usia)";
}

function formatWibDateTime(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "-";
    const formatted = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(date);
    return `${formatted} WIB`;
  } catch {
    return "-";
  }
}

function getStatusBadgeClass(status: string | null | undefined): string {
  switch (status) {
    case "Ibu Hamil":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "Ibu Nifas":
      return "bg-purple-50 text-purple-700 border-purple-200";
    case "Ibu Menyusui":
      return "bg-sky-50 text-sky-700 border-sky-200";
    default:
      return "bg-gray-50 text-gray-600 border-gray-200";
  }
}

export function StatusMedisModal({
  isOpen,
  warga,
  aturanStatusUsia,
  onClose,
  onUpdated,
  onRefreshList,
}: StatusMedisModalProps) {
  const ambang = getAmbangUsia(aturanStatusUsia);
  const [selectedValue, setSelectedValue] = useState<string>(NONE_VALUE);
  const [riwayat, setRiwayat] = useState<RiwayatStatusMedisItem[]>([]);
  const [isLoadingRiwayat, setIsLoadingRiwayat] = useState<boolean>(false);
  const [riwayatError, setRiwayatError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showSuccessPopup, setShowSuccessPopup] = useState<boolean>(false);
  const [mounted, setMounted] = useState<boolean>(false);

  const isSubmittingRef = useRef<boolean>(false);
  const riwayatAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const fetchRiwayat = useCallback(async (wargaId: number) => {
    safeAbortController(riwayatAbortRef.current);
    const controller = new AbortController();
    riwayatAbortRef.current = controller;

    setIsLoadingRiwayat(true);
    setRiwayatError(null);

    try {
      const res = await fetchClient(
        `/api/bidan/master-warga/status-medis/${wargaId}/riwayat`,
        {
          cache: "no-store",
          retries: 1,
          timeoutMs: 12_000,
          signal: controller.signal,
          errorContext: "StatusMedisModal.fetchRiwayat",
        },
      );
      const json = await readJsonSafely<{
        success?: boolean;
        data?: RiwayatStatusMedisItem[];
        error?: string;
      }>(res);

      if (controller.signal.aborted) return;

      if (!res.ok || !json?.success || !Array.isArray(json.data)) {
        throw new Error(json?.error || "Gagal memuat riwayat status medis.");
      }

      setRiwayat(json.data);
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error)) return;
      setRiwayatError(
        getFriendlyErrorMessage(
          error,
          "Gagal memuat riwayat status medis.",
          "StatusMedisModal.fetchRiwayat",
        ),
      );
    } finally {
      if (riwayatAbortRef.current === controller) {
        riwayatAbortRef.current = null;
        setIsLoadingRiwayat(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !warga) {
      safeAbortController(riwayatAbortRef.current);
      setShowSuccessPopup(false);
      setSubmitError(null);
      setRiwayatError(null);
      setRiwayat([]);
      setIsSubmitting(false);
      isSubmittingRef.current = false;
      return;
    }

    setSelectedValue(warga.status_medis ?? NONE_VALUE);
    setSubmitError(null);
    setShowSuccessPopup(false);
    setIsSubmitting(false);
    isSubmittingRef.current = false;
    fetchRiwayat(warga.id);

    return () => {
      safeAbortController(riwayatAbortRef.current);
    };
  }, [isOpen, warga, fetchRiwayat]);

  if (!isOpen || !warga) return null;

  const currentValue = warga.status_medis ?? NONE_VALUE;
  const isUnchanged = selectedValue === currentValue;
  const isIneligible = warga.status_medis_disabled_reason !== null;
  const isPilihDisabled =
    isSubmitting || isUnchanged || isIneligible || showSuccessPopup;

  const handleCloseEdit = () => {
    if (isSubmittingRef.current) return;
    onClose();
  };

  const handleCloseAllAfterSuccess = () => {
    setShowSuccessPopup(false);
    setSubmitError(null);
    onClose();
    onUpdated();
  };

  const handleSubmit = async () => {
    if (isSubmittingRef.current || isPilihDisabled) return;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);

    const payloadStatusMedis =
      selectedValue === NONE_VALUE
        ? null
        : (selectedValue as "Ibu Hamil" | "Ibu Nifas" | "Ibu Menyusui");

    try {
      const result = await updateStatusMedisAction(warga.id, {
        status_medis: payloadStatusMedis,
      });

      if (!result.success || !result.data) {
        throw new Error(
          result.error || "Gagal memperbarui status medis warga.",
        );
      }

      setShowSuccessPopup(true);
    } catch (error) {
      setSubmitError(
        getFriendlyErrorMessage(
          error,
          "Gagal memperbarui status medis warga. Silakan coba lagi.",
          "StatusMedisModal.handleSubmit",
        ),
      );
      // Segarkan daftar warga di latar belakang agar bila warga baru masuk antrean
      // atau status keaktifannya berubah, tampilan card segera sinkron.
      onRefreshList?.();
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <>
      {/* ── Modal Pilih Status Medis (tanpa tombol X, hanya tombol Kembali) ── */}
      {!showSuccessPopup && (
        <Modal
          isOpen={isOpen}
          onClose={handleCloseEdit}
          hideCloseButton={true}
          closeOnBackdropClick={false}
          closeOnEsc={false}
          size="max-w-xl"
          title={
            <div className="flex items-center gap-2.5 text-gray-900 font-bold text-lg">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-green-50 text-green-600 border border-green-200 shrink-0">
                <HeartPulse className="h-5 w-5 stroke-[2]" />
              </div>
              <span>Edit Status Medis</span>
            </div>
          }
          description="Perbarui status medis warga perempuan dan pantau riwayat perubahan statusnya."
          footer={
            <div className="flex items-center justify-end gap-2.5">
              <Button
                id="btn-kembali-status-medis"
                type="button"
                variant="outline"
                onClick={handleCloseEdit}
                disabled={isSubmitting}
                className="text-xs text-gray-700 border-gray-200"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Kembali</span>
              </Button>
              <Button
                id="btn-pilih-status-medis"
                type="button"
                variant="default"
                onClick={handleSubmit}
                disabled={isPilihDisabled}
                className="text-xs px-5 shadow-sm"
              >
                <span>Pilih</span>
              </Button>
            </div>
          }
        >
          <div className="flex flex-col space-y-4">
            {/* Ringkasan Identitas Warga */}
            <div className="rounded-xl border border-gray-100 bg-gray-50/70 p-3.5 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-gray-500">Nama Warga</p>
                  <p className="text-sm font-bold text-gray-900 break-words">
                    {warga.nama}
                  </p>
                </div>
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap shrink-0",
                    getStatusBadgeClass(warga.status_medis),
                  )}
                >
                  {formatStatusLabel(warga.status_medis)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-gray-200/70">
                <div>
                  <p className="text-[11px] text-gray-500">NIK</p>
                  <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                    <span className="font-mono font-semibold text-gray-800 tabular-nums">
                      {warga.nik}
                    </span>
                    {(warga.is_nik_sementara || warga.nik.startsWith("99")) && (
                      <NikSementaraBadge className="text-[9px] px-1.5 py-0.5 leading-none" />
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] text-gray-500">Usia &amp; Sasaran Saat Ini</p>
                  <p className="font-semibold text-gray-800 mt-0.5">
                    {warga.usia} tahun • {warga.sasaran_individu}
                  </p>
                </div>
              </div>
            </div>

            {/* Pesan Error */}
            {submitError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                <span className="leading-relaxed">{submitError}</span>
              </div>
            )}

            {/* Pilihan Select Status Medis */}
            <div className="flex flex-col space-y-1.5">
              <label
                htmlFor="select-status-medis-bidan"
                className="text-xs font-semibold text-gray-700"
              >
                Pilih Status Medis Baru
              </label>
              <div className="relative">
                <select
                  id="select-status-medis-bidan"
                  value={selectedValue}
                  disabled={isSubmitting || isIneligible}
                  onChange={(e) => {
                    setSelectedValue(e.target.value);
                    if (submitError) setSubmitError(null);
                  }}
                  className={cn(
                    "h-10 w-full appearance-none rounded-xl border border-gray-200 bg-white px-3.5 pr-9 text-xs font-medium text-gray-800",
                    "transition-all duration-200 ease-in-out",
                    "focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500/20",
                    "disabled:bg-gray-100 disabled:text-gray-500 disabled:cursor-not-allowed",
                  )}
                >
                  {STATUS_MEDIS_SELECT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              </div>
              {isIneligible ? (
                <div
                  role="note"
                  className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2.5 text-xs text-amber-800"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                  <p className="leading-relaxed min-w-0 break-words">
                    {`Status medis tidak dapat diperbarui bagi warga berusia < ${ambang.statusMedisMinTahun} tahun atau ≥ ${ambang.lansiaMinTahun} tahun, berstatus Meninggal/Pindah, maupun yang sedang berada dalam antrean hari ini (belum berstatus Selesai).`}
                  </p>
                </div>
              ) : (
                isUnchanged && (
                  <p className="text-[11px] text-gray-500">
                    Pilih status medis yang berbeda dari status saat ini untuk menyimpan perubahan.
                  </p>
                )
              )}
            </div>

            {/* Riwayat Status Medis */}
            <div className="flex flex-col space-y-2 pt-2 border-t border-gray-100">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-800">
                  <History className="h-4 w-4 text-green-600 shrink-0" />
                  <span>Riwayat Status Medis</span>
                </div>
                {!isLoadingRiwayat && (
                  <button
                    type="button"
                    onClick={() => fetchRiwayat(warga.id)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-500 hover:text-green-700 transition-colors"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Muat ulang</span>
                  </button>
                )}
              </div>

              {isLoadingRiwayat ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-gray-100 bg-gray-50/50 py-6 text-xs text-gray-500">
                  <Loader2 className="h-4 w-4 animate-spin text-green-600" />
                  <span>Memuat riwayat status medis...</span>
                </div>
              ) : riwayatError ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/70 p-3 text-xs text-red-700">
                  <span className="min-w-0">{riwayatError}</span>
                  <button
                    type="button"
                    onClick={() => fetchRiwayat(warga.id)}
                    className="shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                  >
                    Coba Lagi
                  </button>
                </div>
              ) : riwayat.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-200 bg-gray-50/40 px-4 py-6 text-center">
                  <Clock className="h-5 w-5 text-gray-400 stroke-[1.5] mb-1.5" />
                  <p className="text-xs font-medium text-gray-600">
                    Belum ada riwayat perubahan status medis
                  </p>
                  <p className="text-[11px] text-gray-400 mt-0.5 max-w-xs">
                    Riwayat akan tercatat otomatis setiap kali status medis warga diperbarui sejak fitur ini diterapkan.
                  </p>
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                  {riwayat.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-gray-100 bg-white p-3 shadow-xs space-y-1.5"
                    >
                      <div className="flex items-center flex-wrap gap-1.5 text-[11px]">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full border px-2 py-0.5 font-medium",
                            getStatusBadgeClass(item.status_medis_lama),
                          )}
                        >
                          {formatStatusLabel(item.status_medis_lama)}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full border px-2 py-0.5 font-semibold",
                            getStatusBadgeClass(item.status_medis_baru),
                          )}
                        >
                          {formatStatusLabel(item.status_medis_baru)}
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[11px] text-gray-500">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="h-3 w-3 text-gray-400 shrink-0" />
                          <span>{formatWibDateTime(item.diperbarui_pada)}</span>
                        </span>
                        <span className="truncate font-medium text-gray-600">
                          {item.diubah_oleh_modul} • {item.nama_aktor_snapshot}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* ── Overlay Loading Blur saat pembaruan berlangsung ── */}
      {mounted &&
        isSubmitting &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/45 backdrop-blur-md p-4 animate-in fade-in duration-150"
          >
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl bg-white/95 px-7 py-6 shadow-2xl border border-gray-100">
              <Loader2 className="h-8 w-8 animate-spin text-green-600" />
              <p className="text-sm font-semibold text-gray-900 text-center">
                Status sedang diperbarui
              </p>
            </div>
          </div>,
          document.body,
        )}

      {/* ── Pop-up Sukses ── */}
      {showSuccessPopup && (
        <Modal
          isOpen={true}
          onClose={handleCloseAllAfterSuccess}
          hideCloseButton={true}
          closeOnBackdropClick={false}
          closeOnEsc={false}
          size="max-w-xs"
          className="text-center"
        >
          <div className="flex flex-col items-center justify-center space-y-3 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-sm">
              <CheckCircle2 className="h-8 w-8 stroke-[2]" />
            </div>

            <div className="space-y-1">
              <h4 className="text-base font-bold text-gray-900">
                Status Telah Diperbarui
              </h4>
            </div>

            <div className="pt-2 w-full flex justify-center">
              <Button
                id="btn-tutup-sukses-status-medis"
                type="button"
                variant="default"
                onClick={handleCloseAllAfterSuccess}
                className="min-w-[140px] text-xs h-10 rounded-xl font-semibold shadow-sm"
              >
                Tutup
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
