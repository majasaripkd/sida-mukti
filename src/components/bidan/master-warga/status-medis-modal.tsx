"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock,
  HeartPulse,
  History,
  Info,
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
import {
  formatTanggalPendekId,
  getTodayJakartaYmd,
  hitungPratinjauInputTanggal,
  type StatusMedisAktifLabel,
  type StatusMedisPeriodeSummary,
} from "@/lib/status-medis-periode";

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

const USIA_BULAN_CATEGORIES = new Set(["Bayi", "Balita", "Apras"]);

const STATUS_MEDIS_NEUTRAL_BADGE_CLASS =
  "bg-gray-100 text-gray-700 border-gray-200";

function formatUsiaByStatusUsia(
  usia: number,
  usiaBulan: number,
  statusUsia: string,
): string {
  if (USIA_BULAN_CATEGORIES.has(statusUsia)) {
    return `${usiaBulan} bulan`;
  }
  return `${usia} tahun`;
}

function getStatusBadgeClass(status: string | null | undefined): string {
  switch (status) {
    case "Ibu Hamil":
    case "Ibu Nifas":
    case "Ibu Menyusui":
      return STATUS_MEDIS_NEUTRAL_BADGE_CLASS;
    default:
      return "bg-gray-50 text-gray-600 border-gray-200";
  }
}

