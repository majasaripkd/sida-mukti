import { NextRequest, NextResponse } from "next/server";
import { requireBidanModule } from "@/app/api/_authorization";
import { getRiwayatAturanStatusUsia } from "@/server/status-usia";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * Route Handler GET /api/bidan/master-warga/status-usia/riwayat
 * Mengambil riwayat perubahan aturan Status Usia secara kronologis (terbaru ke terlama).
 */
export async function GET(request: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const rawLimit = parseInt(
      request.nextUrl.searchParams.get("limit") || "30",
      10,
    );
    const limit = Number.isNaN(rawLimit)
      ? 30
      : Math.min(100, Math.max(1, rawLimit));

    const riwayat = await getRiwayatAturanStatusUsia(limit);
    return NextResponse.json(
      {
        success: true,
        data: riwayat,
      },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    console.error(
      "[GET /api/bidan/master-warga/status-usia/riwayat] Error:",
      error,
    );
    return NextResponse.json(
      {
        success: false,
        error: "Gagal memuat riwayat perubahan aturan Status Usia.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  }
}
