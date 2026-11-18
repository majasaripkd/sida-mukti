import { NextRequest, NextResponse } from "next/server";

import { reannounceOperationalQueue } from "@/server/queue";

import { requireClusterDesk } from "../../../_authorization";

export async function POST(request: NextRequest, context: { params: Promise<{ queueId: string }> }) {
  const body: unknown = await request.json().catch(() => null);
  const category = body && typeof body === "object" ? (body as { category?: unknown }).category : null;
  if (category !== "KLUSTER_2" && category !== "KLUSTER_3") {
    return NextResponse.json({ message: "Kategori meja tidak valid." }, { status: 400 });
  }
  const authorization = await requireClusterDesk(category);
  if (authorization instanceof NextResponse) return authorization;

  try {
    const { queueId } = await context.params;
    return NextResponse.json(await reannounceOperationalQueue(queueId, category));
  } catch (error) {
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Antrean tidak dapat dipanggil ulang." },
      { status: 409 },
    );
  }
}
