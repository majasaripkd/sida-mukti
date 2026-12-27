import { NextResponse } from "next/server";
import { getDaftarKewajibanTahunanK3 } from "@/server/skrining";
import { requireClusterDesk } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const authorization = await requireClusterDesk("KLUSTER_3");
  if (authorization instanceof NextResponse) return authorization;

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") ?? undefined;
  const sasaran = searchParams.get("sasaran") ?? undefined;
  const rw = searchParams.get("rw") ?? undefined;
  const rt = searchParams.get("rt") ?? undefined;
  const form = searchParams.get("form") ?? undefined;
  const sortParam = searchParams.get("sort");
  const sort =
    sortParam === "A-Z" ||
    sortParam === "Z-A" ||
    sortParam === "baru-lama" ||
    sortParam === "lama-baru"
      ? sortParam
      : undefined;
  const limitParam = searchParams.get("limit");
  const pageParam = searchParams.get("page");

  const parsedLimit = limitParam ? parseInt(limitParam, 10) : 16;
  const parsedPage = pageParam ? parseInt(pageParam, 10) : 1;
  const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 100) : 16;
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  try {
    const data = await getDaftarKewajibanTahunanK3({
      search,
      sasaran,
      rw,
      rt,
      form,
      sort,
      limit,
      page,
    });

    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Error fetching Kluster 3 annual screening obligations:", error);
    return NextResponse.json(
      { message: "Gagal memuat daftar kewajiban tahunan Kluster 3." },
      { status: 500 }
    );
  }
}
