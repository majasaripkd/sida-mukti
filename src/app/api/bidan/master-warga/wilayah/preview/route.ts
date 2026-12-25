import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireBidanModule } from "@/app/api/_authorization";
import { previewWilayahSchema } from "@/lib/validations/wilayah";
import { previewWilayahImpact } from "@/server/wilayah";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * POST /api/bidan/master-warga/wilayah/preview
 * Khusus Bidan: pratinjau dampak sebelum menonaktifkan, menghapus aman, atau memindahkan warga antar RT/RW.
 */
export async function POST(request: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const body = await request.json();
    const parsed = previewWilayahSchema.parse(body);
    const preview = await previewWilayahImpact(parsed);

    return NextResponse.json(
      { success: true, data: preview },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.errors[0]?.message ?? "Parameter pratinjau tidak valid.",
          errors: error.errors.map((e) => e.message),
        },
        { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }
    console.error("[POST /api/bidan/master-warga/wilayah/preview] Error:", error);
    return NextResponse.json(
      { success: false, error: "Gagal menghitung pratinjau dampak wilayah." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
