import { NextResponse } from "next/server";

import { getQueueTrendData } from "@/server/queue";

import { requireAuthenticatedModule } from "../../_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function GET() {
  const authorization = await requireAuthenticatedModule();

  if (authorization instanceof NextResponse) {
    return authorization;
  }

  try {
    const trendData = await getQueueTrendData();

    return NextResponse.json(trendData, {
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    console.error("[GET /api/queue/tren] Error:", error);
    return NextResponse.json(
      { error: "Terjadi gangguan sementara saat memuat data tren antrean." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
