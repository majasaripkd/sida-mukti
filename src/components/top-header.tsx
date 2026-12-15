'use client';

import { useCallback, useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { useFormStatus } from 'react-dom';
import { LogOut, Bell, Check, Clock, Printer, Ticket, Volume2, VolumeX, Trash2, ChevronDown } from 'lucide-react';
import { logoutAction } from '@/server/actions';
import { Button } from '@/components/ui/button';
import { BluetoothPrinterDialog, type BluetoothPrinterStatus } from './pendaftaran/bluetooth-printer-dialog';
import { PublicDisplayDialog } from './pendaftaran/public-display-dialog';
import { AudioConfigDialog } from './queue/audio-config-dialog';
import { useAudioEnabled } from '@/hooks/use-audio-enabled';
import { PushNotificationControl } from './bidan/push-notification-control';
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

  // State untuk kontrol Meja Pendaftaran (Printer Bluetooth & Layar Publik Tiket)
  const [isPrinterOpen, setIsPrinterOpen] = useState<boolean>(false);
  const [printerStatus, setPrinterStatus] = useState<BluetoothPrinterStatus>('disconnected');
  const [printerDeviceName, setPrinterDeviceName] = useState<string | null>(null);
  const [isTicketOpen, setIsTicketOpen] = useState<boolean>(false);
  const [activeDisplayCount, setActiveDisplayCount] = useState<number>(0);

  // State dropdown tools khusus mobile (< md) untuk Meja Pendaftaran
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);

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

  // Gate on `mounted` so these flags are always false on the server,
  // eliminating the SSR ↔ client HTML mismatch (hydration error).
  // Fitur Layar Publik dan Konfigurasi Audio hanya disediakan terpusat pada modul Meja Pendaftaran
  const showAudioConfig = mounted && isPendaftaran;
  const showPublicDisplay = mounted && isPendaftaran;

  // State audio config pop-up (§2.4)
  const [isAudioConfigOpen, setIsAudioConfigOpen] = useState<boolean>(false);
  // Shared audio enabled state untuk menentukan ikon speaker (§2.5.2)
  const [audioEnabled] = useAudioEnabled();

  // 0. Mark component as mounted on the client to ungate pathname-dependent UI.
  useEffect(() => {
    setMounted(true);
  }, []);

  const handleClosePrinter = useCallback(() => {
    setIsPrinterOpen(false);
  }, []);

  const handlePrinterStatusChange = useCallback(
    (newStatus: BluetoothPrinterStatus, newDeviceName: string | null) => {
      setPrinterStatus(newStatus);
      setPrinterDeviceName(newDeviceName);
    },
    [],
  );

  const handleCloseTicket = useCallback(() => {
    setIsTicketOpen(false);
  }, []);

  const handleActiveDisplayCountChange = useCallback((count: number) => {
    setActiveDisplayCount(count);
  }, []);

  const handleCloseAudioConfig = useCallback(() => {
    setIsAudioConfigOpen(false);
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

  // 3. Status printer portabel Bluetooth dari sessionStorage
  useEffect(() => {
    if (!isPendaftaran || typeof window === 'undefined') return;
    const savedStatus = sessionStorage.getItem('bt_printer_status') as BluetoothPrinterStatus;
    const savedName = sessionStorage.getItem('bt_printer_name');
    if (savedStatus) setPrinterStatus(savedStatus);
    if (savedName) setPrinterDeviceName(savedName);
  }, [isPendaftaran]);

  // 4. Hitung jumlah display publik aktif secara periodik untuk badge Tiket (§2.4.3 & §2.4.4)
  useEffect(() => {
    if (!showPublicDisplay) return;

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

    const fetchActiveDisplays = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      safeAbortController(controller);
      controller = new AbortController();

      try {
        const res = await fetchClient('/api/v1/public-display/pairings', {
          cache: 'no-store',
          retries: 0,
          timeoutMs: 8_000,
          signal: controller.signal,
          errorContext: 'TopHeader.fetchActiveDisplays',
        });
        if (!res.ok) {
          consecutiveErrors += 1;
          return;
        }
        const items = (await res.json()) as Array<{ status: string }>;
        if (isMounted && !controller.signal.aborted && Array.isArray(items)) {
          consecutiveErrors = 0;
          const count = items.filter((p) => p.status === 'CONNECTED' || p.status === 'PAIRING').length;
          setActiveDisplayCount(count);
        }
      } catch {
        // Silent catch for background display polling
        consecutiveErrors += 1;
      }
    };

    const scheduleNext = () => {
      clearTimer();
      if (!isMounted) return;
      timerId = setTimeout(async () => {
        if (!isMounted) return;
        await fetchActiveDisplays();
        if (isMounted) scheduleNext();
      }, getPollDelay());
    };

    void fetchActiveDisplays().then(() => {
      if (isMounted) scheduleNext();
    });

    const handleVisibilityChange = () => {
      if (!isMounted) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        consecutiveErrors = 0;
        clearTimer();
        void fetchActiveDisplays().then(() => {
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
      void fetchActiveDisplays().then(() => {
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
  }, [showPublicDisplay]);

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

  // Tutup dropdown menu mobile Meja Pendaftaran saat klik di luar atau tekan Escape
  useEffect(() => {
    if (!isMobileMenuOpen) return;

    function handleClickOutside(e: MouseEvent | TouchEvent) {
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node)) {
        setIsMobileMenuOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setIsMobileMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMobileMenuOpen]);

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
        {/* Area Kiri: Greeting Dinamis, Waktu Real-Time, dan Dropdown Mobile Meja Pendaftaran (§2.1, §2.2) */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <HeaderClockAndGreeting />

          {/* Dropdown Khusus Mobile Meja Pendaftaran (< md) */}
          {isPendaftaran && (
            <div className="relative md:hidden shrink-0" ref={mobileMenuRef}>
              <button
                type="button"
                id="header-mobile-dropdown-btn"
                aria-label="Menu perangkat dan konfigurasi meja pendaftaran"
                aria-expanded={isMobileMenuOpen}
                onClick={() => setIsMobileMenuOpen((prev) => !prev)}
                className="relative inline-flex items-center justify-center h-6 w-6 rounded-full border border-border/60 bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground transition-all duration-200 active:scale-95 focus:outline-none focus-visible:ring-1 focus-visible:ring-primary"
              >
                <ChevronDown
                  size={13}
                  className={`transition-transform duration-200 ${isMobileMenuOpen ? 'rotate-180 text-foreground' : ''}`}
                />
                {/* Indikator status jika ada perangkat terhubung atau menghubungkan */}
                {printerStatus === 'connected' && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2 rounded-full bg-emerald-500 ring-1 ring-background animate-pulse" />
                )}
                {printerStatus === 'connecting' && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2 rounded-full bg-amber-500 ring-1 ring-background animate-ping" />
                )}
                {printerStatus === 'disconnected' && activeDisplayCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2 rounded-full bg-primary ring-1 ring-background" />
                )}
              </button>

              {/* Menu Dropdown Mobile */}
              {isMobileMenuOpen && (
                <div
                  id="header-mobile-menu-dropdown"
                  className="absolute right-[-10px] top-full mt-2 w-48 rounded-xl border border-border bg-background/95 backdrop-blur-md p-1.5 shadow-xl z-50 animate-in fade-in-50 zoom-in-95 duration-150 flex flex-col gap-1 max-w-[calc(100vw-24px)] origin-top-right"
                >
                  {/* 1. Printer Portabel Bluetooth */}
                  <button
                    type="button"
                    id="header-mobile-printer-btn"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      setIsPrinterOpen(true);
                    }}
                    className="flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-xs font-medium text-foreground hover:bg-muted/80 transition-colors text-left group active:scale-[0.98]"
                  >
                    <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border/60 bg-muted/50 group-hover:bg-background">
                      <Printer size={15} className="text-muted-foreground group-hover:text-foreground" />
                      <span
                        className={`absolute -top-0.5 -right-0.5 flex h-2 w-2 rounded-full ring-1 ring-background ${printerStatus === 'connected'
                          ? 'bg-emerald-500 animate-pulse'
                          : printerStatus === 'connecting'
                            ? 'bg-amber-500 animate-ping'
                            : 'bg-slate-400'
                          }`}
                      />
                    </div>
                    <div className="flex flex-col justify-center min-w-0 flex-1 text-left">
                      <span className="font-medium text-foreground text-xs leading-tight">Printer Portabel</span>
                      <span className="text-[10px] text-muted-foreground leading-tight">
                        {printerStatus === 'connected'
                          ? `Terhubung (${printerDeviceName || 'Aktif'})`
                          : printerStatus === 'connecting'
                            ? 'Menghubungkan…'
                            : 'Tidak Terhubung'}
                      </span>
                    </div>
                  </button>

                  {/* 2. Layar Publik Tiket (TV / Proyektor Wi-Fi) */}
                  {showPublicDisplay && (
                    <button
                      type="button"
                      id="header-mobile-tiket-btn"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        setIsTicketOpen(true);
                      }}
                      className="flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-xs font-medium text-foreground hover:bg-muted/80 transition-colors text-left group active:scale-[0.98]"
                    >
                      <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border/60 bg-muted/50 group-hover:bg-background">
                        <Ticket size={15} className="text-muted-foreground group-hover:text-foreground" />
                        {activeDisplayCount > 0 && (
                          <span className="absolute -top-1 -right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-0.5 text-[8px] font-extrabold text-primary-foreground shadow-xs">
                            {activeDisplayCount}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-col justify-center min-w-0 flex-1 text-left">
                        <span className="font-medium text-foreground text-xs leading-tight">Layar Publik</span>
                        <span className="text-[10px] text-muted-foreground leading-tight">
                          {activeDisplayCount > 0 ? `${activeDisplayCount} TV Terhubung` : 'Hubungkan Wi-Fi'}
                        </span>
                      </div>
                    </button>
                  )}

                  {/* 3. Konfigurasi Audio Panggilan Antrean */}
                  {showAudioConfig && (
                    <button
                      type="button"
                      id="header-mobile-speaker-btn"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        setIsAudioConfigOpen(true);
                      }}
                      className="flex items-center gap-3 w-full rounded-lg px-2.5 py-2 text-xs font-medium text-foreground hover:bg-muted/80 transition-colors text-left group active:scale-[0.98]"
                    >
                      <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border/60 bg-muted/50 group-hover:bg-background">
                        {audioEnabled ? (
                          <Volume2 size={15} className="text-primary" />
                        ) : (
                          <VolumeX size={15} className="text-muted-foreground" />
                        )}
                      </div>
                      <div className="flex flex-col justify-center min-w-0 flex-1 text-left">
                        <span className="font-medium text-foreground text-xs leading-tight">Audio</span>
                        <span className="text-[10px] text-muted-foreground leading-tight">
                          {audioEnabled ? 'Audio Aktif' : 'Audio Nonaktif'}
                        </span>
                      </div>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Area Kanan Top Header (§2.4) — Row 1 di mobile, Row 1-2 di desktop */}
        <div className="row-span-1 md:row-span-2 flex items-center gap-1 sm:gap-2 md:gap-3 justify-end shrink-0">
          {/* KONTROL KHUSUS MEJA PENDAFTARAN: Printer Portabel Bluetooth (§2.4.2) */}
          {isPendaftaran && (
            <div className="relative hidden md:inline-flex">
              <button
                type="button"
                id="header-printer-btn"
                aria-label="Printer Portabel Bluetooth"
                onClick={() => setIsPrinterOpen(true)}
                onMouseEnter={() => setActiveTooltip('printer')}
                onMouseLeave={() => setActiveTooltip(null)}
                onFocus={() => setActiveTooltip('printer')}
                onBlur={() => setActiveTooltip(null)}
                onTouchStart={() => setActiveTooltip(activeTooltip === 'printer' ? null : 'printer')}
                className="relative inline-flex items-center justify-center rounded-lg p-1 sm:p-2 text-muted-foreground transition-all duration-300 ease-in-out hover:bg-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-95"
              >
                <Printer size={16} className="sm:w-5 sm:h-5" />
                {/* Indikator status Bluetooth */}
                <span
                  className={`absolute -top-0.5 -right-0.5 flex h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full ring-2 ring-background ${printerStatus === 'connected'
                    ? 'bg-emerald-500 animate-pulse'
                    : printerStatus === 'connecting'
                      ? 'bg-amber-500 animate-ping'
                      : 'bg-slate-400'
                    }`}
                />
              </button>

              {/* Tooltip Hover/Touch (§4.3) */}
              {activeTooltip === 'printer' && (
                <div
                  role="tooltip"
                  className="pointer-events-none absolute top-full right-0 mt-2 z-50 whitespace-nowrap rounded bg-foreground px-2 py-1 text-xs font-medium text-background shadow-md animate-in fade-in zoom-in-95 duration-150"
                >
                  Printer Portabel (Bluetooth):{' '}
                  {printerStatus === 'connected'
                    ? `Terhubung (${printerDeviceName || 'Aktif'})`
                    : printerStatus === 'connecting'
                      ? 'Menghubungkan…'
                      : 'Tidak Terhubung'}
                </div>
              )}
            </div>
          )}

          {/* KONTROL LAYAR PUBLIK TIKET (TV / Proyektor Wi-Fi) (§2.4.3 & §2.4.4) */}
          {showPublicDisplay && (
            <div className="relative hidden md:inline-flex">
              <button
                type="button"
                id="header-tiket-btn"
                aria-label="Koneksi Layar Publik Tiket TV atau Proyektor"
                onClick={() => setIsTicketOpen(true)}
                onMouseEnter={() => setActiveTooltip('tiket')}
                onMouseLeave={() => setActiveTooltip(null)}
                onFocus={() => setActiveTooltip('tiket')}
                onBlur={() => setActiveTooltip(null)}
                onTouchStart={() => setActiveTooltip(activeTooltip === 'tiket' ? null : 'tiket')}
                className="relative inline-flex items-center justify-center rounded-lg p-1 sm:p-2 text-muted-foreground transition-all duration-300 ease-in-out hover:bg-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-95"
              >
                <Ticket size={16} className="sm:w-5 sm:h-5" />
                {/* Badge indikator display terpasang */}
                {activeDisplayCount > 0 && (
                  <span
                    id="header-tiket-badge"
                    className="absolute -top-1 -right-1 flex h-3.5 min-w-3.5 sm:h-4 sm:min-w-4 items-center justify-center rounded-full bg-primary px-0.5 sm:px-1 text-[8px] sm:text-[9px] font-extrabold text-primary-foreground shadow-xs"
                  >
                    {activeDisplayCount}
                  </span>
                )}
              </button>

              {/* Tooltip Hover/Touch (§4.3) */}
              {activeTooltip === 'tiket' && (
                <div
                  role="tooltip"
                  className="pointer-events-none absolute top-full right-0 mt-2 z-50 whitespace-nowrap rounded bg-foreground px-2 py-1 text-xs font-medium text-background shadow-md animate-in fade-in zoom-in-95 duration-150"
                >
                  Layar Publik (TV/Proyektor):{' '}
                  {activeDisplayCount > 0
                    ? `${activeDisplayCount} Terhubung`
                    : 'Hubungkan via Wi-Fi'}
                </div>
              )}
            </div>
          )}

          {/* KONTROL AUDIO PANGGILAN ANTREAN (§2.4 & §2.5) */}
          {showAudioConfig && (
            <div className="relative hidden md:inline-flex">
              <button
                type="button"
                id="header-speaker-btn"
                aria-label="Konfigurasi audio panggilan antrean"
                onClick={() => setIsAudioConfigOpen(true)}
                onMouseEnter={() => setActiveTooltip('speaker')}
                onMouseLeave={() => setActiveTooltip(null)}
                onFocus={() => setActiveTooltip('speaker')}
                onBlur={() => setActiveTooltip(null)}
                onTouchStart={() => setActiveTooltip(activeTooltip === 'speaker' ? null : 'speaker')}
                className="inline-flex items-center justify-center rounded-lg p-1 sm:p-2 text-muted-foreground transition-all duration-300 ease-in-out hover:bg-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-95"
              >
                {audioEnabled ? (
                  <Volume2 size={16} className="text-primary sm:w-5 sm:h-5" aria-hidden="true" />
                ) : (
                  <VolumeX size={16} className="text-muted-foreground sm:w-5 sm:h-5" aria-hidden="true" />
                )}
              </button>

              {/* Tooltip Hover/Touch (§4.3 _Global/03.md) */}
              {activeTooltip === 'speaker' && (
                <div
                  role="tooltip"
                  className="pointer-events-none absolute top-full right-0 mt-2 z-50 whitespace-nowrap rounded bg-foreground px-2 py-1 text-xs font-medium text-background shadow-md animate-in fade-in zoom-in-95 duration-150"
                >
                  {audioEnabled ? 'Audio Aktif — Konfigurasi' : 'Audio Nonaktif — Konfigurasi'}
                </div>
              )}
            </div>
          )}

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

        {/* Area Subjudul / Ucapan Canonical (Row 2, Spans full width on mobile, Col 1 on desktop) (§2.3) */}
        <p
          id="header-canonical-subtitle"
          className="col-span-2 md:col-span-1 text-[10px] sm:text-xs text-muted-foreground mt-0.5 md:mt-1 leading-tight sm:leading-normal truncate sm:whitespace-normal"
        >
          {ucapanCanonical}
        </p>
      </header>

      {/* Dialog Printer Portabel Bluetooth (§2.4.2) */}
      {isPendaftaran && (
        <BluetoothPrinterDialog
          isOpen={isPrinterOpen}
          onClose={handleClosePrinter}
          onStatusChange={handlePrinterStatusChange}
        />
      )}

      {/* Dialog Layar Publik Tiket Wi-Fi (§2.4.3 & §2.4.4) */}
      {showPublicDisplay && (
        <PublicDisplayDialog
          isOpen={isTicketOpen}
          onClose={handleCloseTicket}
          onActiveCountChange={handleActiveDisplayCountChange}
        />
      )}

      {/* Dialog Konfigurasi Audio Panggilan Antrean Kluster 2 / Kluster 3 / Pendaftaran (§2.4) */}
      {showAudioConfig && (
        <AudioConfigDialog
          isOpen={isAudioConfigOpen}
          onClose={handleCloseAudioConfig}
        />
      )}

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
