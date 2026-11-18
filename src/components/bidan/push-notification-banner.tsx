'use client';

import { useState, useEffect } from 'react';
import { BellRing, X, Loader2 } from 'lucide-react';
import { usePushNotification } from '@/hooks/use-push-notification';

export function PushNotificationBanner() {
  const { isSupported, permission, isSubscribed, isLoading, subscribe } = usePushNotification();
  const [dismissed, setDismissed] = useState<boolean>(true);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isDismissed = sessionStorage.getItem('dismiss_bidan_push_banner') === 'true';
    setDismissed(isDismissed);
  }, []);

  // Hanya tampilkan jika browser mendukung, izin belum diputuskan/ditolak, dan belum berlangganan
  if (!isSupported || isSubscribed || permission !== 'default' || dismissed) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem('dismiss_bidan_push_banner', 'true');
    } catch {
      // Ignore storage error
    }
  };

  return (
    <div
      role="region"
      aria-label="Pemberitahuan aktivasi notifikasi perangkat"
      className="bg-primary/10 border-b border-primary/20 text-primary-foreground px-4 py-2.5 transition-all animate-in fade-in slide-in-from-top-2 duration-300"
    >
      <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-foreground">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary">
            <BellRing className="h-4 w-4" />
          </span>
          <p className="font-normal">
            <strong className="font-semibold text-primary">Notifikasi Perangkat:</strong> Aktifkan pemberitahuan pop-up dan getar agar tetap menerima info penting saat aplikasi ditutup.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            id="btn-banner-aktifkan-push"
            disabled={isLoading}
            onClick={subscribe}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 active:scale-95 transition-all disabled:opacity-50"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Mengaktifkan...</span>
              </>
            ) : (
              <span>Aktifkan Sekarang</span>
            )}
          </button>
          <button
            type="button"
            id="btn-banner-dismiss-push"
            onClick={handleDismiss}
            aria-label="Tutup banner pemberitahuan notifikasi"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
