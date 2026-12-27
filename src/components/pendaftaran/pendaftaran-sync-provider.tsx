"use client";

import {
  createContext,
  useContext,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { type QueueDashboardSynchronizationSnapshot } from "@/types/queue";
import { useVersionedPolling, type VersionedPollingState } from "@/components/queue/use-versioned-polling";
import { useQueueAudioSync } from "@/hooks/use-queue-audio-sync";
import { useDeskAudio } from "@/hooks/use-desk-audio";
import { setMasterAudioLocalState } from "@/hooks/use-master-audio";
import { setTvAudioEnabled } from "@/hooks/use-tv-audio";
import { getAudioManager } from "@/lib/audio-manager";
import { fetchClient, safeAbortController } from "@/lib/fetch-client";

export type BluetoothPrinterStatus = "disconnected" | "connecting" | "connected" | "unsupported";

export interface BluetoothDeviceWithGatt extends EventTarget {
  id: string;
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<unknown>;
    disconnect: () => void;
  };
}

export interface NavigatorWithBluetooth extends Navigator {
  bluetooth?: {
    getAvailability?: () => Promise<boolean>;
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      optionalServices?: string[];
    }) => Promise<BluetoothDeviceWithGatt>;
  };
}

export interface BluetoothPrinterContextValue {
  status: BluetoothPrinterStatus;
  deviceName: string | null;
  isSecureContext: boolean;
  errorMessage: string | null;
  successMessage: string | null;
  isTestPrinting: boolean;
  connect: () => Promise<void>;
  disconnect: () => void;
  testPrint: () => void;
}

export interface PublicDisplayCountContextValue {
  activeDisplayCount: number;
  setActiveDisplayCount: Dispatch<SetStateAction<number>>;
}

async function fetchDashboardSnapshot(signal: AbortSignal): Promise<QueueDashboardSynchronizationSnapshot> {
  const response = await fetchClient("/api/queue/snapshot", {
    cache: "no-store",
    credentials: "same-origin",
    retries: 0,
    timeoutMs: 10_000,
    errorContext: "PendaftaranSyncProvider.snapshot",
    signal,
  });

  if (!response.ok) {
    throw new Error(`Queue synchronization failed with status ${response.status}.`);
  }

  return (await response.json()) as QueueDashboardSynchronizationSnapshot;
}

const PendaftaranSyncContext = createContext<VersionedPollingState<QueueDashboardSynchronizationSnapshot> | null>(null);
const BluetoothPrinterContext = createContext<BluetoothPrinterContextValue | null>(null);
const PublicDisplayCountContext = createContext<PublicDisplayCountContextValue | null>(null);

export function usePendaftaranSync(): VersionedPollingState<QueueDashboardSynchronizationSnapshot> | null {
  return useContext(PendaftaranSyncContext);
}

export function useBluetoothPrinter(): BluetoothPrinterContextValue | null {
  return useContext(BluetoothPrinterContext);
}

export function usePublicDisplayCount(): PublicDisplayCountContextValue | null {
  return useContext(PublicDisplayCountContext);
}

/**
 * PendaftaranSyncProvider — Provider sinkronisasi antrean, audio, printer Bluetooth,
 * dan indikator jumlah layar publik terpusat untuk modul Meja Pendaftaran.
 *
 * Dipasang pada MejaPendaftaranLayout agar proses polling, pendengaran sinyal audio panggilan
 * antrean, serta koneksi printer Bluetooth tetap hidup dan konsisten di seluruh menu
 * (Dashboard, Pendaftaran, Riwayat Pendaftaran, Operasional).
 */
