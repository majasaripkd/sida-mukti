import { NextResponse } from "next/server";
import { getBidanKontak } from "@/server/landing";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * GET /api/v1/landing/kontak
 *
 * Sinkronisasi data profil dan kontak Bidan canonical ke Landing Page secara real-time.
 */
export async function GET() {
  try {
    const data = await getBidanKontak();
    return NextResponse.json(
      { success: true, data },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    console.error("Error in GET /api/v1/landing/kontak:", error);
    return NextResponse.json(
      { success: false, error: "Gagal mengambil data kontak dan profil bidan" },
      { status: 500 }
    );
  }
}
