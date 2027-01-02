import { NextResponse } from "next/server";

import { getQueueDashboardSynchronizationSnapshot } from "@/server/queue";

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
    const snapshot = await getQueueDashboardSynchronizationSnapshot();

    return NextResponse.json(snapshot, {
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    console.error("[GET /api/queue/snapshot] Error:", error);
    return NextResponse.json(
      { error: "Terjadi gangguan sementara saat memuat snapshot antrean." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
