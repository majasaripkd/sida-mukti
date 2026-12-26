"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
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
import { cn } from "@/lib/utils";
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
 * 3 Tab Canonical Meja Pendaftaran — Menu Riwayat Pendaftaran
 * Dokumen Spesifik §1.1, _Global/01.md §15.4:
 * 1. Antrean Hari Ini
 * 2. Antrean Dilewati
 * 3. Arsip Pendaftaran
 */
export const RIWAYAT_PENDAFTARAN_TABS: readonly TabNavigationItem[] = [
  { id: "antrean-hari-ini", label: "Antrean Hari Ini" },
  { id: "antrean-dilewati", label: "Antrean Dilewati" },
  { id: "arsip-pendaftaran", label: "Arsip Pendaftaran" },
] as const;

export const STATUS_FILTER_LABELS: Record<string, string> = {
  ALL: "Semua",
  MENUNGGU: "Menunggu",
  DIPANGGIL: "Dipanggil",
  SEDANG_DIPERIKSA: "Sedang Diperiksa",
  SELESAI: "Selesai",
  DILEWATI: "Dilewati",
};

export type RiwayatPendaftaranTabId =
  (typeof RIWAYAT_PENDAFTARAN_TABS)[number]["id"];

const TODAY_STATUS_OPTIONS = [
  { value: "ALL", label: "Semua" },
  { value: "MENUNGGU", label: "Menunggu" },
  { value: "DIPANGGIL", label: "Dipanggil" },
  { value: "SEDANG_DIPERIKSA", label: "Sedang Diperiksa" },
  { value: "SELESAI", label: "Selesai" },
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
  periode?: "MTD" | "YTD" | "SEMUA";
  rw?: string;
  rt?: string;
  kluster?: string;
  domisili?: string;
  sort?: ArchiveSortOrder;
}

export const PERIODE_PENDAFTARAN_OPTIONS = [
  { value: "MTD", label: "MTD (Month-to-Date)" },
  { value: "YTD", label: "YTD (Year-to-Date)" },
  { value: "SEMUA", label: "Semua" },
] as const;

/**
 * Client-side safeguard filtering untuk Tab Arsip Pendaftaran.
 * Memastikan presisi penyaringan instan di memori browser:
 * 1. Filter status: Jika status !== "ALL", hanya data dengan status sesuai yang lolos.
 * 2. Filter sasaran: Jika sasaran terisi, hanya data dengan sasaranIndividu yang cocok persis (exact match) yang lolos.
 * 3. Filter RW/RT: Pencocokan presisi terhadap snapshot rtRw (bukan substring longgar).
 * 4. Filter kluster/jalur antrean: Prefix nomor antrean A (Kluster 2) / B (Kluster 3).
 * 5. Filter domisili: Warga Asli / Warga Luar (exact match ternormalisasi).
 * 6. Filter rentang tanggal: Prioritas rentang tanggal kustom (tanggalDari/tanggalSampai).
 *    Jika kosong, saring berdasarkan pilihan periode aktif (MTD, YTD, atau Semua).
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

  const todayStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const currentYear = todayStr.substring(0, 4);
  const currentMonth = todayStr.substring(5, 7);
  const startOfMonthStr = `${currentYear}-${currentMonth}-01`;
  const startOfYearStr = `${currentYear}-01-01`;

  const filtered = items.filter((item) => {
    if (seenIds.has(item.id)) return false;
    seenIds.add(item.id);

    // Safeguard 1: Status akhir (SELESAI atau DILEWATI)
    if (statusFilter && statusFilter !== "ALL") {
      if (item.status !== statusFilter) {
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

    // Safeguard 6: Rentang tanggal pendaftaran (YYYY-MM-DD)
    const itemDate =
      (item.tanggalDaftar && /^\d{4}-\d{2}-\d{2}/.test(item.tanggalDaftar)
        ? item.tanggalDaftar.substring(0, 10)
        : null) ||
      (item.waktuDaftar && /^\d{4}-\d{2}-\d{2}/.test(item.waktuDaftar)
        ? item.waktuDaftar.substring(0, 10)
        : null);

    // Interaksi: Kotak tanggal manual diprioritaskan jika diisi
    if (tanggalDari || tanggalSampai) {
      if (itemDate) {
        if (tanggalDari && itemDate < tanggalDari) return false;
        if (tanggalSampai && itemDate > tanggalSampai) return false;
        if (itemDate >= todayStr) return false;
      } else {
        return false;
      }
    } else if (periode) {
      // Jika tanggal kustom kosong/dihapus, filter otomatis sesuai periode aktif (MTD, YTD, SEMUA)
      if (itemDate) {
        if (itemDate >= todayStr) return false;
        if (periode === "MTD") {
          if (itemDate < startOfMonthStr) return false;
        } else if (periode === "YTD") {
          if (itemDate < startOfYearStr) return false;
        }
        // SEMUA: data historis < todayStr
      } else {
        return false;
      }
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
  GATEWAY_UNAVAILABLE:
    "Server sedang sibuk atau dalam proses pemulihan. Sistem akan mencoba memuat ulang secara otomatis.",
  FALLBACK_TODAY:
    "Data Antrean Hari Ini belum dapat dimuat saat ini. Silakan coba tekan tombol Muat Ulang.",
  FALLBACK_ARCHIVE:
    "Data Arsip Pendaftaran belum dapat dimuat saat ini. Silakan coba tekan tombol Muat Ulang.",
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
  scope: "today" | "archive" = "today",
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
  /** Tab awal saat mode tidak terkontrol (default: "antrean-hari-ini"). */
  initialTab?: RiwayatPendaftaranTabId;
  /** Tab aktif saat mode terkontrol oleh rute submenu. */
  activeTab?: RiwayatPendaftaranTabId;
  /** Sembunyikan bar tab horizontal saat dirender sebagai halaman submenu. */
  hideTabBar?: boolean;
  /** Aturan status usia aktif dari server untuk menyusun opsi dropdown Sasaran dinamis. */
  initialAturanStatusUsia?: readonly AturanStatusUsiaItem[] | null;
}

