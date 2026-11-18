"use client";

import React from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";

const NAMA_BULAN_MAP: Record<string, string> = {
  "1": "Januari",
  "2": "Februari",
  "3": "Maret",
  "4": "April",
  "5": "Mei",
  "6": "Juni",
  "7": "Juli",
  "8": "Agustus",
  "9": "September",
  "10": "Oktober",
  "11": "November",
  "12": "Desember",
};

export interface ModalSnapshotBelumTersediaProps {
  isOpen: boolean;
  onClose: () => void;
  onBentukSnapshot: () => Promise<void> | void;
  isCreatingSnapshot: boolean;
  bulan: string | number;
  tahun: number;
  rw?: string;
  errorMessage?: string | null;
}

/**
 * Modal penanganan khusus saat data snapshot bulanan periode lampau belum tersedia.
 * Menampilkan pesan utama "Data belum tersedia" dan tombol aksi "Bentuk snapshot periode ini".
 */
export function ModalSnapshotBelumTersedia({
  isOpen,
  onClose,
  onBentukSnapshot,
  isCreatingSnapshot,
  bulan,
  tahun,
  rw = "SEMUA",
  errorMessage,
}: ModalSnapshotBelumTersediaProps) {
  const bulanStr = String(bulan);
  const namaBulan =
    NAMA_BULAN_MAP[bulanStr] ||
    (bulanStr === "all" ? "Tahunan" : `Bulan ${bulanStr}`);
  const labelRw =
    rw === "SEMUA" || rw === "SEMUA RW" ? "Semua RW" : `RW ${rw}`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={isCreatingSnapshot ? () => { } : onClose}
      title={
        <div className="flex items-center gap-2.5 text-amber-900">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 border border-amber-200">
            <AlertCircle className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-gray-900 leading-tight">
              Data belum tersedia
            </h2>
            <p className="text-xs text-gray-500 font-normal mt-0.5">
              Snapshot sasaran periode belum terbentuk
            </p>
          </div>
        </div>
      }
      className="max-w-md"
    >
      <div className="space-y-5 text-xs">
        <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-2.5">
          <p className="text-sm font-semibold text-gray-900">
            Periode {namaBulan} {tahun} ({labelRw})
          </p>
          <p className="text-xs text-gray-700 leading-relaxed">
            Data snapshot sasaran untuk periode <strong>{namaBulan} {tahun}</strong> belum tersedia di dalam sistem.
          </p>
          <p className="text-xs text-gray-700 leading-relaxed">
            Engine laporan tidak dapat menggunakan data master warga saat ini sebagai pengganti periode lampau demi menjaga integritas data historis. Bentuk snapshot sekarang agar laporan dapat dihitung dan diunduh secara akurat.
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex flex-col gap-1 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 animate-in fade-in"
          >
            <p className="font-semibold text-red-800">Gagal Membentuk Snapshot</p>
            <p className="text-red-600 leading-relaxed">{errorMessage}</p>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-gray-100 pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={isCreatingSnapshot}
            className="text-gray-600"
          >
            Batal
          </Button>

          <Button
            type="button"
            size="sm"
            id="btn-modal-bentuk-snapshot"
            data-testid="btn-modal-bentuk-snapshot"
            onClick={onBentukSnapshot}
            disabled={isCreatingSnapshot}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs h-9 px-4 flex items-center gap-1.5 shadow-sm"
          >
            {isCreatingSnapshot ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Membentuk snapshot...</span>
              </>
            ) : (
              <span>Bentuk snapshot periode ini</span>
            )}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
