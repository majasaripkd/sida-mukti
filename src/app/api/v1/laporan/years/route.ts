import { NextRequest, NextResponse } from "next/server";
import { getTahunTersediaLaporan, type KategoriLaporan } from "@/server/laporan";
import { requireAllowedModules } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const authorization = await requireAllowedModules([
    "Bidan",
    "Meja Kluster 2",
    "Meja Kluster 3",
  ]);
  if (authorization instanceof NextResponse) return authorization;

  const { searchParams } = request.nextUrl;
  const kategoriRaw = searchParams.get("kategori");
  let kategori: KategoriLaporan | undefined = undefined;

  if (kategoriRaw !== null && kategoriRaw !== "") {
    if (kategoriRaw !== "K2" && kategoriRaw !== "K3") {
      return NextResponse.json(
        { error: "Parameter 'kategori' harus bernilai 'K2' atau 'K3'." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    kategori = kategoriRaw;
  }

  if (authorization.module === "Meja Kluster 2") {
    if (kategori === "K3") {
      return NextResponse.json(
        { code: "FORBIDDEN", error: "Akses ditolak." },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }
    kategori = "K2";
  } else if (authorization.module === "Meja Kluster 3") {
    if (kategori === "K2") {
      return NextResponse.json(
        { code: "FORBIDDEN", error: "Akses ditolak." },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }
    kategori = "K3";
  }

  try {
    const result = await getTahunTersediaLaporan({ kategori });
    return NextResponse.json(result, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error: unknown) {
    console.error("[GET /api/v1/laporan/years] Error:", error);
    const fallbackYear = Number(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
      }).format(new Date()),
    );
    return NextResponse.json(
      {
        years: [fallbackYear],
        currentYear: fallbackYear,
        earliestYear: fallbackYear,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  }
}
