import { NextResponse } from "next/server";

import { recallOperationalQueue } from "@/server/queue";

import { requireRegistrationDesk } from "../../../_authorization";

export async function POST(_: Request, context: { params: Promise<{ queueId: string }> }) {
  const authorization = await requireRegistrationDesk();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const { queueId } = await context.params;
    return NextResponse.json(await recallOperationalQueue(queueId));
  } catch (error) {
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Antrean tidak dapat dipanggil ulang." },
      { status: 409 },
    );
  }
}