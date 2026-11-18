import { NextResponse } from "next/server";
import { validasiAksiSkriningK3 } from "@/server/skrining";
import { requireClusterDesk } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * §13.1, §13.2, §15.1, §15.2 — Endpoint Live Validasi Aksi Skrining & Kewajiban Tahunan Kluster 3
 *
 * Mengembalikan validasi apakah warga memiliki kewajiban skrining tahunan belum tuntas,
 * serta apakah antrean warga saat ini berstatus Dipanggil atau Sedang Diperiksa.
 */
export async function GET(request: Request) {
  const authorization = await requireClusterDesk("KLUSTER_3");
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

  const wargaId = parseInt(wargaIdParam, 10);
  const riwayatPendaftaranId = rpIdParam ? parseInt(rpIdParam, 10) : undefined;

  if (isNaN(wargaId)) {
    return NextResponse.json({ message: "ID warga tidak valid." }, { status: 400 });
  }

  try {
    const data = await validasiAksiSkriningK3(wargaId, riwayatPendaftaranId);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Error validating screening action Kluster 3:", error);
    return NextResponse.json(
      { message: "Gagal memvalidasi aksi skrining Kluster 3." },
      { status: 500 }
    );
  }
}
