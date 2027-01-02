import { NextResponse } from "next/server";

import {
  getRegistrationQueues,
  getRegistrationArchiveQueues,
  type PendaftaranPeriodeFilter,
} from "@/server/queue";
import {
  normalizeRtFilterValue,
  normalizeRwFilterValue,
} from "@/lib/wilayah-config";
import type { status_antrean } from "@prisma/client";

import { requireRegistrationDesk } from "../../../_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const ALLOWED_SASARAN_MAP = new Map<string, string>([
  ["bayi", "Bayi"],
  ["balita", "Balita"],
  ["apras", "Apras"],
  ["anak", "Anak"],
  ["remaja", "Remaja"],
  ["dewasa", "Dewasa"],
  ["lansia", "Lansia"],
  ["ibu hamil", "Ibu Hamil"],
  ["ibu nifas", "Ibu Nifas"],
  ["ibu menyusui", "Ibu Menyusui"],
]);

const ALLOWED_ARCHIVE_SORT = new Set(["terbaru", "terlama", "nomor", "nama-az"]);

function parseIsoDateParam(raw: string | null): Date | undefined {
  const trimmed = raw?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return undefined;
  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return undefined;
  if (!parsed.toISOString().startsWith(trimmed)) return undefined;
  return parsed;
}

function whitelistArchiveStatus(
  raw: string | undefined,
): status_antrean | "ALL" | undefined {
  const normalized = raw?.trim().toUpperCase() ?? "";
  if (
    normalized === "MENUNGGU" ||
    normalized === "DIPANGGIL" ||
    normalized === "SEDANG_DIPERIKSA" ||
    normalized === "SELESAI" ||
    normalized === "DILEWATI"
  ) {
    return normalized as status_antrean;
  }
  if (normalized === "ALL" || normalized === "SEMUA") {
    return "ALL";
  }
  return undefined;
}

function whitelistPeriodeParam(
  raw: string | null,
): PendaftaranPeriodeFilter | undefined {
  const normalized = raw?.trim().toUpperCase() ?? "";
  if (
    normalized === "HARI_INI" ||
    normalized === "MTD" ||
    normalized === "YTD" ||
    normalized === "SEMUA"
  ) {
    return normalized as PendaftaranPeriodeFilter;
  }
  return undefined;
}

function whitelistKluster(
  raw: string | null,
): "KLUSTER_2" | "KLUSTER_3" | undefined {
  const normalized = raw?.trim().toUpperCase() ?? "";
  if (normalized === "KLUSTER_2" || normalized === "K2" || normalized === "A") {
    return "KLUSTER_2";
  }
  if (normalized === "KLUSTER_3" || normalized === "K3" || normalized === "B") {
    return "KLUSTER_3";
  }
  return undefined;
}

function whitelistDomisili(
  raw: string | null,
): "Warga Asli" | "Warga Luar" | undefined {
  const normalized = raw?.trim().toUpperCase() ?? "";
  if (normalized === "WARGA ASLI" || normalized === "WARGA_ASLI") {
    return "Warga Asli";
  }
  if (normalized === "WARGA LUAR" || normalized === "WARGA_LUAR") {
    return "Warga Luar";
  }
  return undefined;
}

function whitelistArchiveSort(
  raw: string | null,
): "terbaru" | "terlama" | "nomor" | "nama-az" {
  const normalized = raw?.trim().toLowerCase() ?? "";
  return ALLOWED_ARCHIVE_SORT.has(normalized)
    ? (normalized as "terbaru" | "terlama" | "nomor" | "nama-az")
    : "terbaru";
}

