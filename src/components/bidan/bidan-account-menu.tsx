'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFormStatus } from 'react-dom';
import {
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  KeyRound,
  LogOut,
  ScrollText,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';

import { logoutAction } from '@/server/actions';
import { isSafeAvatarSrc } from '@/lib/security';
import { performClientLogoutCleanup } from '@/lib/screening-draft';
import { Button } from '@/components/ui/button';
import { usePushNotification } from '@/hooks/use-push-notification';
import { formatNotificationTimestamp } from '@/components/top-header';
import { PushNotificationControl } from './push-notification-control';
import { useBidanNotifications } from './bidan-notifications-provider';

const ACCOUNT_NAV_ITEMS = [
  {
    href: '/bidan/user/profile',
    label: 'Profile',
    description: 'Profil Bidan Desa',
    icon: UserRound,
  },
  {
    href: '/bidan/user/account',
    label: 'Account',
    description: 'Kelola kata sandi akun',
    icon: KeyRound,
  },
  {
    href: '/bidan/user/log-aktivitas',
    label: 'Log Aktivitas',
    description: 'Riwayat aktivitas sistem',
    icon: ScrollText,
  },
] as const;

type MenuView = 'main' | 'notifications';

interface BidanAccountMenuProps {
  variant: 'sidebar-desktop' | 'header-mobile';
  isCollapsed?: boolean;
}

function formatBadgeCount(count: number): string {
  return count > 99 ? '99+' : String(count);
}

function matchAccountPath(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function LogoutMenuButton({ isLoggingOut }: { isLoggingOut?: boolean }) {
  const { pending } = useFormStatus();
  const busy = pending || Boolean(isLoggingOut);

  return (
    <button
      type="submit"
      id="logout-btn"
      aria-label="Keluar dari sesi"
      disabled={busy}
      className="flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-red-600 transition-colors duration-200 hover:bg-red-50 hover:text-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
        {busy ? (
          <span
            aria-hidden="true"
            className="h-4 w-4 animate-spin rounded-full border-2 border-red-600 border-t-transparent"
          />
        ) : (
          <LogOut size={16} aria-hidden="true" />
        )}
      </span>
      <span className="flex-1 text-left">
        {busy ? 'Keluar...' : 'Logout'}
      </span>
    </button>
  );
}

function AvatarCircle({
  sizeClass,
  iconSizeClass = 'h-5 w-5',
  avatarSrc,
  avatarAlt,
  unreadCount,
  showBadgeId,
  isRouteActive,
}: Readonly<{
  sizeClass: string;
  iconSizeClass?: string;
  avatarSrc?: string | null;
  avatarAlt: string;
  unreadCount: number;
  showBadgeId: boolean;
  isRouteActive?: boolean;
}>) {
  const [hasImageError, setHasImageError] = useState<boolean>(false);
  const validSrc = isSafeAvatarSrc(avatarSrc) ? avatarSrc.trim() : null;

  useEffect(() => {
    setHasImageError(false);
  }, [validSrc]);

  const showImage = Boolean(validSrc && !hasImageError);

  return (
    <span className="relative inline-flex shrink-0">
      <span
        className={`${sizeClass} relative inline-flex items-center justify-center overflow-hidden rounded-full bg-primary/10 text-primary ring-1 transition-all duration-200 ${
          isRouteActive
            ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
            : 'ring-primary/20'
        }`}
      >
        {showImage && validSrc ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={validSrc}
            alt={avatarAlt}
            onError={() => setHasImageError(true)}
            className="h-full w-full object-cover"
            draggable={false}
          />
        ) : (
          <UserRound className={`${iconSizeClass} stroke-[1.75]`} aria-hidden="true" />
        )}
      </span>

      {unreadCount > 0 && (
        <span
          id={showBadgeId ? 'notifikasi-badge' : undefined}
          data-testid="bidan-notif-badge"
          aria-label={`${unreadCount} pemberitahuan belum dibaca`}
          className="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-4 sm:h-[1.125rem] sm:min-w-[1.125rem] items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-extrabold leading-none text-white shadow-xs ring-2 ring-background"
        >
          {formatBadgeCount(unreadCount)}
        </span>
      )}
    </span>
  );
}

function useIsDesktopViewport(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(true);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }

    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, []);

  return isDesktop;
}

