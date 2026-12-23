"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

/**
 * Format waktu pembaruan terakhir canonical zona Asia/Jakarta (WIB).
 * Contoh output: "22.43.37"
 */
export function formatHeaderSyncTimeWib(date: Date = new Date()): string {
  return date.toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export interface HeaderSyncConfig {
  buttonId: string;
  connectionText: string;
  isLoading: boolean;
  isOnline: boolean;
  isReconnecting?: boolean;
  lastSyncTime?: string;
  onRefresh: () => void;
  /** Label aksesibilitas & tooltip tombol sinkronisasi. Default: "Sinkronkan Sekarang". */
  refreshLabel?: string;
}

interface InternalHeaderSyncEntry extends Omit<HeaderSyncConfig, "onRefresh"> {
  token: symbol;
}

interface HeaderSyncContextValue {
  syncConfig: HeaderSyncConfig | null;
  setSyncEntry: (
    entry: InternalHeaderSyncEntry,
    refreshRef: { current: () => void }
  ) => void;
  clearSyncEntry: (token: symbol) => void;
}

const HeaderSyncContext = createContext<HeaderSyncContextValue | null>(null);

/**
 * HeaderSyncProvider — Menyimpan registrasi kontrol sinkronisasi halaman aktif
 * untuk dirender tunggal di navbar (TopHeader) tanpa memindahkan logika fetch ke global state.
 */
export function HeaderSyncProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const [entry, setEntry] = useState<InternalHeaderSyncEntry | null>(null);
  const activeTokenRef = useRef<symbol | null>(null);
  const activeRefreshRef = useRef<{ current: () => void } | null>(null);

  const setSyncEntry = useCallback(
    (
      nextEntry: InternalHeaderSyncEntry,
      refreshRef: { current: () => void }
    ) => {
      activeTokenRef.current = nextEntry.token;
      activeRefreshRef.current = refreshRef;
      setEntry((prev) => {
        if (
          prev &&
          prev.token === nextEntry.token &&
          prev.buttonId === nextEntry.buttonId &&
          prev.connectionText === nextEntry.connectionText &&
          prev.isLoading === nextEntry.isLoading &&
          prev.isOnline === nextEntry.isOnline &&
          prev.isReconnecting === nextEntry.isReconnecting &&
          prev.lastSyncTime === nextEntry.lastSyncTime &&
          prev.refreshLabel === nextEntry.refreshLabel
        ) {
          return prev;
        }
        return nextEntry;
      });
    },
    []
  );

  const clearSyncEntry = useCallback((token: symbol) => {
    if (activeTokenRef.current === token) {
      activeTokenRef.current = null;
      activeRefreshRef.current = null;
      setEntry((prev) => (prev && prev.token === token ? null : prev));
    }
  }, []);

  const handleRefresh = useCallback(() => {
    activeRefreshRef.current?.current();
  }, []);

  const syncConfig = useMemo<HeaderSyncConfig | null>(() => {
    if (!entry) return null;
    return {
      buttonId: entry.buttonId,
      connectionText: entry.connectionText,
      isLoading: entry.isLoading,
      isOnline: entry.isOnline,
      isReconnecting: entry.isReconnecting,
      lastSyncTime: entry.lastSyncTime,
      refreshLabel: entry.refreshLabel,
      onRefresh: handleRefresh,
    };
  }, [entry, handleRefresh]);

  const contextValue = useMemo<HeaderSyncContextValue>(
    () => ({
      syncConfig,
      setSyncEntry,
      clearSyncEntry,
    }),
    [syncConfig, setSyncEntry, clearSyncEntry]
  );

  return (
    <HeaderSyncContext.Provider value={contextValue}>
      {children}
    </HeaderSyncContext.Provider>
  );
}

/** Membaca konfigurasi kontrol sinkronisasi aktif di TopHeader. */
export function useHeaderSync(): HeaderSyncConfig | null {
  const ctx = useContext(HeaderSyncContext);
  return ctx?.syncConfig ?? null;
}

/**
 * Mendaftarkan kontrol sinkronisasi halaman aktif ke TopHeader.
 * - Callback `onRefresh` selalu disimpan di ref agar tidak memicu infinite re-render loop.
 * - Token unik per mount mencegah unmount halaman lama menghapus registrasi halaman baru
 *   saat transisi cepat (`startTransition`).
 * - Aman dipakai standalone di luar provider (no-op).
 */
export function useRegisterHeaderSync(config: HeaderSyncConfig | null): void {
  const ctx = useContext(HeaderSyncContext);
  const setSyncEntry = ctx?.setSyncEntry;
  const clearSyncEntry = ctx?.clearSyncEntry;

  const tokenRef = useRef<symbol | null>(null);
  if (tokenRef.current === null) {
    tokenRef.current = Symbol("header-sync-registration");
  }

  const refreshRef = useRef<() => void>(() => undefined);
  refreshRef.current = config?.onRefresh ?? (() => undefined);

  const isEnabled = config !== null;
  const buttonId = config?.buttonId ?? "";
  const connectionText = config?.connectionText ?? "";
  const isLoading = config?.isLoading ?? false;
  const isOnline = config?.isOnline ?? true;
  const isReconnecting = config?.isReconnecting ?? false;
  const lastSyncTime = config?.lastSyncTime;
  const refreshLabel = config?.refreshLabel;

  useEffect(() => {
    if (!setSyncEntry || !clearSyncEntry) return;
    const token = tokenRef.current!;

    if (!isEnabled) {
      clearSyncEntry(token);
      return;
    }

    setSyncEntry(
      {
        token,
        buttonId,
        connectionText,
        isLoading,
        isOnline,
        isReconnecting,
        lastSyncTime,
        refreshLabel,
      },
      refreshRef
    );
  }, [
    setSyncEntry,
    clearSyncEntry,
    isEnabled,
    buttonId,
    connectionText,
    isLoading,
    isOnline,
    isReconnecting,
    lastSyncTime,
    refreshLabel,
  ]);

  useEffect(() => {
    if (!clearSyncEntry) return;
    const token = tokenRef.current!;
    return () => {
      clearSyncEntry(token);
    };
  }, [clearSyncEntry]);
}
