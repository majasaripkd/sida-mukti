import { NextResponse } from "next/server";

import {
  createPublicDisplayPairingSchema,
  displayIdSchema
} from "@/lib/validations/schema";
import {
  clearExpiredPublicDisplayPairings,
  createPublicDisplayPairing,
  listPublicDisplayPairings
} from "@/server/public-display";

import { requireRegistrationDesk } from "../../../_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

export async function GET() {
  const authorization = await requireRegistrationDesk();

  if (authorization instanceof NextResponse) {
    return authorization;
  }

  const pairings = await listPublicDisplayPairings();

  return NextResponse.json(pairings, {
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

export async function POST(request: Request) {
  const authorization = await requireRegistrationDesk();

  if (authorization instanceof NextResponse) {
    return authorization;
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = createPublicDisplayPairingSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ code: "INVALID_PAIRING_SCOPE" }, { status: 400 });
  }

  const pairing = await createPublicDisplayPairing(parsed.data.scope);

  return NextResponse.json(pairing, {
    headers: { "Cache-Control": "no-store, max-age=0" },
    status: 201
  });
}

export async function DELETE(request: Request) {
  const authorization = await requireRegistrationDesk();

  if (authorization instanceof NextResponse) {
    return authorization;
  }

  const url = new URL(request.url);
  let displayId = url.searchParams.get("displayId") || undefined;

  if (!displayId) {
    try {
      const body = await request.json().catch(() => null);
      if (body && typeof body === "object" && "displayId" in body) {
        displayId = typeof body.displayId === "string" ? body.displayId : undefined;
      }
    } catch {
      // Body kosong / bukan JSON, lanjutkan dengan pembersihan seluruh riwayat expired
    }
  }

  if (displayId) {
    const parsedId = displayIdSchema.safeParse(displayId);
    if (!parsedId.success) {
      return NextResponse.json({ code: "INVALID_DISPLAY_ID" }, { status: 400 });
    }
    displayId = parsedId.data;
  }

  const result = await clearExpiredPublicDisplayPairings(displayId);

  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store, max-age=0" },
    status: 200
  });
}
