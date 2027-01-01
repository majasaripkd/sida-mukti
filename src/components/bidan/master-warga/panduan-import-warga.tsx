"use client";

import React, { useState } from "react";
import {
  BookOpen,
  HelpCircle,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Calendar,
  CreditCard,
  Users,
  Phone,
  MapPin,
  Copy,
  ChevronDown,
  ChevronUp,
  Layers,
  AlertCircle,
  Check,
  Heart,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface PanduanImportWargaProps {
  hasFileSelected?: boolean;
  defaultOpen?: boolean;
  className?: string;
}

export function PanduanImportWarga({
  hasFileSelected = false,
  defaultOpen = false,
  className,
}: PanduanImportWargaProps) {
  // State accordion: default tertutup saat sudah ada file terpilih, atau terbuka sesuai prop
  const [isOpen, setIsOpen] = useState<boolean>(defaultOpen);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  // Auto-collapse saat pengguna memilih file baru agar tidak menghalangi tabel preview
  React.useEffect(() => {
    if (hasFileSelected) {
      setIsOpen(false);
    }
  }, [hasFileSelected]);

  // Bersihkan timer status salin saat komponen dilepas
  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const scheduleResetCopyStatus = () => {
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopyStatus("idle");
      copyTimerRef.current = null;
    }, 2500);
  };

  const handleCopyFormula = async (formula: string) => {
    try {
      if (
        typeof navigator === "undefined" ||
        !navigator.clipboard ||
        typeof navigator.clipboard.writeText !== "function"
      ) {
        setCopyStatus("failed");
        scheduleResetCopyStatus();
        return;
      }
      await navigator.clipboard.writeText(formula);
      setCopyStatus("copied");
      scheduleResetCopyStatus();
    } catch {
      setCopyStatus("failed");
      scheduleResetCopyStatus();
    }
  };

  return (
    <div
      className={cn(
        "rounded-2xl border border-emerald-200/90 bg-white shadow-xs overflow-hidden transition-all duration-300 font-[family-name:var(--font-roboto)]",
        className,
      )}
      style={{ fontFamily: "var(--font-roboto), sans-serif" }}
    >
      {/* ── HEADER ACCORDION / TOGGLE BAR ── */}
      <button
        type="button"
        id="import-warga-panduan-toggle-btn"
        aria-expanded={isOpen}
        aria-controls="import-warga-panduan-content"
        onClick={() => setIsOpen((prev) => !prev)}
        className={cn(
          "group w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3 sm:p-4 text-left transition-colors cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-inset",
          isOpen
            ? "bg-gradient-to-r from-emerald-50/80 via-teal-50/40 to-emerald-50/60 border-b border-emerald-200/80"
            : "bg-emerald-50/40 hover:bg-emerald-50/70",
        )}
      >
        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 w-full sm:flex-1">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100/90 text-emerald-800 border border-emerald-200 shadow-xs mt-0.5 sm:mt-0">
            <BookOpen className="h-5 w-5 stroke-[1.8]" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-sm font-bold text-emerald-950 leading-snug break-words">
                Panduan Lengkap Format Pengisian Template Excel Warga
              </span>
              <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 border border-emerald-200">
                16 Kolom • Wajib .xlsx
              </span>
            </div>
            <span className="mt-1 block text-[11px] text-emerald-800/80 leading-snug break-words">
              Format data per kolom, ketentuan huruf kapital dropdown, dan tips pemindahan data
            </span>
          </div>
        </div>

        <span className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200/90 bg-white px-3 py-2 sm:px-2.5 sm:py-1.5 text-xs font-semibold text-emerald-800 shadow-2xs group-hover:bg-emerald-50 transition-colors">
          <span>{isOpen ? "Tutup Panduan" : "Buka Panduan Format Excel"}</span>
          {isOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0 stroke-[2]" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 stroke-[2]" aria-hidden="true" />
          )}
        </span>
      </button>

      {/* ── KONTEN PANDUAN LENGKAP (COLLAPSIBLE BODY) ── */}
      {isOpen && (
        <div
          id="import-warga-panduan-content"
          className="p-3 sm:p-5 space-y-4 sm:space-y-6 bg-gradient-to-b from-white to-gray-50/40 text-xs"
        >
          {/* ── A. BANNER PRINSIP VALIDASI ALL-OR-NOTHING ── */}
          <div className="rounded-xl border border-gray-200 bg-white p-3.5 sm:p-4 shadow-xs space-y-2.5">
            <div className="flex items-center gap-2.5 pb-2 border-b border-gray-100">
              <div className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-red-600 shadow-2xs">
                <AlertTriangle className="h-4 w-4 stroke-[2]" aria-hidden="true" />
              </div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-900 leading-snug break-words min-w-0">
                Prinsip Validasi All-or-Nothing (Satu Salah, Tolak Semua)
              </h4>
            </div>
            <p className="text-xs text-gray-900 leading-relaxed">
              Sistem menerapkan validasi <strong>All-or-Nothing</strong>: Apabila terdapat <strong>1 saja kesalahan</strong> (format salah, teks kapital semua pada pilihan, kolom wajib kosong, atau NIK kembar/duplikat) pada baris mana pun, maka <strong>seluruh berkas akan ditolak</strong> dan tombol <strong>Import</strong> dinonaktifkan demi menjaga keutuhan basis data.
            </p>
          </div>

          {/* ── B & C. DUA KARTU: KETENTUAN BERKAS & ARTI PENANDAAN WARNA ── */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
            {/* ── B. KETENTUAN BERKAS & BATAS KUOTA ── */}
            <div className="rounded-xl border border-emerald-200/90 bg-emerald-50/30 p-3.5 sm:p-4 shadow-xs space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b border-emerald-100 text-emerald-900 font-bold text-xs">
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-700 stroke-[2]" aria-hidden="true" />
                <span>Ketentuan Berkas & Batas Kuota</span>
              </div>

              <ul className="space-y-2 text-xs text-gray-700">
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-emerald-800 shrink-0">•</span>
                  <div className="min-w-0">
                    <strong className="text-gray-900">Format Berkas:</strong> Wajib{" "}
                    <code className="rounded bg-emerald-100/80 px-1 py-0.5 font-mono text-[11px] font-semibold text-emerald-900">
                      .xlsx
                    </code>{" "}
                    (Excel Workbook). Format <code>.xls</code>, <code>.csv</code>, dll. otomatis ditolak oleh sistem.
                  </div>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-emerald-800 shrink-0">•</span>
                  <div className="min-w-0">
                    <strong className="text-gray-900">Ukuran Maksimal:</strong> Maksimal{" "}
                    <span className="font-semibold text-gray-900">5 MB</span> per berkas.
                  </div>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-emerald-800 shrink-0">•</span>
                  <div className="min-w-0">
                    <strong className="text-gray-900">Batas Kuota Data:</strong> Maksimal{" "}
                    <span className="font-semibold text-gray-900">1.000 data warga</span> per proses import (di luar baris ke-1 header template).
                  </div>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-emerald-800 shrink-0">•</span>
                  <div className="min-w-0">
                    <strong className="text-gray-900">Baris Judul / Header:</strong> Baris ke-1 template resmi <strong>tidak boleh diganti namanya</strong>, diubah urutan posisinya, atau dihapus.
                  </div>
                </li>
              </ul>
            </div>

            {/* ── C. ARTI PENANDAAN WARNA PADA PRATINJAU ── */}
            <div className="rounded-xl border border-gray-200 bg-white p-3.5 sm:p-4 shadow-xs space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b border-gray-100 text-gray-900 font-bold text-xs">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 stroke-[2]" aria-hidden="true" />
                <span>Arti Penandaan Warna pada Pratinjau</span>
              </div>

              <div className="space-y-2.5 text-xs">
                {/* Merah */}
                <div className="rounded-lg border border-gray-200 bg-white p-2.5 shadow-xs space-y-1">
                  <div className="flex items-start gap-2">
                    <XCircle className="h-4 w-4 text-red-600 stroke-[2] shrink-0 mt-0.5" aria-hidden="true" />
                    <strong className="text-gray-900 font-bold leading-snug min-w-0">
                      Merah (Danger - Format Rusak / Kolom Wajib Kosong)
                    </strong>
                  </div>
                  <p className="text-gray-900 text-[11px] leading-relaxed">
                    Format tidak sesuai regex (misal NIK &lt; 16 digit, RT/RW bukan DD/RW, tanggal lahir invalid/masa depan, atau penulisan huruf kapital semua).
                  </p>
                </div>

                {/* Kuning */}
                <div className="rounded-lg border border-gray-200 bg-white p-2.5 shadow-xs space-y-1">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 text-amber-600 stroke-[2] shrink-0 mt-0.5" aria-hidden="true" />
                    <strong className="text-gray-900 font-bold leading-snug min-w-0">
                      Kuning (Warning - Duplikat)
                    </strong>
                  </div>
                  <p className="text-gray-900 text-[11px] leading-relaxed">
                    NIK kembar dalam satu file import atau NIK sudah terdaftar sebelumnya di basis data sistem Posyandu.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* ── D. PERINGATAN HURUF KAPITAL VS HURUF KECIL (CASE SENSITIVITY) ── */}
          <div className="rounded-xl border border-gray-200 bg-white p-3.5 sm:p-4 shadow-xs space-y-3">
            <div className="space-y-1.5 text-gray-900">
              <div className="flex items-start gap-2">
                <HelpCircle className="h-4 w-4 text-amber-600 stroke-[2] shrink-0 mt-0.5" aria-hidden="true" />
                <h4 className="font-bold text-xs text-gray-900 leading-snug break-words min-w-0">
                  Peringatan Huruf Kapital vs Huruf Kecil (Case Sensitivity)
                </h4>
              </div>
              <p className="text-[11px] text-gray-900 leading-relaxed">
                Kolom pilihan (Dropdown/Enum) <strong>WAJIB persis sesuai ketentuan (*case-sensitive*)</strong>, <strong>TIDAK BOLEH HURUF BESAR/KAPITAL SEMUA (ALL CAPS)</strong>. Sangat disarankan memilih nilai menggunakan panah dropdown yang sudah disediakan di sel template Excel.
              </p>
            </div>

            <p className="sm:hidden text-[10px] text-gray-500">
              Geser tabel ke samping untuk melihat seluruh contoh.
            </p>

            {/* Tabel Perbandingan Benar vs Salah */}
            <div className="rounded-lg border border-gray-200 bg-white overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-xs border-collapse">
                  <thead className="bg-gray-50 text-gray-900 font-bold text-[11px] border-b border-gray-200">
                    <tr>
                      <th className="px-3 py-2 w-1/4 text-gray-900">Nama Kolom (Enum)</th>
                      <th className="px-3 py-2 w-5/12 text-gray-900">
                        Contoh SALAH
                      </th>
                      <th className="px-3 py-2 w-1/3 text-gray-900">
                        Contoh BENAR
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-[11px]">
                    {/* Jenis Kelamin */}
                    <tr className="hover:bg-gray-50/60">
                      <td className="px-3 py-2.5 align-top font-semibold text-gray-900">
                        <div className="flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5 shrink-0 text-gray-500" aria-hidden="true" />
                          <span>Jenis Kelamin</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <span className="font-mono text-gray-900">
                          LAKI-LAKI, PEREMPUAN, Laki-laki (l kedua kecil)
                        </span>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <span className="font-mono text-gray-900">
                          Laki-Laki, Perempuan
                        </span>
                      </td>
                    </tr>

                    {/* Status Pernikahan */}
                    <tr className="hover:bg-gray-50/60">
                      <td className="px-3 py-2.5 align-top font-semibold text-gray-900">
                        <div className="flex items-center gap-1.5">
                          <Heart className="h-3.5 w-3.5 shrink-0 text-gray-500" aria-hidden="true" />
                          <span>Status Pernikahan</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <span className="font-mono text-gray-900">
                          BELUM KAWIN, KAWIN, CERAI HIDUP, CERAI MATI
                        </span>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <span className="font-mono text-gray-900">
                          Belum Kawin, Kawin, Cerai Hidup, Cerai Mati
                        </span>
                      </td>
                    </tr>

                    {/* Status Keluarga */}
                    <tr className="hover:bg-gray-50/60">
                      <td className="px-3 py-2.5 align-top font-semibold text-gray-900">
                        <div className="flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5 shrink-0 text-gray-500" aria-hidden="true" />
                          <span>Status Keluarga</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <span className="font-mono text-gray-900">
                          KEPALA KELUARGA, ISTRI, ANAK, LAINNYA
                        </span>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <span className="font-mono text-gray-900">
                          Kepala Keluarga, Istri, Anak, Lainnya
                        </span>
                      </td>
                    </tr>

                    {/* Status Keaktifan */}
                    <tr className="hover:bg-gray-50/60">
                      <td className="px-3 py-2.5 align-top font-semibold text-gray-900">
                        <div className="flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-gray-500" aria-hidden="true" />
                          <span>Status Keaktifan</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <span className="font-mono text-gray-900">
                          AKTIF, PINDAH, MENINGGAL
                        </span>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <span className="font-mono text-gray-900">
                          Aktif, Pindah, Meninggal
                        </span>
                      </td>
                    </tr>

                    {/* Domisili */}
                    <tr className="hover:bg-gray-50/60">
                      <td className="px-3 py-2.5 align-top font-semibold text-gray-900">
                        <div className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-gray-500" aria-hidden="true" />
                          <span>Domisili</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <span className="font-mono text-gray-900">
                          WARGA ASLI, WARGA LUAR
                        </span>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <span className="font-mono text-gray-900">
                          Warga Asli, Warga Luar
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* ── E. RINCIAN ATURAN SETIAP KOLOM (16 KOLOM) ── */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 pb-1.5 border-b border-gray-200">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-900 flex items-start sm:items-center gap-2 leading-snug">
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-600 stroke-[2] mt-0.5 sm:mt-0" aria-hidden="true" />
                <span>Rincian Aturan Setiap Kolom (16 Kolom)</span>
              </h4>
              <span className="text-[11px] text-gray-500 leading-snug sm:text-right">
                10 Kolom Wajib • 1 Kolom Otomatis • 5 Kolom Opsional
              </span>
            </div>

            {/* Subkelompok 1: Kolom Wajib Diisi (10 Kolom) */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-gray-900">
                  Kelompok 1: Kolom Wajib Diisi (Tidak Boleh Kosong)
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* 1. Nama */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      1. Nama Lengkap
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600 break-words">
                    Teks nama lengkap 1–100 karakter. Disarankan menggunakan Title Case.
                  </p>
                  <div className="pt-1 text-[10px] text-gray-900 break-words">
                    Contoh: Siti Rahmawati
                  </div>
                </div>

                {/* 2. NIK */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <CreditCard className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      2. NIK
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600 break-words">
                    Tepat 16 digit angka numerik murni. Format sel <strong>Text (@)</strong> agar digit 0 di depan tidak terpotong dan tidak berubah notasi ilmiah (<code>3.201E+15</code>). NIK Sementara bayi berawalan <code>99</code> tepat 16 digit.
                  </p>
                  <div className="space-y-0.5 pt-1 text-[10px] text-gray-900 break-words">
                    <div>
                      Salah: 320101234567890 (15 digit), 320101-234567-0001, 3.20101E+15
                    </div>
                    <div>
                      Benar: 3201012304900001
                    </div>
                  </div>
                </div>

                {/* 3. Jenis Kelamin */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      3. Jenis Kelamin
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600 break-words">
                    Pilihan hanya <strong>&apos;Laki-Laki&apos;</strong> atau <strong>&apos;Perempuan&apos;</strong>. Case-sensitive.
                  </p>
                  <div className="pt-1 text-[10px] text-gray-900 break-words">
                    Contoh: Laki-Laki | Perempuan
                  </div>
                </div>

                {/* 4. RT/RW */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      4. RT/RW
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600 break-words">
                    Format baku <strong>DD/RW</strong> (RT 2 digit 01–99, RW 2 digit sesuai wilayah aktif di menu Kelola RT/RW). Format sel <strong>Text (@)</strong>.
                  </p>
                  <div className="space-y-0.5 pt-1 text-[10px] text-gray-900 break-words">
                    <div>
                      Salah: 1/5, 01-05, 01/00, RT 01 RW 02, atau RW yang belum terdaftar/nonaktif
                    </div>
                    <div>
                      Benar: 01/05, 02/01, 11/03
                    </div>
                  </div>
                </div>

                {/* 5. Domisili */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      5. Domisili
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600 break-words">
                    Pilihan hanya <strong>&apos;Warga Asli&apos;</strong> atau <strong>&apos;Warga Luar&apos;</strong>.
                  </p>
                  <div className="pt-1 text-[10px] text-gray-900 break-words">
                    Contoh: Warga Asli | Warga Luar
                  </div>
                </div>

                {/* 6. No KK */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <CreditCard className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      6. No KK
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600 break-words">
                    Tepat 16 digit angka. Format sel <strong>Text (@)</strong>. Boleh kembar untuk warga dalam satu kartu keluarga yang sama.
                  </p>
                  <div className="pt-1 text-[10px] text-gray-900 break-words">
                    Contoh: 3201012005080002
                  </div>
                </div>

                {/* 7. Tanggal Lahir */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      7. Tanggal Lahir
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600 break-words">
                    Format <strong>YYYY-MM-DD</strong> atau tipe Date Excel. Kalender nyata dan tidak boleh melampaui hari ini (WIB).
                  </p>
                  <div className="space-y-0.5 pt-1 text-[10px] text-gray-900 break-words">
                    <div>
                      Salah: 2028-01-01 (masa depan), 1995-02-30 (fiktif)
                    </div>
                    <div>
                      Benar: 1995-08-17
                    </div>
                  </div>
                </div>

                {/* 8. Status Keluarga */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      8. Status Keluarga
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600 break-words">
                    Pilihan hanya: <strong>&apos;Kepala Keluarga&apos;</strong>, <strong>&apos;Istri&apos;</strong>, <strong>&apos;Anak&apos;</strong>, <strong>&apos;Lainnya&apos;</strong>.
                  </p>
                  <div className="pt-1 text-[10px] text-gray-900 break-words">
                    Contoh: Kepala Keluarga | Istri | Anak
                  </div>
                </div>

                {/* 9. Status Keaktifan */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      9. Status Keaktifan Warga
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600 break-words">
                    Pilihan: <strong>&apos;Aktif&apos;</strong>, <strong>&apos;Pindah&apos;</strong>, <strong>&apos;Meninggal&apos;</strong>. Untuk warga baru pilih <strong>Aktif</strong>.
                  </p>
                  <div className="pt-1 text-[10px] text-gray-900 break-words">
                    Contoh: Aktif
                  </div>
                </div>

                {/* 10. Status Pernikahan */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <Heart className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      10. Status Pernikahan
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600 break-words">
                    Pilihan: <strong>&apos;Belum Kawin&apos;</strong>, <strong>&apos;Kawin&apos;</strong>, <strong>&apos;Cerai Hidup&apos;</strong>, <strong>&apos;Cerai Mati&apos;</strong>.
                  </p>
                  <div className="pt-1 text-[10px] text-gray-900 break-words">
                    Contoh: Belum Kawin | Kawin
                  </div>
                </div>
              </div>
            </div>

            {/* Subkelompok 2: Kolom Otomatis (Jangan Diisi) */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-gray-900">
                  Kelompok 2: Kolom Otomatis (Jangan Diisi / Dihitung Sistem)
                </span>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-3.5 space-y-1.5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-gray-900 flex items-center gap-1.5 min-w-0 leading-snug">
                    <Layers className="h-4 w-4 shrink-0 text-gray-500 stroke-[2]" aria-hidden="true" />
                    <span>11. Sasaran Individu (Informatif)</span>
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-[10px] font-semibold text-gray-900 bg-white border border-gray-200 rounded px-1.5 py-0.5">
                    KOSONGKAN SAJA
                  </span>
                </div>
                <p className="text-xs text-gray-700 leading-relaxed">
                  Kolom ini disediakan hanya sebagai penjelas. <strong className="text-gray-900">Biarkan sel ini tetap kosong saat pengisian Excel.</strong> Sistem akan secara otomatis mengkalkulasi kategori sasaran (Bayi, Balita, Anak Prasekolah, Usia Sekolah & Remaja, Usia Dewasa, Lansia) berdasarkan Tanggal Lahir yang diisi. Status medis (Bumil/Bufas/Busui) tidak diisi di file excel ini.
                </p>
              </div>
            </div>

            {/* Subkelompok 3: Kolom Opsional (Boleh Kosong) */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-gray-900">
                  Kelompok 3: Kolom Opsional (Boleh Dikosongkan)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
                {/* 12. No HP */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-gray-300 transition-colors">
                  <div className="flex items-center pb-1 border-b border-gray-100">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5 text-xs">
                      <Phone className="h-3.5 w-3.5 text-gray-500 shrink-0" aria-hidden="true" />
                      12. No HP
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 leading-snug">
                    Maksimal 15 digit numerik. Boleh kosong.
                  </p>
                  <span className="text-[10px] text-gray-700 font-mono block break-words">
                    Contoh: 081234567890
                  </span>
                </div>

                {/* 13. Nama Ayah */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-gray-300 transition-colors">
                  <div className="flex items-center pb-1 border-b border-gray-100">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5 text-xs">
                      <User className="h-3.5 w-3.5 text-gray-500 shrink-0" aria-hidden="true" />
                      13. Nama Ayah
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 leading-snug">
                    Maks. 100 karakter, Title Case. Boleh kosong.
                  </p>
                  <span className="text-[10px] text-gray-700 block break-words">
                    Contoh: Suryanto
                  </span>
                </div>

                {/* 14. Nama Ibu */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-gray-300 transition-colors">
                  <div className="flex items-center pb-1 border-b border-gray-100">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5 text-xs">
                      <User className="h-3.5 w-3.5 text-gray-500 shrink-0" aria-hidden="true" />
                      14. Nama Ibu
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 leading-snug">
                    Maks. 100 karakter, Title Case. Boleh kosong.
                  </p>
                  <span className="text-[10px] text-gray-700 block break-words">
                    Contoh: Nurhayati
                  </span>
                </div>

                {/* 15. Nama Pasangan */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-gray-300 transition-colors">
                  <div className="flex items-center pb-1 border-b border-gray-100">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5 text-xs">
                      <Heart className="h-3.5 w-3.5 text-gray-500 shrink-0" aria-hidden="true" />
                      15. Nama Pasangan
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 leading-snug">
                    Maks. 100 karakter. Kosongkan jika belum kawin.
                  </p>
                  <span className="text-[10px] text-gray-700 block break-words">
                    Contoh: Dewi Lestari
                  </span>
                </div>

                {/* 16. Alamat */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-gray-300 transition-colors">
                  <div className="flex items-center pb-1 border-b border-gray-100">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5 text-xs">
                      <MapPin className="h-3.5 w-3.5 text-gray-500 shrink-0" aria-hidden="true" />
                      16. Alamat
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 leading-snug">
                    Maks. 255 karakter, teks bebas. Boleh kosong.
                  </p>
                  <span className="text-[10px] text-gray-700 block break-words">
                    Contoh: Jl. Kenanga No. 5
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* ── F. TIPS PRAKTIS MEMINDAHKAN DATA EXCEL ── */}
          <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-teal-50/40 p-3.5 sm:p-4 shadow-xs space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-emerald-200/80 text-emerald-950 font-bold text-xs">
              <Copy className="h-4 w-4 shrink-0 text-emerald-700 stroke-[2]" aria-hidden="true" />
              <span>Tips Praktis Memindahkan Data Excel Bebas Error</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-gray-800">
              {/* Tip 1 */}
              <div className="rounded-lg bg-white/90 p-3 border border-emerald-100 shadow-2xs space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                    1
                  </div>
                  <strong className="text-gray-900 font-semibold leading-snug min-w-0">
                    Download Template
                  </strong>
                </div>
                <p className="text-[11px] text-gray-600 leading-relaxed">
                  Gunakan berkas template resmi yang sudah dilengkapi dropdown enum, format sel teks, dan header canonical 16 kolom.
                </p>
              </div>

              {/* Tip 2 */}
              <div className="rounded-lg bg-white/90 p-3 border border-emerald-100 shadow-2xs space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                    2
                  </div>
                  <strong className="text-gray-900 font-semibold leading-snug min-w-0">
                    Tempelkan Nilai Saja (Paste Values / 123)
                  </strong>
                </div>
                <p className="text-[11px] text-gray-600 leading-relaxed">
                  Saat menyalin dari rekap data lama ke template resmi, gunakan klik kanan <strong>Paste Special &gt; Values</strong> (Tempel Nilai) agar rumus, garis, dan validasi dropdown tidak terhapus.
                </p>
              </div>

              {/* Tip 3 */}
              <div className="rounded-lg bg-white/90 p-3 border border-emerald-100 shadow-2xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                      3
                    </div>
                    <strong className="text-gray-900 font-semibold leading-snug min-w-0">
                      Gunakan Rumus =PROPER(sel)
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyFormula("=PROPER(A2)");
                    }}
                    aria-live="polite"
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1",
                      copyStatus === "failed"
                        ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                        : "border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100",
                    )}
                    title="Salin rumus ke clipboard"
                  >
                    {copyStatus === "copied" ? (
                      <>
                        <Check className="h-3 w-3 shrink-0 text-emerald-600" aria-hidden="true" />
                        <span>Tersalin</span>
                      </>
                    ) : copyStatus === "failed" ? (
                      <>
                        <AlertCircle className="h-3 w-3 shrink-0 text-amber-700" aria-hidden="true" />
                        <span>Gagal menyalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>Salin Rumus</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-gray-600 leading-relaxed break-words">
                  Jika data lama terlanjur huruf kapital semua, gunakan fungsi <code className="bg-emerald-50 px-1 py-0.5 rounded text-emerald-900 font-mono font-semibold">=PROPER(sel)</code> di Excel. Khusus kata <em>&quot;Laki-Laki&quot;</em>, lakukan Find &amp; Replace untuk mengubah <code>Laki-laki</code> menjadi <code>Laki-Laki</code>.
                </p>
              </div>

              {/* Tip 4 */}
              <div className="rounded-lg bg-white/90 p-3 border border-emerald-100 shadow-2xs space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                    4
                  </div>
                  <strong className="text-gray-900 font-semibold leading-snug min-w-0">
                    Pastikan Format NIK &amp; KK Bertipe Text (@)
                  </strong>
                </div>
                <p className="text-[11px] text-gray-600 leading-relaxed break-words">
                  Format kolom NIK dan No KK wajib bertipe <strong>Text (@)</strong> sebelum angka dimasukkan, agar digit 0 di depan (misal: <code>02...</code>) tidak hilang dan tidak terkonversi otomatis menjadi notasi eksponensial (<code>3.201E+15</code>).
                </p>
              </div>
            </div>
          </div>

          {/* ── Tombol Tutup Cepat di Bagian Bawah Panduan ── */}
          <div className="pt-1 flex justify-center">
            <button
              type="button"
              id="import-warga-panduan-close-bottom-btn"
              onClick={() => setIsOpen(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200/90 bg-white px-3 py-1.5 text-[11px] font-semibold text-emerald-800 shadow-2xs hover:bg-emerald-50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
            >
              <ChevronUp className="h-3.5 w-3.5 stroke-[2]" aria-hidden="true" />
              <span>Tutup Panduan</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
