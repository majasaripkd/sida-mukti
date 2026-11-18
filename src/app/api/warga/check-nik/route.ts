import { NextRequest, NextResponse } from "next/server";
import { checkNikUniqueness } from "@/server/data";
import { requireAuthenticatedModule } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * Route Handler GET /api/warga/check-nik (§14.1, §14.3, §14.4)
 * Pengecekan keunikan NIK secara real-time via query params.
 */
export async function GET(request: NextRequest) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  try {
    const searchParams = request.nextUrl.searchParams;
    const nik = searchParams.get("nik");
    const excludeIdStr = searchParams.get("excludeId");
    const excludeId = excludeIdStr ? parseInt(excludeIdStr, 10) : undefined;

    if (!nik || nik.length !== 16 || !/^\d{16}$/.test(nik)) {
      return NextResponse.json(
        {
          success: false,
          isUnique: false,
          message: "NIK harus berjumlah tepat 16 digit angka.",
        },
        { status: 400 },
      );
    }

    const result = await checkNikUniqueness(nik, excludeId);

    return NextResponse.json(
      {
        success: true,
        isUnique: result.isUnique,
        message: result.message,
      },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    console.error("Error checking NIK uniqueness:", error);
    return NextResponse.json(
      { success: false, error: "Internal Server Error" },
      { status: 500 },
    );
  }
}

/**
 * Route Handler POST /api/warga/check-nik (§14.1, §14.3, §14.4)
 * Pengecekan keunikan NIK secara real-time via JSON body.
 */
export async function POST(request: NextRequest) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  try {
    const body = await request.json();
    const nik = typeof body.nik === "string" ? body.nik.trim() : "";
    const excludeId = typeof body.excludeId === "number" ? body.excludeId : undefined;

    if (!nik || nik.length !== 16 || !/^\d{16}$/.test(nik)) {
      return NextResponse.json(
        {
          success: false,
          isUnique: false,
          message: "NIK harus berjumlah tepat 16 digit angka.",
        },
        { status: 400 },
      );
    }

    const result = await checkNikUniqueness(nik, excludeId);

    return NextResponse.json(
      {
        success: true,
        isUnique: result.isUnique,
        message: result.message,
      },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    console.error("Error checking NIK uniqueness:", error);
    return NextResponse.json(
      { success: false, error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
