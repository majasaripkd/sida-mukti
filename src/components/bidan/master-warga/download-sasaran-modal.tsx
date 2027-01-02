"use client";

import React, { useState } from "react";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import { buildRwFilterOptions } from "@/lib/wilayah-config";
import {
  Download,
  FileSpreadsheet,
  FileText,
  MapPin,
  Users,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  Loader2,
  Baby,
  Smile,
  Backpack,
  BookOpen,
  Sparkles,
  User,
  HeartHandshake,
  HeartPulse,
  Heart,
  Milk,
  Filter,
  UserCheck,
  UserX,
  UserMinus,
  Home,
  Compass,
  type LucideIcon,
} from "lucide-react";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  readJsonSafely,
} from "@/lib/fetch-client";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  buildStatusUsiaLabels,
  type AturanStatusUsiaItem,
  type KodeStatusUsia,
} from "@/lib/status-usia-config";

// ─── Types ────────────────────────────────────────────────────────────────────

interface DownloadSasaranModalProps {
  isOpen: boolean;
  onClose: () => void;
  aturanStatusUsia?: readonly AturanStatusUsiaItem[] | null;
}

const USIA_SASARAN_KEYS: ReadonlySet<string> = new Set<KodeStatusUsia>([
  "Bayi",
  "Balita",
  "Apras",
  "Anak",
  "Remaja",
  "Dewasa",
  "Lansia",
]);

type Step = 1 | 2 | 3 | 4 | 5;
type FormatType = "xlsx" | "pdf";
type UkuranKertas = "A4" | "A5";

