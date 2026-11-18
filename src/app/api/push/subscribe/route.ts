import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireAuthenticatedModule } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
  userAgent: z.string().optional(),
});

export async function POST(request: Request) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  // Hanya modul Bidan yang berhak mendaftarkan Web Push Notification
  if (authorization.module !== "Bidan") {
    return NextResponse.json(
      { success: false, code: "FORBIDDEN", error: "Hanya modul Bidan yang berhak mendaftarkan notifikasi push." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const parsed = subscribeSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Payload subscription tidak valid", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const { endpoint, keys, userAgent } = parsed.data;

    const bidanAccount = await prisma.akun_modul.findUnique({
      where: { nama_modul: "Bidan" },
      select: { id: true },
    });

    if (!bidanAccount) {
      return NextResponse.json(
        { success: false, error: "Akun modul Bidan tidak ditemukan" },
        { status: 404 }
      );
    }

    const subscription = await prisma.push_subscription.upsert({
      where: { endpoint },
      create: {
        akun_modul_id: bidanAccount.id,
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        user_agent: userAgent || null,
      },
      update: {
        akun_modul_id: bidanAccount.id,
        p256dh: keys.p256dh,
        auth: keys.auth,
        user_agent: userAgent || null,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Push subscription berhasil didaftarkan",
      id: subscription.id,
    });
  } catch (error) {
    console.error("Gagal menyimpan push subscription:", error);
    return NextResponse.json(
      { success: false, error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
