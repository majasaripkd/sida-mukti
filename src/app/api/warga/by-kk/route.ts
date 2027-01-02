import { NextRequest, NextResponse } from "next/server";
import { requireAllowedModules } from "@/app/api/_authorization";
import { checkRateLimit, getClientRateLimitKey } from "@/lib/rate-limit";
import { getAnggotaKeluargaByNoKk, hitungAutoFillRelasiKeluarga } from "@/server/warga";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

/**
 * Route Handler GET /api/warga/by-kk
 *
 * Mengambil daftar anggota keluarga aktif berdasarkan parameter no_kk (16 digit)
 * untuk mendukung fitur Smart Pre-fill (Nama Ayah, Nama Ibu, Nama Pasangan).
 * Memerlukan otentikasi modul aktif (§_authorization).
 */
export async function GET(request: NextRequest) {
  const authorization = await requireAllowedModules([
    "Bidan",
    "Meja Pendaftaran",
  ]);
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  const rateLimit = checkRateLimit(
    `${authorization.module}:${getClientRateLimitKey(request.headers)}`,
    { namespace: "warga-by-kk", limit: 60, windowMs: 60_000 },
  );
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: "Terlalu banyak permintaan. Silakan tunggu sebentar.",
        data: [],
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rateLimit.retryAfterSec),
        },
      },
    );
  }

  try {

    const searchParams = request.nextUrl.searchParams;
    const noKk = searchParams.get("no_kk");
    const statusKeluarga = searchParams.get("status_keluarga");
    const jenisKelamin = searchParams.get("jenis_kelamin");

    if (!noKk || noKk.trim().length !== 16 || !/^\d{16}$/.test(noKk.trim())) {
      return NextResponse.json(
        {
          success: false,
          error: "Nomor KK harus berjumlah tepat 16 digit angka.",
          data: [],
        },
        { status: 400 },
      );
    }

    const anggotaKeluarga = await getAnggotaKeluargaByNoKk(noKk.trim());
    const prefill = statusKeluarga
      ? hitungAutoFillRelasiKeluarga(anggotaKeluarga, statusKeluarga, jenisKelamin)
      : undefined;

    return NextResponse.json(
      {
        success: true,
        data: anggotaKeluarga,
        ...(prefill ? { prefill } : {}),
      },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    console.error("Error looking up family members by no_kk:", error);
    return NextResponse.json(
      { success: false, error: "Terjadi gangguan sementara.", data: [] },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

