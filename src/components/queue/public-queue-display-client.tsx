"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  Tv,
  Maximize2,
  Minimize2,
  CheckCircle2,
  Radio,
  WifiOff,
  RefreshCw,
  AlertCircle,
  Clock,
  Ticket,
  Users,
  ChevronUp,
  ChevronDown,
  Volume2,
  VolumeX
} from "lucide-react";

import {
  type PublicDisplayConnectionState,
  type QueueSynchronizationSnapshot,
  type QueueCategory,
  type QueueStatus
} from "@/types/queue";

import { getAudioManager } from "@/lib/audio-manager";
import { useAudioOutput } from "@/hooks/use-audio-output";
import { useQueueAudioSync } from "@/hooks/use-queue-audio-sync";
import { QUEUE_HTTP_POLLING_POLICY, useVersionedPolling } from "./use-versioned-polling";
import { fetchClient, readJsonSafely } from "@/lib/fetch-client";

const DISPLAY_CREDENTIAL_STORAGE_KEY = "sipm.public-display.credentials";
const EXPIRED_STATE_DURATION_MS = 2_000;

type DisplaySessionErrorCode =
  | "DISPLAY_DISCONNECTED"
  | "DISPLAY_SESSION_EXPIRED"
  | "INVALID_DISPLAY_CREDENTIAL";

class DisplaySessionError extends Error {
  constructor(readonly code: DisplaySessionErrorCode) {
    super(code);
  }
}

interface DisplayCredentials {
  credential: string;
  displayId: string;
}

function isDisplayCredentials(value: unknown): value is DisplayCredentials {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const record = value as Record<string, unknown>;
  return typeof record.credential === "string" && typeof record.displayId === "string";
}

function readDisplayCredentials(): DisplayCredentials | null {
  if (typeof window === "undefined") return null;

  const displayId = new URLSearchParams(window.location.search).get("displayId");
  const credential = new URLSearchParams(window.location.hash.slice(1)).get("credential");

  if (displayId && credential) {
    const credentials = { credential, displayId };
    try {
      sessionStorage.setItem(DISPLAY_CREDENTIAL_STORAGE_KEY, JSON.stringify(credentials));
    } catch {
      // Browsers with blocked sessionStorage will use tab memory
    }
    // Remove secret credential fragment from address bar for security
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    return credentials;
  }

  try {
    const stored = sessionStorage.getItem(DISPLAY_CREDENTIAL_STORAGE_KEY);
    const parsed: unknown = stored ? JSON.parse(stored) : null;
    return isDisplayCredentials(parsed) ? parsed : null;
  } catch {
    try {
      sessionStorage.removeItem(DISPLAY_CREDENTIAL_STORAGE_KEY);
    } catch {
      // Ignored
    }
    return null;
  }
}

function clearDisplayCredentials(): void {
  try {
    sessionStorage.removeItem(DISPLAY_CREDENTIAL_STORAGE_KEY);
  } catch {
    // Ignored
  }
  if (typeof window !== "undefined") {
    window.history.replaceState(null, "", window.location.pathname);
  }
}

function formatCategoryTitle(category: QueueCategory): string {
  return category === "KLUSTER_2" ? "Meja Kluster 2" : "Meja Kluster 3";
}

function formatActiveQueueNumber(category: QueueCategory, queueNumber: number | null): string {
  if (queueNumber === null) return "—";
  const prefix = category === "KLUSTER_2" ? "A" : "B";
  return `${prefix}-${String(queueNumber).padStart(3, "0")}`;
}

