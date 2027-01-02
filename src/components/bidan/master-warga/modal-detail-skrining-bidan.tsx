"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  User,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  FolderOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatToDMY } from "@/components/ui/datepicker-dmy";
import { NikSementaraBadge } from "@/components/ui/nik-sementara-badge";
import { formatJenisKelamin } from "@/lib/utils";
import { formatTerakhirDiubah } from "@/lib/petugas-format";
import { ScreeningEditSections } from "@/components/forms/screening-edit-sections";
import type { KunjunganFormItem } from "@/server/skrining";
import type { WargaWithDerived } from "@/server/data";
import {
  getAmbangUsia,
  type AturanStatusUsiaItem,
} from "@/lib/status-usia-config";
import {
  fetchClient,
  isAbortError,
  readJsonSafely,
  safeAbortController,
} from "@/lib/fetch-client";

export interface ModalDetailSkriningBidanProps {
  isOpen: boolean;
  onClose: () => void;
  warga: WargaWithDerived | null;
  /** Opsional: langsung membuka jenis form tertentu (mis. dari submenu Hasil Skrining). */
  initialForm?: string;
  /** Opsional: langsung memilih kunjungan berdasarkan ID hasil_skrining. */
  initialHasilSkriningId?: number;
  /** Opsional: aturan Status Usia aktif untuk penentuan form awal. */
  aturanStatusUsia?: readonly AturanStatusUsiaItem[] | null;
}

/**
 * Pilihan Dropdown Jenis Form Skrining Modul Bidan.
 * Modul Bidan menampilkan seluruh 8 formulir skrining (Kluster 2 & Kluster 3).
 */
export const DROPDOWN_JENIS_FORM_BIDAN = [
  { label: "Bayi/Balita/Apras", canonical: "Form Bayi/Balita/Apras" },
  { label: "Anak/Remaja", canonical: "Form Anak/Remaja" },
  { label: "Ibu Hamil", canonical: "Form Ibu Hamil" },
  { label: "Ibu Nifas/Menyusui", canonical: "Form Ibu Nifas/Menyusui" },
  { label: "Dewasa/Lansia", canonical: "Form Dewasa/Lansia" },
  { label: "Kesehatan Jiwa", canonical: "Form Kesehatan Jiwa" },
  { label: "SKILAS", canonical: "Form SKILAS" },
  { label: "AKS", canonical: "Form AKS" },
] as const;

function getInitialFormForWarga(
  w: WargaWithDerived,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): string {
  const ambang = getAmbangUsia(aturan);
  const isMale = (w.jenis_kelamin || "").toLowerCase().includes("laki") || (w.jenis_kelamin || "").toLowerCase() === "l";
  const s = (w.sasaran_individu || "").toLowerCase();
  const isInfantOrChild = ["bayi", "balita", "apras"].some((item) => s.includes(item));
  const showMaternal = !isMale && !isInfantOrChild;

  if (
    isInfantOrChild ||
    (w.usia !== undefined && w.usia < ambang.anakMinTahun)
  ) {
    return "Form Bayi/Balita/Apras";
  }
  if (
    s.includes("anak") ||
    s.includes("remaja") ||
    (w.usia !== undefined && w.usia < ambang.dewasaMinTahun)
  ) {
    return "Form Anak/Remaja";
  }
  if (showMaternal && s.includes("hamil")) {
    return "Form Ibu Hamil";
  }
  if (showMaternal && (s.includes("nifas") || s.includes("menyusui"))) {
    return "Form Ibu Nifas/Menyusui";
  }
  if (s.includes("lansia") || (w.usia !== undefined && w.usia >= ambang.lansiaMinTahun)) {
    return "Form Dewasa/Lansia";
  }
  if (s.includes("dewasa") || (w.usia !== undefined && w.usia >= ambang.dewasaMinTahun)) {
    return "Form Dewasa/Lansia";
  }
  return "Form Bayi/Balita/Apras";
}

