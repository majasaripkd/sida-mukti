import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { listWargaPaginated, createWarga } from "@/server/warga";
import { createWargaSchema } from "@/lib/validations/schema";
import { requireBidanModule } from "@/app/api/_authorization";
import { isPlainObject, sanitizeClientErrorMessage } from "@/lib/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

/**
 * Route Handler GET /api/bidan/master-warga/warga (§4.1, §6.1, §6.2, §23.3)
 */
export async function GET(request: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const searchParams = request.nextUrl.searchParams;
    const rw = searchParams.get("rw") || undefined;
    const rt = searchParams.get("rt") || undefined;
    const domisili = searchParams.get("domisili") || undefined;
    const status = searchParams.get("status") || "Aktif";
    const sasaran = searchParams.get("sasaran") || undefined;
    const q = searchParams.get("q") || undefined;
    const sort = searchParams.get("sort") || "a-z";
    const offsetRaw = searchParams.get("offset");
    const limitRaw = searchParams.get("limit");

    let offset = 0;
    let limit = 16;
    if (offsetRaw !== null && offsetRaw.trim() !== "") {
      if (!/^\d+$/.test(offsetRaw.trim())) {
        return NextResponse.json(
          { success: false, error: "Parameter offset tidak valid." },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      offset = Math.max(0, parseInt(offsetRaw.trim(), 10));
    }
    if (limitRaw !== null && limitRaw.trim() !== "") {
      if (!/^\d+$/.test(limitRaw.trim())) {
        return NextResponse.json(
          { success: false, error: "Parameter limit tidak valid." },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      limit = Math.min(200, Math.max(1, parseInt(limitRaw.trim(), 10)));
    }

    const result = await listWargaPaginated({
      rw,
      rt,
      domisili,
      status_keaktifan_warga: status,
      sasaran_individu: sasaran,
      query: q,
      sort,
      offset,
      limit,
    });

    return NextResponse.json(
      {
        success: true,
        data: result.warga,
        total: result.total,
        hasMore: result.hasMore,
        version: result.version,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("Error listing warga:", error);
    return NextResponse.json(
      { success: false, error: "Terjadi gangguan sementara." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

/**
 * Route Handler POST /api/bidan/master-warga/warga (§10.1, §10.2, §14.3, §14.4)
 */
export async function POST(request: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const rawBody = await request.json().catch(() => null);
    if (!isPlainObject(rawBody)) {
      return NextResponse.json(
        { success: false, error: "Format payload tidak valid." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    const validated = createWargaSchema.parse(rawBody);
    const result = await createWarga(validated);

    return NextResponse.json(
      {
        success: true,
        data: result,
      },
      { status: 201, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { success: false, error: error.errors[0]?.message ?? "Validasi data gagal." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        return NextResponse.json(
          { success: false, error: "NIK sudah terdaftar." },
          { status: 409, headers: NO_STORE_HEADERS },
        );
      }
      if (error.code === "P2003") {
        return NextResponse.json(
          { success: false, error: "Referensi data terkait tidak valid." },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
    }

    console.error("[POST /api/bidan/master-warga/warga] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: sanitizeClientErrorMessage(
          error,
          "Gagal menambahkan data warga.",
          ["NIK sudah terdaftar."],
        ),
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
}
