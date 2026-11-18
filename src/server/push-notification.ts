import "server-only";

import webpush from "web-push";
import prisma from "@/lib/prisma";

// Konfigurasi VAPID details untuk autentikasi pengiriman Web Push
const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
const vapidSubject = process.env.VAPID_SUBJECT || "mailto:admin@posyandusidamukti.id";

if (vapidPublicKey && vapidPrivateKey) {
  try {
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  } catch (err) {
    console.warn("Gagal menginisialisasi VAPID details web-push:", err);
  }
}

export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
}

/**
 * Mengirim Web Push Notification ke seluruh perangkat terdaftar milik modul Bidan.
 * Menghapus otomatis langganan yang sudah kedaluwarsa atau tidak valid (HTTP 410 / 404).
 */
export async function kirimWebPushBidan(payload: WebPushPayload): Promise<void> {
  try {
    if (!vapidPublicKey || !vapidPrivateKey) {
      console.warn("Kunci VAPID belum dikonfigurasi lengkap di environment. Web push dilewati.");
      return;
    }

    const bidanAccount = await prisma.akun_modul.findUnique({
      where: { nama_modul: "Bidan" },
      select: { id: true },
    });

    if (!bidanAccount) {
      console.warn("Akun modul Bidan tidak ditemukan saat mengirim push notification.");
      return;
    }

    const subscriptions = await prisma.push_subscription.findMany({
      where: { akun_modul_id: bidanAccount.id },
    });

    if (!subscriptions || subscriptions.length === 0) {
      return;
    }

    const pushPayloadString = JSON.stringify({
      title: payload.title || "Notifikasi Posyandu Sida Mukti",
      body: payload.body,
      url: payload.url || "/bidan/dashboard",
      icon: "/icons/icon-192x192.png",
      badge: "/icons/icon-192x192.png",
      vibrate: [100, 50, 100],
    });

    const expiredSubscriptionIds: string[] = [];

    await Promise.allSettled(
      subscriptions.map(async (sub) => {
        const pushSubscriptionObj = {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        };

        try {
          await webpush.sendNotification(pushSubscriptionObj, pushPayloadString);
        } catch (err: unknown) {
          const error = err as { statusCode?: number; message?: string };
          // Status 410 (Gone) atau 404 (Not Found) menandakan subscription sudah kedaluwarsa / dihapus oleh browser
          if (error?.statusCode === 410 || error?.statusCode === 404) {
            expiredSubscriptionIds.push(sub.id);
          } else {
            console.error("Gagal mengirim notifikasi ke subscriber:", sub.id, error?.message || err);
          }
        }
      })
    );

    // Bersihkan subscription kedaluwarsa dari database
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