function getSumberBadgeClass(periode: StatusMedisPeriodeSummary): string {
  if (periode.is_nonaktif) {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  if (periode.sumber_kategori === "KLINIS_MANUAL") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  return "bg-gray-50 text-gray-600 border-gray-200";
}

function formatEpisodeRangeText(item: RiwayatStatusMedisItem): string | null {
  const startText = item.tanggal_mulai_efektif
    ? formatTanggalPendekId(item.tanggal_mulai_efektif)
    : null;
  const endText = item.berakhir_pada
    ? formatTanggalPendekId(item.berakhir_pada)
    : null;

  if (item.status_medis_baru === null) {
    return endText ? `Ditutup ${endText}` : null;
  }
  if (startText && endText) {
    return `${startText} – ${endText}`;
  }
  if (startText) {
    return `Mulai ${startText}`;
  }
  if (endText) {
    return `s.d. ${endText}`;
  }
  return null;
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
  const [hphtInput, setHphtInput] = useState<string>("");
  const [tanggalBersalinInput, setTanggalBersalinInput] = useState<string>("");
  const [catatanInput, setCatatanInput] = useState<string>("");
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
      setHphtInput("");
      setTanggalBersalinInput("");
      setCatatanInput("");
      setIsSubmitting(false);
      isSubmittingRef.current = false;
      return;
    }

    setSelectedValue(warga.status_medis ?? NONE_VALUE);
    setHphtInput(warga.periode_status?.hpht_prefill ?? "");
    setTanggalBersalinInput(
      warga.periode_status?.tanggal_bersalin_prefill ?? "",
    );
    setCatatanInput(warga.periode_status?.catatan_status ?? "");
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

  const todayWib = getTodayJakartaYmd();
  const periode = warga.periode_status ?? null;
  const currentValue = warga.status_medis ?? NONE_VALUE;
  const isUnchanged = selectedValue === currentValue;
  const isIneligible = warga.status_medis_disabled_reason !== null;

  const initialHpht = periode?.hpht_prefill ?? "";
  const initialTanggalBersalin = periode?.tanggal_bersalin_prefill ?? "";
  const initialCatatan = periode?.catatan_status ?? "";

  const isSelectedHamil = selectedValue === "Ibu Hamil";
  const isSelectedNifasMenyusui =
    selectedValue === "Ibu Nifas" || selectedValue === "Ibu Menyusui";

  const activeDateInput = isSelectedHamil
    ? hphtInput.trim()
    : isSelectedNifasMenyusui
      ? tanggalBersalinInput.trim()
      : "";
  const datePreview =
    !isIneligible &&
    selectedValue !== NONE_VALUE &&
    activeDateInput !== ""
      ? hitungPratinjauInputTanggal({
          statusMedis: selectedValue as StatusMedisAktifLabel,
          tanggalYmd: activeDateInput,
          todayYmd: todayWib,
        })
      : null;

  const dateValidationError =
    datePreview && !datePreview.isValid ? datePreview.error ?? null : null;

  const isHphtChanged = isSelectedHamil && hphtInput.trim() !== initialHpht;
  const isTglBersalinChanged =
    isSelectedNifasMenyusui &&
    tanggalBersalinInput.trim() !== initialTanggalBersalin;
  const isCatatanChanged = catatanInput.trim() !== initialCatatan;

  const isMetadataUpdateOnly =
    !isIneligible &&
    isUnchanged &&
    selectedValue !== NONE_VALUE &&
    (isHphtChanged || isTglBersalinChanged || isCatatanChanged);

  const isPilihDisabled =
    isSubmitting ||
    isIneligible ||
    showSuccessPopup ||
    Boolean(dateValidationError) ||
    (isUnchanged && !isMetadataUpdateOnly);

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

    const trimmedCatatan = catatanInput.trim();
    const payload: {
      status_medis: "Ibu Hamil" | "Ibu Nifas" | "Ibu Menyusui" | null;
      hpht?: string | null;
      tanggal_bersalin?: string | null;
      catatan_status?: string | null;
    } = { status_medis: payloadStatusMedis };

    if (selectedValue === "Ibu Hamil") {
      if (isUnchanged) {
        if (isHphtChanged) {
          payload.hpht = hphtInput.trim() || null;
        }
        if (isCatatanChanged) {
          payload.catatan_status = trimmedCatatan || null;
        }
      } else {
        if (hphtInput.trim()) payload.hpht = hphtInput.trim();
        if (trimmedCatatan) payload.catatan_status = trimmedCatatan;
      }
    } else if (isSelectedNifasMenyusui) {
      if (isUnchanged) {
        if (isTglBersalinChanged) {
          payload.tanggal_bersalin = tanggalBersalinInput.trim() || null;
        }
        if (isCatatanChanged) {
          payload.catatan_status = trimmedCatatan || null;
        }
      } else {
        if (tanggalBersalinInput.trim()) {
          payload.tanggal_bersalin = tanggalBersalinInput.trim();
        }
        if (trimmedCatatan) payload.catatan_status = trimmedCatatan;
      }
    } else if (trimmedCatatan && !isUnchanged) {
      payload.catatan_status = trimmedCatatan;
    }

    try {
      const result = await updateStatusMedisAction(warga.id, payload);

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
                <span>{isMetadataUpdateOnly ? "Simpan Periode" : "Pilih"}</span>
              </Button>
            </div>
          }
        >
          <div className="flex flex-col space-y-4">
            {/* Ringkasan Identitas Warga */}
            <div className="rounded-xl border border-gray-100 bg-gray-50/70 p-3.5 space-y-2.5 text-xs">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-gray-500">Nama Warga</p>
                <p className="text-sm font-bold text-gray-900 break-words mt-0.5">
                  {warga.nama}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 pt-2.5 border-t border-gray-200/70">
                <div className="col-span-2 sm:col-span-1 min-w-0">
                  <p className="text-[11px] text-gray-500">NIK</p>
                  <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                    <span className="font-mono font-semibold text-gray-800 tabular-nums whitespace-nowrap">
                      {warga.nik}
                    </span>
                    {(warga.is_nik_sementara || warga.nik.startsWith("99")) && (
                      <NikSementaraBadge className="text-[9px] px-1.5 py-0.5 leading-none shrink-0" />
                    )}
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-gray-500">Usia</p>
                  <p className="font-semibold text-gray-800 mt-0.5 whitespace-nowrap">
                    {formatUsiaByStatusUsia(
                      warga.usia,
                      warga.usia_bulan,
                      warga.status_usia,
                    )}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-gray-500">Status Usia</p>
                  <p className="font-semibold text-gray-800 mt-0.5 whitespace-nowrap">
                    {warga.status_usia}
                  </p>
                </div>
                <div className="col-span-2 sm:col-span-1 min-w-0">
                  <p className="text-[11px] text-gray-500">Status Medis</p>
                  <div className="mt-0.5 min-h-[22px] flex items-center">
                    {warga.status_medis ? (
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-tight whitespace-nowrap",
                          getStatusBadgeClass(warga.status_medis),
                        )}
                      >
                        {warga.status_medis}
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-gray-400">-</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Lapis 2a: Blok Periode Status Saat Ini (hanya bila status medis aktif/tersimpan) */}
            {warga.status_medis !== null && periode && (
              <div className="rounded-xl border border-gray-100 bg-white p-3.5 shadow-xs space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 font-semibold text-gray-800">
                    <CalendarDays className="h-3.5 w-3.5 text-green-600 shrink-0" />
                    <span>Periode Status Saat Ini</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-tight",
                        getSumberBadgeClass(periode),
                      )}
                    >
                      {periode.sumber_label}
                    </span>
                    {periode.perlu_tinjau && (
                      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold leading-tight text-amber-700">
                        Perlu tinjau
                      </span>
                    )}
                  </div>
                </div>

                {periode.is_nonaktif ? (
                  <p className="text-[11px] text-amber-800 bg-amber-50/70 border border-amber-100 rounded-lg px-2.5 py-2 leading-relaxed">
                    Status medis ini tersimpan sebagai data non-aktif ({periode.label_nonaktif}) sehingga tidak dihitung sebagai periode aktif berjalan.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-1 border-t border-gray-100">
                      <div>
                        <p className="text-[10.5px] text-gray-500">Tanggal Mulai</p>
                        <p className="font-semibold text-gray-800 mt-0.5 break-words">
                          {periode.tanggal_mulai_label}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10.5px] text-gray-500">Durasi Berjalan</p>
                        <p className="font-semibold text-gray-800 mt-0.5 break-words">
                          {periode.durasi_label ?? "-"}
                        </p>
                      </div>

                      {periode.sumber_kategori === "KLINIS_MANUAL" &&
                        periode.status_medis === "Ibu Hamil" && (
                          <>
                            <div>
                              <p className="text-[10.5px] text-gray-500">Estimasi HPL</p>
                              <p className="font-semibold text-gray-800 mt-0.5">
                                {formatTanggalPendekId(periode.estimasi_selesai)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10.5px] text-gray-500">
                                {periode.is_melewati_estimasi ? "Lewat Waktu" : "Sisa Waktu"}
                              </p>
                              <p
                                className={cn(
                                  "font-semibold mt-0.5",
                                  periode.is_melewati_estimasi
                                    ? "text-amber-700"
                                    : "text-gray-800",
                                )}
                              >
                                {periode.sisa_atau_lewat_label ?? "-"}
                              </p>
                            </div>
                          </>
                        )}

                      {periode.sumber_kategori === "KLINIS_MANUAL" &&
                        periode.status_medis === "Ibu Nifas" && (
                          <>
                            <div>
                              <p className="text-[10.5px] text-gray-500">
                                Estimasi Selesai (42 hr)
                              </p>
                              <p className="font-semibold text-gray-800 mt-0.5">
                                {formatTanggalPendekId(periode.estimasi_selesai)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10.5px] text-gray-500">
                                {periode.is_melewati_estimasi ? "Lewat Waktu" : "Sisa Waktu"}
                              </p>
                              <p
                                className={cn(
                                  "font-semibold mt-0.5",
                                  periode.is_melewati_estimasi
                                    ? "text-amber-700"
                                    : "text-gray-800",
                                )}
                              >
                                {periode.sisa_atau_lewat_label ?? "-"}
                              </p>
                            </div>
                          </>
                        )}

                      {periode.sumber_kategori === "KLINIS_MANUAL" &&
                        periode.status_medis === "Ibu Menyusui" && (
                          <>
                            <div>
                              <p className="text-[10.5px] text-gray-500">
                                ASI Eksklusif (6 bln)
                              </p>
                              <p className="font-semibold text-gray-800 mt-0.5">
                                s.d. {formatTanggalPendekId(periode.milestone_asi_eksklusif)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10.5px] text-gray-500">
                                Menyusui Lanjutan (24 bln)
                              </p>
                              <p
                                className={cn(
                                  "font-semibold mt-0.5",
                                  periode.is_melewati_estimasi
                                    ? "text-amber-700"
                                    : "text-gray-800",
                                )}
                              >
                                s.d. {formatTanggalPendekId(periode.milestone_menyusui_lanjutan)}
                              </p>
                            </div>
                          </>
                        )}
                    </div>

                    {periode.catatan_status && (
                      <p className="text-[11px] text-gray-600 bg-gray-50 rounded-lg px-2.5 py-1.5 border border-gray-100 break-words">
                        <span className="font-semibold text-gray-700">Catatan:</span>{" "}
                        {periode.catatan_status}
                      </p>
                    )}

                    {periode.sumber_kategori !== "KLINIS_MANUAL" ? (
                      <p className="flex items-start gap-1.5 text-[11px] text-gray-500 leading-relaxed">
                        <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-gray-400" />
                        <span>
                          Tanggal klinis belum diisi. Anda dapat melengkapinya di bawah tanpa harus mengganti status saat ini.
                        </span>
                      </p>
                    ) : (
                      <p className="text-[10.5px] text-gray-400 leading-relaxed">
                        Estimasi bersifat informatif dan tidak mengubah status warga secara otomatis.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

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

              {/* Lapis 2b: Input Tanggal & Catatan Opsional Kontekstual */}
              {!isIneligible && selectedValue !== NONE_VALUE && (
                <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-3 space-y-2.5 mt-1">
                  {isSelectedHamil && (
                    <div className="flex flex-col space-y-1">
                      <label
                        htmlFor="input-hpht-status-medis"
                        className="text-[11px] font-semibold text-gray-700"
                      >
                        HPHT / Tanggal Mulai Hamil{" "}
                        <span className="font-normal text-gray-400">(Opsional)</span>
                      </label>
                      <input
                        id="input-hpht-status-medis"
                        type="date"
                        max={todayWib}
                        value={hphtInput}
                        disabled={isSubmitting}
                        onChange={(e) => {
                          setHphtInput(e.target.value);
                          if (submitError) setSubmitError(null);
                        }}
                        className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-xs text-gray-800 focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500/20 disabled:bg-gray-100 disabled:text-gray-500"
                      />
                      {datePreview?.isValid && datePreview.summaryText && (
                        <p className="text-[11px] font-medium text-emerald-700 leading-snug">
                          {datePreview.summaryText}
                        </p>
                      )}
                      {dateValidationError && (
                        <p className="text-[11px] font-medium text-red-600 leading-snug">
                          {dateValidationError}
                        </p>
                      )}
                    </div>
                  )}

                  {isSelectedNifasMenyusui && (
                    <div className="flex flex-col space-y-1">
                      <label
                        htmlFor="input-tanggal-bersalin-status-medis"
                        className="text-[11px] font-semibold text-gray-700"
                      >
                        Tanggal Bersalin{" "}
                        <span className="font-normal text-gray-400">(Opsional)</span>
                      </label>
                      <input
                        id="input-tanggal-bersalin-status-medis"
                        type="date"
                        max={todayWib}
                        value={tanggalBersalinInput}
                        disabled={isSubmitting}
                        onChange={(e) => {
                          setTanggalBersalinInput(e.target.value);
                          if (submitError) setSubmitError(null);
                        }}
                        className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-xs text-gray-800 focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500/20 disabled:bg-gray-100 disabled:text-gray-500"
                      />
                      {periode?.tanggal_bersalin_dari_siklus &&
                        tanggalBersalinInput.trim() === initialTanggalBersalin &&
                        initialTanggalBersalin !== "" && (
                          <p className="text-[10.5px] text-gray-500">
                            Terisi otomatis dari data siklus aktif — ubah bila perlu.
                          </p>
                        )}
                      {datePreview?.isValid && datePreview.summaryText && (
                        <p className="text-[11px] font-medium text-emerald-700 leading-snug">
                          {datePreview.summaryText}
                        </p>
                      )}
                      {dateValidationError && (
                        <p className="text-[11px] font-medium text-red-600 leading-snug">
                          {dateValidationError}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="flex flex-col space-y-1">
                    <label
                      htmlFor="input-catatan-status-medis"
                      className="text-[11px] font-semibold text-gray-700"
                    >
                      Catatan Singkat{" "}
                      <span className="font-normal text-gray-400">(Opsional)</span>
                    </label>
                    <input
                      id="input-catatan-status-medis"
                      type="text"
                      maxLength={255}
                      value={catatanInput}
                      disabled={isSubmitting}
                      placeholder="Contoh: Kontrol Bidan / rujukan / kelahiran prematur"
                      onChange={(e) => {
                        setCatatanInput(e.target.value);
                        if (submitError) setSubmitError(null);
                      }}
                      className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-xs text-gray-800 placeholder:text-gray-400 focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500/20 disabled:bg-gray-100 disabled:text-gray-500"
                    />
                  </div>
                </div>
              )}

              {!isIneligible && selectedValue === NONE_VALUE && !isUnchanged && (
                <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-3 mt-1">
                  <div className="flex flex-col space-y-1">
                    <label
                      htmlFor="input-catatan-status-medis"
                      className="text-[11px] font-semibold text-gray-700"
                    >
                      Catatan Penutupan Status{" "}
                      <span className="font-normal text-gray-400">(Opsional)</span>
                    </label>
                    <input
                      id="input-catatan-status-medis"
                      type="text"
                      maxLength={255}
                      value={catatanInput}
                      disabled={isSubmitting}
                      placeholder="Contoh: Selesai masa nifas / selesai menyusui"
                      onChange={(e) => {
                        setCatatanInput(e.target.value);
                        if (submitError) setSubmitError(null);
                      }}
                      className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-xs text-gray-800 placeholder:text-gray-400 focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500/20 disabled:bg-gray-100 disabled:text-gray-500"
                    />
                  </div>
                </div>
              )}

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
              ) : isMetadataUpdateOnly ? (
                <p className="text-[11px] text-emerald-700">
                  Menyimpan perubahan tanggal atau catatan pada periode aktif saat ini tanpa menambah baris transisi status baru.
                </p>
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
                  {riwayat.map((item) => {
                    const rangeText = formatEpisodeRangeText(item);
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-gray-100 bg-white p-3 shadow-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between flex-wrap gap-1.5 text-[11px]">
                          <div className="flex items-center flex-wrap gap-1.5">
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
                          {item.durasi_label && (
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap",
                                item.masih_berlangsung
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : "border-gray-200 bg-gray-50 text-gray-600",
                              )}
                            >
                              {item.durasi_label}
                            </span>
                          )}
                        </div>

                        {(rangeText || item.catatan_status) && (
                          <div className="flex flex-col gap-0.5 text-[10.5px] text-gray-500">
                            {rangeText && (
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <CalendarDays className="h-3 w-3 text-gray-400 shrink-0" />
                                <span>{rangeText}</span>
                              </span>
                            )}
                            {item.catatan_status && (
                              <p className="text-gray-600 break-words leading-snug">
                                Catatan: {item.catatan_status}
                              </p>
                            )}
                          </div>
                        )}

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
                    );
                  })}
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
