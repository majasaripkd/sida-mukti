import { NextResponse } from "next/server";
import { getRiwayatKunjunganPerForm } from "@/server/skrining";
import { requireAuthenticatedModule } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(
  request: Request,
  context: { params: Promise<{ wargaId: string }> }
) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) return authorization;

  const { wargaId: wargaIdStr } = await context.params;
  const wargaId = parseInt(wargaIdStr, 10);
  if (isNaN(wargaId)) {
    return NextResponse.json({ message: "ID warga tidak valid." }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const kategoriForm = searchParams.get("kategori_form");
  if (!kategoriForm) {
    return NextResponse.json(
      { message: "Parameter kategori_form wajib disertakan." },
      { status: 400 }
    );
  }

  try {
    const data = await getRiwayatKunjunganPerForm(wargaId, kategoriForm);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Error fetching form visit history:", error);
    return NextResponse.json(
      { message: "Gagal memuat riwayat kunjungan form." },
      { status: 500 }
    );
  }
}
