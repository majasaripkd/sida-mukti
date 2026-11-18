import { NextResponse } from "next/server";
import { getBerandaStats } from "@/server/beranda";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * GET /api/v1/beranda-stats
 *
 * §1.2 Sinkronisasi Data Real-Time — Menyediakan data real-time untuk Kartu Informasi
 * Beranda tanpa perlu reload halaman.
 * Digunakan oleh HTTP Polling client hook dengan explicit interval dan backoff.
 */
export async function GET() {
  try {
    const stats = await getBerandaStats();
    return NextResponse.json(stats, {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("Error in GET /api/v1/beranda-stats:", error);
    return NextResponse.json(
      { error: "Gagal mengambil data statistik Beranda" },
      { status: 500 },
    );
  }
}
