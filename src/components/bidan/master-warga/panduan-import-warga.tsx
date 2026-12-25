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
  const [copiedFormula, setCopiedFormula] = useState<boolean>(false);

  // Auto-collapse saat pengguna memilih file baru agar tidak menghalangi tabel preview
  React.useEffect(() => {
    if (hasFileSelected) {
      setIsOpen(false);
    }
  }, [hasFileSelected]);

  const handleCopyFormula = (formula: string) => {
    navigator.clipboard.writeText(formula);
    setCopiedFormula(true);
    setTimeout(() => setCopiedFormula(false), 2000);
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
      <div
        className={cn(
          "w-full flex items-center justify-between p-3.5 sm:p-4 text-left transition-colors cursor-pointer select-none",
          isOpen
            ? "bg-gradient-to-r from-emerald-50/80 via-teal-50/40 to-emerald-50/60 border-b border-emerald-200/80"
            : "bg-emerald-50/40 hover:bg-emerald-50/70",
        )}
        onClick={() => setIsOpen((prev) => !prev)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setIsOpen((prev) => !prev);
          }
        }}
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100/90 text-emerald-800 border border-emerald-200 shadow-xs">
            <BookOpen className="h-5 w-5 stroke-[1.8]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-emerald-950 leading-tight">
                Panduan Lengkap Format Pengisian Template Excel Warga
              </h3>
              <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 border border-emerald-200">
                16 Kolom • Wajib .xlsx
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-emerald-800/80">
              Format data per kolom, ketentuan huruf kapital dropdown, dan tips pemindahan data
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 ml-3">
          <button
            type="button"
            id="import-warga-panduan-toggle-btn"
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200/90 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 shadow-2xs hover:bg-emerald-50 transition-colors"
          >
            <span>{isOpen ? "Tutup Panduan" : "Buka Panduan Format Excel"}</span>
            {isOpen ? (
              <ChevronUp className="h-4 w-4 stroke-[2]" />
            ) : (
              <ChevronDown className="h-4 w-4 stroke-[2]" />
            )}
          </button>
        </div>
      </div>

      {/* ── KONTEN PANDUAN LENGKAP (COLLAPSIBLE BODY) ── */}
      {isOpen && (
        <div className="p-4 sm:p-5 space-y-6 bg-gradient-to-b from-white to-gray-50/40 text-xs">
          {/* ── A. BANNER PRINSIP VALIDASI ALL-OR-NOTHING ── */}
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-xs">
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-red-600 shadow-2xs">
                <AlertTriangle className="h-4 w-4 stroke-[2]" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-900">
                    Prinsip Validasi All-or-Nothing (Satu Salah, Tolak Semua)
                  </h4>
                </div>
                <p className="text-xs text-gray-900 leading-relaxed">
                  Sistem menerapkan validasi <strong>All-or-Nothing</strong>: Apabila terdapat <strong>1 saja kesalahan</strong> (format salah, teks kapital semua pada pilihan, kolom wajib kosong, atau NIK kembar/duplikat) pada baris mana pun, maka <strong>seluruh berkas akan ditolak</strong> dan tombol <strong>Import</strong> dinonaktifkan demi menjaga keutuhan basis data.
                </p>
              </div>
            </div>
          </div>

          {/* ── B & C. DUA KARTU: KETENTUAN BERKAS & ARTI PENANDAAN WARNA ── */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* ── B. KETENTUAN BERKAS & BATAS KUOTA ── */}
            <div className="rounded-xl border border-emerald-200/90 bg-emerald-50/30 p-4 shadow-xs space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b border-emerald-100 text-emerald-900 font-bold text-xs">
                <FileSpreadsheet className="h-4 w-4 text-emerald-700 stroke-[2]" />
                <span>Ketentuan Berkas & Batas Kuota</span>
              </div>

              <ul className="space-y-2 text-xs text-gray-700">
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-emerald-800 shrink-0">•</span>
                  <div>
                    <strong className="text-gray-900">Format Berkas:</strong> Wajib{" "}
                    <code className="rounded bg-emerald-100/80 px-1 py-0.5 font-mono text-[11px] font-semibold text-emerald-900">
                      .xlsx
                    </code>{" "}
                    (Excel Workbook). Format <code>.xls</code>, <code>.csv</code>, dll. otomatis ditolak oleh sistem.
                  </div>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-emerald-800 shrink-0">•</span>
                  <div>
                    <strong className="text-gray-900">Ukuran Maksimal:</strong> Maksimal{" "}
                    <span className="font-semibold text-gray-900">5 MB</span> per berkas.
                  </div>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-emerald-800 shrink-0">•</span>
                  <div>
                    <strong className="text-gray-900">Batas Kuota Data:</strong> Maksimal{" "}
                    <span className="font-semibold text-gray-900">1.000 data warga</span> per proses import (di luar baris ke-1 header template).
                  </div>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-emerald-800 shrink-0">•</span>
                  <div>
                    <strong className="text-gray-900">Baris Judul / Header:</strong> Baris ke-1 template resmi <strong>tidak boleh diganti namanya</strong>, diubah urutan posisinya, atau dihapus.
                  </div>
                </li>
              </ul>
            </div>

            {/* ── C. ARTI PENANDAAN WARNA PADA PRATINJAU ── */}
            <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-xs space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b border-gray-100 text-gray-900 font-bold text-xs">
                <AlertCircle className="h-4 w-4 text-amber-600 stroke-[2]" />
                <span>Arti Penandaan Warna pada Pratinjau</span>
              </div>

              <div className="space-y-2.5 text-xs">
                {/* Merah */}
                <div className="rounded-lg border border-gray-200 bg-white p-2.5 shadow-xs flex items-start gap-2.5">
                  <XCircle className="h-4 w-4 text-red-600 stroke-[2] shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-gray-900 font-bold block">
                      Merah (Danger - Format Rusak / Kolom Wajib Kosong)
                    </strong>
                    <span className="text-gray-900 text-[11px] leading-relaxed">
                      Format tidak sesuai regex (misal NIK &lt; 16 digit, RT/RW bukan DD/RW, tanggal lahir invalid/masa depan, atau penulisan huruf kapital semua).
                    </span>
                  </div>
                </div>

                {/* Kuning */}
                <div className="rounded-lg border border-gray-200 bg-white p-2.5 shadow-xs flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 text-amber-600 stroke-[2] shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-gray-900 font-bold block">
                      Kuning (Warning - Duplikat)
                    </strong>
                    <span className="text-gray-900 text-[11px] leading-relaxed">
                      NIK kembar dalam satu file import atau NIK sudah terdaftar sebelumnya di basis data sistem Posyandu.
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ── D. PERINGATAN HURUF KAPITAL VS HURUF KECIL (CASE SENSITIVITY) ── */}
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex items-start gap-2.5 text-gray-900">
              <HelpCircle className="h-4 w-4 text-amber-600 stroke-[2] shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-xs text-gray-900">
                  Peringatan Huruf Kapital vs Huruf Kecil (Case Sensitivity)
                </h4>
                <p className="text-[11px] text-gray-900 mt-0.5 leading-relaxed">
                  Kolom pilihan (Dropdown/Enum) <strong>WAJIB persis sesuai ketentuan (*case-sensitive*)</strong>, <strong>TIDAK BOLEH HURUF BESAR/KAPITAL SEMUA (ALL CAPS)</strong>. Sangat disarankan memilih nilai menggunakan panah dropdown yang sudah disediakan di sel template Excel.
                </p>
              </div>
            </div>

            {/* Tabel Perbandingan Benar vs Salah */}
            <div className="rounded-lg border border-gray-200 bg-white overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-gray-50 text-gray-900 font-bold text-[11px] border-b border-gray-200">
                    <tr>
                      <th className="px-3 py-2 w-1/4 text-gray-900">Nama Kolom (Enum)</th>
                      <th className="px-3 py-2 w-5/12 text-gray-900">
                        Contoh SALAH
                      </th>
                      <th className="px-3 py-2 w-5/12 text-gray-900">
                        Contoh BENAR
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-[11px]">
                    {/* Jenis Kelamin */}
                    <tr className="hover:bg-gray-50/60">
                      <td className="px-3 py-2 font-semibold text-gray-900 flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5 text-gray-500" />
                        Jenis Kelamin
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono text-gray-900">
                          LAKI-LAKI, PEREMPUAN, Laki-laki (l kedua kecil)
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono text-gray-900">
                          Laki-Laki, Perempuan
                        </span>
                      </td>
                    </tr>

                    {/* Status Pernikahan */}
                    <tr className="hover:bg-gray-50/60">
                      <td className="px-3 py-2 font-semibold text-gray-900 flex items-center gap-1.5">
                        <Heart className="h-3.5 w-3.5 text-gray-500" />
                        Status Pernikahan
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono text-gray-900">
                          BELUM KAWIN, KAWIN, CERAI HIDUP, CERAI MATI
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono text-gray-900">
                          Belum Kawin, Kawin, Cerai Hidup, Cerai Mati
                        </span>
                      </td>
                    </tr>

                    {/* Status Keluarga */}
                    <tr className="hover:bg-gray-50/60">
                      <td className="px-3 py-2 font-semibold text-gray-900 flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5 text-gray-500" />
                        Status Keluarga
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono text-gray-900">
                          KEPALA KELUARGA, ISTRI, ANAK, LAINNYA
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono text-gray-900">
                          Kepala Keluarga, Istri, Anak, Lainnya
                        </span>
                      </td>
                    </tr>

                    {/* Status Keaktifan */}
                    <tr className="hover:bg-gray-50/60">
                      <td className="px-3 py-2 font-semibold text-gray-900 flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-gray-500" />
                        Status Keaktifan
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono text-gray-900">
                          AKTIF, PINDAH, MENINGGAL
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono text-gray-900">
                          Aktif, Pindah, Meninggal
                        </span>
                      </td>
                    </tr>

                    {/* Domisili */}
                    <tr className="hover:bg-gray-50/60">
                      <td className="px-3 py-2 font-semibold text-gray-900 flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-gray-500" />
                        Domisili
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono text-gray-900">
                          WARGA ASLI, WARGA LUAR
                        </span>
                      </td>
                      <td className="px-3 py-2">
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

          {/* ── E. RINCIAN ATURAN SETIAP KOLOM (15 KOLOM) ── */}
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-1 border-b border-gray-200">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-900 flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-emerald-600 stroke-[2]" />
                Rincian Aturan Setiap Kolom (16 Kolom)
              </h4>
              <span className="text-[11px] text-gray-500">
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
                      <User className="h-3.5 w-3.5 text-emerald-600" />
                      1. Nama Lengkap
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600">
                    Teks nama lengkap 1–100 karakter. Disarankan menggunakan Title Case.
                  </p>
                  <div className="pt-1 text-[10px] text-gray-900">
                    Contoh: Siti Rahmawati
                  </div>
                </div>

                {/* 2. NIK */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <CreditCard className="h-3.5 w-3.5 text-emerald-600" />
                      2. NIK
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600">
                    Tepat 16 digit angka numerik murni. Format sel <strong>Text (@)</strong> agar digit 0 di depan tidak terpotong dan tidak berubah notasi ilmiah (<code>3.201E+15</code>). NIK Sementara bayi berawalan <code>99</code> tepat 16 digit.
                  </p>
                  <div className="space-y-0.5 pt-1 text-[10px] text-gray-900">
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
                      <Users className="h-3.5 w-3.5 text-emerald-600" />
                      3. Jenis Kelamin
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600">
                    Pilihan hanya <strong>&apos;Laki-Laki&apos;</strong> atau <strong>&apos;Perempuan&apos;</strong>. Case-sensitive.
                  </p>
                  <div className="pt-1 text-[10px] text-gray-900">
                    Contoh: Laki-Laki | Perempuan
                  </div>
                </div>

                {/* 4. RT/RW */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                      4. RT/RW
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600">
                    Format baku <strong>DD/RW</strong> (RT 2 digit 01–99, RW 2 digit sesuai wilayah aktif di menu Kelola RT/RW). Format sel <strong>Text (@)</strong>.
                  </p>
                  <div className="space-y-0.5 pt-1 text-[10px] text-gray-900">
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
                      <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                      5. Domisili
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600">
                    Pilihan hanya <strong>&apos;Warga Asli&apos;</strong> atau <strong>&apos;Warga Luar&apos;</strong>.
                  </p>
                  <div className="pt-1 text-[10px] text-gray-900">
                    Contoh: Warga Asli | Warga Luar
                  </div>
                </div>

                {/* 6. No KK */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <CreditCard className="h-3.5 w-3.5 text-emerald-600" />
                      6. No KK
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600">
                    Tepat 16 digit angka. Format sel <strong>Text (@)</strong>. Boleh kembar untuk warga dalam satu kartu keluarga yang sama.
                  </p>
                  <div className="pt-1 text-[10px] text-gray-900">
                    Contoh: 3201012005080002
                  </div>
                </div>

                {/* 7. Tanggal Lahir */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-emerald-600" />
                      7. Tanggal Lahir
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600">
                    Format <strong>YYYY-MM-DD</strong> atau tipe Date Excel. Kalender nyata dan tidak boleh melampaui hari ini (WIB).
                  </p>
                  <div className="space-y-0.5 pt-1 text-[10px] text-gray-900">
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
                      <Users className="h-3.5 w-3.5 text-emerald-600" />
                      8. Status Keluarga
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600">
                    Pilihan hanya: <strong>&apos;Kepala Keluarga&apos;</strong>, <strong>&apos;Istri&apos;</strong>, <strong>&apos;Anak&apos;</strong>, <strong>&apos;Lainnya&apos;</strong>.
                  </p>
                  <div className="pt-1 text-[10px] text-gray-900">
                    Contoh: Kepala Keluarga | Istri | Anak
                  </div>
                </div>

                {/* 9. Status Keaktifan */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      9. Status Keaktifan Warga
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600">
                    Pilihan: <strong>&apos;Aktif&apos;</strong>, <strong>&apos;Pindah&apos;</strong>, <strong>&apos;Meninggal&apos;</strong>. Untuk warga baru pilih <strong>Aktif</strong>.
                  </p>
                  <div className="pt-1 text-[10px] text-gray-900">
                    Contoh: Aktif
                  </div>
                </div>

                {/* 10. Status Pernikahan */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-emerald-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5">
                      <Heart className="h-3.5 w-3.5 text-emerald-600" />
                      10. Status Pernikahan
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600">
                    Pilihan: <strong>&apos;Belum Kawin&apos;</strong>, <strong>&apos;Kawin&apos;</strong>, <strong>&apos;Cerai Hidup&apos;</strong>, <strong>&apos;Cerai Mati&apos;</strong>.
                  </p>
                  <div className="pt-1 text-[10px] text-gray-900">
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
                <div className="flex items-center justify-between">
                  <span className="font-bold text-gray-900 flex items-center gap-1.5">
                    <Layers className="h-4 w-4 text-gray-500 stroke-[2]" />
                    11. Sasaran Individu (Informatif)
                  </span>
                  <span className="text-[10px] font-semibold text-gray-900 bg-white border border-gray-200 rounded px-1.5 py-0.5">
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
                      <Phone className="h-3.5 w-3.5 text-gray-500 shrink-0" />
                      12. No HP
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 leading-snug">
                    Maksimal 15 digit numerik. Boleh kosong.
                  </p>
                  <span className="text-[10px] text-gray-700 font-mono block">
                    Contoh: 081234567890
                  </span>
                </div>

                {/* 13. Nama Ayah */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-gray-300 transition-colors">
                  <div className="flex items-center pb-1 border-b border-gray-100">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5 text-xs">
                      <User className="h-3.5 w-3.5 text-gray-500 shrink-0" />
                      13. Nama Ayah
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 leading-snug">
                    Maks. 100 karakter, Title Case. Boleh kosong.
                  </p>
                  <span className="text-[10px] text-gray-700 block">
                    Contoh: Suryanto
                  </span>
                </div>

                {/* 14. Nama Ibu */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-gray-300 transition-colors">
                  <div className="flex items-center pb-1 border-b border-gray-100">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5 text-xs">
                      <User className="h-3.5 w-3.5 text-gray-500 shrink-0" />
                      14. Nama Ibu
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 leading-snug">
                    Maks. 100 karakter, Title Case. Boleh kosong.
                  </p>
                  <span className="text-[10px] text-gray-700 block">
                    Contoh: Nurhayati
                  </span>
                </div>

                {/* 15. Nama Pasangan */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-gray-300 transition-colors">
                  <div className="flex items-center pb-1 border-b border-gray-100">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5 text-xs">
                      <Heart className="h-3.5 w-3.5 text-gray-500 shrink-0" />
                      15. Nama Pasangan
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 leading-snug">
                    Maks. 100 karakter. Kosongkan jika belum kawin.
                  </p>
                  <span className="text-[10px] text-gray-700 block">
                    Contoh: Dewi Lestari
                  </span>
                </div>

                {/* 16. Alamat */}
                <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1.5 shadow-2xs hover:border-gray-300 transition-colors">
                  <div className="flex items-center pb-1 border-b border-gray-100">
                    <span className="font-bold text-gray-900 flex items-center gap-1.5 text-xs">
                      <MapPin className="h-3.5 w-3.5 text-gray-500 shrink-0" />
                      16. Alamat
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 leading-snug">
                    Maks. 255 karakter, teks bebas. Boleh kosong.
                  </p>
                  <span className="text-[10px] text-gray-700 block">
                    Contoh: Jl. Kenanga No. 5
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* ── F. TIPS PRAKTIS MEMINDAHKAN DATA EXCEL ── */}
          <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-teal-50/40 p-4 shadow-xs space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-emerald-200/80 text-emerald-950 font-bold text-xs">
              <Copy className="h-4 w-4 text-emerald-700 stroke-[2]" />
              <span>Tips Praktis Memindahkan Data Excel Bebas Error</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-gray-800">
              {/* Tip 1 */}
              <div className="flex items-start gap-2.5 rounded-lg bg-white/90 p-3 border border-emerald-100 shadow-2xs">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                  1
                </div>
                <div className="space-y-0.5">
                  <strong className="text-gray-900 block font-semibold">
                    Download Template
                  </strong>
                  <p className="text-[11px] text-gray-600 leading-relaxed">
                    Gunakan berkas template resmi yang sudah dilengkapi dropdown enum, format sel teks, dan header canonical 15 kolom.
                  </p>
                </div>
              </div>

              {/* Tip 2 */}
              <div className="flex items-start gap-2.5 rounded-lg bg-white/90 p-3 border border-emerald-100 shadow-2xs">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                  2
                </div>
                <div className="space-y-0.5">
                  <strong className="text-gray-900 block font-semibold">
                    Tempelkan Nilai Saja (Paste Values / 123)
                  </strong>
                  <p className="text-[11px] text-gray-600 leading-relaxed">
                    Saat menyalin dari rekap data lama ke template resmi, gunakan klik kanan <strong>Paste Special &gt; Values</strong> (Tempel Nilai) agar rumus, garis, dan validasi dropdown tidak terhapus.
                  </p>
                </div>
              </div>

              {/* Tip 3 */}
              <div className="flex items-start gap-2.5 rounded-lg bg-white/90 p-3 border border-emerald-100 shadow-2xs">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                  3
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <strong className="text-gray-900 block font-semibold">
                      Gunakan Rumus =PROPER(sel)
                    </strong>
                    <button
                      type="button"
                      onClick={() => handleCopyFormula("=PROPER(A2)")}
                      className="inline-flex items-center gap-1 text-[10px] text-emerald-700 hover:text-emerald-900 font-semibold"
                      title="Salin rumus ke clipboard"
                    >
                      {copiedFormula ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Salin Rumus</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] text-gray-600 leading-relaxed">
                    Jika data lama terlanjur huruf kapital semua, gunakan fungsi <code className="bg-emerald-50 px-1 py-0.5 rounded text-emerald-900 font-mono font-semibold">=PROPER(sel)</code> di Excel. Khusus kata <em>&quot;Laki-laki&quot;</em>, lakukan Find &amp; Replace untuk mengubah <code>Laki-Laki</code> menjadi <code>Laki-laki</code>.
                  </p>
                </div>
              </div>

              {/* Tip 4 */}
              <div className="flex items-start gap-2.5 rounded-lg bg-white/90 p-3 border border-emerald-100 shadow-2xs">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                  4
                </div>
                <div className="space-y-0.5">
                  <strong className="text-gray-900 block font-semibold">
                    Pastikan Format NIK &amp; KK Bertipe Text (@)
                  </strong>
                  <p className="text-[11px] text-gray-600 leading-relaxed">
                    Format kolom NIK dan No KK wajib bertipe <strong>Text (@)</strong> sebelum angka dimasukkan, agar digit 0 di depan (misal: <code>02...</code>) tidak hilang dan tidak terkonversi otomatis menjadi notasi eksponensial (<code>3.201E+15</code>).
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
