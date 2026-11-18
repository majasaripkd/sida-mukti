import { NextResponse } from "next/server";
import { getDokumentasiBerandaList } from "@/server/layanan";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * GET /api/v1/landing/dokumentasi
 *
 * §1.2 Sinkronisasi Data Real-Time & §5.3 Integrasi Dokumentasi ke Carousel Beranda Landing Page
 * Menyediakan data 3 slot foto dokumentasi secara real-time tanpa memerlukan reload halaman.
 */
export async function GET() {
  try {
    const list = await getDokumentasiBerandaList();
    return NextResponse.json(
      { success: true, data: list },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      },
    );
  } catch (error) {
    console.error("Error in GET /api/v1/landing/dokumentasi:", error);
    return NextResponse.json(
      { success: false, error: "Gagal mengambil data dokumentasi beranda" },
      { status: 500 },
    );
  }
}
