'use client';

import { useState, useEffect, useCallback } from 'react';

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

export interface UsePushNotificationReturn {
  isSupported: boolean;
  permission: PushPermissionStatus;
  isSubscribed: boolean;
  isLoading: boolean;
  feedback: { type: 'success' | 'error' | 'info'; text: string } | null;
  subscribe: () => Promise<boolean>;
  unsubscribe: () => Promise<boolean>;
  clearFeedback: () => void;
}

export function usePushNotification(): UsePushNotificationReturn {
  const [isSupported, setIsSupported] = useState<boolean>(false);
  const [permission, setPermission] = useState<PushPermissionStatus>('default');
  const [isSubscribed, setIsSubscribed] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const hasSW = 'serviceWorker' in navigator;
    const hasPush = 'PushManager' in window;
    const hasNotification = 'Notification' in window;
    const supported = hasSW && hasPush && hasNotification;

    setIsSupported(supported);

    if (hasNotification) {
      setPermission(Notification.permission);
    } else if (!supported) {
      setPermission('unsupported');
    }

    if (hasSW && hasPush) {
      // Periksa status langganan aktif pada service worker
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => {
          if (!reg) return;
          reg.pushManager
            .getSubscription()
            .then((sub) => {
              setIsSubscribed(Boolean(sub));
            })
            .catch(() => {
              setIsSubscribed(false);
            });
        })
        .catch(() => {
          setIsSubscribed(false);
        });
    }
  }, []);

  const clearFeedback = useCallback(() => {
    setFeedback(null);
  }, []);

  const subscribe = useCallback(async (): Promise<boolean> => {
    setIsLoading(true);
    setFeedback(null);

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

        const isIOS =
          typeof navigator !== 'undefined' &&
          (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
            (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

        if (isInsecureNetwork) {
          setFeedback({
            type: 'error',
            text: 'Akses aman (HTTPS) diperlukan untuk mengaktifkan notifikasi sistem perangkat pada peramban mobile/jaringan lokal.',
          });
        } else if (isIOS && !hasPush) {
          setFeedback({
            type: 'error',
            text: 'Pada perangkat iOS (iPhone/iPad), tambahkan aplikasi ke Layar Utama (Add to Home Screen) terlebih dahulu untuk mengaktifkan notifikasi.',
          });
        } else {
          setFeedback({
            type: 'error',
            text: 'Peramban ini tidak mendukung Web Push Notification.',
          });
        }
        return false;
      }

      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidKey) {
        setFeedback({
          type: 'error',
          text: 'Kunci VAPID publik belum dikonfigurasi di lingkungan aplikasi.',
        });
        return false;
      }

      // 1. Minta izin ke pengguna (dengan batas waktu 10 detik agar tidak menggantung jika dialog diabaikan)
      const requestedPermission = await withTimeout(
        Notification.requestPermission(),
        10000,
        'Waktu permintaan izin notifikasi habis. Silakan setujui izin notifikasi pada dialog peramban Anda.'
      );
      setPermission(requestedPermission);

      if (requestedPermission !== 'granted') {
        setFeedback({
          type: 'error',
          text:
            requestedPermission === 'denied'
              ? 'Izin notifikasi diblokir di browser. Buka setelan browser Anda untuk mengizinkan.'
              : 'Izin notifikasi belum disetujui.',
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
        setFeedback({
          type: 'info',
          text: 'Layanan notifikasi sistem perangkat sedang disiapkan oleh peramban. Silakan coba klik kembali dalam beberapa saat.',
        });
        return false;
      }

      if (!targetReg.pushManager) {
        setFeedback({
          type: 'error',
          text: 'Fitur Push Notification tidak didukung oleh peramban ini.',
        });
        return false;
      }

      // 3. Daftarkan Push Subscription menggunakan objek registration aktif
      let sub = await withTimeout(
        targetReg.pushManager.getSubscription(),
        5000,
        'Gagal memeriksa status langganan notifikasi.'
      ).catch(() => null);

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
      }

      // 4. Kirim ke backend
      const res = await withTimeout(
        fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint: sub.endpoint,
            keys: sub.toJSON().keys,
            userAgent: navigator.userAgent,
          }),
        }),
        8000,
        'Gagal menghubungi server untuk mendaftarkan notifikasi. Silakan periksa koneksi internet Anda.'
      );

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Gagal menyimpan langganan notifikasi ke server');
      }

      setIsSubscribed(true);
      setFeedback({
        type: 'success',
        text: 'Notifikasi sistem perangkat berhasil diaktifkan!',
      });
      return true;
    } catch (err) {
      console.warn('Gagal berlangganan push notification:', err instanceof Error ? err.message : String(err));
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan saat mengaktifkan notifikasi.',
      });
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const unsubscribe = useCallback(async (): Promise<boolean> => {
    setIsLoading(true);
    setFeedback(null);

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
        await withTimeout(
          sub.unsubscribe(),
          5000,
          'Waktu penonaktifan notifikasi di peramban habis.'
        );

        await withTimeout(
          fetch('/api/push/unsubscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint }),
          }),
          5000,
          'Gagal memperbarui status ke server.'
        );
      }

      setIsSubscribed(false);
      setFeedback({
        type: 'info',
        text: 'Notifikasi sistem perangkat telah dinonaktifkan.',
      });
      return true;
    } catch (err) {
      console.warn('Gagal membatalkan langganan push notification:', err instanceof Error ? err.message : String(err));
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menonaktifkan notifikasi.',
      });
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  return {
    isSupported,
    permission,
    isSubscribed,
    isLoading,
    feedback,
    subscribe,
    unsubscribe,
    clearFeedback,
  };
}
