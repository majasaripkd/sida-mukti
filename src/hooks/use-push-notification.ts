'use client';

import { useEffect, useCallback, useSyncExternalStore } from 'react';
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  readJsonSafely,
} from '@/lib/fetch-client';

/**
 * Konversi kunci publik VAPID base64 URL-safe ke Uint8Array
 * untuk digunakan pada registration.pushManager.subscribe
 */
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Helper untuk memberikan batas waktu (timeout guard) pada Promise
 * agar proses tidak mengalami infinite hang jika asynchronous event peramban tidak kunjung selesai.
 */
function withTimeout<T>(promise: Promise<T>, timeoutMs: number, errorMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(errorMessage));
    }, timeoutMs);

    Promise.resolve(promise)
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export type PushPermissionStatus = 'unsupported' | 'default' | 'granted' | 'denied';

export type PushIssueCode =
  | 'unsupported'
  | 'insecure'
  | 'denied'
  | 'dismissed'
  | 'dev-mode'
  | 'vapid-missing'
  | 'sw-pending'
  | 'error';

export interface PushNotificationSnapshot {
  isInitialized: boolean;
  isSupported: boolean;
  permission: PushPermissionStatus;
  isSubscribed: boolean;
  isLoading: boolean;
  lastIssue: PushIssueCode | null;
}

export interface UsePushNotificationReturn extends PushNotificationSnapshot {
  subscribe: () => Promise<boolean>;
  unsubscribe: () => Promise<boolean>;
  clearIssue: () => void;
}

const SERVER_SNAPSHOT: PushNotificationSnapshot = {
  isInitialized: false,
  isSupported: false,
  permission: 'default',
  isSubscribed: false,
  isLoading: false,
  lastIssue: null,
};

let pushSnapshot: PushNotificationSnapshot = SERVER_SNAPSHOT;
let listeners: Array<() => void> = [];
let clientListenersBound = false;
let syncInFlight: Promise<void> | null = null;

function emitPushChange(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // Abaikan error pada listener individual
    }
  }
}

function updatePushSnapshot(partial: Partial<PushNotificationSnapshot>): void {
  const next: PushNotificationSnapshot = {
    ...pushSnapshot,
    ...partial,
  };
  if (
    next.isInitialized === pushSnapshot.isInitialized &&
    next.isSupported === pushSnapshot.isSupported &&
    next.permission === pushSnapshot.permission &&
    next.isSubscribed === pushSnapshot.isSubscribed &&
    next.isLoading === pushSnapshot.isLoading &&
    next.lastIssue === pushSnapshot.lastIssue
  ) {
    return;
  }
  pushSnapshot = next;
  emitPushChange();
}

function subscribeStore(listener: () => void): () => void {
  listeners.push(listener);
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
}

function getPushSnapshot(): PushNotificationSnapshot {
  return pushSnapshot;
}

function getServerPushSnapshot(): PushNotificationSnapshot {
  return SERVER_SNAPSHOT;
}

/**
 * Sinkronisasi status dukungan browser, izin notifikasi, dan langganan push aktif
 * ke shared store agar pop-up otomatis dan toggle header selalu selaras.
 */
