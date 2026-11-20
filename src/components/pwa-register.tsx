'use client';

import { useEffect } from 'react';

/**
 * Komponen pasif (non-UI) untuk mendaftarkan Service Worker di latar belakang
 * secara otomatis saat aplikasi dimuat di peramban.
 * Memastikan Service Worker telah terdaftar dan aktif sebelum interaksi pengguna
 * pada fitur Web Push Notification tanpa menimbulkan cold-start delay.
 */
export function PwaRegister() {
  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          if (process.env.NODE_ENV !== 'production') {
            console.log('[PWA] Service Worker registered passively:', reg.scope);
          }
        })
        .catch((error) => {
          console.warn('[PWA] Service Worker passive registration failed:', error);
        });
    }
  }, []);

  return null;
}

export default PwaRegister;
