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
import type { RiwayatSkriningK2Item, KunjunganFormItem } from "@/server/skrining";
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

export interface ModalDetailSkriningProps {
  isOpen: boolean;
  onClose: () => void;
  initialItem: RiwayatSkriningK2Item | null;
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
 * §2.10, §3.7, §4.1 s.d. §4.6 — Modal Aksi "Lihat" Detail Riwayat Skrining Meja Kluster 2
 *
 * Mengimplementasikan:
 * - Dropdown Jenis Form Skrining pada SUDUT KIRI ATAS sebagai kontrol navigasi induk (§4.3, §4.4).
 * - Pagination riwayat kunjungan pada SUDUT KANAN ATAS sebagai kontrol navigasi turunan (§4.1, §4.2, §4.4).
 * - Empty State dengan teks "No Data" bila form yang dipilih tidak memiliki riwayat (§4.6).
 * - Tampilan format label dan nilai secara terstruktur, nilai NULL/kosong ditampilkan sebagai "-" (§2.10, §3.7).
 * - Tombol "Tutup" HANYA pada bagian tengah bawah (§2.10, §3.7).
 * - Navigasi UI tidak mengubah eligibility, mapping, atau persistence backend (§4.5).
 */
export function ModalDetailSkrining({
  isOpen,
  onClose,
  initialItem,
  aturanStatusUsia,
}: ModalDetailSkriningProps) {
  const [mounted, setMounted] = useState(false);
  // Kontrol Navigasi Induk: Dropdown Jenis Form Skrining (§4.3, §4.4)
  const [selectedForm, setSelectedForm] = useState<string>("Form Bayi/Balita/Apras");

  // Kontrol Navigasi Turunan: Pagination Kunjungan (§4.1, §4.2, §4.4)
  const [historyList, setHistoryList] = useState<KunjunganFormItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);

  useEffect(() => {
    setMounted(true);
  }, []);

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

  // Ambil riwayat kunjungan untuk Jenis Form Skrining yang sedang dipilih (§4.2)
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
            errorContext: "kluster-2/detail-skrining-history",
          }
        );
        if (res.ok) {
          const parsed = await readJsonSafely<KunjunganFormItem[]>(res);
          setHistoryList(Array.isArray(parsed) ? parsed : []);
          setCurrentIndex(0);
        } else {
          setHistoryList([]);
          setCurrentIndex(0);
        }
      } catch (err) {
        if (isAbortError(err)) return;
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

  // Inisialisasi form dropdown dan load data saat modal dibuka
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
    } else {
      setHistoryList([]);
      setCurrentIndex(0);
    }
  }, [isOpen, initialItem, aturanStatusUsia, fetchFormHistory]);

  // Handler pergantian dropdown (kontrol navigasi induk -> mereset turunan) (§4.4)
  const handleDropdownChange = (newCanonicalForm: string) => {
    if (!initialItem || newCanonicalForm === selectedForm) return;
    setSelectedForm(newCanonicalForm);
    setCurrentIndex(0);
    fetchFormHistory(initialItem.wargaId, newCanonicalForm);
  };

  // Listener tombol Escape (_Global/03.md §18.1)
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

  if (!mounted || !isOpen || !initialItem) return null;

  // Active visit data (dari pagination riwayat jika ada)
  const currentVisit = historyList[currentIndex];
  const hasData = historyList.length > 0 && Boolean(currentVisit);

  const activePayload = currentVisit ? currentVisit.payloadJawaban : {};
  const activeTanggal = currentVisit ? currentVisit.tanggalKunjungan : null;
  const activeSelesai = currentVisit ? currentVisit.waktuSelesai : null;
  const activeRujukan = currentVisit ? currentVisit.kesimpulanRujukan : false;
  const activeTbc = currentVisit ? currentVisit.indikatorTbcPositif : false;
  const activeSasaran = currentVisit?.sasaranSaatDaftar || initialItem.sasaran_saat_daftar;
  const activePetugasDaftar = currentVisit?.petugasPendaftaranNama ?? null;
  const activePencatat = currentVisit?.pencatatNamaSnapshot ?? null;
  const activeTerakhirDiubah = formatTerakhirDiubah(
    currentVisit?.pengeditNamaSnapshot,
    currentVisit?.pengeditModul,
    currentVisit?.diperbaruiPada,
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

  const totalVisits = historyList.length;
  // Urutan kunjungan: riwayat DESC (terbaru index 0)
  const displayVisitNumber = totalVisits - currentIndex;

  const formatValue = (val: unknown): string => {
    if (val === null || val === undefined || val === "") return "-";
    if (typeof val === "boolean") return val ? "Ya" : "Tidak";
    if (Array.isArray(val)) return val.length > 0 ? val.join(", ") : "-";
    if (typeof val === "object") return JSON.stringify(val);
    return String(val);
  };

  const formatLabel = (key: string): string => {
    return key
      .replace(/_/g, " ")
      .replace(/\b\w/g, (char) => char.toUpperCase());
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl ring-1 ring-gray-200 transition-all">
        {/* Header Modal */}
        <div className="flex items-center justify-between gap-2.5 border-b border-gray-100 px-4 py-3 sm:px-6 sm:py-4">
          {/* Kontrol Navigasi Induk: Dropdown Jenis Form Skrining pada SUDUT KIRI ATAS (§4.3, §4.4) */}
          <div className="flex items-center gap-2 min-w-0">
            <label
              htmlFor="detail-form-select"
              className="hidden lg:inline text-xs font-semibold text-gray-500 shrink-0"
            >
              Form Skrining:
            </label>
            <select
              id="detail-form-select"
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
                  onClick={() => setCurrentIndex((prev) => Math.min(totalVisits - 1, prev + 1))}
                  className="rounded p-1 text-gray-600 hover:bg-gray-200 disabled:opacity-30 disabled:hover:bg-transparent"
                  aria-label="Kunjungan tanggal sebelumnya"
                  title="Kunjungan tanggal sebelumnya"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={currentIndex <= 0 || isLoadingHistory}
                  onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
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
          {isLoadingHistory ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-emerald-600 mb-2" />
              <p className="text-xs text-gray-500">Memuat riwayat kunjungan...</p>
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
              {/* Identitas Warga (§1.2) */}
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
              </div>

              {/* Rangkuman Indikator Klinis */}
              <div className="grid grid-cols-2 gap-3">
                <div
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-xs font-semibold ${
                    isRujuk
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
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-xs font-semibold ${
                    isTbcPositif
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

        {/* Footer: Tombol Tutup di bagian tengah bawah */}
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
