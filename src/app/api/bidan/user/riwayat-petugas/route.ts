import { NextResponse } from "next/server";

import { requireBidanModule } from "@/app/api/_authorization";
import { getRiwayatPetugas } from "@/server/riwayat-petugas";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  const { searchParams } = new URL(request.url);
  const startDate = searchParams.get("startDate") ?? undefined;
  const endDate = searchParams.get("endDate") ?? undefined;
  const peran = searchParams.get("peran") ?? undefined;
  const q = searchParams.get("q") ?? undefined;
  const jenisAksi = searchParams.get("jenisAksi") ?? undefined;
  const kategori = searchParams.get("kategori") ?? undefined;
  const rw = searchParams.get("rw") ?? undefined;
  const form = searchParams.get("form") ?? undefined;
  const statusKader = searchParams.get("statusKader") ?? undefined;
  const includeBidan = searchParams.get("includeBidan") ?? undefined;
  const petugasKey = searchParams.get("petugas") ?? undefined;
  const sort = searchParams.get("sort") ?? undefined;
  const dir = searchParams.get("dir") ?? undefined;
  const limitParam = searchParams.get("limit");
  const offsetParam = searchParams.get("offset");

  const rawLimit = limitParam ? Number.parseInt(limitParam, 10) : 20;
  const rawOffset = offsetParam ? Number.parseInt(offsetParam, 10) : 0;
  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 20;
  const offset = Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : 0;

  try {
    const result = await getRiwayatPetugas({
      startDate,
      endDate,
      peran,
      q,
      jenisAksi,
      kategori,
      rw,
      form,
      statusKader,
      includeBidan,
      petugasKey,
      sort,
      dir,
      limit,
      offset,
    });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("[GET /api/bidan/user/riwayat-petugas] Error:", error);
    return NextResponse.json(
      { message: "Gagal memuat data riwayat petugas kader." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
