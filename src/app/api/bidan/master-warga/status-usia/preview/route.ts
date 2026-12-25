import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireBidanModule } from "@/app/api/_authorization";
import {
  hydrateAturanFromInput,
  previewStatusUsiaSchema,
} from "@/lib/validations/status-usia";
import {
  AturanStatusUsiaValidationError,
  previewDampakAturanStatusUsia,
} from "@/server/status-usia";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * Route Handler POST /api/bidan/master-warga/status-usia/preview
 * Mensimulasikan dampak perubahan draft aturan Status Usia tanpa menulis ke database.
 */
export async function POST(request: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const body = await request.json();
    const parsed = previewStatusUsiaSchema.parse(body);
    const rules = hydrateAturanFromInput(parsed.aturan);

    const preview = await previewDampakAturanStatusUsia(rules, {
      rw: parsed.rw,
      rt: parsed.rt,
      domisili: parsed.domisili,
    });

    return NextResponse.json(
      {
        success: true,
        data: preview,
      },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.errors[0]?.message ?? "Validasi draft Status Usia gagal.",
          errors: error.errors.map((e) => e.message),
        },
        {
          status: 400,
          headers: { "Cache-Control": "no-store, max-age=0" },
        },
      );
    }

    if (error instanceof AturanStatusUsiaValidationError) {
      return NextResponse.json(
        {
          success: false,
          error: error.message,
          errors: error.errors,
        },
        {
          status: 400,
          headers: { "Cache-Control": "no-store, max-age=0" },
        },
      );
    }

    console.error(
      "[POST /api/bidan/master-warga/status-usia/preview] Error:",
      error,
    );
    return NextResponse.json(
      {
        success: false,
        error: "Gagal menghitung pratinjau dampak Status Usia.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  }
}
