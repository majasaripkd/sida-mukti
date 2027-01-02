import { NextRequest, NextResponse } from "next/server";
import { checkNikUniqueness } from "@/server/data";
import { requireAllowedModules } from "@/app/api/_authorization";
import { checkRateLimit, getClientRateLimitKey } from "@/lib/rate-limit";
import { isPlainObject, parseStrictPositiveInt } from "@/lib/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

function checkNikRateLimit(moduleName: string, headers: Headers) {
  return checkRateLimit(`${moduleName}:${getClientRateLimitKey(headers)}`, {
    namespace: "warga-check-nik",
    limit: 60,
    windowMs: 60_000,
  });
}

/**
 * Route Handler GET /api/warga/check-nik (§14.1, §14.3, §14.4)
 * Pengecekan keunikan NIK secara real-time via query params.
 */
export async function GET(request: NextRequest) {
  const authorization = await requireAllowedModules([
    "Bidan",
    "Meja Pendaftaran",
  ]);
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  const rl = checkNikRateLimit(authorization.module, request.headers);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: "Terlalu banyak permintaan. Silakan tunggu sebentar.",
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rl.retryAfterSec),
        },
      },
    );
  }

  try {
    const searchParams = request.nextUrl.searchParams;
    const nik = searchParams.get("nik")?.trim() ?? "";
    const excludeIdStr = searchParams.get("excludeId");
    let excludeId: number | undefined = undefined;

    if (excludeIdStr !== null && excludeIdStr.trim() !== "") {
      const parsedExclude = parseStrictPositiveInt(excludeIdStr);
      if (parsedExclude === null) {
        return NextResponse.json(
          { success: false, error: "Parameter excludeId tidak valid." },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      excludeId = parsedExclude;
    }

    if (!nik || nik.length !== 16 || !/^\d{16}$/.test(nik)) {
      return NextResponse.json(
        {
          success: false,
          isUnique: false,
          message: "NIK harus berjumlah tepat 16 digit angka.",
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const result = await checkNikUniqueness(nik, excludeId);

    return NextResponse.json(
      {
        success: true,
        isUnique: result.isUnique,
        message: result.message,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("Error checking NIK uniqueness:", error);
    return NextResponse.json(
      { success: false, error: "Terjadi gangguan sementara." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

/**
 * Route Handler POST /api/warga/check-nik (§14.1, §14.3, §14.4)
 * Pengecekan keunikan NIK secara real-time via JSON body.
 */
export async function POST(request: NextRequest) {
  const authorization = await requireAllowedModules([
    "Bidan",
    "Meja Pendaftaran",
  ]);
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  const rl = checkNikRateLimit(authorization.module, request.headers);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: "Terlalu banyak permintaan. Silakan tunggu sebentar.",
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rl.retryAfterSec),
        },
      },
    );
  }

  try {
    const rawBody = await request.json().catch(() => null);
    if (!isPlainObject(rawBody)) {
      return NextResponse.json(
        { success: false, error: "Format request body wajib berupa objek JSON." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const nik = typeof rawBody.nik === "string" ? rawBody.nik.trim() : "";
    let excludeId: number | undefined = undefined;
    if (rawBody.excludeId !== undefined && rawBody.excludeId !== null) {
      const parsedExclude = parseStrictPositiveInt(rawBody.excludeId);
      if (parsedExclude === null) {
        return NextResponse.json(
          { success: false, error: "Parameter excludeId tidak valid." },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      excludeId = parsedExclude;
    }

    if (!nik || nik.length !== 16 || !/^\d{16}$/.test(nik)) {
      return NextResponse.json(
        {
          success: false,
          isUnique: false,
          message: "NIK harus berjumlah tepat 16 digit angka.",
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const result = await checkNikUniqueness(nik, excludeId);

    return NextResponse.json(
      {
        success: true,
        isUnique: result.isUnique,
        message: result.message,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("Error checking NIK uniqueness:", error);
    return NextResponse.json(
      { success: false, error: "Terjadi gangguan sementara." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
