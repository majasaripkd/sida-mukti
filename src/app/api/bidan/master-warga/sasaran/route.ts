import { NextRequest, NextResponse } from "next/server";
import { getJumlahSasaranIndividu } from "@/server/data";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";
import { requireAuthenticatedModule } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * Route Handler GET /api/bidan/master-warga/sasaran (§1.2, §3.1, §3.2)
 * Menyediakan sinkronisasi real-time jumlah 10 Sasaran Individu untuk Card View.
 */
export async function GET(request: NextRequest) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  try {
    const searchParams = request.nextUrl.searchParams;
    const rw = searchParams.get("rw") || undefined;
    const rt = searchParams.get("rt") || undefined;
    const domisili = searchParams.get("domisili") || undefined;
    const status = searchParams.get("status") || undefined;

    const [data, aturanStatusUsia] = await Promise.all([
      getJumlahSasaranIndividu({
        rw,
        rt,
        domisili,
        status_keaktifan_warga: status,
      }),
      getAturanStatusUsiaAktif(),
    ]);

    return NextResponse.json(
      { success: true, data, aturan_status_usia: aturanStatusUsia },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    console.error("Error fetching jumlah sasaran:", error);
    return NextResponse.json(
      { success: false, error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
