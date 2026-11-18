import { NextResponse } from "next/server";

import {
  displayIdSchema,
  publicDisplayConnectionActionSchema
} from "@/lib/validations/schema";
import {
  activatePublicDisplay,
  clearExpiredPublicDisplayPairings,
  disconnectPublicDisplay,
  PublicDisplayAuthorizationError,
  revokePublicDisplay
} from "@/server/public-display";

import { requireRegistrationDesk } from "../../../../_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ displayId: string }>;
}

function expiredResponse() {
  return NextResponse.json({ code: "DISPLAY_SESSION_EXPIRED" }, { status: 410 });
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
    return NextResponse.json({ code: "INVALID_DISPLAY_REQUEST" }, { status: 400 });
  }

  try {
    if (parsedAction.data.action === "connect") {
      await activatePublicDisplay(parsedId.data);
    } else {
      await disconnectPublicDisplay(parsedId.data);
    }

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (error instanceof PublicDisplayAuthorizationError) {
      return expiredResponse();
    }

    throw error;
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
    return NextResponse.json({ code: "INVALID_DISPLAY_ID" }, { status: 400 });
  }

  try {
    await revokePublicDisplay(parsedId.data);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (error instanceof PublicDisplayAuthorizationError) {
      if (error.reason === "expired") {
        await clearExpiredPublicDisplayPairings(parsedId.data);
        return new NextResponse(null, { status: 204 });
      }
      return expiredResponse();
    }

    throw error;
  }
}
