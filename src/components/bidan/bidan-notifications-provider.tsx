'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  fetchClient,
  isAbortError,
  normalizeClientError,
  safeAbortController,
} from '@/lib/fetch-client';
import { getBidanProfileAction } from '@/server/actions';

export const BIDAN_PROFILE_UPDATED_EVENT = 'bidan-profile-updated';

export interface NotificationItem {
  id: number;
  isi_notifikasi: string;
  status_baca: boolean;
  created_at: string;
}

export interface BidanNotificationsContextValue {
  unreadCount: number;
  notifications: NotificationItem[];
  fotoProfil: string | null;
  namaBidan: string | null;
  isLoading: boolean;
  isDeleting: boolean;
  markAllAsRead: () => Promise<void>;
  deleteAll: () => Promise<boolean>;
  refresh: () => Promise<void>;
}

const BidanNotificationsContext = createContext<BidanNotificationsContextValue | null>(null);

interface BidanNotificationsProviderProps {
  children: ReactNode;
  initialUnreadCount?: number;
  initialNotifications?: NotificationItem[];
  initialFotoProfil?: string | null;
  initialNamaBidan?: string | null;
}

export function BidanNotificationsProvider({
  children,
  initialUnreadCount = 0,
  initialNotifications = [],
  initialFotoProfil = null,
  initialNamaBidan = null,
}: Readonly<BidanNotificationsProviderProps>) {
  const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);
  const [notifications, setNotifications] = useState<NotificationItem[]>(initialNotifications);
  const [fotoProfil, setFotoProfil] = useState<string | null>(initialFotoProfil);
  const [namaBidan, setNamaBidan] = useState<string | null>(initialNamaBidan);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  const isMountedRef = useRef<boolean>(true);
  const controllerRef = useRef<AbortController | null>(null);
  const timerIdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const consecutiveErrorsRef = useRef<number>(0);
  // Penanda versi mutasi lokal agar respons polling GET lama tidak menimpa hasil PATCH/DELETE terbaru.
  const mutationSeqRef = useRef<number>(0);
  const notificationsRef = useRef<NotificationItem[]>(notifications);
  const unreadCountRef = useRef<number>(unreadCount);

  notificationsRef.current = notifications;
  unreadCountRef.current = unreadCount;

  const clearTimer = useCallback(() => {
    if (timerIdRef.current !== null) {
      clearTimeout(timerIdRef.current);
      timerIdRef.current = null;
    }
  }, []);

  const getPollDelay = useCallback(() => {
    const errors = consecutiveErrorsRef.current;
    const base = errors > 0 ? Math.min(10_000 * 2 ** (errors - 1), 30_000) : 10_000;
    return typeof document !== 'undefined' && document.hidden ? Math.max(base, 30_000) : base;
  }, []);

  const fetchNotifications = useCallback(async (showLoading = false) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    safeAbortController(controllerRef.current);
    const controller = new AbortController();
    controllerRef.current = controller;
    const requestMutationSeq = mutationSeqRef.current;

    if (showLoading && isMountedRef.current) {
      setIsLoading(true);
    }

    try {
      const res = await fetchClient('/api/bidan/notifikasi', {
        cache: 'no-store',
        retries: 0,
        timeoutMs: 8_000,
        signal: controller.signal,
        errorContext: 'BidanNotifications.fetchNotifications',
      });

      if (!res.ok) {
        consecutiveErrorsRef.current += 1;
        return;
      }

      const data = await res.json();
      if (
        isMountedRef.current &&
        !controller.signal.aborted &&
        requestMutationSeq === mutationSeqRef.current &&
        data
      ) {
        consecutiveErrorsRef.current = 0;
        setUnreadCount(data.unreadCount ?? 0);
        setNotifications(Array.isArray(data.items) ? data.items : []);
      }
    } catch {
      // Silent catch untuk background polling notifikasi
      if (!controller.signal.aborted) {
        consecutiveErrorsRef.current += 1;
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
      if (showLoading && isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;

    const scheduleNext = () => {
      clearTimer();
      if (!isMountedRef.current) return;
      timerIdRef.current = setTimeout(async () => {
        if (!isMountedRef.current) return;
        await fetchNotifications(false);
        if (isMountedRef.current) scheduleNext();
      }, getPollDelay());
    };

    void fetchNotifications(false).then(() => {
      if (isMountedRef.current) scheduleNext();
    });

    const handleVisibilityChange = () => {
      if (!isMountedRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        consecutiveErrorsRef.current = 0;
        clearTimer();
        void fetchNotifications(false).then(() => {
          if (isMountedRef.current) scheduleNext();
        });
      } else {
        scheduleNext();
      }
    };

    const handleOnline = () => {
      if (!isMountedRef.current) return;
      consecutiveErrorsRef.current = 0;
      clearTimer();
      void fetchNotifications(false).then(() => {
        if (isMountedRef.current) scheduleNext();
      });
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    return () => {
      isMountedRef.current = false;
      clearTimer();
      safeAbortController(controllerRef.current);
      controllerRef.current = null;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, [clearTimer, fetchNotifications, getPollDelay]);

  const markAllAsRead = useCallback(async () => {
    const prevUnread = unreadCountRef.current;
    const prevItems = notificationsRef.current;
    const hasUnread = prevUnread > 0 || prevItems.some((item) => !item.status_baca);

    if (!hasUnread) return;

    mutationSeqRef.current += 1;
    safeAbortController(controllerRef.current);
    controllerRef.current = null;

    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, status_baca: true })));

    try {
      const res = await fetchClient('/api/bidan/notifikasi', {
        method: 'PATCH',
        errorContext: 'BidanNotifications.markNotificationsRead',
      });
      if (!res.ok) {
        if (isMountedRef.current) {
          setUnreadCount(prevUnread);
          setNotifications(prevItems);
        }
        console.warn('[BidanNotifications.markNotificationsRead] HTTP', res.status);
      }
    } catch (err) {
      if (isMountedRef.current && !isAbortError(err)) {
        setUnreadCount(prevUnread);
        setNotifications(prevItems);
      }
      console.warn('Failed to update status_baca:', err);
    }
  }, []);

  const deleteAll = useCallback(async (): Promise<boolean> => {
    mutationSeqRef.current += 1;
    safeAbortController(controllerRef.current);
    controllerRef.current = null;

    setIsDeleting(true);
    const deleteController = new AbortController();
    const deleteTimer = setTimeout(() => deleteController.abort(), 15_000);
    try {
      const res = await fetch('/api/bidan/notifikasi', {
        method: 'DELETE',
        signal: deleteController.signal,
      });

      if (res.ok) {
        if (isMountedRef.current) {
          setNotifications([]);
          setUnreadCount(0);
        }
        return true;
      }

      console.warn('[BidanNotifications.deleteNotifications] HTTP', res.status);
      return false;
    } catch (err) {
      if (!isAbortError(err)) {
        const normalized = normalizeClientError(
          err,
          'Gagal menghapus notifikasi.',
          'BidanNotifications.deleteNotifications',
        );
        console.warn('[BidanNotifications.deleteNotifications]', normalized.message);
      }
      return false;
    } finally {
      clearTimeout(deleteTimer);
      if (isMountedRef.current) {
        setIsDeleting(false);
      }
    }
  }, []);

  // Muat foto profil Bidan sekali melalui server action yang sudah ada & sinkronkan saat profil diperbarui
  useEffect(() => {
    let active = true;

    const loadProfileAvatar = async () => {
      try {
        const res = await getBidanProfileAction();
        if (active && res?.success && res.data) {
          setFotoProfil(res.data.foto_profil ?? null);
          setNamaBidan(res.data.nama_bidan ?? null);
        }
      } catch {
        // Fallback aman ke placeholder avatar jika gagal memuat profil
      }
    };

    void loadProfileAvatar();

    const handleProfileUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ foto_profil?: string | null; nama_bidan?: string | null }>).detail;
      if (detail && typeof detail === 'object') {
        if ('foto_profil' in detail) {
          setFotoProfil(detail.foto_profil ?? null);
        }
        if ('nama_bidan' in detail) {
          setNamaBidan(detail.nama_bidan ?? null);
        }
      } else {
        void loadProfileAvatar();
      }
    };

    window.addEventListener(BIDAN_PROFILE_UPDATED_EVENT, handleProfileUpdated);
    return () => {
      active = false;
      window.removeEventListener(BIDAN_PROFILE_UPDATED_EVENT, handleProfileUpdated);
    };
  }, []);

  const refresh = useCallback(async () => {
    await fetchNotifications(true);
  }, [fetchNotifications]);

  const contextValue = useMemo<BidanNotificationsContextValue>(
    () => ({
      unreadCount,
      notifications,
      fotoProfil,
      namaBidan,
      isLoading,
      isDeleting,
      markAllAsRead,
      deleteAll,
      refresh,
    }),
    [unreadCount, notifications, fotoProfil, namaBidan, isLoading, isDeleting, markAllAsRead, deleteAll, refresh],
  );

  return (
    <BidanNotificationsContext.Provider value={contextValue}>
      {children}
    </BidanNotificationsContext.Provider>
  );
}

export function useBidanNotifications(): BidanNotificationsContextValue {
  const ctx = useContext(BidanNotificationsContext);
  if (!ctx) {
    throw new Error('useBidanNotifications harus digunakan di dalam BidanNotificationsProvider');
  }
  return ctx;
}
