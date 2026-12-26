import { NextResponse } from "next/server";
import { getLayananKesehatanList } from "@/server/layanan";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * GET /api/v1/landing/layanan
 *
 * Endpoint publik konsisten dengan pola api/v1/landing/* untuk sinkronisasi
 * real-time daftar layanan kesehatan pada Landing Page.
 */
export async function GET() {
  try {
    const list = await getLayananKesehatanList();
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
    console.error("Error in GET /api/v1/landing/layanan:", error);
    return NextResponse.json(
      { success: false, error: "Gagal mengambil data layanan kesehatan" },
      { status: 500 },
    );
  }
}
