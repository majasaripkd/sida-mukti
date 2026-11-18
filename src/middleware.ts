import NextAuth from "next-auth";
import { NextResponse } from "next/server";

import {
  authConfig,
  getDestinationForModule,
  isModuleName,
  type ModuleName,
} from "@/lib/auth.config";

const { auth } = NextAuth(authConfig);

export default auth((request) => {
  const pathname = request.nextUrl.pathname;

  // 1. Public Queue Display memiliki kredensial display tersendiri (§1.4, §22.2).
  // Tidak boleh diarahkan atau divalidasi sebagai sesi Auth.js JWT kader.
  if (pathname === "/public-display" || pathname.startsWith("/public-display/")) {
    return NextResponse.next();
  }

  const userModule = request.auth?.user?.module;

  // 2. Tentukan otorisasi modul yang diminta dari pathname atau referer
  const modulDariPath = pathname.startsWith("/bidan")
    ? "Bidan"
    : pathname.startsWith("/meja-pendaftaran")
      ? "Meja Pendaftaran"
      : pathname.startsWith("/meja-kluster-2")
        ? "Meja Kluster 2"
        : pathname.startsWith("/meja-kluster-3")
          ? "Meja Kluster 3"
          : null;

  const referer = request.headers.get("referer");
  let modulDariReferer: ModuleName | null = null;
  if (referer) {
    try {
      const refPath = new URL(referer).pathname;
      if (refPath.startsWith("/bidan")) modulDariReferer = "Bidan";
      else if (refPath.startsWith("/meja-pendaftaran")) modulDariReferer = "Meja Pendaftaran";
      else if (refPath.startsWith("/meja-kluster-2")) modulDariReferer = "Meja Kluster 2";
      else if (refPath.startsWith("/meja-kluster-3")) modulDariReferer = "Meja Kluster 3";
    } catch {
      // abaikan URL parsing error
    }
  }

  const modulYangDiminta = modulDariPath ?? (request.headers.has("next-action") ? modulDariReferer : null);

  // 3. Penanganan request Server Action (next-action):
  // Izinkan Server Action publik (mis. pada /login atau rute non-modul),
  // namun wajib periksa sesi dan hak akses jika berada pada rute modul terproteksi.
  if (request.headers.has("next-action")) {
    if (!modulYangDiminta) {
      return NextResponse.next();
    }
    if (!request.auth?.user) {
      return new NextResponse("Unauthorized", { status: 401 });
    }
    if (userModule !== modulYangDiminta) {
      return new NextResponse("Akses ditolak.", { status: 403 });
    }
    return NextResponse.next();
  }

  // 4. Jika pengguna yang sudah login mengakses /login, arahkan ke modul masing-masing (§12.2, §13.2)
  if (pathname === "/login") {
    if (userModule && isModuleName(userModule)) {
      return NextResponse.redirect(
        new URL(getDestinationForModule(userModule), request.nextUrl.origin),
      );
    }
    return NextResponse.next();
  }

  // 5. Jika belum login, redirect ke /login dengan callbackUrl
  if (!request.auth?.user) {
    if (modulYangDiminta) {
      const loginUrl = new URL("/login", request.nextUrl.origin);
      const callbackUrl = `${pathname}${request.nextUrl.search}`;
      loginUrl.searchParams.set("callbackUrl", callbackUrl);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  // 6. Jika sudah login tetapi mencoba mengakses modul lain -> 403 Akses ditolak
  if (modulYangDiminta && userModule !== modulYangDiminta) {
    return new NextResponse("Akses ditolak.", { status: 403 });
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    "/bidan/:path*",
    "/meja-pendaftaran/:path*",
    "/meja-kluster-2/:path*",
    "/meja-kluster-3/:path*",
    "/login",
  ],
};
