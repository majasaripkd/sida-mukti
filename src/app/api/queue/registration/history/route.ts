import { NextResponse } from "next/server";

import { getRegistrationQueues, getRegistrationArchiveQueues } from "@/server/queue";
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
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return undefined;
  const parsed = new Date(`${raw.trim()}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed;
}

function whitelistArchiveStatus(
  raw: string | undefined,
): status_antrean | "ALL" | undefined {
  const normalized = raw?.trim().toUpperCase() ?? "";
  if (normalized === "SELESAI" || normalized === "DILEWATI") {
    return normalized as status_antrean;
  }
  if (normalized === "ALL" || normalized === "SEMUA") {
    return "ALL";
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

  let isArchiveTab = false;

  try {
    const { searchParams } = new URL(request.url);
    const tab = searchParams.get("tab");
    isArchiveTab = tab === "arsip";
    const search = searchParams.get("search")?.trim() || undefined;
    const statusParam = searchParams.get("status") ?? undefined;

    if (tab === "arsip") {
      // §8.2: Filter rentang tanggal — menggunakan tanggal operasional Asia/Jakarta
      const tanggalDari = parseIsoDateParam(searchParams.get("tanggal_dari"));
      const tanggalSampai = parseIsoDateParam(searchParams.get("tanggal_sampai"));
      // §8.3: Filter sasaran menggunakan snapshot sasaran_saat_daftar
      const sasaranRaw = searchParams.get("sasaran")?.trim().toLowerCase() ?? "";
      const sasaran = ALLOWED_SASARAN_MAP.get(sasaranRaw);
      const periodeRaw = searchParams.get("periode")?.toUpperCase();
      const periode =
        periodeRaw === "MTD" || periodeRaw === "YTD" || periodeRaw === "SEMUA"
          ? (periodeRaw as "MTD" | "YTD" | "SEMUA")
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
        const parsedLimit = parseInt(limitParam, 10);
        if (!isNaN(parsedLimit) && parsedLimit > 0) limit = parsedLimit;
      }
      if (offsetParam) {
        const parsedOffset = parseInt(offsetParam, 10);
        if (!isNaN(parsedOffset) && parsedOffset >= 0) offset = parsedOffset;
      } else if (pageParam && limit) {
        const parsedPage = parseInt(pageParam, 10);
        if (!isNaN(parsedPage) && parsedPage > 1) {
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
    return NextResponse.json(
      {
        code: "INTERNAL_ERROR",
        message: isArchiveTab
          ? "Data Arsip Pendaftaran belum dapat dimuat karena gangguan sementara pada server. Silakan coba beberapa saat lagi."
          : "Data Antrean Hari Ini belum dapat dimuat karena gangguan sementara pada server. Silakan coba beberapa saat lagi.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  }
}