export function BidanAccountMenu({
  variant,
  isCollapsed = false,
}: Readonly<BidanAccountMenuProps>) {
  const pathname = usePathname();
  const isDesktopViewport = useIsDesktopViewport();
  const {
    unreadCount,
    notifications,
    fotoProfil,
    namaBidan,
    isDeleting,
    markAllAsRead,
    deleteAll,
  } = useBidanNotifications();
  const trimmedNamaBidan = namaBidan?.trim() || '';
  const displayNamaBidan = trimmedNamaBidan || 'Bidan Desa';
  const showBidanRoleLabel =
    trimmedNamaBidan.length > 0 && trimmedNamaBidan.toLowerCase() !== 'bidan desa';
  const avatarAlt = trimmedNamaBidan
    ? `Foto profil ${displayNamaBidan}`
    : 'Avatar Admin Bidan Desa';
  const {
    isSupported: isPushSupported,
    permission: pushPermission,
    isSubscribed: isPushSubscribed,
  } = usePushNotification();

  const [mounted, setMounted] = useState<boolean>(false);
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [view, setView] = useState<MenuView>('main');
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);
  const [popoverStyle, setPopoverStyle] = useState<{
    left: number;
    bottom: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const deleteModalRef = useRef<HTMLDivElement>(null);
  const isDeleteModalOpenRef = useRef<boolean>(false);
  isDeleteModalOpenRef.current = isDeleteModalOpen;
  const prevIsCollapsedRef = useRef<boolean>(isCollapsed);

  const isDesktopVariant = variant === 'sidebar-desktop';
  const showBadgeId = isDesktopVariant ? isDesktopViewport : !isDesktopViewport;
  const isAnyAccountRouteActive = ACCOUNT_NAV_ITEMS.some((item) =>
    matchAccountPath(pathname, item.href),
  );
  const isPushActive = isPushSupported && pushPermission !== 'denied' && isPushSubscribed;

  useEffect(() => {
    setMounted(true);
  }, []);

  const closeMenu = useCallback(() => {
    setIsOpen(false);
    setView('main');
    setDeleteError(null);
  }, []);

  // Tutup menu & modal otomatis saat berpindah halaman
  useEffect(() => {
    closeMenu();
    setIsDeleteModalOpen(false);
  }, [pathname, closeMenu]);

  // Jika viewport berpindah melewati breakpoint lg (1024px), tutup menu aktif agar tidak ada state tertinggal
  useEffect(() => {
    if (!isOpen) return;
    if (isDesktopVariant && !isDesktopViewport) {
      closeMenu();
    } else if (!isDesktopVariant && isDesktopViewport) {
      closeMenu();
    }
  }, [isDesktopVariant, isDesktopViewport, isOpen, closeMenu]);

  // Tutup popover desktop saat sidebar di-toggle (termasuk lewat keyboard) agar tidak melompat/tertinggal di koordinat lama
  useEffect(() => {
    if (prevIsCollapsedRef.current === isCollapsed) return;
    prevIsCollapsedRef.current = isCollapsed;
    if (isDesktopVariant && isOpen && !isDeleteModalOpenRef.current) {
      closeMenu();
    }
  }, [isCollapsed, isDesktopVariant, isOpen, closeMenu]);

  // Hitung posisi popover desktop agar tidak keluar batas viewport dan tidak terpotong overflow sidebar
  const updatePopoverPosition = useCallback(() => {
    if (!isDesktopVariant || !triggerRef.current || typeof window === 'undefined') return;

    const rect = triggerRef.current.getBoundingClientRect();
    const margin = 12;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const desiredWidth = Math.min(320, viewportW - margin * 2);

    if (isCollapsed) {
      const left = Math.min(
        Math.max(margin, rect.right + 12),
        viewportW - desiredWidth - margin,
      );
      const bottom = Math.max(margin, viewportH - rect.bottom);
      const maxHeight = Math.max(240, viewportH - bottom - margin);
      setPopoverStyle({ left, bottom, width: desiredWidth, maxHeight });
      return;
    }

    const left = Math.min(
      Math.max(margin, rect.left),
      viewportW - desiredWidth - margin,
    );
    const bottom = Math.max(margin, viewportH - rect.top + 8);
    const maxHeight = Math.max(240, viewportH - bottom - margin);
    setPopoverStyle({ left, bottom, width: desiredWidth, maxHeight });
  }, [isCollapsed, isDesktopVariant]);

  useLayoutEffect(() => {
    if (!isOpen || !isDesktopVariant) return;
    updatePopoverPosition();
  }, [isOpen, isDesktopVariant, isCollapsed, view, updatePopoverPosition]);

  useEffect(() => {
    if (!isOpen || !isDesktopVariant) return;

    const handleReposition = () => updatePopoverPosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen, isDesktopVariant, updatePopoverPosition]);

  // Klik di luar untuk popover desktop
  useEffect(() => {
    if (!isOpen || !isDesktopVariant) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (isDeleteModalOpenRef.current) return;
      const target = e.target as Node;
      if (
        panelRef.current?.contains(target) ||
        triggerRef.current?.contains(target) ||
        deleteModalRef.current?.contains(target)
      ) {
        return;
      }
      closeMenu();
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, isDesktopVariant, closeMenu]);

  // Tombol Escape untuk modal hapus dan menu akun
  useEffect(() => {
    if (!isOpen && !isDeleteModalOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isDeleteModalOpen) {
        if (!isDeleting) {
          setIsDeleteModalOpen(false);
          setDeleteError(null);
        }
        return;
      }
      closeMenu();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isDeleteModalOpen, isDeleting, closeMenu]);

  // Kunci scroll latar saat Bottom Sheet mobile/tablet atau modal hapus terbuka
  useEffect(() => {
    const shouldLockScroll = (!isDesktopVariant && isOpen) || isDeleteModalOpen;
    if (!shouldLockScroll) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isDesktopVariant, isOpen, isDeleteModalOpen]);

  const handleToggleTrigger = () => {
    if (isOpen) {
      closeMenu();
    } else {
      setView('main');
      setDeleteError(null);
      setIsOpen(true);
    }
  };

  // Tandai notifikasi sebagai terbaca HANYA saat pengguna membuka submenu Pemberitahuan
  const handleOpenNotifications = () => {
    setView('notifications');
    setDeleteError(null);
    void markAllAsRead();
  };

  const handleDeleteAllNotifications = async () => {
    setDeleteError(null);
    const ok = await deleteAll();
    if (ok) {
      setIsDeleteModalOpen(false);
    } else {
      setDeleteError('Gagal menghapus notifikasi. Silakan coba lagi.');
    }
  };

  const handleLogoutSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await performClientLogoutCleanup({ unsubscribePush: true });
      await logoutAction();
    } catch (error) {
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

  const triggerButton = isDesktopVariant ? (
    <div className="group relative w-full">
      <button
        ref={triggerRef}
        type="button"
        id="bidan-avatar-menu-btn"
        aria-label={`Menu akun ${displayNamaBidan}${unreadCount > 0 ? `, ${unreadCount} pemberitahuan belum dibaca` : ''}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={handleToggleTrigger}
        className={`sidebar-footer-btn mx-auto flex w-full items-center rounded-xl border text-left transition-[max-width,padding,background-color,border-color,box-shadow] duration-300 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer ${
          isCollapsed
            ? 'max-w-10 border-transparent bg-transparent px-[1px] py-[1px] hover:bg-muted'
            : `max-w-[calc(var(--sidebar-expanded-width,16.5rem)_-_1.25rem_-_1px)] px-2.5 py-2 ${
                isOpen || isAnyAccountRouteActive
                  ? 'border-primary/25 bg-primary/5'
                  : 'border-border/70 bg-card hover:border-border hover:bg-muted/70'
              }`
        }`}
      >
        <AvatarCircle
          sizeClass="h-9 w-9"
          avatarSrc={fotoProfil}
          avatarAlt={avatarAlt}
          unreadCount={unreadCount}
          showBadgeId={showBadgeId}
          isRouteActive={isAnyAccountRouteActive}
        />

        <span
          aria-hidden={isCollapsed || undefined}
          className={`sidebar-footer-text grid shrink-0 overflow-hidden transition-[grid-template-columns,grid-template-rows,opacity,margin-left] duration-300 ease-in-out ${
            isCollapsed
              ? 'pointer-events-none ml-0 grid-cols-[0fr] grid-rows-[0fr] opacity-0'
              : 'ml-2.5 grid-cols-[1fr] grid-rows-[1fr] opacity-100'
          }`}
        >
          <span className="min-h-0 min-w-0 overflow-hidden">
            <span className="flex w-[calc(var(--sidebar-expanded-width,16.5rem)_-_5.375rem_-_3px)] items-center gap-2">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="min-w-0 break-words whitespace-normal text-sm font-semibold leading-snug text-foreground">
                  {displayNamaBidan}
                </span>
                {showBidanRoleLabel && (
                  <span className="mt-0.5 break-words whitespace-normal text-xs leading-tight text-muted-foreground">
                    Bidan Desa
                  </span>
                )}
              </span>
              <ChevronsUpDown
                size={16}
                aria-hidden="true"
                className="shrink-0 text-muted-foreground"
              />
            </span>
          </span>
        </span>
      </button>

      {isCollapsed && !isOpen && (
        <div
          role="tooltip"
          className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 w-max max-w-[260px] -translate-y-1/2 whitespace-normal break-words rounded bg-foreground px-2 py-1 text-xs font-medium text-background shadow-md opacity-0 transition-opacity group-hover:opacity-100"
        >
          {displayNamaBidan}{unreadCount > 0 ? ` (${formatBadgeCount(unreadCount)})` : ''}
        </div>
      )}
    </div>
  ) : (
    <button
      ref={triggerRef}
      type="button"
      id="bidan-avatar-menu-mobile-btn"
      aria-label={`Menu akun ${displayNamaBidan}${unreadCount > 0 ? `, ${unreadCount} pemberitahuan belum dibaca` : ''}`}
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      onClick={handleToggleTrigger}
      className="inline-flex h-10 w-10 items-center justify-center rounded-full transition-transform duration-150 hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-95 cursor-pointer"
    >
      <AvatarCircle
        sizeClass="h-9 w-9"
        avatarSrc={fotoProfil}
        avatarAlt={avatarAlt}
        unreadCount={unreadCount}
        showBadgeId={showBadgeId}
        isRouteActive={isAnyAccountRouteActive}
      />
    </button>
  );

  const mainMenuContent = (
    <div className="flex flex-col">
      {/* Header ringkas identitas Bidan */}
      <div className="flex items-center gap-3 px-2 py-2">
        <AvatarCircle
          sizeClass="h-10 w-10"
          avatarSrc={fotoProfil}
          avatarAlt={avatarAlt}
          unreadCount={0}
          showBadgeId={false}
        />
        <div className="min-w-0 flex-1">
          <p className="break-words whitespace-normal text-sm font-semibold leading-snug text-foreground">
            {displayNamaBidan}
          </p>
          {showBidanRoleLabel && (
            <span className="mt-1 inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium leading-none text-secondary-foreground">
              Bidan Desa
            </span>
          )}
        </div>
        {!isDesktopVariant && (
          <button
            type="button"
            onClick={closeMenu}
            aria-label="Tutup menu akun"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border/80 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-95 cursor-pointer"
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="my-1.5 border-t border-border/70" />

      {/* Navigasi Akun: Profile, Account, Log Aktivitas */}
      <div className="flex flex-col gap-0.5">
        {ACCOUNT_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = matchAccountPath(pathname, item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              scroll={false}
              onClick={closeMenu}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors duration-200 ${
                active
                  ? 'bg-primary/10 font-semibold text-primary'
                  : 'font-medium text-foreground hover:bg-muted'
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                <Icon size={16} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate leading-tight">{item.label}</span>
                {!isDesktopVariant && (
                  <span className="mt-0.5 block truncate text-xs font-normal text-muted-foreground">
                    {item.description}
                  </span>
                )}
              </span>
              <ChevronRight
                size={15}
                aria-hidden="true"
                className="shrink-0 text-muted-foreground/70"
              />
            </Link>
          );
        })}
      </div>

      <div className="my-1.5 border-t border-border/70" />

      {/* Submenu drill-down: Pemberitahuan */}
      <button
        type="button"
        id="bidan-menu-pemberitahuan-btn"
        onClick={handleOpenNotifications}
        className="flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium text-foreground transition-colors duration-200 hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
      >
        <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Bell size={16} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate leading-tight">Pemberitahuan</span>
          {!isDesktopVariant && (
            <span className="mt-0.5 block truncate text-xs font-normal text-muted-foreground">
              Notifikasi sistem &amp; perangkat
            </span>
          )}
        </span>
        {unreadCount > 0 && (
          <span
            aria-label={`${unreadCount} belum dibaca`}
            className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-extrabold leading-none text-white"
          >
            {formatBadgeCount(unreadCount)}
          </span>
        )}
        <ChevronRight
          size={15}
          aria-hidden="true"
          className="shrink-0 text-muted-foreground/70"
        />
      </button>

      <div className="my-1.5 border-t border-border/70" />

      {/* Logout */}
      <form action={logoutAction} onSubmit={handleLogoutSubmit} className="w-full">
        <LogoutMenuButton isLoggingOut={isLoggingOut} />
      </form>
    </div>
  );

  const notificationsContent = (
    <div id="notifikasi-dropdown" className="w-full max-w-full sm:w-full">
      {/* Header satu baris Pemberitahuan: tombol kembali, judul, kontrol push, & hapus semua */}
      <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5 mb-2 whitespace-nowrap">
        <span className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            id="btn-kembali-menu-akun"
            aria-label="Kembali ke menu akun"
            onClick={() => {
              setView('main');
              setDeleteError(null);
            }}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <span className="font-semibold text-sm text-foreground">Pemberitahuan</span>
        </span>
        <span className="flex items-center gap-2 shrink-0">
          <PushNotificationControl />
          <button
            type="button"
            id="btn-hapus-semua-notifikasi"
            aria-label="Hapus semua notifikasi"
            title="Hapus semua notifikasi"
            disabled={notifications.length === 0 || isDeleting}
            onClick={() => {
              setDeleteError(null);
              setIsDeleteModalOpen(true);
            }}
            className="rounded-md p-1.5 text-muted-foreground transition-all duration-200 hover:bg-destructive/10 hover:text-destructive active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer shrink-0"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </span>
      </div>

      {/* Ringkasan status notifikasi perangkat */}
      <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-2.5 py-1.5 text-[11px]">
        <span className="text-muted-foreground">Notifikasi perangkat</span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-semibold leading-none ${
            isPushActive
              ? 'bg-primary/15 text-secondary-foreground'
              : 'bg-muted text-muted-foreground'
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              isPushActive ? 'bg-primary' : 'bg-muted-foreground/60'
            }`}
          />
          {isPushActive ? 'Aktif' : 'Nonaktif'}
        </span>
      </div>

      {/* Daftar notifikasi */}
      <div className="max-h-80 overflow-y-auto space-y-2 pr-0.5">
        {notifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 py-8 text-center">
            <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Bell size={18} aria-hidden="true" />
            </span>
            <p className="text-xs font-medium text-foreground">
              Tidak ada pemberitahuan baru
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Semua pembaruan terbaru akan muncul di sini
            </p>
          </div>
        ) : (
          notifications.map((n) => {
            const notifTime = formatNotificationTimestamp(n.created_at);
            return (
              <div
                key={n.id}
                className={`rounded-xl border p-2.5 text-xs transition-colors ${
                  n.status_baca
                    ? 'border-transparent bg-muted/35 text-muted-foreground'
                    : 'border-primary/20 bg-primary/5 font-medium text-foreground'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2">
                    {!n.status_baca && (
                      <span
                        aria-label="Belum dibaca"
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                      />
                    )}
                    <p className="leading-relaxed break-words">{n.isi_notifikasi}</p>
                  </div>
                  {n.status_baca && (
                    <Check
                      size={14}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0 text-muted-foreground"
                    />
                  )}
                </div>
                <span className="mt-1.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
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
  );

  const menuBody = view === 'main' ? mainMenuContent : notificationsContent;

  return (
    <>
      {triggerButton}

      {/* Popover Desktop (Portal ke document.body agar tidak terpotong overflow sidebar) */}
      {mounted &&
        isOpen &&
        isDesktopVariant &&
        popoverStyle &&
        createPortal(
          <div
            ref={panelRef}
            id="bidan-account-menu-popover"
            role="dialog"
            aria-modal="false"
            aria-label={view === 'main' ? 'Menu akun Bidan' : 'Daftar pemberitahuan Bidan'}
            style={{
              position: 'fixed',
              left: `${popoverStyle.left}px`,
              bottom: `${popoverStyle.bottom}px`,
              width: `${popoverStyle.width}px`,
              maxHeight: `${popoverStyle.maxHeight}px`,
            }}
            className="z-50 overflow-y-auto rounded-2xl border border-border bg-popover p-2.5 text-popover-foreground shadow-2xl animate-in fade-in zoom-in-95 duration-150"
          >
            {menuBody}
          </div>,
          document.body,
        )}

      {/* Bottom Sheet Tablet & Mobile/HP (di atas Bottom Navigation Bar z-40) */}
      {mounted &&
        isOpen &&
        !isDesktopVariant &&
        createPortal(
          <div
            className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end"
            role="dialog"
            aria-modal="true"
            aria-label={view === 'main' ? 'Menu akun Bidan' : 'Daftar pemberitahuan Bidan'}
          >
            <div
              className="absolute inset-0 bg-slate-900/45 backdrop-blur-[2px] animate-in fade-in duration-200"
              onClick={closeMenu}
              aria-hidden="true"
            />
            <div
              ref={panelRef}
              id="bidan-account-menu-sheet"
              className="relative z-10 flex max-h-[85vh] w-full flex-col rounded-t-2xl border-t border-border bg-background px-4 pt-2 pb-safe shadow-2xl animate-in slide-in-from-bottom duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 justify-center pt-1 pb-2" aria-hidden="true">
                <div className="h-1 w-10 rounded-full bg-muted-foreground/25" />
              </div>
              <div className="overflow-y-auto pb-2">{menuBody}</div>
            </div>
          </div>,
          document.body,
        )}

      {/* Pop-up Card Konfirmasi Hapus Semua Notifikasi */}
      {mounted &&
        isDeleteModalOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="hapus-notif-dialog-title"
            className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 backdrop-blur-md p-4 animate-in fade-in duration-200"
            onClick={(e) => {
              if (e.target === e.currentTarget && !isDeleting) {
                setIsDeleteModalOpen(false);
                setDeleteError(null);
              }
            }}
          >
            <div
              ref={deleteModalRef}
              className="w-full max-w-xs rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-2xl animate-in zoom-in-95 duration-200"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-950/50 dark:text-red-400">
                  <Trash2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <p id="hapus-notif-dialog-title" className="text-sm font-medium text-foreground">
                  Hapus semua notifikasi?
                </p>
              </div>

              {deleteError && (
                <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {deleteError}
                </p>
              )}

              <div className="mt-4 flex justify-end gap-2.5">
                <Button
                  id="btn-batal-hapus-notifikasi"
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setIsDeleteModalOpen(false);
                    setDeleteError(null);
                  }}
                  disabled={isDeleting}
                >
                  Tidak
                </Button>
                <Button
                  id="btn-konfirmasi-hapus-notifikasi"
                  type="button"
                  variant="danger"
                  onClick={handleDeleteAllNotifications}
                  isLoading={isDeleting}
                  loadingLabel="Menghapus..."
                >
                  Ya
                </Button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
