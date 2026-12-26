"use client";

import React, { useState } from "react";
import { flushSync } from "react-dom";
import {
  Printer,
  ArrowRight,
  Ticket,
  Calendar,
  Clock,
  User,
  Activity,
  HeartPulse,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { confirmQueueReceiptAction } from "@/server/actions";
import { getFriendlyErrorMessage } from "@/lib/fetch-client";
import { usePetugasAktifOptional } from "@/components/petugas-aktif-provider";
import { PETUGAS_REQUIRED_CODE } from "@/lib/petugas-format";

export interface StrukAntreanData {
  nama: string;
  tempatPosyandu?: string;
  hari: string;
  tanggal: string;
  waktu: string;
  nomorAntrean: string;
  statusUsia?: string | null;
  statusMedis?: string | null;
  sasaranIndividu?: string | null;
  category: "KLUSTER_2" | "KLUSTER_3";
  allocationId?: string;
  wargaId?: number;
  idempotencyKey?: string;
}

interface StrukAntreanModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: StrukAntreanData | null;
  mode?: "pendaftaran" | "cetak_ulang";
  closeOnBackdropClick?: boolean;
  onSuccess?: (confirmed: {
    nomorAntrean: string;
    category: "KLUSTER_2" | "KLUSTER_3";
    residentName: string;
    action: "cetak" | "tanpa_cetak";
  }) => void;
}

/**
 * Pop-up Struk Antrean
 *
 * Source:
 * - _Spesifik/Pendaftaran_Pendaftaran.md:
 *   - §11.2 Pop-up Struk Antrean (7 Field Wajib):
 *     1. Nama
 *     2. Tempat Posyandu ("Posyandu Sida Mukti")
 *     3. Hari
 *     4. Tanggal
 *     5. Waktu
 *     6. Nomor Antrean (Format A-xxx untuk K2, B-xxx untuk K3)
 *     7. Status Usia dan/atau Status Medis
 *     Dua tombol: “Cetak Struk” & “Lanjutkan Tanpa Cetak Struk”
 *   - §12.1 Persistence Antrean (status Menunggu)
 *   - §12.2 Routing Kluster (Meja Kluster 2 atau Meja Kluster 3)
 *   - §13.1 Lanjut Tanpa Cetak
 *   - §13.2 Printing Bukan Dependency Persistence
 *   - §13.3 Cetak Ulang
 * - _Global/03.md: §8.3 Standarisasi Terminologi Field, §18.1 Modal, §18.5 Loading Spinner
 * - _Global/04.md: §8.1 Prefix Nomor Antrean, §9.1 Status Menunggu, §24.3 Pembuatan Antrean
 */
