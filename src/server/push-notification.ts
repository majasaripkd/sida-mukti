import "server-only";

import webpush from "web-push";
import prisma from "@/lib/prisma";
import { isAllowedWebPushEndpoint } from "@/lib/security";

// Konfigurasi VAPID details untuk autentikasi pengiriman Web Push
const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
const vapidSubject =
  process.env.VAPID_SUBJECT || "mailto:admin@posyandusidamukti.id";

if (vapidPublicKey && vapidPrivateKey) {
  try {
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  } catch (err) {
    console.warn("Gagal menginisialisasi VAPID details web-push:", err);
  }
}

const PUSH_TIMEOUT_MS = 5000;

export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
}

/**
 * Mengirim Web Push Notification ke seluruh perangkat terdaftar milik modul Bidan.
 * - Memvalidasi ulang endpoint terhadap allowlist anti-SSRF sebelum request keluar.
 * - Menetapkan timeout 5000 ms per notifikasi agar tidak menggantung fungsi serverless.
 * - Menghapus otomatis langganan kedaluwarsa/tidak valid (HTTP 410 / 404).
 */
export async function kirimWebPushBidan(payload: WebPushPayload): Promise<void> {
  try {
    if (!vapidPublicKey || !vapidPrivateKey) {
      console.warn(
        "Kunci VAPID belum dikonfigurasi lengkap di environment. Web push dilewati.",
      );
      return;
    }

    const bidanAccount = await prisma.akun_modul.findUnique({
      where: { nama_modul: "Bidan" },
      select: { id: true },
    });

    if (!bidanAccount) {
      console.warn(
        "Akun modul Bidan tidak ditemukan saat mengirim push notification.",
      );
      return;
    }

    const subscriptions = await prisma.push_subscription.findMany({
      where: { akun_modul_id: bidanAccount.id },
    });

    if (!subscriptions || subscriptions.length === 0) {
      return;
    }

    const safeUrl =
      typeof payload.url === "string" &&
      payload.url.startsWith("/") &&
      !payload.url.startsWith("//")
        ? payload.url
        : "/bidan/dashboard";

    const pushPayloadString = JSON.stringify({
      title: payload.title || "Notifikasi Posyandu Sida Mukti",
      body: payload.body,
      url: safeUrl,
      icon: "/icons/icon-192x192.png",
      badge: "/icons/icon-192x192.png",
      vibrate: [100, 50, 100],
    });

    const expiredSubscriptionIds: string[] = [];

    await Promise.allSettled(
      subscriptions.map(async (sub) => {
        if (!isAllowedWebPushEndpoint(sub.endpoint)) {
          console.warn(
            "[kirimWebPushBidan] Endpoint ditolak allowlist keamanan:",
            sub.id,
          );
          expiredSubscriptionIds.push(sub.id);
          return;
        }

        const pushSubscriptionObj = {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        };

        try {
          await webpush.sendNotification(pushSubscriptionObj, pushPayloadString, {
            timeout: PUSH_TIMEOUT_MS,
          });
        } catch (err: unknown) {
          const error = err as { statusCode?: number; message?: string };
          // Status 410 (Gone) atau 404 (Not Found) menandakan subscription sudah kedaluwarsa / dihapus oleh browser
          if (error?.statusCode === 410 || error?.statusCode === 404) {
            expiredSubscriptionIds.push(sub.id);
          } else {
            console.error(
              "Gagal mengirim notifikasi ke subscriber:",
              sub.id,
              error?.message || err,
            );
          }
        }
      }),
    );

    // Bersihkan subscription kedaluwarsa / tidak valid dari database
    if (expiredSubscriptionIds.length > 0) {
      await prisma.push_subscription.deleteMany({
        where: {
          id: {
            in: expiredSubscriptionIds,
          },
        },
      });
    }
  } catch (error) {
    console.error("Kesalahan saat menjalankan kirimWebPushBidan:", error);
  }
}
