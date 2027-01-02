"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  Printer,
  Search,
  Eye,
  PhoneCall,
  X,
  Filter,
  Clock,
  AlertCircle,
  Clock3,
  Loader2,
  Calendar,
  RotateCcw,
  Users,
  ChevronDown,
  ArrowUpDown,
  MapPin,
  Home,
  Layers,
  Info,
} from "lucide-react";

/**
 * Helper: cek apakah suatu NIK merupakan NIK Sementara.
 * NIK Sementara diawali prefix '99' (2 digit kode khusus di luar wilayah Dukcapil).
 * _Global/02.md §1.2, _Global/03.md §21.1, §21.2
 */
export function isNikSementara(nik: string | null | undefined): boolean {
  if (!nik) return false;
  return nik.startsWith("99");
}

/**
 * Komponen inline badge NIK Sementara.
 * Ditampilkan di sebelah NIK apabila NIK merupakan NIK Sementara.
 * _Global/03.md §21.1: wajib pada seluruh halaman/modul yang menampilkan field nik.
 * _Global/03.md §21.2: representasi visual badge kuning.
 */
export function NikSementaraBadge({ className }: { className?: string } = {}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border border-yellow-300 bg-yellow-50 px-1.5 py-0.5 text-[9px] font-semibold text-yellow-700 leading-none shrink-0",
        className
      )}
    >
      NIK Sementara
    </span>
  );
}

import { TabNavigation, type TabNavigationItem } from "@/components/tab-navigation";
import {
  formatHeaderSyncTimeWib,
  useRegisterHeaderSync,
} from "@/components/header-sync-provider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DatepickerDMY } from "@/components/ui/datepicker-dmy";
import {
  OperationalCardSkeleton,
  OP_REVEAL_DELAY,
  cardStaggerStyle,
  revealStyle,
  skeletonStaggerStyle,
} from "@/components/ui/stagger";
import {
  StrukAntreanModal,
  type StrukAntreanData,
} from "@/components/pendaftaran/struk-antrean-modal";
import type { QueueStatus } from "@/types/queue";
import type { QueueDeskEntry } from "@/server/data";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
  safeAbortController,
} from "@/lib/fetch-client";
import { cn, getTodayJakartaDateString } from "@/lib/utils";
import {
  buildSasaranFilterOptions,
  type AturanStatusUsiaItem,
} from "@/lib/status-usia-config";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import {
  buildRtFilterOptions,
  buildRwFilterOptions,
  matchesRtFilter,
  matchesRwFilter,
  parseRtRwParts,
} from "@/lib/wilayah-config";

interface CardActionButtonProps {
  id: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  className?: string;
  tooltipAlign?: "right" | "center" | "left";
  "aria-label"?: string;
  disabled?: boolean;
}

/**
 * Tombol aksi kartu berupa outline icon button dengan tooltip hover & touch.
 * Mengikuti _Global/03.md §16.1 & Dokumen Spesifik §2.5.
 * Hanya menggunakan custom tooltip (tanpa atribut title browser) untuk mencegah kemunculan tooltip ganda.
 */