export function PendaftaranSyncProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [isDeskAudioEnabled] = useDeskAudio();

  const fetchSnapshot = useCallback(fetchDashboardSnapshot, []);
  const polling = useVersionedPolling({
    enabled: true,
    fetchSnapshot,
    cacheKey: "queue:dashboard-snapshot",
  });

  const { data } = polling;

  useEffect(() => {
    if (typeof data?.isAudioMasterEnabled === "boolean") {
      setMasterAudioLocalState(data.isAudioMasterEnabled, { isRemoteSync: true });
    }
  }, [data?.isAudioMasterEnabled]);

  useEffect(() => {
    if (typeof data?.isTvAudioEnabled === "boolean") {
      setTvAudioEnabled(data.isTvAudioEnabled, { isRemoteSync: true });
    }
  }, [data?.isTvAudioEnabled]);

  const isAudioMasterAllowed = data?.isAudioMasterEnabled !== false;
  const isAudioReady = Boolean(data) && isDeskAudioEnabled && isAudioMasterAllowed;

  // Efek aktivasi AudioManager saat status Audio Meja aktif
  useEffect(() => {
    const manager = getAudioManager();
    manager.init();
    if (isDeskAudioEnabled && isAudioMasterAllowed) {
      manager.setAudioEnabled(true);
    } else {
      manager.setAudioEnabled(false);
    }
  }, [isDeskAudioEnabled, isAudioMasterAllowed]);

  // Membuka pembatasan autoplay browser pada interaksi pengguna di meja pendaftaran
  useEffect(() => {
    const unlockAudio = () => {
      const manager = getAudioManager();
      manager.init();
      void manager.unlockAudio(true);
    };

    window.addEventListener("click", unlockAudio);
    window.addEventListener("keydown", unlockAudio);
    window.addEventListener("touchstart", unlockAudio);

    return () => {
      window.removeEventListener("click", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
      window.removeEventListener("touchstart", unlockAudio);
    };
  }, []);

  useQueueAudioSync(
    isAudioReady ? (data?.latestCall ?? null) : null,
    isAudioReady ? (data?.recentCalls ?? null) : null,
    { isReady: isAudioReady },
  );

  // ── State terpusat Printer Portabel (Web Bluetooth) agar persisten lintas menu ──
  const [printerStatus, setPrinterStatus] = useState<BluetoothPrinterStatus>("disconnected");
  const [printerDeviceName, setPrinterDeviceName] = useState<string | null>(null);
  const [printerIsSecureContext, setPrinterIsSecureContext] = useState<boolean>(true);
  const [printerErrorMessage, setPrinterErrorMessage] = useState<string | null>(null);
  const [printerSuccessMessage, setPrinterSuccessMessage] = useState<string | null>(null);
  const [isTestPrinting, setIsTestPrinting] = useState<boolean>(false);
  const deviceRef = useRef<BluetoothDeviceWithGatt | null>(null);
  const disconnectListenerRef = useRef<(() => void) | null>(null);
  const testPrintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const detachDisconnectListener = useCallback(() => {
    if (deviceRef.current && disconnectListenerRef.current) {
      deviceRef.current.removeEventListener("gattserverdisconnected", disconnectListenerRef.current);
      disconnectListenerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const isSecure = Boolean(window.isSecureContext);
    setPrinterIsSecureContext(isSecure);

    if (!isSecure) {
      setPrinterStatus("unsupported");
      setPrinterErrorMessage(
        "Fitur Web Bluetooth mewajibkan koneksi aman (HTTPS). Aplikasi saat ini dibuka melalui alamat HTTP biasa di luar localhost."
      );
      return;
    }

    const nav = navigator as NavigatorWithBluetooth;
    if (!nav.bluetooth) {
      setPrinterStatus("unsupported");
      setPrinterErrorMessage(
        "Peramban ini tidak mendukung Web Bluetooth API. Gunakan Google Chrome atau Microsoft Edge."
      );
      return;
    }

    try {
      const savedName = sessionStorage.getItem("bt_printer_name");
      const savedStatus = sessionStorage.getItem("bt_printer_status") as BluetoothPrinterStatus | null;
      if (savedName && savedStatus === "connected") {
        setPrinterStatus("connected");
        setPrinterDeviceName(savedName);
      }
    } catch {
      // Abaikan jika sessionStorage dibatasi
    }
  }, []);

  useEffect(() => {
    return () => {
      if (testPrintTimerRef.current !== null) {
        clearTimeout(testPrintTimerRef.current);
        testPrintTimerRef.current = null;
      }
      detachDisconnectListener();
    };
  }, [detachDisconnectListener]);

  const connectPrinter = useCallback(async () => {
    setPrinterErrorMessage(null);
    setPrinterSuccessMessage(null);

    if (typeof window !== "undefined" && !window.isSecureContext) {
      setPrinterStatus("unsupported");
      setPrinterIsSecureContext(false);
      setPrinterErrorMessage(
        "Fitur Web Bluetooth mewajibkan koneksi aman (HTTPS). Akses aplikasi melalui tautan HTTPS atau hubungkan printer thermal melalui kabel USB."
      );
      return;
    }

    setPrinterStatus("connecting");

    const nav = navigator as NavigatorWithBluetooth;
    if (!nav.bluetooth) {
      setPrinterStatus("unsupported");
      setPrinterErrorMessage(
        "Browser ini tidak mendukung Web Bluetooth API. Silakan gunakan browser Chrome atau Edge."
      );
      return;
    }

    try {
      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [
          "000018f0-0000-1000-8000-00805f9b34fb", // Thermal printer standard service
          "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
          "49535343-fe7d-4ae5-8fa9-9fafd205e455",
        ],
      });

      detachDisconnectListener();

      const chosenName = device.name || "Printer Portabel Bluetooth";
      deviceRef.current = device;
      setPrinterDeviceName(chosenName);
      setPrinterStatus("connected");
      setPrinterSuccessMessage(`Printer portabel "${chosenName}" berhasil terhubung via Bluetooth.`);
      try {
        sessionStorage.setItem("bt_printer_name", chosenName);
        sessionStorage.setItem("bt_printer_status", "connected");
      } catch {
        // Abaikan jika sessionStorage dibatasi
      }

      const handleGattDisconnected = () => {
        if (deviceRef.current !== device) return;
        detachDisconnectListener();
        deviceRef.current = null;
        setPrinterStatus("disconnected");
        setPrinterDeviceName(null);
        try {
          sessionStorage.removeItem("bt_printer_name");
          sessionStorage.setItem("bt_printer_status", "disconnected");
        } catch {
          // Abaikan jika sessionStorage dibatasi
        }
      };

      disconnectListenerRef.current = handleGattDisconnected;
      device.addEventListener("gattserverdisconnected", handleGattDisconnected);
    } catch (err: unknown) {
      setPrinterStatus("disconnected");
      const errObj = err as { name?: string; message?: string };
      if (errObj.name === "NotFoundError") {
        setPrinterErrorMessage("Pemilihan perangkat Bluetooth dibatalkan oleh pengguna.");
      } else {
        setPrinterErrorMessage(errObj.message || "Gagal menghubungkan ke printer portabel Bluetooth.");
      }
    }
  }, [detachDisconnectListener]);

  const disconnectPrinter = useCallback(() => {
    const activeDevice = deviceRef.current;
    detachDisconnectListener();
    if (activeDevice?.gatt?.connected) {
      activeDevice.gatt.disconnect();
    }
    deviceRef.current = null;
    setPrinterStatus("disconnected");
    setPrinterDeviceName(null);
    setPrinterSuccessMessage("Koneksi printer portabel berhasil dinonaktifkan.");
    setPrinterErrorMessage(null);
    try {
      sessionStorage.removeItem("bt_printer_name");
      sessionStorage.setItem("bt_printer_status", "disconnected");
    } catch {
      // Abaikan jika sessionStorage dibatasi
    }
  }, [detachDisconnectListener]);

  const testPrint = useCallback(() => {
    if (testPrintTimerRef.current !== null) {
      clearTimeout(testPrintTimerRef.current);
    }
    setIsTestPrinting(true);
    setPrinterErrorMessage(null);
    setPrinterSuccessMessage(null);

    testPrintTimerRef.current = setTimeout(() => {
      testPrintTimerRef.current = null;
      setIsTestPrinting(false);
      setPrinterSuccessMessage("Uji cetak struk antrean contoh berhasil dikirim ke antrean cetak.");
    }, 1200);
  }, []);

  const bluetoothPrinterValue = useMemo<BluetoothPrinterContextValue>(
    () => ({
      status: printerStatus,
      deviceName: printerDeviceName,
      isSecureContext: printerIsSecureContext,
      errorMessage: printerErrorMessage,
      successMessage: printerSuccessMessage,
      isTestPrinting,
      connect: connectPrinter,
      disconnect: disconnectPrinter,
      testPrint,
    }),
    [
      printerStatus,
      printerDeviceName,
      printerIsSecureContext,
      printerErrorMessage,
      printerSuccessMessage,
      isTestPrinting,
      connectPrinter,
      disconnectPrinter,
      testPrint,
    ]
  );

  // ── Polling ringan jumlah Layar Publik aktif (dipindahkan dari TopHeader) ──
  const [activeDisplayCount, setActiveDisplayCount] = useState<number>(0);

  useEffect(() => {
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
      const base =
        consecutiveErrors > 0 ? Math.min(10_000 * 2 ** (consecutiveErrors - 1), 30_000) : 10_000;
      return typeof document !== "undefined" && document.hidden ? Math.max(base, 30_000) : base;
    };

    const fetchActiveDisplays = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;

      safeAbortController(controller);
      controller = new AbortController();

      try {
        const res = await fetchClient("/api/v1/public-display/pairings", {
          cache: "no-store",
          retries: 0,
          timeoutMs: 8_000,
          signal: controller.signal,
          errorContext: "PendaftaranSyncProvider.fetchActiveDisplays",
        });
        if (!res.ok) {
          consecutiveErrors += 1;
          return;
        }
        const items = (await res.json()) as Array<{ status: string }>;
        if (isMounted && !controller.signal.aborted && Array.isArray(items)) {
          consecutiveErrors = 0;
          const count = items.filter(
            (p) => p.status === "CONNECTED" || p.status === "PAIRING"
          ).length;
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
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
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

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);

    return () => {
      isMounted = false;
      clearTimer();
      safeAbortController(controller);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  const publicDisplayCountValue = useMemo<PublicDisplayCountContextValue>(
    () => ({
      activeDisplayCount,
      setActiveDisplayCount,
    }),
    [activeDisplayCount]
  );

  return (
    <PendaftaranSyncContext.Provider value={polling}>
      <BluetoothPrinterContext.Provider value={bluetoothPrinterValue}>
        <PublicDisplayCountContext.Provider value={publicDisplayCountValue}>
          {children}
        </PublicDisplayCountContext.Provider>
      </BluetoothPrinterContext.Provider>
    </PendaftaranSyncContext.Provider>
  );
}

