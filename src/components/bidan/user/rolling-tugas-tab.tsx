"use client";

import React, { useState, useTransition, useEffect } from "react";
import {
  RefreshCw,
  Edit3,
  Check,
  FileDown,
  AlertCircle,
  ClipboardList,
  Baby,
  Activity,
  Stethoscope,
  Clock,
  ShieldAlert,
  X,
  ChevronDown,
  Star,
  CheckCircle2,
  ArrowLeft,
  MessageSquare,
  Download,
  MapPin,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import { formatRwLabel } from "@/lib/wilayah-config";
import {
  OperationalCardSkeleton,
  cardStaggerStyle,
  revealStyle,
  skeletonStaggerStyle,
} from "@/components/ui/stagger";
import { cn } from "@/lib/utils";
import { isMobileOrTabletDevice } from "@/lib/pdf";
import { getFriendlyErrorMessage } from "@/lib/fetch-client";
import {
  eksekusiRollingAction,
  simpanRevisiRollingAction,
  getPilihanKaderPenggantiAction,
  getFormasiAktifAction,
  getBidanProfileAction,
} from "@/server/actions";
import {
  EMPTY_STATE_ROLLING_TEXT,
  type SlotPenugasanCanonical,
} from "@/lib/validations/kader";
import {
  type DokumenPdfPosyandu,
  type UkuranKertasPdf,
  TUGAS_KADER_FILENAME,
  unduhDokumenPdfLokal,
  generateHtmlDokumenPdf,
  generatePdfBinary,
} from "@/lib/pdf";

import type {
  ArsipFormasiGroupedResult,
  PenugasanKaderItem,
} from "@/server/penugasan";
import type { KaderWithDerived } from "@/server/kader";
import { ArsipPenugasanSection } from "./arsip-penugasan-section";

const MODAL_UKURAN_OPTIONS: UkuranKertasPdf[] = ["A4", "A5"];

interface RollingTugasTabProps {
  initialFormasi: PenugasanKaderItem[];
  initialArsip?: ArsipFormasiGroupedResult | null;
  activeKaderList?: KaderWithDerived[];
  namaBidan?: string;
  jadwalRw?: string;
}

interface KaderOption {
  id: number;
  nama_kader: string;
  jabatan: string;
  isRekomendasiCadangan?: boolean;
  isLuarJadwal?: boolean;
  tugasAktif?: string | null;
}

/**
 * Mendapatkan ikon kontekstual sesuai jenis tugas meja posyandu (§3.9).
 */
function getContextIconForTask(task: string) {
  switch (task) {
    case "Meja Pendaftaran":
      return <ClipboardList className="h-5 w-5 text-emerald-600" />;
    case "Meja Kluster 2":
      return <Baby className="h-5 w-5 text-blue-600" />;
    case "Meja Kluster 3":
      return <Activity className="h-5 w-5 text-purple-600" />;
    case "Pemeriksaan 1":
      return <Stethoscope className="h-5 w-5 text-teal-600" />;
    case "Pemeriksaan 2":
      return <Stethoscope className="h-5 w-5 text-indigo-600" />;
    case "Status Cadangan":
    default:
      return <Clock className="h-5 w-5 text-amber-600" />;
  }
}

/**
 * Mendapatkan warna badge untuk tugas.
 */
function getBadgeStyleForTask(task: string): { bg: string; text: string; border: string } {
  switch (task) {
    case "Meja Pendaftaran":
      return {
        bg: "bg-emerald-50",
        text: "text-emerald-700",
        border: "border-emerald-200",
      };
    case "Meja Kluster 2":
      return {
        bg: "bg-blue-50",
        text: "text-blue-700",
        border: "border-blue-200",
      };
    case "Meja Kluster 3":
      return {
        bg: "bg-purple-50",
        text: "text-purple-700",
        border: "border-purple-200",
      };
    case "Pemeriksaan 1":
      return {
        bg: "bg-teal-50",
        text: "text-teal-700",
        border: "border-teal-200",
      };
    case "Pemeriksaan 2":
      return {
        bg: "bg-indigo-50",
        text: "text-indigo-700",
        border: "border-indigo-200",
      };
    case "Status Cadangan":
    default:
      return {
        bg: "bg-amber-50",
        text: "text-amber-700",
        border: "border-amber-200",
      };
  }
}

export function RollingTugasTab({
  initialFormasi = [],
  initialArsip,
  activeKaderList = [],
  namaBidan,
}: RollingTugasTabProps) {
  const [formasi, setFormasi] = useState<PenugasanKaderItem[]>(initialFormasi);
  const [arsipRefreshKey, setArsipRefreshKey] = useState<number>(0);
  const [namaBidanState, setNamaBidanState] = useState<string | undefined>(namaBidan);
  const [isLoading, setIsLoading] = useState<boolean>(initialFormasi.length === 0 && !namaBidan);
  const [mode, setMode] = useState<"baca" | "edit">("baca");
  const [isFlipping, setIsFlipping] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Dynamic fetching saat tab dipilih jika initialFormasi belum dimuat
  useEffect(() => {
    if (initialFormasi.length === 0 && formasi.length === 0 && !namaBidan) {
      let isMounted = true;
      setIsLoading(true);
      Promise.all([getFormasiAktifAction(), getBidanProfileAction()])
        .then(([formasiRes, profileRes]) => {
          if (!isMounted) return;
          if (formasiRes.success && formasiRes.data) {
            setFormasi(formasiRes.data);
          }
          if (profileRes.success && profileRes.data?.nama_bidan) {
            setNamaBidanState(profileRes.data.nama_bidan);
          }
        })
        .catch((err) => {
          if (!isMounted) return;
          setErrorMessage(
            getFriendlyErrorMessage(
              err,
              "Gagal memuat data formasi rolling.",
              "bidan/user/rolling-init",
            )
          );
        })
        .finally(() => {
          if (isMounted) setIsLoading(false);
        });
      return () => {
        isMounted = false;
      };
    }
  }, [initialFormasi.length, formasi.length, namaBidan]);

  // State untuk draft revisi
  const [draftFormasi, setDraftFormasi] = useState<
    { kader_id: number | null; tugas: string; nama_kader: string; jabatan?: string }[]
  >([]);

  const [pilihanKader, setPilihanKader] = useState<KaderOption[]>([]);
  const [activeDropdownIndex, setActiveDropdownIndex] = useState<number | null>(null);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successModalMessage, setSuccessModalMessage] = useState<string | null>(null);

  // State untuk Pop-Up Pemilihan RW dinamis
  const { wilayah: wilayahOptions } = useWilayahOptions();
  const [isRwModalOpen, setIsRwModalOpen] = useState<boolean>(false);
  const [selectedRw, setSelectedRw] = useState<string>("RW 01");
  const dynamicRwOptions = (
    wilayahOptions.active_rw_codes.length > 0
      ? wilayahOptions.active_rw_codes
      : ["01", "02", "03", "04", "05"]
  ).map((code) => formatRwLabel(code));

  const getKaderCountByRw = (rwLabel: string) => {
    const rwClean = rwLabel.replace(/^rw\s*/i, "").trim().padStart(2, "0");
    const rwNum = parseInt(rwClean, 10);
    return activeKaderList.filter((k) => {
      if (k.status_keaktifan_kader !== "Aktif") return false;
      return (
        k.rt_rw.endsWith(`/${rwClean}`) ||
        k.rt_rw.endsWith(`/${rwNum}`)
      );
    }).length;
  };

  // Sinkronisasi state formasi lokal saat prop initialFormasi dari server diperbarui
  useEffect(() => {
    setFormasi(initialFormasi);
  }, [initialFormasi]);

  // Menutup dropdown nama kader saat klik di luar atau tombol Escape
  useEffect(() => {
    if (activeDropdownIndex === null) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest(`[data-dropdown-slot="${activeDropdownIndex}"]`)) {
        setActiveDropdownIndex(null);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveDropdownIndex(null);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeDropdownIndex]);

  // State Ekspor PDF Modal & Ukuran Kertas
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);
  const [selectedModalUkuran, setSelectedModalUkuran] = useState<UkuranKertasPdf | null>(null);
  const [isMounted, setIsMounted] = useState<boolean>(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const hasActiveFormation = formasi.length > 0;

  /**
   * Pemicu Rolling Tugas dengan Flipping Effect dan durasi 1–2 detik (§3.1).
   */
  const handleTriggerRolling = (rwToRoll?: string) => {
    if (isFlipping || isPending) return;

    const targetRw = rwToRoll || selectedRw;
    setErrorMessage(null);
    setFeedbackMessage(null);
    setSuccessModalMessage(null);
    setIsFlipping(true);

    startTransition(async () => {
      try {
        const res = await eksekusiRollingAction(targetRw);

        // Jeda animasi 1.2 detik (dalam rentang 1–2 detik per §3.1)
        await new Promise((resolve) => setTimeout(resolve, 1200));

        if (!res.success) {
          setErrorMessage(res.error || "Gagal melakukan rolling tugas.");
          setIsFlipping(false);
          return;
        }

        if (res.data) {
          setFormasi(res.data);
          setArsipRefreshKey((prev) => prev + 1);
          setMode("baca");
          const rwLabel = targetRw
            ? targetRw.toUpperCase().startsWith("RW")
              ? targetRw.toUpperCase()
              : `RW ${targetRw}`
            : "";
          setSuccessModalMessage(
            rwLabel
              ? `Rekomendasi resmi penugasan kader ${rwLabel} berhasil dibentuk`
              : "Rekomendasi resmi penugasan kader berhasil dibentuk"
          );
          if (res.warning) {
            setWarningMessage(res.warning);
          } else {
            setWarningMessage(null);
          }
        }
      } catch (err) {
        setErrorMessage(
          getFriendlyErrorMessage(
            err,
            "Terjadi kesalahan saat memproses rolling.",
            "bidan/user/rolling-eksekusi",
          )
        );
      } finally {
        setIsFlipping(false);
      }
    });
  };

  const handleConfirmRollingWithRw = () => {
    setIsRwModalOpen(false);
    handleTriggerRolling(selectedRw);
  };

  /**
   * Membuka Mode Edit Revisi Rolling (§3.6, §3.10).
   */
  const handleEnterEditMode = async () => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    setSuccessModalMessage(null);

    // Ambil daftar kader pengganti
    try {
      const res = await getPilihanKaderPenggantiAction();
      if (res.success && res.data) {
        setPilihanKader(res.data);
      } else if (activeKaderList.length > 0) {
        setPilihanKader(
          activeKaderList.map((k) => ({
            id: k.id,
            nama_kader: k.nama_kader,
            jabatan: k.jabatan,
          }))
        );
      }
    } catch (err) {
      if (activeKaderList.length > 0) {
        setPilihanKader(
          activeKaderList.map((k) => ({
            id: k.id,
            nama_kader: k.nama_kader,
            jabatan: k.jabatan,
          }))
        );
      } else {
        setErrorMessage(
          getFriendlyErrorMessage(
            err,
            "Gagal memuat pilihan kader pengganti.",
            "bidan/user/rolling-kader-options",
          )
        );
        return;
      }
    }

    // Siapkan draft dari formasi saat ini
    setDraftFormasi(
      formasi.map((item) => ({
        kader_id: item.kader_id,
        tugas: item.tugas,
        nama_kader: item.kader?.nama_kader || item.nama_kader_snapshot || "-",
        jabatan: item.kader?.jabatan,
      }))
    );

    setActiveDropdownIndex(null);
    setMode("edit");
  };

  /**
   * Menangani perubahan pilihan dropdown pada slot tertentu (§3.10).
   */
  const handleDropdownChange = (index: number, selectedKaderIdStr: string) => {
    const selectedKaderId = selectedKaderIdStr === "" ? null : Number(selectedKaderIdStr);
    const updated = [...draftFormasi];
    const currentItem = updated[index];
    if (!currentItem) return;

    if (selectedKaderId === null) {
      updated[index] = {
        ...currentItem,
        kader_id: null,
        nama_kader: "-",
        jabatan: "-",
      };
    } else {
      const kader = pilihanKader.find((k) => k.id === selectedKaderId);
      updated[index] = {
        ...currentItem,
        kader_id: selectedKaderId,
        nama_kader: kader ? kader.nama_kader : "-",
        jabatan: kader?.jabatan,
      };
    }

    setDraftFormasi(updated);
  };

  /**
   * Menyimpan Formasi Hasil Revisi (§3.11).
   */
  const handleSaveRevision = () => {
    if (isPending) return;

    setErrorMessage(null);
    setFeedbackMessage(null);
    setSuccessModalMessage(null);

    startTransition(async () => {
      try {
        const payload = {
          formasi: draftFormasi.map((item) => ({
            kader_id: item.kader_id,
            tugas: item.tugas as SlotPenugasanCanonical,
          })),
          acuanCreatedAt: formasi[0]?.created_at
            ? new Date(formasi[0].created_at).toISOString()
            : undefined,
        };

        const res = await simpanRevisiRollingAction(payload);
        if (!res.success) {
          setErrorMessage(res.error || "Gagal menyimpan revisi rolling.");
          return;
        }

        if (res.data) {
          setFormasi(res.data);
          setArsipRefreshKey((prev) => prev + 1);
          setMode("baca");
          setActiveDropdownIndex(null);
          setSuccessModalMessage("Hasil revisi berhasil disimpan sebagai jadwal resmi");
        }
      } catch (err) {
        setErrorMessage(
          getFriendlyErrorMessage(
            err,
            "Terjadi kesalahan saat menyimpan revisi rolling.",
            "bidan/user/rolling-revisi",
          )
        );
      }
    });
  };

  /**
   * Batal revisi dan kembali ke Mode Baca.
   */
  const handleCancelRevision = () => {
    setMode("baca");
    setActiveDropdownIndex(null);
    setDraftFormasi([]);
    setErrorMessage(null);
    setFeedbackMessage(null);
    setSuccessModalMessage(null);
  };

  /**
   * Helper pembentukan dokumen PDF Penugasan Kader Posyandu (§3.11, _Global/06.md §3, §4, §5, §10).
   */
  const buildDocument = (ukuran: UkuranKertasPdf) => {
    const filename = TUGAS_KADER_FILENAME;

    const rows = formasi.map((item, idx) => [
      idx + 1,
      item.tugas,
      item.kader?.nama_kader || item.nama_kader_snapshot || "-",
    ]);

    const doc: DokumenPdfPosyandu = {
      ukuran_kertas: ukuran,
      judul_dokumen: "Daftar Pembagian Tugas Kader", // §3.5
      layout: "tugas_kader",
      isi_utama: {
        tipe: "tabel", // §4.1 & §4.2
        headers: ["No", "Tugas / Meja Pelayanan", "Nama Kader"],
        rows,
        alignCols: ["center", "center", "center"],
      },
      nama_bidan: namaBidan || namaBidanState || "Bidan Desa Sida Mukti", // §5.2
      waktu_ekspor: new Date(),
    };

    const html = generateHtmlDokumenPdf(doc);
    const pdfBytes = generatePdfBinary(doc);
    return { doc, filename, html, pdfBytes };
  };

  // ─── LOGIKA POP-UP MODAL EKSPOR PDF ROLLING TUGAS KADER ────────────────────

  // Toggle pilihan Ukuran Kertas (Langkah 1)
  const handleToggleUkuran = (ukuran: UkuranKertasPdf) => {
    if (selectedModalUkuran === ukuran) {
      // Toggle off / deselect
      setSelectedModalUkuran(null);
    } else {
      setSelectedModalUkuran(ukuran);
    }
  };

  // Tutup modal dan reset state pilihan (Tombol Kembali / Tutup)
  const handleCloseModal = () => {
    setIsExportModalOpen(false);
    setSelectedModalUkuran(null);
  };

  // Status ketersediaan tombol aksi ekspor (Wajib pilih ukuran kertas)
  const isExportEnabled = Boolean(selectedModalUkuran);

  // Eksekusi aksi Unduh PDF secara instan ke perangkat lokal
  const handleUnduhAction = () => {
    if (!selectedModalUkuran) return;
    const { filename, pdfBytes } = buildDocument(selectedModalUkuran);
    unduhDokumenPdfLokal({ filename, data: pdfBytes });
  };

  // Eksekusi aksi WhatsApp secara instan dengan alur yang kompatibel desktop/mobile
  const handleWhatsAppAction = async () => {
    if (!selectedModalUkuran) return;
    const { filename, pdfBytes } = buildDocument(selectedModalUkuran);

    try {
      const pdfBlob = new Blob([pdfBytes as unknown as BlobPart], { type: "application/pdf" });
      const pdfFile = new File([pdfBlob], filename, { type: "application/pdf" });

      // Gunakan Web Share API jika browser mendukung berbagi berkas PDF langsung ke WhatsApp
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [pdfFile] })
      ) {
        // Lampirkan HANYA berkas PDF tanpa teks pesan apapun
        await navigator.share({
          files: [pdfFile],
        });
        return;
      }
    } catch (err: unknown) {
      // Jika pengguna membatalkan dialog share (AbortError), hentikan tanpa error
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
    }

    // Fallback jika Web Share API tidak didukung pada browser:
    // Buka aplikasi WhatsApp di mobile/tablet atau WhatsApp Web di desktop.
    if (isMobileOrTabletDevice()) {
      window.location.href = "whatsapp://send";
    } else if (typeof window.open === "function") {
      window.open("https://web.whatsapp.com", "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div className="space-y-6">
      {/* ─── ALERT / NOTIFIKASI STATE ────────────────────────────────────────── */}
      {/* ─── MODAL SUKSES ROLLING / REVISI FORMASI ──────────────────────────── */}
      <Modal
        isOpen={Boolean(successModalMessage)}
        onClose={() => setSuccessModalMessage(null)}
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        size="max-w-xs"
        className="text-center"
      >
        <div className="flex flex-col items-center justify-center p-0 space-y-3 animate-in fade-in zoom-in-95 duration-200">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-sm animate-in zoom-in-90 duration-200">
            <CheckCircle2 className="h-8 w-8 stroke-[2]" />
          </div>

          <div className="space-y-1">
            <h4
              id="formasi-success-title"
              className="text-base font-bold text-gray-900"
            >
              {successModalMessage}
            </h4>
          </div>

          <div className="pt-2 w-full">
            <Button
              id="btn-formasi-success-ok"
              type="button"
              variant="default"
              onClick={() => setSuccessModalMessage(null)}
              className="w-full text-xs h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-sm"
            >
              Oke
            </Button>
          </div>
        </div>
      </Modal>

      {/* ─── MODAL PILIHAN RW UNTUK ROLLING TUGAS ──────────────────────────── */}
      <Modal
        isOpen={isRwModalOpen}
        onClose={() => setIsRwModalOpen(false)}
        title="Pilih Wilayah RW"
        description="Pilih RW untuk membagi penugasan kader posyandu (10 kader per RW)."
        size="max-w-lg"
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        footer={
          <div className="flex justify-end items-center gap-2.5">
            <Button
              id="btn-kembali-pilih-rw"
              type="button"
              variant="outline"
              onClick={() => setIsRwModalOpen(false)}
              disabled={isFlipping || isPending}
            >
              Kembali
            </Button>
            <Button
              id="btn-buat-rolling-rw"
              type="button"
              variant="default"
              onClick={handleConfirmRollingWithRw}
              disabled={isFlipping || isPending || !selectedRw}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-sm"
            >
              Buat
            </Button>
          </div>
        }
      >
        <div className="flex flex-col space-y-4 pt-1">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
            {dynamicRwOptions.map((rw) => {
              const isSelected = selectedRw === rw;
              const count = getKaderCountByRw(rw);
              return (
                <button
                  key={rw}
                  type="button"
                  id={`btn-pilih-rw-${rw.toLowerCase().replace(/\s+/g, "")}`}
                  onClick={() => setSelectedRw(rw)}
                  className={cn(
                    "flex flex-col items-center justify-center p-3 rounded-2xl border text-center transition-all duration-200 cursor-pointer focus:outline-none",
                    isSelected
                      ? "border-emerald-500 bg-emerald-50 text-emerald-900 shadow-sm ring-2 ring-emerald-500/20"
                      : "border-gray-200 bg-white text-gray-700 hover:border-emerald-300 hover:bg-emerald-50/30"
                  )}
                >
                  <div
                    className={cn(
                      "w-7 h-7 rounded-full flex items-center justify-center mb-1.5 transition-colors",
                      isSelected
                        ? "bg-emerald-600 text-white"
                        : "bg-gray-100 text-gray-500"
                    )}
                  >
                    <MapPin className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-sm font-bold tracking-tight">{rw}</span>
                  <span className="text-[11px] text-gray-500 mt-1">
                    {count > 0 ? `${count} Kader` : "10 Kader"}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="bg-emerald-50/60 rounded-xl p-3 border border-emerald-100 flex items-center gap-2.5">
            <div className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
            <p className="text-xs text-emerald-800">
              Sistem akan membagi penugasan rolling khusus untuk data kader dari{" "}
              <strong className="font-bold text-emerald-950">{selectedRw}</strong>.
            </p>
          </div>
        </div>
      </Modal>

      {errorMessage && (
        <div className="flex items-center gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm animate-in fade-in duration-300">
          <AlertCircle className="h-5 w-5 shrink-0 text-red-600" />
          <p className="flex-1 font-medium">{errorMessage}</p>
          <button
            onClick={() => setErrorMessage(null)}
            className="text-red-500 hover:text-red-700 p-1 rounded-lg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {feedbackMessage && (
        <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm animate-in fade-in duration-300">
          <Check className="h-5 w-5 shrink-0 text-emerald-600" />
          <p className="flex-1 font-medium">{feedbackMessage}</p>
          <button
            onClick={() => setFeedbackMessage(null)}
            className="text-emerald-500 hover:text-emerald-700 p-1 rounded-lg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {warningMessage && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] sm:text-xs animate-in fade-in duration-300">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
          <p className="flex-1 font-medium leading-relaxed">{warningMessage}</p>
        </div>
      )}

      {/* ─── KONDISI 0: SKELETON LOADING SAAT DYNAMIC FETCHING ──────────────── */}
      {isLoading && (
        <div className="space-y-6" aria-busy="true" aria-label="Memuat jadwal rolling tugas">
          <div
            style={skeletonStaggerStyle(0)}
            className="skeleton-stagger flex items-center justify-between gap-3 bg-white p-3.5 sm:p-5 rounded-2xl border border-gray-100 shadow-sm"
          >
            <div className="flex items-center gap-2">
              <div className="h-5 w-48 rounded shimmer-soft" />
              <div className="h-5 w-24 rounded-full shimmer-soft" />
            </div>
            <div className="flex items-center gap-2">
              <div className="h-8 w-24 rounded-full shimmer-soft" />
              <div className="h-8 w-24 rounded-full shimmer-soft" />
            </div>
          </div>
          <OperationalCardSkeleton
            count={6}
            bodyRows={2}
            showFooter={true}
            baseDelayMs={45}
            gridClassName="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
          />
        </div>
      )}

      {/* ─── KONDISI 1: EMPTY STATE SEBELUM ROLLING (§3.14) ──────────────────── */}
      {!isLoading && !hasActiveFormation && !isFlipping && (
        <div
          style={revealStyle(30)}
          className="op-reveal flex flex-col items-center justify-center p-12 bg-white rounded-3xl border border-gray-100 shadow-sm text-center"
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 mb-5 border border-emerald-100 shadow-inner">
            <RefreshCw className="h-8 w-8 stroke-[1.5]" />
          </div>

          <h3 className="text-lg font-bold text-gray-900 mb-2">
            Jadwal Belum Dibentuk
          </h3>

          <p className="text-sm text-gray-600 max-w-md mb-8 leading-relaxed font-normal">
            {EMPTY_STATE_ROLLING_TEXT}
          </p>

          <Button
            id="btn-rolling-tugas-sekarang"
            onClick={() => setIsRwModalOpen(true)}
            disabled={isPending || isFlipping}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-8 py-3 rounded-full shadow-md shadow-emerald-200 hover:shadow-lg transition-all duration-300 flex items-center gap-2.5 cursor-pointer"
          >
            <RefreshCw
              className={`h-4 w-4 ${isFlipping || isPending ? "animate-spin" : ""}`}
            />
            Rolling
          </Button>
        </div>
      )}

      {/* ─── KONDISI 2: FLIPPING ANIMATION CONTAINER (1–2 Detik) (§3.1) ──────── */}
      {isFlipping && (
        <div className="flex flex-col items-center justify-center p-16 bg-white rounded-3xl border border-emerald-100 shadow-md text-center animate-in fade-in duration-500 min-h-[380px]">
          <div className="relative mb-6 perspective-1000">
            <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-emerald-600 text-white shadow-xl shadow-emerald-200 animate-spin duration-1000">
              <RefreshCw className="h-10 w-10 stroke-[2]" />
            </div>
          </div>

          <h4 className="text-lg font-bold text-gray-900 mb-1.5 animate-pulse">
            Memproses Rolling Tugas...
          </h4>
          <p className="text-xs text-gray-500 max-w-xs">
            Menghitung rotasi sekuensial (+1 langkah) untuk pemerataan kompetensi kader.
          </p>
        </div>
      )}

      {/* ─── KONDISI 3: TAMPILAN HASIL ROLLING / CARD VIEW (§3.8, §3.9, §3.10) ─── */}
      {!isLoading && hasActiveFormation && !isFlipping && (
        <div className="space-y-6">
          {/* Header Action Bar */}
          <div
            style={revealStyle(20)}
            className="op-reveal flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 bg-white p-3.5 sm:p-5 rounded-2xl border border-gray-100 shadow-sm"
          >
            <div className="flex items-center gap-2 flex-nowrap shrink-0 whitespace-nowrap">
              <h3 className="text-xs sm:text-base font-bold text-gray-900 shrink-0 whitespace-nowrap">
                Formasi Penugasan Kader Aktif
              </h3>
              <span className="text-[10px] sm:text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0 whitespace-nowrap">
                {mode === "edit" ? "Mode Revisi" : "Jadwal Resmi"}
              </span>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5 flex-nowrap shrink-0">
              {mode === "baca" ? (
                <>
                  {/* Tombol Ganti RW / Rolling Berikutnya (§3.1) */}
                  <Button
                    id="btn-rolling-ulang"
                    type="button"
                    onClick={() => setIsRwModalOpen(true)}
                    disabled={isPending || isFlipping}
                    variant="outline"
                    title="Ganti RW"
                    aria-label="Ganti RW"
                    className="h-8 w-8 sm:w-auto sm:px-3 rounded-full border-gray-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 text-xs font-semibold transition-all duration-300 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden sm:inline">Ganti RW</span>
                  </Button>

                  {/* Tombol Revisi Rolling (§3.6, §3.9, §3.10) */}
                  <Button
                    type="button"
                    onClick={handleEnterEditMode}
                    variant="outline"
                    title="Revisi Rolling"
                    aria-label="Revisi Rolling"
                    className="h-8 w-8 sm:w-auto sm:px-3 rounded-full border-amber-300 text-gray-900 hover:text-black hover:bg-amber-50 hover:border-amber-400 text-xs font-semibold transition-all duration-300 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5 shrink-0 text-gray-900" />
                    <span className="hidden sm:inline">Revisi Rolling</span>
                  </Button>

                  {/* Tombol Ekspor PDF Utama (Kontrol yang Disederhanakan) */}
                  <div
                    id="ekspor-pdf-rolling-wrapper"
                    data-testid="pemicu-ekspor-pdf-root"
                    className="inline-flex items-center shrink-0"
                  >
                    <Button
                      id="btn-ekspor-pdf-rolling"
                      type="button"
                      variant="default"
                      disabled={!hasActiveFormation || isPending || isFlipping}
                      onClick={() => setIsExportModalOpen(true)}
                      className="h-8 px-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer shrink-0"
                      data-testid="tombol-ekspor-pdf"
                      aria-haspopup="dialog"
                      aria-expanded={isExportModalOpen}
                    >
                      <FileDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Ekspor PDF</span>
                    </Button>
                  </div>
                </>
              ) : (
                /* Tombol Mode Edit */
                <>
                  <Button
                    onClick={handleCancelRevision}
                    disabled={isPending}
                    variant="outline"
                    className="h-8 rounded-full border-gray-200 text-gray-600 hover:bg-gray-100 text-xs px-3.5 shrink-0 cursor-pointer"
                  >
                    Batal
                  </Button>

                  <Button
                    onClick={handleSaveRevision}
                    disabled={isPending}
                    className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-full px-4 text-xs shadow-md shadow-emerald-200 transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {isPending ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                    ) : (
                      <Check className="h-3.5 w-3.5 shrink-0" />
                    )}
                    Simpan
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* ─── CARD VIEW PENUGASAN KADER (§3.8, §3.9, _Global/03.md §14, §16) ─ */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {mode === "baca"
              ? formasi.map((item, index) => {
                const badgeStyle = getBadgeStyleForTask(item.tugas);
                const kader = item.kader;
                const isCadangan = item.tugas === "Status Cadangan";

                return (
                  <div
                    key={item.id}
                    style={cardStaggerStyle(index, { baseDelayMs: 55, stepMs: 38, maxDelayMs: 260, batchSize: 12 })}
                    className={`op-reveal relative bg-white rounded-2xl border p-5 transition-[box-shadow,transform,border-color,background-color] duration-300 hover:shadow-md hover:-translate-y-0.5 group ${isCadangan
                      ? "border-amber-100 bg-amber-50/20"
                      : "border-gray-100 hover:border-emerald-200"
                      }`}
                  >
                    {/* Top Row: ID di pojok kiri atas (§14.1), Ikon Konteks (§3.9) */}
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-[11px] font-bold text-gray-400 tracking-wider bg-gray-50 border border-gray-100 px-2 py-0.5 rounded-lg">
                        Slot {index + 1}
                      </span>

                      <div className="flex items-center gap-1.5 p-1.5 rounded-xl bg-white border border-gray-100 shadow-sm">
                        {getContextIconForTask(item.tugas)}
                      </div>
                    </div>

                    {/* Field Nama: Tengah atas dengan font tebal (§14.1, §14.2) */}
                    <div className="mb-3">
                      <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                        Nama
                      </div>
                      <h4 className="text-base font-bold text-gray-900 mt-0.5 truncate">
                        {kader?.nama_kader || item.nama_kader_snapshot || "-"}
                      </h4>
                    </div>

                    {/* Field Tugas: Badge Contextual */}
                    <div className="pt-3 border-t border-gray-50 flex items-center justify-between">
                      <span
                        className={`text-xs font-semibold px-3 py-1 rounded-full border ${badgeStyle.bg} ${badgeStyle.text} ${badgeStyle.border}`}
                      >
                        {item.tugas}
                      </span>
                    </div>
                  </div>
                );
              })
              : /* MODE EDIT: Field Nama berubah menjadi Dropdown (§3.10) */
              draftFormasi.map((item, index) => {
                const badgeStyle = getBadgeStyleForTask(item.tugas);
                const isCadangan = item.tugas === "Status Cadangan";
                const isDropdownOpen = activeDropdownIndex === index;

                return (
                  <div
                    key={index}
                    style={cardStaggerStyle(index, { baseDelayMs: 55, stepMs: 38, maxDelayMs: 260, batchSize: 12 })}
                    className={`op-reveal relative bg-white rounded-2xl border p-5 shadow-sm transition-[box-shadow,border-color,background-color] duration-300 ${isCadangan
                      ? "border-amber-200 bg-amber-50/30"
                      : "border-emerald-200 bg-emerald-50/10"
                      } ${isDropdownOpen ? "z-30 ring-1 ring-emerald-300" : "z-10"}`}
                  >
                    {/* Top Row: ID di pojok kiri atas */}
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-lg">
                        Slot {index + 1}
                      </span>

                      <div className="flex items-center gap-1.5 p-1.5 rounded-xl bg-white border border-gray-100 shadow-sm">
                        {getContextIconForTask(item.tugas)}
                      </div>
                    </div>

                    {/* Mode Edit: Dropdown Pemilihan Nama Kader (§3.10) */}
                    <div className="mb-4">
                      <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                        Nama Kader
                      </label>

                      <div className="relative" data-dropdown-slot={index}>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveDropdownIndex(isDropdownOpen ? null : index)
                          }
                          className={`w-full text-left text-xs font-semibold bg-white border rounded-xl px-3 py-2.5 pr-8 focus:outline-none transition-all cursor-pointer shadow-sm flex items-center justify-between ${isDropdownOpen
                            ? "border-emerald-500 ring-2 ring-emerald-500/20"
                            : "border-gray-300 hover:border-gray-400"
                            }`}
                        >
                          <span
                            className={`truncate ${!item.kader_id
                              ? "text-gray-400 font-normal italic"
                              : "text-gray-900"
                              }`}
                          >
                            {(() => {
                              if (!item.kader_id) return "-- Kosongkan Slot --";
                              const kader = pilihanKader.find(
                                (k) => k.id === item.kader_id
                              );
                              if (kader) {
                                return `${kader.nama_kader}${kader.isRekomendasiCadangan
                                  ? " - Rekomendasi Cadangan"
                                  : kader.isLuarJadwal
                                    ? " - Luar Jadwal"
                                    : ""
                                  }`;
                              }
                              return (
                                item.nama_kader ||
                                (item as { nama_kader_snapshot?: string }).nama_kader_snapshot ||
                                "-"
                              );
                            })()}
                          </span>
                          <ChevronDown
                            className={`h-4 w-4 text-gray-400 transition-transform duration-200 shrink-0 absolute right-2.5 top-3 pointer-events-none ${isDropdownOpen
                              ? "rotate-180 text-emerald-600"
                              : ""
                              }`}
                          />
                        </button>

                        {/* Popover Menu Dropdown Pilihan Kader dengan Outline Icons */}
                        {isDropdownOpen && (
                          <div className="absolute left-0 right-0 bottom-full mb-1.5 bg-white border border-gray-200 rounded-xl shadow-xl max-h-60 overflow-y-auto p-1.5 z-50 animate-in fade-in slide-in-from-bottom-1 duration-150 space-y-1.5">
                            {/* Opsi Kosongkan */}
                            <button
                              type="button"
                              onClick={() => {
                                handleDropdownChange(index, "");
                                setActiveDropdownIndex(null);
                              }}
                              className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-between cursor-pointer ${!item.kader_id
                                ? "bg-gray-100 text-gray-900 font-semibold"
                                : "text-gray-500 hover:bg-gray-50 hover:text-gray-700"
                                }`}
                            >
                              <span className="flex items-center gap-2">
                                <span className="p-1 rounded-md bg-gray-100 text-gray-400 border border-gray-200/60">
                                  <X className="h-3 w-3" />
                                </span>
                                <span>-- Kosongkan Slot --</span>
                              </span>
                              {!item.kader_id && (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              )}
                            </button>

                            {/* Grup 1: Kader Cadangan Rekomendasi (§3.10) */}
                            {pilihanKader.some((k) => k.isRekomendasiCadangan) && (
                              <div>
                                <div className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold text-amber-700 bg-amber-50/70 border border-amber-100/60 rounded-lg mb-1">
                                  <span className="p-0.5 rounded bg-white/80 text-amber-600 border border-amber-200/50">
                                    <Star className="h-3 w-3 stroke-[2]" />
                                  </span>
                                  <span>Rekomendasi Cadangan</span>
                                </div>
                                <div className="space-y-0.5">
                                  {pilihanKader
                                    .filter((k) => k.isRekomendasiCadangan)
                                    .map((k) => {
                                      const isSelected = item.kader_id === k.id;
                                      return (
                                        <button
                                          key={k.id}
                                          type="button"
                                          onClick={() => {
                                            handleDropdownChange(index, String(k.id));
                                            setActiveDropdownIndex(null);
                                          }}
                                          className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors flex items-center justify-between cursor-pointer ${isSelected
                                            ? "bg-amber-50 text-amber-900 font-semibold border border-amber-200/70"
                                            : "text-gray-800 hover:bg-gray-50 hover:text-gray-900"
                                            }`}
                                        >
                                          <div className="truncate pr-2">
                                            <span className="font-semibold text-gray-900">
                                              {k.nama_kader}
                                            </span>{" "}
                                            <span className="text-[10px] text-amber-700 bg-amber-100/80 px-1.5 py-0.5 rounded-md font-semibold ml-1">
                                              Rekomendasi Cadangan
                                            </span>
                                          </div>
                                          {isSelected && (
                                            <Check className="h-3.5 w-3.5 text-amber-600 shrink-0 ml-2" />
                                          )}
                                        </button>
                                      );
                                    })}
                                </div>
                              </div>
                            )}

                            {/* Grup 2: Kader Aktif Lain di Luar Jadwal (§3.6) */}
                            {pilihanKader.some((k) => !k.isRekomendasiCadangan) && (
                              <div>
                                <div className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold text-gray-700 bg-gray-50 border border-gray-100 rounded-lg mb-1">
                                  <span className="p-0.5 rounded bg-white text-gray-500 border border-gray-200/50">
                                    <ClipboardList className="h-3 w-3 stroke-[2]" />
                                  </span>
                                  <span>Kader Aktif / Luar Jadwal</span>
                                </div>
                                <div className="space-y-0.5">
                                  {pilihanKader
                                    .filter((k) => !k.isRekomendasiCadangan)
                                    .map((k) => {
                                      const isSelected = item.kader_id === k.id;
                                      return (
                                        <button
                                          key={k.id}
                                          type="button"
                                          onClick={() => {
                                            handleDropdownChange(index, String(k.id));
                                            setActiveDropdownIndex(null);
                                          }}
                                          className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors flex items-center justify-between cursor-pointer ${isSelected
                                            ? "bg-emerald-50 text-emerald-900 font-semibold border border-emerald-200/70"
                                            : "text-gray-800 hover:bg-gray-50 hover:text-gray-900"
                                            }`}
                                        >
                                          <div className="truncate pr-2">
                                            <span className="font-semibold text-gray-900">
                                              {k.nama_kader}
                                            </span>
                                            {k.isLuarJadwal && (
                                              <span className="text-[10px] text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded-md font-medium ml-1">
                                                Luar Jadwal
                                              </span>
                                            )}
                                          </div>
                                          {isSelected && (
                                            <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 ml-2" />
                                          )}
                                        </button>
                                      );
                                    })}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Badge Tugas */}
                    <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                      <span
                        className={`text-xs font-semibold px-3 py-1 rounded-full border ${badgeStyle.bg} ${badgeStyle.text} ${badgeStyle.border}`}
                      >
                        {item.tugas}
                      </span>

                      <span className="text-[11px] text-amber-600 font-semibold flex items-center gap-1">
                        <Edit3 className="h-3 w-3" />
                        Dapat Diganti
                      </span>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* ─── SECTION ARSIP FORMASI PENUGASAN (SELALU TAMPIL) ─────────────────── */}
      <ArsipPenugasanSection
        initialData={initialArsip}
        refreshKey={arsipRefreshKey}
      />

      {/* ─── MODAL POP-UP CARD EKSPOR PDF DENGAN BACKDROP BLUR ─── */}
      <Modal
        isOpen={Boolean(isMounted && isExportModalOpen)}
        onClose={handleCloseModal}
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        size="max-w-lg"
        title={
          <div>
            <h3 id="modal-ekspor-title" className="text-base sm:text-lg font-bold text-foreground">
              Ekspor Dokumen PDF
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5 font-normal">
              Daftar Pembagian Tugas Kader
            </p>
          </div>
        }
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 w-full">
            <Button
              type="button"
              variant="outline"
              onClick={handleCloseModal}
              className="w-full sm:w-auto flex items-center justify-center gap-1.5 border-input text-foreground hover:bg-muted font-medium text-xs sm:text-sm cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Kembali</span>
            </Button>

            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              <Button
                type="button"
                disabled={!isExportEnabled}
                onClick={handleWhatsAppAction}
                className={cn(
                  "flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold shadow-xs transition-all",
                  "bg-[#25D366] hover:bg-[#20ba59] text-white",
                  !isExportEnabled ? "opacity-40 cursor-not-allowed pointer-events-none" : "cursor-pointer"
                )}
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>WhatsApp</span>
              </Button>
              <Button
                type="button"
                disabled={!isExportEnabled}
                onClick={handleUnduhAction}
                className={cn(
                  "flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold shadow-xs transition-all",
                  "bg-emerald-600 hover:bg-emerald-700 text-white",
                  !isExportEnabled ? "opacity-40 cursor-not-allowed pointer-events-none" : "cursor-pointer"
                )}
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Unduh PDF</span>
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-5 py-1">
          {/* Langkah 1: Pilihan Ukuran Kertas */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs sm:text-sm font-semibold text-foreground flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold dark:bg-emerald-950 dark:text-emerald-300">
                  1
                </span>
                <span>Pilih Ukuran Kertas</span>
              </label>
              {selectedModalUkuran && (
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  Terpilih: {selectedModalUkuran}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {MODAL_UKURAN_OPTIONS.map((ukuran) => {
                const isSelected = selectedModalUkuran === ukuran;
                return (
                  <button
                    key={ukuran}
                    type="button"
                    role="checkbox"
                    aria-checked={isSelected}
                    onClick={() => handleToggleUkuran(ukuran)}
                    className={cn(
                      "inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold transition-all duration-200 cursor-pointer select-none",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1",
                      isSelected
                        ? "bg-emerald-600 text-white border border-emerald-600 shadow-xs hover:bg-emerald-700 active:scale-95"
                        : "bg-slate-100 text-slate-700 border border-slate-200/90 hover:bg-slate-200/80 hover:text-slate-900 active:scale-95 dark:bg-muted dark:text-slate-200 dark:border-border"
                    )}
                  >
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 stroke-[2.5] shrink-0" aria-hidden="true" />
                    )}
                    <span>{ukuran}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
