import NextAuth from "next-auth";
import { NextResponse } from "next/server";

import { authConfig, isModuleName } from "@/lib/auth.config";

const { auth } = NextAuth(authConfig);

// SHA-256 hash untuk skrip inline sinkron statis (anti-FOUC sidebar di sidebar-layout.tsx
// dan scrollRestoration di layout.tsx) agar tetap berjalan di bawah CSP ketat tanpa 'unsafe-inline'.
const SIDEBAR_PRELOAD_SCRIPT_HASH =
  "'sha256-+nu2s9XJCrpvrA/VIvOpNIH8yFgaEI0kMS4PN+d4REg='";
const ROOT_SCROLL_SCRIPT_HASH =
  "'sha256-N/OXsJH8ycKJUVKSYof4rPOYj43r7TfiefKDMroUgzg='";

function generateCspNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

function buildContentSecurityPolicy(
  nonce: string,
  isHttpsRequest: boolean,
): string {
  const isDev = process.env.NODE_ENV !== "production";
  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    SIDEBAR_PRELOAD_SCRIPT_HASH,
    ROOT_SCROLL_SCRIPT_HASH,
    ...(isDev ? ["'unsafe-eval'"] : []),
  ].join(" ");

  const connectSrc = [
    "'self'",
    "https:",
    ...(isDev ? ["ws:", "wss:"] : []),
  ].join(" ");

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: data:",
    `connect-src ${connectSrc}`,
    "frame-src 'self' https://www.google.com https://maps.google.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
    "form-action 'self'",
  ];

  if (
    !isDev &&
    isHttpsRequest &&
    (process.env.VERCEL_ENV === "production" ||
      process.env.VERCEL_ENV === "preview")
  ) {
    directives.push("upgrade-insecure-requests");
  }

  return directives.join("; ");
}

function withCspHeaders(
  request: Request & { headers: Headers },
  nonce: string,
  csp: string,
): { requestHeaders: Headers } {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  return { requestHeaders };
}

export default auth((request) => {
  const pathname = request.nextUrl.pathname;
  const protoHeader = request.headers.get("x-forwarded-proto") ?? "";
  const isHttps =
    protoHeader.split(",")[0]?.trim() === "https" ||
    request.nextUrl.protocol === "https:";
  const nonce = generateCspNonce();
  const csp = buildContentSecurityPolicy(nonce, isHttps);

  const nextWithCsp = () => {
    const { requestHeaders } = withCspHeaders(request, nonce, csp);
    const response = NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
    response.headers.set("Content-Security-Policy", csp);
    return response;
  };

  // CATATAN KEAMANAN PENTING:
  // Header `Referer` TIDAK PERNAH dipercaya untuk otorisasi request Server Action (`next-action`).
  // Otorisasi utama wajib dilakukan di dalam setiap Server Action dan API Route melalui
  // `verifyActiveSession()` pada `src/server/auth-guard.ts` (yang juga memeriksa pencabutan JWT
  // terhadap `akun_modul.updated_at` di PostgreSQL — tidak dapat dijalankan di Edge Runtime).
  if (request.headers.has("next-action")) {
    return nextWithCsp();
  }

  // 1. Public Queue Display memiliki kredensial display tersendiri (§1.4, §22.2).
  // Tidak boleh diarahkan atau divalidasi sebagai sesi Auth.js JWT kader.
  if (
    pathname === "/public-display" ||
    pathname.startsWith("/public-display/")
  ) {
    return nextWithCsp();
  }

  const userModule = request.auth?.user?.module;
  const rawAuthIssuedAt = (
    request.auth?.user as { authIssuedAt?: unknown } | undefined
  )?.authIssuedAt;
  const hasValidAuthIssuedAt =
    typeof rawAuthIssuedAt === "number" && Number.isFinite(rawAuthIssuedAt);
  const hasValidEdgeSession = Boolean(
    request.auth?.user && isModuleName(userModule) && hasValidAuthIssuedAt,
  );

  // 2. Tentukan otorisasi modul yang diminta HANYA dari pathname (bukan Referer).
  const modulDariPath = pathname.startsWith("/bidan")
    ? "Bidan"
    : pathname.startsWith("/meja-pendaftaran")
      ? "Meja Pendaftaran"
      : pathname.startsWith("/meja-kluster-2")
        ? "Meja Kluster 2"
        : pathname.startsWith("/meja-kluster-3")
          ? "Meja Kluster 3"
          : null;

  // 3. Keputusan redirect "sudah login -> dashboard" hanya dilakukan di Server Component /login
  // agar dapat memverifikasi pencabutan JWT terhadap database (Edge tidak boleh mengakses Prisma).
  if (pathname === "/login") {
    return nextWithCsp();
  }

  // 4. Jika belum login atau cookie lama tidak memiliki klaim authIssuedAt valid pada rute modul terproteksi,
  // redirect ke /login dengan callbackUrl
  if (!hasValidEdgeSession) {
    if (modulDariPath) {
      const loginUrl = new URL("/login", request.nextUrl.origin);
      const callbackUrl = `${pathname}${request.nextUrl.search}`;
      loginUrl.searchParams.set("callbackUrl", callbackUrl);
      return NextResponse.redirect(loginUrl);
    }
    return nextWithCsp();
  }

  // 5. Jika sudah login tetapi mencoba mengakses modul lain -> 403 Akses ditolak
  if (modulDariPath && userModule !== modulDariPath) {
    return new NextResponse("Akses ditolak.", { status: 403 });
  }

  return nextWithCsp();
});

export const config = {
  matcher: [
    "/",
    "/public-display/:path*",
    "/bidan/:path*",
    "/meja-pendaftaran/:path*",
    "/meja-kluster-2/:path*",
    "/meja-kluster-3/:path*",
    "/login",
  ],
};