export async function syncPushNotificationState(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    try {
      const hasSW = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
      const hasPush = 'PushManager' in window;
      const hasNotification = 'Notification' in window;
      const supported = hasSW && hasPush && hasNotification;

      const nextPermission: PushPermissionStatus = hasNotification
        ? Notification.permission
        : supported
          ? 'default'
          : 'unsupported';

      let nextSubscribed = pushSnapshot.isSubscribed;
      if (!pushSnapshot.isLoading) {
        nextSubscribed = false;
        if (hasSW && hasPush) {
          try {
            const reg = await navigator.serviceWorker.getRegistration();
            if (reg?.pushManager) {
              const sub = await reg.pushManager.getSubscription();
              nextSubscribed = Boolean(sub) && nextPermission !== 'denied';
            }
          } catch {
            nextSubscribed = false;
          }
        }
      }

      updatePushSnapshot({
        isInitialized: true,
        isSupported: supported,
        permission: nextPermission,
        isSubscribed: nextSubscribed,
      });
    } finally {
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}

/**
 * Reset store internal (hanya untuk isolasi pengujian unit).
 */
export function resetPushNotificationStoreForTest(): void {
  pushSnapshot = SERVER_SNAPSHOT;
  syncInFlight = null;
  emitPushChange();
}

export function usePushNotification(): UsePushNotificationReturn {
  const snapshot = useSyncExternalStore(
    subscribeStore,
    getPushSnapshot,
    getServerPushSnapshot
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    void syncPushNotificationState();

    if (!clientListenersBound) {
      clientListenersBound = true;

      const handleRefresh = () => {
        if (!pushSnapshot.isLoading) {
          void syncPushNotificationState();
        }
      };

      const handleVisibilityChange = () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
          handleRefresh();
        }
      };

      window.addEventListener('focus', handleRefresh);
      document.addEventListener('visibilitychange', handleVisibilityChange);

      if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
        navigator.permissions
          .query({ name: 'notifications' })
          .then((permStatus) => {
            permStatus.addEventListener('change', handleRefresh);
          })
          .catch(() => {
            // Abaikan jika peramban tidak mendukung query permission notifications
          });
      }
    }
  }, []);

  const clearIssue = useCallback(() => {
    updatePushSnapshot({ lastIssue: null });
  }, []);

  const subscribe = useCallback(async (): Promise<boolean> => {
    if (pushSnapshot.isLoading) return false;
    updatePushSnapshot({ isLoading: true, lastIssue: null });

    try {
      const hasSW = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
      const hasPush = typeof window !== 'undefined' && 'PushManager' in window;
      const hasNotification = typeof window !== 'undefined' && 'Notification' in window;
      const currentSupported = hasSW && hasPush && hasNotification;

      if (!currentSupported) {
        const isInsecureNetwork =
          typeof window !== 'undefined' &&
          !window.isSecureContext &&
          window.location.hostname !== 'localhost' &&
          window.location.hostname !== '127.0.0.1';
        updatePushSnapshot({
          isInitialized: true,
          isSupported: false,
          permission: hasNotification ? Notification.permission : 'unsupported',
          isSubscribed: false,
          lastIssue: isInsecureNetwork ? 'insecure' : 'unsupported',
        });
        return false;
      }

      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidKey) {
        console.warn('[usePushNotification.subscribe] Kunci VAPID publik belum dikonfigurasi.');
        updatePushSnapshot({ lastIssue: 'vapid-missing' });
        return false;
      }

      // 1. Minta izin ke pengguna (dengan batas waktu 10 detik agar tidak menggantung jika dialog diabaikan)
      const requestedPermission = await withTimeout(
        Notification.requestPermission(),
        10000,
        'Waktu permintaan izin notifikasi habis. Silakan setujui izin notifikasi pada dialog peramban Anda.'
      );
      updatePushSnapshot({
        isInitialized: true,
        isSupported: true,
        permission: requestedPermission,
        isSubscribed: requestedPermission === 'denied' ? false : pushSnapshot.isSubscribed,
      });

      if (requestedPermission !== 'granted') {
        updatePushSnapshot({
          lastIssue: requestedPermission === 'denied' ? 'denied' : 'dismissed',
        });
        return false;
      }

      // 2. Dapatkan registration service worker
      let reg = await withTimeout(
        navigator.serviceWorker.getRegistration(),
        5000,
        'Waktu pemeriksaan pendaftaran Service Worker habis.'
      ).catch(() => null);

      if (!reg) {
        if (process.env.NODE_ENV !== 'production') {
          updatePushSnapshot({ lastIssue: 'dev-mode' });
          return false;
        }

        reg = await withTimeout(
          navigator.serviceWorker.register('/sw.js'),
          10000,
          'Pendaftaran Service Worker membutuhkan waktu terlalu lama. Silakan muat ulang halaman.'
        );
      }

      // Kirim sinyal lewati antrean jika ada Service Worker yang menunggu aktivasi
      if (reg.waiting) {
        try {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        } catch {
          // Abaikan jika postMessage tidak didukung
        }
      }

      // Tunggu hingga service worker mencapai status aktif dengan jendela waktu tunggu yang wajar (15-20 detik)
      let targetReg: ServiceWorkerRegistration | null = reg.active ? reg : null;

      if (!targetReg) {
        try {
          const readyReg = await withTimeout(
            navigator.serviceWorker.ready,
            15000,
            'Waktu aktivasi Service Worker habis.'
          );
          if (readyReg?.active) {
            targetReg = readyReg;
          }
        } catch {
          // Penantian aktivasi melebihi batas waktu; JANGAN gunakan reg yang belum aktif sebagai fallback
          targetReg = null;
        }
      }

      // Periksa kembali jika registration awal telah aktif selama proses penantian
      if (!targetReg && reg.active) {
        targetReg = reg;
      }

      // Validasi status aktif Service Worker sebelum melanjutkan ke pushManager.subscribe
      if (!targetReg || !targetReg.active) {
        updatePushSnapshot({ lastIssue: 'sw-pending' });
        return false;
      }

      if (!targetReg.pushManager) {
        updatePushSnapshot({ lastIssue: 'unsupported' });
        return false;
      }

      // 3. Daftarkan Push Subscription menggunakan objek registration aktif
      let sub = await withTimeout(
        targetReg.pushManager.getSubscription(),
        5000,
        'Gagal memeriksa status langganan notifikasi.'
      ).catch(() => null);

      let newlyCreatedSub = false;
      if (!sub) {
        const applicationServerKey = urlBase64ToUint8Array(vapidKey);
        sub = await withTimeout(
          targetReg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: applicationServerKey as unknown as BufferSource,
          }),
          8000,
          'Waktu pendaftaran langganan notifikasi ke peramban habis. Silakan coba kembali.'
        );
        newlyCreatedSub = true;
      }

      // 4. Kirim ke backend (mutasi POST tidak di-retry otomatis)
      const res = await fetchClient('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        timeoutMs: 8000,
        errorContext: 'PushNotification.subscribe',
        body: JSON.stringify({
          endpoint: sub.endpoint,
          keys: sub.toJSON().keys,
          userAgent: navigator.userAgent,
        }),
      });

      if (!res.ok) {
        // Rollback subscription baru di browser agar status browser dan server tetap sinkron
        if (newlyCreatedSub) {
          await sub.unsubscribe().catch(() => undefined);
        }
        const errorData = await readJsonSafely(res);
        throw new Error(
          extractResponseErrorMessage(
            errorData,
            'Gagal menyimpan langganan notifikasi ke server'
          )
        );
      }

      updatePushSnapshot({
        isInitialized: true,
        isSupported: true,
        permission: 'granted',
        isSubscribed: true,
        lastIssue: null,
      });
      return true;
    } catch (err) {
      const friendlyMessage = getFriendlyErrorMessage(
        err,
        'Terjadi kesalahan saat mengaktifkan notifikasi.',
        'usePushNotification.subscribe'
      );
      console.warn('[usePushNotification.subscribe]', friendlyMessage);
      updatePushSnapshot({ lastIssue: 'error' });
      return false;
    } finally {
      updatePushSnapshot({ isLoading: false });
    }
  }, []);

  const unsubscribe = useCallback(async (): Promise<boolean> => {
    if (pushSnapshot.isLoading) return false;
    updatePushSnapshot({ isLoading: true, lastIssue: null });

    try {
      const hasSW = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
      if (!hasSW) return false;

      const reg = await withTimeout(
        navigator.serviceWorker.getRegistration(),
        5000,
        'Waktu pemeriksaan Service Worker habis.'
      ).catch(() => null);
      if (!reg) return false;

      const sub = await withTimeout(
        reg.pushManager.getSubscription(),
        5000,
        'Gagal memeriksa langganan notifikasi.'
      ).catch(() => null);

      if (sub) {
        const endpoint = sub.endpoint;
        // Hapus di server terlebih dahulu agar kegagalan sinkronisasi tidak memutus status lokal
        const unsubRes = await fetchClient('/api/push/unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          timeoutMs: 8000,
          errorContext: 'PushNotification.unsubscribe',
          body: JSON.stringify({ endpoint }),
        });

        if (!unsubRes.ok) {
          const errorData = await readJsonSafely(unsubRes);
          throw new Error(
            extractResponseErrorMessage(errorData, 'Gagal memperbarui status ke server.')
          );
        }

        await withTimeout(
          sub.unsubscribe(),
          5000,
          'Waktu penonaktifan notifikasi di peramban habis.'
        );
      }

      updatePushSnapshot({ isSubscribed: false, lastIssue: null });
      return true;
    } catch (err) {
      const friendlyMessage = getFriendlyErrorMessage(
        err,
        'Gagal menonaktifkan notifikasi.',
        'usePushNotification.unsubscribe'
      );
      console.warn('[usePushNotification.unsubscribe]', friendlyMessage);
      updatePushSnapshot({ lastIssue: 'error' });
      return false;
    } finally {
      updatePushSnapshot({ isLoading: false });
    }
  }, []);

  return {
    ...snapshot,
    subscribe,
    unsubscribe,
    clearIssue,
  };
}
