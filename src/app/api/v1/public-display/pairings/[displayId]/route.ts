import { NextResponse } from "next/server";

import {
  displayIdSchema,
  publicDisplayConnectionActionSchema,
} from "@/lib/validations/schema";
import {
  activatePublicDisplay,
  clearExpiredPublicDisplayPairings,
  disconnectPublicDisplay,
  PublicDisplayAuthorizationError,
  revokePublicDisplay,
} from "@/server/public-display";

import { requireRegistrationDesk } from "../../../../_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

interface RouteContext {
  params: Promise<{ displayId: string }>;
}

function expiredResponse() {
  return NextResponse.json(
    { code: "DISPLAY_SESSION_EXPIRED" },
    { status: 410, headers: NO_STORE_HEADERS },
  );
}

export async function PATCH(request: Request, context: RouteContext) {
  const authorization = await requireRegistrationDesk();

  if (authorization instanceof NextResponse) {
    return authorization;
  }

  const { displayId } = await context.params;
  const parsedId = displayIdSchema.safeParse(displayId);
  const body: unknown = await request.json().catch(() => null);
  const parsedAction = publicDisplayConnectionActionSchema.safeParse(body);

  if (!parsedId.success || !parsedAction.success) {
    return NextResponse.json(
      { code: "INVALID_DISPLAY_REQUEST" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    if (parsedAction.data.action === "connect") {
      await activatePublicDisplay(parsedId.data);
    } else {
      await disconnectPublicDisplay(parsedId.data);
    }

    return new NextResponse(null, { status: 204, headers: NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof PublicDisplayAuthorizationError) {
      return expiredResponse();
    }

    console.error("[PATCH /api/v1/public-display/pairings/[displayId]] Error:", error);
    return NextResponse.json(
      { code: "INTERNAL_SERVER_ERROR" },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

export async function DELETE(_: Request, context: RouteContext) {
  const authorization = await requireRegistrationDesk();

  if (authorization instanceof NextResponse) {
    return authorization;
  }

  const { displayId } = await context.params;
  const parsedId = displayIdSchema.safeParse(displayId);

  if (!parsedId.success) {
    return NextResponse.json(
      { code: "INVALID_DISPLAY_ID" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    await revokePublicDisplay(parsedId.data);
    return new NextResponse(null, { status: 204, headers: NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof PublicDisplayAuthorizationError) {
      if (error.reason === "expired") {
        await clearExpiredPublicDisplayPairings(parsedId.data);
        return new NextResponse(null, { status: 204, headers: NO_STORE_HEADERS });
      }
      return expiredResponse();
    }

    console.error("[DELETE /api/v1/public-display/pairings/[displayId]] Error:", error);
    return NextResponse.json(
      { code: "INTERNAL_SERVER_ERROR" },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
