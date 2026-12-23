import { NextRequest, NextResponse } from "next/server";
import { requireBidanModule } from "@/app/api/_authorization";
import { getIndividualFormAvailability } from "@/server/hasil-skrining";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

function parseWargaIdParam(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

/**
 * GET /api/bidan/master-warga/hasil-skrining/individu?warga_id=<id>
 *
 * Mengambil status kelayakan, jumlah riwayat, status aktif/nonaktif,
 * serta alasan tooltip ramah untuk seluruh 8 form skrining milik 1 warga.
 * Dilindungi oleh `requireBidanModule()`.
 */
export async function GET(request: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const wargaId = parseWargaIdParam(request.nextUrl.searchParams.get("warga_id"));
    if (wargaId === null) {
      return NextResponse.json(
        { success: false, error: "Parameter warga_id tidak valid." },
        { status: 400 },
      );
    }

    const result = await getIndividualFormAvailability(wargaId);
    if (!result) {
      return NextResponse.json(
        { success: false, error: "Data warga tidak ditemukan." },
        { status: 404 },
      );
    }

    return NextResponse.json(
      { success: true, ...result },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("[GET /api/bidan/master-warga/hasil-skrining/individu] Error:", error);
    return NextResponse.json(
      { success: false, error: "Gagal memeriksa ketersediaan form skrining individu." },
      { status: 500 },
    );
  }
}