export function RiwayatPendaftaranContainer({
  initialTab = "antrean-hari-ini",
  activeTab: controlledActiveTab,
  hideTabBar = false,
  initialAturanStatusUsia,
}: Readonly<RiwayatPendaftaranContainerProps> = {}) {
  const [internalActiveTab, setInternalActiveTab] =
    useState<RiwayatPendaftaranTabId>(initialTab);
  const activeTab = controlledActiveTab ?? internalActiveTab;
  const activeTabRef = useRef<RiwayatPendaftaranTabId>(activeTab);
  activeTabRef.current = activeTab;

  // Opsi dinamis Sasaran & Wilayah RT/RW (Arsip menyertakan pasangan historis nonaktif)
  const { wilayah: wilayahOptions } = useWilayahOptions({
    includeHistorical: activeTab === "arsip-pendaftaran",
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

  // State antrean hari ini & dilewati
  const [queues, setQueues] = useState<QueueDeskEntry[]>([]);
  // State arsip pendaftaran (read-only audit trail §10.1, §12.2)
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

  // Search & Filter State (§1.2, §12.1)
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [klusterFilter, setKlusterFilter] = useState<string>("");
  const [sasaranFilter, setSasaranFilter] = useState<string>("");
  const [rtFilter, setRtFilter] = useState<string>("");
  const [onlyRecalled, setOnlyRecalled] = useState<boolean>(false);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Filter Interaktif Khusus Tab Arsip Pendaftaran (§8.1, §8.2, §8.3)
  const [arsipPeriodeFilter, setArsipPeriodeFilter] = useState<
    "MTD" | "YTD" | "SEMUA"
  >("MTD");
  const [arsipTanggalDari, setArsipTanggalDari] = useState<string>("");
  const [arsipTanggalSampai, setArsipTanggalSampai] = useState<string>("");
  const [arsipSasaran, setArsipSasaran] = useState<string>("");
  const [arsipStatusFilter, setArsipStatusFilter] = useState<string>("ALL");
  const [arsipRw, setArsipRw] = useState<string>("");
  const [arsipRt, setArsipRt] = useState<string>("");
  const [arsipKluster, setArsipKluster] = useState<string>("");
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

  // Reset otomatis RT arsip bila RW berubah sehingga RT tidak lagi valid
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

  // Jaga keselarasan filter wilayah bila daftar wilayah diperbarui dari server
  useEffect(() => {
    if (rtFilter && !operationalRtOptions.some((opt) => opt.value === rtFilter)) {
      setRtFilter("");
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
  }, [wilayahOptions, rtFilter, operationalRtOptions, arsipRw, arsipRt, arsipRtOptions]);

  // Kontrol Pilihan Pengurutan Tab Antrean Hari Ini & Antrean Dilewati (§Poin 7)
  const [sortOrder, setSortOrder] = useState<RiwayatSortOrder>("nomor");

  const activePeriodeLabel =
    PERIODE_PENDAFTARAN_OPTIONS.find((opt) => opt.value === arsipPeriodeFilter)
      ?.label || "MTD (Month-to-Date)";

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
      if (archiveAbortControllerRef.current) {
        archiveAbortControllerRef.current.abort();
      }
    };
  }, []);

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

  // Fetch data antrean operasional hari berjalan (_Global/01.md §1.2)
  const fetchData = useCallback(
    async (isManualRefresh = false, isBackgroundPoll = false) => {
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

      if (isManualRefresh) setIsRefreshing(true);
      try {
        const responseToday = await fetchClient("/api/queue/registration/history", {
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
            "today",
          );
          throw new RegistrationHistoryHttpError(
            responseToday.status,
            mappedError.message,
            mappedError.errorKey,
          );
        }
        const dataToday = (await responseToday.json()) as QueueDeskEntry[];
        if (!isMountedRef.current || controller.signal.aborted) {
          return;
        }
        setQueues(dataToday);

        // Fetch arsip jika bukan tab arsip aktif untuk counter badge awal.
        // Menggunakan activeTabRef untuk mencegah penimpaan state arsip akibat stale closure.
        if (activeTabRef.current !== "arsip-pendaftaran") {
          const responseArchive = await fetchClient(
            "/api/queue/registration/history?tab=arsip",
            {
              cache: "no-store",
              retries: 0,
              timeoutMs: 10_000,
              signal: controller.signal,
              errorContext: "RiwayatPendaftaran.fetchArchiveCounter",
            },
          );
          if (
            responseArchive.ok &&
            !controller.signal.aborted &&
            isMountedRef.current &&
            activeTabRef.current !== "arsip-pendaftaran"
          ) {
            const dataArchive =
              (await responseArchive.json()) as QueueDeskEntry[];
            if (isMountedRef.current && activeTabRef.current !== "arsip-pendaftaran") {
              setArchiveQueues(dataArchive);
            }
          }
        }

        consecutiveErrorCountRef.current = 0;
        backoffRef.current = POLLING_INTERVAL_MS;
        forceNotifyOnOnlineRef.current = false;
        if (activeTabRef.current !== "arsip-pendaftaran") {
          setIsOnline(true);
          setLastSyncTime(formatHeaderSyncTimeWib());
          lastPollErrorKeyRef.current = null;
          dismissErrorToast();
        }
      } catch (err) {
        if (!isMountedRef.current || controller.signal.aborted || isAbortError(err)) {
          return;
        }

        if (activeTabRef.current !== "arsip-pendaftaran") {
          setIsOnline(false);
        }

        consecutiveErrorCountRef.current += 1;
        backoffRef.current = Math.min(
          backoffRef.current * 1.5,
          MAX_BACKOFF_MS,
        );

        const resolvedError = resolveHistoryClientError(
          err,
          RIWAYAT_HISTORY_ERROR_MESSAGES.FALLBACK_TODAY,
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

  // Fetch data arsip pendaftaran dengan filter khusus (§8.1, §8.2, §8.3)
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
        if (arsipStatusFilter && arsipStatusFilter !== "ALL") {
          params.set("status", arsipStatusFilter);
        }
        if (arsipTanggalDari) params.set("tanggal_dari", arsipTanggalDari);
        if (arsipTanggalSampai) params.set("tanggal_sampai", arsipTanggalSampai);
        if (arsipSasaran) params.set("sasaran", arsipSasaran);
        if (arsipPeriodeFilter) params.set("periode", arsipPeriodeFilter);
        if (arsipRw) params.set("rw", arsipRw);
        if (arsipRt) params.set("rt", arsipRt);
        if (arsipKluster) params.set("kluster", arsipKluster);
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
            "archive",
          );
          throw new RegistrationHistoryHttpError(
            responseArchive.status,
            mappedError.message,
            mappedError.errorKey,
          );
        }
        const dataArchive = (await responseArchive.json()) as QueueDeskEntry[];

        // Hanya request sequence terbaru yang diizinkan memperbarui state
        if (isMountedRef.current && currentRequestId === archiveRequestIdRef.current) {
          setArchiveQueues(dataArchive);
          setIsOnline(true);
          setLastSyncTime(formatHeaderSyncTimeWib());
          forceNotifyOnOnlineRef.current = false;
          lastPollErrorKeyRef.current = null;
          dismissErrorToast();
        }
      } catch (err) {
        // Abaikan AbortError karena request sengaja dibatalkan saat filter berubah
        if (!isMountedRef.current || controller.signal.aborted || isAbortError(err)) {
          return;
        }
        if (currentRequestId === archiveRequestIdRef.current) {
          setIsOnline(false);
          const resolvedError = resolveHistoryClientError(
            err,
            RIWAYAT_HISTORY_ERROR_MESSAGES.FALLBACK_ARCHIVE,
            "RiwayatPendaftaran.fetchArchiveData",
          );
          lastPollErrorKeyRef.current = resolvedError.errorKey;
          presentErrorToast(resolvedError.message, resolvedError.errorKey);
        }
      } finally {
        if (isMountedRef.current && currentRequestId === archiveRequestIdRef.current) {
          setIsArchiveLoading(false);
          if (isManualRefresh) setIsRefreshing(false);
        }
      }
    },
    [
      debouncedSearch,
      arsipStatusFilter,
      arsipTanggalDari,
      arsipTanggalSampai,
      arsipSasaran,
      arsipPeriodeFilter,
      arsipRw,
      arsipRt,
      arsipKluster,
      arsipDomisili,
      arsipSortOrder,
      dismissErrorToast,
      presentErrorToast,
    ]
  );

  // Trigger fetch data arsip saat tab arsip aktif atau filter arsip berubah
  useEffect(() => {
    if (activeTab === "arsip-pendaftaran") {
      void fetchArchiveData();
    }
  }, [activeTab, fetchArchiveData]);

  // Polling loop real-time untuk antrean operasional (_Global/01.md §1.2)
  useEffect(() => {
    isMountedRef.current = true;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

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
      if (!isMountedRef.current) return;
      timeoutId = setTimeout(() => {
        if (!isMountedRef.current) return;
        void fetchData(false, true).then(() => {
          if (isMountedRef.current) {
            scheduleNextPoll();
          }
        });
      }, getPollDelay());
    };

    void fetchData(false, false).then(() => {
      if (isMountedRef.current) {
        scheduleNextPoll();
      }
    });

    const handleVisibilityChange = () => {
      if (!isMountedRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        consecutiveErrorCountRef.current = 0;
        backoffRef.current = POLLING_INTERVAL_MS;
        clearPollTimer();
        void fetchData(false, true).then(() => {
          if (isMountedRef.current) {
            scheduleNextPoll();
          }
        });
      } else {
        scheduleNextPoll();
      }
    };

    const handleOnline = () => {
      if (!isMountedRef.current) return;
      setIsOnline(true);
      consecutiveErrorCountRef.current = 0;
      backoffRef.current = POLLING_INTERVAL_MS;
      lastPollErrorKeyRef.current = null;
      forceNotifyOnOnlineRef.current = true;
      clearPollTimer();
      void fetchData(false, true).then(() => {
        if (isMountedRef.current) {
          scheduleNextPoll();
        }
      });
    };

    const handleOffline = () => {
      if (!isMountedRef.current) return;
      setIsOnline(false);
    };

    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      isMountedRef.current = false;
      clearPollTimer();
      safeAbortController(dataAbortControllerRef.current);
      dataAbortControllerRef.current = null;
      inFlightDataRef.current = false;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [fetchData]);

  // Separate data for tabs
  const todayQueues = useMemo(
    () => queues.filter((q) => q.status !== "DILEWATI"),
    [queues]
  );
  const skippedQueues = useMemo(
    () => queues.filter((q) => q.status === "DILEWATI"),
    [queues]
  );

  // Tab Navigation items with badges
  const tabsWithBadges = useMemo<readonly TabNavigationItem[]>(() => {
    return [
      {
        id: "antrean-hari-ini",
        label: "Antrean Hari Ini",
        badge: todayQueues.length,
      },
      {
        id: "antrean-dilewati",
        label: "Antrean Dilewati",
        badge: skippedQueues.length,
      },
      {
        id: "arsip-pendaftaran",
        label: "Arsip Pendaftaran",
        badge: archiveQueues.length,
      },
    ];
  }, [todayQueues.length, skippedQueues.length, archiveQueues.length]);

  // Active dataset according to active tab
  const activeDataset = useMemo(() => {
    if (activeTab === "antrean-hari-ini") return todayQueues;
    if (activeTab === "antrean-dilewati") return skippedQueues;
    return archiveQueues;
  }, [activeTab, todayQueues, skippedQueues, archiveQueues]);

  // Filtered dataset according to search & status filter
  const filteredDataset = useMemo(() => {
    if (activeTab === "arsip-pendaftaran") {
      // Client-side safeguard filtering untuk menjamin presisi absolut di memori browser
      return filterArsipClientSafeguard(archiveQueues, {
        status: arsipStatusFilter,
        sasaran: arsipSasaran,
        tanggalDari: arsipTanggalDari,
        tanggalSampai: arsipTanggalSampai,
        search: debouncedSearch,
        periode: arsipPeriodeFilter,
        rw: arsipRw,
        rt: arsipRt,
        kluster: arsipKluster,
        domisili: arsipDomisili,
        sort: arsipSortOrder,
      });
    }

    const seenIds = new Set<string>();
    const targetSasaran = sasaranFilter.trim().toLowerCase();
    const filtered = activeDataset.filter((item) => {
      if (seenIds.has(item.id)) return false;
      seenIds.add(item.id);

      // Status filter (khusus Antrean Hari Ini; Antrean Dilewati selalu berstatus DILEWATI)
      if (
        activeTab === "antrean-hari-ini" &&
        statusFilter !== "ALL" &&
        item.status !== statusFilter
      ) {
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

      // Filter "Hanya Panggilan Ulang" khusus Antrean Hari Ini
      if (
        activeTab === "antrean-hari-ini" &&
        onlyRecalled &&
        !Boolean(item.recalledAt)
      ) {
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

    // Kontrol Pengurutan Antrean Hari Ini & Antrean Dilewati (§Poin 7)
    if (activeTab === "antrean-hari-ini" || activeTab === "antrean-dilewati") {
      return sortOperationalQueues(filtered, sortOrder);
    }

    return filtered;
  }, [
    activeTab,
    activeDataset,
    archiveQueues,
    statusFilter,
    klusterFilter,
    sasaranFilter,
    rtFilter,
    onlyRecalled,
    debouncedSearch,
    arsipStatusFilter,
    arsipSasaran,
    arsipTanggalDari,
    arsipTanggalSampai,
    arsipPeriodeFilter,
    arsipRw,
    arsipRt,
    arsipKluster,
    arsipDomisili,
    arsipSortOrder,
    sortOrder,
  ]);

  // Reset visibleCount saat tab, query pencarian, filter, atau urutan berubah (§13.1)
  useEffect(() => {
    setVisibleCount(16);
  }, [
    activeTab,
    debouncedSearch,
    statusFilter,
    klusterFilter,
    sasaranFilter,
    rtFilter,
    onlyRecalled,
    arsipTanggalDari,
    arsipTanggalSampai,
    arsipSasaran,
    arsipStatusFilter,
    arsipPeriodeFilter,
    arsipRw,
    arsipRt,
    arsipKluster,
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
  async function handleRecall(queueId: string) {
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
      tanggal: queue.tanggal ?? new Date().toLocaleDateString("id-ID"),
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
    if (activeTab === "arsip-pendaftaran") {
      void fetchArchiveData(true);
    } else {
      void fetchData(true);
    }
  }, [activeTab, fetchArchiveData, fetchData]);

  const headerSyncButtonId =
    activeTab === "arsip-pendaftaran"
      ? "btn-refresh-riwayat-pendaftaran-arsip"
      : activeTab === "antrean-dilewati"
        ? "btn-refresh-riwayat-pendaftaran-dilewati"
        : "btn-refresh-riwayat-pendaftaran";

  const headerSyncConnectionText = !isOnline
    ? "Terputus — Menyambungkan ulang..."
    : activeTab === "arsip-pendaftaran"
      ? "Tersinkron dengan data arsip pendaftaran terbaru."
      : "Tersinkron dengan data riwayat pendaftaran terbaru secara real-time.";

  useRegisterHeaderSync({
    buttonId: headerSyncButtonId,
    connectionText: headerSyncConnectionText,
    isLoading: isRefreshing,
    isOnline,
    lastSyncTime,
    refreshLabel: isRefreshing ? "Menyinkronkan data" : "Muat ulang data",
    onRefresh: handleManualRefresh,
  });

  // Cek apakah filter operasional sedang aktif (Antrean Hari Ini / Antrean Dilewati)
  const hasActiveOperationalFilters = Boolean(
    searchQuery ||
      (activeTab === "antrean-hari-ini" && statusFilter !== "ALL") ||
      klusterFilter ||
      sasaranFilter ||
      rtFilter ||
      (activeTab === "antrean-hari-ini" && onlyRecalled) ||
      sortOrder !== "nomor",
  );

  // Reset filter operasional (Antrean Hari Ini / Antrean Dilewati)
  const handleResetOperationalFilters = () => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    setSearchQuery("");
    setDebouncedSearch("");
    setStatusFilter("ALL");
    setKlusterFilter("");
    setSasaranFilter("");
    setRtFilter("");
    setOnlyRecalled(false);
    setSortOrder("nomor");
  };

  // Cek apakah filter arsip sedang aktif
  const hasActiveArsipFilters = Boolean(
    arsipPeriodeFilter !== "MTD" ||
      arsipTanggalDari ||
      arsipTanggalSampai ||
      arsipSasaran ||
      arsipStatusFilter !== "ALL" ||
      arsipRw ||
      arsipRt ||
      arsipKluster ||
      arsipDomisili ||
      arsipSortOrder !== "terbaru" ||
      searchQuery,
  );

  // Reset filter khusus arsip
  const handleResetArsipFilters = () => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    setArsipPeriodeFilter("MTD");
    setArsipTanggalDari("");
    setArsipTanggalSampai("");
    setArsipSasaran("");
    setArsipStatusFilter("ALL");
    setArsipRw("");
    setArsipRt("");
    setArsipKluster("");
    setArsipDomisili("");
    setArsipSortOrder("terbaru");
    setSearchQuery("");
    setDebouncedSearch("");
  };

  return (
    <div className="space-y-6">
      {/* ─── Navigasi Tingkat Kedua: Tabbed Interface (_Global/03.md §5.4, §4.1) ─── */}
      {!hideTabBar && (
        <TabNavigation
          activeTab={activeTab}
          label="Navigasi Menu Riwayat Pendaftaran"
          onTabChange={(id) => {
            setInternalActiveTab(id as RiwayatPendaftaranTabId);
            if (searchTimeoutRef.current) {
              clearTimeout(searchTimeoutRef.current);
            }
            setSearchQuery("");
            setDebouncedSearch("");
            setStatusFilter("ALL");
            setKlusterFilter("");
            setSasaranFilter("");
            setRtFilter("");
            setOnlyRecalled(false);
            setSortOrder("nomor");
            setArsipPeriodeFilter("MTD");
            setArsipTanggalDari("");
            setArsipTanggalSampai("");
            setArsipSasaran("");
            setArsipStatusFilter("ALL");
            setArsipRw("");
            setArsipRt("");
            setArsipKluster("");
            setArsipDomisili("");
            setArsipSortOrder("terbaru");
            lastPollErrorKeyRef.current = null;
            forceNotifyOnOnlineRef.current = false;
            dismissErrorToast();
          }}
          tabs={tabsWithBadges}
        />
      )}

      {/* ─── Kontrol Navigasi: Kolom Pencarian & Filter Status (§1.2, §8.1, §8.2, §8.3, §12.1) ─── */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.banner)}
        className="op-reveal flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4 shadow-xs"
      >
        {/* Baris 1: Pencarian dan Filter Status / Periode */}
        <div
          className={`flex ${activeTab === "arsip-pendaftaran"
            ? "flex-wrap items-center gap-2"
            : "flex-col gap-3 sm:flex-row sm:items-center"
            }`}
        >
          {activeTab === "arsip-pendaftaran" ? (
            <>
              {/* Kolom Pencarian Arsip Pendaftaran */}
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

              {/* 1. Dropdown Filter Periode baru (MTD / YTD / Semua) */}
              <div className="group relative w-full sm:w-48 min-w-[180px] shrink-0">
                <Calendar
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <div className="flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all">
                  <span className="truncate">{activePeriodeLabel}</span>
                </div>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <select
                  id="filter-arsip-periode-select"
                  value={arsipPeriodeFilter}
                  onChange={(e) => setArsipPeriodeFilter(e.target.value as "MTD" | "YTD" | "SEMUA")}
                  aria-label="Filter periode pendaftaran"
                  style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px' }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                >
                  {PERIODE_PENDAFTARAN_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                      style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px', textAlign: 'center' }}
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. Kotak Filter Tanggal Dari s/d Tanggal Sampai */}
              <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                <DatepickerDMY
                  id="filter-arsip-tanggal-dari"
                  value={arsipTanggalDari}
                  onChange={(newVal) => setArsipTanggalDari(newVal)}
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
                  onChange={(newVal) => setArsipTanggalSampai(newVal)}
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
              {/* Input Pencarian Tab Antrean Hari Ini & Dilewati */}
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

              {/* Filter Status & Kontrol Pengurutan (Tab Antrean Hari Ini & Dilewati) */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {/* Dropdown Status hanya untuk Antrean Hari Ini (tanpa opsi Dilewati) */}
                {activeTab === "antrean-hari-ini" && (
                  <div className="group relative flex-1 sm:flex-initial w-36 sm:w-44 min-w-[136px]">
                    <Filter
                      size={14}
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                    />
                    <div
                      className={cn(
                        "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background px-7 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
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
                          style={{
                            fontFamily:
                              "var(--font-roboto), Roboto, sans-serif",
                            fontSize: "12px",
                            textAlign: "center",
                          }}
                        >
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Kontrol Pengurutan Antrean Hari Ini & Antrean Dilewati (§Poin 7) */}
                {(activeTab === "antrean-hari-ini" ||
                  activeTab === "antrean-dilewati") && (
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
                      id={
                        activeTab === "antrean-hari-ini"
                          ? "sort-antrean-hari-ini-select"
                          : "sort-antrean-dilewati-select"
                      }
                      value={sortOrder}
                      onChange={(e) =>
                        setSortOrder(e.target.value as RiwayatSortOrder)
                      }
                      aria-label={
                        activeTab === "antrean-hari-ini"
                          ? "Pilihan urutan antrean hari ini"
                          : "Pilihan urutan antrean dilewati"
                      }
                      style={{
                        fontFamily: "var(--font-roboto), Roboto, sans-serif",
                        fontSize: "12px",
                      }}
                      className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                    >
                      <option
                        value="nomor"
                        className="text-center font-roboto text-xs"
                        style={{
                          fontFamily: "var(--font-roboto), Roboto, sans-serif",
                          fontSize: "12px",
                          textAlign: "center",
                        }}
                      >
                        Nomor Antrean
                      </option>
                      <option
                        value="waktu-asc"
                        className="text-center font-roboto text-xs"
                        style={{
                          fontFamily: "var(--font-roboto), Roboto, sans-serif",
                          fontSize: "12px",
                          textAlign: "center",
                        }}
                      >
                        Terlama ke Terbaru
                      </option>
                      <option
                        value="waktu-desc"
                        className="text-center font-roboto text-xs"
                        style={{
                          fontFamily: "var(--font-roboto), Roboto, sans-serif",
                          fontSize: "12px",
                          textAlign: "center",
                        }}
                      >
                        Terbaru ke Terlama
                      </option>
                      <option
                        value="nama-az"
                        className="text-center font-roboto text-xs"
                        style={{
                          fontFamily: "var(--font-roboto), Roboto, sans-serif",
                          fontSize: "12px",
                          textAlign: "center",
                        }}
                      >
                        Nama A-Z
                      </option>
                    </select>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Baris 2: Filter Tambahan Tab Antrean Hari Ini & Antrean Dilewati */}
        {(activeTab === "antrean-hari-ini" ||
          activeTab === "antrean-dilewati") && (
          <div className="flex flex-col gap-2.5 border-t border-border/60 pt-3 text-xs sm:flex-row sm:flex-wrap sm:items-center">
            <div
              className={cn(
                "grid grid-cols-2 gap-2 flex-1 min-w-0",
                activeTab === "antrean-hari-ini"
                  ? "sm:grid-cols-4"
                  : "sm:grid-cols-3",
              )}
            >
              {/* 1. Kluster / Jalur Antrean */}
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
                    activeTab === "antrean-hari-ini"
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

              {/* 2. Sasaran Saat Daftar (dinamis dari aturanStatusUsia) */}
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
                    activeTab === "antrean-hari-ini"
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

              {/* 3. RT (dinamis tanpa filter RW karena kegiatan operasional 1 RW) */}
              <div
                className={cn(
                  "group relative w-full min-w-0",
                  activeTab === "antrean-dilewati" && "col-span-2 sm:col-span-1",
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
                    activeTab === "antrean-hari-ini"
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

              {/* 4. Toggle Hanya Panggilan Ulang (khusus Antrean Hari Ini) */}
              {activeTab === "antrean-hari-ini" && (
                <button
                  id="toggle-hanya-panggilan-ulang"
                  type="button"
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
              )}
            </div>

            {hasActiveOperationalFilters && (
              <Button
                id={
                  activeTab === "antrean-hari-ini"
                    ? "btn-reset-filter-hari-ini"
                    : "btn-reset-filter-dilewati"
                }
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResetOperationalFilters}
                className="h-8 gap-1 text-xs text-muted-foreground hover:text-foreground self-end sm:self-center shrink-0 rounded-md"
              >
                <RotateCcw size={12} />
                <span>Reset Filter</span>
              </Button>
            )}
          </div>
        )}

        {/* Baris 2: Filter Interaktif Khusus Tab Arsip Pendaftaran (§8.2, §8.3) */}
        {activeTab === "arsip-pendaftaran" && (
          <div className="flex flex-col gap-2.5 border-t border-border/60 pt-3 text-xs">
            {/* Grid Filter Presisi & Sorting: 4 kolom simetris (sm+), 2 kolom (mobile) */}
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

              {/* 3. Filter Kluster / Jalur Antrean */}
              <div className="group relative w-full min-w-0">
                <Layers
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <div
                  className={cn(
                    "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                    arsipKluster !== "" &&
                      "border-primary/40 bg-primary/5 text-primary",
                  )}
                >
                  <span className="truncate">
                    {KLUSTER_FILTER_OPTIONS.find(
                      (opt) => opt.value === arsipKluster,
                    )?.label || "Semua Kluster"}
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <select
                  id="filter-arsip-kluster-select"
                  value={arsipKluster}
                  onChange={(e) => setArsipKluster(e.target.value)}
                  aria-label="Filter kluster atau jalur antrean arsip"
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

              {/* 4. Filter Sasaran Individu Dinamis (Snapshot sasaran_saat_daftar §8.3) */}
              <div className="group relative w-full min-w-0">
                <Users
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <div
                  className={cn(
                    "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                    arsipSasaran !== "" &&
                      "border-primary/40 bg-primary/5 text-primary",
                  )}
                >
                  <span className="truncate">
                    {sasaranFilterOptions.find(
                      (opt) => opt.value === arsipSasaran,
                    )?.label || "Semua Sasaran"}
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <select
                  id="filter-arsip-sasaran-select"
                  value={arsipSasaran}
                  onChange={(e) => setArsipSasaran(e.target.value)}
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

              {/* 5. Filter Domisili (membaca nilai terkini master_warga.domisili) */}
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
                  aria-label="Filter domisili arsip"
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

              {/* 6. Filter Status Akhir: Selesai atau Dilewati (§8.2) */}
              <div className="group relative w-full min-w-0">
                <Filter
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <div
                  className={cn(
                    "flex items-center justify-center h-8 w-full rounded-md border border-input bg-background pl-7 pr-6 text-xs font-roboto font-medium text-foreground text-center pointer-events-none group-focus-within:ring-2 group-focus-within:ring-primary group-focus-within:border-primary transition-all",
                    arsipStatusFilter !== "ALL" &&
                      "border-primary/40 bg-primary/5 text-primary",
                  )}
                >
                  <span className="truncate">
                    {arsipStatusFilter === "SELESAI"
                      ? "Selesai"
                      : arsipStatusFilter === "DILEWATI"
                        ? "Dilewati"
                        : "Semua"}
                  </span>
                </div>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground z-10"
                />
                <select
                  id="filter-arsip-status-select"
                  value={arsipStatusFilter}
                  onChange={(e) => setArsipStatusFilter(e.target.value)}
                  aria-label="Filter status akhir arsip"
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-md focus:outline-none font-roboto text-xs"
                >
                  <option
                    value="ALL"
                    className="text-center font-roboto text-xs"
                    style={{
                      fontFamily: "var(--font-roboto), Roboto, sans-serif",
                      fontSize: "12px",
                      textAlign: "center",
                    }}
                  >
                    Semua
                  </option>
                  <option
                    value="SELESAI"
                    className="text-center font-roboto text-xs"
                    style={{
                      fontFamily: "var(--font-roboto), Roboto, sans-serif",
                      fontSize: "12px",
                      textAlign: "center",
                    }}
                  >
                    Selesai
                  </option>
                  <option
                    value="DILEWATI"
                    className="text-center font-roboto text-xs"
                    style={{
                      fontFamily: "var(--font-roboto), Roboto, sans-serif",
                      fontSize: "12px",
                      textAlign: "center",
                    }}
                  >
                    Dilewati
                  </option>
                </select>
              </div>

              {/* 7. Sorting Arsip Pendaftaran (col-span-2 agar baris kedua penuh & simetris) */}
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
                  aria-label="Urutkan arsip pendaftaran"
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
            </div>

            {/* Baris Aksi Arsip: Muat Lebih Banyak & Reset Filter */}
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
                      ? `Muat data arsip berikutnya (${filteredDataset.length - visibleCount} tersisa)`
                      : "Seluruh data arsip telah dimuat"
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

              {hasActiveArsipFilters && (
                <Button
                  id="btn-reset-filter-arsip"
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetArsipFilters}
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
        <div className="space-y-4 min-h-[360px]" aria-busy="true" aria-label="Memuat data riwayat pendaftaran">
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

      {/* ─── TABEL / CARD VIEW KONTEN TAB (§1.1, §2.3, §3.2, §6.1, §9.1) ─── */}
      {!isLoading && (
        <div key={activeTab} className="space-y-4 min-h-[360px]">
          {/* Header Info Status Tab */}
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
                {activeTab === "antrean-hari-ini"
                  ? "Antrean Hari Ini"
                  : activeTab === "antrean-dilewati"
                    ? "Antrean Dilewati"
                    : "Arsip Pendaftaran"}
              </strong>
              {isArchiveLoading && (
                <Loader2 size={12} className="inline animate-spin text-primary ml-1.5 align-middle" />
              )}
            </p>
            {hideTabBar && (
              <div
                aria-label="Ringkasan jumlah data riwayat pendaftaran"
                className="flex flex-wrap items-center gap-1.5"
              >
                {tabsWithBadges.map((tab) => {
                  const isCurrent = tab.id === activeTab;
                  return (
                    <span
                      key={tab.id}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
                        isCurrent
                          ? "border-primary/30 bg-primary/10 text-primary"
                          : "border-border/80 bg-background text-muted-foreground"
                      )}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none",
                          isCurrent
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-foreground"
                        )}
                      >
                        {tab.badge}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {activeTab === "arsip-pendaftaran" && isArchiveLoading && filteredDataset.length === 0 ? (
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
              className="op-reveal flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-12 text-center"
            >
              <Clock3 size={36} className="text-muted-foreground/60 mb-2" />
              <p className="text-sm font-medium text-foreground">
                Tidak ada data antrean yang sesuai.
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {activeTab === "arsip-pendaftaran"
                  ? hasActiveArsipFilters
                    ? "Coba sesuaikan kata kunci pencarian atau filter yang aktif."
                    : "Belum ada catatan antrean pada tab ini."
                  : hasActiveOperationalFilters
                    ? "Coba sesuaikan kata kunci pencarian atau filter yang aktif."
                    : "Belum ada catatan antrean pada tab ini."}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-2 lg:grid-cols-4">
                {/* Grid: 2 kolom pada tablet dan mobile, 4 kolom pada desktop (_Global/03.md §13.2) */}
                {displayedDataset.map((queue, cardIdx) => {
                  const isSkippedTab = activeTab === "antrean-dilewati";
                  const isArchiveTab = activeTab === "arsip-pendaftaran";
                  const isRecalled = Boolean(queue.recalledAt);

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
                          {/* Badge Panggilan Ulang hanya bersifat visual UI (§4.6, §12.2) */}
                          {isRecalled && !isSkippedTab && !isArchiveTab && (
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
                        {isArchiveTab ? (
                          /* §9.1 Layout Card View Arsip Pendaftaran:
                           * 1. Tanggal Pendaftaran
                           * 2. NIK (dengan badge NIK Sementara jika prefix 99)
                           * 3. Nama (dari master_warga)
                           * 4. Sasaran Saat Daftar (Snapshot)
                           * 5. Waktu Selesai/Dilewati (mengikuti §9.3 Logika Field Waktu)
                           */
                          <div className="space-y-1.5 text-xs text-foreground">
                            {/* Field 1: Tanggal Pendaftaran */}
                            <div className="flex items-center gap-1.5 text-muted-foreground min-w-0 text-xs">
                              <Calendar size={12} className="shrink-0 text-primary" />
                              <span className="truncate">
                                Tanggal:{" "}
                                <strong className="text-foreground font-medium">
                                  {queue.tanggalDaftar
                                    ? new Date(queue.tanggalDaftar + "T00:00:00").toLocaleDateString(
                                      "id-ID",
                                      {
                                        day: "numeric",
                                        month: "short",
                                        year: "numeric",
                                      }
                                    )
                                    : queue.tanggal ?? "-"}
                                </strong>
                              </span>
                            </div>
                            {/* Field 2: NIK + NIK Sementara badge (_Global/03.md §21.1, §21.2) */}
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
                            {/* Field 5: Waktu Selesai / Dilewati (§9.3) */}
                            <div className="flex items-center gap-1.5 text-muted-foreground min-w-0 text-xs">
                              <Clock
                                size={12}
                                className={`shrink-0 ${queue.status === "SELESAI"
                                  ? "text-emerald-600"
                                  : "text-destructive"
                                  }`}
                              />
                              <span className="truncate">
                                {queue.status === "SELESAI"
                                  ? "Selesai: "
                                  : "Dilewati: "}
                                <strong className="text-foreground font-medium">
                                  {queue.status === "SELESAI"
                                    ? queue.waktuSelesai
                                      ? new Date(queue.waktuSelesai).toLocaleTimeString(
                                        "id-ID",
                                        { hour: "2-digit", minute: "2-digit" }
                                      )
                                      : "-"
                                    : queue.waktuDilewati
                                      ? new Date(queue.waktuDilewati).toLocaleTimeString(
                                        "id-ID",
                                        { hour: "2-digit", minute: "2-digit" }
                                      )
                                      : queue.waktu ?? "-"}
                                </strong>
                              </span>
                            </div>
                          </div>
                        ) : isSkippedTab ? (
                          /* §3.2 Layout Card View Antrean Dilewati:
                           * 1. Nomor Antrean (di header kartu)
                           * 2. NIK (dari master_warga + Badge NIK Sementara jika prefix 99)
                           * 3. Nama (dari master_warga)
                           * 4. Waktu Dilewati
                           * 5. Sasaran Saat Daftar (Snapshot)
                           */
                          <div className="space-y-1.5 text-xs text-foreground">
                            {/* Field 2: NIK + NIK Sementara badge (_Global/03.md §21.1, §21.2) */}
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
                            {/* Field 4: Waktu Dilewati */}
                            <div className="flex items-center gap-1.5 text-muted-foreground min-w-0 text-xs">
                              <Clock size={12} className="shrink-0 text-destructive" />
                              <span className="truncate">
                                Dilewati:{" "}
                                <strong className="text-foreground font-semibold">
                                  {queue.waktuDilewati
                                    ? new Date(queue.waktuDilewati).toLocaleTimeString(
                                      "id-ID",
                                      { hour: "2-digit", minute: "2-digit" }
                                    )
                                    : queue.waktu ?? "-"}
                                </strong>
                              </span>
                            </div>
                            {/* Field 5: Sasaran Saat Daftar (Snapshot) */}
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
                          /* §2.3 Layout Card View Antrean Hari Ini:
                           * 1. Nomor Antrean, 2. NIK, 3. Nama, 4. Sasaran Saat Daftar, 5. Status Antrean
                           */
                          <div className="space-y-1.5 text-xs text-foreground">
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
                            {/* Field 4: Sasaran Saat Daftar */}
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

                      {/* ─── Tombol Aksi di Pojok Kanan Bawah (§2.5, §3.4, §9.4, §10.1, _Global/03.md §16.1) ─── */}
                      <div className="flex items-center justify-end gap-2 border-t border-border/50 pt-3 mt-3">
                        {/* Tab 3: Read-Only Arsip (§9.4, §10.1) - Tanpa tombol Cetak/Panggil Ulang */}
                        {isArchiveTab && (
                          <span className="text-[11px] text-muted-foreground italic mr-auto">
                            Arsip Tersimpan
                          </span>
                        )}

                        {/* Tab 2: Tombol Panggil Ulang (§3.4, §4.1) */}
                        {isSkippedTab && (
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

                        {/* Tab 1: Tombol Cetak Ulang Struk (§2.5.2, §13.3) */}
                        {!isSkippedTab && !isArchiveTab && (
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

                        {/* Tombol Lihat selalu tersedia di semua tab (§2.5.1, §3.4, §9.4, _Global/03.md §16.1) */}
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

              {/* Sentinel Elemen & Indikator Infinite Scroll (§13.1, _Global/03.md §18.5) */}
              {visibleCount < filteredDataset.length ? (
                <div
                  ref={infiniteSentinelRef}
                  className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground"
                >
                  <Loader2 size={16} className="animate-spin text-primary" />
                  <span>Memuat data riwayat pendaftaran berikutnya…</span>
                </div>
              ) : (
                filteredDataset.length > 16 && (
                  <div className="py-4 text-center text-xs text-muted-foreground">
                    Seluruh data riwayat pendaftaran ({filteredDataset.length} data) telah ditampilkan.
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