function CardActionButton({
  id,
  label,
  icon,
  onClick,
  className,
  tooltipAlign = "center",
  "aria-label": ariaLabel,
  disabled,
}: CardActionButtonProps) {
  const [showTooltip, setShowTooltip] = useState(false);

  return (
    <div className="relative inline-flex">
      <button
        type="button"
        id={id}
        aria-label={ariaLabel ?? label}
        disabled={disabled}
        onClick={onClick}
        onMouseEnter={() => !disabled && setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        onFocus={() => !disabled && setShowTooltip(true)}
        onBlur={() => setShowTooltip(false)}
        onTouchStart={() => !disabled && setShowTooltip((prev) => !prev)}
        className={cn(
          "inline-flex h-9 w-9 items-center justify-center rounded-lg border border-input bg-background",
          "text-muted-foreground shadow-2xs transition-all duration-200 ease-in-out",
          "hover:border-primary/40 hover:bg-accent hover:text-foreground",
          "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1",
          "active:scale-95 shrink-0",
          "disabled:pointer-events-none disabled:opacity-50",
          className
        )}
      >
        {icon}
      </button>

      {showTooltip && !disabled && (
        <div
          role="tooltip"
          className={cn(
            "pointer-events-none absolute bottom-full z-50 mb-1.5 whitespace-nowrap rounded-md bg-gray-800 px-2 py-1 text-[11px] font-medium text-white shadow-lg animate-in fade-in zoom-in-95 duration-150",
            tooltipAlign === "right"
              ? "right-0"
              : tooltipAlign === "left"
                ? "left-0"
                : "left-1/2 -translate-x-1/2"
          )}
        >
          {label}
          <span
            className={cn(
              "absolute top-full border-4 border-transparent border-t-gray-800",
              tooltipAlign === "right"
                ? "right-2.5"
                : tooltipAlign === "left"
                  ? "left-2.5"
                  : "left-1/2 -translate-x-1/2"
            )}
          />
        </div>
      )}
    </div>
  );
}

/**
 * 2 Tab Canonical Meja Pendaftaran — Menu Riwayat Pendaftaran
 * Selaras dengan pola penggabungan Data Riwayat K2 / K3:
 * 1. Data Pendaftaran (gabungan Antrean Hari Ini + histori pendaftaran dengan filter Periode)
 * 2. Antrean Dilewati (khusus operasional Panggil Ulang hari berjalan)
 */
export const RIWAYAT_PENDAFTARAN_TABS: readonly TabNavigationItem[] = [
  { id: "data-pendaftaran", label: "Data Pendaftaran" },
  { id: "antrean-dilewati", label: "Antrean Dilewati" },
] as const;

export const STATUS_FILTER_LABELS: Record<string, string> = {
  ALL: "Semua",
  MENUNGGU: "Menunggu",
  DIPANGGIL: "Dipanggil",
  SEDANG_DIPERIKSA: "Sedang Diperiksa",
  SELESAI: "Selesai",
  DILEWATI: "Dilewati",
};

/**
 * Mendukung ID tab kanonik baru sekaligus nilai lama untuk kompatibilitas mundur.
 */
export type RiwayatPendaftaranTabId =
  | "data-pendaftaran"
  | "antrean-dilewati"
  | "antrean-hari-ini"
  | "arsip-pendaftaran";

export type PendaftaranPeriodeFilter = "HARI_INI" | "MTD" | "YTD" | "SEMUA";

function resolveEffectiveTab(
  tab: RiwayatPendaftaranTabId,
): "data-pendaftaran" | "antrean-dilewati" {
  return tab === "antrean-dilewati" ? "antrean-dilewati" : "data-pendaftaran";
}

function resolveInitialPeriode(
  rawTab: RiwayatPendaftaranTabId,
  initialPeriode?: PendaftaranPeriodeFilter,
): PendaftaranPeriodeFilter {
  if (initialPeriode) return initialPeriode;
  if (rawTab === "arsip-pendaftaran") return "MTD";
  return "HARI_INI";
}

const TODAY_STATUS_OPTIONS = [
  { value: "ALL", label: "Semua" },
  { value: "MENUNGGU", label: "Menunggu" },
  { value: "DIPANGGIL", label: "Dipanggil" },
  { value: "SEDANG_DIPERIKSA", label: "Sedang Diperiksa" },
  { value: "SELESAI", label: "Selesai" },
] as const;

const HISTORICAL_STATUS_OPTIONS = [
  { value: "ALL", label: "Semua" },
  { value: "MENUNGGU", label: "Menunggu" },
  { value: "DIPANGGIL", label: "Dipanggil" },
  { value: "SEDANG_DIPERIKSA", label: "Sedang Diperiksa" },
  { value: "SELESAI", label: "Selesai" },
  { value: "DILEWATI", label: "Dilewati" },
] as const;

const KLUSTER_FILTER_OPTIONS = [
  { value: "", label: "Semua Kluster" },
  { value: "KLUSTER_2", label: "Kluster 2 (A)" },
  { value: "KLUSTER_3", label: "Kluster 3 (B)" },
] as const;

const DOMISILI_FILTER_OPTIONS = [
  { value: "", label: "Semua Domisili" },
  { value: "Warga Asli", label: "Warga Asli" },
  { value: "Warga Luar", label: "Warga Luar" },
] as const;

const ARSIP_SORT_OPTIONS = [
  { value: "terbaru", label: "Terbaru ke Terlama" },
  { value: "terlama", label: "Terlama ke Terbaru" },
  { value: "nomor", label: "Nomor Antrean" },
  { value: "nama-az", label: "Nama A-Z" },
] as const;

export type ArchiveSortOrder = (typeof ARSIP_SORT_OPTIONS)[number]["value"];

function normalizeKlusterFilterValue(
  raw?: string | null,
): "KLUSTER_2" | "KLUSTER_3" | null {
  const normalized = raw?.trim().toUpperCase() ?? "";
  if (normalized === "KLUSTER_2" || normalized === "K2" || normalized === "A") {
    return "KLUSTER_2";
  }
  if (normalized === "KLUSTER_3" || normalized === "K3" || normalized === "B") {
    return "KLUSTER_3";
  }
  return null;
}

function normalizeDomisiliFilterValue(
  raw?: string | null,
): "Warga Asli" | "Warga Luar" | null {
  const normalized = raw?.trim().toUpperCase() ?? "";
  if (normalized === "WARGA ASLI" || normalized === "WARGA_ASLI") {
    return "Warga Asli";
  }
  if (normalized === "WARGA LUAR" || normalized === "WARGA_LUAR") {
    return "Warga Luar";
  }
  return null;
}

/**
 * Pengurutan data Tab Arsip Pendaftaran agar konsisten antara server dan browser.
 */
export function sortArchiveQueues(
  items: QueueDeskEntry[],
  sortOrder: ArchiveSortOrder,
): QueueDeskEntry[] {
  return [...items].sort((left, right) => {
    if (sortOrder === "terlama") {
      const dateDiff = (left.tanggalDaftar ?? "").localeCompare(
        right.tanggalDaftar ?? "",
      );
      if (dateDiff !== 0) return dateDiff;
      const leftTime = left.waktuDaftar ? new Date(left.waktuDaftar).getTime() : 0;
      const rightTime = right.waktuDaftar ? new Date(right.waktuDaftar).getTime() : 0;
      if (leftTime !== rightTime) return leftTime - rightTime;
      return (left.registrationId ?? 0) - (right.registrationId ?? 0);
    }

    if (sortOrder === "nomor") {
      if (left.category !== right.category) {
        return left.category.localeCompare(right.category);
      }
      const numDiff = left.queueNumber - right.queueNumber;
      if (numDiff !== 0) return numDiff;
      const dateDiff = (right.tanggalDaftar ?? "").localeCompare(
        left.tanggalDaftar ?? "",
      );
      if (dateDiff !== 0) return dateDiff;
      return (right.registrationId ?? 0) - (left.registrationId ?? 0);
    }

    if (sortOrder === "nama-az") {
      const nameDiff = (left.residentName ?? "").localeCompare(
        right.residentName ?? "",
        "id",
        { sensitivity: "base" },
      );
      if (nameDiff !== 0) return nameDiff;
      const dateDiff = (right.tanggalDaftar ?? "").localeCompare(
        left.tanggalDaftar ?? "",
      );
      if (dateDiff !== 0) return dateDiff;
      return (right.registrationId ?? 0) - (left.registrationId ?? 0);
    }

    // Default: "terbaru" (tanggal desc, waktu daftar desc, id desc)
    const dateDiff = (right.tanggalDaftar ?? "").localeCompare(
      left.tanggalDaftar ?? "",
    );
    if (dateDiff !== 0) return dateDiff;
    const leftTime = left.waktuDaftar ? new Date(left.waktuDaftar).getTime() : 0;
    const rightTime = right.waktuDaftar ? new Date(right.waktuDaftar).getTime() : 0;
    if (rightTime !== leftTime) return rightTime - leftTime;
    return (right.registrationId ?? 0) - (left.registrationId ?? 0);
  });
}

export interface FilterArsipSafeguardOptions {
  status?: string;
  sasaran?: string;
  tanggalDari?: string;
  tanggalSampai?: string;
  search?: string;
  periode?: PendaftaranPeriodeFilter;
  rw?: string;
  rt?: string;
  kluster?: string;
  domisili?: string;
  sort?: ArchiveSortOrder;
}

export const PERIODE_PENDAFTARAN_OPTIONS = [
  { value: "HARI_INI", label: "Hari Ini" },
  { value: "MTD", label: "MTD (Month-to-Date)" },
  { value: "YTD", label: "YTD (Year-to-Date)" },
  { value: "SEMUA", label: "Semua" },
] as const;

/**
 * Client-side safeguard filtering untuk Data Pendaftaran (historis & lintas hari).
 * Memastikan presisi penyaringan instan di memori browser dengan batas atas inklusif
 * sampai hari operasional berjalan (<= todayStr zona Asia/Jakarta):
 * 1. Filter status:
 *    - Jika status spesifik dipilih, hanya data dengan status sesuai yang lolos (status aktif dibatasi hari ini).
 *    - Jika status = "ALL", hari sebelumnya hanya meloloskan SELESAI/DILEWATI, sedangkan hari ini meloloskan semua status.
 * 2. Filter sasaran: Exact match case-insensitive terhadap snapshot sasaranIndividu.
 * 3. Filter RW/RT: Pencocokan presisi terhadap snapshot rtRw (bukan substring longgar).
 * 4. Filter kluster/jalur antrean: Prefix nomor antrean A (Kluster 2) / B (Kluster 3).
 * 5. Filter domisili: Warga Asli / Warga Luar (exact match ternormalisasi).
 * 6. Filter rentang tanggal: Prioritas rentang tanggal kustom (tanggalDari/tanggalSampai).
 *    Jika kosong, saring berdasarkan pilihan periode aktif (HARI_INI, MTD, YTD, atau SEMUA) inklusif hari ini.
 * 7. Filter search: Awalan (startsWith) nomor antrean / nama warga, contains untuk NIK / KK.
 * 8. Pengurutan opsional selaras dengan backend bila `sort` diberikan.
 */
export function filterArsipClientSafeguard(
  items: QueueDeskEntry[],
  filters: FilterArsipSafeguardOptions
): QueueDeskEntry[] {
  const seenIds = new Set<string>();
  const debouncedSearch = (filters.search ?? "").trim().toLowerCase();
  const targetSasaran = (filters.sasaran ?? "").trim().toLowerCase();
  const statusFilter = filters.status ?? "ALL";
  const targetKluster = normalizeKlusterFilterValue(filters.kluster);
  const targetDomisili = normalizeDomisiliFilterValue(filters.domisili);
  const { tanggalDari, tanggalSampai, periode, rw, rt } = filters;

  const todayStr = getTodayJakartaDateString();
  const currentYear = todayStr.substring(0, 4);
  const currentMonth = todayStr.substring(5, 7);
  const startOfMonthStr = `${currentYear}-${currentMonth}-01`;
  const startOfYearStr = `${currentYear}-01-01`;

  const filtered = items.filter((item) => {
    if (seenIds.has(item.id)) return false;
    seenIds.add(item.id);

    const itemDate =
      (item.tanggalDaftar && /^\d{4}-\d{2}-\d{2}/.test(item.tanggalDaftar)
        ? item.tanggalDaftar.substring(0, 10)
        : null) ||
      (item.waktuDaftar && /^\d{4}-\d{2}-\d{2}/.test(item.waktuDaftar)
        ? item.waktuDaftar.substring(0, 10)
        : null);

    // Safeguard 1: Status adaptif (hari sebelumnya hanya SELESAI/DILEWATI; hari ini semua status)
    if (statusFilter && statusFilter !== "ALL") {
      if (item.status !== statusFilter) {
        return false;
      }
      if (
        (statusFilter === "MENUNGGU" ||
          statusFilter === "DIPANGGIL" ||
          statusFilter === "SEDANG_DIPERIKSA") &&
        itemDate !== todayStr
      ) {
        return false;
      }
    } else if (itemDate && itemDate < todayStr) {
      if (item.status !== "SELESAI" && item.status !== "DILEWATI") {
        return false;
      }
    }

    // Safeguard 2: Sasaran individu saat daftar (exact match case-insensitive)
    if (targetSasaran) {
      const itemSasaran = (item.sasaranIndividu ?? "").trim().toLowerCase();
      if (itemSasaran !== targetSasaran) {
        return false;
      }
    }

    // Safeguard 3: Filter RW dan RT presisi (mengacu snapshot rtRw)
    if (!matchesRwFilter(item.rtRw, rw)) {
      return false;
    }
    if (!matchesRtFilter(item.rtRw, rt)) {
      return false;
    }

    // Safeguard 4: Filter kluster / jalur antrean (prefix A / B)
    if (targetKluster) {
      const expectedPrefix = targetKluster === "KLUSTER_2" ? "A" : "B";
      const receipt = (item.receiptNumber ?? "").trim().toUpperCase();
      const matchesKluster = receipt
        ? receipt.startsWith(expectedPrefix)
        : item.category === targetKluster;
      if (!matchesKluster) {
        return false;
      }
    }

    // Safeguard 5: Filter domisili
    if (targetDomisili) {
      const itemDomisili = normalizeDomisiliFilterValue(item.domisili);
      if (itemDomisili !== targetDomisili) {
        return false;
      }
    }

    // Safeguard 6: Rentang tanggal pendaftaran (YYYY-MM-DD) — inklusif hari operasional berjalan (<= todayStr)
    if (tanggalDari || tanggalSampai) {
      if (!itemDate) return false;
      if (tanggalDari && itemDate < tanggalDari) return false;
      if (tanggalSampai && itemDate > tanggalSampai) return false;
      if (itemDate > todayStr) return false;
    } else if (periode) {
      if (!itemDate) return false;
      if (itemDate > todayStr) return false;
      if (periode === "HARI_INI") {
        if (itemDate !== todayStr) return false;
      } else if (periode === "MTD") {
        if (itemDate < startOfMonthStr) return false;
      } else if (periode === "YTD") {
        if (itemDate < startOfYearStr) return false;
      }
      // SEMUA: seluruh data historis dan hari ini (<= todayStr)
    }

    // Safeguard 7: Prefix match (Nomor Antrean & Nama Warga), substring match (NIK & KK)
    if (debouncedSearch) {
      const matchQueueNumber = item.receiptNumber
        .toLowerCase()
        .startsWith(debouncedSearch);
      const matchName = (item.residentName ?? "")
        .toLowerCase()
        .startsWith(debouncedSearch);
      const matchNik = (item.nik ?? "")
        .toLowerCase()
        .includes(debouncedSearch);
      const matchNoKk = (item.noKk ?? "")
        .toLowerCase()
        .includes(debouncedSearch);

      return matchQueueNumber || matchName || matchNik || matchNoKk;
    }

    return true;
  });

  if (filters.sort) {
    return sortArchiveQueues(filtered, filters.sort);
  }

  return filtered;
}

export type RiwayatSortOrder = "nomor" | "waktu-asc" | "waktu-desc" | "nama-az";

/**
 * Logika pengurutan data operasional (Antrean Hari Ini & Antrean Dilewati).
 * Memiliki urutan deterministik:
 * 1. Prioritas antrean panggil ulang (recalledAt ASC).
 * 2. Kriteria pengurutan terpilih:
 *    - "nomor": Nomor antrean kecil ke besar (ASC).
 *    - "waktu-asc": Waktu pendaftaran terlama ke terbaru (ASC).
 *    - "waktu-desc": Waktu pendaftaran terbaru ke terlama (DESC).
 *    - "nama-az": Nama warga A-Z.
 */
export function sortOperationalQueues(
  items: QueueDeskEntry[],
  sortOrder: RiwayatSortOrder
): QueueDeskEntry[] {
  return [...items].sort((left, right) => {
    // Prioritas antrean panggil ulang (§4.1)
    if (left.recalledAt && !right.recalledAt) return -1;
    if (!left.recalledAt && right.recalledAt) return 1;
    if (left.recalledAt && right.recalledAt) {
      const leftRecallTime = new Date(left.recalledAt).getTime();
      const rightRecallTime = new Date(right.recalledAt).getTime();
      const safeLeft = Number.isNaN(leftRecallTime) ? 0 : leftRecallTime;
      const safeRight = Number.isNaN(rightRecallTime) ? 0 : rightRecallTime;
      const diff = safeLeft - safeRight;
      if (diff !== 0) return diff;
    }

    if (sortOrder === "waktu-asc") {
      const leftTime = left.waktuDaftar ? new Date(left.waktuDaftar).getTime() : 0;
      const rightTime = right.waktuDaftar ? new Date(right.waktuDaftar).getTime() : 0;
      const diff = leftTime - rightTime;
      if (diff !== 0) return diff;
      return left.queueNumber - right.queueNumber;
    }

    if (sortOrder === "waktu-desc") {
      const leftTime = left.waktuDaftar ? new Date(left.waktuDaftar).getTime() : 0;
      const rightTime = right.waktuDaftar ? new Date(right.waktuDaftar).getTime() : 0;
      const diff = rightTime - leftTime;
      if (diff !== 0) return diff;
      return right.queueNumber - left.queueNumber;
    }

    if (sortOrder === "nama-az") {
      const nameDiff = (left.residentName ?? "").localeCompare(
        right.residentName ?? "",
        "id",
        { sensitivity: "base" },
      );
      if (nameDiff !== 0) return nameDiff;
      return left.queueNumber - right.queueNumber;
    }

    // Bawaan: Urut Nomor Antrean secara deterministik ASC
    const numDiff = left.queueNumber - right.queueNumber;
    if (numDiff !== 0) return numDiff;
    return left.id.localeCompare(right.id);
  });
}

const STATUS_LABELS: Record<QueueStatus, string> = {
  MENUNGGU: "Menunggu",
  DIPANGGIL: "Dipanggil",
  SEDANG_DIPERIKSA: "Sedang Diperiksa",
  SELESAI: "Selesai",
  DILEWATI: "Dilewati",
};

const STATUS_BADGE_VARIANTS: Record<
  QueueStatus,
  "outline" | "default" | "success" | "warning" | "danger" | "info"
> = {
  MENUNGGU: "outline",
  DIPANGGIL: "warning",
  SEDANG_DIPERIKSA: "info",
  SELESAI: "success",
  DILEWATI: "danger",
};

// Interval polling sinkronisasi real-time (3 detik per _Global/01.md §1.2)
const POLLING_INTERVAL_MS = 3000;
const BACKGROUND_POLLING_INTERVAL_MS = 20000;
const MAX_BACKOFF_MS = 30000;
const SILENT_POLL_ERROR_THRESHOLD = 3;

export const RIWAYAT_ERROR_TOAST_AUTO_DISMISS_MS = 10_000;

export const RIWAYAT_HISTORY_ERROR_MESSAGES = {
  UNAUTHENTICATED:
    "Sesi login Anda telah berakhir. Silakan muat ulang halaman atau masuk kembali.",
  FORBIDDEN:
    "Sesi aktif di browser saat ini bukan akun Meja Pendaftaran. Silakan gunakan tombol Keluar di kanan atas lalu masuk kembali sebagai Meja Pendaftaran.",
  SERVER_ERROR_TODAY:
    "Data Antrean Hari Ini belum dapat dimuat karena gangguan sementara pada server. Silakan coba beberapa saat lagi.",
  SERVER_ERROR_ARCHIVE:
    "Data Arsip Pendaftaran belum dapat dimuat karena gangguan sementara pada server. Silakan coba beberapa saat lagi.",
  SERVER_ERROR_DATA_PENDAFTARAN:
    "Data Pendaftaran belum dapat dimuat karena gangguan sementara pada server. Silakan coba beberapa saat lagi.",
  GATEWAY_UNAVAILABLE:
    "Server sedang sibuk atau dalam proses pemulihan. Sistem akan mencoba memuat ulang secara otomatis.",
  FALLBACK_TODAY:
    "Data Antrean Hari Ini belum dapat dimuat saat ini. Silakan coba tekan tombol Muat Ulang.",
  FALLBACK_ARCHIVE:
    "Data Arsip Pendaftaran belum dapat dimuat saat ini. Silakan coba tekan tombol Muat Ulang.",
  FALLBACK_DATA_PENDAFTARAN:
    "Data Pendaftaran belum dapat dimuat saat ini. Silakan coba tekan tombol Muat Ulang.",
} as const;

export interface HistoryErrorPayload {
  code?: unknown;
  error?: unknown;
  message?: unknown;
}

export interface MappedHistoryError {
  message: string;
  errorKey: string;
}

export class RegistrationHistoryHttpError extends Error {
  readonly status: number;
  readonly errorKey: string;

  constructor(status: number, message: string, errorKey: string) {
    super(message);
    this.name = "RegistrationHistoryHttpError";
    this.status = status;
    this.errorKey = errorKey;
  }
}

/**
 * Memetakan respons HTTP gagal dari endpoint riwayat antrean ke pesan ramah bahasa Indonesia.
 */
export function mapRegistrationHistoryHttpError(
  status: number,
  payload: unknown,
  scope: "today" | "archive" | "data-pendaftaran" = "today",
): MappedHistoryError {
  const record =
    payload && typeof payload === "object"
      ? (payload as HistoryErrorPayload)
      : null;
  const code =
    typeof record?.code === "string" ? record.code.trim().toUpperCase() : "";

  if (status === 401 || code === "UNAUTHENTICATED") {
    return {
      message: RIWAYAT_HISTORY_ERROR_MESSAGES.UNAUTHENTICATED,
      errorKey: "http:401",
    };
  }

  if (status === 403 || code === "FORBIDDEN") {
    return {
      message: RIWAYAT_HISTORY_ERROR_MESSAGES.FORBIDDEN,
      errorKey: "http:403",
    };
  }

  if (status === 502 || status === 503 || status === 504) {
    return {
      message: RIWAYAT_HISTORY_ERROR_MESSAGES.GATEWAY_UNAVAILABLE,
      errorKey: "http:gateway",
    };
  }

  if (status === 500 || code === "INTERNAL_ERROR") {
    return {
      message:
        scope === "archive"
          ? RIWAYAT_HISTORY_ERROR_MESSAGES.SERVER_ERROR_ARCHIVE
          : scope === "data-pendaftaran"
            ? RIWAYAT_HISTORY_ERROR_MESSAGES.SERVER_ERROR_DATA_PENDAFTARAN
            : RIWAYAT_HISTORY_ERROR_MESSAGES.SERVER_ERROR_TODAY,
      errorKey: `http:500:${scope}`,
    };
  }

  const backendMessage = extractResponseErrorMessage(payload, "").trim();
  if (backendMessage.length > 0) {
    return {
      message: backendMessage,
      errorKey: `http:${status}:business:${backendMessage}`,
    };
  }

  return {
    message:
      scope === "archive"
        ? RIWAYAT_HISTORY_ERROR_MESSAGES.FALLBACK_ARCHIVE
        : scope === "data-pendaftaran"
          ? RIWAYAT_HISTORY_ERROR_MESSAGES.FALLBACK_DATA_PENDAFTARAN
          : RIWAYAT_HISTORY_ERROR_MESSAGES.FALLBACK_TODAY,
    errorKey: `http:${status}:fallback:${scope}`,
  };
}

/**
 * Mengubah exception di sisi klien (HTTP terpetakan maupun error jaringan/timeout)
 * menjadi pesan siap tampil beserta kunci identitas error untuk anti-spam polling.
 */
export function resolveHistoryClientError(
  err: unknown,
  fallbackMessage: string,
  context: string,
): MappedHistoryError {
  if (err instanceof RegistrationHistoryHttpError) {
    console.warn(`[${context}]`, err);
    return {
      message: err.message,
      errorKey: err.errorKey,
    };
  }

  const friendlyMessage = getFriendlyErrorMessage(err, fallbackMessage, context);
  return {
    message: friendlyMessage,
    errorKey: `client:${friendlyMessage}`,
  };
}

export interface PollErrorToastDecisionInput {
  isBackgroundPoll: boolean;
  forceOnReconnect: boolean;
  consecutiveErrorCount: number;
  silentThreshold: number;
  lastNotifiedErrorKey: string | null;
  nextErrorKey: string;
}

/**
 * Menentukan apakah toast error perlu dimunculkan atau ditekan untuk mencegah spam polling.
 */
export function shouldTriggerPollingErrorToast(
  input: PollErrorToastDecisionInput,
): boolean {
  const {
    isBackgroundPoll,
    forceOnReconnect,
    consecutiveErrorCount,
    silentThreshold,
    lastNotifiedErrorKey,
    nextErrorKey,
  } = input;

  if (!isBackgroundPoll || forceOnReconnect) {
    return true;
  }

  if (lastNotifiedErrorKey !== null && lastNotifiedErrorKey !== nextErrorKey) {
    return true;
  }

  if (lastNotifiedErrorKey === nextErrorKey) {
    return false;
  }

  return consecutiveErrorCount >= silentThreshold;
}

export interface RiwayatPendaftaranContainerProps {
  /** Tab awal saat mode tidak terkontrol (default: "data-pendaftaran"). */
  initialTab?: RiwayatPendaftaranTabId;
  /** Tab aktif saat mode terkontrol oleh rute submenu. */
  activeTab?: RiwayatPendaftaranTabId;
  /** Periode awal pada halaman Data Pendaftaran (default: "HARI_INI"). */
  initialPeriode?: PendaftaranPeriodeFilter;
  /** Sembunyikan bar tab horizontal saat dirender sebagai halaman submenu. */
  hideTabBar?: boolean;
  /** Aturan status usia aktif dari server untuk menyusun opsi dropdown Sasaran dinamis. */
  initialAturanStatusUsia?: readonly AturanStatusUsiaItem[] | null;
}

export function RiwayatPendaftaranContainer({
  initialTab = "data-pendaftaran",
  activeTab: controlledActiveTab,
  initialPeriode,
  hideTabBar = false,
  initialAturanStatusUsia,
}: Readonly<RiwayatPendaftaranContainerProps> = {}) {
  const [internalActiveTab, setInternalActiveTab] =
    useState<RiwayatPendaftaranTabId>(initialTab);
  const rawActiveTab = controlledActiveTab ?? internalActiveTab;
  const activeTab = resolveEffectiveTab(rawActiveTab);
  const isSkippedView = activeTab === "antrean-dilewati";
  const activeTabRef = useRef<"data-pendaftaran" | "antrean-dilewati">(activeTab);
  activeTabRef.current = activeTab;
  const isSkippedViewRef = useRef<boolean>(isSkippedView);
  isSkippedViewRef.current = isSkippedView;

  // Periode & Rentang Tanggal Kustom untuk halaman terpadu Data Pendaftaran
  const [periodeFilter, setPeriodeFilter] = useState<PendaftaranPeriodeFilter>(
    () => resolveInitialPeriode(rawActiveTab, initialPeriode),
  );
  const [arsipTanggalDari, setArsipTanggalDari] = useState<string>("");
  const [arsipTanggalSampai, setArsipTanggalSampai] = useState<string>("");

  const hasCustomDateRange = Boolean(arsipTanggalDari || arsipTanggalSampai);
  const isHistoricalMode =
    !isSkippedView && (periodeFilter !== "HARI_INI" || hasCustomDateRange);
  const isRealtimeTodayMode =
    !isSkippedView && periodeFilter === "HARI_INI" && !hasCustomDateRange;
  const shouldPollRealtime = isSkippedView || isRealtimeTodayMode;

  const isHistoricalModeRef = useRef<boolean>(isHistoricalMode);
  isHistoricalModeRef.current = isHistoricalMode;
  const shouldPollRealtimeRef = useRef<boolean>(shouldPollRealtime);
  shouldPollRealtimeRef.current = shouldPollRealtime;

  // Tanggal operasional hari ini (WIB) — dievaluasi segar setiap render & diperbarui setiap fetch
  const [, setTodayWibRevision] = useState<string>(() =>
    getTodayJakartaDateString(),
  );
  const activeTodayWib = getTodayJakartaDateString();

  // Opsi dinamis Sasaran & Wilayah RT/RW (mode historis/lintas hari menyertakan wilayah nonaktif)
  const { wilayah: wilayahOptions, isLoading: isWilayahLoading } =
    useWilayahOptions({
      includeHistorical: isHistoricalMode,
    });
  const sasaranFilterOptions = useMemo(
    () => buildSasaranFilterOptions(initialAturanStatusUsia),
    [initialAturanStatusUsia],
  );
  const operationalRtOptions = useMemo(
    () =>
      buildRtFilterOptions(wilayahOptions, "", {
        allValue: "",
        allLabel: "Semua RT",
      }),
    [wilayahOptions],
  );
  const arsipRwOptions = useMemo(
    () =>
      buildRwFilterOptions(wilayahOptions, {
        allValue: "",
        allLabel: "Semua RW",
      }),
    [wilayahOptions],
  );

  // State antrean operasional hari ini & dilewati
  const [queues, setQueues] = useState<QueueDeskEntry[]>([]);
  // State data historis/lintas hari (MTD, YTD, SEMUA, atau rentang tanggal kustom)
  const [archiveQueues, setArchiveQueues] = useState<QueueDeskEntry[]>([]);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isArchiveLoading, setIsArchiveLoading] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [lastSyncTime, setLastSyncTime] = useState<string>("");
  const [errorToast, setErrorToast] = useState<{
    id: number;
    message: string;
    errorKey: string;
  } | null>(null);
  const [isToastPaused, setIsToastPaused] = useState<boolean>(false);
  const [pendingRecallId, setPendingRecallId] = useState<string | null>(null);

  // Search & Filter State Bersama
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [klusterFilter, setKlusterFilter] = useState<string>("");
  const [sasaranFilter, setSasaranFilter] = useState<string>("");
  const [rtFilter, setRtFilter] = useState<string>("");
  const [onlyRecalled, setOnlyRecalled] = useState<boolean>(false);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Filter Tambahan Khusus Mode Historis / Lintas Hari
  const [arsipRw, setArsipRw] = useState<string>("");
  const [arsipRt, setArsipRt] = useState<string>("");
  const [arsipDomisili, setArsipDomisili] = useState<string>("");
  const [arsipSortOrder, setArsipSortOrder] =
    useState<ArchiveSortOrder>("terbaru");

  const arsipRtOptions = useMemo(
    () =>
      buildRtFilterOptions(wilayahOptions, arsipRw, {
        allValue: "",
        allLabel: "Semua RT",
      }),
    [wilayahOptions, arsipRw],
  );

  // Reset otomatis RT historis bila RW berubah sehingga RT tidak lagi valid
  const handleArsipRwChange = useCallback(
    (nextRw: string) => {
      setArsipRw(nextRw);
      if (!arsipRt) return;
      const validRts = buildRtFilterOptions(wilayahOptions, nextRw);
      if (!validRts.some((opt) => opt.value === arsipRt)) {
        setArsipRt("");
      }
    },
    [arsipRt, wilayahOptions],
  );

  // Jaga keselarasan filter wilayah bila daftar wilayah aktual telah selesai dimuat dari server
  useEffect(() => {
    if (isWilayahLoading) return;
    if (rtFilter && !operationalRtOptions.some((opt) => opt.value === rtFilter)) {
      setRtFilter("");
    }
    if (!isHistoricalMode || !wilayahOptions.include_historical) {
      return;
    }
    if (
      arsipRw &&
      !wilayahOptions.rw_list.some(
        (item) =>
          item.kode_rw === arsipRw &&
          (item.is_active || item.is_historical_only),
      )
    ) {
      setArsipRw("");
      setArsipRt("");
      return;
    }
    if (arsipRt && !arsipRtOptions.some((opt) => opt.value === arsipRt)) {
      setArsipRt("");
    }
  }, [
    isWilayahLoading,
    isHistoricalMode,
    wilayahOptions,
    rtFilter,
    operationalRtOptions,
    arsipRw,
    arsipRt,
    arsipRtOptions,
  ]);

  // Kontrol Pilihan Pengurutan Mode HARI_INI & Antrean Dilewati
  const [sortOrder, setSortOrder] = useState<RiwayatSortOrder>("nomor");

  const activePeriodeLabel =
    PERIODE_PENDAFTARAN_OPTIONS.find((opt) => opt.value === periodeFilter)
      ?.label || "Hari Ini";

  // Mekanisme pembatalan request (AbortController) & request sequencing arsip + polling
  const archiveAbortControllerRef = useRef<AbortController | null>(null);
  const archiveRequestIdRef = useRef<number>(0);
  const dataAbortControllerRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const inFlightDataRef = useRef<boolean>(false);
  const consecutiveErrorCountRef = useRef<number>(0);

  // State & refs kontrol floating toast error + anti-spam polling
  const toastSeqRef = useRef<number>(0);
  const activeToastIdRef = useRef<number | null>(null);
  const lastPollErrorKeyRef = useRef<string | null>(null);
  const forceNotifyOnOnlineRef = useRef<boolean>(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastRemainingMsRef = useRef<number>(RIWAYAT_ERROR_TOAST_AUTO_DISMISS_MS);
  const toastStartedAtRef = useRef<number | null>(null);
  const lastToastTouchAtRef = useRef<number>(0);

  const clearToastTimer = useCallback(() => {
    if (toastTimerRef.current !== null) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  const dismissErrorToast = useCallback(() => {
    clearToastTimer();
    activeToastIdRef.current = null;
    toastStartedAtRef.current = null;
    toastRemainingMsRef.current = RIWAYAT_ERROR_TOAST_AUTO_DISMISS_MS;
    setIsToastPaused(false);
    setErrorToast(null);
  }, [clearToastTimer]);

  const presentErrorToast = useCallback(
    (message: string, errorKey: string) => {
      clearToastTimer();
      toastStartedAtRef.current = null;
      toastRemainingMsRef.current = RIWAYAT_ERROR_TOAST_AUTO_DISMISS_MS;
      setIsToastPaused(false);
      setErrorToast({
        id: ++toastSeqRef.current,
        message,
        errorKey,
      });
    },
    [clearToastTimer],
  );

  // Timer auto-dismiss 10 detik dengan fitur jeda saat hover / sentuh
  useEffect(() => {
    if (!errorToast) {
      clearToastTimer();
      activeToastIdRef.current = null;
      toastStartedAtRef.current = null;
      toastRemainingMsRef.current = RIWAYAT_ERROR_TOAST_AUTO_DISMISS_MS;
      return;
    }

    if (activeToastIdRef.current !== errorToast.id) {
      activeToastIdRef.current = errorToast.id;
      toastRemainingMsRef.current = RIWAYAT_ERROR_TOAST_AUTO_DISMISS_MS;
    }

    if (isToastPaused) {
      return;
    }

    const remaining = Math.max(0, toastRemainingMsRef.current);
    toastStartedAtRef.current = Date.now();
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      toastStartedAtRef.current = null;
      activeToastIdRef.current = null;
      toastRemainingMsRef.current = RIWAYAT_ERROR_TOAST_AUTO_DISMISS_MS;
      setIsToastPaused(false);
      setErrorToast(null);
    }, remaining);

    return () => {
      clearToastTimer();
      if (toastStartedAtRef.current !== null) {
        const elapsed = Date.now() - toastStartedAtRef.current;
        toastRemainingMsRef.current = Math.max(0, toastRemainingMsRef.current - elapsed);
        toastStartedAtRef.current = null;
      }
    };
  }, [errorToast, isToastPaused, clearToastTimer]);

  // Modal Cetak Ulang Struk state (§13.3)
  const [cetakUlangModalOpen, setCetakUlangModalOpen] =
    useState<boolean>(false);
  const [selectedStrukData, setSelectedStrukData] =
    useState<StrukAntreanData | null>(null);

  // Modal "Lihat" Rincian Pendaftaran Lengkap (§2.4, §3.3, §9.2)
  const [viewDetailModalOpen, setViewDetailModalOpen] =
    useState<boolean>(false);
  const [selectedQueueDetail, setSelectedQueueDetail] =
    useState<QueueDeskEntry | null>(null);
  const [mounted, setMounted] = useState<boolean>(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Cleanup abort controller saat unmount
  useEffect(() => {
    return () => {
      safeAbortController(archiveAbortControllerRef.current);
      safeAbortController(dataAbortControllerRef.current);
    };
  }, []);

  // Sinkronisasi parameter ?periode=... pada URL agar refresh mempertahankan pilihan periode
  const syncPeriodeToUrl = useCallback(
    (nextPeriode: PendaftaranPeriodeFilter) => {
      if (typeof window === "undefined") return;
      if (!hideTabBar) return;
      if (activeTabRef.current !== "data-pendaftaran") return;
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("periode", nextPeriode);
        const nextRelativeUrl = `${url.pathname}${url.search}${url.hash}`;
        const currentRelativeUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        if (nextRelativeUrl !== currentRelativeUrl) {
          window.history.replaceState(window.history.state, "", nextRelativeUrl);
        }
      } catch {
        // Abaikan bila URL tidak dapat diserialisasi di lingkungan non-browser standar
      }
    },
    [hideTabBar],
  );

  // Perpindahan pilihan dropdown Periode dengan reset otomatis filter yang tidak relevan
  const handlePeriodeChange = useCallback(
    (nextPeriode: PendaftaranPeriodeFilter) => {
      const wasHistorical =
        periodeFilter !== "HARI_INI" ||
        Boolean(arsipTanggalDari || arsipTanggalSampai);
      const willBeHistorical = nextPeriode !== "HARI_INI";

      setPeriodeFilter(nextPeriode);
      setArsipTanggalDari("");
      setArsipTanggalSampai("");
      syncPeriodeToUrl(nextPeriode);

      if (wasHistorical !== willBeHistorical) {
        setStatusFilter("ALL");
        setOnlyRecalled(false);
        setArsipRw("");
        setArsipRt("");
        setArsipDomisili("");
        setRtFilter("");
        if (willBeHistorical) {
          setArsipSortOrder("terbaru");
          safeAbortController(dataAbortControllerRef.current);
          dataAbortControllerRef.current = null;
          inFlightDataRef.current = false;
        } else {
          setSortOrder("nomor");
          safeAbortController(archiveAbortControllerRef.current);
          archiveAbortControllerRef.current = null;
        }
        lastPollErrorKeyRef.current = null;
        forceNotifyOnOnlineRef.current = false;
        dismissErrorToast();
      }
    },
    [
      periodeFilter,
      arsipTanggalDari,
      arsipTanggalSampai,
      syncPeriodeToUrl,
      dismissErrorToast,
    ],
  );

  // Transisi otomatis mode saat rentang tanggal kustom diisi atau dikosongkan
  const handleDateRangeChange = useCallback(
    (nextDari: string, nextSampai: string) => {
      const wasHistorical =
        periodeFilter !== "HARI_INI" ||
        Boolean(arsipTanggalDari || arsipTanggalSampai);
      const willBeHistorical =
        periodeFilter !== "HARI_INI" || Boolean(nextDari || nextSampai);

      setArsipTanggalDari(nextDari);
      setArsipTanggalSampai(nextSampai);

      if (!wasHistorical && willBeHistorical) {
        setOnlyRecalled(false);
        setStatusFilter("ALL");
        setRtFilter("");
        setArsipSortOrder("terbaru");
        safeAbortController(dataAbortControllerRef.current);
        dataAbortControllerRef.current = null;
        inFlightDataRef.current = false;
        lastPollErrorKeyRef.current = null;
        forceNotifyOnOnlineRef.current = false;
        dismissErrorToast();
      } else if (wasHistorical && !willBeHistorical) {
        setArsipRw("");
        setArsipRt("");
        setArsipDomisili("");
        setStatusFilter("ALL");
        setSortOrder("nomor");
        safeAbortController(archiveAbortControllerRef.current);
        archiveAbortControllerRef.current = null;
        lastPollErrorKeyRef.current = null;
        forceNotifyOnOnlineRef.current = false;
        dismissErrorToast();
      }
    },
    [periodeFilter, arsipTanggalDari, arsipTanggalSampai, dismissErrorToast],
  );

  // Paginasi bertahap / Infinite Scroll (§13.1, _Global/03.md §13.1)
  const [visibleCount, setVisibleCount] = useState<number>(16);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const infiniteSentinelRef = useRef<HTMLDivElement>(null);

  // Listener Esc key & kunci scroll body saat modal rincian terbuka (_Global/03.md §18.1)
  useEffect(() => {
    if (!viewDetailModalOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setViewDetailModalOpen(false);
        setSelectedQueueDetail(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [viewDetailModalOpen]);

  // Backoff ref for real-time polling
  const backoffRef = useRef<number>(POLLING_INTERVAL_MS);

  // Debounce search query (350 ms)
  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    searchTimeoutRef.current = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim().toLowerCase());
    }, 350);

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [searchQuery]);

  // Fetch data antrean operasional hari berjalan (khusus mode HARI_INI & Antrean Dilewati)
  // Tanpa memanggil endpoint arsip berulang setiap 3 detik.
  const fetchData = useCallback(
    async (isManualRefresh = false, isBackgroundPoll = false) => {
      if (!shouldPollRealtimeRef.current) {
        return;
      }

      if (isBackgroundPoll && typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }

      if (inFlightDataRef.current) {
        if (isBackgroundPoll) {
          return;
        }
        safeAbortController(dataAbortControllerRef.current);
      }

      const controller = new AbortController();
      dataAbortControllerRef.current = controller;
      inFlightDataRef.current = true;
      const errorScope: "today" | "data-pendaftaran" = isSkippedViewRef.current
        ? "today"
        : "data-pendaftaran";

      if (isManualRefresh) setIsRefreshing(true);
      try {
        const requestUrl = isSkippedViewRef.current
          ? "/api/queue/registration/history"
          : "/api/queue/registration/history?periode=HARI_INI";
        const responseToday = await fetchClient(requestUrl, {
          cache: "no-store",
          retries: isBackgroundPoll ? 0 : 1,
          timeoutMs: 10_000,
          signal: controller.signal,
          errorContext: "RiwayatPendaftaran.fetchToday",
        });
        if (!responseToday.ok) {
          const errPayload = await readJsonSafely<HistoryErrorPayload>(responseToday);
          const mappedError = mapRegistrationHistoryHttpError(
            responseToday.status,
            errPayload,
            errorScope,
          );
          throw new RegistrationHistoryHttpError(
            responseToday.status,
            mappedError.message,
            mappedError.errorKey,
          );
        }
        const dataToday = (await responseToday.json()) as QueueDeskEntry[];
        if (
          !isMountedRef.current ||
          controller.signal.aborted ||
          isHistoricalModeRef.current
        ) {
          return;
        }
        setQueues(dataToday);
        setTodayWibRevision(getTodayJakartaDateString());

        consecutiveErrorCountRef.current = 0;
        backoffRef.current = POLLING_INTERVAL_MS;
        forceNotifyOnOnlineRef.current = false;
        setIsOnline(true);
        setLastSyncTime(formatHeaderSyncTimeWib());
        lastPollErrorKeyRef.current = null;
        dismissErrorToast();
      } catch (err) {
        if (
          !isMountedRef.current ||
          controller.signal.aborted ||
          isAbortError(err) ||
          isHistoricalModeRef.current
        ) {
          return;
        }

        setIsOnline(false);

        consecutiveErrorCountRef.current += 1;
        backoffRef.current = Math.min(
          backoffRef.current * 1.5,
          MAX_BACKOFF_MS,
        );

        const resolvedError = resolveHistoryClientError(
          err,
          errorScope === "data-pendaftaran"
            ? RIWAYAT_HISTORY_ERROR_MESSAGES.FALLBACK_DATA_PENDAFTARAN
            : RIWAYAT_HISTORY_ERROR_MESSAGES.FALLBACK_TODAY,
          "RiwayatPendaftaran.fetchData",
        );

        const shouldShowToast = shouldTriggerPollingErrorToast({
          isBackgroundPoll,
          forceOnReconnect: forceNotifyOnOnlineRef.current,
          consecutiveErrorCount: consecutiveErrorCountRef.current,
          silentThreshold: SILENT_POLL_ERROR_THRESHOLD,
          lastNotifiedErrorKey: lastPollErrorKeyRef.current,
          nextErrorKey: resolvedError.errorKey,
        });

        if (forceNotifyOnOnlineRef.current) {
          forceNotifyOnOnlineRef.current = false;
        }

        // Jangan langsung tampilkan notifikasi pada 1x gagal polling latar belakang
        // maupun mengulang toast untuk error yang sama persis selama polling berlangsung.
        if (shouldShowToast) {
          lastPollErrorKeyRef.current = resolvedError.errorKey;
          presentErrorToast(resolvedError.message, resolvedError.errorKey);
        }
      } finally {
        if (dataAbortControllerRef.current === controller) {
          inFlightDataRef.current = false;
          dataAbortControllerRef.current = null;
        }
        if (isMountedRef.current) {
          setIsLoading(false);
          if (isManualRefresh) setIsRefreshing(false);
        }
      }
    },
    [dismissErrorToast, presentErrorToast]
  );

  // Fetch data pendaftaran historis/lintas hari (MTD, YTD, SEMUA, atau rentang tanggal kustom)
  const fetchArchiveData = useCallback(
    async (isManualRefresh = false) => {
      // Mekanisme pembatalan (AbortController) & request sequencing untuk mencegah race condition
      safeAbortController(archiveAbortControllerRef.current);
      const controller = new AbortController();
      archiveAbortControllerRef.current = controller;
      const currentRequestId = ++archiveRequestIdRef.current;

      if (isManualRefresh) setIsRefreshing(true);
      setIsArchiveLoading(true);
      try {
        const params = new URLSearchParams({ tab: "arsip" });
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (statusFilter && statusFilter !== "ALL") {
          params.set("status", statusFilter);
        }
        if (arsipTanggalDari) params.set("tanggal_dari", arsipTanggalDari);
        if (arsipTanggalSampai) params.set("tanggal_sampai", arsipTanggalSampai);
        if (sasaranFilter) params.set("sasaran", sasaranFilter);
        if (!arsipTanggalDari && !arsipTanggalSampai && periodeFilter !== "HARI_INI") {
          params.set("periode", periodeFilter);
        }
        if (arsipRw) params.set("rw", arsipRw);
        if (arsipRt) params.set("rt", arsipRt);
        if (klusterFilter) params.set("kluster", klusterFilter);
        if (arsipDomisili) params.set("domisili", arsipDomisili);
        if (arsipSortOrder) params.set("sort", arsipSortOrder);

        const responseArchive = await fetchClient(
          `/api/queue/registration/history?${params.toString()}`,
          {
            cache: "no-store",
            retries: 1,
            timeoutMs: 12_000,
            signal: controller.signal,
            errorContext: "RiwayatPendaftaran.fetchArchiveData",
          }
        );
        if (!responseArchive.ok) {
          const errPayload = await readJsonSafely<HistoryErrorPayload>(responseArchive);
          const mappedError = mapRegistrationHistoryHttpError(
            responseArchive.status,
            errPayload,
            "data-pendaftaran",
          );
          throw new RegistrationHistoryHttpError(
            responseArchive.status,
            mappedError.message,
            mappedError.errorKey,
          );
        }
        const dataArchive = (await responseArchive.json()) as QueueDeskEntry[];

        // Hanya request sequence terbaru yang diizinkan memperbarui state
        if (
          isMountedRef.current &&
          currentRequestId === archiveRequestIdRef.current &&
          isHistoricalModeRef.current
        ) {
          setArchiveQueues(dataArchive);
          setTodayWibRevision(getTodayJakartaDateString());
          setIsOnline(true);
          setLastSyncTime(formatHeaderSyncTimeWib());
          forceNotifyOnOnlineRef.current = false;
          lastPollErrorKeyRef.current = null;
          dismissErrorToast();
        }
      } catch (err) {
        // Abaikan AbortError karena request sengaja dibatalkan saat filter/mode berubah
        if (
          !isMountedRef.current ||
          controller.signal.aborted ||
          isAbortError(err) ||
          !isHistoricalModeRef.current
        ) {
          return;
        }
        if (currentRequestId === archiveRequestIdRef.current) {
          setIsOnline(false);
          const resolvedError = resolveHistoryClientError(
            err,
            RIWAYAT_HISTORY_ERROR_MESSAGES.FALLBACK_DATA_PENDAFTARAN,
            "RiwayatPendaftaran.fetchArchiveData",
          );
          lastPollErrorKeyRef.current = resolvedError.errorKey;
          presentErrorToast(resolvedError.message, resolvedError.errorKey);
        }
      } finally {
        if (isMountedRef.current && currentRequestId === archiveRequestIdRef.current) {
          setIsArchiveLoading(false);
          setIsLoading(false);
          if (isManualRefresh) setIsRefreshing(false);
        }
      }
    },
    [
      debouncedSearch,
      statusFilter,
      arsipTanggalDari,
      arsipTanggalSampai,
      sasaranFilter,
      periodeFilter,
      arsipRw,
      arsipRt,
      klusterFilter,
      arsipDomisili,
      arsipSortOrder,
      dismissErrorToast,
      presentErrorToast,
    ]
  );

  // Trigger fetch data historis saat mode historis aktif atau filternya berubah
  useEffect(() => {
    if (isHistoricalMode) {
      void fetchArchiveData();
    }
  }, [isHistoricalMode, fetchArchiveData]);

  // Polling loop real-time HANYA saat mode HARI_INI (tanpa tanggal kustom) atau Antrean Dilewati
  useEffect(() => {
    isMountedRef.current = true;
    const handleOnlineStatus = () => {
      if (!isMountedRef.current) return;
      setIsOnline(true);
    };
    const handleOfflineStatus = () => {
      if (!isMountedRef.current) return;
      setIsOnline(false);
    };

    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    window.addEventListener("offline", handleOfflineStatus);

    if (!shouldPollRealtime) {
      window.addEventListener("online", handleOnlineStatus);
      return () => {
        window.removeEventListener("online", handleOnlineStatus);
        window.removeEventListener("offline", handleOfflineStatus);
      };
    }

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let isEffectActive = true;

    const clearPollTimer = () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
    };

    const getPollDelay = () => {
      const isHidden = typeof document !== "undefined" && document.hidden;
      return isHidden
        ? Math.max(backoffRef.current, BACKGROUND_POLLING_INTERVAL_MS)
        : backoffRef.current;
    };

    const scheduleNextPoll = () => {
      clearPollTimer();
      if (!isEffectActive || !isMountedRef.current || !shouldPollRealtimeRef.current) return;
      timeoutId = setTimeout(() => {
        if (!isEffectActive || !isMountedRef.current || !shouldPollRealtimeRef.current) return;
        void fetchData(false, true).then(() => {
          if (isEffectActive && isMountedRef.current && shouldPollRealtimeRef.current) {
            scheduleNextPoll();
          }
        });
      }, getPollDelay());
    };

    void fetchData(false, false).then(() => {
      if (isEffectActive && isMountedRef.current && shouldPollRealtimeRef.current) {
        scheduleNextPoll();
      }
    });

    const handleVisibilityChange = () => {
      if (!isEffectActive || !isMountedRef.current || !shouldPollRealtimeRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        consecutiveErrorCountRef.current = 0;
        backoffRef.current = POLLING_INTERVAL_MS;
        clearPollTimer();
        void fetchData(false, true).then(() => {
          if (isEffectActive && isMountedRef.current && shouldPollRealtimeRef.current) {
            scheduleNextPoll();
          }
        });
      } else {
        scheduleNextPoll();
      }
    };

    const handleOnline = () => {
      if (!isEffectActive || !isMountedRef.current) return;
      setIsOnline(true);
      if (!shouldPollRealtimeRef.current) return;
      consecutiveErrorCountRef.current = 0;
      backoffRef.current = POLLING_INTERVAL_MS;
      lastPollErrorKeyRef.current = null;
      forceNotifyOnOnlineRef.current = true;
      clearPollTimer();
      void fetchData(false, true).then(() => {
        if (isEffectActive && isMountedRef.current && shouldPollRealtimeRef.current) {
          scheduleNextPoll();
        }
      });
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);

    return () => {
      isEffectActive = false;
      clearPollTimer();
      safeAbortController(dataAbortControllerRef.current);
      dataAbortControllerRef.current = null;
      inFlightDataRef.current = false;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOfflineStatus);
    };
  }, [shouldPollRealtime, fetchData]);

  // Pastikan isMountedRef false saat unmount penuh
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Pemisahan data hari operasional berjalan (Antrean Dilewati tetap terpisah)
  const todayQueues = useMemo(
    () => queues.filter((q) => q.status !== "DILEWATI"),
    [queues]
  );
  const skippedQueues = useMemo(
    () => queues.filter((q) => q.status === "DILEWATI"),
    [queues]
  );

  // Navigasi 2 Tab Canonical (ketika dirender tanpa hideTabBar)
  const tabsWithBadges = useMemo<readonly TabNavigationItem[]>(() => {
    return [
      {
        id: "data-pendaftaran",
        label: "Data Pendaftaran",
        badge: isHistoricalMode ? archiveQueues.length : todayQueues.length,
      },
      {
        id: "antrean-dilewati",
        label: "Antrean Dilewati",
        badge: skippedQueues.length,
      },
    ];
  }, [isHistoricalMode, archiveQueues.length, todayQueues.length, skippedQueues.length]);

  // Dataset aktif sesuai tampilan
  const activeDataset = useMemo(() => {
    if (isSkippedView) return skippedQueues;
    if (isHistoricalMode) return archiveQueues;
    return todayQueues;
  }, [isSkippedView, isHistoricalMode, skippedQueues, archiveQueues, todayQueues]);

  // Filtered dataset according to search & adaptive filter state
  const filteredDataset = useMemo(() => {
    if (isHistoricalMode) {
      // Client-side safeguard filtering untuk menjamin presisi absolut di memori browser
      return filterArsipClientSafeguard(archiveQueues, {
        status: statusFilter,
        sasaran: sasaranFilter,
        tanggalDari: arsipTanggalDari,
        tanggalSampai: arsipTanggalSampai,
        search: debouncedSearch,
        periode:
          arsipTanggalDari || arsipTanggalSampai ? undefined : periodeFilter,
        rw: arsipRw,
        rt: arsipRt,
        kluster: klusterFilter,
        domisili: arsipDomisili,
        sort: arsipSortOrder,
      });
    }

    const seenIds = new Set<string>();
    const targetSasaran = sasaranFilter.trim().toLowerCase();
    const filtered = activeDataset.filter((item) => {
      if (seenIds.has(item.id)) return false;
      seenIds.add(item.id);

      // Status filter (khusus mode HARI_INI; Antrean Dilewati selalu berstatus DILEWATI)
      if (!isSkippedView && statusFilter !== "ALL" && item.status !== statusFilter) {
        return false;
      }

      // Filter kluster / jalur antrean
      if (klusterFilter && item.category !== klusterFilter) {
        return false;
      }

      // Filter sasaran saat daftar (exact match case-insensitive snapshot)
      if (targetSasaran) {
        const itemSasaran = (item.sasaranIndividu ?? "").trim().toLowerCase();
        if (itemSasaran !== targetSasaran) {
          return false;
        }
      }

      // Filter RT presisi (tanpa mewajibkan RW karena operasional berlangsung di 1 RW)
      if (rtFilter && parseRtRwParts(item.rtRw).rt !== rtFilter) {
        return false;
      }

      // Filter "Hanya Panggilan Ulang" khusus mode HARI_INI
      if (!isSkippedView && onlyRecalled && !Boolean(item.recalledAt)) {
        return false;
      }

      // Search query (Nomor Antrean & Nama Warga prefix/startsWith match, NIK & No. KK partial search)
      if (debouncedSearch) {
        const matchQueueNumber = item.receiptNumber
          .toLowerCase()
          .startsWith(debouncedSearch);
        const matchName = (item.residentName ?? "")
          .toLowerCase()
          .startsWith(debouncedSearch);
        const matchNik = (item.nik ?? "")
          .toLowerCase()
          .includes(debouncedSearch);
        const matchNoKk = (item.noKk ?? "")
          .toLowerCase()
          .includes(debouncedSearch);

        return matchQueueNumber || matchName || matchNik || matchNoKk;
      }

      return true;
    });

    // Kontrol Pengurutan Mode HARI_INI & Antrean Dilewati
    return sortOperationalQueues(filtered, sortOrder);
  }, [
    isHistoricalMode,
    isSkippedView,
    activeDataset,
    archiveQueues,
    statusFilter,
    klusterFilter,
    sasaranFilter,
    rtFilter,
    onlyRecalled,
    debouncedSearch,
    arsipTanggalDari,
    arsipTanggalSampai,
    periodeFilter,
    arsipRw,
    arsipRt,
    arsipDomisili,
    arsipSortOrder,
    sortOrder,
  ]);

  // Reset visibleCount saat mode, query pencarian, filter, atau urutan berubah
  useEffect(() => {
    setVisibleCount(16);
  }, [
    activeTab,
    isHistoricalMode,
    debouncedSearch,
    statusFilter,
    klusterFilter,
    sasaranFilter,
    rtFilter,
    onlyRecalled,
    arsipTanggalDari,
    arsipTanggalSampai,
    periodeFilter,
    arsipRw,
    arsipRt,
    arsipDomisili,
    arsipSortOrder,
    sortOrder,
  ]);

  // IntersectionObserver untuk memicu infinite scroll bertahap (§13.1, _Global/03.md §18.5)
  useEffect(() => {
    const sentinel = infiniteSentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries[0]?.isIntersecting &&
          visibleCount < filteredDataset.length &&
          !isLoadingMore
        ) {
          setIsLoadingMore(true);
          // Mikro-delay 250ms untuk transisi visual halus (§18.5)
          setTimeout(() => {
            setVisibleCount((prev) => Math.min(prev + 12, filteredDataset.length));
            setIsLoadingMore(false);
          }, 250);
        }
      },
      { rootMargin: "150px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [filteredDataset.length, visibleCount, isLoadingMore]);

  // Dataset terpotong untuk pemuatan bertahap infinite scroll (§13.1)
  const displayedDataset = useMemo(() => {
    return filteredDataset.slice(0, visibleCount);
  }, [filteredDataset, visibleCount]);

  // Handler Pemuatan Bertahap (Load More Arsip Pendaftaran - Poin 6)
  const handleLoadMoreArsip = useCallback(() => {
    if (visibleCount >= filteredDataset.length || isLoadingMore) return;
    setIsLoadingMore(true);
    setTimeout(() => {
      setVisibleCount((prev) => Math.min(prev + 16, filteredDataset.length));
      setIsLoadingMore(false);
    }, 200);
  }, [visibleCount, filteredDataset.length, isLoadingMore]);

  // Handler Panggil Ulang Antrean Dilewati (§4.1, §4.3)
  // Guardrail keras: tolak ID historis berawalan `rp-` karena endpoint recall menargetkan tabel `antrean`.
  async function handleRecall(queueId: string) {
    if (!queueId || queueId.startsWith("rp-")) {
      return;
    }
    setPendingRecallId(queueId);
    try {
      const response = await fetchClient(`/api/queue/${queueId}/recall`, {
        method: "POST",
        errorContext: "RiwayatPendaftaran.handleRecall",
      });
      const payload = await readJsonSafely<HistoryErrorPayload>(response);
      if (!response.ok) {
        if (response.status === 401 || response.status === 403 || response.status >= 500) {
          const mappedError = mapRegistrationHistoryHttpError(
            response.status,
            payload,
            "today",
          );
          throw new RegistrationHistoryHttpError(
            response.status,
            mappedError.message,
            mappedError.errorKey,
          );
        }
        throw new Error(
          extractResponseErrorMessage(payload, "Antrean tidak dapat dipanggil ulang."),
        );
      }
      await fetchData(true);
    } catch (err) {
      const resolvedError = resolveHistoryClientError(
        err,
        "Antrean tidak dapat dipanggil ulang.",
        "RiwayatPendaftaran.handleRecall",
      );
      lastPollErrorKeyRef.current = resolvedError.errorKey;
      presentErrorToast(resolvedError.message, resolvedError.errorKey);
    } finally {
      setPendingRecallId(null);
    }
  }

  // Handler Cetak Ulang Struk Antrean Hari Ini (§13.3)
  function handleOpenCetakUlang(queue: QueueDeskEntry) {
    setSelectedStrukData({
      nama: queue.residentName ?? "Warga",
      tempatPosyandu: queue.tempatPosyandu ?? "Posyandu Prima Sida Mukti",
      hari: queue.hari ?? "Hari Ini",
      tanggal:
        queue.tanggal ??
        new Date().toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" }),
      waktu: queue.waktu ?? "-",
      nomorAntrean: queue.receiptNumber,
      statusUsia: queue.statusUsia ?? "-",
      statusMedis: queue.statusMedis,
      sasaranIndividu: queue.sasaranIndividu,
      category: queue.category,
    });
    setCetakUlangModalOpen(true);
  }

  // Handler Lihat Rincian Data Lengkap (§2.4, §3.3, §9.2)
  function handleOpenViewDetail(queue: QueueDeskEntry) {
    setSelectedQueueDetail(queue);
    setViewDetailModalOpen(true);
  }

  // Handler manual muat ulang (terdaftar tunggal di navbar TopHeader)
  const handleManualRefresh = useCallback(() => {
    if (isHistoricalMode) {
      void fetchArchiveData(true);
    } else {
      void fetchData(true);
    }
  }, [isHistoricalMode, fetchArchiveData, fetchData]);

  const headerSyncButtonId = isSkippedView
    ? "btn-refresh-riwayat-pendaftaran-dilewati"
    : "btn-refresh-riwayat-pendaftaran-data";

  const headerSyncConnectionText = !isOnline
    ? "Terputus — Menyambungkan ulang..."
    : isSkippedView
      ? "Tersinkron dengan data antrean dilewati terbaru secara real-time."
      : isHistoricalMode
        ? "Tersinkron dengan data pendaftaran terbaru."
        : "Tersinkron dengan data pendaftaran terbaru secara real-time.";

  useRegisterHeaderSync({
    buttonId: headerSyncButtonId,
    connectionText: headerSyncConnectionText,
    isLoading: isRefreshing,
    isOnline,
    lastSyncTime,
    refreshLabel: isRefreshing
      ? "Menyinkronkan data"
      : isSkippedView
        ? "Muat ulang antrean dilewati"
        : "Muat ulang data pendaftaran",
    onRefresh: handleManualRefresh,
  });

  // Cek apakah filter Antrean Dilewati sedang aktif
  const hasActiveSkippedFilters = Boolean(
    searchQuery || klusterFilter || sasaranFilter || rtFilter || sortOrder !== "nomor",
  );

  // Reset filter Antrean Dilewati
  const handleResetSkippedFilters = () => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    setSearchQuery("");
    setDebouncedSearch("");
    setKlusterFilter("");
    setSasaranFilter("");
    setRtFilter("");
    setSortOrder("nomor");
  };

  // Cek apakah filter Data Pendaftaran sedang aktif (dibanding default HARI_INI bersih)
  const hasActiveDataFilters = Boolean(
    periodeFilter !== "HARI_INI" ||
      arsipTanggalDari ||
      arsipTanggalSampai ||
      searchQuery ||
      statusFilter !== "ALL" ||
      klusterFilter ||
      sasaranFilter ||
      rtFilter ||
      onlyRecalled ||
      sortOrder !== "nomor" ||
      arsipRw ||
      arsipRt ||
      arsipDomisili ||
      arsipSortOrder !== "terbaru",
  );

  // Reset filter Data Pendaftaran kembali ke default HARI_INI
  const handleResetDataFilters = () => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    safeAbortController(archiveAbortControllerRef.current);
    archiveAbortControllerRef.current = null;
    setPeriodeFilter("HARI_INI");
    setArsipTanggalDari("");
    setArsipTanggalSampai("");
    setSearchQuery("");
    setDebouncedSearch("");
    setStatusFilter("ALL");
    setKlusterFilter("");
    setSasaranFilter("");
    setRtFilter("");
    setOnlyRecalled(false);
    setSortOrder("nomor");
    setArsipRw("");
    setArsipRt("");
    setArsipDomisili("");
    setArsipSortOrder("terbaru");
    syncPeriodeToUrl("HARI_INI");
    lastPollErrorKeyRef.current = null;
    forceNotifyOnOnlineRef.current = false;
    dismissErrorToast();
  };

  const formattedCustomDateLabel =
    arsipTanggalDari && arsipTanggalSampai
      ? `${arsipTanggalDari} s/d ${arsipTanggalSampai}`
      : arsipTanggalDari
        ? `Mulai ${arsipTanggalDari}`
        : `Sampai ${arsipTanggalSampai}`;

  return (
    <div className="space-y-6">
      {/* ─── Navigasi Tingkat Kedua: Tabbed Interface (2 Tab Canonical) ─── */}
      {!hideTabBar && (
        <TabNavigation
          activeTab={activeTab}
          label="Navigasi Menu Riwayat Pendaftaran"
          onTabChange={(id) => {
            const nextTab = resolveEffectiveTab(id as RiwayatPendaftaranTabId);
            setInternalActiveTab(nextTab);
            if (searchTimeoutRef.current) {
              clearTimeout(searchTimeoutRef.current);
            }
            safeAbortController(archiveAbortControllerRef.current);
            archiveAbortControllerRef.current = null;
            safeAbortController(dataAbortControllerRef.current);
            dataAbortControllerRef.current = null;
            inFlightDataRef.current = false;
            setSearchQuery("");
            setDebouncedSearch("");
            setStatusFilter("ALL");
            setKlusterFilter("");
            setSasaranFilter("");
            setRtFilter("");
            setOnlyRecalled(false);
            setSortOrder("nomor");
            setPeriodeFilter("HARI_INI");
            setArsipTanggalDari("");
            setArsipTanggalSampai("");
            setArsipRw("");
            setArsipRt("");
            setArsipDomisili("");
            setArsipSortOrder("terbaru");
            lastPollErrorKeyRef.current = null;
            forceNotifyOnOnlineRef.current = false;
            dismissErrorToast();
          }}
          tabs={tabsWithBadges}
        />
      )}

      {/* ─── Kontrol Navigasi: Kolom Pencarian, Periode & Filter Adaptif ─── */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.banner)}
        className="op-reveal flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4 shadow-xs"
      >
        {/* Baris 1: Pencarian + Dropdown Periode & Rentang Tanggal (Data Pendaftaran) atau Urutkan (Antrean Dilewati) */}
        <div
          className={`flex ${!isSkippedView
            ? "flex-wrap items-center gap-2"
            : "flex-col gap-3 sm:flex-row sm:items-center"
            }`}
        >
          {!isSkippedView ? (
            <>
              {/* Kolom Pencarian Data Pendaftaran */}
              <div className="relative w-full sm:w-auto sm:flex-1 min-w-0">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-2 sm:left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari No.antrean, nama warga, NIK, atau No.KK"
                  className={`flex h-8 w-full rounded-md border border-input bg-background pl-7 sm:pl-8 py-1 text-xs placeholder:text-[11px] sm:placeholder:text-xs text-foreground placeholder:text-muted-foreground text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden [&::-ms-clear]:hidden ${searchQuery.length > 0 ? "pr-7 sm:pr-8" : "pr-3 sm:pr-8"
                    }`}
                />
                {searchQuery.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="Hapus pencarian"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* 1. Dropdown Filter Periode (Hari Ini default / MTD / YTD / Semua) */}
              <div
                className="group relative w-full sm:w-48 min-w-[180px] shrink-0"
                title={
                  hasCustomDateRange
                    ? "Rentang tanggal kustom diprioritaskan — pilih periode untuk mereset tanggal kustom"
                    : "Filter periode data pendaftaran"
                }
              >
                <Calendar
                  size={14}
                  className={cn(
                    "pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 z-10",
                    hasCustomDateRange ? "text-muted-foreground/70" : "text-muted-foreground",
                  )}
                />
                <div
                  className={cn(
                    "flex items-center justify-center h-8 w-full rounded-md border pl-7 pr-6 text-xs font-roboto font-medium text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                    hasCustomDateRange
                      ? "border-dashed border-border bg-muted/60 text-muted-foreground"
                      : periodeFilter !== "HARI_INI"
                        ? "border-primary/40 bg-primary/5 text-primary"
                        : "border-input bg-background text-foreground",
                  )}
                >
                  <span className="truncate">
                    {hasCustomDateRange ? "Mengikuti Tanggal" : activePeriodeLabel}
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <select
                  id="filter-arsip-periode-select"
                  value={periodeFilter}
                  onChange={(e) =>
                    handlePeriodeChange(e.target.value as PendaftaranPeriodeFilter)
                  }
                  aria-label="Filter periode pendaftaran"
                  style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px" }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                >
                  {PERIODE_PENDAFTARAN_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                      style={{
                        fontFamily: "var(--font-roboto), Roboto, sans-serif",
                        fontSize: "12px",
                        textAlign: "center",
                      }}
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. Rentang Tanggal Kustom (diprioritaskan di atas periode bila diisi) */}
              <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                <DatepickerDMY
                  id="filter-arsip-tanggal-dari"
                  value={arsipTanggalDari}
                  onChange={(newVal) =>
                    handleDateRangeChange(newVal, arsipTanggalSampai)
                  }
                  max={arsipTanggalSampai || undefined}
                  className="w-full sm:w-36"
                  triggerClassName="h-8 text-xs rounded-md"
                  placeholder="HH/BB/TTTT"
                  ariaLabel="Filter tanggal dari"
                />
                <span className="text-muted-foreground shrink-0 text-xs font-medium">s/d</span>
                <DatepickerDMY
                  id="filter-arsip-tanggal-sampai"
                  value={arsipTanggalSampai}
                  onChange={(newVal) =>
                    handleDateRangeChange(arsipTanggalDari, newVal)
                  }
                  min={arsipTanggalDari || undefined}
                  className="w-full sm:w-36"
                  triggerClassName="h-8 text-xs rounded-md"
                  placeholder="HH/BB/TTTT"
                  ariaLabel="Filter tanggal sampai"
                />
              </div>
            </>
          ) : (
            <>
              {/* Input Pencarian Antrean Dilewati */}
              <div className="relative w-full sm:flex-1 min-w-0">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-2 sm:left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari No.antrean, nama warga, NIK, atau No.KK"
                  className={`flex h-8 w-full rounded-md border border-input bg-background pl-7 sm:pl-8 py-1 text-xs placeholder:text-[11px] sm:placeholder:text-xs text-foreground placeholder:text-muted-foreground text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden [&::-ms-clear]:hidden ${searchQuery.length > 0 ? "pr-7 sm:pr-8" : "pr-3 sm:pr-8"
                    }`}
                />
                {searchQuery.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="Hapus pencarian"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Kontrol Pengurutan Antrean Dilewati */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="group relative flex-1 sm:flex-initial w-36 sm:w-44 min-w-[144px] shrink-0">
                  <ArrowUpDown
                    size={14}
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                  />
                  <div
                    className={cn(
                      "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                      sortOrder !== "nomor" &&
                        "border-primary/40 bg-primary/5 text-primary",
                    )}
                  >
                    <span className="truncate">
                      {sortOrder === "nomor"
                        ? "Nomor Antrean"
                        : sortOrder === "waktu-asc"
                          ? "Terlama ke Terbaru"
                          : sortOrder === "waktu-desc"
                            ? "Terbaru ke Terlama"
                            : "Nama A-Z"}
                    </span>
                  </div>
                  <ChevronDown
                    size={14}
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                  />
                  <select
                    id="sort-antrean-dilewati-select"
                    value={sortOrder}
                    onChange={(e) =>
                      setSortOrder(e.target.value as RiwayatSortOrder)
                    }
                    aria-label="Pilihan urutan antrean dilewati"
                    style={{
                      fontFamily: "var(--font-roboto), Roboto, sans-serif",
                      fontSize: "12px",
                    }}
                    className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                  >
                    <option value="nomor" className="text-center font-roboto text-xs">
                      Nomor Antrean
                    </option>
                    <option value="waktu-asc" className="text-center font-roboto text-xs">
                      Terlama ke Terbaru
                    </option>
                    <option value="waktu-desc" className="text-center font-roboto text-xs">
                      Terbaru ke Terlama
                    </option>
                    <option value="nama-az" className="text-center font-roboto text-xs">
                      Nama A-Z
                    </option>
                  </select>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Baris 2: Filter Adaptif Mode HARI_INI & Antrean Dilewati */}
        {(isRealtimeTodayMode || isSkippedView) && (
          <div className="flex flex-col gap-2.5 border-t border-border/60 pt-3 text-xs">
            <div
              className={cn(
                "grid grid-cols-2 gap-2 flex-1 min-w-0",
                isRealtimeTodayMode
                  ? "md:grid-cols-4"
                  : "sm:grid-cols-3",
              )}
            >
              {/* Status Antrean (khusus HARI_INI, tanpa opsi Dilewati) */}
              {isRealtimeTodayMode && (
                <div className="group relative w-full min-w-0">
                  <Filter
                    size={14}
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                  />
                  <div
                    className={cn(
                      "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                      statusFilter !== "ALL" &&
                        "border-primary/40 bg-primary/5 text-primary",
                    )}
                  >
                    <span className="truncate">
                      {STATUS_FILTER_LABELS[statusFilter] ?? "Semua"}
                    </span>
                  </div>
                  <ChevronDown
                    size={14}
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                  />
                  <select
                    id="filter-status-select"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="Filter status antrean"
                    style={{
                      fontFamily: "var(--font-roboto), Roboto, sans-serif",
                      fontSize: "12px",
                    }}
                    className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                  >
                    {TODAY_STATUS_OPTIONS.map((opt) => (
                      <option
                        key={opt.value}
                        value={opt.value}
                        className="text-center font-roboto text-xs"
                      >
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Kluster / Jalur Antrean */}
              <div className="group relative w-full min-w-0">
                <Layers
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <div
                  className={cn(
                    "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                    klusterFilter !== "" &&
                      "border-primary/40 bg-primary/5 text-primary",
                  )}
                >
                  <span className="truncate">
                    {KLUSTER_FILTER_OPTIONS.find(
                      (opt) => opt.value === klusterFilter,
                    )?.label || "Semua Kluster"}
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <select
                  id={
                    isRealtimeTodayMode
                      ? "filter-hari-ini-kluster-select"
                      : "filter-dilewati-kluster-select"
                  }
                  value={klusterFilter}
                  onChange={(e) => setKlusterFilter(e.target.value)}
                  aria-label="Filter kluster atau jalur antrean"
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                >
                  {KLUSTER_FILTER_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Sasaran Saat Daftar (dinamis dari aturanStatusUsia) */}
              <div className="group relative w-full min-w-0">
                <Users
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <div
                  className={cn(
                    "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                    sasaranFilter !== "" &&
                      "border-primary/40 bg-primary/5 text-primary",
                  )}
                >
                  <span className="truncate">
                    {sasaranFilterOptions.find(
                      (opt) => opt.value === sasaranFilter,
                    )?.label || "Semua Sasaran"}
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <select
                  id={
                    isRealtimeTodayMode
                      ? "filter-hari-ini-sasaran-select"
                      : "filter-dilewati-sasaran-select"
                  }
                  value={sasaranFilter}
                  onChange={(e) => setSasaranFilter(e.target.value)}
                  aria-label="Filter sasaran saat daftar"
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                >
                  {sasaranFilterOptions.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* RT (dinamis aktif tanpa RW karena operasional berlangsung 1 RW) */}
              <div
                className={cn(
                  "group relative w-full min-w-0",
                  isSkippedView && "col-span-2 sm:col-span-1",
                )}
              >
                <MapPin
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <div
                  className={cn(
                    "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                    rtFilter !== "" &&
                      "border-primary/40 bg-primary/5 text-primary",
                  )}
                >
                  <span className="truncate">
                    {operationalRtOptions.find((opt) => opt.value === rtFilter)
                      ?.label || (rtFilter ? `RT ${rtFilter}` : "Semua RT")}
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <select
                  id={
                    isRealtimeTodayMode
                      ? "filter-hari-ini-rt-select"
                      : "filter-dilewati-rt-select"
                  }
                  value={rtFilter}
                  onChange={(e) => setRtFilter(e.target.value)}
                  aria-label="Filter wilayah RT"
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                >
                  {operationalRtOptions.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Baris 3: Kontrol Tampilan Mode HARI_INI (Hanya Panggilan Ulang & Urutan) */}
            {isRealtimeTodayMode && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {/* Toggle Hanya Panggilan Ulang (khusus mode HARI_INI) */}
                <button
                  id="toggle-hanya-panggilan-ulang"
                  type="button"
                  title="Hanya Panggilan Ulang"
                  aria-pressed={onlyRecalled}
                  onClick={() => setOnlyRecalled((prev) => !prev)}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 h-8 w-full rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap",
                    onlyRecalled
                      ? "border-primary bg-primary/10 text-primary shadow-2xs"
                      : "border-input bg-background text-foreground hover:bg-muted",
                  )}
                >
                  <PhoneCall size={13} className="shrink-0" />
                  <span className="truncate">Hanya Panggilan Ulang</span>
                </button>

                {/* Kontrol Pengurutan Mode HARI_INI */}
                <div className="group relative w-full min-w-0">
                  <ArrowUpDown
                    size={14}
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                  />
                  <div
                    className={cn(
                      "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                      sortOrder !== "nomor" &&
                        "border-primary/40 bg-primary/5 text-primary",
                    )}
                  >
                    <span className="truncate">
                      {sortOrder === "nomor"
                        ? "Nomor Antrean"
                        : sortOrder === "waktu-asc"
                          ? "Terlama ke Terbaru"
                          : sortOrder === "waktu-desc"
                            ? "Terbaru ke Terlama"
                            : "Nama A-Z"}
                    </span>
                  </div>
                  <ChevronDown
                    size={14}
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                  />
                  <select
                    id="sort-antrean-hari-ini-select"
                    value={sortOrder}
                    onChange={(e) =>
                      setSortOrder(e.target.value as RiwayatSortOrder)
                    }
                    aria-label="Pilihan urutan data pendaftaran hari ini"
                    style={{
                      fontFamily: "var(--font-roboto), Roboto, sans-serif",
                      fontSize: "12px",
                    }}
                    className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                  >
                    <option value="nomor" className="text-center font-roboto text-xs">
                      Nomor Antrean
                    </option>
                    <option value="waktu-asc" className="text-center font-roboto text-xs">
                      Terlama ke Terbaru
                    </option>
                    <option value="waktu-desc" className="text-center font-roboto text-xs">
                      Terbaru ke Terlama
                    </option>
                    <option value="nama-az" className="text-center font-roboto text-xs">
                      Nama A-Z
                    </option>
                  </select>
                </div>
              </div>
            )}

            {/* Baris Info Ringkas / Tautan Antrean Dilewati & Reset Filter */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              {isRealtimeTodayMode ? (
                <p className="inline-flex items-start sm:items-center gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
                  <Info size={13} className="shrink-0 mt-0.5 sm:mt-0 text-primary" />
                  <span>
                    Antrean yang dilewati hari ini dikelola melalui submenu{" "}
                    <Link
                      href="/meja-pendaftaran/riwayat-pendaftaran/antrean-dilewati"
                      className="font-semibold text-primary underline underline-offset-2 hover:text-primary/80"
                    >
                      Antrean Dilewati
                    </Link>{" "}
                    (untuk aksi Panggil Ulang).
                  </span>
                </p>
              ) : (
                <span />
              )}

              {isRealtimeTodayMode && hasActiveDataFilters && (
                <Button
                  id="btn-reset-filter-data-pendaftaran"
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetDataFilters}
                  className="h-8 gap-1 text-xs text-muted-foreground hover:text-foreground self-end sm:self-center shrink-0 rounded-md"
                >
                  <RotateCcw size={12} />
                  <span>Reset Filter</span>
                </Button>
              )}

              {isSkippedView && hasActiveSkippedFilters && (
                <Button
                  id="btn-reset-filter-dilewati"
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetSkippedFilters}
                  className="h-8 gap-1 text-xs text-muted-foreground hover:text-foreground self-end sm:self-center shrink-0 rounded-md"
                >
                  <RotateCcw size={12} />
                  <span>Reset Filter</span>
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Baris 2: Filter Interaktif Mode Historis / Lintas Hari (MTD, YTD, SEMUA, Tanggal Kustom) */}
        {isHistoricalMode && (
          <div className="flex flex-col gap-2.5 border-t border-border/60 pt-3 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {/* 1. Filter RW (snapshot historis rt_rw_saat_daftar) */}
              <div className="group relative w-full min-w-0">
                <MapPin
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <div
                  className={cn(
                    "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                    arsipRw !== "" &&
                      "border-primary/40 bg-primary/5 text-primary",
                  )}
                >
                  <span className="truncate">
                    {arsipRwOptions.find((opt) => opt.value === arsipRw)
                      ?.label || (arsipRw ? `RW ${arsipRw}` : "Semua RW")}
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <select
                  id="filter-arsip-rw-select"
                  value={arsipRw}
                  onChange={(e) => handleArsipRwChange(e.target.value)}
                  aria-label="Filter wilayah RW saat daftar"
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                >
                  {arsipRwOptions.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. Filter RT cascading (snapshot historis rt_rw_saat_daftar) */}
              <div className="group relative w-full min-w-0">
                <MapPin
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <div
                  className={cn(
                    "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                    arsipRt !== "" &&
                      "border-primary/40 bg-primary/5 text-primary",
                  )}
                >
                  <span className="truncate">
                    {arsipRtOptions.find((opt) => opt.value === arsipRt)
                      ?.label || (arsipRt ? `RT ${arsipRt}` : "Semua RT")}
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <select
                  id="filter-arsip-rt-select"
                  value={arsipRt}
                  onChange={(e) => setArsipRt(e.target.value)}
                  aria-label="Filter wilayah RT saat daftar"
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                >
                  {arsipRtOptions.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 3. Filter Kluster / Jalur Antrean */}
              <div className="group relative w-full min-w-0">
                <Layers
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <div
                  className={cn(
                    "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                    klusterFilter !== "" &&
                      "border-primary/40 bg-primary/5 text-primary",
                  )}
                >
                  <span className="truncate">
                    {KLUSTER_FILTER_OPTIONS.find(
                      (opt) => opt.value === klusterFilter,
                    )?.label || "Semua Kluster"}
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <select
                  id="filter-arsip-kluster-select"
                  value={klusterFilter}
                  onChange={(e) => setKlusterFilter(e.target.value)}
                  aria-label="Filter kluster atau jalur antrean"
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                >
                  {KLUSTER_FILTER_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 4. Filter Sasaran Individu Dinamis (Snapshot sasaran_saat_daftar) */}
              <div className="group relative w-full min-w-0">
                <Users
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <div
                  className={cn(
                    "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                    sasaranFilter !== "" &&
                      "border-primary/40 bg-primary/5 text-primary",
                  )}
                >
                  <span className="truncate">
                    {sasaranFilterOptions.find(
                      (opt) => opt.value === sasaranFilter,
                    )?.label || "Semua Sasaran"}
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <select
                  id="filter-arsip-sasaran-select"
                  value={sasaranFilter}
                  onChange={(e) => setSasaranFilter(e.target.value)}
                  aria-label="Filter sasaran individu saat daftar"
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                >
                  {sasaranFilterOptions.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 5. Filter Domisili (nilai terkini master_warga.domisili) */}
              <div className="group relative w-full min-w-0">
                <Home
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <div
                  className={cn(
                    "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                    arsipDomisili !== "" &&
                      "border-primary/40 bg-primary/5 text-primary",
                  )}
                >
                  <span className="truncate">
                    {DOMISILI_FILTER_OPTIONS.find(
                      (opt) => opt.value === arsipDomisili,
                    )?.label || "Semua Domisili"}
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <select
                  id="filter-arsip-domisili-select"
                  value={arsipDomisili}
                  onChange={(e) => setArsipDomisili(e.target.value)}
                  aria-label="Filter domisili pendaftaran"
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                >
                  {DOMISILI_FILTER_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 6. Filter Status Adaptif Lintas Hari (mencakup status aktif hari ini + Selesai & Dilewati) */}
              <div className="group relative w-full min-w-0">
                <Filter
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <div
                  className={cn(
                    "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                    statusFilter !== "ALL" &&
                      "border-primary/40 bg-primary/5 text-primary",
                  )}
                >
                  <span className="truncate">
                    {STATUS_FILTER_LABELS[statusFilter] ?? "Semua"}
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <select
                  id="filter-arsip-status-select"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter status data pendaftaran"
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                >
                  {HISTORICAL_STATUS_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 7. Sorting Data Lintas Hari (col-span-2 agar baris kedua simetris) */}
              <div className="col-span-2 sm:col-span-2 group relative w-full min-w-0">
                <ArrowUpDown
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <div
                  className={cn(
                    "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                    arsipSortOrder !== "terbaru" &&
                      "border-primary/40 bg-primary/5 text-primary",
                  )}
                >
                  <span className="truncate">
                    {ARSIP_SORT_OPTIONS.find(
                      (opt) => opt.value === arsipSortOrder,
                    )?.label || "Terbaru ke Terlama"}
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <select
                  id="sort-arsip-select"
                  value={arsipSortOrder}
                  onChange={(e) =>
                    setArsipSortOrder(e.target.value as ArchiveSortOrder)
                  }
                  aria-label="Urutkan data pendaftaran"
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                >
                  {ARSIP_SORT_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Baris Aksi Historis: Muat Lebih Banyak & Reset Filter */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="w-full sm:w-auto shrink-0 flex items-center">
                <Button
                  id="btn-arsip-load-more"
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleLoadMoreArsip}
                  disabled={
                    visibleCount >= filteredDataset.length || isLoadingMore
                  }
                  className="h-8 w-full sm:w-auto gap-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors rounded-md border border-input shadow-2xs disabled:opacity-60 disabled:cursor-not-allowed"
                  title={
                    visibleCount < filteredDataset.length
                      ? `Muat data berikutnya (${filteredDataset.length - visibleCount} tersisa)`
                      : "Seluruh data telah dimuat"
                  }
                >
                  {isLoadingMore ? (
                    <Loader2
                      size={13}
                      className="animate-spin text-primary shrink-0"
                    />
                  ) : (
                    <ChevronDown
                      size={13}
                      className="text-primary shrink-0"
                    />
                  )}
                  <span>
                    {visibleCount < filteredDataset.length
                      ? `Muat Lebih Banyak (${Math.min(16, filteredDataset.length - visibleCount)})`
                      : `Semua Data Dimuat (${filteredDataset.length})`}
                  </span>
                </Button>
              </div>

              {hasActiveDataFilters && (
                <Button
                  id="btn-reset-filter-data-pendaftaran"
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetDataFilters}
                  className="h-8 gap-1 text-xs text-muted-foreground hover:text-foreground self-end sm:self-center rounded-md"
                >
                  <RotateCcw size={12} />
                  <span>Reset Filter</span>
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Loading Indicator Awal (Skeleton Shimmer Bertahap) */}
      {isLoading && (
        <div className="space-y-4 min-h-[360px]" aria-busy="true" aria-label="Memuat data pendaftaran">
          <div style={skeletonStaggerStyle(0)} className="skeleton-stagger h-4 w-56 rounded shimmer-soft" />
          <OperationalCardSkeleton
            count={8}
            bodyRows={3}
            showFooter={true}
            baseDelayMs={40}
            gridClassName="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-2 lg:grid-cols-4"
          />
        </div>
      )}

      {/* ─── CARD VIEW KONTEN ─── */}
      {!isLoading && (
        <div key={`${activeTab}-${isHistoricalMode ? "hist" : "today"}`} className="space-y-4 min-h-[360px]">
          {/* Header Info Status & Pill Ringkasan */}
          <div
            style={revealStyle(20)}
            className="op-reveal flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-muted-foreground"
          >
            <p className="leading-relaxed">
              Menampilkan{" "}
              <strong className="font-semibold text-foreground">
                {filteredDataset.length}
              </strong>{" "}
              {hideTabBar ? "data pada halaman" : "data pada tab"}{" "}
              <strong className="font-semibold text-foreground">
                {isSkippedView ? "Antrean Dilewati" : "Data Pendaftaran"}
              </strong>
              {isArchiveLoading && (
                <Loader2 size={12} className="inline animate-spin text-primary ml-1.5 align-middle" />
              )}
            </p>
            {hideTabBar && (
              <div
                aria-label={
                  isSkippedView
                    ? "Ringkasan jumlah antrean dilewati"
                    : "Ringkasan periode data pendaftaran"
                }
                className="flex flex-wrap items-center gap-1.5"
              >
                {isSkippedView ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary whitespace-nowrap">
                    <span>Antrean Dilewati</span>
                    <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold leading-none text-primary-foreground">
                      {skippedQueues.length}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground whitespace-nowrap">
                    <span>
                      {hasCustomDateRange
                        ? `Tanggal: ${formattedCustomDateLabel}`
                        : `Periode: ${activePeriodeLabel}`}
                    </span>
                  </span>
                )}
              </div>
            )}
          </div>

          {isHistoricalMode && isArchiveLoading && filteredDataset.length === 0 ? (
            <OperationalCardSkeleton
              count={8}
              bodyRows={3}
              showFooter={true}
              baseDelayMs={20}
              gridClassName="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-2 lg:grid-cols-4"
            />
          ) : filteredDataset.length === 0 ? (
            <div
              style={revealStyle(45)}
              className="op-reveal flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-12 text-center px-4"
            >
              <Clock3 size={36} className="text-muted-foreground/60 mb-2" />
              <p className="text-sm font-medium text-foreground">
                Tidak ada data pendaftaran yang sesuai.
              </p>
              <p className="text-xs text-muted-foreground mt-1 max-w-md">
                {isSkippedView
                  ? hasActiveSkippedFilters
                    ? "Coba sesuaikan kata kunci pencarian atau filter yang aktif."
                    : "Belum ada antrean yang dilewati hari ini."
                  : isRealtimeTodayMode
                    ? hasActiveDataFilters
                      ? "Coba sesuaikan kata kunci pencarian atau filter yang aktif."
                      : "Belum ada data pendaftaran hari ini. Ubah filter Periode untuk melihat data sebelumnya."
                    : hasActiveDataFilters
                      ? "Coba sesuaikan kata kunci pencarian atau filter yang aktif."
                      : "Belum ada catatan pendaftaran pada periode ini."}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-2 lg:grid-cols-4">
                {displayedDataset.map((queue, cardIdx) => {
                  const isRecalled = Boolean(queue.recalledAt);
                  const itemDateStr =
                    (queue.tanggalDaftar && /^\d{4}-\d{2}-\d{2}/.test(queue.tanggalDaftar)
                      ? queue.tanggalDaftar.substring(0, 10)
                      : null) ||
                    (queue.waktuDaftar && /^\d{4}-\d{2}-\d{2}/.test(queue.waktuDaftar)
                      ? queue.waktuDaftar.substring(0, 10)
                      : null);
                  const isItemToday = itemDateStr === activeTodayWib;
                  const isHistoricalRecordId = queue.id.startsWith("rp-");
                  // Aksi kartu ditentukan per item berdasarkan tanggal aktual item (bukan nama periode)
                  const canReprintReceipt =
                    !isSkippedView && isItemToday && queue.status !== "DILEWATI";
                  const canRecallQueue = isSkippedView && !isHistoricalRecordId;
                  const isReadOnlyPastItem = !isSkippedView && !isItemToday;
                  const isTodaySkippedInHistorical =
                    !isSkippedView && isItemToday && queue.status === "DILEWATI";

                  let timeLabelPrefix = "Daftar: ";
                  let timeColorClass = "text-muted-foreground";
                  let timeValue = queue.waktuDaftar
                    ? new Date(queue.waktuDaftar).toLocaleTimeString("id-ID", {
                        timeZone: "Asia/Jakarta",
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : queue.waktu ?? "-";

                  if (queue.status === "SELESAI") {
                    timeLabelPrefix = "Selesai: ";
                    timeColorClass = "text-emerald-600";
                    timeValue = queue.waktuSelesai
                      ? new Date(queue.waktuSelesai).toLocaleTimeString("id-ID", {
                          timeZone: "Asia/Jakarta",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "-";
                  } else if (queue.status === "DILEWATI") {
                    timeLabelPrefix = "Dilewati: ";
                    timeColorClass = "text-destructive";
                    timeValue = queue.waktuDilewati
                      ? new Date(queue.waktuDilewati).toLocaleTimeString("id-ID", {
                          timeZone: "Asia/Jakarta",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : queue.waktu ?? "-";
                  } else if (queue.status === "DIPANGGIL") {
                    timeLabelPrefix = "Dipanggil: ";
                    timeColorClass = "text-amber-600";
                    timeValue = queue.waktuDipanggil
                      ? new Date(queue.waktuDipanggil).toLocaleTimeString("id-ID", {
                          timeZone: "Asia/Jakarta",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : timeValue;
                  } else if (queue.status === "SEDANG_DIPERIKSA") {
                    timeLabelPrefix = "Diperiksa: ";
                    timeColorClass = "text-primary";
                    timeValue = queue.waktuDiperiksa
                      ? new Date(queue.waktuDiperiksa).toLocaleTimeString("id-ID", {
                          timeZone: "Asia/Jakarta",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : queue.waktuDipanggil
                        ? new Date(queue.waktuDipanggil).toLocaleTimeString("id-ID", {
                            timeZone: "Asia/Jakarta",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : timeValue;
                  }

                  return (
                    <div
                      key={queue.id}
                      className="op-reveal flex flex-col justify-between rounded-lg border border-border/80 bg-card p-3 sm:p-4 shadow-xs transition-[border-color,box-shadow,background-color] duration-200 ease-in-out hover:border-primary/30 hover:shadow-md hover:bg-primary/5 hover:ring-1 hover:ring-primary/20"
                      style={cardStaggerStyle(cardIdx, {
                        baseDelayMs: 40,
                        stepMs: 32,
                        maxDelayMs: 256,
                        batchSize: 16,
                      })}
                    >
                      {/* Header Card: Nomor Antrean & Badge Status / Panggilan Ulang */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1 min-w-0">
                          <span className="text-[9.5px] sm:text-[11px] font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">
                            No. Antrean
                          </span>
                          <Badge
                            variant={
                              STATUS_BADGE_VARIANTS[queue.status] ?? "outline"
                            }
                            className="text-[9px] sm:text-[10px] px-1.5 py-0.5 shrink-0 font-medium leading-tight whitespace-nowrap"
                          >
                            {STATUS_LABELS[queue.status] ?? queue.status}
                          </Badge>
                        </div>

                        <div className="flex items-center justify-between gap-1 min-w-0">
                          <p className="text-base sm:text-xl font-bold tracking-tight text-primary whitespace-nowrap leading-none">
                            {queue.receiptNumber}
                          </p>
                          {/* Badge Panggilan Ulang hanya bersifat visual UI untuk hari berjalan non-dilewati */}
                          {isRecalled &&
                            isItemToday &&
                            !isSkippedView &&
                            queue.status !== "DILEWATI" && (
                              <Badge
                                variant="outline"
                                className="border-primary/30 bg-primary/10 text-primary text-[7.5px] sm:text-[8.5px] px-1 py-0.5 font-semibold shrink-0 leading-none whitespace-nowrap tracking-tight"
                              >
                                Panggilan Ulang
                              </Badge>
                            )}
                        </div>
                      </div>

                      {/* ─── 5 Field Utama Tampilan Depan Kartu ─── */}
                      <div className="pt-2">
                        {isHistoricalMode ? (
                          <div className="space-y-1.5 text-xs text-foreground">
                            {/* Field 1: Tanggal Pendaftaran */}
                            <div className="flex items-center gap-1.5 text-muted-foreground min-w-0 text-xs">
                              <Calendar size={12} className="shrink-0 text-primary" />
                              <span className="truncate">
                                Tanggal:{" "}
                                <strong className="text-foreground font-medium">
                                  {queue.tanggalDaftar
                                    ? new Date(queue.tanggalDaftar + "T00:00:00+07:00").toLocaleDateString(
                                      "id-ID",
                                      {
                                        timeZone: "Asia/Jakarta",
                                        day: "numeric",
                                        month: "short",
                                        year: "numeric",
                                      }
                                    )
                                    : queue.tanggal ?? "-"}
                                </strong>
                              </span>
                            </div>
                            {/* Field 2: NIK + NIK Sementara badge */}
                            <div className="space-y-0.5">
                              <p className="truncate text-[10.5px] sm:text-xs text-muted-foreground">
                                NIK: <span className="font-mono text-foreground font-medium">{queue.nik ?? "-"}</span>
                              </p>
                              {isNikSementara(queue.nik) && (
                                <div className="pt-0.5">
                                  <NikSementaraBadge className="ml-0" />
                                </div>
                              )}
                            </div>
                            {/* Field 3: Nama Warga */}
                            <p
                              className="font-semibold text-xs text-foreground truncate"
                              title={queue.residentName ?? "Warga Tanpa Nama"}
                            >
                              {queue.residentName ?? "Warga Tanpa Nama"}
                            </p>
                            {/* Field 4: Sasaran Saat Daftar (Snapshot) */}
                            <div className="pt-0.5 text-xs min-w-0">
                              <span className="text-[10px] sm:text-[11px] text-muted-foreground block leading-tight">
                                Sasaran Saat Daftar:
                              </span>
                              <p
                                className="font-semibold text-foreground truncate mt-0.5"
                                title={queue.sasaranIndividu ?? "Umum"}
                              >
                                {queue.sasaranIndividu ?? "Umum"}
                              </p>
                            </div>
                            {/* Field 5: Waktu sesuai status aktual */}
                            <div className="flex items-center gap-1.5 text-muted-foreground min-w-0 text-xs">
                              <Clock
                                size={12}
                                className={cn("shrink-0", timeColorClass)}
                              />
                              <span className="truncate">
                                {timeLabelPrefix}
                                <strong className="text-foreground font-medium">
                                  {timeValue}
                                </strong>
                              </span>
                            </div>
                          </div>
                        ) : isSkippedView ? (
                          <div className="space-y-1.5 text-xs text-foreground">
                            <div className="space-y-0.5">
                              <p className="truncate text-[10.5px] sm:text-xs text-muted-foreground">
                                NIK: <span className="font-mono text-foreground font-medium">{queue.nik ?? "-"}</span>
                              </p>
                              {isNikSementara(queue.nik) && (
                                <div className="pt-0.5">
                                  <NikSementaraBadge className="ml-0" />
                                </div>
                              )}
                            </div>
                            <p
                              className="font-semibold text-xs text-foreground truncate"
                              title={queue.residentName ?? "Warga Tanpa Nama"}
                            >
                              {queue.residentName ?? "Warga Tanpa Nama"}
                            </p>
                            <div className="flex items-center gap-1.5 text-muted-foreground min-w-0 text-xs">
                              <Clock size={12} className="shrink-0 text-destructive" />
                              <span className="truncate">
                                Dilewati:{" "}
                                <strong className="text-foreground font-semibold">
                                  {queue.waktuDilewati
                                    ? new Date(queue.waktuDilewati).toLocaleTimeString(
                                      "id-ID",
                                      { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" }
                                    )
                                    : queue.waktu ?? "-"}
                                </strong>
                              </span>
                            </div>
                            <div className="pt-0.5 text-xs min-w-0">
                              <span className="text-[10px] sm:text-[11px] text-muted-foreground block leading-tight">
                                Sasaran Saat Daftar:
                              </span>
                              <p
                                className="font-semibold text-foreground truncate mt-0.5"
                                title={queue.sasaranIndividu ?? "Umum / Belum Terdaftar"}
                              >
                                {queue.sasaranIndividu ?? "Umum / Belum Terdaftar"}
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1.5 text-xs text-foreground">
                            <div className="space-y-0.5">
                              <p className="truncate text-[10.5px] sm:text-xs text-muted-foreground">
                                NIK: <span className="font-mono text-foreground font-medium">{queue.nik ?? "-"}</span>
                              </p>
                              {isNikSementara(queue.nik) && (
                                <div className="pt-0.5">
                                  <NikSementaraBadge className="ml-0" />
                                </div>
                              )}
                            </div>
                            <p
                              className="font-semibold text-xs text-foreground truncate"
                              title={queue.residentName ?? "Warga Tanpa Nama"}
                            >
                              {queue.residentName ?? "Warga Tanpa Nama"}
                            </p>
                            <div className="pt-0.5 text-xs min-w-0">
                              <span className="text-[10px] sm:text-[11px] text-muted-foreground block leading-tight">
                                Sasaran Saat Daftar:
                              </span>
                              <p
                                className="font-semibold text-foreground truncate mt-0.5"
                                title={queue.sasaranIndividu ?? "Umum / Belum Terdaftar"}
                              >
                                {queue.sasaranIndividu ?? "Umum / Belum Terdaftar"}
                              </p>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* ─── Tombol Aksi di Pojok Kanan Bawah (Guardrail per Tanggal Item & ID) ─── */}
                      <div className="flex items-center justify-end gap-2 border-t border-border/50 pt-3 mt-3">
                        {/* Item hari sebelumnya (< todayWib): selalu read-only tanpa cetak/panggil ulang */}
                        {isReadOnlyPastItem && (
                          <span className="text-[11px] text-muted-foreground italic mr-auto">
                            Arsip Tersimpan
                          </span>
                        )}

                        {/* Item hari ini berstatus DILEWATI yang terlihat di MTD/YTD/SEMUA: tanpa cetak/panggil ulang */}
                        {isTodaySkippedInHistorical && (
                          <Link
                            href="/meja-pendaftaran/riwayat-pendaftaran/antrean-dilewati"
                            className="text-[10.5px] text-muted-foreground italic hover:text-primary hover:underline mr-auto truncate"
                          >
                            Di Antrean Dilewati
                          </Link>
                        )}

                        {/* Aksi Panggil Ulang HANYA di submenu Antrean Dilewati dengan ID antrean asli */}
                        {canRecallQueue && (
                          <CardActionButton
                            id={`btn-panggil-ulang-${queue.id}`}
                            label="Panggil Ulang"
                            aria-label={`Panggil ulang antrean ${queue.receiptNumber}`}
                            disabled={pendingRecallId === queue.id}
                            icon={
                              pendingRecallId === queue.id ? (
                                <Loader2 size={17} className="animate-spin text-primary shrink-0" />
                              ) : (
                                <PhoneCall size={17} className="text-primary shrink-0" />
                              )
                            }
                            onClick={() => void handleRecall(queue.id)}
                            className="border-primary/30 text-primary hover:border-primary hover:bg-primary/10 hover:text-primary"
                            tooltipAlign="center"
                          />
                        )}

                        {/* Aksi Cetak Ulang Struk HANYA untuk item hari operasional berjalan non-DILEWATI */}
                        {canReprintReceipt && (
                          <CardActionButton
                            id={`btn-cetak-ulang-${queue.id}`}
                            label="Cetak Ulang Struk"
                            aria-label={`Cetak ulang struk antrean ${queue.receiptNumber}`}
                            icon={<Printer size={17} className="text-primary shrink-0" />}
                            onClick={() => handleOpenCetakUlang(queue)}
                            className="border-primary/30 text-primary hover:border-primary hover:bg-primary/10 hover:text-primary"
                            tooltipAlign="center"
                          />
                        )}

                        {/* Tombol Lihat selalu tersedia */}
                        <CardActionButton
                          id={`btn-lihat-${queue.id}`}
                          label="Lihat Rincian Data"
                          aria-label={`Lihat rincian data antrean ${queue.receiptNumber}`}
                          icon={<Eye size={17} className="shrink-0 text-muted-foreground" />}
                          onClick={() => handleOpenViewDetail(queue)}
                          className="text-muted-foreground hover:border-border hover:bg-muted hover:text-foreground"
                          tooltipAlign="right"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Sentinel Elemen & Indikator Infinite Scroll */}
              {visibleCount < filteredDataset.length ? (
                <div
                  ref={infiniteSentinelRef}
                  className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground"
                >
                  <Loader2 size={16} className="animate-spin text-primary" />
                  <span>Memuat data pendaftaran berikutnya…</span>
                </div>
              ) : (
                filteredDataset.length > 16 && (
                  <div className="py-4 text-center text-xs text-muted-foreground">
                    Seluruh data pendaftaran ({filteredDataset.length} data) telah ditampilkan.
                  </div>
                )
              )}
            </>
          )}
        </div>
      )}

      {/* ─── MODAL DETAIL RINCIAN FIELD LENGKAP (§2.4, §3.3, §9.2, _Global/03.md §17.1, §18.1) ─── */}
      {mounted && viewDetailModalOpen && selectedQueueDetail && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="detail-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-md p-3 sm:p-4 animate-in fade-in duration-200"
        >
          <div
            className="relative flex flex-col w-full max-w-md max-h-[90vh] rounded-lg border border-border bg-card shadow-xl animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Modal (Pinned / shrink-0) */}
            <div className="border-b border-border/70 p-5 pb-3.5 shrink-0">
              <div>
                <h3
                  id="detail-modal-title"
                  className="text-lg font-bold text-foreground"
                >
                  Rincian Data
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Nomor Antrean:{" "}
                  <strong className="text-primary font-bold">
                    {selectedQueueDetail.receiptNumber}
                  </strong>
                </p>
              </div>
            </div>

            {/* Field Lengkap Data Antrean (§2.4 / §3.3 / §9.2) - Scroll Internal */}
            <div className="overflow-y-auto flex-1 min-h-0 p-5 pt-3.5 pb-4">
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div className="space-y-0.5">
                  <dt className="text-muted-foreground">Nomor Antrean</dt>
                  <dd className="font-bold text-foreground text-primary">
                    {selectedQueueDetail.receiptNumber}
                  </dd>
                </div>
                <div className="space-y-0.5">
                  <dt className="text-muted-foreground">Status Antrean</dt>
                  <dd className="font-semibold text-foreground">
                    <Badge
                      variant={
                        STATUS_BADGE_VARIANTS[selectedQueueDetail.status] ??
                        "outline"
                      }
                      className="text-[11px]"
                    >
                      {STATUS_LABELS[selectedQueueDetail.status] ??
                        selectedQueueDetail.status}
                    </Badge>
                  </dd>
                </div>
                <div className="space-y-0.5">
                  <dt className="text-muted-foreground">Tanggal Pendaftaran</dt>
                  <dd className="font-semibold text-foreground">
                    {selectedQueueDetail.tanggalDaftar ??
                      selectedQueueDetail.tanggal ??
                      "-"}
                  </dd>
                </div>
                <div className="space-y-0.5">
                  <dt className="text-muted-foreground">Waktu Daftar</dt>
                  <dd className="font-semibold text-foreground">
                    {selectedQueueDetail.waktuDaftar
                      ? new Date(
                        selectedQueueDetail.waktuDaftar
                      ).toLocaleTimeString("id-ID", {
                        timeZone: "Asia/Jakarta",
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                      : selectedQueueDetail.waktu ?? "-"}
                  </dd>
                </div>
                <div className="col-span-2 space-y-0.5">
                  <dt className="text-muted-foreground">Petugas Pendaftaran</dt>
                  <dd className="font-semibold text-foreground">
                    {selectedQueueDetail.petugasNamaSnapshot || "-"}
                  </dd>
                </div>
                <div className="col-span-2 space-y-0.5 border-t border-border/50 pt-2">
                  <dt className="text-muted-foreground">Nama Warga</dt>
                  <dd className="font-semibold text-foreground text-sm">
                    {selectedQueueDetail.residentName ?? "Warga Tanpa Nama"}
                  </dd>
                </div>
                {/* NIK + NIK Sementara badge dalam modal Lihat (_Global/03.md §21.1, §21.2) */}
                <div className="space-y-0.5">
                  <dt className="text-muted-foreground">NIK</dt>
                  <dd className="font-semibold text-foreground font-mono flex items-center flex-wrap gap-1">
                    {selectedQueueDetail.nik ?? "-"}
                    {isNikSementara(selectedQueueDetail.nik) && <NikSementaraBadge />}
                  </dd>
                </div>
                {/* No. KK (_Global/03.md §6.1) */}
                <div className="space-y-0.5">
                  <dt className="text-muted-foreground">No. KK</dt>
                  <dd className="font-semibold text-foreground font-mono">
                    {selectedQueueDetail.noKk ?? "-"}
                  </dd>
                </div>
                <div className="space-y-0.5">
                  <dt className="text-muted-foreground">Jenis Kelamin</dt>
                  <dd className="font-semibold text-foreground">
                    {selectedQueueDetail.jenisKelamin ?? "-"}
                  </dd>
                </div>
                <div className="space-y-0.5">
                  <dt className="text-muted-foreground">RT / RW</dt>
                  <dd className="font-semibold text-foreground">
                    {selectedQueueDetail.rtRw ?? "-"}
                  </dd>
                </div>
                <div className="col-span-2 space-y-0.5">
                  <dt className="text-muted-foreground">
                    Sasaran Saat Daftar (Snapshot)
                  </dt>
                  <dd className="font-bold text-foreground text-primary">
                    {selectedQueueDetail.sasaranIndividu ?? "Umum"}
                  </dd>
                </div>
                {/* §9.2 & §9.3 Logika Field Waktu Selesai */}
                {selectedQueueDetail.waktuSelesai && (
                  <div className="col-span-2 space-y-0.5 border-t border-border/50 pt-2">
                    <dt className="text-muted-foreground">Waktu Selesai</dt>
                    <dd className="font-semibold text-emerald-600">
                      {new Date(selectedQueueDetail.waktuSelesai).toLocaleString("id-ID")}
                    </dd>
                  </div>
                )}
                {/* §9.2 & §9.3 Logika Field Waktu Dilewati */}
                {(selectedQueueDetail.status === "DILEWATI" || selectedQueueDetail.waktuDilewati) && (
                  <div className="col-span-2 space-y-0.5 border-t border-border/50 pt-2">
                    <dt className="text-muted-foreground">Waktu Dilewati</dt>
                    <dd className="font-semibold text-destructive">
                      {selectedQueueDetail.waktuDilewati
                        ? new Date(
                          selectedQueueDetail.waktuDilewati
                        ).toLocaleString("id-ID")
                        : selectedQueueDetail.waktu ?? "-"}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {/* Footer Modal (Pinned / shrink-0) */}
            <div className="flex justify-end border-t border-border/70 p-4 sm:px-5 shrink-0 bg-card rounded-b-lg">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setViewDetailModalOpen(false);
                  setSelectedQueueDetail(null);
                }}
              >
                Tutup
              </Button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ─── FLOATING TOAST NOTIFIKASI ERROR (Pojok Kanan Bawah, Auto-Dismiss 10 Detik) ─── */}
      {mounted && errorToast && createPortal(
        <div
          id="riwayat-pendaftaran-error-toast"
          role="alert"
          aria-live="polite"
          aria-atomic="true"
          onMouseEnter={() => {
            if (Date.now() - lastToastTouchAtRef.current < 800) return;
            setIsToastPaused(true);
          }}
          onMouseLeave={() => setIsToastPaused(false)}
          onTouchStart={() => {
            lastToastTouchAtRef.current = Date.now();
            setIsToastPaused(true);
          }}
          onTouchEnd={() => {
            lastToastTouchAtRef.current = Date.now();
            setIsToastPaused(false);
          }}
          onTouchCancel={() => setIsToastPaused(false)}
          onFocus={() => setIsToastPaused(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIsToastPaused(false);
            }
          }}
          className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] sm:inset-x-auto sm:right-6 sm:w-[24rem] md:bottom-6 z-[45] max-w-[calc(100vw-1.5rem)] animate-in fade-in slide-in-from-bottom-4 zoom-in-95 duration-300"
        >
          <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50/95 backdrop-blur-md p-3.5 sm:p-4 text-red-900 shadow-xl ring-1 ring-red-900/5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-red-200/80 bg-red-100/80 text-red-600">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-xs sm:text-[13px] font-medium leading-relaxed text-red-900 break-words">
                {errorToast.message}
              </p>
            </div>
            <button
              type="button"
              id="btn-tutup-error-toast-riwayat"
              onClick={dismissErrorToast}
              aria-label="Tutup notifikasi"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-red-700/80 transition-colors hover:bg-red-100 hover:text-red-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 active:scale-95"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* ─── POP-UP CETAK ULANG STRUK ANTREAN (§13.3, §2.5.2) ─── */}
      <StrukAntreanModal
        isOpen={cetakUlangModalOpen}
        onClose={() => {
          setCetakUlangModalOpen(false);
          setSelectedStrukData(null);
        }}
        data={selectedStrukData}
        mode="cetak_ulang"
        closeOnBackdropClick={false}
      />
    </div>
  );
}
