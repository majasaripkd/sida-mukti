export {};

interface ExtendableEvent extends Event {
  waitUntil(fn: Promise<unknown>): void;
}

interface PushEvent extends ExtendableEvent {
  data?: {
    json(): unknown;
    text(): string;
  };
}

interface NotificationEvent extends ExtendableEvent {
  notification: {
    close(): void;
    data?: unknown;
  };
}

interface WindowClient {
  url: string;
  focus(): Promise<WindowClient>;
  navigate(url: string): Promise<WindowClient>;
}

interface Clients {
  matchAll(options?: { type?: string; includeUncontrolled?: boolean }): Promise<WindowClient[]>;
  openWindow(url: string): Promise<WindowClient | null>;
}

interface ServiceWorkerRegistrationWithNotification {
  showNotification(title: string, options?: Record<string, unknown>): Promise<void>;
}

interface ServiceWorkerScope {
  addEventListener(type: "push", listener: (event: PushEvent) => void): void;
  addEventListener(type: "notificationclick", listener: (event: NotificationEvent) => void): void;
  registration: ServiceWorkerRegistrationWithNotification;
  clients: Clients;
  location: { origin: string };
}

const sw = globalThis as unknown as ServiceWorkerScope;

interface PushPayload {
  title?: string;
  body?: string;
  icon?: string;
  badge?: string;
  vibrate?: number[];
  url?: string;
  data?: {
    url?: string;
    [key: string]: unknown;
  };
}

// 1. Event listener push untuk menangkap muatan data JSON dari server
sw.addEventListener("push", (event: PushEvent) => {
  if (!event.data) {
    return;
  }

  let payload: PushPayload = {};
  try {
    payload = event.data.json() as PushPayload;
  } catch {
    payload = {
      title: "Notifikasi Posyandu Sida Mukti",
      body: event.data.text(),
    };
  }

  const title = payload.title || "Notifikasi Posyandu Sida Mukti";
  const options: Record<string, unknown> = {
    body: payload.body || "Ada pembaruan data di Posyandu Sida Mukti.",
    icon: payload.icon || "/icons/icon-192x192.png",
    badge: payload.badge || "/icons/icon-192x192.png",
    vibrate: payload.vibrate || [100, 50, 100],
    data: {
      url: payload.url || payload.data?.url || "/bidan/dashboard",
    },
  };

  event.waitUntil(sw.registration.showNotification(title, options));
});

// 2. Event listener notificationclick: Menutup notifikasi & membuka/fokus ke tab tujuan
sw.addEventListener("notificationclick", (event: NotificationEvent) => {
  event.notification.close();

  const notifData = event.notification.data as { url?: string } | string | undefined;
  const rawTargetUrl =
    (typeof notifData === "object" && notifData?.url) ||
    (typeof notifData === "string" ? notifData : "/bidan/dashboard");

  let safeTarget: URL;
  try {
    safeTarget = new URL(rawTargetUrl, sw.location.origin);
    if (
      safeTarget.origin !== sw.location.origin ||
      (safeTarget.protocol !== "http:" && safeTarget.protocol !== "https:")
    ) {
      safeTarget = new URL("/bidan/dashboard", sw.location.origin);
    }
  } catch {
    safeTarget = new URL("/bidan/dashboard", sw.location.origin);
  }

  event.waitUntil(
    sw.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList: WindowClient[]) => {
        for (const client of clientList) {
          if ("focus" in client && typeof client.focus === "function") {
            try {
              const clientUrl = new URL(client.url, sw.location.origin);
              if (
                clientUrl.origin === safeTarget.origin &&
                clientUrl.pathname === safeTarget.pathname
              ) {
                return client.focus();
              }
            } catch {
              // Abaikan URL client yang tidak valid
            }
          }
        }
        if (sw.clients.openWindow) {
          return sw.clients.openWindow(safeTarget.toString());
        }
      }),
  );
});
