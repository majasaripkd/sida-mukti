import { NextResponse } from "next/server";

import { recallOperationalQueue } from "@/server/queue";
import { sanitizeClientErrorMessage } from "@/lib/security";

import { requireRegistrationDesk } from "../../../_authorization";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function POST(
  _: Request,
  context: { params: Promise<{ queueId: string }> },
) {
  const authorization = await requireRegistrationDesk();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const { queueId } = await context.params;
    return NextResponse.json(await recallOperationalQueue(queueId), {
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    console.error("[POST /api/queue/[queueId]/recall] Error:", error);
    return NextResponse.json(
      {
        message: sanitizeClientErrorMessage(
          error,
          "Antrean tidak dapat dipanggil ulang.",
        ),
      },
      { status: 409, headers: NO_STORE_HEADERS },
    );
  }
}
