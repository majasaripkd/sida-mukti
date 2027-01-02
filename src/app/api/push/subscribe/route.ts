import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireBidanModule } from "@/app/api/_authorization";
import { checkRateLimit, getClientRateLimitKey } from "@/lib/rate-limit";
import { isAllowedWebPushEndpoint } from "@/lib/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };
const MAX_ACTIVE_SUBSCRIPTIONS_PER_BIDAN = 20;

const subscribeSchema = z.object({
  endpoint: z
    .string()
    .url()
    .max(2048)
    .refine(
      isAllowedWebPushEndpoint,
      "Endpoint layanan push tidak berasal dari penyedia resmi yang diizinkan.",
    ),
  keys: z.object({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(256),
  }),
  userAgent: z.string().max(255).optional(),
});

export async function POST(request: Request) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  const rl = checkRateLimit(
    `bidan:${getClientRateLimitKey(request.headers)}`,
    { namespace: "push-subscribe", limit: 20, windowMs: 60_000 },
  );
  if (!rl.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: "Terlalu banyak permintaan langganan notifikasi. Coba lagi nanti.",
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rl.retryAfterSec),
        },
      },
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = subscribeSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Payload subscription tidak valid." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const { endpoint, keys, userAgent } = parsed.data;
    const truncatedUserAgent = userAgent ? userAgent.slice(0, 255) : null;

    const subscription = await prisma.$transaction(async (tx) => {
      const existing = await tx.push_subscription.findUnique({
        where: { endpoint },
        select: { id: true },
      });

      if (!existing) {
        const activeSubs = await tx.push_subscription.findMany({
          where: { akun_modul_id: authorization.id },
          orderBy: { created_at: "asc" },
          select: { id: true },
        });

        const overflow =
          activeSubs.length + 1 - MAX_ACTIVE_SUBSCRIPTIONS_PER_BIDAN;
        if (overflow > 0) {
          const oldestIds = activeSubs.slice(0, overflow).map((s) => s.id);
          await tx.push_subscription.deleteMany({
            where: { id: { in: oldestIds } },
          });
        }
      }

      return tx.push_subscription.upsert({
        where: { endpoint },
        create: {
          akun_modul_id: authorization.id,
          endpoint,
          p256dh: keys.p256dh,
          auth: keys.auth,
          user_agent: truncatedUserAgent,
        },
        update: {
          akun_modul_id: authorization.id,
          p256dh: keys.p256dh,
          auth: keys.auth,
          user_agent: truncatedUserAgent,
        },
      });
    });

    return NextResponse.json(
      {
        success: true,
        message: "Push subscription berhasil didaftarkan",
        id: subscription.id,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("Gagal menyimpan push subscription:", error);
    return NextResponse.json(
      { success: false, error: "Terjadi gangguan sementara." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
