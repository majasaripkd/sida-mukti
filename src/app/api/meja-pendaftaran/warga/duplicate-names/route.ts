import { NextRequest, NextResponse } from "next/server";
import { getWargaByExactName } from "@/server/warga";
import { requireRegistrationDesk } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * Route Handler GET /api/meja-pendaftaran/warga/duplicate-names
 *
 * Mengambil seluruh warga yang memiliki nama identik (§3.3 Penanganan Nama Duplikat)
 * untuk ditampilkan pada pop-up Daftar Pilihan Hasil Pencarian Ganda.
 * Dilindungi otorisasi sesi resmi Meja Pendaftaran.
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
    const nama = searchParams.get("nama")?.trim();

    if (!nama) {
      return NextResponse.json(
        { success: true, count: 0, data: [] },
        { headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    const citizens = await getWargaByExactName(nama);

    return NextResponse.json(
      {
        success: true,
        count: citizens.length,
        data: citizens,
      },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    console.error("Error checking duplicate names for Meja Pendaftaran:", error);
    return NextResponse.json(
      { success: false, error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