export interface SasaranOption {
  value: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

export interface StatusKeaktifanOption {
  value: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

export interface DomisiliOption {
  value: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

// ─── Konfigurasi Pilihan Sasaran ──────────────────────────────────────────────

const SASARAN_OPTIONS: SasaranOption[] = [
  { value: "SEMUA", label: "Semua Sasaran", description: "Mencakup seluruh kategori", icon: Users },
  { value: "Bayi", label: "Bayi", description: "0–11 bulan", icon: Baby },
  { value: "Balita", label: "Balita", description: "12–59 bulan", icon: Smile },
  { value: "Apras", label: "Apras", description: "60–71 bulan", icon: Backpack },
  { value: "Anak", label: "Anak", description: "6–9 tahun", icon: BookOpen },
  { value: "Remaja", label: "Remaja", description: "10–17 tahun", icon: Sparkles },
  { value: "Dewasa", label: "Dewasa", description: "18–59 tahun", icon: User },
  { value: "Lansia", label: "Lansia", description: "≥ 60 tahun", icon: HeartHandshake },
  { value: "Ibu Hamil", label: "Ibu Hamil", description: "Status medis aktif", icon: HeartPulse },
  { value: "Ibu Nifas", label: "Ibu Nifas", description: "Status medis aktif", icon: Heart },
  { value: "Ibu Menyusui", label: "Ibu Menyusui", description: "Status medis aktif", icon: Milk },
];

export const STATUS_KEAKTIFAN_OPTIONS: StatusKeaktifanOption[] = [
  {
    value: "Semua",
    label: "Semua Status",
    description: "Mencakup seluruh status keaktifan warga (Aktif, Meninggal, Pindah)",
    icon: Users,
  },
  {
    value: "Aktif",
    label: "Aktif",
    description: "Hanya warga dengan status kependudukan aktif di posyandu",
    icon: UserCheck,
  },
  {
    value: "Meninggal",
    label: "Meninggal",
    description: "Hanya warga yang telah tercatat berstatus meninggal dunia",
    icon: UserX,
  },
  {
    value: "Pindah",
    label: "Pindah",
    description: "Hanya warga yang telah berpindah domisili dari wilayah posyandu",
    icon: UserMinus,
  },
];

export const DOMISILI_OPTIONS: DomisiliOption[] = [
  {
    value: "SEMUA",
    label: "Semua Domisili",
    description: "Mencakup seluruh warga (Warga Asli dan Warga Luar)",
    icon: Users,
  },
  {
    value: "Warga Asli",
    label: "Warga Asli",
    description: "Warga asli yang berdomisili tetap di Desa Majasari",
    icon: Home,
  },
  {
    value: "Warga Luar",
    label: "Warga Luar",
    description: "Warga dari luar Desa Majasari (kontrak / tinggal bersama saudara)",
    icon: Compass,
  },
];

const RW_OPTIONS = [
  { value: "SEMUA", label: "Semua RW", description: "RW 01 – RW 05" },
  { value: "01", label: "RW 01", description: "Wilayah RW 01" },
  { value: "02", label: "RW 02", description: "Wilayah RW 02" },
  { value: "03", label: "RW 03", description: "Wilayah RW 03" },
  { value: "04", label: "RW 04", description: "Wilayah RW 04" },
  { value: "05", label: "RW 05", description: "Wilayah RW 05" },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Menghasilkan nama file sesuai ketentuan:
 * Data_Sasaran_[Sasaran]_[Status]_[Domisili]_[RW].xlsx / Data_Semua_Sasaran_[RW].xlsx
 */
export function buildFilename(
  sasaran: string,
  rw: string,
  format: FormatType,
  status?: string,
  domisili?: string
): string {
  const sasaranPart =
    sasaran === "SEMUA"
      ? "Semua_Sasaran"
      : `Sasaran_${sasaran.replace(/\s+/g, "_")}`;
  const rwPart = rw === "SEMUA" ? "Semua_RW" : `RW_${rw.padStart(2, "0")}`;
  const statusPart =
    status && status !== "Semua" && status !== "SEMUA" ? `_${status}` : "";
  const domisiliPart =
    domisili && domisili !== "SEMUA" && domisili !== "Semua Domisili"
      ? `_${domisili.replace(/\s+/g, "_")}`
      : "";
  return `Data_${sasaranPart}${statusPart}${domisiliPart}_${rwPart}.${format}`;
}

/**
 * Mendapatkan label tampilan untuk opsi sasaran yang dipilih.
 */
export function getSasaranLabel(sasaran: string): string {
  if (sasaran === "SEMUA") return "Semua Sasaran";
  return SASARAN_OPTIONS.find((s) => s.value === sasaran)?.label || sasaran;
}

/**
 * Mendapatkan label tampilan untuk opsi status keaktifan yang dipilih.
 */
export function getStatusKeaktifanLabel(status: string): string {
  if (status === "Semua" || status === "SEMUA") return "Semua Status";
  return STATUS_KEAKTIFAN_OPTIONS.find((s) => s.value === status)?.label || status;
}

/**
 * Mendapatkan label tampilan untuk opsi domisili yang dipilih.
 */
export function getDomisiliLabel(domisili: string): string {
  if (domisili === "SEMUA" || domisili === "Semua Domisili") return "Semua Domisili";
  return DOMISILI_OPTIONS.find((d) => d.value === domisili)?.label || domisili;
}

/**
 * Mendapatkan label tampilan untuk opsi RW yang dipilih.
 */
export function getRwLabel(rw: string): string {
  if (rw === "SEMUA") return "Semua RW";
  return RW_OPTIONS.find((r) => r.value === rw)?.label || `RW ${rw.padStart(2, "0")}`;
}

/**
 * Menghasilkan format subheader PDF:
 * [Pilihan Sasaran] | [Pilihan RW] | [Pilihan Status] | [Pilihan Domisili] | [Tanggal Dinamis]
 * Contoh:
 *   - Lansia | Semua RW | 3 Oktober 2026 (backward-compatible)
 *   - Semua Sasaran | Semua RW | Semua Status | 6 Oktober 2026
 *   - Balita | RW 01 | Aktif | 6 Oktober 2026
 *   - Dewasa | RW 02 | Aktif | Warga Asli | 6 Oktober 2026
 */
export function formatHeaderSasaranPdf(
  sasaran: string,
  rw: string,
  statusOrDate?: string | Date,
  domisiliOrDate?: string | Date,
  maybeDate?: Date
): string {
  const sasaranLabel = getSasaranLabel(sasaran);
  const rwLabel = getRwLabel(rw);

  let statusLabel: string | undefined = undefined;
  let domisiliLabel: string | undefined = undefined;
  let tanggalDate: Date = new Date();

  if (statusOrDate instanceof Date) {
    tanggalDate = statusOrDate;
  } else if (typeof statusOrDate === "string") {
    statusLabel = getStatusKeaktifanLabel(statusOrDate);
    if (domisiliOrDate instanceof Date) {
      tanggalDate = domisiliOrDate;
    } else if (typeof domisiliOrDate === "string") {
      domisiliLabel = getDomisiliLabel(domisiliOrDate);
      if (maybeDate instanceof Date) {
        tanggalDate = maybeDate;
      }
    }
  }

  const tanggalStr = tanggalDate.toLocaleDateString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const parts = [sasaranLabel, rwLabel];
  if (statusLabel) parts.push(statusLabel);
  if (domisiliLabel) parts.push(domisiliLabel);
  parts.push(tanggalStr);

  return parts.join(" | ");
}

/**
 * Menghasilkan label tanggal unduh (Bulan, Tahun) real-time.
 */
function getBulanTahun(): string {
  return new Date().toLocaleDateString("id-ID", {
    timeZone: "Asia/Jakarta",
    month: "long",
    year: "numeric",
  });
}

// ─── Step Indicator Component ─────────────────────────────────────────────────

function StepIndicator({ step }: { step: Step }) {
  const steps = [
    { num: 1, label: "Pilih Sasaran" },
    { num: 2, label: "Status Keaktifan" },
    { num: 3, label: "Domisili" },
    { num: 4, label: "Pilih Wilayah" },
    { num: 5, label: "Pilih Format" },
  ];

  return (
    <div className="flex items-center justify-center gap-0 pt-2 mb-6">
      {steps.map((s, i) => (
        <React.Fragment key={s.num}>
          <div className="flex flex-col items-center gap-1">
            <div
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition-all duration-300",
                step > s.num
                  ? "bg-green-600 text-white"
                  : step === s.num
                    ? "bg-green-600 text-white ring-4 ring-green-200"
                    : "bg-gray-100 text-gray-400 border border-gray-200"
              )}
            >
              {step > s.num ? <CheckCircle2 className="h-4 w-4" /> : s.num}
            </div>
            <span
              className={cn(
                "text-[10px] font-medium whitespace-nowrap",
                step >= s.num ? "text-green-700" : "text-gray-400"
              )}
            >
              {s.label}
            </span>
          </div>
          {i < steps.length - 1 && (
            <div
              className={cn(
                "h-0.5 w-8 sm:w-12 mb-4 transition-all duration-300",
                step > s.num ? "bg-green-500" : "bg-gray-200"
              )}
            />
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

// ─── Step 1: Pilih Sasaran ───────────────────────────────────────────────────

function Step1Sasaran({
  selected,
  onSelect,
  aturanStatusUsia,
}: {
  selected: string;
  onSelect: (val: string) => void;
  aturanStatusUsia?: readonly AturanStatusUsiaItem[] | null;
}) {
  const labels = buildStatusUsiaLabels(aturanStatusUsia);
  const dynamicOptions = SASARAN_OPTIONS.map((opt) =>
    USIA_SASARAN_KEYS.has(opt.value)
      ? {
          ...opt,
          description: labels.sasaranRangeLong[opt.value as KodeStatusUsia],
        }
      : opt,
  );
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 mb-4">
        <Users className="h-4 w-4 text-green-600" />
        <h3 className="text-sm font-semibold text-gray-800">
          Pilih Kategori Sasaran
        </h3>
      </div>

      {/* Semua Sasaran — baris penuh */}
      <button
        type="button"
        onClick={() => onSelect("SEMUA")}
        className={cn(
          "w-full flex items-center gap-2.5 rounded-xl border-2 px-3 py-2.5 text-left transition-all duration-200 cursor-pointer",
          selected === "SEMUA"
            ? "border-green-500 bg-green-50 shadow-sm"
            : "border-gray-200 bg-white hover:border-green-300 hover:bg-green-50/40"
        )}
      >
        <div
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors",
            selected === "SEMUA"
              ? "bg-green-600 text-white"
              : "bg-gray-100 text-gray-500"
          )}
        >
          <Users className="h-4 w-4 stroke-[1.75]" />
        </div>
        <div className="flex-1 min-w-0">
          <p
            className={cn(
              "text-xs font-semibold leading-tight",
              selected === "SEMUA" ? "text-green-800" : "text-gray-800"
            )}
          >
            Semua Sasaran
          </p>
          <p className="text-[10px] text-gray-400 leading-tight">
            Mencakup seluruh kategori sasaran usia dan kondisi medis
          </p>
        </div>
        {selected === "SEMUA" && (
          <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
        )}
      </button>

      {/* Grid 2-kolom untuk sasaran spesifik */}
      <div className="grid grid-cols-2 gap-2">
        {dynamicOptions.filter((o) => o.value !== "SEMUA").map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onSelect(opt.value)}
            className={cn(
              "flex items-center gap-2.5 rounded-xl border-2 px-3 py-2.5 text-left transition-all duration-200 cursor-pointer",
              selected === opt.value
                ? "border-green-500 bg-green-50 shadow-sm"
                : "border-gray-200 bg-white hover:border-green-300 hover:bg-green-50/40"
            )}
          >
            <div
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors",
                selected === opt.value
                  ? "bg-green-600 text-white"
                  : "bg-gray-100 text-gray-500"
              )}
            >
              <opt.icon className="h-4 w-4 stroke-[1.75]" />
            </div>
            <div className="min-w-0 flex-1">
              <p
                className={cn(
                  "text-xs font-semibold leading-tight",
                  selected === opt.value ? "text-green-800" : "text-gray-800"
                )}
              >
                {opt.label}
              </p>
              <p className="text-[10px] text-gray-400 leading-tight">
                {opt.description}
              </p>
            </div>
            {selected === opt.value && (
              <CheckCircle2 className="h-3.5 w-3.5 text-green-600 shrink-0" />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Step 2: Pilih Status Keaktifan ──────────────────────────────────────────

function Step2StatusKeaktifan({
  selected,
  onSelect,
}: {
  selected: string;
  onSelect: (val: string) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 mb-4">
        <Filter className="h-4 w-4 text-green-600" />
        <h3 className="text-sm font-semibold text-gray-800">
          Pilih Status Keaktifan
        </h3>
      </div>

      <div className="space-y-2.5">
        {STATUS_KEAKTIFAN_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            id={`download-sasaran-status-${opt.value.toLowerCase()}-btn`}
            onClick={() => onSelect(opt.value)}
            className={cn(
              "w-full flex items-center gap-2.5 rounded-xl border-2 px-3 py-2.5 text-left transition-all duration-200 cursor-pointer",
              selected === opt.value
                ? "border-green-500 bg-green-50 shadow-sm"
                : "border-gray-200 bg-white hover:border-green-300 hover:bg-green-50/40"
            )}
          >
            <div
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors",
                selected === opt.value
                  ? "bg-green-600 text-white"
                  : "bg-gray-100 text-gray-500"
              )}
            >
              <opt.icon className="h-4 w-4 stroke-[1.75]" />
            </div>
            <div className="flex-1 min-w-0">
              <p
                className={cn(
                  "text-xs font-semibold leading-tight",
                  selected === opt.value ? "text-green-800" : "text-gray-800"
                )}
              >
                {opt.label}
              </p>
              <p className="text-[10px] text-gray-400 leading-tight">{opt.description}</p>
            </div>
            {selected === opt.value && (
              <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Step 3: Pilih Domisili ──────────────────────────────────────────────────

function Step3Domisili({
  selected,
  onSelect,
}: {
  selected: string;
  onSelect: (val: string) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 mb-4">
        <Home className="h-4 w-4 text-green-600" />
        <h3 className="text-sm font-semibold text-gray-800">
          Pilih Domisili
        </h3>
      </div>

      <div className="space-y-2.5">
        {DOMISILI_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            id={`download-sasaran-domisili-${opt.value.toLowerCase().replace(/\s+/g, "-")}-btn`}
            onClick={() => onSelect(opt.value)}
            className={cn(
              "w-full flex items-center gap-2.5 rounded-xl border-2 px-3 py-2.5 text-left transition-all duration-200 cursor-pointer",
              selected === opt.value
                ? "border-green-500 bg-green-50 shadow-sm"
                : "border-gray-200 bg-white hover:border-green-300 hover:bg-green-50/40"
            )}
          >
            <div
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors",
                selected === opt.value
                  ? "bg-green-600 text-white"
                  : "bg-gray-100 text-gray-500"
              )}
            >
              <opt.icon className="h-4 w-4 stroke-[1.75]" />
            </div>
            <div className="flex-1 min-w-0">
              <p
                className={cn(
                  "text-xs font-semibold leading-tight",
                  selected === opt.value ? "text-green-800" : "text-gray-800"
                )}
              >
                {opt.label}
              </p>
              <p className="text-[10px] text-gray-400 leading-tight">{opt.description}</p>
            </div>
            {selected === opt.value && (
              <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Step 4: Pilih Wilayah ───────────────────────────────────────────────────

function Step4Wilayah({
  selected,
  onSelect,
}: {
  selected: string;
  onSelect: (val: string) => void;
}) {
  const { wilayah: wilayahOptions } = useWilayahOptions();
  const rwChoices = buildRwFilterOptions(wilayahOptions, {
    allValue: "SEMUA",
    allLabel: "Semua RW",
    includeDescription: true,
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 mb-4">
        <MapPin className="h-4 w-4 text-green-600" />
        <h3 className="text-sm font-semibold text-gray-800">
          Pilih Wilayah RW
        </h3>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {rwChoices.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onSelect(opt.value)}
            className={cn(
              "flex items-center gap-2.5 rounded-xl border-2 px-3 py-2.5 text-left transition-all duration-200 cursor-pointer",
              opt.value === "SEMUA" && "col-span-2",
              selected === opt.value
                ? "border-green-500 bg-green-50 shadow-sm"
                : "border-gray-200 bg-white hover:border-green-300 hover:bg-green-50/40"
            )}
          >
            <div
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold transition-colors",
                selected === opt.value
                  ? "bg-green-600 text-white"
                  : "bg-gray-100 text-gray-600"
              )}
            >
              {opt.value === "SEMUA" ? "ALL" : opt.value}
            </div>
            <div className="flex-1 min-w-0">
              <p
                className={cn(
                  "text-xs font-semibold leading-tight",
                  selected === opt.value ? "text-green-800" : "text-gray-800"
                )}
              >
                {opt.label}
              </p>
              <p className="text-[10px] text-gray-400 leading-tight">{opt.description}</p>
            </div>
            {selected === opt.value && (
              <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Step 5: Pilih Format ────────────────────────────────────────────────────

function Step5Format({
  selected,
  onSelect,
  selectedUkuran,
  onSelectUkuran,
  sasaran,
  statusKeaktifan,
  domisili,
  rw,
}: {
  selected: FormatType;
  onSelect: (val: FormatType) => void;
  selectedUkuran: UkuranKertas;
  onSelectUkuran: (ukuran: UkuranKertas) => void;
  sasaran: string;
  statusKeaktifan: string;
  domisili: string;
  rw: string;
}) {
  const sasaranLabel = getSasaranLabel(sasaran);
  const statusLabel = getStatusKeaktifanLabel(statusKeaktifan);
  const domisiliLabel = getDomisiliLabel(domisili);
  const rwLabel = getRwLabel(rw);

  const formats: {
    value: FormatType;
    label: string;
    ext: string;
    description: string;
    icon: React.ReactNode;
    columns?: string;
  }[] = [
      {
        value: "xlsx",
        label: "Excel",
        ext: ".xlsx",
        description:
          "Seluruh 16 kolom data warga (identik dengan Template Import)",
        icon: <FileSpreadsheet className="h-4 w-4" />,
        columns: "nama, nik, jenis_kelamin, rt_rw, domisili, no_kk, tanggal_lahir, status_keluarga, sasaran_individu, status_keaktifan_warga, status_pernikahan, no_hp, nama_ayah, nama_ibu, nama_pasangan, alamat",
      },
      {
        value: "pdf",
        label: "PDF",
        ext: ".pdf",
        description: "8 kolom ringkas: nama, nik, jenis_kelamin, rt_rw, domisili, no_kk, tanggal_lahir, status_keaktifan_warga",
        icon: <FileText className="h-4 w-4" />,
      },
    ];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 mb-4">
        <Download className="h-4 w-4 text-green-600" />
        <h3 className="text-sm font-semibold text-gray-800">Pilih Format File</h3>
      </div>

      {/* Ringkasan pilihan sebelumnya */}
      <div className="rounded-xl border border-green-200 bg-green-50/60 p-3 text-xs space-y-1">
        <p className="font-semibold text-green-800 text-xs">Ringkasan Unduhan:</p>
        <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-gray-700">
          <span>
            <span className="font-medium text-gray-500">Sasaran:</span>{" "}
            {sasaranLabel}
          </span>
          <span>
            <span className="font-medium text-gray-500">Status Keaktifan:</span>{" "}
            {statusLabel}
          </span>
          <span>
            <span className="font-medium text-gray-500">Domisili:</span>{" "}
            {domisiliLabel}
          </span>
          <span>
            <span className="font-medium text-gray-500">Wilayah:</span>{" "}
            {rwLabel}
          </span>
          <span>
            <span className="font-medium text-gray-500">Waktu Unduh:</span>{" "}
            {getBulanTahun()}
          </span>
        </div>
      </div>

      {/* Pilihan format */}
      <div className="grid grid-cols-2 gap-3">
        {formats.map((fmt) => (
          <button
            key={fmt.value}
            type="button"
            onClick={() => onSelect(fmt.value)}
            className={cn(
              "flex flex-col items-start gap-2 rounded-xl border-2 p-3 text-left transition-all duration-200 cursor-pointer",
              selected === fmt.value
                ? "border-green-500 bg-green-50 shadow-sm"
                : "border-gray-200 bg-white hover:border-green-300 hover:bg-green-50/40"
            )}
          >
            <div className="flex items-center justify-between w-full">
              <div
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-lg transition-colors",
                  selected === fmt.value
                    ? "bg-green-600 text-white"
                    : "bg-gray-100 text-gray-500"
                )}
              >
                {fmt.icon}
              </div>
              {selected === fmt.value && (
                <CheckCircle2 className="h-4 w-4 text-green-600" />
              )}
            </div>
            <div>
              <p
                className={cn(
                  "text-xs font-semibold leading-tight",
                  selected === fmt.value ? "text-green-800" : "text-gray-800"
                )}
              >
                {fmt.label}{" "}
                <span className="font-mono text-[10px] font-normal">{fmt.ext}</span>
              </p>
              <p className="text-[10px] text-gray-500 mt-1 leading-tight">
                {fmt.description}
              </p>
            </div>
          </button>
        ))}
      </div>

      {/* Sub-pilihan Ukuran Kertas (Hanya muncul saat format PDF dipilih) */}
      {selected === "pdf" && (
        <div className="space-y-1.5 pt-0.5 animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-800">
              Pilih Ukuran Kertas
            </span>
            <span className="text-[11px] font-medium text-green-700">
              Terpilih: {selectedUkuran}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {(["A4", "A5"] as const).map((ukuran) => {
              const isSelected = selectedUkuran === ukuran;
              return (
                <button
                  key={ukuran}
                  type="button"
                  id={`download-sasaran-ukuran-${ukuran.toLowerCase()}-btn`}
                  onClick={() => onSelectUkuran(ukuran)}
                  className={cn(
                    "flex items-center justify-between rounded-xl border-2 px-3 py-2.5 text-left transition-all duration-200 cursor-pointer",
                    isSelected
                      ? "border-green-500 bg-green-50 shadow-sm"
                      : "border-gray-200 bg-white hover:border-green-300 hover:bg-green-50/40"
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className={cn(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold transition-colors",
                        isSelected
                          ? "bg-green-600 text-white"
                          : "bg-gray-100 text-gray-600"
                      )}
                    >
                      {ukuran}
                    </div>
                    <div>
                      <p
                        className={cn(
                          "text-xs font-semibold leading-tight",
                          isSelected ? "text-green-800" : "text-gray-800"
                        )}
                      >
                        Kertas {ukuran}
                      </p>
                      <p className="text-[10px] text-gray-500 leading-tight">
                        {ukuran === "A4"
                          ? "Standar (210 × 297 mm)"
                          : "Ringkas (148 × 210 mm)"}
                      </p>
                    </div>
                  </div>
                  {isSelected && (
                    <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Preview nama file */}
      <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs">
        <span className="text-gray-500 font-medium">Nama file: </span>
        <span className="font-mono text-gray-800 font-semibold">
          {buildFilename(sasaran, rw, selected, statusKeaktifan, domisili)}
        </span>
      </div>
    </div>
  );
}

// ─── Main Modal Component ────────────────────────────────────────────────────

export function DownloadSasaranModal({
  isOpen,
  onClose,
  aturanStatusUsia,
}: DownloadSasaranModalProps) {
  const [step, setStep] = useState<Step>(1);
  const [selectedSasaran, setSelectedSasaran] = useState<string>("SEMUA");
  const [selectedStatusKeaktifan, setSelectedStatusKeaktifan] = useState<string>("Semua");
  const [selectedDomisili, setSelectedDomisili] = useState<string>("SEMUA");
  const [selectedRw, setSelectedRw] = useState<string>("SEMUA");
  const [selectedFormat, setSelectedFormat] = useState<FormatType>("xlsx");
  const [selectedUkuranKertas, setSelectedUkuranKertas] = useState<UkuranKertas>("A4");
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  // Reset saat modal ditutup/dibuka
  const handleClose = () => {
    setStep(1);
    setSelectedSasaran("SEMUA");
    setSelectedStatusKeaktifan("Semua");
    setSelectedDomisili("SEMUA");
    setSelectedRw("SEMUA");
    setSelectedFormat("xlsx");
    setSelectedUkuranKertas("A4");
    setIsDownloading(false);
    setDownloadError(null);
    onClose();
  };

  const handleNext = () => {
    if (step < 5) setStep((prev) => (prev + 1) as Step);
  };

  const handleBack = () => {
    if (step > 1) setStep((prev) => (prev - 1) as Step);
    setDownloadError(null);
  };

  const handleSelectFormat = (val: FormatType) => {
    setSelectedFormat(val);
    if (val === "pdf") {
      setSelectedUkuranKertas("A4");
    }
  };

  // ─── Download Excel via API ───────────────────────────────────────────────
  const handleDownloadExcel = async () => {
    setIsDownloading(true);
    setDownloadError(null);
    try {
      const params = new URLSearchParams({
        sasaran: selectedSasaran,
        status_keaktifan: selectedStatusKeaktifan,
        domisili: selectedDomisili,
        rw: selectedRw,
        format: "xlsx",
      });
      const res = await fetchClient(
        `/api/bidan/master-warga/download-sasaran?${params.toString()}`,
        {
          cache: "no-store",
          retries: 1,
          timeoutMs: 45_000,
          errorContext: "bidan/download-sasaran-xlsx",
        }
      );
      if (!res.ok) {
        const json = await readJsonSafely<{ error?: string; message?: string }>(res);
        throw new Error(
          extractResponseErrorMessage(json, `Gagal mengunduh file (Status ${res.status}).`)
        );
      }
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = buildFilename(
        selectedSasaran,
        selectedRw,
        "xlsx",
        selectedStatusKeaktifan,
        selectedDomisili
      );
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(blobUrl);
      handleClose();
    } catch (err) {
      console.error("[DownloadSasaran] Excel Error:", err);
      setDownloadError(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat mengunduh file Excel.",
          "bidan/download-sasaran-xlsx"
        )
      );
    } finally {
      setIsDownloading(false);
    }
  };

  // ─── Download PDF via jsPDF (client-side) ────────────────────────────────
  const handleDownloadPdf = async () => {
    setIsDownloading(true);
    setDownloadError(null);
    try {
      // Ambil data warga riil langsung dari endpoint khusus ekspor download-sasaran (format=json)
      const params = new URLSearchParams({
        sasaran: selectedSasaran,
        status_keaktifan: selectedStatusKeaktifan,
        domisili: selectedDomisili,
        rw: selectedRw,
        format: "json",
      });

      const res = await fetchClient(
        `/api/bidan/master-warga/download-sasaran?${params.toString()}`,
        {
          cache: "no-store",
          retries: 1,
          timeoutMs: 45_000,
          errorContext: "bidan/download-sasaran-pdf",
        }
      );
      if (!res.ok) {
        const errJson = await readJsonSafely<{ error?: string; message?: string }>(res);
        throw new Error(
          extractResponseErrorMessage(errJson, `Gagal mengambil data (Status ${res.status}).`)
        );
      }
      const json = await readJsonSafely<{
        success?: boolean;
        error?: string;
        message?: string;
        data?: Array<{
          nama: string;
          nik: string;
          jenis_kelamin: string;
          rt_rw: string;
          domisili?: string;
          no_kk: string;
          tanggal_lahir: string;
          status_keaktifan_warga: string;
        }>;
      }>(res);
      if (!json?.success || !Array.isArray(json.data))
        throw new Error(extractResponseErrorMessage(json, "Gagal memuat data warga."));

      const wargaList: Array<{
        nama: string;
        nik: string;
        jenis_kelamin: string;
        rt_rw: string;
        domisili?: string;
        no_kk: string;
        tanggal_lahir: string;
        status_keaktifan_warga: string;
      }> = json.data;

      // Import jsPDF secara dinamis (client-side only)
      const { default: jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;

      const isA4 = selectedUkuranKertas === "A4";

      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: isA4 ? "a4" : "a5",
      });

      // ── Header Dokumen Sesuai Hierarki Standar Posyandu ───────────────────────
      const pageWidth = doc.internal.pageSize.getWidth();
      const marginLeft = isA4 ? 14 : 8;
      const marginRight = isA4 ? 14 : 8;

      // 1. Judul Utama: POSYANDU SIDA MUKTI (ukuran besar, huruf kapital, tebal, posisi tengah)
      doc.setFont("helvetica", "bold");
      doc.setFontSize(isA4 ? 16 : 13);
      doc.setTextColor(17, 24, 39);
      doc.text("POSYANDU SIDA MUKTI", pageWidth / 2, isA4 ? 16 : 13, {
        align: "center",
      });

      // 2. Sub-header/Alamat: Majasari, Bukateja, Purbalingga, 53382 (posisi tengah)
      doc.setFont("helvetica", "normal");
      doc.setFontSize(isA4 ? 9.5 : 8);
      doc.setTextColor(55, 65, 81);
      doc.text("Majasari, Bukateja, Purbalingga, 53382", pageWidth / 2, isA4 ? 22 : 18, {
        align: "center",
      });

      // 3. Pemisah: Garis horizontal hitam tebal melintang penuh di bawah alamat
      doc.setDrawColor(31, 41, 55);
      doc.setLineWidth(isA4 ? 0.65 : 0.5);
      doc.line(marginLeft, isA4 ? 26.5 : 22, pageWidth - marginRight, isA4 ? 26.5 : 22);

      // 4. Judul Dokumen: Data Sasaran Warga (tebal, posisi tengah)
      doc.setFont("helvetica", "bold");
      doc.setFontSize(isA4 ? 13 : 10.5);
      doc.setTextColor(17, 24, 39);
      doc.text("Data Sasaran Warga", pageWidth / 2, isA4 ? 34.5 : 28, {
        align: "center",
      });

      // 5. Sub-header Filter & Tanggal Cetak Dinamis: [Pilihan Sasaran] | [Pilihan RW] | [Pilihan Status] | [Pilihan Domisili] | [Tanggal Dinamis]
      const subheaderTeks = formatHeaderSasaranPdf(
        selectedSasaran,
        selectedRw,
        selectedStatusKeaktifan,
        selectedDomisili
      );
      doc.setFont("helvetica", "normal");
      doc.setFontSize(isA4 ? 9.5 : 8);
      doc.setTextColor(75, 85, 99);
      doc.text(subheaderTeks, pageWidth / 2, isA4 ? 40 : 33, {
        align: "center",
      });

      // ── Tabel Data ──────────────────────────────────────────────────────────
      const tableHeaders = [
        "No.",
        "Nama",
        "NIK",
        "Jenis\nKelamin",
        "RT/RW",
        "Domisili",
        "No. KK",
        "Tgl. Lahir",
        "Status\nKeaktifan",
      ];

      const tableRows = wargaList.map((w, i) => {
        const tgl =
          w.tanggal_lahir
            ? new Date(w.tanggal_lahir).toLocaleDateString("id-ID", {
              timeZone: "Asia/Jakarta",
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            })
            : "-";
        const jkFormatted =
          w.jenis_kelamin === "LAKI_LAKI" ||
            w.jenis_kelamin === "Laki-laki" ||
            w.jenis_kelamin === "Laki-Laki"
            ? "Laki-Laki"
            : w.jenis_kelamin === "PEREMPUAN" || w.jenis_kelamin === "Perempuan"
              ? "Perempuan"
              : w.jenis_kelamin || "-";
        return [
          String(i + 1),
          w.nama,
          w.nik,
          jkFormatted,
          w.rt_rw,
          w.domisili || "Warga Asli",
          w.no_kk,
          tgl,
          w.status_keaktifan_warga,
        ];
      });

      autoTable(doc, {
        head: [tableHeaders],
        body: tableRows,
        startY: isA4 ? 46 : 38,
        styles: {
          fontSize: isA4 ? 7.5 : 5.2,
          cellPadding: isA4
            ? { top: 1.5, right: 1, bottom: 1.5, left: 1 }
            : { top: 1, right: 0.8, bottom: 1, left: 0.8 },
          font: "helvetica",
          textColor: [10, 10, 10],
          lineColor: [60, 60, 60],
          lineWidth: isA4 ? 0.35 : 0.25,
          fillColor: [255, 255, 255],
          halign: "center",
          valign: "middle",
          overflow: "visible",
        },
        headStyles: {
          fillColor: [243, 244, 246], // Abu-abu terang (#f3f4f6)
          textColor: [10, 10, 10],
          fontStyle: "bold",
          fontSize: isA4 ? 7.5 : 5.2,
          halign: "center",
          valign: "middle",
          lineColor: [30, 30, 30],
          lineWidth: isA4 ? 0.5 : 0.35,
          overflow: "linebreak",
        },
        alternateRowStyles: {
          fillColor: [255, 255, 255],
        },
        // Total lebar konten A4 portrait: 210 - 14 (kiri) - 14 (kanan) = 182mm
        // 9 + 38 + 26.5 + 18 + 12 + 17 + 26.5 + 17.5 + 17.5 = 182mm ✓
        // Total lebar konten A5 portrait: 148 - 8 (kiri) - 8 (kanan) = 132mm
        // 6.5 + 28.5 + 18.5 + 13 + 8.5 + 12.5 + 18.5 + 13 + 13 = 132mm ✓
        columnStyles: isA4
          ? {
            0: { cellWidth: 9, halign: "center", valign: "middle", overflow: "visible" },
            1: { cellWidth: 38, halign: "center", valign: "middle", overflow: "linebreak" },
            2: { cellWidth: 26.5, halign: "center", valign: "middle", overflow: "visible" },
            3: { cellWidth: 18, halign: "center", valign: "middle", overflow: "visible" },
            4: { cellWidth: 12, cellPadding: { top: 1.5, right: 0.8, bottom: 1.5, left: 0.8 }, halign: "center", valign: "middle", overflow: "visible" },
            5: { cellWidth: 17, halign: "center", valign: "middle", overflow: "visible" },
            6: { cellWidth: 26.5, halign: "center", valign: "middle", overflow: "visible" },
            7: { cellWidth: 17.5, halign: "center", valign: "middle", overflow: "visible" },
            8: { cellWidth: 17.5, halign: "center", valign: "middle", overflow: "visible" },
          }
          : {
            0: { cellWidth: 6.5, halign: "center", valign: "middle", overflow: "visible" },
            1: { cellWidth: 28.5, halign: "center", valign: "middle", overflow: "linebreak" },
            2: { cellWidth: 18.5, halign: "center", valign: "middle", overflow: "visible" },
            3: { cellWidth: 13, halign: "center", valign: "middle", overflow: "visible" },
            4: { cellWidth: 8.5, cellPadding: { top: 1, right: 0.5, bottom: 1, left: 0.5 }, halign: "center", valign: "middle", overflow: "visible" },
            5: { cellWidth: 12.5, halign: "center", valign: "middle", overflow: "visible" },
            6: { cellWidth: 18.5, halign: "center", valign: "middle", overflow: "visible" },
            7: { cellWidth: 13, halign: "center", valign: "middle", overflow: "visible" },
            8: { cellWidth: 13, halign: "center", valign: "middle", overflow: "visible" },
          },
        didParseCell: (data) => {
          if (data.section === "body") {
            if (data.column.index === 1) {
              data.cell.styles.overflow = "linebreak";
            } else {
              data.cell.styles.overflow = "visible";
            }
          }
        },
        margin: { top: 20, left: marginLeft, right: marginRight },
      });

      // Simpan file
      const filename = buildFilename(
        selectedSasaran,
        selectedRw,
        "pdf",
        selectedStatusKeaktifan,
        selectedDomisili
      );
      doc.save(filename);
      handleClose();
    } catch (err) {
      console.error("[DownloadSasaran] PDF Error:", err);
      setDownloadError(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat mengunduh file PDF.",
          "bidan/download-sasaran-pdf"
        )
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handleDownload = () => {
    if (selectedFormat === "xlsx") {
      handleDownloadExcel();
    } else {
      handleDownloadPdf();
    }
  };

  const canGoNext =
    step === 1
      ? !!selectedSasaran
      : step === 2
        ? !!selectedStatusKeaktifan
        : step === 3
          ? !!selectedDomisili
          : step === 4
            ? !!selectedRw
            : true;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      closeOnBackdropClick={false}
      closeOnEsc={false}
      hideCloseButton={true}
      title={
        <div
          className="flex items-center gap-2.5 font-[family-name:var(--font-roboto)]"
          style={{ fontFamily: "var(--font-roboto), sans-serif" }}
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-green-50 text-green-600 border border-green-200">
            <Download className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-gray-900 leading-tight">
              Download Sasaran
            </h2>
            <p className="text-xs text-gray-500 font-normal mt-0.5">
              Unduh data warga berdasarkan sasaran dan wilayah pilihan
            </p>
          </div>
        </div>
      }
      className="max-w-lg font-[family-name:var(--font-roboto)]"
      footer={
        <div
          className="flex justify-between items-center font-[family-name:var(--font-roboto)]"
          style={{ fontFamily: "var(--font-roboto), sans-serif" }}
        >
          <Button
            type="button"
            id="download-sasaran-kembali-btn"
            variant="outline"
            size="sm"
            onClick={step === 1 ? handleClose : handleBack}
            disabled={isDownloading}
            className="flex items-center gap-1.5"
          >
            <ChevronLeft className="h-4 w-4" />
            {step === 1 ? "Batal" : "Kembali"}
          </Button>

          {step < 5 ? (
            <Button
              type="button"
              id={`download-sasaran-lanjut-step${step}-btn`}
              variant="default"
              size="sm"
              onClick={handleNext}
              disabled={!canGoNext}
              className="flex items-center gap-1.5"
            >
              Lanjut
              <ChevronRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              type="button"
              id="download-sasaran-submit-btn"
              variant="default"
              size="sm"
              onClick={handleDownload}
              disabled={isDownloading}
              className="flex items-center gap-1.5"
            >
              {isDownloading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Menyiapkan File…
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  Download {selectedFormat.toUpperCase()}
                </>
              )}
            </Button>
          )}
        </div>
      }
    >
      <div
        className="space-y-4 text-xs font-[family-name:var(--font-roboto)]"
        style={{ fontFamily: "var(--font-roboto), sans-serif" }}
      >
        {/* Step Indicator */}
        <StepIndicator step={step} />

        {/* Step Content */}
        <div className="min-h-[280px]">
          {step === 1 && (
            <Step1Sasaran
              selected={selectedSasaran}
              onSelect={setSelectedSasaran}
              aturanStatusUsia={aturanStatusUsia}
            />
          )}
          {step === 2 && (
            <Step2StatusKeaktifan
              selected={selectedStatusKeaktifan}
              onSelect={setSelectedStatusKeaktifan}
            />
          )}
          {step === 3 && (
            <Step3Domisili
              selected={selectedDomisili}
              onSelect={setSelectedDomisili}
            />
          )}
          {step === 4 && (
            <Step4Wilayah
              selected={selectedRw}
              onSelect={setSelectedRw}
            />
          )}
          {step === 5 && (
            <Step5Format
              selected={selectedFormat}
              onSelect={handleSelectFormat}
              selectedUkuran={selectedUkuranKertas}
              onSelectUkuran={setSelectedUkuranKertas}
              sasaran={selectedSasaran}
              statusKeaktifan={selectedStatusKeaktifan}
              domisili={selectedDomisili}
              rw={selectedRw}
            />
          )}
        </div>

        {/* Error */}
        {downloadError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-900 text-xs">
            <span className="shrink-0 font-bold">⚠</span>
            <div>
              <strong className="font-semibold block">Gagal Mengunduh:</strong>
              <span>{downloadError}</span>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
