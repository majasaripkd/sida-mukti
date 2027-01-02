import { NextRequest, NextResponse } from "next/server";

import { isSafeInternalCallbackUrl } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_CALLBACK_PREFIXES = [
  "/bidan",
  "/meja-pendaftaran",
  "/meja-kluster-2",
  "/meja-kluster-3",
] as const;

const BASE_SESSION_COOKIE_NAMES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
] as const;

const CHUNKED_SESSION_COOKIE_RE =
  /^(?:__Secure-)?(?:authjs|next-auth)\.session-token\.\d+$/;

function resolveSafeCallbackUrl(rawCallbackUrl: string | null): string | null {
  if (!rawCallbackUrl) return null;
  for (const prefix of ALLOWED_CALLBACK_PREFIXES) {
    const safeUrl = isSafeInternalCallbackUrl(rawCallbackUrl, prefix);
    if (safeUrl) {
      return safeUrl;
    }
  }
  return null;
}

function collectSessionCookieNames(cookieHeader: string | null): string[] {
  const names = new Set<string>(BASE_SESSION_COOKIE_NAMES);
  if (!cookieHeader) {
    return [...names];
  }

  for (const part of cookieHeader.split(";")) {
    const eqIndex = part.indexOf("=");
    const rawName = (eqIndex === -1 ? part : part.slice(0, eqIndex)).trim();
    if (rawName && CHUNKED_SESSION_COOKIE_RE.test(rawName)) {
      names.add(rawName);
    }
  }

  return [...names];
}

export async function GET(request: NextRequest) {
  const safeCallbackUrl = resolveSafeCallbackUrl(
    request.nextUrl.searchParams.get("callbackUrl"),
  );

  const loginUrl = new URL("/login", request.nextUrl.origin);
  if (safeCallbackUrl) {
    loginUrl.searchParams.set("callbackUrl", safeCallbackUrl);
  }

  const protoHeader = request.headers.get("x-forwarded-proto") ?? "";
  const isHttps =
    protoHeader.split(",")[0]?.trim().toLowerCase() === "https" ||
    request.nextUrl.protocol === "https:";

  const response = NextResponse.redirect(loginUrl);
  const cookieNames = collectSessionCookieNames(request.headers.get("cookie"));

  for (const name of cookieNames) {
    response.cookies.set(name, "", {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      maxAge: 0,
      expires: new Date(0),
      secure: name.startsWith("__Secure-") || isHttps,
    });
  }

  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}
