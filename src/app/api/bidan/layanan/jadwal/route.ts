import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireAuthenticatedModule } from "@/app/api/_authorization";
import {
  getJadwalPosyanduList,
  createJadwalPosyandu,
  updateJadwalPosyandu,
  deleteJadwalPosyandu,
} from "@/server/jadwal";
import { getNamaBidanAktif } from "@/server/pdf";
import {
  createJadwalPosyanduSchema,
  updateJadwalPosyanduSchema,
} from "@/lib/validations/schema";
import { WilayahValidationError } from "@/server/wilayah";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * Route Handler GET /api/bidan/layanan/jadwal
 * Mengambil daftar seluruh jadwal posyandu aktif (otomatis membersihkan jadwal kedaluwarsa).
 */
export async function GET() {
  try {
    const data = await getJadwalPosyanduList();
    const namaBidan = await getNamaBidanAktif().catch(() => "Bidan Desa Sida Mukti");
    return NextResponse.json(
      { success: true, data, namaBidan },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      }
    );
  } catch (error) {
    console.error("Error fetching jadwal posyandu:", error);
    return NextResponse.json(
      { success: false, error: "Gagal memuat jadwal posyandu." },
      { status: 500 }
    );
  }
}

/**
 * Route Handler POST /api/bidan/layanan/jadwal
 * Menambah satu jadwal posyandu baru (§3.3, §3.4, §3.6, §3.9).
 */
export async function POST(request: NextRequest) {
  // Autentikasi Modul Bidan
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  if (authorization.module !== "Bidan") {
    return NextResponse.json(
      {
        success: false,
        code: "FORBIDDEN",
        error: "Hanya modul Bidan yang berhak menambah jadwal posyandu.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();

    // Validasi Zod Backend Enforcement
    const validationResult = createJadwalPosyanduSchema.safeParse({
      tanggal: body?.tanggal,
      jam_buka: body?.jam_buka,
      jam_tutup: body?.jam_tutup,
      rw: body?.rw,
    });

    if (!validationResult.success) {
      const fieldErrors = validationResult.error.flatten().fieldErrors;
      const firstError =
        fieldErrors.tanggal?.[0] ??
        fieldErrors.jam_buka?.[0] ??
        fieldErrors.jam_tutup?.[0] ??
        fieldErrors.rw?.[0] ??
        "Input jadwal posyandu tidak valid.";

      return NextResponse.json(
        {
          success: false,
          error: firstError,
          fieldErrors,
        },
        { status: 400 }
      );
    }

    const created = await createJadwalPosyandu(validationResult.data);

    return NextResponse.json(
      {
        success: true,
        data: created,
        message: "Jadwal posyandu berhasil ditambahkan dan disinkronkan.",
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store, max-age=0" },
      }
    );
  } catch (error) {
    if (error instanceof ZodError || error instanceof WilayahValidationError) {
      return NextResponse.json(
        {
          success: false,
          error:
            error instanceof ZodError
              ? (error.errors[0]?.message ?? "Validasi gagal.")
              : error.message,
        },
        { status: 400 }
      );
    }

    console.error("Error creating jadwal posyandu:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Gagal menambahkan jadwal posyandu.",
      },
      { status: 500 }
    );
  }
}

/**
 * Route Handler PUT /api/bidan/layanan/jadwal
 * Memperbarui jadwal posyandu yang ada (§3.4, §3.6, §3.9).
 */
export async function PUT(request: NextRequest) {
  // Autentikasi Modul Bidan
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  if (authorization.module !== "Bidan") {
    return NextResponse.json(
      {
        success: false,
        code: "FORBIDDEN",
        error: "Hanya modul Bidan yang berhak mengubah jadwal posyandu.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const id = Number(body?.id);

    if (!id || isNaN(id) || id <= 0) {
      return NextResponse.json(
        { success: false, error: "ID jadwal posyandu tidak valid." },
        { status: 400 }
      );
    }

    // Validasi Zod Backend Enforcement
    const validationResult = updateJadwalPosyanduSchema.safeParse({
      id,
      tanggal: body?.tanggal,
      jam_buka: body?.jam_buka,
      jam_tutup: body?.jam_tutup,
      rw: body?.rw,
    });

    if (!validationResult.success) {
      const fieldErrors = validationResult.error.flatten().fieldErrors;
      const firstError =
        fieldErrors.tanggal?.[0] ??
        fieldErrors.jam_buka?.[0] ??
        fieldErrors.jam_tutup?.[0] ??
        fieldErrors.rw?.[0] ??
        "Input jadwal posyandu tidak valid.";

      return NextResponse.json(
        {
          success: false,
          error: firstError,
          fieldErrors,
        },
        { status: 400 }
      );
    }

    const { id: validatedId, ...dataToUpdate } = validationResult.data;
    const updated = await updateJadwalPosyandu(validatedId, dataToUpdate);

    return NextResponse.json(
      {
        success: true,
        data: updated,
        message: "Jadwal posyandu berhasil diperbarui.",
      },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      }
    );
  } catch (error) {
    if (error instanceof ZodError || error instanceof WilayahValidationError) {
      return NextResponse.json(
        {
          success: false,
          error:
            error instanceof ZodError
              ? (error.errors[0]?.message ?? "Validasi gagal.")
              : error.message,
        },
        { status: 400 }
      );
    }

    console.error("Error updating jadwal posyandu:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Gagal memperbarui jadwal posyandu.",
      },
      { status: 500 }
    );
  }
}

/**
 * Route Handler DELETE /api/bidan/layanan/jadwal
 * Menghapus jadwal posyandu (§3.2).
 */
export async function DELETE(request: NextRequest) {
  // Autentikasi Modul Bidan
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  if (authorization.module !== "Bidan") {
    return NextResponse.json(
      {
        success: false,
        code: "FORBIDDEN",
        error: "Hanya modul Bidan yang berhak menghapus jadwal posyandu.",
      },
      { status: 403 }
    );
  }

  try {
    let id: number | null = null;
    const url = new URL(request.url);
    const idParam = url.searchParams.get("id");

    if (idParam) {
      id = Number(idParam);
    } else {
      const body = await request.json().catch(() => null);
      if (body?.id) {
        id = Number(body.id);
      }
    }

    if (!id || isNaN(id) || id <= 0) {
      return NextResponse.json(
        { success: false, error: "ID jadwal posyandu wajib disertakan dan berupa angka positif." },
        { status: 400 }
      );
    }

    const deleted = await deleteJadwalPosyandu(id);

    return NextResponse.json(
      {
        success: true,
        data: deleted,
        message: "Jadwal posyandu berhasil dihapus.",
      },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      }
    );
  } catch (error) {
    console.error("Error deleting jadwal posyandu:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Gagal menghapus jadwal posyandu.",
      },
      { status: 500 }
    );
  }
}
