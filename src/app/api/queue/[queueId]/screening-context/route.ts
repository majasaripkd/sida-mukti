import { NextRequest, NextResponse } from "next/server";

import { getQueueScreeningContext } from "@/server/queue";

import { requireClusterDesk } from "../../../_authorization";

export async function GET(request: NextRequest, context: { params: Promise<{ queueId: string }> }) {
  const category = request.nextUrl.searchParams.get("category");
  if (category !== "KLUSTER_2" && category !== "KLUSTER_3") {
    return NextResponse.json({ message: "Kategori meja tidak valid." }, { status: 400 });
  }
  const authorization = await requireClusterDesk(category);
  if (authorization instanceof NextResponse) return authorization;

  try {
    const { queueId } = await context.params;
    return NextResponse.json(await getQueueScreeningContext(queueId, category));
  } catch (error) {
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Form skrining tidak dapat dibuka." },
      { status: 409 },
    );
  }
}