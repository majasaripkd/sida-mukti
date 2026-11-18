import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireAuthenticatedModule } from "@/app/api/_authorization";
import { getLayananKesehatanList, updateLayananKesehatan } from "@/server/layanan";
import { updateLayananKesehatanSchema } from "@/lib/validations/schema";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * Route Handler GET /api/bidan/layanan/kesehatan
 * Mengambil daftar 4 fokus layanan kesehatan canonical.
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
 * Route Handler PUT /api/bidan/layanan/kesehatan
 * Memperbarui teks judul dan isi deskripsi layanan kesehatan (§2.4, §2.5, §2.6).
 */
export async function PUT(request: NextRequest) {
  // Autentikasi Modul Bidan
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  if (authorization.module !== "Bidan") {
    return NextResponse.json(
      { success: false, code: "FORBIDDEN", error: "Hanya modul Bidan yang berhak mengedit layanan kesehatan." },
      { status: 403 },
    );
  }

  try {
    const body = await request.json();
    const id = Number(body?.id);

    if (!id || isNaN(id) || id <= 0) {
      return NextResponse.json(
        { success: false, error: "ID layanan kesehatan wajib disertakan dan berupa angka positif." },
        { status: 400 },
      );
    }

    // Validasi Zod terpusat pada backend (§2.5, §2.6, _Global/02.md §16.6)
    const validationResult = updateLayananKesehatanSchema.safeParse({
      judul_layanan: body?.judul_layanan,
      deskripsi_layanan: body?.deskripsi_layanan,
    });

    if (!validationResult.success) {
      const fieldErrors = validationResult.error.flatten().fieldErrors;
      const firstError =
        fieldErrors.judul_layanan?.[0] ??
        fieldErrors.deskripsi_layanan?.[0] ??
        "Input tidak valid.";

      return NextResponse.json(
        {
          success: false,
          error: firstError,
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
        { success: false, error: error.errors[0]?.message ?? "Validasi gagal" },
        { status: 400 },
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
