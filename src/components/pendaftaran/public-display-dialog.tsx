'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
  safeAbortController,
} from '@/lib/fetch-client';
import {
  Ticket,
  Tv,
  ExternalLink,
  Plus,
  RefreshCw,
  Power,
  Trash2,
  CheckCircle2,
  Clock,
  Radio,
  BookOpen,
  ChevronDown,
  Wifi,
  Cast,
  Laptop,
  AlertTriangle,
  ShieldCheck,
  Link
} from 'lucide-react';
import {
  type CreatedPublicDisplayPairing,
  type PublicDisplayPairingStatus,
  type PublicDisplayScope,
} from '@/types/queue';
import { usePublicDisplayCount } from '@/components/pendaftaran/pendaftaran-sync-provider';

const scopeLabels: Record<PublicDisplayScope, string> = {
  KLUSTER_2: 'Kartu Antrean Kluster 2',
  KLUSTER_3: 'Kartu Antrean Kluster 3',
  KLUSTER_2_AND_3: 'Kedua Meja (Kluster 2 & Kluster 3)',
};

async function readResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw new Error(`Permintaan display pairing gagal dengan status ${response.status}.`);
  }
  return (await response.json()) as T;
}

function formatExpiration(expiresAt: string): string {
  try {
    const d = new Date(expiresAt);
    if (Number.isNaN(d.getTime())) {
      return '-';
    }
    const time = d.toLocaleTimeString('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
    });
    const date = d.toLocaleDateString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return `${time} WIB, ${date}`;
  } catch {
    return '-';
  }
}

function renderStatusBadge(status: PublicDisplayPairingStatus['status']) {
  switch (status) {
    case 'CONNECTED':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/40 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          <CheckCircle2 size={11} className="shrink-0" /> Connected
        </span>
      );
    case 'PAIRING':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/40 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400 whitespace-nowrap">
          <Radio size={11} className="animate-pulse shrink-0" /> Menunggu Verifikasi
        </span>
      );
    case 'DISCONNECTED':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-400 whitespace-nowrap">
          Disconnected
        </span>
      );
    case 'EXPIRED':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 dark:bg-red-950/40 px-2 py-0.5 text-[10px] font-bold text-red-700 dark:text-red-400 whitespace-nowrap">
          Expired
        </span>
      );
    default:
      return null;
  }
}

export interface PublicDisplayPanelProps {
  variant?: 'page' | 'modal';
  active?: boolean;
  onActiveCountChange?: (count: number) => void;
}

interface PublicDisplayDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onActiveCountChange?: (count: number) => void;
}

