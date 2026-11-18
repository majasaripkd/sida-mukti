"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Calendar, FileText, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export interface ModalPengingatSkriningK3Props {
  isOpen: boolean;
  onClose: () => void;
  warga: {
    nama: string;
    nik: string;
    sasaran: string;
    pendingForms: string[];
    pendingForm: string | null;
    canOpenForm?: boolean;
    antreanId?: string | null;
  } | null;
  onLanjutkanSkrining?: (antreanId: string) => void;
}

function formatFormChecklistLabel(formName: string): string {
  if (formName === "Form Kesehatan Jiwa") return "Sasaran belum melakukan Skrining Kesehatan Jiwa";
  if (formName === "Form SKILAS") return "Skrining SKILAS";
  if (formName === "Form AKS") return "Skrining AKS";
  return formName;
}

/**
 * §13.1, §13.2, §13.3 — Mekanisme UI Pengingat Kewajiban Skrining Tahunan Meja Kluster 3
 *
 * Ditampilkan ketika kader menekan tombol "Skrining" pada Riwayat Skrining
 * dan backend mendeteksi kewajiban skrining tahunan belum tuntas,
 * namun antrean warga terkait tidak berstatus Dipanggil atau Sedang Diperiksa.
 *
 * Pengingat ini berfungsi sebagai kontrol notifikasi pada kunjungan saat ini
 * maupun kunjungan berikutnya tanpa mengubah aturan persistence atau eligibility backend.
 */
export function ModalPengingatSkrining({
  isOpen,
  onClose,
  warga,
  onLanjutkanSkrining,
}: ModalPengingatSkriningK3Props) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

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

  const formsList =
    warga.pendingForms && warga.pendingForms.length > 0
      ? warga.pendingForms
      : [warga.pendingForm || "Form Kesehatan Jiwa"];

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-pengingat-k3-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-gray-200 transition-all sm:p-7">
        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          aria-label="Tutup modal"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Header with Warning Icon */}
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200">
            <AlertCircle className="h-6 w-6" />
          </div>
          <div className="space-y-1 pr-6">
            <h3
              id="modal-pengingat-k3-title"
              className="text-lg font-semibold text-gray-900"
            >
              Pengingat Kewajiban Skrining Tahunan
            </h3>
            <p className="text-xs text-gray-500">
              Meja Kluster 3 — Kontrol Skrining & Pengingat Kunjungan
            </p>
          </div>
        </div>

        {/* Info Card */}
        <div className="mt-5 space-y-4 rounded-xl border border-amber-200 bg-amber-50/50 p-4 text-sm">
          <div className="flex items-center justify-between border-b border-amber-200/60 pb-3">
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 text-amber-700" />
              <span className="font-semibold text-gray-900">{warga.nama}</span>
            </div>
            <Badge variant="warning" className="text-[11px] font-semibold">
              Kewajiban Belum Tuntas
            </Badge>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs text-gray-600">
            <div>
              <span className="text-gray-500">NIK:</span>{" "}
              <span className="font-mono font-medium text-gray-900">{warga.nik}</span>
            </div>
            <div>
              <span className="text-gray-500">Sasaran:</span>{" "}
              <span className="font-medium text-gray-900">{warga.sasaran}</span>
            </div>
          </div>

          <div className="rounded-lg bg-white p-3 border border-amber-100 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
              <FileText className="h-4 w-4 text-amber-600" />
              Daftar Form Skrining Wajib Belum Terpenuhi:
            </div>
            <ul className="space-y-1.5 pl-6">
              {formsList.map((form) => (
                <li key={form} className="text-sm font-semibold text-gray-900 list-disc">
                  {formatFormChecklistLabel(form)}
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-gray-500 pl-6">
              Frekuensi wajib: 1 kali per tahun kalender berjalan (1 Januari–31 Desember).
            </p>
          </div>
        </div>

        {/* Notification Description */}
        <div className="mt-4 space-y-2 text-xs text-gray-600">
          <div className="flex items-start gap-2">
            <Calendar className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            <p>
              Warga ini belum menyelesaikan seluruh kewajiban skrining tahunan di atas pada tahun berjalan.
              Sesuai aturan sistem, pembukaan form skrining susulan secara langsung hanya diizinkan apabila antrean warga berstatus{" "}
              <strong className="text-gray-900 font-semibold">Dipanggil</strong> atau{" "}
              <strong className="text-gray-900 font-semibold">Sedang Diperiksa</strong>.
            </p>
          </div>
          <p className="text-gray-500 italic pl-6">
            Catatan: Tombol “Skrining” dan pengingat ini akan tetap muncul selama kewajiban belum tuntas pada riwayat database.
          </p>
        </div>

        {/* Action Button */}
        <div className="mt-6 flex justify-end gap-2.5">
          {warga.canOpenForm && warga.antreanId ? (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                className="text-xs"
              >
                Tutup
              </Button>
              <Button
                type="button"
                onClick={() => {
                  if (onLanjutkanSkrining && warga.antreanId) {
                    onLanjutkanSkrining(warga.antreanId);
                  }
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-5 shadow-sm"
              >
                Lakukan Skrining Sekarang
              </Button>
            </>
          ) : (
            <Button
              type="button"
              onClick={onClose}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-5 shadow-sm"
            >
              Saya Mengerti
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
