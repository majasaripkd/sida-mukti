import { NextRequest, NextResponse } from "next/server";

import { reannounceOperationalQueue } from "@/server/queue";
import { sanitizeClientErrorMessage } from "@/lib/security";

import { requireAllowedModules } from "../../../_authorization";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ queueId: string }> },
) {
  const authorization = await requireAllowedModules([
    "Meja Kluster 2",
    "Meja Kluster 3",
  ]);
  if (authorization instanceof NextResponse) return authorization;

  const body: unknown = await request.json().catch(() => null);
  const category =
    body && typeof body === "object"
      ? (body as { category?: unknown }).category
      : null;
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
    return NextResponse.json(await reannounceOperationalQueue(queueId, category), {
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    console.error("[POST /api/queue/[queueId]/reannounce] Error:", error);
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
