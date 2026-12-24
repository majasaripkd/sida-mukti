import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireBidanModule } from "@/app/api/_authorization";
import {
  hydrateAturanFromInput,
  updateStatusUsiaSchema,
} from "@/lib/validations/status-usia";
import {
  AturanStatusUsiaCrossFormConfirmationError,
  AturanStatusUsiaLockedError,
  AturanStatusUsiaValidationError,
  getStatusUsiaOverview,
  simpanAturanStatusUsia,
} from "@/server/status-usia";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * Route Handler GET /api/bidan/master-warga/status-usia
 * Mengambil konfigurasi 7 aturan Status Usia aktif, status kunci antrean hari ini,
 * jumlah warga aktif saat ini per kategori, dan riwayat perubahan terakhir.
 */
export async function GET() {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const overview = await getStatusUsiaOverview();
    return NextResponse.json(
      {
        success: true,
        data: overview,
      },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    console.error("[GET /api/bidan/master-warga/status-usia] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Gagal memuat pengaturan Status Usia.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  }
}

/**
 * Route Handler PUT /api/bidan/master-warga/status-usia
 * Menyimpan perubahan aturan Status Usia Tahap 1 secara atomik.
 * Terproteksi requireBidanModule, validasi Zod berantai, dan kunci antrean aktif server-side.
 */
export async function PUT(request: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const body = await request.json();
    const parsed = updateStatusUsiaSchema.parse(body);
    const rules = hydrateAturanFromInput(parsed.aturan);

    const result = await simpanAturanStatusUsia(rules, {
      actorModule: authorization.module,
      konfirmasiLintasForm: parsed.konfirmasi_lintas_form,
      requireCrossFormConfirmation: true,
    });

    return NextResponse.json(
      {
        success: true,
        data: result,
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
          error: error.errors[0]?.message ?? "Validasi aturan Status Usia gagal.",
          errors: error.errors.map((e) => e.message),
        },
        {
          status: 400,
          headers: { "Cache-Control": "no-store, max-age=0" },
        },
      );
    }

    if (error instanceof AturanStatusUsiaCrossFormConfirmationError) {
      return NextResponse.json(
        {
          success: false,
          code: "CROSS_FORM_CONFIRMATION_REQUIRED",
          error: error.message,
          dampak_lintas_form: error.dampakLintasForm,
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

    if (error instanceof AturanStatusUsiaLockedError) {
      return NextResponse.json(
        {
          success: false,
          code: "QUEUE_ACTIVE_LOCK",
          error: error.message,
          jumlah_antrean_aktif: error.jumlahAntreanAktif,
        },
        {
          status: 409,
          headers: { "Cache-Control": "no-store, max-age=0" },
        },
      );
    }

    const message = error instanceof Error ? error.message : String(error);
    if (
      message.includes("does not exist") ||
      (error && typeof error === "object" && (error as { code?: string }).code === "P2021")
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Tabel aturan Status Usia belum tersedia di database. Jalankan migrasi SQL aditif terlebih dahulu.",
        },
        {
          status: 503,
          headers: { "Cache-Control": "no-store, max-age=0" },
        },
      );
    }

    console.error("[PUT /api/bidan/master-warga/status-usia] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Gagal menyimpan perubahan aturan Status Usia.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  }
}
