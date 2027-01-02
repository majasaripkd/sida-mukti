import { NextResponse } from "next/server";

import { displayCredentialSchema, displayIdSchema, z } from "@/lib/validations/schema";
import { checkRateLimit, getClientRateLimitKey } from "@/lib/rate-limit";
import {
  getPublicDisplayQueueSnapshot,
  PublicDisplayAuthorizationError
} from "@/server/public-display";

const autoplayBlockedHeaderSchema = z.enum(["true", "false"]);

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

function invalidSessionResponse(
  code:
    | "DISPLAY_DISCONNECTED"
    | "DISPLAY_SESSION_EXPIRED"
    | "INVALID_DISPLAY_CREDENTIAL"
) {
  return NextResponse.json(
    { code },
    {
      headers: { "Cache-Control": "no-store, max-age=0" },
      status:
        code === "DISPLAY_SESSION_EXPIRED"
          ? 410
          : code === "DISPLAY_DISCONNECTED"
            ? 409
            : 401
    }
  );
}

export async function GET(request: Request) {
  const rl = checkRateLimit(getClientRateLimitKey(request.headers), {
    namespace: "public-display-snapshot",
    limit: 60,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { code: "RATE_LIMITED" },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store, max-age=0",
          "Retry-After": String(rl.retryAfterSec),
        },
      },
    );
  }

  const displayId = request.headers.get("x-public-display-id");
  const credential = request.headers.get("x-public-display-credential");
  const parsedId = displayIdSchema.safeParse(displayId);
  const parsedCredential = displayCredentialSchema.safeParse(credential);

  if (!parsedId.success || !parsedCredential.success) {
    return invalidSessionResponse("INVALID_DISPLAY_CREDENTIAL");
  }

  const rawAutoplayBlocked = request.headers.get("x-public-display-autoplay-blocked");
  let autoplayBlocked: boolean | undefined;

  if (rawAutoplayBlocked !== null && rawAutoplayBlocked !== "") {
    const parsedAutoplayBlocked = autoplayBlockedHeaderSchema.safeParse(rawAutoplayBlocked);
    if (!parsedAutoplayBlocked.success) {
      return NextResponse.json(
        {
          code: "INVALID_AUTOPLAY_STATUS_HEADER",
          message: "Header x-public-display-autoplay-blocked harus bernilai 'true' atau 'false'."
        },
        {
          status: 400,
          headers: { "Cache-Control": "no-store, max-age=0" }
        }
      );
    }
    autoplayBlocked = parsedAutoplayBlocked.data === "true";
  }

  try {
    const snapshot = await getPublicDisplayQueueSnapshot({
      credential: parsedCredential.data,
      displayId: parsedId.data,
      autoplayBlocked
    });

    return NextResponse.json(snapshot, {
      headers: { "Cache-Control": "no-store, max-age=0" }
    });
  } catch (error) {
    if (error instanceof PublicDisplayAuthorizationError) {
      return invalidSessionResponse(
        error.reason === "expired"
          ? "DISPLAY_SESSION_EXPIRED"
          : error.reason === "disconnected"
            ? "DISPLAY_DISCONNECTED"
            : "INVALID_DISPLAY_CREDENTIAL"
      );
    }

    console.error("Gagal mengambil snapshot antrean layar publik:", error);
    return NextResponse.json(
      {
        code: "INTERNAL_SERVER_ERROR",
        message: "Gagal memuat snapshot antrean layar publik karena kendala server sementara."
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store, max-age=0" }
      }
    );
  }
}
