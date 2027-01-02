import { NextRequest, NextResponse } from "next/server";

import { getQueueScreeningContext } from "@/server/queue";
import { sanitizeClientErrorMessage } from "@/lib/security";

import { requireAllowedModules } from "../../../_authorization";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ queueId: string }> },
) {
  const authorization = await requireAllowedModules([
    "Meja Kluster 2",
    "Meja Kluster 3",
  ]);
  if (authorization instanceof NextResponse) return authorization;

  const category = request.nextUrl.searchParams.get("category");
  if (category !== "KLUSTER_2" && category !== "KLUSTER_3") {
    return NextResponse.json(
      { message: "Kategori meja tidak valid." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  const expectedModule =
    category === "KLUSTER_2" ? "Meja Kluster 2" : "Meja Kluster 3";
  if (authorization.module !== expectedModule) {
    return NextResponse.json(
      { code: "FORBIDDEN" },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const { queueId } = await context.params;
    return NextResponse.json(await getQueueScreeningContext(queueId, category), {
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    console.error("[GET /api/queue/[queueId]/screening-context] Error:", error);
    return NextResponse.json(
      {
        message: sanitizeClientErrorMessage(
          error,
          "Form skrining tidak dapat dibuka.",
        ),
      },
      { status: 409, headers: NO_STORE_HEADERS },
    );
  }
}
