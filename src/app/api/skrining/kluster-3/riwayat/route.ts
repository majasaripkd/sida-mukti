import { NextResponse } from "next/server";
import { getRiwayatSkriningK3, updateHasilSkriningK3, type RiwayatSkriningK3Filter } from "@/server/skrining";
import { requireClusterDesk } from "@/app/api/_authorization";
import {
  PetugasAktifRequiredError,
  requirePetugasAktifForWrite,
} from "@/server/petugas-aktif";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const authorization = await requireClusterDesk("KLUSTER_3");
  if (authorization instanceof NextResponse) return authorization;

  const { searchParams } = new URL(request.url);
  const tabParam = searchParams.get("tab");
  const tab = tabParam === "arsip-k3" ? "arsip-k3" : "riwayat-hari-ini";
  const search = searchParams.get("search") ?? undefined;
  const sasaran = searchParams.get("sasaran") ?? undefined;
  const rw = searchParams.get("rw") ?? undefined;
  const rt = searchParams.get("rt") ?? undefined;
  const tanggalSelesai = searchParams.get("tanggal_selesai") ?? undefined;
  const periode = (searchParams.get("periode") as RiwayatSkriningK3Filter["periode"]) ?? undefined;
  const sort = (searchParams.get("sort") as RiwayatSkriningK3Filter["sort"]) ?? undefined;
  const limitParam = searchParams.get("limit");
  const pageParam = searchParams.get("page");

  const limit = limitParam ? parseInt(limitParam, 10) : 16;
  const page = pageParam ? parseInt(pageParam, 10) : 1;

  try {
    const data = await getRiwayatSkriningK3({
      tab,
      search,
      sasaran,
      rw,
      rt,
      tanggalSelesai,
      periode,
      sort,
      limit,
      page,
    });

    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Error fetching Kluster 3 history:", error);
    return NextResponse.json(
      { message: "Gagal memuat data riwayat skrining Kluster 3." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const authorization = await requireClusterDesk("KLUSTER_3");
  if (authorization instanceof NextResponse) return authorization;

  try {
    const body = await request.json();
    const { hasilSkriningId, updatedFields } = body;

    if (!hasilSkriningId || typeof hasilSkriningId !== "number") {
      return NextResponse.json(
        { message: "Parameter hasilSkriningId wajib diisi." },
        { status: 400 }
      );
    }

    const petugas = await requirePetugasAktifForWrite("Meja Kluster 3");

    const result = await updateHasilSkriningK3(
      hasilSkriningId,
      updatedFields ?? {},
      petugas.namaSnapshot,
      "Meja Kluster 3",
      { pengeditKaderId: petugas.kaderId },
    );

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof PetugasAktifRequiredError) {
      return NextResponse.json(
        { code: error.code, message: error.message },
        { status: 409 },
      );
    }
    console.error("Error updating Kluster 3 screening result:", error);
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Gagal memperbarui hasil skrining." },
      { status: 500 }
    );
  }
}
