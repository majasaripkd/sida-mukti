'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useFormStatus } from 'react-dom';
import { LogOut, Clock, UserCheck } from 'lucide-react';
import { logoutAction } from '@/server/actions';
import { performClientLogoutCleanup } from '@/lib/screening-draft';
import { DashboardSyncControl } from './queue/dashboard-sync-control';
import { useHeaderSync } from './header-sync-provider';
import { usePetugasAktifOptional } from './petugas-aktif-provider';
import type { NotificationItem } from './bidan/bidan-notifications-provider';

export type { NotificationItem };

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

function LogoutButton({
  activeTooltip,
  setActiveTooltip,
  isLoggingOut,
}: {
  activeTooltip: string | null;
  setActiveTooltip: (val: string | null) => void;
  isLoggingOut?: boolean;
}) {
  const { pending } = useFormStatus();
  const busy = pending || Boolean(isLoggingOut);

  return (
    <div className="relative">
      <button
        type="submit"
        id="logout-btn"
        aria-label="Keluar dari sesi"
        disabled={busy}
        onMouseEnter={() => setActiveTooltip('logout')}
        onMouseLeave={() => setActiveTooltip(null)}
        onFocus={() => setActiveTooltip('logout')}
        onBlur={() => setActiveTooltip(null)}
        onTouchStart={() => setActiveTooltip(activeTooltip === 'logout' ? null : 'logout')}
        className="inline-flex items-center justify-center rounded-lg p-1 sm:p-2 text-muted-foreground transition-all duration-300 ease-in-out hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {busy ? (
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
        className="text-[11px] sm:text-base md:text-lg font-bold tracking-tight text-foreground whitespace-nowrap shrink-0"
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
  /** Slot opsional di pojok kanan atas untuk Avatar akun pada tampilan tablet/mobile (< lg). */
  accountSlot?: ReactNode;
}

export function TopHeader({ title, moduleType, accountSlot }: Readonly<TopHeaderProps> = {}) {
  const pathname = usePathname();
  const headerSync = useHeaderSync();
  const petugasCtx = usePetugasAktifOptional();
  const [activeTooltip, setActiveTooltip] = useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogoutSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await performClientLogoutCleanup({ unsubscribePush: false });
      await logoutAction();
    } catch (error) {
      // Abaikan error NEXT_REDIRECT dari Server Action agar navigasi tetap berjalan
      if (
        typeof error === 'object' &&
        error !== null &&
        'digest' in error &&
        typeof (error as { digest?: unknown }).digest === 'string' &&
        String((error as { digest: string }).digest).startsWith('NEXT_REDIRECT')
      ) {
        return;
      }
      setIsLoggingOut(false);
    }
  };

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
    <header
      className={`sticky top-0 z-30 grid grid-cols-[minmax(0,1fr)_auto] items-center border-b bg-background/95 backdrop-blur-md px-2.5 sm:px-4 md:px-6 py-1.5 sm:py-2 md:py-3 md:h-20 md:content-center min-h-14 sm:min-h-16 shadow-xs transition-all gap-x-1.5 sm:gap-x-3 md:gap-x-2.5 lg:gap-x-3 ${
        isBidan
          ? 'md:grid-cols-[auto_minmax(0,1fr)_auto] lg:grid-cols-[auto_minmax(0,1fr)]'
          : 'md:grid-cols-[auto_minmax(0,1fr)_auto]'
      }`}
    >
      {/* Area Kiri: Greeting Dinamis dan Waktu Real-Time (§2.1, §2.2) */}
      <div className="col-start-1 row-start-1 flex items-center gap-1.5 sm:gap-2 min-w-0">
        <HeaderClockAndGreeting />
      </div>

      {/* Area Kanan Top Header (§2.4) — Row 1 di mobile, Row 1-2 di tablet/desktop */}
      <div
        className={`col-start-2 row-start-1 md:col-start-3 md:row-span-2 flex items-center gap-1 sm:gap-2 md:gap-2.5 justify-end shrink-0 ${
          isBidan ? 'lg:hidden' : ''
        }`}
      >
        {isBidan ? (
          accountSlot
        ) : (
          <>
            {petugasCtx && (
              <button
                type="button"
                id="header-ganti-petugas-btn"
                onClick={petugasCtx.openModal}
                className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-2.5 py-1 text-xs font-medium text-emerald-900 hover:bg-emerald-100/90 transition-colors max-w-[210px] lg:max-w-[280px] shrink-0"
              >
                <UserCheck size={13} className="text-emerald-600 shrink-0" />
                <span className="truncate">
                  {petugasCtx.petugasAktif
                    ? `Petugas: ${petugasCtx.petugasAktif.namaSnapshot}`
                    : 'Pilih Petugas'}
                </span>
                <span className="text-emerald-700 font-semibold shrink-0">
                  • Ganti
                </span>
              </button>
            )}
            {/* Ikon 2.4.1: Logout Sesi Pengguna (non-Bidan tetap di TopHeader) */}
            <form action={logoutAction} onSubmit={handleLogoutSubmit}>
              <LogoutButton
                activeTooltip={activeTooltip}
                setActiveTooltip={setActiveTooltip}
                isLoggingOut={isLoggingOut}
              />
            </form>
          </>
        )}
      </div>

      {/* Wrapper Baris 2 di < md; md:contents menempatkan slogan di baris 2 dan kontrol sinkron tunggal di baris 1 kanan pill waktu pada md+ */}
      <div className="col-span-2 row-start-2 flex items-center justify-between gap-2 mt-0.5 min-w-0 md:contents">
        <p
          id="header-canonical-subtitle"
          className="text-[10px] sm:text-xs text-muted-foreground leading-tight sm:leading-normal truncate min-w-0 md:col-start-1 md:col-span-2 md:row-start-2 md:mt-1"
        >
          {ucapanCanonical}
        </p>

        {headerSync && (
          <div className="flex items-center shrink-0 md:col-start-2 md:row-start-1 md:justify-self-start md:mt-0">
            <span
              aria-hidden="true"
              className="hidden md:block h-4 w-px bg-border shrink-0 md:mr-2.5 lg:mr-3"
            />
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
          </div>
        )}
      </div>

      {/* Mobile Petugas Pill (khusus meja pelayanan non-Bidan, rapi tanpa menabrak jam/sync/logout) */}
      {!isBidan && petugasCtx && (
        <div className="col-span-2 row-start-3 mt-1 flex items-center md:hidden min-w-0">
          <button
            type="button"
            id="header-ganti-petugas-btn-mobile"
            onClick={petugasCtx.openModal}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/85 px-2.5 py-0.5 text-[10px] font-medium text-emerald-900 hover:bg-emerald-100 transition-colors max-w-full"
          >
            <UserCheck size={11} className="text-emerald-600 shrink-0" />
            <span className="truncate">
              {petugasCtx.petugasAktif
                ? `Petugas: ${petugasCtx.petugasAktif.namaSnapshot}`
                : 'Pilih Petugas'}
            </span>
            <span className="text-emerald-700 font-semibold shrink-0">• Ganti</span>
          </button>
        </div>
      )}
    </header>
  );
}
