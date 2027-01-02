import { NextResponse } from "next/server";

import { getDeskQueues } from "@/server/queue";

import { requireAllowedModules } from "../../../_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function GET(
  _: Request,
  context: { params: Promise<{ category: string }> },
) {
  const authorization = await requireAllowedModules([
    "Meja Kluster 2",
    "Meja Kluster 3",
  ]);
  if (authorization instanceof NextResponse) return authorization;

  try {
    const { category } = await context.params;
    if (category !== "KLUSTER_2" && category !== "KLUSTER_3") {
      return NextResponse.json(
        { message: "Kategori meja tidak valid." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    const expectedModule =
      category === "KLUSTER_2" ? "Meja Kluster 2" : "Meja Kluster 3";
    if (authorization.module !== expectedModule) {
      return NextResponse.json(
        { code: "FORBIDDEN" },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(await getDeskQueues(category), {
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    console.error("Gagal memuat antrean meja kluster:", error);
    return NextResponse.json(
      { message: "Gagal memuat antrean meja kluster. Terjadi kesalahan pada server." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
