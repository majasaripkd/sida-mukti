import { NextResponse } from "next/server";
import { validasiAksiSkriningK2 } from "@/server/skrining";
import { requireClusterDesk } from "@/app/api/_authorization";
import { parseStrictPositiveInt } from "@/lib/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * §2.8 & §7.1 — Endpoint Live Validasi Aksi Skrining & Kewajiban Tahunan Kluster 2
 *
 * Mengembalikan validasi apakah warga memiliki kewajiban skrining tahunan belum tuntas,
 * serta apakah antrean warga saat ini berstatus Dipanggil atau Sedang Diperiksa.
 */
export async function GET(request: Request) {
  const authorization = await requireClusterDesk("KLUSTER_2");
  if (authorization instanceof NextResponse) return authorization;

  const { searchParams } = new URL(request.url);
  const wargaIdParam = searchParams.get("warga_id");
  const rpIdParam = searchParams.get("riwayat_pendaftaran_id");

  if (!wargaIdParam) {
    return NextResponse.json(
      { message: "Parameter warga_id wajib disertakan." },
      { status: 400 }
    );
  }

  const wargaId = parseStrictPositiveInt(wargaIdParam);
  if (wargaId === null) {
    return NextResponse.json(
      { message: "ID warga tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }

  let riwayatPendaftaranId: number | undefined = undefined;
  if (rpIdParam !== null && rpIdParam.trim() !== "") {
    const parsedRpId = parseStrictPositiveInt(rpIdParam);
    if (parsedRpId === null) {
      return NextResponse.json(
        { message: "Parameter riwayat_pendaftaran_id tidak valid." },
        { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }
    riwayatPendaftaranId = parsedRpId;
  }

  try {
    const data = await validasiAksiSkriningK2(wargaId, riwayatPendaftaranId);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Error validating screening action:", error);
    return NextResponse.json(
      { message: "Gagal memvalidasi aksi skrining." },
      { status: 500 }
    );
  }
}
