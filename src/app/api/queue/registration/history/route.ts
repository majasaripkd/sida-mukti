import { NextResponse } from "next/server";

import { getRegistrationQueues, getRegistrationArchiveQueues } from "@/server/queue";
import type { status_antrean } from "@prisma/client";

import { requireRegistrationDesk } from "../../../_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const authorization = await requireRegistrationDesk();
  if (authorization instanceof NextResponse) return authorization;

  let isArchiveTab = false;

  try {
    const { searchParams } = new URL(request.url);
    const tab = searchParams.get("tab");
    isArchiveTab = tab === "arsip";
    const search = searchParams.get("search") ?? undefined;
    const statusParam = searchParams.get("status") ?? undefined;

    if (tab === "arsip") {
      // §8.2: Filter rentang tanggal — menggunakan tanggal operasional Asia/Jakarta
      const tanggalDariStr = searchParams.get("tanggal_dari");
      const tanggalSampaiStr = searchParams.get("tanggal_sampai");
      // §8.3: Filter sasaran menggunakan snapshot sasaran_saat_daftar
      const sasaran = searchParams.get("sasaran") ?? undefined;
      const periodeRaw = searchParams.get("periode")?.toUpperCase();
      const periode =
        periodeRaw === "MTD" || periodeRaw === "YTD" || periodeRaw === "SEMUA"
          ? (periodeRaw as "MTD" | "YTD" | "SEMUA")
          : undefined;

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

      const tanggalDari = tanggalDariStr ? new Date(`${tanggalDariStr}T00:00:00.000Z`) : undefined;
      const tanggalSampai = tanggalSampaiStr ? new Date(`${tanggalSampaiStr}T00:00:00.000Z`) : undefined;

      const data = await getRegistrationArchiveQueues({
        search,
        status: (statusParam as status_antrean | "ALL") || undefined,
        tanggalDari,
        tanggalSampai,
        sasaran,
        periode,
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
