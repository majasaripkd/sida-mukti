import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireBidanModule } from "@/app/api/_authorization";
import {
  createWilayahSchema,
  deleteWilayahSchema,
  updateWilayahSchema,
} from "@/lib/validations/wilayah";
import {
  WilayahConflictError,
  WilayahNotFoundError,
  WilayahTableNotReadyError,
  WilayahValidationError,
  createWilayahItem,
  deleteWilayahItem,
  getWilayahManagementOverview,
  updateWilayahItem,
} from "@/server/wilayah";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

function handleWilayahError(error: unknown, fallbackMsg: string): NextResponse {
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        success: false,
        error: error.errors[0]?.message ?? "Data wilayah tidak valid.",
        errors: error.errors.map((e) => e.message),
      },
      { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
  if (
    error instanceof WilayahValidationError ||
    error instanceof WilayahConflictError ||
    error instanceof WilayahNotFoundError ||
    error instanceof WilayahTableNotReadyError
  ) {
    return NextResponse.json(
      { success: false, error: error.message },
      {
        status: error.statusCode,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  }
  console.error("[/api/bidan/master-warga/wilayah] Error:", error);
  return NextResponse.json(
    { success: false, error: fallbackMsg },
    { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}

/**
 * GET /api/bidan/master-warga/wilayah
 * Khusus Bidan: daftar lengkap RW/RT beserta jumlah referensi lintas 6 tabel dan audit log.
 */
export async function GET() {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const overview = await getWilayahManagementOverview();
    return NextResponse.json(
      { success: true, data: overview },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return handleWilayahError(error, "Gagal memuat data pengelolaan wilayah RT/RW.");
  }
}

/**
 * POST /api/bidan/master-warga/wilayah
 * Khusus Bidan: menambah RW baru (beserta RT awal opsional) atau RT baru di bawah RW tertentu.
 */
export async function POST(request: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const body = await request.json();
    const parsed = createWilayahSchema.parse(body);
    const result = await createWilayahItem(parsed, {
      actorModule: authorization.module,
    });
    return NextResponse.json(
      { success: true, data: result },
      { status: 201, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return handleWilayahError(error, "Gagal menambahkan wilayah RT/RW.");
  }
}

/**
 * PATCH /api/bidan/master-warga/wilayah
 * Khusus Bidan: aktifkan/nonaktifkan RW/RT, ubah label RW, atau pindahkan warga massal (reassign).
 */
export async function PATCH(request: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const body = await request.json();
    const parsed = updateWilayahSchema.parse(body);
    const result = await updateWilayahItem(parsed, {
      actorModule: authorization.module,
    });
    return NextResponse.json(
      { success: true, data: result },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return handleWilayahError(error, "Gagal memperbarui wilayah RT/RW.");
  }
}

/**
 * DELETE /api/bidan/master-warga/wilayah
 * Khusus Bidan: hapus aman RT/RW (hard-delete hanya bila 0 referensi di seluruh 6 tabel;
 * selain itu otomatis soft-delete `is_active = false`).
 */
export async function DELETE(request: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const body = await request.json();
    const parsed = deleteWilayahSchema.parse(body);
    const result = await deleteWilayahItem(parsed, {
      actorModule: authorization.module,
    });
    return NextResponse.json(
      { success: true, data: result },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return handleWilayahError(error, "Gagal menghapus atau menonaktifkan wilayah RT/RW.");
  }
}
