import { NextRequest, NextResponse } from "next/server";
import { getTahunTersediaLaporan, type KategoriLaporan } from "@/server/laporan";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = request.nextUrl;
  const kategori = (searchParams.get("kategori") as KategoriLaporan) || undefined;

  try {
    const result = await getTahunTersediaLaporan({ kategori });
    return NextResponse.json(result, {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      },
    });
  } catch (error: unknown) {
    console.error("[GET /api/v1/laporan/years] Error:", error);
    const fallbackYear = new Date().getFullYear();
    return NextResponse.json(
      {
        years: [fallbackYear],
        currentYear: fallbackYear,
        earliestYear: fallbackYear,
      },
      { status: 200 },
    );
  }
}
