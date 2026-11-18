import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireAuthenticatedModule } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const unsubscribeSchema = z.object({
  endpoint: z.string().url(),
});

export async function POST(request: Request) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  try {
    const body = await request.json();
    const parsed = unsubscribeSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Endpoint tidak valid" },
        { status: 400 }
      );
    }

    const { endpoint } = parsed.data;

    await prisma.push_subscription.deleteMany({
      where: { endpoint },
    });

    return NextResponse.json({
      success: true,
      message: "Push subscription berhasil dihapus",
    });
  } catch (error) {
    console.error("Gagal menghapus push subscription:", error);
    return NextResponse.json(
      { success: false, error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