export function StrukAntreanModal({
  isOpen,
  onClose,
  data,
  mode = "pendaftaran",
  closeOnBackdropClick = mode === "cetak_ulang" ? false : true,
  onSuccess,
}: Readonly<StrukAntreanModalProps>) {
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [activeAction, setActiveAction] = useState<"cetak" | "tanpa_cetak" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmedReceiptNumber, setConfirmedReceiptNumber] = useState<string | null>(null);
  const petugasCtx = usePetugasAktifOptional();

  React.useEffect(() => {
    if (!isOpen) {
      setConfirmedReceiptNumber(null);
    }
  }, [isOpen]);

  if (!data) return null;

  const displayNomorAntrean = confirmedReceiptNumber ?? data.nomorAntrean;

  const tempatPosyandu =
    data.tempatPosyandu === "Posyandu Prima Sida Mukti"
      ? "Posyandu Sida Mukti"
      : (data.tempatPosyandu ?? "Posyandu Sida Mukti");
  const clusterLabel =
    data.category === "KLUSTER_2" ? "Meja Kluster 2" : "Meja Kluster 3";
  const clusterColor =
    data.category === "KLUSTER_2"
      ? "bg-blue-50 text-blue-700 border-blue-200"
      : "bg-purple-50 text-purple-700 border-purple-200";

  // Trigger browser print
  const executePrint = () => {
    try {
      window.print();
    } catch (err) {
      console.warn("Print dialog could not be invoked:", err);
    }
  };

  // Handler Tombol “Cetak Struk” (§11.2, §12.1, §13.2)
  const handleCetakStruk = async () => {
    setIsSubmitting(true);
    setActiveAction("cetak");
    setErrorMessage(null);

    try {
      let finalReceiptNumber = data.nomorAntrean;

      if (mode === "pendaftaran") {
        if (!data.allocationId && !data.wargaId) {
          throw new Error("Data pendaftaran antrean tidak valid.");
        }

        // 1. Ambil nomor antrean dari mesin secara atomik & persist data antrean ke backend (§12.1, §13.2)
        const result = await confirmQueueReceiptAction({
          allocationId: data.allocationId || undefined,
          wargaId: data.wargaId,
          idempotencyKey: data.idempotencyKey,
        });

        if (!result.success || !result.data) {
          if (result.code === PETUGAS_REQUIRED_CODE) {
            petugasCtx?.openModal();
          }
          throw new Error(result.error ?? "Gagal menyimpan pendaftaran antrean.");
        }

        finalReceiptNumber = result.data.receiptNumber;
        flushSync(() => {
          setConfirmedReceiptNumber(finalReceiptNumber);
        });
      }

      // 2. Cetak struk (§13.2: Printing bukan dependency persistence)
      // Antrean sudah berhasil dipersist, sehingga kegagalan print tidak membatalkan penyimpanan
      executePrint();

      if (onSuccess) {
        onSuccess({
          nomorAntrean: finalReceiptNumber,
          category: data.category,
          residentName: data.nama,
          action: "cetak",
        });
      }

      onClose();
    } catch (err) {
      console.error("Error confirming queue receipt:", err);
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat memproses antrean.",
          "StrukAntreanModal.handleCetakStruk",
        ),
      );
    } finally {
      setIsSubmitting(false);
      setActiveAction(null);
    }
  };

  // Handler Tombol “Lanjutkan Tanpa Cetak Struk” (§11.2, §12.1, §13.1)
  const handleLanjutTanpaCetak = async () => {
    if (mode === "cetak_ulang") {
      onClose();
      return;
    }

    setIsSubmitting(true);
    setActiveAction("tanpa_cetak");
    setErrorMessage(null);

    try {
      let finalReceiptNumber = data.nomorAntrean;

      if (!data.allocationId && !data.wargaId) {
        throw new Error("Data pendaftaran antrean tidak valid.");
      }

      // Ambil nomor antrean dari mesin secara atomik & persist data antrean tanpa cetak fisik (§12.1, §13.1)
      const result = await confirmQueueReceiptAction({
        allocationId: data.allocationId || undefined,
        wargaId: data.wargaId,
        idempotencyKey: data.idempotencyKey,
      });

      if (!result.success || !result.data) {
        if (result.code === PETUGAS_REQUIRED_CODE) {
          petugasCtx?.openModal();
        }
        throw new Error(result.error ?? "Gagal menyimpan pendaftaran antrean.");
      }

      finalReceiptNumber = result.data.receiptNumber;

      if (onSuccess) {
        onSuccess({
          nomorAntrean: finalReceiptNumber,
          category: data.category,
          residentName: data.nama,
          action: "tanpa_cetak",
        });
      }

      onClose();
    } catch (err) {
      console.error("Error confirming queue without printing:", err);
      setErrorMessage(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat menyimpan antrean.",
          "StrukAntreanModal.handleLanjutTanpaCetak",
        ),
      );
    } finally {
      setIsSubmitting(false);
      setActiveAction(null);
    }
  };

  return (
    <>
      {/* Print CSS: Isolasi struk agar tercetak rapi layaknya thermal slip */}
      <style jsx global>{`
        @page {
          size: auto;
          margin: 0;
        }
        @media print {
          @page {
            size: auto;
            margin: 0;
          }
          body {
            margin: 0 !important;
            padding: 0 !important;
          }
          body * {
            visibility: hidden !important;
          }
          #struk-antrean-printable,
          #struk-antrean-printable * {
            visibility: visible !important;
          }
          #struk-antrean-printable {
            position: fixed !important;
            left: 50% !important;
            top: 20px !important;
            transform: translateX(-50%) !important;
            width: 80mm !important;
            max-width: 100% !important;
            margin: 0 auto !important;
            padding: 16px !important;
            border: 1px dashed #4b5563 !important;
            background: #ffffff !important;
            color: #111827 !important;
            box-shadow: none !important;
            font-family: monospace !important;
          }
        }
      `}</style>

      <Modal
        isOpen={isOpen}
        onClose={onClose}
        size="md"
        className={mode === "pendaftaran" ? "sm:max-w-[540px]" : undefined}
        hideCloseButton={true}
        closeOnBackdropClick={closeOnBackdropClick}
        closeOnEsc={false}
        title={
          <div className="flex items-center gap-2 sm:gap-2.5 text-gray-900 font-bold min-w-0">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-green-50 text-green-600 border border-green-200">
              <Ticket className="h-4 w-4 sm:h-5 sm:w-5 stroke-[2]" />
            </div>
            <span className="text-sm sm:text-base md:text-lg whitespace-nowrap tracking-tight">
              {mode === "cetak_ulang" ? "Cetak Ulang Struk Antrean" : "Struk Antrean Warga"}
            </span>
          </div>
        }
        description={
          <span>
            {mode === "cetak_ulang"
              ? "Informasi struk antrean warga untuk dicetak kembali."
              : "Struk antrean berhasil dibuat. Silakan pilih untuk mencetak struk fisik atau melanjutkan tanpa cetak."}
          </span>
        }
        footer={
          /* Action Buttons (§11.2, §13.1, §13.2, §13.3) */
          <div
            className={
              mode === "pendaftaran"
                ? "flex flex-col sm:flex-row items-center justify-end gap-2 sm:gap-2.5"
                : "flex items-center justify-end gap-2 sm:gap-2.5"
            }
          >
            {mode === "pendaftaran" ? (
              <>
                {/* Tombol “Batal” (Pengganti tombol X / pembatalan modal) */}
                <Button
                  id="btn-batal-struk"
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                  onClick={onClose}
                  className="w-full sm:w-auto text-xs font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-100 border-gray-200 rounded-xl px-4 py-2.5 flex items-center justify-center transition-all duration-200 ease-in-out active:scale-[0.98] order-3 sm:order-1"
                >
                  <span>Batal</span>
                </Button>

                {/* Tombol “Lanjutkan Tanpa Cetak Struk” (§11.2, §13.1) */}
                <Button
                  id="btn-lanjut-tanpa-cetak"
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                  isLoading={isSubmitting && activeAction === "tanpa_cetak"}
                  loadingLabel="Lanjutkan Tanpa Cetak Struk"
                  onClick={handleLanjutTanpaCetak}
                  className="w-full sm:w-auto text-xs font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-50 border-gray-200 rounded-xl px-4 py-2.5 flex items-center justify-center gap-1.5 transition-all duration-200 ease-in-out active:scale-[0.98] order-2 sm:order-2"
                >
                  {!(isSubmitting && activeAction === "tanpa_cetak") && (
                    <ArrowRight className="h-4 w-4" />
                  )}
                  <span>Lanjutkan Tanpa Cetak Struk</span>
                </Button>

                {/* Tombol “Cetak Struk” (§11.2, §12.1) */}
                <Button
                  id="btn-cetak-struk"
                  type="button"
                  disabled={isSubmitting}
                  isLoading={isSubmitting && activeAction === "cetak"}
                  loadingLabel="Cetak Struk"
                  onClick={handleCetakStruk}
                  className="w-full sm:w-auto bg-green-600 hover:bg-green-700 text-white font-medium text-xs px-5 py-2.5 rounded-xl flex items-center justify-center gap-1.5 shadow-xs transition-all duration-200 ease-in-out active:scale-[0.98] order-1 sm:order-3"
                >
                  {!(isSubmitting && activeAction === "cetak") && (
                    <Printer className="h-4 w-4" />
                  )}
                  <span>Cetak Struk</span>
                </Button>
              </>
            ) : (
              <>
                {/* Mode Cetak Ulang (§13.3): Tombol “Tutup” & “Cetak Ulang Struk” */}
                <Button
                  id="btn-tutup-struk"
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  className="w-auto text-xs font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-100 border-gray-200 rounded-xl px-4 py-2.5 sm:px-5 sm:py-2.5 flex items-center justify-center transition-all duration-200 ease-in-out active:scale-[0.98]"
                >
                  <span>Tutup</span>
                </Button>

                <Button
                  id="btn-cetak-ulang-struk"
                  type="button"
                  onClick={handleCetakStruk}
                  className="w-auto bg-green-600 hover:bg-green-700 text-white font-medium text-xs px-4 py-2.5 sm:px-5 sm:py-2.5 rounded-xl flex items-center justify-center gap-1.5 shadow-xs transition-all duration-200 ease-in-out active:scale-[0.98]"
                >
                  <Printer className="h-4 w-4" />
                  <span>Cetak Ulang Struk</span>
                </Button>
              </>
            )}
          </div>
        }
      >
        <div className="flex flex-col gap-4 py-1">
          {/* Error message alert */}
          {errorMessage && (
            <div className="p-3 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-medium">
              {errorMessage}
            </div>
          )}

          {/* Area Kartu Struk Thermal (Printable) */}
          <div
            id="struk-antrean-printable"
            className="rounded-2xl border-2 border-dashed border-gray-200 bg-white p-5 shadow-xs flex flex-col items-center text-center space-y-4"
          >
            {/* Header Struk: 2. Tempat Posyandu (§11.2) */}
            <div className="space-y-1 w-full border-b border-dashed border-gray-200 pb-3 text-center">
              <p className="text-xs font-bold text-gray-800 tracking-wider uppercase">
                {tempatPosyandu}
              </p>
              <p className="text-[11px] text-gray-500 font-medium">
                Pemeriksaan Kesehatan Posyandu Siklus Hidup
              </p>
            </div>

            {/* Nomor Antrean Utama: 6. Nomor Antrean (§11.2, §11.3) */}
            <div className="py-2 w-full flex flex-col items-center">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                Nomor Antrean
              </span>
              <div className="my-1.5 inline-block px-6 py-2 rounded-2xl bg-gray-50 border border-gray-200 shadow-inner">
                <span className="font-mono text-4xl font-extrabold tracking-tight text-gray-900">
                  {displayNomorAntrean}
                </span>
              </div>
              {/* Routing Kluster Tujuan (§12.2) */}
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border mt-1 ${clusterColor}`}
              >
                <span>Tujuan: {clusterLabel}</span>
              </div>
            </div>

            {/* Rincian Struk: 1. Nama, 3. Hari, 4. Tanggal, 5. Waktu, 7. Status Usia / Status Medis */}
            <div className="w-full border-t border-dashed border-gray-200 pt-3 space-y-2 text-left text-xs">
              {/* 1. Nama (§11.2) */}
              <div className="flex items-center justify-between border-b border-gray-100 pb-1.5">
                <span className="inline-flex items-center gap-1.5 text-gray-500 font-medium">
                  <User className="h-3.5 w-3.5 text-gray-400" />
                  Nama
                </span>
                <span className="font-bold text-gray-900 text-right">{data.nama}</span>
              </div>

              {/* 3. Hari & 4. Tanggal (§11.2) */}
              <div className="flex items-center justify-between border-b border-gray-100 pb-1.5">
                <span className="inline-flex items-center gap-1.5 text-gray-500 font-medium">
                  <Calendar className="h-3.5 w-3.5 text-gray-400" />
                  Hari, Tanggal
                </span>
                <span className="font-semibold text-gray-800 text-right">
                  {data.hari}, {data.tanggal}
                </span>
              </div>

              {/* 5. Waktu (§11.2) */}
              <div className="flex items-center justify-between border-b border-gray-100 pb-1.5">
                <span className="inline-flex items-center gap-1.5 text-gray-500 font-medium">
                  <Clock className="h-3.5 w-3.5 text-gray-400" />
                  Waktu Daftar
                </span>
                <span className="font-semibold text-gray-800 text-right">{data.waktu}</span>
              </div>

              {/* 7. Status Usia dan/atau Status Medis (§11.2) */}
              <div className="flex items-center justify-between border-b border-gray-100 pb-1.5">
                <span className="inline-flex items-center gap-1.5 text-gray-500 font-medium">
                  <Activity className="h-3.5 w-3.5 text-gray-400" />
                  Status Usia
                </span>
                <span className="font-semibold text-gray-800 text-right">
                  {data.statusUsia ?? "-"}
                </span>
              </div>

              <div className="flex items-center justify-between pb-1">
                <span className="inline-flex items-center gap-1.5 text-gray-500 font-medium">
                  <HeartPulse className="h-3.5 w-3.5 text-gray-400" />
                  Status Medis
                </span>
                <span className="font-semibold text-gray-800 text-right">
                  {data.statusMedis ? (
                    <span className="text-green-700 font-bold">{data.statusMedis}</span>
                  ) : (
                    "Tidak ada"
                  )}
                </span>
              </div>
            </div>

            {/* Footer Struk */}
            <div className="w-full border-t border-dashed border-gray-200 pt-3 text-center">
              <p className="text-[11px] text-gray-500 italic">
                Harap menunggu di ruang tunggu sampai nomor antrean Anda dipanggil.
              </p>
            </div>
          </div>

          {/* Feedback decoupled message */}
          {mode === "pendaftaran" && (
            <p className="text-[11px] text-gray-500 text-center">
              Pilihan pencetakan tidak mempengaruhi penyimpanan antrean. Data akan tetap tersimpan
              di sistem.
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}
