'use client';

import { useEffect } from 'react';

/**
 * Komponen pasif (non-UI) untuk mengelola Service Worker secara aman:
 * - Pada mode produksi (NODE_ENV === "production"), mendaftarkan /sw.js di latar
 *   belakang agar PWA dan Web Push Notification Bidan berjalan penuh.
 * - Pada mode development, membatalkan registrasi Service Worker lama serta
 *   membersihkan cache sisa build agar tidak mengganggu server lokal.
 */
export function PwaRegister() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    if (process.env.NODE_ENV === 'production') {
      navigator.serviceWorker
        .register('/sw.js')
        .catch((error) => {
          console.warn('[PWA] Service Worker registration failed:', error);
        });
      return;
    }

    // Mode development: bersihkan Service Worker dan cache lama jika ada
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) =>
        Promise.all(registrations.map((reg) => reg.unregister()))
      )
      .catch((error) => {
        console.warn('[PWA] Gagal membersihkan Service Worker development:', error);
      });

    if ('caches' in window) {
      window.caches
        .keys()
        .then((keys) => Promise.all(keys.map((key) => window.caches.delete(key))))
        .catch(() => {
          // Abaikan bila Cache Storage dibatasi peramban
        });
    }
  }, []);

  return null;
}

export default PwaRegister;