export async function GET(request: Request) {
  const authorization = await requireRegistrationDesk();
  if (authorization instanceof NextResponse) return authorization;

  let errorScope: "today" | "archive" | "data-pendaftaran" = "today";

  try {
    const { searchParams } = new URL(request.url);
    const tab = searchParams.get("tab");
    const periodeParam = whitelistPeriodeParam(searchParams.get("periode"));
    // §8.2: Filter rentang tanggal — menggunakan tanggal operasional Asia/Jakarta
    const tanggalDari = parseIsoDateParam(searchParams.get("tanggal_dari"));
    const tanggalSampai = parseIsoDateParam(searchParams.get("tanggal_sampai"));
    const hasCustomDateRange = Boolean(tanggalDari || tanggalSampai);
    const search = searchParams.get("search")?.trim() || undefined;
    const statusParam = searchParams.get("status") ?? undefined;

    const shouldUseOperationalToday =
      periodeParam === "HARI_INI" && !hasCustomDateRange;
    const shouldUseHistoricalQuery =
      !shouldUseOperationalToday &&
      (tab === "arsip" ||
        periodeParam === "MTD" ||
        periodeParam === "YTD" ||
        periodeParam === "SEMUA" ||
        hasCustomDateRange);

    if (tab === "arsip") {
      errorScope = "archive";
    } else if (tab === "data-pendaftaran" || periodeParam !== undefined || hasCustomDateRange) {
      errorScope = "data-pendaftaran";
    } else {
      errorScope = "today";
    }

    if (shouldUseHistoricalQuery) {
      // §8.3: Filter sasaran menggunakan snapshot sasaran_saat_daftar
      const sasaranRaw = searchParams.get("sasaran")?.trim().toLowerCase() ?? "";
      const sasaran = ALLOWED_SASARAN_MAP.get(sasaranRaw);
      const periode: "MTD" | "YTD" | "SEMUA" | undefined =
        periodeParam === "MTD" || periodeParam === "YTD" || periodeParam === "SEMUA"
          ? periodeParam
          : undefined;

      // Filter tambahan: RW/RT snapshot, kluster/jalur antrean, domisili, dan sorting
      const rw = normalizeRwFilterValue(searchParams.get("rw")) ?? undefined;
      const rt = normalizeRtFilterValue(searchParams.get("rt")) ?? undefined;
      const kluster = whitelistKluster(
        searchParams.get("kluster") ?? searchParams.get("kategori"),
      );
      const domisili = whitelistDomisili(searchParams.get("domisili"));
      const sort = whitelistArchiveSort(searchParams.get("sort"));

      // Parameter pemuatan bertahap (Pagination / Load More)
      const limitParam = searchParams.get("limit");
      const offsetParam = searchParams.get("offset");
      const pageParam = searchParams.get("page");

      let limit: number | undefined = undefined;
      let offset: number | undefined = undefined;

      if (limitParam) {
        if (!/^\d+$/.test(limitParam.trim())) {
          return NextResponse.json(
            { message: "Parameter limit tidak valid." },
            { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
          );
        }
        const parsedLimit = parseInt(limitParam.trim(), 10);
        if (parsedLimit > 0) limit = Math.min(parsedLimit, 200);
      }
      if (offsetParam) {
        if (!/^\d+$/.test(offsetParam.trim())) {
          return NextResponse.json(
            { message: "Parameter offset tidak valid." },
            { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
          );
        }
        const parsedOffset = parseInt(offsetParam.trim(), 10);
        if (parsedOffset >= 0) offset = parsedOffset;
      } else if (pageParam && limit) {
        if (!/^\d+$/.test(pageParam.trim())) {
          return NextResponse.json(
            { message: "Parameter page tidak valid." },
            { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
          );
        }
        const parsedPage = parseInt(pageParam.trim(), 10);
        if (parsedPage > 1) {
          offset = (parsedPage - 1) * limit;
        }
      }

      const data = await getRegistrationArchiveQueues({
        search,
        status: whitelistArchiveStatus(statusParam),
        tanggalDari,
        tanggalSampai,
        sasaran,
        periode,
        rw,
        rt,
        kluster,
        domisili,
        sort,
        limit,
        offset,
      });
      return NextResponse.json(data, {
        headers: { "Cache-Control": "no-store, max-age=0" },
      });
    }

    return NextResponse.json(await getRegistrationQueues(), {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error(
      "[GET /api/queue/registration/history] Gagal memuat riwayat antrean pendaftaran:",
      error,
    );
    const message =
      errorScope === "archive"
        ? "Data Arsip Pendaftaran belum dapat dimuat karena gangguan sementara pada server. Silakan coba beberapa saat lagi."
        : errorScope === "data-pendaftaran"
          ? "Data Pendaftaran belum dapat dimuat karena gangguan sementara pada server. Silakan coba beberapa saat lagi."
          : "Data Antrean Hari Ini belum dapat dimuat karena gangguan sementara pada server. Silakan coba beberapa saat lagi.";
    return NextResponse.json(
      {
        code: "INTERNAL_ERROR",
        message,
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  }
}
