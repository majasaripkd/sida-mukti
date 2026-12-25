import { NextRequest, NextResponse } from "next/server";
import { requireAuthenticatedModule } from "@/app/api/_authorization";
import { getWilayahOptions } from "@/server/wilayah";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * GET /api/wilayah
 * Mengembalikan daftar opsi RW dan RT dinamis untuk seluruh filter dan form terautentikasi.
 * Query params:
 *   - include_historical=true : menyertakan RW/RT nonaktif dan pasangan historis snapshot/riwayat
 */
export async function GET(request: NextRequest) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const sp = request.nextUrl.searchParams;
    const includeHistorical =
      sp.get("include_historical") === "true" ||
      sp.get("include_historical") === "1";

    const data = await getWilayahOptions({ includeHistorical });
    return NextResponse.json(
      { success: true, data },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("[GET /api/wilayah] Error:", error);
    return NextResponse.json(
      { success: false, error: "Gagal memuat daftar wilayah RT/RW." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
