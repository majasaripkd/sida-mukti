'use client';

import { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { useFormStatus } from 'react-dom';
import { LogOut, Bell, Check, Clock, Trash2 } from 'lucide-react';
import { logoutAction } from '@/server/actions';
import { Button } from '@/components/ui/button';
import { PushNotificationControl } from './bidan/push-notification-control';
import { DashboardSyncControl } from './queue/dashboard-sync-control';
import { useHeaderSync } from './header-sync-provider';
import { fetchClient, isAbortError, normalizeClientError, safeAbortController } from '@/lib/fetch-client';


/**
 * Mengambil jam saat ini dalam timezone canonical Asia/Jakarta (0-23).
 */
export function getJakartaHour(date: Date = new Date()): number {
  const str = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    hour: 'numeric',
    hour12: false,
    hourCycle: 'h23',
  }).format(date);
  return parseInt(str, 10) % 24;
}

/**
 * Menghitung teks sapaan dinamis berdasarkan pembagian waktu resmi aplikasi
 * (_Global/03.md §3.1 & _Spesifik/Pendaftaran_Dashboard.md §2.3):
 * 1. 04.00–10.59 → Selamat Pagi
 * 2. 11.00–14.59 → Selamat Siang
 * 3. 15.00–17.59 → Selamat Sore
 * 4. 18.00–03.59 → Selamat Malam
 */
export function getGreetingByHour(hour: number): string {
  if (hour >= 4 && hour < 11) {
    return 'Selamat Pagi';
  }
  if (hour >= 11 && hour < 15) {
    return 'Selamat Siang';
  }
  if (hour >= 15 && hour < 18) {
    return 'Selamat Sore';
  }
  return 'Selamat Malam';
}

/**
 * Format tanggal dan waktu canonical Asia/Jakarta.
 * Mengembalikan Hari, Tanggal, dan Jam:Menit:Detik WIB.
 */
export function formatJakartaDateTime(date: Date = new Date()): { dayDate: string; time: string } {
  const dayDateFormatter = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const timeFormatter = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    hourCycle: 'h23',
  });

  return {
    dayDate: dayDateFormatter.format(date),
    time: `${timeFormatter.format(date).replace(/\./g, ':')} WIB`,
  };
}

/**
 * Format timestamp notifikasi dalam timezone canonical Asia/Jakarta.
 * Mengembalikan objek waktu (jam:menit WIB) dan tanggal (DD MMMM YYYY).
 * Contoh: { time: "16.13 WIB", date: "19 September 2026" }
 */
export function formatNotificationTimestamp(dateInput: string | Date): { time: string; date: string } {
  try {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) {
      return { time: '- WIB', date: '-' };
    }

    const time = `${d.toLocaleTimeString('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
    })} WIB`;

    const date = d.toLocaleDateString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    return { time, date };
  } catch {
    return { time: '- WIB', date: '-' };
  }
}

export interface NotificationItem {
  id: number;
  isi_notifikasi: string;
  status_baca: boolean;
  created_at: string;
}

function LogoutButton({
  activeTooltip,
  setActiveTooltip,
}: {
  activeTooltip: string | null;
  setActiveTooltip: (val: string | null) => void;
}) {
  const { pending } = useFormStatus();

  return (
    <div className="relative">
      <button
        type="submit"
        id="logout-btn"
        aria-label="Keluar dari sesi"
        disabled={pending}
        onMouseEnter={() => setActiveTooltip('logout')}
        onMouseLeave={() => setActiveTooltip(null)}
        onFocus={() => setActiveTooltip('logout')}
        onBlur={() => setActiveTooltip(null)}
        onTouchStart={() => setActiveTooltip(activeTooltip === 'logout' ? null : 'logout')}
        className="inline-flex items-center justify-center rounded-lg p-1 sm:p-2 text-muted-foreground transition-all duration-300 ease-in-out hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {pending ? (
          <span className="h-4 w-4 sm:h-5 sm:w-5 animate-spin rounded-full border-2 border-red-600 border-t-transparent duration-300" />
        ) : (
          <LogOut size={16} className="sm:w-5 sm:h-5" />
        )}
      </button>

      {/* Tooltip Hover/Touch (§4.3) */}
      {activeTooltip === 'logout' && (
        <div
          role="tooltip"
          className="pointer-events-none absolute top-full right-0 mt-2 z-50 whitespace-nowrap rounded bg-foreground px-2 py-1 text-xs font-medium text-background shadow-md animate-in fade-in zoom-in-95 duration-150"
        >
          Keluar Sesi
        </div>
      )}
    </div>
  );
}

