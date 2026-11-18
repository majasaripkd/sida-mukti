import { NextResponse } from "next/server";

import { getDeskQueues } from "@/server/queue";

import { requireClusterDesk } from "../../../_authorization";

export async function GET(_: Request, context: { params: Promise<{ category: string }> }) {
  try {
    const { category } = await context.params;
    if (category !== "KLUSTER_2" && category !== "KLUSTER_3") {
      return NextResponse.json({ message: "Kategori meja tidak valid." }, { status: 400 });
    }
    const authorization = await requireClusterDesk(category);
    if (authorization instanceof NextResponse) return authorization;

    return NextResponse.json(await getDeskQueues(category), {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Gagal memuat antrean meja kluster:", error);
    return NextResponse.json(
      { message: "Gagal memuat antrean meja kluster. Terjadi kesalahan pada server." },
      { status: 500 }
    );
  }
}