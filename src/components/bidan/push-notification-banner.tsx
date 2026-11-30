'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { BellRing, Loader2 } from 'lucide-react';
import { usePushNotification } from '@/hooks/use-push-notification';

export const PUSH_DISMISS_STORAGE_KEY = 'dismiss_bidan_push_banner';
export const AUTO_CLOSE_DURATION_MS = 10_000;

export function PushNotificationBanner() {
  const {
    isInitialized,
    isSupported,
    permission,
    isSubscribed,
    isLoading,
    subscribe,
  } = usePushNotification();

  const [mounted, setMounted] = useState<boolean>(false);
  const [dismissed, setDismissed] = useState<boolean>(true);
  const [isActivating, setIsActivating] = useState<boolean>(false);

  const autoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevSubscribedRef = useRef<boolean>(false);

  const clearAutoCloseTimer = useCallback(() => {
    if (autoCloseTimerRef.current !== null) {
      clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
  }, []);

  const persistSessionDismissal = useCallback(() => {
    setDismissed(true);
    try {
      sessionStorage.setItem(PUSH_DISMISS_STORAGE_KEY, 'true');
    } catch {
      // Abaikan error pembatasan sessionStorage pada peramban tertentu
    }
  }, []);

  const handleDismiss = useCallback(() => {
    clearAutoCloseTimer();
    persistSessionDismissal();
  }, [clearAutoCloseTimer, persistSessionDismissal]);

  useEffect(() => {
    setMounted(true);
    if (typeof window === 'undefined') return;
    try {
      const isDismissed = sessionStorage.getItem(PUSH_DISMISS_STORAGE_KEY) === 'true';
      setDismissed(isDismissed);
    } catch {
      setDismissed(false);
    }
  }, []);

  // Jika pengguna menonaktifkan atau mengaktifkan melalui toggle di header pada sesi yang sama,
  // simpan status sesi agar pop-up tidak muncul kembali secara tiba-tiba.
  useEffect(() => {
    if (!isInitialized) return;
    if (prevSubscribedRef.current !== isSubscribed) {
      if (prevSubscribedRef.current && !isSubscribed) {
        persistSessionDismissal();
      }
      prevSubscribedRef.current = isSubscribed;
    }
  }, [isInitialized, isSubscribed, persistSessionDismissal]);

  const shouldShow =
    mounted &&
    isInitialized &&
    isSupported &&
    !isSubscribed &&
    permission !== 'denied' &&
    !dismissed;

  // Timer tutup otomatis 10 detik (dibatalkan/dijeda selama proses aktivasi berlangsung)
  useEffect(() => {
    if (!shouldShow || isActivating || isLoading) {
      clearAutoCloseTimer();
      return;
    }

    autoCloseTimerRef.current = setTimeout(() => {
      autoCloseTimerRef.current = null;
      persistSessionDismissal();
    }, AUTO_CLOSE_DURATION_MS);

    return () => {
      clearAutoCloseTimer();
    };
  }, [shouldShow, isActivating, isLoading, clearAutoCloseTimer, persistSessionDismissal]);

  const handleActivate = async () => {
    // Segera hentikan timer 10 detik sebelum dialog izin & proses aktivasi berjalan
    clearAutoCloseTimer();
    setIsActivating(true);
    try {
      await subscribe();
    } finally {
      setIsActivating(false);
      // Setelah proses aktivasi selesai/berhasil, tutup pop-up dengan rapi
      persistSessionDismissal();
    }
  };

  if (!shouldShow || typeof document === 'undefined') {
    return null;
  }

  const isBusy = isActivating || isLoading;

  return createPortal(
    <div
      id="push-notification-popup"
      role="dialog"
      aria-modal="false"
      aria-label="Pemberitahuan aktivasi notifikasi perangkat"
      className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] sm:inset-x-auto sm:right-6 sm:w-[23rem] md:bottom-6 z-[35] max-w-[calc(100vw-1.5rem)] animate-in fade-in slide-in-from-bottom-4 zoom-in-95 duration-300"
    >
      <div className="rounded-2xl border border-primary/20 bg-card/95 backdrop-blur-md p-4 shadow-xl ring-1 ring-black/5 text-card-foreground">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
            <BellRing className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="text-xs sm:text-[13px] leading-relaxed text-foreground font-normal">
            <strong className="font-semibold text-primary">Notifikasi Perangkat:</strong> Aktifkan pemberitahuan pop-up dan getar agar tetap menerima info penting saat aplikasi ditutup.
          </p>
        </div>

        <div className="mt-3.5 flex items-center justify-end gap-2">
          <button
            type="button"
            id="btn-push-popup-nanti"
            onClick={handleDismiss}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center min-h-[38px] rounded-xl border border-input bg-background px-4 py-2 text-xs font-semibold text-foreground shadow-xs hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 active:scale-[0.97] transition-all duration-200 cursor-pointer"
          >
            Nanti
          </button>
          <button
            type="button"
            id="btn-push-popup-aktifkan"
            disabled={isBusy}
            aria-busy={isBusy}
            onClick={handleActivate}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 hover:shadow-[0_0_12px_rgba(34,197,94,0.35)] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 active:scale-[0.97] transition-all duration-200 ${isBusy ? 'ring-2 ring-primary/40 ring-offset-1 opacity-90 cursor-wait animate-pulse' : 'cursor-pointer'
              }`}
          >
            {isBusy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin stroke-[2.5]" aria-hidden="true" />
                <span>Mengaktifkan...</span>
              </>
            ) : (
              <span>Aktifkan</span>
            )}
          </button>
        </div>

        {isBusy && (
          <div
            data-testid="push-popup-loading-bar"
            aria-hidden="true"
            className="mt-3 h-1 w-full overflow-hidden rounded-full bg-primary/15"
          >
            <div className="h-full w-full rounded-full bg-gradient-to-r from-primary/30 via-primary to-primary/30 animate-pulse" />
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
