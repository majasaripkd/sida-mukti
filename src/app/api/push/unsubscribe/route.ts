import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireBidanModule } from "@/app/api/_authorization";
import { isAllowedWebPushEndpoint } from "@/lib/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const unsubscribeSchema = z.object({
  endpoint: z
    .string()
    .url()
    .max(2048)
    .refine(isAllowedWebPushEndpoint, "Endpoint push tidak diizinkan."),
});

export async function POST(request: Request) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = unsubscribeSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Endpoint tidak valid" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const { endpoint } = parsed.data;

    await prisma.push_subscription.deleteMany({
      where: {
        endpoint,
        akun_modul_id: authorization.id,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: "Push subscription berhasil dihapus",
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("Gagal menghapus push subscription:", error);
    return NextResponse.json(
      { success: false, error: "Terjadi gangguan sementara." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
