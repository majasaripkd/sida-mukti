import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { listWargaPaginated, createWarga } from "@/server/warga";
import { createWargaSchema } from "@/lib/validations/schema";
import { requireBidanModule } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * Route Handler GET /api/bidan/master-warga/warga (§4.1, §6.1, §6.2, §23.3)
 * Menyediakan data warga terpaginasi (infinite scroll) dengan dukungan filter RW,
 * status keaktifan (default: Aktif), sasaran individu, partial search, dan sorting.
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
    const offset = parseInt(searchParams.get("offset") || "0", 10);
    const limit = parseInt(searchParams.get("limit") || "16", 10);

    const result = await listWargaPaginated({
      rw,
      rt,
      domisili,
      status_keaktifan_warga: status,
      sasaran_individu: sasaran,
      query: q,
      sort,
      offset: isNaN(offset) ? 0 : Math.max(0, offset),
      limit: isNaN(limit) ? 16 : Math.max(1, limit),
    });

    return NextResponse.json(
      {
        success: true,
        data: result.warga,
        total: result.total,
        hasMore: result.hasMore,
        version: result.version,
      },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    console.error("Error listing warga:", error);
    return NextResponse.json(
      { success: false, error: "Internal Server Error" },
      { status: 500 },
    );
  }
}

/**
 * Route Handler POST /api/bidan/master-warga/warga (§10.1, §10.2, §14.3, §14.4)
 * Menambahkan data master warga baru:
 * - Validasi schema Zod terpusat createWargaSchema (§2.5, §15, §16, §18).
 * - Pemeriksaan keunikan NIK sebelum commit transaksi (§14.3).
 * - Menghasilkan NIK Sementara jika NIK tidak disertakan (bayi baru lahir, §1.2).
 * - Mengembalikan pesan "NIK sudah terdaftar." jika duplikat (§14.4).
 */
export async function POST(request: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const body = await request.json();
    const validated = createWargaSchema.parse(body);
    const result = await createWarga(validated);

    return NextResponse.json(
      {
        success: true,
        data: result,
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { success: false, error: error.errors[0]?.message ?? "Validasi data gagal." },
        { status: 400 },
      );
    }

    if (error instanceof Error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { success: false, error: "Gagal menambahkan data warga." },
      { status: 500 },
    );
  }
}
