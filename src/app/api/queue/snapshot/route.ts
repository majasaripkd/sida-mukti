import { NextResponse } from "next/server";

import { getQueueDashboardSynchronizationSnapshot } from "@/server/queue";

import { requireAuthenticatedModule } from "../../_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

export async function GET() {
  const authorization = await requireAuthenticatedModule();

  if (authorization instanceof NextResponse) {
    return authorization;
  }

  const snapshot = await getQueueDashboardSynchronizationSnapshot();

  return NextResponse.json(snapshot, {
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}
