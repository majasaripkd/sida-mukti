import { NextRequest, NextResponse } from "next/server";
import { listStatusMedisWargaPaginated } from "@/server/warga";
import { requireBidanModule } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const ALLOWED_SASARAN_FILTERS = new Set([
  "Ibu Hamil",
  "Ibu Nifas",
  "Ibu Menyusui",
]);

/**
 * Route Handler GET /api/bidan/master-warga/status-medis
 *
 * Menyediakan daftar warga khusus berjenis kelamin Perempuan secara terpaginasi
 * untuk submenu Status Medis modul Bidan, lengkap dengan status antrean aktif/dilewati
 * hari ini dan alasan penonaktifan tombol Edit Status Medis.
 */
export async function GET(request: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const searchParams = request.nextUrl.searchParams;
    const rw = searchParams.get("rw") || undefined;
    const rt = searchParams.get("rt") || undefined;
    const domisili = searchParams.get("domisili") || undefined;
    const status = searchParams.get("status") || "Semua";
    const sasaranRaw = searchParams.get("sasaran")?.trim() || "";
    const sasaran =
      sasaranRaw && ALLOWED_SASARAN_FILTERS.has(sasaranRaw)
        ? sasaranRaw
        : undefined;
    const q = searchParams.get("q") || undefined;
    const sort = searchParams.get("sort") || "a-z";
    const parsedOffset = parseInt(searchParams.get("offset") || "0", 10);
    const parsedLimit = parseInt(searchParams.get("limit") || "16", 10);
    const offset = Number.isNaN(parsedOffset) ? 0 : Math.max(0, parsedOffset);
    const limit = Number.isNaN(parsedLimit)
      ? 16
      : Math.min(200, Math.max(1, parsedLimit));

    const result = await listStatusMedisWargaPaginated({
      rw,
      rt,
      domisili,
      status_keaktifan_warga: status,
      sasaran_individu: sasaran,
      query: q,
      sort,
      offset,
      limit,
    });

    return NextResponse.json(
      {
        success: true,
        data: result.warga,
        total: result.total,
        hasMore: result.hasMore,
        version: result.version,
        aturan_status_usia: result.aturan_status_usia,
      },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    console.error("Error listing status medis warga:", error);
    return NextResponse.json(
      { success: false, error: "Gagal memuat daftar warga status medis." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
