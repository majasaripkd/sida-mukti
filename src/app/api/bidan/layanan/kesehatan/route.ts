import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireAuthenticatedModule } from "@/app/api/_authorization";
import {
  getLayananKesehatanList,
  createLayananKesehatan,
  updateLayananKesehatan,
  deleteLayananKesehatan,
  LayananLimitError,
  LayananNotFoundError,
} from "@/server/layanan";
import {
  createLayananKesehatanSchema,
  updateLayananKesehatanSchema,
} from "@/lib/validations/schema";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

function extractFirstValidationError(fieldErrors: Record<string, string[] | undefined>): string {
  return (
    fieldErrors.judul_layanan?.[0] ??
    fieldErrors.deskripsi_layanan?.[0] ??
    fieldErrors.label_fokus?.[0] ??
    fieldErrors.ikon_key?.[0] ??
    "Input tidak valid."
  );
}

/**
 * Route Handler GET /api/bidan/layanan/kesehatan
 * Mengambil seluruh daftar layanan kesehatan (dinamis, boleh kosong).
 */
export async function GET() {
  try {
    const data = await getLayananKesehatanList();

    return NextResponse.json(
      { success: true, data },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    console.error("Error fetching layanan kesehatan:", error);
    return NextResponse.json(
      { success: false, error: "Internal Server Error" },
      { status: 500 },
    );
  }
}

/**
 * Route Handler POST /api/bidan/layanan/kesehatan
 * Menambahkan layanan kesehatan dinamis baru (khusus modul Bidan).
 */
export async function POST(request: NextRequest) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  if (authorization.module !== "Bidan") {
    return NextResponse.json(
      {
        success: false,
        code: "FORBIDDEN",
        error: "Hanya modul Bidan yang berhak menambah layanan kesehatan.",
      },
      { status: 403 },
    );
  }

  try {
    const body = await request.json();

    const validationResult = createLayananKesehatanSchema.safeParse({
      judul_layanan: body?.judul_layanan,
      deskripsi_layanan: body?.deskripsi_layanan,
      label_fokus: body?.label_fokus,
      ikon_key: body?.ikon_key,
    });

    if (!validationResult.success) {
      const fieldErrors = validationResult.error.flatten().fieldErrors;
      return NextResponse.json(
        {
          success: false,
          error: extractFirstValidationError(fieldErrors),
          fieldErrors,
        },
        { status: 400 },
      );
    }

    const created = await createLayananKesehatan(validationResult.data);

    return NextResponse.json(
      {
        success: true,
        data: created,
        message: "Layanan kesehatan berhasil ditambahkan.",
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { success: false, error: error.errors[0]?.message ?? "Validasi gagal." },
        { status: 400 },
      );
    }
    if (error instanceof LayananLimitError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 400 },
      );
    }
    console.error("Error creating layanan kesehatan:", error);
    return NextResponse.json(
      { success: false, error: "Gagal menambahkan layanan kesehatan." },
      { status: 500 },
    );
  }
}

/**
 * Route Handler PUT /api/bidan/layanan/kesehatan
 * Memperbarui layanan kesehatan (khusus modul Bidan).
 */
export async function PUT(request: NextRequest) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  if (authorization.module !== "Bidan") {
    return NextResponse.json(
      {
        success: false,
        code: "FORBIDDEN",
        error: "Hanya modul Bidan yang berhak mengedit layanan kesehatan.",
      },
      { status: 403 },
    );
  }

  try {
    const body = await request.json();
    const id = Number(body?.id);

    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json(
        {
          success: false,
          error: "ID layanan kesehatan wajib disertakan dan berupa angka positif.",
        },
        { status: 400 },
      );
    }

    const validationResult = updateLayananKesehatanSchema.safeParse({
      judul_layanan: body?.judul_layanan,
      deskripsi_layanan: body?.deskripsi_layanan,
      label_fokus: body?.label_fokus,
      ikon_key: body?.ikon_key,
    });

    if (!validationResult.success) {
      const fieldErrors = validationResult.error.flatten().fieldErrors;
      return NextResponse.json(
        {
          success: false,
          error: extractFirstValidationError(fieldErrors),
          fieldErrors,
        },
        { status: 400 },
      );
    }

    const updated = await updateLayananKesehatan(id, validationResult.data);

    return NextResponse.json(
      {
        success: true,
        data: updated,
        message: "Halaman landing page diperbarui.",
      },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { success: false, error: error.errors[0]?.message ?? "Validasi gagal." },
        { status: 400 },
      );
    }
    if (error instanceof LayananNotFoundError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 404 },
      );
    }

    console.error("Error updating layanan kesehatan:", error);
    const message = error instanceof Error ? error.message : "Internal Server Error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    );
  }
}

/**
 * Route Handler DELETE /api/bidan/layanan/kesehatan
 * Menghapus layanan kesehatan berdasarkan ID (query ?id=... atau JSON body { id }).
 */
export async function DELETE(request: NextRequest) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  if (authorization.module !== "Bidan") {
    return NextResponse.json(
      {
        success: false,
        code: "FORBIDDEN",
        error: "Hanya modul Bidan yang berhak menghapus layanan kesehatan.",
      },
      { status: 403 },
    );
  }

  try {
    const idParam = request.nextUrl.searchParams.get("id");
    let rawId: unknown = idParam;

    if (!rawId) {
      try {
        const body = await request.json();
        rawId = body?.id;
      } catch {
        rawId = null;
      }
    }

    const id = Number(rawId);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json(
        {
          success: false,
          error: "ID layanan kesehatan wajib disertakan dan berupa angka positif.",
        },
        { status: 400 },
      );
    }

    const deleted = await deleteLayananKesehatan(id);

    return NextResponse.json(
      {
        success: true,
        data: deleted,
        message: "Layanan kesehatan berhasil dihapus.",
      },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    if (error instanceof LayananNotFoundError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 404 },
      );
    }
    console.error("Error deleting layanan kesehatan:", error);
    return NextResponse.json(
      { success: false, error: "Gagal menghapus layanan kesehatan." },
      { status: 500 },
    );
  }
}
