import { NextResponse } from "next/server";

import { getQueueTrendData } from "@/server/queue";

import { requireAuthenticatedModule } from "../../_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

export async function GET() {
  const authorization = await requireAuthenticatedModule();

  if (authorization instanceof NextResponse) {
    return authorization;
  }

  const trendData = await getQueueTrendData();

  return NextResponse.json(trendData, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
