import { NextRequest, NextResponse } from "next/server";
import { getRiwayatStatusMedisByWargaId, getWargaById } from "@/server/warga";
import { requireBidanModule } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

function parseWargaId(value: string): number | null {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * Route Handler GET /api/bidan/master-warga/status-medis/[wargaId]/riwayat
 *
 * Mengambil riwayat perubahan status medis per warga secara kronologis
 * (terbaru ke terlama) khusus modul Bidan.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ wargaId: string }> },
) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  const { wargaId } = await context.params;
  const id = parseWargaId(wargaId);
  if (id === null) {
    return NextResponse.json(
      { success: false, error: "ID warga tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }

  try {
    await getWargaById(id);
  } catch {
    return NextResponse.json(
      { success: false, error: "Data warga tidak ditemukan." },
      { status: 404, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }

  try {
    const riwayat = await getRiwayatStatusMedisByWargaId(id);
    return NextResponse.json(
      { success: true, data: riwayat },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("Error fetching riwayat status medis:", error);
    return NextResponse.json(
      { success: false, error: "Gagal memuat riwayat status medis." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
