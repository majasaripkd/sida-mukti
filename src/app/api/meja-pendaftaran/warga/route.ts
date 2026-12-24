import { NextRequest, NextResponse } from "next/server";
import {
  listWargaPaginated,
  createWarga,
  checkNikUniqueness,
  getWargaById,
} from "@/server/warga";
import { createWargaMejaPendaftaranSchema } from "@/lib/validations/schema";
import { requireRegistrationDesk } from "@/app/api/_authorization";
import { ZodError } from "zod";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * Route Handler GET /api/meja-pendaftaran/warga
 *
 * Mendukung:
 * - Card View Infinite Scroll (§2.2, _Global/03.md §13.1)
 * - Partial Search pada Nama, NIK, atau No. KK (§3.1, _Global/03.md §6.1)
 * - Debounced querying dari client (§3.2, _Global/03.md §6.2)
 * - Proteksi otorisasi sesi resmi Meja Pendaftaran
 */
export async function GET(request: NextRequest) {
  try {
    const authorization = await requireRegistrationDesk();
    if (authorization instanceof NextResponse) return authorization;
  } catch {
    return NextResponse.json({ code: "UNAUTHENTICATED" }, { status: 401 });
  }

  try {
    const searchParams = request.nextUrl.searchParams;
    const idParam = searchParams.get("id");
    if (idParam !== null) {
      const wargaId = Number(idParam);
      if (!Number.isSafeInteger(wargaId) || wargaId <= 0) {
        return NextResponse.json(
          { success: false, error: "ID warga tidak valid." },
          { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
        );
      }

      try {
        const warga = await getWargaById(wargaId);
        return NextResponse.json(
          { success: true, data: warga },
          { headers: { "Cache-Control": "no-store, max-age=0" } },
        );
      } catch {
        return NextResponse.json(
          { success: false, error: "Data warga tidak ditemukan." },
          { status: 404, headers: { "Cache-Control": "no-store, max-age=0" } },
        );
      }
    }

    const q = searchParams.get("q") || undefined;
    const offset = parseInt(searchParams.get("offset") || "0", 10);
    const limit = parseInt(searchParams.get("limit") || "16", 10);

    const result = await listWargaPaginated({
      query: q,
      sort: "a-z",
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
    console.error("Error listing warga for Meja Pendaftaran:", error);
    return NextResponse.json(
      { success: false, error: "Internal Server Error" },
      { status: 500 },
    );
  }
}

/**
 * Route Handler POST /api/meja-pendaftaran/warga
 *
 * Source:
 * - _Spesifik/Pendaftaran_Pendaftaran.md:
 *   - §4. Penambahan Warga Baru (§4.1–§4.5)
 *   - §5. Post-Processing Setelah Warga Baru Berhasil Disimpan (§5.1, §5.2)
 * - _Global/01.md: §2.5, §20.1, §24.1
 * - _Global/02.md: §1.2 - §1.19, §5.1 - §5.5, §16.6
 * - Proteksi otorisasi sesi resmi Meja Pendaftaran
 */
export async function POST(request: NextRequest) {
  try {
    const authorization = await requireRegistrationDesk();
    if (authorization instanceof NextResponse) return authorization;
  } catch {
    return NextResponse.json({ code: "UNAUTHENTICATED" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const validated = createWargaMejaPendaftaranSchema.parse(body);

    if (!validated.is_bayi_tanpa_nik && validated.nik) {
      const uniqueness = await checkNikUniqueness(validated.nik);
      if (!uniqueness.isUnique) {
        return NextResponse.json(
          { success: false, error: "NIK sudah terdaftar." },
          { status: 400 },
        );
      }
    }

    const result = await createWarga({
      ...validated,
      sumber: "MEJA_PENDAFTARAN",
    });

    return NextResponse.json(
      { success: true, data: result },
      { status: 201 },
    );
  } catch (error) {
    console.error("Error creating warga for Meja Pendaftaran:", error);
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.errors[0]?.message ?? "Validasi data warga gagal.",
          errors: error.errors,
        },
        { status: 400 },
      );
    }
    if (error instanceof Error) {
      const status = error.message === "NIK sudah terdaftar." ? 400 : 500;
      return NextResponse.json(
        { success: false, error: error.message },
        { status },
      );
    }
    return NextResponse.json(
      { success: false, error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