function HeaderClockAndGreeting() {
  const [greeting, setGreeting] = useState<string>(() =>
    getGreetingByHour(getJakartaHour())
  );
  const [timeInfo, setTimeInfo] = useState<{ dayDate: string; time: string }>({
    dayDate: '',
    time: '',
  });

  // 1. Client-Side Real-Time Clock & Dynamic Greeting (§2.2 & §2.3)
  useEffect(() => {
    const updateTimeAndGreeting = () => {
      const now = new Date();
      const currentHour = getJakartaHour(now);
      setGreeting(getGreetingByHour(currentHour));
      setTimeInfo(formatJakartaDateTime(now));
    };

    updateTimeAndGreeting();
    const timer = setInterval(updateTimeAndGreeting, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <h1
        id="header-greeting"
        suppressHydrationWarning
        className="text-[11px] xs:text-xs sm:text-base md:text-lg font-bold tracking-tight text-foreground whitespace-nowrap shrink-0"
      >
        {greeting}
      </h1>
      {/* Real-time Clock Info di sisi Client (§2.2 & _Global/02.md §17.1) */}
      {timeInfo.time && (
        <div
          id="header-realtime-clock"
          className="flex items-center gap-1 sm:gap-1.5 text-[8.5px] min-[360px]:text-[9px] min-[390px]:text-[10px] sm:text-xs text-muted-foreground bg-muted/50 px-2 sm:px-2.5 py-0.5 rounded-full border border-border/50 whitespace-nowrap shrink-0"
        >
          <Clock size={10} className="text-primary shrink-0 sm:w-3 sm:h-3" />
          <span className="whitespace-nowrap">{timeInfo.dayDate}</span>
          <span className="font-semibold text-foreground shrink-0">• {timeInfo.time}</span>
        </div>
      )}
    </>
  );
}

interface TopHeaderProps {
  title?: string;
  moduleType?: 'bidan' | 'pendaftaran' | 'kluster-2' | 'kluster-3';
}

export function TopHeader({ title, moduleType }: Readonly<TopHeaderProps> = {}) {
  const pathname = usePathname();
  const headerSync = useHeaderSync();
  // Prevent SSR/client hydration mismatch: module-context buttons depend on
  // pathname which is null on the server but set on the client.
  const [mounted, setMounted] = useState<boolean>(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isNotifOpen, setIsNotifOpen] = useState<boolean>(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [isDeletingNotif, setIsDeletingNotif] = useState<boolean>(false);
  const isDeleteModalOpenRef = useRef<boolean>(false);
  isDeleteModalOpenRef.current = isDeleteModalOpen;
  const deleteModalRef = useRef<HTMLDivElement>(null);
  const [activeTooltip, setActiveTooltip] = useState<string | null>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  // Penentuan konteks modul
  const isPendaftaran =
    moduleType === 'pendaftaran' ||
    title === 'Meja Pendaftaran' ||
    Boolean(pathname?.startsWith('/meja-pendaftaran'));

  const isBidan =
    moduleType === 'bidan' ||
    title === 'Bidan' ||
    Boolean(pathname?.startsWith('/bidan'));

  // Deteksi konteks Meja Kluster 2 atau Kluster 3 (§2.4)
  const isKluster3 =
    moduleType === 'kluster-3' ||
    title === 'Meja Kluster 3' ||
    Boolean(pathname?.startsWith('/meja-kluster-3'));

  const isKluster2 =
    moduleType === 'kluster-2' ||
    title === 'Meja Kluster 2' ||
    Boolean(pathname?.startsWith('/meja-kluster-2'));

  // 0. Mark component as mounted on the client to ungate pathname-dependent UI.
  useEffect(() => {
    setMounted(true);
  }, []);

  // 2. Fetch Notifikasi khusus Modul Bidan
  useEffect(() => {
    if (!isBidan) return;

    let isMounted = true;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let controller: AbortController | null = null;
    let consecutiveErrors = 0;

    const clearTimer = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    };

    const getPollDelay = () => {
      const base = consecutiveErrors > 0 ? Math.min(10_000 * 2 ** (consecutiveErrors - 1), 30_000) : 10_000;
      return typeof document !== 'undefined' && document.hidden ? Math.max(base, 30_000) : base;
    };

    const fetchNotifications = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      safeAbortController(controller);
      controller = new AbortController();

      try {
        const res = await fetchClient('/api/bidan/notifikasi', {
          cache: 'no-store',
          retries: 0,
          timeoutMs: 8_000,
          signal: controller.signal,
          errorContext: 'TopHeader.fetchNotifications',
        });
        if (!res.ok) {
          consecutiveErrors += 1;
          return;
        }
        const data = await res.json();
        if (isMounted && !controller.signal.aborted && data) {
          consecutiveErrors = 0;
          setUnreadCount(data.unreadCount ?? 0);
          setNotifications(data.items ?? []);
        }
      } catch {
        // Silent catch for background notification polling
        consecutiveErrors += 1;
      }
    };

    const scheduleNext = () => {
      clearTimer();
      if (!isMounted) return;
      timerId = setTimeout(async () => {
        if (!isMounted) return;
        await fetchNotifications();
        if (isMounted) scheduleNext();
      }, getPollDelay());
    };

    void fetchNotifications().then(() => {
      if (isMounted) scheduleNext();
    });

    const handleVisibilityChange = () => {
      if (!isMounted) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        consecutiveErrors = 0;
        clearTimer();
        void fetchNotifications().then(() => {
          if (isMounted) scheduleNext();
        });
      } else {
        scheduleNext();
      }
    };

    const handleOnline = () => {
      if (!isMounted) return;
      consecutiveErrors = 0;
      clearTimer();
      void fetchNotifications().then(() => {
        if (isMounted) scheduleNext();
      });
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    return () => {
      isMounted = false;
      clearTimer();
      safeAbortController(controller);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, [isBidan]);

  // Tutup dropdown notifikasi saat klik di luar
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (isDeleteModalOpenRef.current) return;
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setIsNotifOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Menutup modal konfirmasi hapus notifikasi saat menekan tombol Escape
  useEffect(() => {
    if (!isDeleteModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeletingNotif) {
        setIsDeleteModalOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isDeleteModalOpen, isDeletingNotif]);

  const handleDeleteAllNotifications = async () => {
    setIsDeletingNotif(true);
    try {
      const res = await fetch('/api/bidan/notifikasi', {
        method: 'DELETE',
        signal:
          typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
            ? AbortSignal.timeout(15_000)
            : undefined,
      });
      if (res.ok) {
        setNotifications([]);
        setUnreadCount(0);
        setIsDeleteModalOpen(false);
      } else {
        console.warn('[TopHeader.deleteNotifications] HTTP', res.status);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        const normalized = normalizeClientError(
          err,
          'Gagal menghapus notifikasi.',
          'TopHeader.deleteNotifications',
        );
        console.warn('[TopHeader.deleteNotifications]', normalized.message);
      }
    } finally {
      setIsDeletingNotif(false);
    }
  };

  const handleToggleNotif = async () => {
    const nextState = !isNotifOpen;
    setIsNotifOpen(nextState);

    if (nextState && unreadCount > 0) {
      setUnreadCount(0);
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, status_baca: true }))
      );

      try {
        await fetchClient('/api/bidan/notifikasi', {
          method: 'PATCH',
          errorContext: 'TopHeader.markNotificationsRead',
        });
      } catch (err) {
        console.warn('Failed to update status_baca:', err);
      }
    }
  };

  // Teks ucapan canonical sesuai spesifikasi masing-masing modul
  let ucapanCanonical = 'Desa Sehat, Warga Bahagia.';
  if (isPendaftaran) {
    // _Spesifik/Pendaftaran_Dashboard.md §2.3
    ucapanCanonical = 'Senyum Anda, Kenyamanan Warga.';
  } else if (isKluster3) {
    // _Spesifik/Kluster3_Dashboard.md §2.1
    ucapanCanonical = 'Ruang Nyaman untuk Lansia Bahagia.';
  } else if (isKluster2 || !isBidan) {
    // _Spesifik/Kluster2_Dashboard.md §2.1
    ucapanCanonical = 'Ibu Sehat, Anak Tumbuh Tangguh.';
  }

  return (
    <>
      <header className="sticky top-0 z-30 grid grid-cols-[1fr_auto] items-center border-b bg-background/95 backdrop-blur-md px-2.5 sm:px-4 md:px-6 py-1.5 sm:py-2 md:py-3 md:h-20 min-h-14 sm:min-h-16 shadow-xs transition-all gap-x-1.5 sm:gap-x-3">
        {/* Area Kiri: Greeting Dinamis dan Waktu Real-Time (§2.1, §2.2) */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <HeaderClockAndGreeting />
        </div>

        {/* Area Kanan Top Header (§2.4) — Row 1 di mobile, Row 1-2 di desktop */}
        <div className="row-span-1 md:row-span-2 flex items-center gap-1 sm:gap-2 md:gap-3 justify-end shrink-0">
          {/* KONTROL KHUSUS MODUL BIDAN: Lonceng Notifikasi */}
          {isBidan && (
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                id="notifikasi-bell-btn"
                aria-label="Pemberitahuan notifikasi"
                aria-expanded={isNotifOpen}
                onClick={handleToggleNotif}
                onMouseEnter={() => setActiveTooltip('notifikasi')}
                onMouseLeave={() => setActiveTooltip(null)}
                onFocus={() => setActiveTooltip('notifikasi')}
                onBlur={() => setActiveTooltip(null)}
                onTouchStart={() => setActiveTooltip(activeTooltip === 'notifikasi' ? null : 'notifikasi')}
                className="relative inline-flex items-center justify-center rounded-lg p-1 sm:p-2 text-muted-foreground transition-all duration-300 ease-in-out hover:bg-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-95"
              >
                <Bell size={16} className="sm:w-5 sm:h-5" />
                {unreadCount > 0 && (
                  <span
                    id="notifikasi-badge"
                    aria-label={`${unreadCount} pemberitahuan baru`}
                    className="absolute -top-1 -right-1 flex h-4 min-w-4 sm:h-5 sm:min-w-5 items-center justify-center rounded-full bg-red-600 px-0.5 sm:px-1 text-[8px] sm:text-[10px] font-extrabold text-white shadow-xs animate-pulse"
                  >
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {activeTooltip === 'notifikasi' && !isNotifOpen && (
                <div
                  role="tooltip"
                  className="pointer-events-none absolute top-full right-0 mt-2 z-50 whitespace-nowrap rounded bg-foreground px-2 py-1 text-xs font-medium text-background shadow-md animate-in fade-in zoom-in-95 duration-150"
                >
                  Notifikasi {unreadCount > 0 ? `(${unreadCount} baru)` : ''}
                </div>
              )}

              {isNotifOpen && (
                <div
                  id="notifikasi-dropdown"
                  className="absolute right-[-1.5rem] sm:right-0 top-full mt-2 w-[calc(100vw-1.75rem)] max-w-80 sm:w-96 sm:max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-background p-3 shadow-xl z-50 animate-in fade-in-50 zoom-in-95 duration-150"
                >
                  <div className="flex items-center justify-between gap-2 border-b pb-2 mb-2 whitespace-nowrap">
                    <span className="font-semibold text-sm text-foreground">Pemberitahuan</span>
                    <span className="flex items-center gap-2 shrink-0">
                      <PushNotificationControl />
                      <button
                        type="button"
                        id="btn-hapus-semua-notifikasi"
                        aria-label="Hapus semua notifikasi"
                        title="Hapus semua notifikasi"
                        onClick={() => setIsDeleteModalOpen(true)}
                        className="rounded-md p-1.5 text-muted-foreground transition-all duration-200 hover:bg-destructive/10 hover:text-destructive active:scale-95 cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </span>
                  </div>

                  <div className="max-h-80 overflow-y-auto space-y-2">

                    {notifications.length === 0 ? (
                      <p className="text-center py-6 text-xs text-muted-foreground">
                        Tidak ada pemberitahuan baru
                      </p>
                    ) : (
                      notifications.map((n) => {
                        const notifTime = formatNotificationTimestamp(n.created_at);
                        return (
                          <div
                            key={n.id}
                            className={`p-2.5 rounded-lg text-xs transition-colors border ${n.status_baca
                              ? 'bg-muted/30 border-transparent text-muted-foreground'
                              : 'bg-primary/5 border-primary/20 text-foreground font-medium'
                              }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p>{n.isi_notifikasi}</p>
                              {n.status_baca && (
                                <Check size={14} className="text-muted-foreground shrink-0 mt-0.5" />
                              )}
                            </div>
                            <span className="text-[10px] text-muted-foreground flex items-center gap-1.5 mt-1">
                              <span>{notifTime.time}</span>
                              <span aria-hidden="true">•</span>
                              <span>{notifTime.date}</span>
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Ikon 2.4.1: Logout Sesi Pengguna */}
          <form action={logoutAction}>
            <LogoutButton activeTooltip={activeTooltip} setActiveTooltip={setActiveTooltip} />
          </form>
        </div>

        {/* Area Subjudul / Ucapan Canonical + Kontrol Sinkronisasi Tunggal (Row 2) (§2.3) */}
        <div className="col-span-2 md:col-span-1 flex items-center justify-between sm:justify-start gap-2 sm:gap-2.5 mt-0.5 md:mt-1 min-w-0">
          <p
            id="header-canonical-subtitle"
            className="text-[10px] sm:text-xs text-muted-foreground leading-tight sm:leading-normal truncate min-w-0"
          >
            {ucapanCanonical}
          </p>

          {headerSync && (
            <DashboardSyncControl
              variant="navbar"
              buttonId={headerSync.buttonId}
              connectionText={headerSync.connectionText}
              isLoading={headerSync.isLoading}
              isOnline={headerSync.isOnline}
              isReconnecting={headerSync.isReconnecting}
              onRefresh={headerSync.onRefresh}
              refreshLabel={headerSync.refreshLabel}
              suffixText={
                headerSync.lastSyncTime ? (
                  <span>
                    • <span className="hidden sm:inline">Diperbarui: </span>
                    {headerSync.lastSyncTime} WIB
                  </span>
                ) : undefined
              }
            />
          )}
        </div>
      </header>

      {/* Pop-up Card Konfirmasi Hapus Semua Notifikasi */}
      {mounted && isDeleteModalOpen && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="hapus-notif-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-md p-4 animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isDeletingNotif) {
              setIsDeleteModalOpen(false);
            }
          }}
        >
          <div
            ref={deleteModalRef}
            className="w-full max-w-xs rounded-2xl bg-card p-6 shadow-2xl border border-border text-card-foreground animate-in zoom-in-95 duration-200"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-950/50 dark:text-red-400">
                <Trash2 className="h-5 w-5" />
              </div>
              <p id="hapus-notif-dialog-title" className="text-sm font-medium text-foreground">
                Hapus semua notifikasi?
              </p>
            </div>

            <div className="mt-4 flex justify-end gap-2.5">
              <Button
                id="btn-batal-hapus-notifikasi"
                type="button"
                variant="outline"
                onClick={() => setIsDeleteModalOpen(false)}
                disabled={isDeletingNotif}
              >
                Tidak
              </Button>
              <Button
                id="btn-konfirmasi-hapus-notifikasi"
                type="button"
                variant="danger"
                onClick={handleDeleteAllNotifications}
                isLoading={isDeletingNotif}
                loadingLabel="Menghapus..."
              >
                Ya
              </Button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