export function ModalDetailSkriningBidan({
  isOpen,
  onClose,
  warga,
  initialForm,
  initialHasilSkriningId,
  aturanStatusUsia,
}: ModalDetailSkriningBidanProps) {
  const [mounted, setMounted] = useState(false);
  const [selectedForm, setSelectedForm] = useState<string>("Form Bayi/Balita/Apras");
  const [historyList, setHistoryList] = useState<KunjunganFormItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const historyAbortRef = useRef<AbortController | null>(null);
  const wargaId = warga?.id ?? null;
  const wargaRef = useRef<WargaWithDerived | null>(warga);
  wargaRef.current = warga;
  const aturanStatusUsiaRef = useRef<readonly AturanStatusUsiaItem[] | null | undefined>(
    aturanStatusUsia,
  );
  aturanStatusUsiaRef.current = aturanStatusUsia;

  const fetchFormHistory = useCallback(
    async (wargaId: number, canonicalForm: string, targetHasilSkriningId?: number) => {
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
            errorContext: "bidan/detail-skrining-history",
          }
        );
        if (controller.signal.aborted) return;
        if (res.ok) {
          const parsed = await readJsonSafely<KunjunganFormItem[]>(res);
          if (controller.signal.aborted) return;
          const list = Array.isArray(parsed) ? parsed : [];
          setHistoryList(list);
          if (targetHasilSkriningId !== undefined) {
            const matchedIdx = list.findIndex(
              (item) => item.hasilSkriningId === targetHasilSkriningId
            );
            setCurrentIndex(matchedIdx >= 0 ? matchedIdx : 0);
          } else {
            setCurrentIndex(0);
          }
        } else {
          setHistoryList([]);
          setCurrentIndex(0);
        }
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        console.warn("Gagal memuat histori kunjungan per form:", err);
        setHistoryList([]);
        setCurrentIndex(0);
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
    if (!isOpen || wargaId === null) return;
    const activeWarga = wargaRef.current;
    if (!activeWarga) return;
    const formAwal =
      initialForm || getInitialFormForWarga(activeWarga, aturanStatusUsiaRef.current);
    setSelectedForm(formAwal);
    fetchFormHistory(wargaId, formAwal, initialHasilSkriningId);
  }, [isOpen, wargaId, initialForm, initialHasilSkriningId, fetchFormHistory]);

  const handleDropdownChange = (newForm: string) => {
    if (!warga) return;
    setSelectedForm(newForm);
    fetchFormHistory(warga.id, newForm);
  };

  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!mounted || !isOpen || !warga) return null;

  const currentRecord = historyList[currentIndex] || null;
  const isNoData = !isLoadingHistory && (!currentRecord || historyList.length === 0);

  const activePayload = (currentRecord?.payloadJawaban ?? {}) as Record<string, unknown>;
  const activeRujukan = currentRecord?.kesimpulanRujukan ?? false;
  const activeTbc = currentRecord?.indikatorTbcPositif ?? false;
  const activeTanggal = currentRecord?.tanggalKunjungan ?? null;
  const activeSelesai = currentRecord?.waktuSelesai ?? null;
  const activeSasaran = currentRecord?.sasaranSaatDaftar || warga.sasaran_individu;
  const activePetugasDaftar = currentRecord?.petugasPendaftaranNama ?? null;
  const activePencatat = currentRecord?.pencatatNamaSnapshot ?? null;
  const activeTerakhirDiubah = formatTerakhirDiubah(
    currentRecord?.pengeditNamaSnapshot,
    currentRecord?.pengeditModul,
    currentRecord?.diperbaruiPada,
  );

  const isRujuk = activePayload?.rujuk === "Ya";
  const teksRujukan = (
    (typeof activePayload?.keterangan_rujuk === "string" ? activePayload.keterangan_rujuk : "") ||
    (typeof activePayload?.deskripsi_rujuk === "string" ? activePayload.deskripsi_rujuk : "") ||
    (typeof activePayload?.rujukan_diberikan === "string" ? activePayload.rujukan_diberikan : "") ||
    (typeof activePayload?.alasan_rujukan_tidak_diberikan === "string" ? activePayload.alasan_rujukan_tidak_diberikan : "")
  ).trim();

  const tbcKeys = [
    "batuk_terus_menerus",
    "batuk_lebih_2_minggu",
    "demam_lebih_2_minggu",
    "bb_tidak_naik_atau_turun_2_bulan",
    "bb_tidak_naik_turun_2_bulan",
    "bb_tidak_naik_turun",
    "kontak_erat_pasien_tbc",
    "kontak_erat_tbc",
  ];
  const tbcYaCount = tbcKeys.reduce((acc, k) => {
    const val = activePayload?.[k];
    return acc + (val === "Ya" || val === true ? 1 : 0);
  }, 0);
  const isTbcPositif = Boolean(activeTbc || tbcYaCount >= 2);

  const formatTanggalLahir = (val: Date | string | null | undefined): string => {
    if (!val) return "-";
    try {
      if (typeof val === "string") {
        if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
        const d = new Date(val);
        if (!isNaN(d.getTime())) {
          return new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Jakarta",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(d);
        }
        return val;
      }
      if (val instanceof Date && !isNaN(val.getTime())) {
        return new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Jakarta",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(val);
      }
      return String(val);
    } catch {
      return String(val);
    }
  };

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

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label="Detail Hasil Skrining"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl ring-1 ring-gray-200">
        {/* Header Modal with Top Navigation Controls */}
        <div className="flex items-center justify-between gap-2.5 border-b border-gray-100 p-4 sm:p-5">
          {/* Sudut Kiri Atas: Dropdown Kontrol Navigasi Induk */}
          <div className="flex items-center gap-2 min-w-0">
            <label
              htmlFor="select-kategori-form-bidan"
              className="hidden lg:inline text-xs font-semibold text-gray-500 shrink-0"
            >
              Form Skrining:
            </label>
            <select
              id="select-kategori-form-bidan"
              value={selectedForm}
              onChange={(e) => handleDropdownChange(e.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-800 shadow-xs focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 max-w-[175px] sm:max-w-none truncate"
              aria-label="Pilih Jenis Form Skrining"
            >
              {DROPDOWN_JENIS_FORM_BIDAN.filter((form) => {
                const isMale =
                  (warga?.jenis_kelamin || "").toLowerCase().includes("laki") ||
                  (warga?.jenis_kelamin || "").toLowerCase() === "l";
                const isInfantOrChild = ["bayi", "balita", "apras"].some((item) =>
                  (warga?.sasaran_individu || "").toLowerCase().includes(item)
                );
                const showMaternal = !isMale && !isInfantOrChild;
                if (!showMaternal && (form.canonical === "Form Ibu Hamil" || form.canonical === "Form Ibu Nifas/Menyusui")) {
                  return false;
                }
                return true;
              }).map((form) => (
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
                    onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                    className="rounded p-1 text-gray-500 hover:bg-gray-200 disabled:opacity-30"
                    aria-label="Kunjungan lebih baru"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={currentIndex >= historyList.length - 1}
                    onClick={() => setCurrentIndex((prev) => Math.min(historyList.length - 1, prev + 1))}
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

        {/* Modal Body / Detail Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {isLoadingHistory ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-emerald-600 mb-2" />
              <p className="text-xs text-gray-500">Memuat riwayat kunjungan...</p>
            </div>
          ) : isNoData ? (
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
              {/* Identitas Warga */}
              <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
                  <User className="h-4 w-4 text-emerald-600" />
                  Identitas Warga
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                  <div>
                    <span className="text-gray-500">Nama:</span>
                    <p className="font-semibold text-gray-900">{formatValue(warga.nama)}</p>
                  </div>
                  <div>
                    <span className="text-gray-500">NIK:</span>
                    <div className="flex items-center">
                      <p className="font-mono font-medium text-gray-900">{formatValue(warga.nik)}</p>
                      {(warga.is_nik_sementara || warga.nik?.startsWith("99")) && <NikSementaraBadge />}
                    </div>
                  </div>
                  <div>
                    <span className="text-gray-500">No. KK:</span>
                    <p className="font-mono font-medium text-gray-900">{formatValue(warga.no_kk)}</p>
                  </div>
                  <div>
                    <span className="text-gray-500">Jenis Kelamin:</span>
                    <p className="font-medium text-gray-900">{formatJenisKelamin(warga.jenis_kelamin)}</p>
                  </div>
                  <div>
                    <span className="text-gray-500">Tanggal Lahir:</span>
                    <p className="font-medium text-gray-900">{formatTanggalLahir(warga.tanggal_lahir)}</p>
                  </div>
                  <div>
                    <span className="text-gray-500">RT / RW:</span>
                    <p className="font-medium text-gray-900">{formatValue(warga.rt_rw)}</p>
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
              </div>

              {/* Rangkuman Indikator Klinis */}
              <div className="grid grid-cols-2 gap-3">
                <div
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-xs font-semibold ${isRujuk
                    ? "border-red-200 bg-red-50 text-red-700"
                    : "border-emerald-200 bg-emerald-50 text-emerald-700"
                    }`}
                >
                  {isRujuk ? (
                    <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <span className="text-[11px] font-normal text-gray-500 block">
                      Kesimpulan Rujukan:
                    </span>
                    <span className="block font-semibold">
                      {isRujuk ? "Dirujuk" : "Tidak Dirujuk"}
                    </span>
                    {teksRujukan ? (
                      <span className="text-[11px] font-normal text-gray-600 block mt-1 break-words">
                        {isRujuk ? `Rujukan: ${teksRujukan}` : `Alasan: ${teksRujukan}`}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-xs font-semibold ${isTbcPositif
                    ? "border-amber-200 bg-amber-50 text-amber-700"
                    : "border-gray-200 bg-gray-50 text-gray-700"
                    }`}
                >
                  <FileText className="h-5 w-5 text-gray-500 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[11px] font-normal text-gray-500 block">
                      Indikator Gejala TBC:
                    </span>
                    <span className="block font-semibold">
                      {isTbcPositif ? "Positif (≥ 2 Gejala)" : "Negatif (< 2 Gejala)"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Parameter & Jawaban Pemeriksaan Tersusun Urut Sesuai Section Formulir Asli */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                    Parameter & Jawaban Pemeriksaan
                  </h4>
                  <span className="text-[11px] text-gray-400">
                    Tersusun urut sesuai section formulir
                  </span>
                </div>

                <ScreeningEditSections
                  formName={selectedForm}
                  formFields={activePayload}
                  readOnly={true}
                />
              </div>
            </>
          )}
        </div>

        {/* Footer: Tombol Tutup Hijau di bagian tengah bawah */}
        <div className="flex justify-center border-t border-gray-100 p-4">
          <Button
            type="button"
            onClick={onClose}
            className="min-w-28 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs rounded-xl"
          >
            Tutup
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