export function getQueueStatusBadge(status?: QueueStatus | string | null): {
  label: string;
  className: string;
} | null {
  if (!status) {
    return {
      label: "Dipanggil",
      className: "bg-amber-100 text-amber-800 border-amber-300"
    };
  }

  const normalized = status.toUpperCase().replace(/\s+/g, "_");

  if (normalized === "MENUNGGU") {
    return null;
  }

  if (normalized === "SEDANG_DIPERIKSA") {
    return {
      label: "Sedang Diperiksa",
      className: "bg-sky-100 text-sky-800 border-sky-300"
    };
  }

  if (normalized === "SELESAI") {
    return {
      label: "Selesai",
      className: "bg-emerald-100 text-emerald-800 border-emerald-300"
    };
  }

  if (normalized === "DILEWATI") {
    return {
      label: "Dilewati",
      className: "bg-orange-100 text-orange-800 border-orange-300"
    };
  }

  if (normalized === "SELESAI/DILEWATI" || normalized === "SELESAI_DILEWATI") {
    return {
      label: "Selesai/Dilewati",
      className: "bg-emerald-100 text-emerald-800 border-emerald-300"
    };
  }

  if (normalized === "DIPANGGIL" || normalized === "DIPANGGIL_ULANG") {
    return {
      label: "Dipanggil",
      className: "bg-amber-100 text-amber-800 border-amber-300"
    };
  }

  return {
    label: status,
    className: "bg-slate-100 text-slate-800 border-slate-300"
  };
}

