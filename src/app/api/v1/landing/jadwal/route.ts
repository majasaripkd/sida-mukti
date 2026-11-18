import { NextResponse } from "next/server";
import { getActiveJadwalPosyandu } from "@/server/landing";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * GET /api/v1/landing/jadwal
 *
 * §1.2 Sinkronisasi Data Real-Time & §5.2 Integrasi Jadwal Posyandu ke Landing Page
 * Menyediakan data jadwal aktif secara real-time tanpa memerlukan reload halaman.
 */
export async function GET() {
  try {
    const list = await getActiveJadwalPosyandu();
    return NextResponse.json(
      { success: true, data: list },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    console.error("Error in GET /api/v1/landing/jadwal:", error);
    return NextResponse.json(
      { success: false, error: "Gagal mengambil data jadwal posyandu aktif" },
      { status: 500 }
    );
  }
}
