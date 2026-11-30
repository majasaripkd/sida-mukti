'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { usePushNotification, type PushIssueCode } from '@/hooks/use-push-notification';

interface PushNotificationControlProps {
  className?: string;
}

function getIssueHintText(issue: PushIssueCode | null): string | null {
  switch (issue) {
    case 'dev-mode':
      return 'Hanya aktif pada mode produksi (build)';
    case 'denied':
      return 'Izin notifikasi diblokir di browser';
    case 'dismissed':
      return 'Izin notifikasi belum disetujui';
    case 'insecure':
      return 'Memerlukan akses aman (HTTPS)';
    case 'unsupported':
      return 'Browser tidak mendukung push';
    case 'sw-pending':
      return 'Layanan notifikasi sedang disiapkan';
    case 'vapid-missing':
    case 'error':
      return 'Gagal memproses, coba beberapa saat lagi';
    default:
      return null;
  }
}

export function PushNotificationControl({ className = '' }: Readonly<PushNotificationControlProps>) {
  const {
    isSupported,
    permission,
    isSubscribed,
    isLoading,
    lastIssue,
    subscribe,
    unsubscribe,
    clearIssue,
  } = usePushNotification();

  const [showUnavailableHint, setShowUnavailableHint] = useState<boolean>(false);
  const [activeIssueHint, setActiveIssueHint] = useState<string | null>(null);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isBlocked = permission === 'denied';
  const isUnavailable = !isSupported || isBlocked;
  const isChecked = isSupported && !isBlocked && isSubscribed;
  const isDisabled = isLoading || isUnavailable;

  const clearHintTimer = useCallback(() => {
    if (hintTimerRef.current !== null) {
      clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearHintTimer();
    };
  }, [clearHintTimer]);

  const showTransientHint = useCallback(
    (message: string) => {
      clearHintTimer();
      setActiveIssueHint(message);
      hintTimerRef.current = setTimeout(() => {
        hintTimerRef.current = null;
        setActiveIssueHint(null);
        clearIssue();
      }, 3500);
    },
    [clearHintTimer, clearIssue]
  );

  useEffect(() => {
    if (isSubscribed) {
      setActiveIssueHint(null);
      clearHintTimer();
    }
  }, [isSubscribed, clearHintTimer]);

  useEffect(() => {
    if (isLoading || !lastIssue || isSubscribed) return;
    const hint = getIssueHintText(lastIssue);
    if (hint) {
      showTransientHint(hint);
    }
  }, [isLoading, lastIssue, isSubscribed, showTransientHint]);

  const handleToggle = () => {
    if (isDisabled) return;
    clearHintTimer();
    setActiveIssueHint(null);

    if (isChecked) {
      void unsubscribe();
    } else {
      void subscribe();
    }
  };

  let ariaLabel = isChecked
    ? 'Nonaktifkan notifikasi perangkat'
    : 'Aktifkan notifikasi perangkat';
  let tooltipText = isChecked
    ? 'Matikan notifikasi perangkat'
    : 'Nyalakan notifikasi perangkat';

  if (!isSupported) {
    ariaLabel = 'Notifikasi perangkat tidak didukung pada peramban ini';
    tooltipText = 'Browser tidak mendukung push';
  } else if (isBlocked) {
    ariaLabel = 'Izin notifikasi perangkat diblokir di pengaturan browser';
    tooltipText = 'Izin notifikasi diblokir di browser';
  } else if (isLoading) {
    ariaLabel = isChecked
      ? 'Sedang menonaktifkan notifikasi perangkat'
      : 'Sedang mengaktifkan notifikasi perangkat';
    tooltipText = 'Sedang memproses notifikasi...';
  }

  const visibleHint = activeIssueHint || (isUnavailable && showUnavailableHint ? tooltipText : null);

  const trackClass = isUnavailable
    ? 'opacity-40 cursor-not-allowed bg-muted-foreground/30'
    : isLoading
      ? 'bg-primary/25 ring-2 ring-primary/45 ring-offset-1 cursor-wait animate-pulse'
      : isChecked
        ? 'bg-primary cursor-pointer'
        : 'bg-muted-foreground/30 cursor-pointer';

  const knobPositionClass = isLoading
    ? 'translate-x-2.5'
    : isChecked
      ? 'translate-x-5'
      : 'translate-x-0';

  return (
    <div
      className={`relative inline-flex items-center gap-1.5 ${className}`}
      onMouseEnter={() => {
        if (isUnavailable) setShowUnavailableHint(true);
      }}
      onMouseLeave={() => setShowUnavailableHint(false)}
      onTouchStart={() => {
        if (isUnavailable) setShowUnavailableHint((prev) => !prev);
      }}
    >
      {isLoading && (
        <span
          data-testid="push-toggle-loading-indicator"
          className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-1.5 sm:px-2 py-0.5 text-[9.5px] sm:text-[10px] font-semibold text-primary whitespace-nowrap animate-pulse"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-primary animate-ping" aria-hidden="true" />
          <span>Memproses...</span>
        </span>
      )}

      <button
        id="push-notification-toggle-btn"
        type="button"
        role="switch"
        disabled={isDisabled}
        aria-checked={isChecked}
        aria-busy={isLoading}
        aria-label={ariaLabel}
        title={tooltipText}
        onFocus={() => {
          if (isUnavailable) setShowUnavailableHint(true);
        }}
        onBlur={() => setShowUnavailableHint(false)}
        onClick={handleToggle}
        className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full border-2 border-transparent transition-all duration-300 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${trackClass}`}
      >
        <span
          aria-hidden="true"
          className={`inline-flex h-5 w-5 items-center justify-center transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-300 ease-in-out ${knobPositionClass}`}
        >
          {isLoading && (
            <Loader2
              className="h-3.5 w-3.5 animate-spin text-primary stroke-[2.5]"
              aria-hidden="true"
            />
          )}
        </span>
      </button>

      {visibleHint && !isLoading && (
        <div
          role="tooltip"
          className="pointer-events-none absolute top-full right-0 mt-2 z-50 max-w-[220px] whitespace-normal rounded-md bg-foreground px-2.5 py-1 text-[11px] font-medium text-background shadow-md animate-in fade-in zoom-in-95 duration-150"
        >
          {visibleHint}
        </div>
      )}
    </div>
  );
}
