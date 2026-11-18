'use client';

import { BellRing, BellOff, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { usePushNotification } from '@/hooks/use-push-notification';

interface PushNotificationControlProps {
  className?: string;
  compact?: boolean;
}

export function PushNotificationControl({ className = '', compact = false }: Readonly<PushNotificationControlProps>) {
  const {
    permission,
    isSubscribed,
    isLoading,
    feedback,
    subscribe,
    unsubscribe,
    clearFeedback,
  } = usePushNotification();

  return (
    <div className={`space-y-2 ${className}`}>
      {/* Notifikasi feedback visual */}
      {feedback && (
        <div
          role="alert"
          className={`flex items-start justify-between gap-2 rounded-lg p-2.5 text-xs transition-all ${feedback.type === 'success'
            ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border border-emerald-500/20'
            : feedback.type === 'error'
              ? 'bg-rose-500/10 text-rose-800 dark:text-rose-300 border border-rose-500/20'
              : 'bg-blue-500/10 text-blue-800 dark:text-blue-300 border border-blue-500/20'
            }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={clearFeedback}
            aria-label="Tutup pesan feedback"
            className="text-muted-foreground hover:text-foreground text-[11px] font-bold px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Kontrol Izin & Langganan */}
      {permission === 'denied' ? (
        <div className="flex items-center gap-2 rounded-lg bg-amber-500/10 border border-amber-500/20 p-2.5 text-xs text-amber-900 dark:text-amber-200">
          <BellOff className="h-4 w-4 shrink-0 text-amber-600" />
          <div className="flex-1">
            <span className="font-semibold block">Notifikasi Diblokir</span>
            <span className="text-[11px] text-muted-foreground">
              Izin notifikasi diblokir di browser. Buka setelan browser untuk mengaktifkannya.
            </span>
          </div>
        </div>
      ) : isSubscribed ? (
        <div className="flex items-center justify-between rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
            </span>
            <span className="font-medium">Notifikasi Perangkat Aktif</span>
          </div>
          <button
            type="button"
            id="btn-nonaktifkan-push"
            disabled={isLoading}
            onClick={unsubscribe}
            className="text-[11px] text-muted-foreground hover:text-destructive underline decoration-dotted transition-colors disabled:opacity-50"
          >
            {isLoading ? 'Memproses...' : 'Nonaktifkan'}
          </button>
        </div>
      ) : (
        <div className="rounded-lg border border-primary/20 bg-primary/5 p-2.5 text-xs">
          <div className="flex items-start gap-2.5">
            <div className="rounded-md bg-primary/10 p-1.5 text-primary shrink-0 mt-0.5">
              <BellRing className="h-4 w-4" />
            </div>
            <div className="flex-1 space-y-1">
              <span className="font-semibold text-foreground block">
                Notifikasi Sistem Perangkat
              </span>
              {!compact && (
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Terima pemberitahuan pop-up, suara, atau getar di HP/Laptop saat ada notifikasi baru, bahkan saat aplikasi ditutup.
                </p>
              )}
              <div className="pt-1">
                <button
                  type="button"
                  id="btn-aktifkan-push-notifikasi"
                  disabled={isLoading}
                  onClick={subscribe}
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground shadow-xs hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin" />
                      <span>Mengaktifkan...</span>
                    </>
                  ) : (
                    <>
                      <BellRing className="h-3 w-3" />
                      <span>Aktifkan Notifikasi</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