export function PublicDisplayPanel({
  variant = 'page',
  active = true,
  onActiveCountChange,
}: Readonly<PublicDisplayPanelProps>) {
  const publicDisplayCtx = usePublicDisplayCount();
  const [pairings, setPairings] = useState<PublicDisplayPairingStatus[]>([]);
  const [hasLoadedPairings, setHasLoadedPairings] = useState(false);
  const [isLoadingPairings, setIsLoadingPairings] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [scope, setScope] = useState<PublicDisplayScope>('KLUSTER_2_AND_3');
  const [createdPairing, setCreatedPairing] = useState<CreatedPublicDisplayPairing | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedDisplayId, setCopiedDisplayId] = useState<string | null>(null);
  const [storedCredentials, setStoredCredentials] = useState<Record<string, string>>({});
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  const hasLoadedPairingsRef = useRef(false);
  const onActiveCountChangeRef = useRef(onActiveCountChange);
  onActiveCountChangeRef.current = onActiveCountChange;
  const setActiveDisplayCountRef = useRef(publicDisplayCtx?.setActiveDisplayCount);
  setActiveDisplayCountRef.current = publicDisplayCtx?.setActiveDisplayCount;

  const isActive = variant === 'page' ? true : active;

  // Kredensial pairing hanya disimpan di memori/state React sementara (tidak dipersist ke localStorage)
  // untuk melindungi sesi layar publik pada perangkat bersama.

  const pollControllerRef = useRef<AbortController | null>(null);

  const loadPairings = useCallback(async (isBackground = false) => {
    if (isBackground) {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      // Jangan memotong permintaan aktif yang masih berlangsung saat jaringan lambat
      if (pollControllerRef.current) return;
    } else {
      safeAbortController(pollControllerRef.current);
      setLoadError(null);
      if (!hasLoadedPairingsRef.current) {
        setIsLoadingPairings(true);
      }
    }

    const controller = new AbortController();
    pollControllerRef.current = controller;

    try {
      const response = await fetchClient('/api/v1/public-display/pairings', {
        cache: 'no-store',
        credentials: 'same-origin',
        retries: isBackground ? 0 : 1,
        timeoutMs: isBackground ? 12_000 : 15_000,
        signal: controller.signal,
        errorContext: 'PublicDisplayDialog.loadPairings',
      });
      if (!response.ok) {
        if (!isBackground) {
          const payload = await readJsonSafely(response);
          throw new Error(
            extractResponseErrorMessage(
              payload,
              'Daftar layar publik belum dapat dimuat. Silakan coba lagi.',
            ),
          );
        }
        return;
      }
      const items = (await response.json()) as PublicDisplayPairingStatus[];
      if (controller.signal.aborted) return;
      setPairings(items);
      hasLoadedPairingsRef.current = true;
      setHasLoadedPairings(true);
      setLoadError(null);

      const activeCount = items.filter((p) => p.status === 'CONNECTED' || p.status === 'PAIRING').length;
      onActiveCountChangeRef.current?.(activeCount);
      setActiveDisplayCountRef.current?.(activeCount);
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) return;
      if (!isBackground) {
        setLoadError(
          getFriendlyErrorMessage(
            err,
            'Daftar layar publik belum dapat dimuat. Periksa koneksi jaringan lalu muat ulang.',
            'PublicDisplayDialog.loadPairings',
          ),
        );
      }
    } finally {
      if (pollControllerRef.current === controller) {
        pollControllerRef.current = null;
        if (!isBackground) {
          setIsLoadingPairings(false);
        }
      }
    }
  }, []);

  useEffect(() => {
    if (!isActive) {
      hasLoadedPairingsRef.current = false;
      setHasLoadedPairings(false);
      setIsLoadingPairings(false);
      setLoadError(null);
      setError(null);
      return;
    }
    let isMounted = true;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const clearTimer = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    };

    const scheduleNext = () => {
      clearTimer();
      if (!isMounted) return;
      const delay = typeof document !== 'undefined' && document.hidden ? 20_000 : 5_000;
      timerId = setTimeout(async () => {
        if (!isMounted) return;
        await loadPairings(true);
        if (isMounted) scheduleNext();
      }, delay);
    };

    void loadPairings(false).then(() => {
      if (isMounted) scheduleNext();
    });

    const handleVisibilityChange = () => {
      if (!isMounted) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        clearTimer();
        void loadPairings(true).then(() => {
          if (isMounted) scheduleNext();
        });
      } else {
        scheduleNext();
      }
    };

    const handleOnline = () => {
      if (!isMounted) return;
      clearTimer();
      void loadPairings(true).then(() => {
        if (isMounted) scheduleNext();
      });
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    return () => {
      isMounted = false;
      clearTimer();
      safeAbortController(pollControllerRef.current);
      pollControllerRef.current = null;
      setIsLoadingPairings(false);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, [isActive, loadPairings]);

  async function createPairing() {
    setIsWorking(true);
    setError(null);
    setCopied(false);

    try {
      const response = await fetchClient('/api/v1/public-display/pairings', {
        body: JSON.stringify({ scope }),
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
        errorContext: 'PublicDisplayDialog.createPairing',
      });
      const pairing = await readResponse<CreatedPublicDisplayPairing>(response);
      setCreatedPairing(pairing);
      setStoredCredentials((prev) => ({ ...prev, [pairing.displayId]: pairing.credential }));
      await loadPairings();
    } catch (err) {
      setError(
        getFriendlyErrorMessage(
          err,
          'Pairing layar publik tidak dapat dibuat.',
          'PublicDisplayDialog.createPairing',
        ),
      );
    } finally {
      setIsWorking(false);
    }
  }

  async function changeConnection(displayId: string, action: 'connect' | 'disconnect') {
    setIsWorking(true);
    setError(null);

    try {
      const response = await fetchClient(
        `/api/v1/public-display/pairings/${encodeURIComponent(displayId)}`,
        {
          body: JSON.stringify({ action }),
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          method: 'PATCH',
          errorContext: 'PublicDisplayDialog.changeConnection',
        }
      );

      if (!response.ok && response.status !== 204) {
        throw new Error('Gagal memperbarui status koneksi display.');
      }

      await loadPairings();
    } catch (err) {
      setError(
        getFriendlyErrorMessage(
          err,
          'Status display tidak dapat diperbarui.',
          'PublicDisplayDialog.changeConnection',
        ),
      );
    } finally {
      setIsWorking(false);
    }
  }

  async function cancelPairing(displayId: string) {
    setIsWorking(true);
    setError(null);

    try {
      const response = await fetchClient(
        `/api/v1/public-display/pairings/${encodeURIComponent(displayId)}`,
        {
          cache: 'no-store',
          credentials: 'same-origin',
          method: 'DELETE',
          errorContext: 'PublicDisplayDialog.cancelPairing',
        }
      );

      if (!response.ok && response.status !== 204) {
        throw new Error('Gagal mengakhiri pairing display.');
      }

      if (createdPairing?.displayId === displayId) {
        setCreatedPairing(null);
      }

      setStoredCredentials((prev) => {
        const next = { ...prev };
        delete next[displayId];
        return next;
      });

      await loadPairings();
    } catch (err) {
      setError(
        getFriendlyErrorMessage(
          err,
          'Pairing display tidak dapat diakhiri.',
          'PublicDisplayDialog.cancelPairing',
        ),
      );
    } finally {
      setIsWorking(false);
    }
  }

  async function clearExpiredPairings(targetDisplayId?: string) {
    setIsWorking(true);
    setError(null);

    try {
      const url = targetDisplayId
        ? `/api/v1/public-display/pairings?displayId=${encodeURIComponent(targetDisplayId)}`
        : '/api/v1/public-display/pairings';

      const response = await fetchClient(url, {
        cache: 'no-store',
        credentials: 'same-origin',
        method: 'DELETE',
        errorContext: 'PublicDisplayDialog.clearExpiredPairings',
      });

      if (!response.ok && response.status !== 204) {
        throw new Error('Gagal membersihkan riwayat pairing.');
      }

      if (targetDisplayId && createdPairing?.displayId === targetDisplayId) {
        setCreatedPairing(null);
      } else if (!targetDisplayId) {
        const isCurrentPairingExpired = pairings.some(
          (p) => p.displayId === createdPairing?.displayId && p.status === 'EXPIRED'
        );
        if (isCurrentPairingExpired) {
          setCreatedPairing(null);
        }
      }

      setStoredCredentials((prev) => {
        const next = { ...prev };
        if (targetDisplayId) {
          delete next[targetDisplayId];
        } else {
          pairings.forEach((p) => {
            if (p.status === 'EXPIRED') {
              delete next[p.displayId];
            }
          });
        }
        return next;
      });

      await loadPairings();
    } catch (err) {
      setError(
        getFriendlyErrorMessage(
          err,
          'Gagal menghapus riwayat pairing yang kedaluwarsa.',
          'PublicDisplayDialog.clearExpiredPairings',
        ),
      );
    } finally {
      setIsWorking(false);
    }
  }

  const displayUrl =
    createdPairing && typeof window !== 'undefined'
      ? `${window.location.origin}/public-display?displayId=${encodeURIComponent(createdPairing.displayId)}#credential=${encodeURIComponent(createdPairing.credential)}`
      : null;

  const copyUrl = () => {
    if (!displayUrl) return;
    if (
      typeof navigator === 'undefined' ||
      typeof navigator.clipboard?.writeText !== 'function'
    ) {
      setError('Fitur salin otomatis tidak didukung di peramban ini. Silakan salin tautan secara manual.');
      return;
    }
    void navigator.clipboard
      .writeText(displayUrl)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {
        setError('Gagal menyalin tautan ke clipboard. Silakan salin tautan secara manual.');
      });
  };

  const copyPairingUrl = (displayId: string) => {
    const cred =
      (createdPairing?.displayId === displayId ? createdPairing.credential : null) ||
      storedCredentials[displayId];
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const url = cred
      ? `${origin}/public-display?displayId=${encodeURIComponent(displayId)}#credential=${encodeURIComponent(cred)}`
      : `${origin}/public-display?displayId=${encodeURIComponent(displayId)}`;

    if (
      typeof navigator === 'undefined' ||
      typeof navigator.clipboard?.writeText !== 'function'
    ) {
      setError('Fitur salin otomatis tidak didukung di peramban ini.');
      return;
    }
    void navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopiedDisplayId(displayId);
        setTimeout(() => {
          setCopiedDisplayId((prev) => (prev === displayId ? null : prev));
        }, 2000);
      })
      .catch(() => {
        setError('Gagal menyalin tautan layar publik ke clipboard.');
      });
  };

  const hasExpiredPairings = pairings.some((p) => p.status === 'EXPIRED');

  const panelBody = (
    <>
          {/* Pembuatan Pairing Baru */}
          <div className="rounded-xl border p-3.5 sm:p-4 bg-muted/20 space-y-3">
            <span className="text-xs font-bold text-foreground block">
              Buat Sesi Pairing Baru untuk Layar TV/Proyektor
            </span>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
              <div className="flex-1 min-w-0">
                <select
                  id="display-scope-select"
                  aria-label="Pilih cakupan kartu antrean"
                  className="w-full h-9 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  onChange={(e) => setScope(e.target.value as PublicDisplayScope)}
                  value={scope}
                >
                  {(Object.keys(scopeLabels) as PublicDisplayScope[]).map((opt) => (
                    <option key={opt} value={opt}>
                      {scopeLabels[opt]}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                id="create-pairing-btn"
                disabled={isWorking}
                onClick={() => void createPairing()}
                className="inline-flex items-center justify-center gap-1.5 h-9 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-60 shadow-xs shrink-0"
              >
                {isWorking ? <RefreshCw size={13} className="animate-spin shrink-0" /> : <Plus size={14} className="shrink-0" />}
                <span>Buat Pairing Baru</span>
              </button>
              <button
                type="button"
                id="clear-expired-pairings-btn"
                disabled={isWorking || !hasExpiredPairings}
                onClick={() => void clearExpiredPairings()}
                className="inline-flex items-center justify-center gap-1.5 h-9 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-3.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-xs shrink-0"
                title={
                  hasExpiredPairings
                    ? 'Bersihkan semua riwayat pairing yang sudah kedaluwarsa'
                    : 'Belum ada riwayat pairing yang kedaluwarsa'
                }
              >
                {isWorking ? <RefreshCw size={13} className="animate-spin shrink-0" /> : <Trash2 size={14} className="shrink-0" />}
                <span>Hapus Riwayat Pairing</span>
              </button>
            </div>
          </div>

          {/* Informasi Tautan Pairing Baru */}
          {displayUrl && (
            <div className="space-y-2.5 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/30 p-3.5 sm:p-4 text-xs">
              <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
                <span className="font-bold text-sky-900 dark:text-sky-200 flex items-center gap-1.5 leading-snug">
                  <Radio size={14} className="text-sky-600 animate-pulse shrink-0" />
                  <span>Tautan Layar Publik Siap Dihubungkan</span>
                </span>
                <span className="text-[10px] bg-sky-200 dark:bg-sky-800 text-sky-800 dark:text-sky-200 font-medium px-2.5 py-0.5 rounded-full whitespace-nowrap shrink-0">
                  Masa Berlaku 24 Jam
                </span>
              </div>
              <p className="text-muted-foreground leading-relaxed">
                Buka tautan ini pada browser TV atau proyektor nirkabel yang terhubung ke Wi-Fi yang sama:
              </p>
              <div className="flex items-center gap-2 bg-background p-2 rounded-lg border">
                <input
                  readOnly
                  value={displayUrl}
                  className="w-full bg-transparent text-[11px] font-mono select-all focus:outline-none min-w-0"
                />
                <button
                  type="button"
                  onClick={copyUrl}
                  className="shrink-0 px-2.5 py-1 text-[11px] font-semibold bg-primary text-primary-foreground rounded hover:bg-primary/90 transition-colors"
                >
                  {copied ? 'Tersalin!' : 'Salin'}
                </button>
                <a
                  href={displayUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 p-1 text-muted-foreground hover:text-foreground"
                  title="Buka di tab baru"
                >
                  <ExternalLink size={14} />
                </a>
              </div>
            </div>
          )}

          {/* Error Notification */}
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {hasLoadedPairings && loadError && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300">
              <span>{loadError}</span>
              <button
                type="button"
                id="reload-pairings-btn"
                disabled={isWorking}
                onClick={() => void loadPairings(false)}
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 dark:border-amber-700 bg-background px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-muted transition-colors disabled:opacity-50 shrink-0"
              >
                <RefreshCw size={12} className="shrink-0" />
                <span>Muat Ulang</span>
              </button>
            </div>
          )}

          {/* Daftar Layar Publik Terpasang */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-foreground">Daftar Layar Publik Terpasang:</span>
              {hasLoadedPairings ? (
                <span className="text-[11px] text-muted-foreground whitespace-nowrap shrink-0">
                  {pairings.length} perangkat terdaftar
                </span>
              ) : loadError ? (
                <span className="text-[11px] text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
                  Gagal memuat daftar
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground whitespace-nowrap shrink-0">
                  <RefreshCw size={11} className="animate-spin shrink-0" />
                  Memuat daftar...
                </span>
              )}
            </div>

            <div className="divide-y rounded-xl border border-border bg-background overflow-hidden">
              {!hasLoadedPairings && loadError ? (
                <div
                  id="pairings-load-error"
                  role="alert"
                  className="p-6 text-center text-xs space-y-3"
                >
                  <AlertTriangle size={22} className="mx-auto text-amber-600 dark:text-amber-400" />
                  <p className="text-muted-foreground max-w-sm mx-auto leading-relaxed">
                    {loadError}
                  </p>
                  <button
                    type="button"
                    id="reload-pairings-btn"
                    disabled={isWorking}
                    onClick={() => void loadPairings(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted transition-colors disabled:opacity-50"
                  >
                    <RefreshCw size={13} className="shrink-0" />
                    <span>Muat Ulang</span>
                  </button>
                </div>
              ) : !hasLoadedPairings || (isLoadingPairings && pairings.length === 0) ? (
                <div
                  id="pairings-loading-state"
                  role="status"
                  className="p-6 text-center text-xs text-muted-foreground"
                >
                  <RefreshCw size={22} className="mx-auto mb-2 animate-spin text-primary/70" />
                  Memuat daftar layar publik...
                </div>
              ) : pairings.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  <Tv size={24} className="mx-auto mb-2 opacity-40" />
                  Belum ada TV atau proyektor nirkabel yang dipairing saat ini.
                </div>
              ) : (
                pairings.map((item) => {
                  const isExpired = item.status === 'EXPIRED';
                  const deleteLabel = isExpired
                    ? `Hapus riwayat kedaluwarsa ${scopeLabels[item.scope]}`
                    : `Hapus sesi pairing ${scopeLabels[item.scope]}`;

                  return (
                    <div
                      key={item.displayId}
                      className={
                        isExpired
                          ? 'flex flex-row items-center justify-between gap-2.5 sm:gap-3 p-3 sm:p-3.5 hover:bg-muted/10 transition-colors'
                          : 'flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 p-3 sm:p-3.5 hover:bg-muted/10 transition-colors'
                      }
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        {/* Baris 1: Ikon TV, Judul Cakupan Meja, dan Badge Status (Layar Lega md+) */}
                        <div className="flex items-start md:items-center gap-2 min-w-0">
                          <Tv size={15} className="text-primary shrink-0 mt-0.5 md:mt-0" />
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                            <span className="text-xs font-semibold text-foreground leading-snug">
                              {scopeLabels[item.scope]}
                            </span>
                            {/* Badge pada layar lebih lega (md ke atas) agar judul tidak terjepit */}
                            <div className="hidden md:inline-flex shrink-0">
                              {renderStatusBadge(item.status)}
                            </div>
                          </div>
                        </div>

                        {/* Baris 2: Badge Status (Mobile & tablet sempit) + Info Waktu Kedaluwarsa */}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-muted-foreground">
                          {/* Badge khusus tampilan mobile & tablet sempit (< md) agar judul tidak terhimpit */}
                          <div className="inline-flex md:hidden shrink-0">
                            {renderStatusBadge(item.status)}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                            <Clock size={11} className="shrink-0 text-muted-foreground/80" />
                            <span>
                              {item.expiresAt ? (
                                <>Berakhir: {formatExpiration(item.expiresAt)}</>
                              ) : (
                                'Menunggu aktivasi browser TV'
                              )}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Deretan Tombol Aksi */}
                      <div
                        className={
                          isExpired
                            ? 'flex items-center justify-end shrink-0 self-center'
                            : 'flex flex-wrap items-center gap-2 pt-0.5 sm:pt-0 sm:flex-nowrap sm:self-center shrink-0'
                        }
                      >
                        {!isExpired && (
                          <>
                            <button
                              type="button"
                              id={`copy-url-btn-${item.displayId}`}
                              disabled={isWorking}
                              onClick={() => copyPairingUrl(item.displayId)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-[11px] font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50 whitespace-nowrap"
                              title="Salin URL layar publik untuk browser TV / proyektor"
                            >
                              {copiedDisplayId === item.displayId ? (
                                <>
                                  <CheckCircle2 size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Tersalin!</span>
                                </>
                              ) : (
                                <>
                                  {/* Outline icon tautan / link rantai URL */}
                                  <Link size={12} className="shrink-0" />
                                  <span>Salin URL</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isWorking}
                              onClick={() =>
                                void changeConnection(
                                  item.displayId,
                                  item.status === 'DISCONNECTED' ? 'connect' : 'disconnect'
                                )
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-[11px] font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50 whitespace-nowrap"
                              title={item.status === 'DISCONNECTED' ? 'Aktifkan display' : 'Putuskan koneksi'}
                            >
                              <Power size={12} className="shrink-0" />
                              <span>{item.status === 'DISCONNECTED' ? 'Aktifkan' : 'Putuskan'}</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={isWorking}
                          onClick={() =>
                            isExpired
                              ? void clearExpiredPairings(item.displayId)
                              : void cancelPairing(item.displayId)
                          }
                          className={
                            isExpired
                              ? 'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors disabled:opacity-50'
                              : 'ml-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors disabled:opacity-50'
                          }
                          title={isExpired ? 'Hapus riwayat kedaluwarsa' : 'Hapus sesi pairing'}
                          aria-label={deleteLabel}
                        >
                          <Trash2 size={14} className="shrink-0" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Panduan Operasional & Ketentuan Layar Publik (§2.5) */}
          <div className="rounded-xl border border-border bg-muted/20 text-xs overflow-hidden transition-all">
            <button
              type="button"
              id="toggle-operational-guide-btn"
              onClick={() => setIsGuideOpen((prev) => !prev)}
              aria-expanded={isGuideOpen}
              aria-controls="operational-guide-content"
              className="w-full flex items-center justify-between p-3 sm:p-3.5 text-left font-semibold text-foreground hover:bg-muted/40 transition-colors select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary gap-2"
            >
              <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
                <BookOpen size={15} className="text-primary shrink-0 mt-0.5 sm:mt-0" />
                <span className="leading-snug">Panduan Operasional &amp; Ketentuan Layar Publik (TV / Proyektor)</span>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <span className="text-[10px] font-medium bg-primary/10 text-primary px-2 py-0.5 rounded-full whitespace-nowrap">
                  {isGuideOpen ? 'Tutup Panduan' : 'Buka Panduan'}
                </span>
                <ChevronDown
                  size={15}
                  className={`text-muted-foreground transition-transform duration-200 shrink-0 ${isGuideOpen ? 'rotate-180' : ''
                    }`}
                />
              </div>
            </button>

            {isGuideOpen && (
              <div
                id="operational-guide-content"
                className="p-4 pt-1 space-y-3.5 border-t border-border/60 animate-in fade-in duration-200 text-xs"
              >
                {/* 1. Langkah Cepat Menghubungkan (Cara Pakai) */}
                <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-foreground">
                    <Wifi size={14} className="text-primary shrink-0" />
                    <span>1. Langkah Cepat Menghubungkan (Cara Pakai)</span>
                  </div>
                  <ol className="space-y-2 pl-0.5 text-muted-foreground">
                    <li className="flex items-start gap-2">
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-[10px]">
                        1
                      </span>
                      <span>
                        <strong className="text-foreground">Langkah 1 (Jaringan):</strong> Pastikan perangkat display (Smart TV / Android TV Box / Laptop cadangan) terhubung ke <strong className="text-foreground">jaringan Wi-Fi yang sama</strong> (atau koneksi internet yang sama) dengan komputer Meja Pendaftaran.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-[10px]">
                        2
                      </span>
                      <span>
                        <strong className="text-foreground">Langkah 2 (Pembuatan Sesi):</strong> Pilih cakupan meja antrean (<em>Kluster 2</em>, <em>Kluster 3</em>, atau <em>Kedua Meja</em>), lalu klik tombol <strong className="text-foreground">&ldquo;Buat Pairing Baru&rdquo;</strong>. Tautan pairing ini memiliki batas waktu aktivasi <strong className="text-foreground">30 menit</strong> sebelum dibuka di perangkat display.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-[10px]">
                        3
                      </span>
                      <div className="space-y-1">
                        <div>
                          <strong className="text-foreground">Langkah 3 (Membuka Tautan):</strong>
                        </div>
                        <ul className="space-y-1 pl-1">
                          <li className="flex items-start gap-1.5">
                            <span className="text-primary font-bold shrink-0 leading-tight">•</span>
                            <span>
                              <strong className="text-foreground">Jika menggunakan Smart TV / TV Box terpisah:</strong> Salin URL yang muncul, lalu buka pada peramban web (<em>Google Chrome</em>, <em>Edge</em>, atau <em>TV Bro</em>) di TV.
                            </span>
                          </li>
                          <li className="flex items-start gap-1.5">
                            <span className="text-primary font-bold shrink-0 leading-tight">•</span>
                            <span>
                              <strong className="text-foreground">Jika laptop Meja Pendaftaran dicolok kabel HDMI ke TV aula:</strong> Klik tombol ikon <strong className="text-foreground">&ldquo;Buka di tab baru&rdquo;</strong> di samping tautan, lalu seret jendela peramban tersebut ke layar TV/proyektor (<em>mode Extended Display</em>).
                            </span>
                          </li>
                        </ul>
                      </div>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-[10px]">
                        4
                      </span>
                      <span>
                        <strong className="text-foreground">Langkah 4 (Optimalisasi Visual &amp; Audio):</strong> Setelah terbuka di TV, lakukan <strong className="text-foreground">1 kali klik/sentuh</strong> pada layar TV (untuk mengaktifkan izin suara peramban), lalu klik tombol <strong className="text-foreground">&ldquo;Layar Penuh (Full-Screen)&rdquo;</strong>. Anda juga dapat menekan tombol <strong className="text-foreground">&ldquo;Sembunyikan Bilah Atas&rdquo;</strong> agar nomor antrean terpampang lebih besar dan fokus untuk ruang tunggu aula.
                      </span>
                    </li>
                  </ol>
                </div>

                {/* 2. Contoh Perangkat yang Dapat Digunakan */}
                <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-foreground">
                    <Tv size={14} className="text-primary shrink-0" />
                    <span>2. Contoh Perangkat yang Dapat Digunakan</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-muted-foreground">
                    <div className="rounded-md border border-border/60 bg-muted/20 p-2.5 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-foreground">
                        <Tv size={13} className="text-primary shrink-0" />
                        <span>Smart TV / Android TV</span>
                      </div>
                      <p className="text-[11px] leading-relaxed">
                        Langsung buka peramban web bawaan TV (<em>Google Chrome</em>, <em>TV Bro</em>, dll.).
                      </p>
                    </div>

                    <div className="rounded-md border border-border/60 bg-muted/20 p-2.5 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-foreground">
                        <Cast size={13} className="text-primary shrink-0" />
                        <span>TV Digital Biasa + TV Stick/Box</span>
                      </div>
                      <p className="text-[11px] leading-relaxed">
                        Menggunakan perangkat tambahan seperti <em>Xiaomi Mi TV Stick</em>, <em>Chromecast with Google TV</em>, atau <em>STB Android</em>.
                      </p>
                    </div>

                    <div className="rounded-md border border-border/60 bg-muted/20 p-2.5 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-foreground">
                        <Laptop size={13} className="text-primary shrink-0" />
                        <span>Laptop Meja Pendaftaran + Kabel HDMI (Mode Extended)</span>
                      </div>
                      <p className="text-[11px] leading-relaxed">
                        Hubungkan laptop ke TV/proyektor aula. Pastikan pengaturan tampilan menggunakan mode <strong className="text-foreground">Perluas Tampilan (<em>Extend these displays</em>)</strong>, <strong className="text-foreground">BUKAN Duplikasi (<em>Duplicate</em>)</strong>, agar kader tetap dapat menginput data pendaftaran secara privat tanpa terlihat di layar publik.
                      </p>
                    </div>

                    <div className="rounded-md border border-border/60 bg-muted/20 p-2.5 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-foreground">
                        <Laptop size={13} className="text-primary shrink-0" />
                        <span>Monitor / Laptop Cadangan Khusus</span>
                      </div>
                      <p className="text-[11px] leading-relaxed">
                        Menggunakan laptop atau komputer cadangan yang dialokasikan khusus untuk layar ruang tunggu.
                      </p>
                    </div>
                  </div>
                </div>

                {/* 3. Hal yang Harus Dihindari & Pemecahan Masalah (Troubleshooting) */}
                <div className="rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 p-3 shadow-2xs space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200">
                    <AlertTriangle size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>3. Hal yang Harus Dihindari &amp; Pemecahan Masalah (Troubleshooting)</span>
                  </div>
                  <ul className="space-y-2 pl-0.5 text-muted-foreground text-[11px] leading-relaxed">
                    <li className="flex items-start gap-1.5">
                      <span className="text-amber-600 dark:text-amber-400 font-bold shrink-0 leading-tight">•</span>
                      <span>
                        <strong className="text-foreground">Hindari Menyimpan URL ke Bookmark untuk Jangka Panjang:</strong> Setiap tautan pairing memiliki masa aktif <strong className="text-foreground">24 jam</strong> demi privasi dan keamanan antrean. Menyimpan URL ke bookmark akan memunculkan status <em>Sesi Kedaluwarsa</em> pada hari berikutnya. Buatlah pairing baru di setiap hari kegiatan pelayanan.
                      </span>
                    </li>
                    <li className="flex items-start gap-1.5">
                      <span className="text-amber-600 dark:text-amber-400 font-bold shrink-0 leading-tight">•</span>
                      <span>
                        <strong className="text-foreground">Hindari Duplikasi Layar Penuh (<em>Screen Mirroring / Duplicate</em>):</strong> Jangan menduplikasi layar kerja utama laptop Meja Pendaftaran ke TV ruang tunggu karena proses input NIK dan data pribadi warga akan terlihat oleh publik.
                      </span>
                    </li>
                    <li className="flex items-start gap-1.5">
                      <span className="text-amber-600 dark:text-amber-400 font-bold shrink-0 leading-tight">•</span>
                      <span>
                        <strong className="text-foreground">Hindari Fitur Hemat Daya / Layar Mati Otomatis:</strong> Nonaktifkan opsi <em>Sleep / Screen Timeout</em> pada perangkat TV/laptop display agar layar tidak mati otomatis selama jam pelayanan berlangsung.
                      </span>
                    </li>
                    <li className="flex items-start gap-1.5">
                      <span className="text-amber-600 dark:text-amber-400 font-bold shrink-0 leading-tight">•</span>
                      <span>
                        <strong className="text-foreground">Hindari Mengetik URL Panjang Manual dengan Remote TV:</strong> Gunakan mouse nirkabel (<em>wireless mouse</em>) yang dicolokkan ke port USB TV/TV Box, kirim tautan via WhatsApp Web di peramban TV, atau gunakan kabel HDMI mode <em>Extended</em> via tombol <strong className="text-foreground">&ldquo;Buka di tab baru&rdquo;</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-1.5">
                      <span className="text-amber-600 dark:text-amber-400 font-bold shrink-0 leading-tight">•</span>
                      <div className="space-y-1">
                        <div>
                          <strong className="text-foreground">Solusi Jika Suara Panggilan di TV Tidak Berbunyi:</strong>
                        </div>
                        <ul className="space-y-1 pl-1">
                          <li className="flex items-start gap-1.5">
                            <span className="text-amber-600 dark:text-amber-400 font-bold shrink-0 leading-tight">-</span>
                            <span>
                              Lakukan 1 kali klik/sentuh pada layar TV ruang tunggu untuk membuka izin pembatasan suara otomatis (<em>autoplay policy</em>) peramban.
                            </span>
                          </li>
                          <li className="flex items-start gap-1.5">
                            <span className="text-amber-600 dark:text-amber-400 font-bold shrink-0 leading-tight">-</span>
                            <span>
                              Buka menu <strong className="text-foreground">Operasional → Audio</strong>, pastikan saklar <em>Suara Panggilan Antrean</em> aktif (hijau) dan tombol <em>Suara TV Ruang Tunggu</em> berstatus <strong className="text-foreground">&ldquo;Suara Aktif&rdquo;</strong>.
                            </span>
                          </li>
                          <li className="flex items-start gap-1.5">
                            <span className="text-amber-600 dark:text-amber-400 font-bold shrink-0 leading-tight">-</span>
                            <span>
                              Pastikan volume fisik TV atau speaker aktif aula tidak dalam keadaan bisu (<em>mute</em>).
                            </span>
                          </li>
                        </ul>
                      </div>
                    </li>
                  </ul>
                </div>

                {/* 4. Ketentuan Keamanan, Privasi & Masa Berlaku Sesi (§2.5) */}
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/20 p-3 shadow-2xs space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-200">
                    <ShieldCheck size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>4. Ketentuan Keamanan, Privasi &amp; Masa Berlaku Sesi (§2.5)</span>
                  </div>
                  <ul className="space-y-1.5 pl-0.5 text-muted-foreground text-[11px] leading-relaxed">
                    <li className="flex items-start gap-1.5">
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold shrink-0 leading-tight">•</span>
                      <span>
                        <strong className="text-foreground">Layar Publik Bersifat <em>Read-Only</em>:</strong> Hanya menampilkan nomor antrean (misal: A-001, B-002), nama meja kluster, status antrean (<em>Dipanggil, Sedang Diperiksa, Selesai, Dilewati</em>), serta total antrean &amp; jumlah menunggu tanpa menampilkan data pribadi sensitif (NIK, nama warga, atau hasil skrining medis).
                      </span>
                    </li>
                    <li className="flex items-start gap-1.5">
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold shrink-0 leading-tight">•</span>
                      <span>
                        <strong className="text-foreground">Masa Berlaku Otomatis &amp; Pembersihan Data (<em>Auto-Wipe</em>):</strong> Tiket pairing yang belum dibuka kedaluwarsa dalam 30 menit. Sesi yang telah aktif berlaku selama 24 jam. Begitu kedaluwarsa atau diputus oleh kader, tampilan TV otomatis kembali ke status siaga (<em>standby</em>) dan seluruh data antrean seketika dibersihkan dari layar TV.
                      </span>
                    </li>
                    <li className="flex items-start gap-1.5">
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold shrink-0 leading-tight">•</span>
                      <span>
                        <strong className="text-foreground">Kendali Penuh Meja Pendaftaran:</strong> Petugas/kader di Meja Pendaftaran bebas mengaktifkan kembali (<em>Connect</em>), memutuskan sementara (<em>Disconnect</em>), atau menghapus (<em>Delete</em>) sesi pairing layar publik kapan saja melalui daftar perangkat pada halaman <strong className="text-foreground">Operasional → Layar Publik</strong> ini tanpa mengganggu pelayanan meja.
                      </span>
                    </li>
                  </ul>
                </div>

                {/* Tombol Tutup Cepat di Bagian Bawah Panduan */}
                <div className="pt-1 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setIsGuideOpen(false)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors px-2.5 py-1 rounded-md hover:bg-muted"
                  >
                    <ChevronDown size={13} className="rotate-180" />
                    Tutup Panduan Operasional
                  </button>
                </div>
              </div>
            )}
          </div>
    </>
  );

  if (variant === 'page') {
    return (
      <div className="w-full rounded-2xl border border-border bg-card p-4 sm:p-6 shadow-sm space-y-4 sm:space-y-5 overflow-x-hidden">
        <div className="flex items-center gap-3 border-b pb-3.5 sm:pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
            <Ticket size={22} />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-foreground">
              Pairing Layar Publik (TV / Proyektor)
            </h2>
            <p className="text-xs text-muted-foreground">
              Kelola sesi pairing layar TV atau proyektor ruang tunggu melalui Wi-Fi atau kabel HDMI
            </p>
          </div>
        </div>
        <div className="space-y-4 sm:space-y-5 min-w-0">
          {panelBody}
        </div>
      </div>
    );
  }

  return panelBody;
}

export function PublicDisplayDialog({
  isOpen,
  onClose,
  onActiveCountChange,
}: Readonly<PublicDisplayDialogProps>) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="public-display-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        className="relative flex flex-col w-full max-w-2xl max-h-[90vh] rounded-2xl border border-border bg-background p-4 sm:p-6 shadow-2xl animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="flex items-center gap-3 border-b pb-3.5 sm:pb-4 shrink-0">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
            <Ticket size={22} />
          </div>
          <h2 id="public-display-dialog-title" className="text-base font-bold text-foreground">
            Layar Publik
          </h2>
        </div>

        {/* Scrollable Content Body */}
        <div className="overflow-y-auto overflow-x-hidden flex-1 min-h-0 space-y-4 sm:space-y-5 py-3 sm:py-4 pr-1.5 sm:pr-2.5 [scrollbar-gutter:stable]">
          <PublicDisplayPanel
            variant="modal"
            active={isOpen}
            onActiveCountChange={onActiveCountChange}
          />
        </div>

        {/* Footer Modal */}
        <div className="flex justify-end pt-3 border-t shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