export function PublicQueueDisplayClient() {
  const { isAutoplayBlocked } = useAudioOutput();

  const [credentials, setCredentials] = useState<DisplayCredentials | null>(null);
  const [hasReadCredentials, setHasReadCredentials] = useState(false);
  const [hasCheckedAutoplay, setHasCheckedAutoplay] = useState(false);
  const hasCheckedAutoplayRef = useRef(false);
  const isAutoplayBlockedRef = useRef(isAutoplayBlocked);
  const lastReportedAutoplayRef = useRef<boolean | null>(null);
  const lastReportedDisplayIdRef = useRef<string | null>(null);
  isAutoplayBlockedRef.current = isAutoplayBlocked;
  hasCheckedAutoplayRef.current = hasCheckedAutoplay;
  const [terminalReason, setTerminalReason] = useState<
    Exclude<DisplaySessionErrorCode, "DISPLAY_DISCONNECTED"> | null
  >(null);
  const [terminalState, setTerminalState] = useState<"Expired" | "Unpaired" | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [clockText, setClockText] = useState<{ dayDate: string; time: string }>({
    dayDate: "",
    time: ""
  });

  // Client-side real-time clock for TV/Projector display
  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const dayDateFormatter = new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
      });
      const timeFormatter = new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
        hourCycle: "h23"
      });
      setClockText({
        dayDate: dayDateFormatter.format(now),
        time: `${timeFormatter.format(now).replace(/\./g, ":")} WIB`
      });
    };

    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, []);

  // Listen to fullscreen changes
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const [isHeaderCollapsed, setIsHeaderCollapsed] = useState(false);

  // Baca preferensi ciutkan bilah atas dari penyimpanan sesi layar publik
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem("sipm.public-display.header-collapsed");
      if (stored === "true") {
        setIsHeaderCollapsed(true);
      }
    } catch {
      // Abaikan jika penyimpanan dibatasi browser
    }
  }, []);

  const handleToggleHeader = (collapsed: boolean) => {
    setIsHeaderCollapsed(collapsed);
    try {
      sessionStorage.setItem("sipm.public-display.header-collapsed", String(collapsed));
    } catch {
      // Abaikan jika penyimpanan dibatasi browser
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => { });
    } else {
      document.exitFullscreen().catch(() => { });
    }
  };

  useEffect(() => {
    setCredentials(readDisplayCredentials());
    setHasReadCredentials(true);
  }, []);

  useEffect(() => {
    if (terminalState !== "Expired") {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setTerminalState("Unpaired");
    }, EXPIRED_STATE_DURATION_MS);

    return () => window.clearTimeout(timeoutId);
  }, [terminalState]);

  const fetchSnapshot = useCallback(
    async (signal: AbortSignal): Promise<QueueSynchronizationSnapshot> => {
      if (!credentials) {
        throw new DisplaySessionError("INVALID_DISPLAY_CREDENTIAL");
      }

      const headers: Record<string, string> = {
        "x-public-display-credential": credentials.credential,
        "x-public-display-id": credentials.displayId
      };
      if (hasCheckedAutoplayRef.current) {
        headers["x-public-display-autoplay-blocked"] = String(isAutoplayBlockedRef.current);
      }

      const response = await fetchClient("/api/v1/public-display/snapshot", {
        cache: "no-store",
        retries: 0,
        timeoutMs: QUEUE_HTTP_POLLING_POLICY.maximumAcceptableDelayMs,
        errorContext: "PublicQueueDisplay.snapshot",
        headers,
        signal
      });
      const body = (await readJsonSafely<{ code?: string }>(response));

      if (!response.ok) {
        // Bedakan galat autentikasi resmi dari galat jaringan / server sementara:
        // - HTTP 410: Sesi kedaluwarsa atau izin dicabut oleh Meja Pendaftaran
        // - HTTP 409: Sambungan dinonaktifkan sementara dari Meja Pendaftaran
        // - HTTP 401: Kredensial tidak valid
        if (response.status === 410 && body?.code === "DISPLAY_SESSION_EXPIRED") {
          throw new DisplaySessionError("DISPLAY_SESSION_EXPIRED");
        }

        if (response.status === 409 && body?.code === "DISPLAY_DISCONNECTED") {
          throw new DisplaySessionError("DISPLAY_DISCONNECTED");
        }

        if (
          response.status === 401 &&
          (!body?.code || body.code === "INVALID_DISPLAY_CREDENTIAL")
        ) {
          throw new DisplaySessionError("INVALID_DISPLAY_CREDENTIAL");
        }

        // Galat server sementara (HTTP 500, 502, 503, 504) atau kegagalan jaringan lainnya
        // Jangan menganggap kegagalan ini sebagai kesalahan fatal INVALID_DISPLAY_CREDENTIAL
        throw new Error(
          body?.code
            ? `Server error: ${body.code}`
            : `Galat server sementara (HTTP ${response.status})`
        );
      }

      return body as QueueSynchronizationSnapshot;
    },
    [credentials]
  );

  const handleTerminalError = useCallback((error: unknown) => {
    // Fungsi ini HANYA dipanggil jika server secara eksplisit mengembalikan
    // status kedaluwarsa sesi (DISPLAY_SESSION_EXPIRED) atau kredensial tidak valid (INVALID_DISPLAY_CREDENTIAL).
    if (!(error instanceof DisplaySessionError)) {
      return;
    }

    if (error.code === "DISPLAY_SESSION_EXPIRED") {
      setTerminalReason("DISPLAY_SESSION_EXPIRED");
      setTerminalState("Expired");
      setCredentials(null);
      clearDisplayCredentials();
      return;
    }

    if (error.code === "INVALID_DISPLAY_CREDENTIAL") {
      setTerminalReason("INVALID_DISPLAY_CREDENTIAL");
      setTerminalState("Unpaired");
      setCredentials(null);
      clearDisplayCredentials();
    }
  }, []);

  const polling = useVersionedPolling({
    enabled: credentials !== null && terminalState === null,
    fetchSnapshot,
    isTerminalError: (error) =>
      error instanceof DisplaySessionError &&
      (error.code === "DISPLAY_SESSION_EXPIRED" ||
        error.code === "INVALID_DISPLAY_CREDENTIAL"),
    onTerminalError: handleTerminalError,
    cacheKey: credentials ? `public-display:${credentials.displayId}` : undefined
  });

  const explicitDisconnect =
    polling.error instanceof DisplaySessionError && polling.error.code === "DISPLAY_DISCONNECTED";

  const connectionState: PublicDisplayConnectionState = !hasReadCredentials
    ? "Pairing"
    : terminalState ??
    (!credentials
      ? "Unpaired"
      : explicitDisconnect || !polling.isOnline
        ? "Disconnected"
        : polling.isLoading
          ? "Pairing"
          : polling.isReconnecting
            ? "Reconnecting"
            : "Connected");

  const snapshot = terminalState || explicitDisconnect ? null : polling.data;

  // Sumber kebenaran audio Layar Publik mengikuti snapshot server lintas perangkat
  const isAudioMasterEnabled = snapshot?.isAudioMasterEnabled !== false;
  const isTvAudioEnabled = snapshot?.isTvAudioEnabled !== false;
  const isTvAudioAllowed = isAudioMasterEnabled && isTvAudioEnabled;
  const hasSnapshot = Boolean(snapshot);
  const isAudioReady = hasSnapshot && isTvAudioAllowed;
  const showAutoplayUnlockPrompt = isAudioReady && isAutoplayBlocked;

  // Efek aktivasi AudioManager sesuai izin audio dari snapshot server
  useEffect(() => {
    let cancelled = false;
    const manager = getAudioManager();
    manager.init();
    if (isAudioReady) {
      manager.setAudioEnabled(true);
      void manager.unlockAudio(false).finally(() => {
        if (!cancelled) {
          isAutoplayBlockedRef.current = manager.getState().isAutoplayBlocked;
          hasCheckedAutoplayRef.current = true;
          setHasCheckedAutoplay(true);
        }
      });
    } else if (hasSnapshot && !isTvAudioAllowed) {
      manager.setAudioEnabled(false);
    }
    return () => {
      cancelled = true;
    };
  }, [isAudioReady, hasSnapshot, isTvAudioAllowed]);

  const refreshPolling = polling.refresh;

  // Laporkan perubahan status blokir autoplay ke server 1x secara terkendali (tanpa polling loop)
  useEffect(() => {
    if (!credentials) {
      lastReportedAutoplayRef.current = null;
      lastReportedDisplayIdRef.current = null;
      return;
    }

    if (terminalState !== null || !hasCheckedAutoplay || !isAudioReady) {
      return;
    }

    if (lastReportedDisplayIdRef.current !== credentials.displayId) {
      lastReportedDisplayIdRef.current = credentials.displayId;
      lastReportedAutoplayRef.current = null;
    }

    if (lastReportedAutoplayRef.current === isAutoplayBlocked) {
      return;
    }

    lastReportedAutoplayRef.current = isAutoplayBlocked;
    isAutoplayBlockedRef.current = isAutoplayBlocked;
    refreshPolling();
  }, [
    credentials,
    terminalState,
    hasCheckedAutoplay,
    isAudioReady,
    isAutoplayBlocked,
    refreshPolling
  ]);

  // Membuka pembatasan autoplay browser pada interaksi pengguna di layar TV
  useEffect(() => {
    const handleUnlockInteraction = () => {
      const manager = getAudioManager();
      manager.init();
      void manager.unlockAudio(true);
    };

    window.addEventListener("click", handleUnlockInteraction);
    window.addEventListener("keydown", handleUnlockInteraction);
    window.addEventListener("touchstart", handleUnlockInteraction);

    return () => {
      window.removeEventListener("click", handleUnlockInteraction);
      window.removeEventListener("keydown", handleUnlockInteraction);
      window.removeEventListener("touchstart", handleUnlockInteraction);
    };
  }, []);

  const handleActivateBrowserAudio = useCallback(async () => {
    const manager = getAudioManager();
    manager.init();
    manager.setAudioEnabled(true);
    await manager.unlockAudio(true);
    isAutoplayBlockedRef.current = manager.getState().isAutoplayBlocked;
    hasCheckedAutoplayRef.current = true;
    setHasCheckedAutoplay(true);
  }, []);

  // Sinkronisasi audio panggilan antrean terarah ke perangkat Layar Publik (§1.E)
  // Audio hanya diputar jika Saklar Induk Global aktif DAN Suara lokal aktif.
  const effectiveLatestCall = isAudioReady ? (snapshot?.latestCall ?? null) : null;
  const effectiveRecentCalls = isAudioReady ? (snapshot?.recentCalls ?? null) : null;
  useQueueAudioSync(effectiveLatestCall, effectiveRecentCalls, { isReady: isAudioReady });

  return (
    <main
      id="public-queue-display-container"
      className={`min-h-screen flex flex-col justify-between bg-slate-50 text-slate-900 selection:bg-emerald-100 font-sans transition-all duration-300 ${isHeaderCollapsed
        ? "p-3 sm:p-5 md:p-6 lg:p-8"
        : "p-4 sm:p-6 md:p-8 lg:p-10"
        }`}
    >
      {/* HEADER: Identitas Layar Publik, Status Koneksi, Jam Real-Time, & Tombol Full-Screen */}
      {!isHeaderCollapsed && (
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 bg-white/90 backdrop-blur-xs px-4 sm:px-6 py-2.5 sm:py-3 rounded-2xl shadow-xs border border-slate-200 animate-in fade-in slide-in-from-top-3 duration-200">
          {/* Pojok Kiri Atas: Logo Posyandu & Teks POSYANDU SIDA MUKTI */}
          <div className="flex items-center gap-3.5">
            <div className="relative flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-xs border border-slate-200">
              <Image
                src="/images/logo_posyandu.png"
                alt="Logo Posyandu"
                width={44}
                height={44}
                className="h-full w-full object-contain"
                priority
              />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                POSYANDU SIDA MUKTI
              </h1>
            </div>
          </div>

          {/* Kontrol & Status Sisi Kanan */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            {/* Jam Real-Time Client-Side Asia/Jakarta */}
            {clockText.time && (
              <div
                id="display-clock"
                className="hidden lg:flex items-center gap-2 bg-slate-100 text-slate-700 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold"
              >
                <Clock size={14} className="text-emerald-600" />
                <span>{clockText.dayDate}</span>
                <span className="font-bold text-slate-900">• {clockText.time}</span>
              </div>
            )}

            {/* Indikator Status Koneksi (6 State Sesuai Spesifikasi §2.4.4 & §1.4) */}
            {connectionState === "Reconnecting" ? (
              <button
                id="display-connection-status"
                type="button"
                onClick={polling.refresh}
                title="Klik untuk mencoba menyambungkan ulang sekarang"
                aria-label="Reconnecting — klik untuk menyambungkan ulang sekarang"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors shadow-2xs bg-sky-50 hover:bg-sky-100 text-sky-800 border-sky-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                <RefreshCw size={15} className="text-sky-600 animate-spin" />
                <span>{connectionState}</span>
              </button>
            ) : (
              <div
                id="display-connection-status"
                role="status"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors shadow-2xs ${connectionState === "Connected"
                  ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                  : connectionState === "Pairing"
                    ? "bg-amber-50 text-amber-800 border-amber-300"
                    : connectionState === "Disconnected"
                      ? "bg-slate-100 text-slate-700 border-slate-300"
                      : connectionState === "Expired"
                        ? "bg-red-50 text-red-800 border-red-300"
                        : "bg-slate-100 text-slate-700 border-slate-300"
                  }`}
              >
                {connectionState === "Connected" && <CheckCircle2 size={15} className="text-emerald-600" />}
                {connectionState === "Pairing" && <Radio size={15} className="text-amber-600 animate-pulse" />}
                {connectionState === "Disconnected" && <WifiOff size={15} className="text-slate-500" />}
                {connectionState === "Expired" && <AlertCircle size={15} className="text-red-600" />}
                {connectionState === "Unpaired" && <Tv size={15} className="text-slate-500" />}
                <span>{connectionState}</span>
              </div>
            )}

            {/* Indikator Visual Audio Layar Publik Nonaktif */}
            {hasSnapshot && !isTvAudioAllowed && (
              <div
                id="public-display-audio-master-disabled-badge"
                role="status"
                title={
                  !isAudioMasterEnabled
                    ? "Suara panggilan antrean dibisukan secara terpusat oleh Meja Pendaftaran"
                    : "Audio 1 (Layar Publik) sedang dinonaktifkan oleh Meja Pendaftaran"
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 text-xs font-semibold shadow-2xs animate-in fade-in duration-200"
              >
                <VolumeX size={14} className="text-amber-600 shrink-0" />
                <span>{!isAudioMasterEnabled ? "Audio Sentral Nonaktif" : "Audio Layar Nonaktif"}</span>
              </div>
            )}

            {/* Tombol Ringan Aktivasi Suara Browser Saat Diblokir Kebijakan Autoplay */}
            {showAutoplayUnlockPrompt && (
              <button
                id="public-display-autoplay-unlock-button"
                type="button"
                onClick={() => void handleActivateBrowserAudio()}
                title="Audio 1 sudah aktif. Sentuh layar / klik / tekan OK atau Enter sekali agar browser TV mengizinkan suara panggilan."
                aria-label="Ketuk untuk Suara TV — Audio 1 sudah aktif, sentuh layar sekali agar browser TV mengizinkan suara panggilan"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold shadow-2xs transition-colors cursor-pointer animate-in fade-in duration-200 whitespace-nowrap"
              >
                <Volume2 size={14} className="text-amber-700 shrink-0" />
                <span>Ketuk untuk Suara TV</span>
              </button>
            )}

            {/* Tombol Toggle Layar Penuh (Full-Screen) */}
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? "Keluar Layar Penuh" : "Mode Layar Penuh (Full-Screen)"}
              aria-label={isFullscreen ? "Keluar Layar Penuh" : "Mode Layar Penuh (Full-Screen)"}
              className="inline-flex items-center justify-center h-8 w-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 transition-colors shadow-2xs"
            >
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>

            {/* Tombol Sembunyikan / Ciutkan Bilah Atas */}
            <button
              id="toggle-collapse-header-button"
              type="button"
              onClick={() => handleToggleHeader(true)}
              title="Sembunyikan Bilah Atas (Fokus Kartu Antrean)"
              aria-label="Sembunyikan Bilah Atas"
              className="inline-flex items-center justify-center h-8 w-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 transition-colors shadow-2xs"
            >
              <ChevronUp size={16} className="text-slate-600" />
            </button>
          </div>
        </header>
      )}

      {/* TOMBOL PENGEMBALI / RESTORE KETIKA BILAH ATAS DISEMBUNYIKAN */}
      {isHeaderCollapsed && (
        <aside
          aria-label="Kontrol Tampilan Layar Publik"
          className="fixed top-3 right-3 sm:top-4 sm:right-6 z-50 flex flex-wrap items-center justify-end gap-2 max-w-[calc(100vw-1.5rem)] animate-in fade-in slide-in-from-top-2 duration-200"
        >
          {/* Indikator Audio Layar Publik Nonaktif (Mode Fullscreen/Collapsed) */}
          {hasSnapshot && !isTvAudioAllowed && (
            <div
              id="public-display-audio-master-disabled-badge-collapsed"
              role="status"
              title={
                !isAudioMasterEnabled
                  ? "Suara dibisukan terpusat oleh Meja Pendaftaran"
                  : "Audio 1 (Layar Publik) sedang dinonaktifkan oleh Meja Pendaftaran"
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-amber-300 bg-amber-50/95 text-amber-800 text-[11px] font-semibold shadow-sm backdrop-blur-xs animate-in fade-in duration-200"
            >
              <VolumeX size={12} className="text-amber-600 shrink-0" />
              <span className="hidden sm:inline">
                {!isAudioMasterEnabled ? "Audio Sentral Nonaktif" : "Audio Layar Nonaktif"}
              </span>
            </div>
          )}

          {/* Tombol Ringan Aktivasi Suara Browser Mode Collapsed Saat Autoplay Diblokir */}
          {showAutoplayUnlockPrompt && (
            <button
              id="public-display-autoplay-unlock-button-collapsed"
              type="button"
              onClick={() => void handleActivateBrowserAudio()}
              title="Audio 1 sudah aktif. Sentuh layar / klik / tekan OK atau Enter sekali agar browser TV mengizinkan suara panggilan."
              aria-label="Ketuk untuk Suara TV — Audio 1 sudah aktif, sentuh layar sekali agar browser TV mengizinkan suara panggilan"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-amber-300 bg-amber-50/95 hover:bg-amber-100 text-amber-900 text-[11px] font-semibold shadow-sm backdrop-blur-xs transition-colors cursor-pointer animate-in fade-in duration-200 whitespace-nowrap"
            >
              <Volume2 size={13} className="text-amber-700 shrink-0" />
              <span>Ketuk untuk Suara TV</span>
            </button>
          )}

          {/* Tombol Toggle Layar Penuh Cepat */}
          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? "Keluar Layar Penuh" : "Mode Layar Penuh (Full-Screen)"}
            aria-label={isFullscreen ? "Keluar Layar Penuh" : "Mode Layar Penuh (Full-Screen)"}
            className="inline-flex items-center justify-center h-8 w-8 rounded-full border border-slate-200 bg-white/90 hover:bg-white text-slate-700 hover:text-slate-900 shadow-sm backdrop-blur-xs transition-all hover:scale-105 active:scale-95"
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>

          {/* Tombol Tampilkan Bilah Atas */}
          <button
            id="toggle-expand-header-button"
            type="button"
            onClick={() => handleToggleHeader(false)}
            title="Tampilkan Kembali Bilah Atas"
            aria-label="Tampilkan Kembali Bilah Atas"
            className="inline-flex items-center justify-center h-8 w-8 rounded-full border border-slate-200 bg-white/90 hover:bg-white text-slate-700 hover:text-emerald-700 shadow-sm backdrop-blur-xs transition-all hover:scale-105 active:scale-95"
          >
            <ChevronDown size={16} className="text-emerald-600" />
          </button>
        </aside>
      )}

      {/* Pita Keterangan Singkat Non-Blocking Saat Browser TV Belum Mengizinkan Suara */}
      {showAutoplayUnlockPrompt && (
        <div
          id="public-display-autoplay-notice"
          role="status"
          className={`mx-auto w-full max-w-4xl flex items-center justify-center gap-2 rounded-2xl border border-amber-300/90 bg-amber-50/95 px-4 py-2 text-center text-xs sm:text-sm text-amber-900 shadow-2xs animate-in fade-in duration-200 ${isHeaderCollapsed ? "mt-11 sm:mt-12" : "mt-3 sm:mt-4"
            }`}
        >
          <Volume2 size={15} className="text-amber-700 shrink-0" aria-hidden="true" />
          <p className="leading-snug">
            <strong className="font-bold">Audio 1 sudah aktif.</strong>{" "}
            Sentuh layar, klik, atau tekan OK/Enter sekali agar browser TV mengizinkan suara panggilan.
          </p>
        </div>
      )}

      {/* AREA UTAMA KARTU RINCIAN ANTREAN */}
      <div
        className={`flex-1 flex flex-col justify-center transition-all duration-300 ${isHeaderCollapsed ? "my-2 sm:my-3" : "my-6"
          }`}
      >
        {snapshot ? (
          <div
            id="public-cards-grid"
            className={`grid gap-6 ${snapshot.categories.length > 1 ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1 max-w-3xl mx-auto w-full"
              }`}
          >
            {snapshot.categories.map((category) => {
              const activeNumberDisplay =
                category.formattedActiveQueueNumber ||
                formatActiveQueueNumber(category.category, category.activeQueueNumber);
              const hasActiveQueue = category.activeQueueNumber !== null;

              return (
                <article
                  key={category.category}
                  className={`flex flex-col justify-between rounded-3xl border border-slate-200 bg-white shadow-lg hover:shadow-xl transition-all relative overflow-hidden ${isHeaderCollapsed
                    ? "p-5 sm:p-7 lg:p-8"
                    : "p-6 sm:p-8 lg:p-10"
                    }`}
                >
                  {/* Banner Strip Aksen Hijau Daun Segar */}
                  <div
                    className={`absolute top-0 left-0 right-0 h-3 ${category.category === "KLUSTER_2" ? "bg-emerald-600" : "bg-teal-600"
                      }`}
                  />

                  {/* Header Kartu Kluster: Judul di Posisi Tengah & Tanpa Badge Jalur */}
                  <div
                    className={`border-b border-slate-100 transition-all text-center ${isHeaderCollapsed ? "pb-4" : "pb-5"
                      }`}
                  >
                    <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight text-center">
                      {formatCategoryTitle(category.category)}
                    </h2>
                  </div>

                  {/* Area Nomor Sedang Dipanggil (Sorotan Utama Layar Publik) */}
                  <div
                    className={`text-center bg-slate-50/80 rounded-2xl border border-slate-200/80 transition-all ${isHeaderCollapsed
                      ? "my-4 sm:my-6 p-5 sm:p-7"
                      : "my-6 sm:my-8 p-6 sm:p-8"
                      }`}
                  >
                    <span className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-500 block mb-2">
                      Nomor Antrean Sedang Dipanggil
                    </span>

                    {hasActiveQueue ? (
                      <div className="space-y-1">
                        <p
                          id={`active-queue-${category.category.toLowerCase()}`}
                          className="text-6xl sm:text-7xl lg:text-8xl font-black tabular-nums tracking-tight text-slate-900 animate-in zoom-in-95 duration-300"
                        >
                          {activeNumberDisplay}
                        </p>
                        {(() => {
                          const statusBadge = getQueueStatusBadge(category.status);
                          if (!statusBadge) return null;
                          const isPulsing = category.status?.toUpperCase() !== "SELESAI";
                          return (
                            <span
                              className={`inline-block text-xs font-bold px-3 py-1 rounded-full border ${isPulsing ? "animate-pulse" : ""
                                } ${statusBadge.className}`}
                            >
                              {statusBadge.label}
                            </span>
                          );
                        })()}
                      </div>
                    ) : (
                      <div className="py-4 space-y-2">
                        <p
                          id={`active-queue-${category.category.toLowerCase()}`}
                          className="text-5xl sm:text-6xl font-light text-slate-300"
                        >
                          —
                        </p>
                        {/* Keadaan kosong eksplisit: Belum ada antrean yang dipanggil -> Belum ada panggilan */}
                        <span className="inline-block text-xs font-semibold text-slate-500 bg-slate-200/60 px-3.5 py-1 rounded-full">
                          Belum ada panggilan
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Metrik Antrean: Total Antrean & Sisa Antrean Menunggu */}
                  <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-100">
                    {/* Total Antrean Hari Ini */}
                    <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/60 text-center">
                      <span className="text-xs font-semibold text-slate-500 flex items-center justify-center gap-1.5">
                        <Users size={14} className="text-slate-400" />
                        Total Antrean
                      </span>
                      <p
                        id={`total-queue-${category.category.toLowerCase()}`}
                        className="text-3xl sm:text-4xl font-extrabold text-slate-900 mt-1 tabular-nums"
                      >
                        {category.totalQueue}
                      </p>
                    </div>

                    {/* Jumlah Antrean Menunggu */}
                    <div className="bg-emerald-50/50 rounded-2xl p-4 border border-emerald-200/60 text-center">
                      <span className="text-xs font-semibold text-emerald-800 flex items-center justify-center gap-1.5">
                        <Clock size={14} className="text-emerald-600" />
                        Jumlah Menunggu
                      </span>
                      <p
                        id={`waiting-queue-${category.category.toLowerCase()}`}
                        className="text-3xl sm:text-4xl font-extrabold text-emerald-800 mt-1 tabular-nums"
                      >
                        {category.waitingQueue}
                      </p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          /* STATE KETIKA BELUM ADA PAIRING ATAU SESI EXPIRED */
          <div className="max-w-xl mx-auto w-full text-center bg-white border border-slate-200 rounded-3xl p-8 sm:p-12 shadow-md space-y-5">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-xs">
              {terminalState === "Expired" ? <AlertCircle size={40} /> : <Ticket size={40} />}
            </div>

            <div className="space-y-2">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900">
                {terminalState === "Expired"
                  ? "Sesi Layar Publik Kedaluwarsa"
                  : terminalReason === "INVALID_DISPLAY_CREDENTIAL"
                    ? "Kredensial Layar Tidak Valid"
                    : explicitDisconnect
                      ? "Koneksi Layar Publik Terputus"
                      : "Layar Publik Menunggu Koneksi"}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
                {terminalState === "Expired"
                  ? "Masa berlaku sesi 24 jam telah berakhir atau telah dicabut. Seluruh tampilan data antrean telah dibersihkan demi privasi warga. Silakan lakukan pairing ulang melalui Dashboard Meja Pendaftaran."
                  : terminalReason === "INVALID_DISPLAY_CREDENTIAL"
                    ? "Kredensial pairing yang digunakan tidak sesuai dengan server. Hubungkan kembali melalui ikon Tiket pada Top Header Meja Pendaftaran."
                    : explicitDisconnect
                      ? "Sambungan layar publik dinonaktifkan dari Meja Pendaftaran atau terputus dari jaringan Wi-Fi."
                      : "Layar ini belum terhubung ke antrean Posyandu. Kader dapat menekan ikon Tiket pada Top Header Meja Pendaftaran untuk menghubungkan TV atau proyektor nirkabel ini via Wi-Fi."}
              </p>
            </div>

            <div className="inline-flex items-center gap-2 bg-slate-50 text-slate-600 px-4 py-2 rounded-xl text-xs font-medium border">
              <Radio size={14} className="text-emerald-600 animate-pulse" />
              <span>Buka menu Tiket pada Meja Pendaftaran untuk menghubungkan</span>
            </div>
          </div>
        )}
      </div>

    </main>
  );
}
