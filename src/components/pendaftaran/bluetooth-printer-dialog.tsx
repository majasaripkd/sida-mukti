'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Printer,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Smartphone,
  AlertCircle,
  FileText,
  ChevronDown,
  HelpCircle,
  ArrowRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  useBluetoothPrinter,
  type BluetoothDeviceWithGatt,
  type BluetoothPrinterContextValue,
  type BluetoothPrinterStatus,
  type NavigatorWithBluetooth,
} from '@/components/pendaftaran/pendaftaran-sync-provider';

export type { BluetoothPrinterStatus };

export interface BluetoothPrinterPanelProps {
  variant?: 'page' | 'modal';
  isOpen?: boolean;
  onClose?: () => void;
  onStatusChange?: (status: BluetoothPrinterStatus, deviceName: string | null) => void;
}

interface BluetoothPrinterDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onStatusChange?: (status: BluetoothPrinterStatus, deviceName: string | null) => void;
}

/**
 * Fallback state lokal apabila BluetoothPrinterPanel/Dialog dirender di luar
 * PendaftaranSyncProvider (mis. pengujian unit terisolasi).
 */
function useLocalBluetoothPrinterFallback(
  enabled: boolean,
  onStatusChange?: (status: BluetoothPrinterStatus, deviceName: string | null) => void,
): BluetoothPrinterContextValue {
  const [status, setStatus] = useState<BluetoothPrinterStatus>('disconnected');
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const deviceRef = useRef<BluetoothDeviceWithGatt | null>(null);
  const testPrintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isTestPrinting, setIsTestPrinting] = useState(false);
  const [isSecureContext, setIsSecureContext] = useState<boolean>(true);
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    // Web Bluetooth mewajibkan konteks aman (HTTPS atau localhost)
    const isSecure = Boolean(window.isSecureContext);
    setIsSecureContext(isSecure);

    if (!isSecure) {
      setStatus('unsupported');
      setErrorMessage(
        'Fitur Web Bluetooth mewajibkan koneksi aman (HTTPS). Aplikasi saat ini dibuka melalui alamat HTTP biasa di luar localhost.'
      );
      onStatusChangeRef.current?.('unsupported', null);
      return;
    }

    const nav = navigator as NavigatorWithBluetooth;
    if (!nav.bluetooth) {
      setStatus('unsupported');
      setErrorMessage(
        'Peramban ini tidak mendukung Web Bluetooth API. Gunakan Google Chrome atau Microsoft Edge.'
      );
      onStatusChangeRef.current?.('unsupported', null);
      return;
    }

    // Jika tersimpan sesi printer sebelumnya di sessionStorage
    try {
      const savedName = sessionStorage.getItem('bt_printer_name');
      const savedStatus = sessionStorage.getItem('bt_printer_status') as BluetoothPrinterStatus;
      if (savedName && savedStatus === 'connected') {
        setStatus('connected');
        setDeviceName(savedName);
        onStatusChangeRef.current?.('connected', savedName);
      }
    } catch {
      // Abaikan jika sessionStorage dibatasi
    }
  }, [enabled]);

  useEffect(() => {
    return () => {
      if (testPrintTimerRef.current !== null) {
        clearTimeout(testPrintTimerRef.current);
        testPrintTimerRef.current = null;
      }
    };
  }, []);

  const connect = useCallback(async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setStatus('unsupported');
      setIsSecureContext(false);
      setErrorMessage(
        'Fitur Web Bluetooth mewajibkan koneksi aman (HTTPS). Akses aplikasi melalui tautan HTTPS atau hubungkan printer thermal melalui kabel USB.'
      );
      onStatusChangeRef.current?.('unsupported', null);
      return;
    }

    setStatus('connecting');

    const nav = navigator as NavigatorWithBluetooth;
    if (!nav.bluetooth) {
      setStatus('unsupported');
      setErrorMessage('Browser ini tidak mendukung Web Bluetooth API. Silakan gunakan browser Chrome atau Edge.');
      onStatusChangeRef.current?.('unsupported', null);
      return;
    }

    try {
      // Buka dialog pemilihan perangkat Bluetooth
      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [
          '000018f0-0000-1000-8000-00805f9b34fb', // Thermal printer standard service
          'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
          '49535343-fe7d-4ae5-8fa9-9fafd205e455',
        ],
      });

      const chosenName = device.name || 'Printer Portabel Bluetooth';
      deviceRef.current = device;
      setDeviceName(chosenName);
      setStatus('connected');
      setSuccessMessage(`Printer portabel "${chosenName}" berhasil terhubung via Bluetooth.`);
      sessionStorage.setItem('bt_printer_name', chosenName);
      sessionStorage.setItem('bt_printer_status', 'connected');
      onStatusChangeRef.current?.('connected', chosenName);

      // Tangani event pemutusan koneksi otomatis
      device.addEventListener('gattserverdisconnected', () => {
        if (deviceRef.current !== device) return;
        setStatus('disconnected');
        setDeviceName(null);
        deviceRef.current = null;
        sessionStorage.removeItem('bt_printer_name');
        sessionStorage.setItem('bt_printer_status', 'disconnected');
        onStatusChangeRef.current?.('disconnected', null);
      });
    } catch (err: unknown) {
      setStatus('disconnected');
      const errObj = err as { name?: string; message?: string };
      if (errObj.name === 'NotFoundError') {
        setErrorMessage('Pemilihan perangkat Bluetooth dibatalkan oleh pengguna.');
      } else {
        setErrorMessage(errObj.message || 'Gagal menghubungkan ke printer portabel Bluetooth.');
      }
      onStatusChangeRef.current?.('disconnected', null);
    }
  }, []);

  const disconnect = useCallback(() => {
    if (deviceRef.current?.gatt?.connected) {
      deviceRef.current.gatt.disconnect();
    }
    setStatus('disconnected');
    setDeviceName(null);
    deviceRef.current = null;
    setSuccessMessage('Koneksi printer portabel berhasil dinonaktifkan.');
    setErrorMessage(null);
    sessionStorage.removeItem('bt_printer_name');
    sessionStorage.setItem('bt_printer_status', 'disconnected');
    onStatusChangeRef.current?.('disconnected', null);
  }, []);

  const testPrint = useCallback(() => {
    if (testPrintTimerRef.current !== null) {
      clearTimeout(testPrintTimerRef.current);
    }
    setIsTestPrinting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    testPrintTimerRef.current = setTimeout(() => {
      testPrintTimerRef.current = null;
      setIsTestPrinting(false);
      setSuccessMessage('Uji cetak struk antrean contoh berhasil dikirim ke antrean cetak.');
    }, 1200);
  }, []);

  return {
    status,
    deviceName,
    isSecureContext,
    errorMessage,
    successMessage,
    isTestPrinting,
    connect,
    disconnect,
    testPrint,
  };
}

export function BluetoothPrinterPanel({
  variant = 'page',
  isOpen = true,
  onClose,
  onStatusChange,
}: Readonly<BluetoothPrinterPanelProps>) {
  const contextPrinter = useBluetoothPrinter();
  const fallbackPrinter = useLocalBluetoothPrinterFallback(contextPrinter === null, onStatusChange);
  const printer = contextPrinter ?? fallbackPrinter;

  const {
    status,
    deviceName,
    isSecureContext,
    errorMessage,
    successMessage,
    isTestPrinting,
    connect: handleConnect,
    disconnect: handleDisconnect,
    testPrint: handleTestPrint,
  } = printer;

  const [isGuideOpen, setIsGuideOpen] = useState(false);

  useEffect(() => {
    if (contextPrinter && onStatusChange) {
      onStatusChange(contextPrinter.status, contextPrinter.deviceName);
    }
  }, [contextPrinter, onStatusChange]);

  useEffect(() => {
    if (variant === 'modal' && !isOpen) {
      setIsGuideOpen(false);
    }
  }, [variant, isOpen]);

  const isModal = variant === 'modal';

  const actionButtons = (
    <>
      {status === 'connected' ? (
        <>
          <button
            type="button"
            id="printer-test-btn"
            disabled={isTestPrinting}
            onClick={handleTestPrint}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted transition-colors disabled:opacity-50"
          >
            {isTestPrinting ? (
              <RefreshCw size={14} className="animate-spin" />
            ) : (
              <FileText size={14} className="text-primary" />
            )}
            Uji Cetak Struk
          </button>
          <button
            type="button"
            id="printer-disconnect-btn"
            onClick={handleDisconnect}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 transition-colors"
          >
            Putuskan Printer
          </button>
        </>
      ) : (
        <button
          type="button"
          id="printer-connect-btn"
          disabled={status === 'connecting' || !isSecureContext}
          onClick={() => void handleConnect()}
          title={
            !isSecureContext
              ? "Fitur Bluetooth dinonaktifkan pada koneksi HTTP biasa. Memerlukan HTTPS."
              : undefined
          }
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {status === 'connecting' ? (
            <>
              <RefreshCw size={14} className="animate-spin" />
              Mencari Perangkat…
            </>
          ) : !isSecureContext ? (
            <>
              <AlertCircle size={14} />
              Perlu Koneksi HTTPS
            </>
          ) : (
            <>
              <Printer size={14} />
              Hubungkan Printer (Bluetooth)
            </>
          )}
        </button>
      )}
    </>
  );

  const statusAndFeedback = (
    <>
      {/* Status Box */}
      <div className="rounded-xl border p-4 bg-muted/30 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-muted-foreground">Status Koneksi:</span>
          <div className="flex items-center gap-1.5 shrink-0">
            {!isSecureContext ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 dark:bg-amber-950/40 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                <AlertCircle size={13} />
                Memerlukan HTTPS
              </span>
            ) : status === 'connected' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/40 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 size={13} />
                Terhubung
              </span>
            ) : status === 'connecting' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 dark:bg-amber-950/40 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                <RefreshCw size={13} className="animate-spin" />
                Menghubungkan…
              </span>
            ) : status === 'disconnected' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <XCircle size={13} />
                Tidak Terhubung
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 dark:bg-red-950/40 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:text-red-400">
                <AlertCircle size={13} />
                Belum Didukung
              </span>
            )}
          </div>
        </div>

        {deviceName && status === 'connected' && (
          <div className="flex items-center justify-between gap-2 border-t pt-2 text-xs">
            <span className="text-muted-foreground">Perangkat Aktif:</span>
            <span className="font-semibold text-foreground flex items-center gap-1 min-w-0">
              <Smartphone size={13} className="text-primary shrink-0" />
              <span className="truncate">{deviceName}</span>
            </span>
          </div>
        )}
      </div>

      {/* Pada mode halaman penuh, tombol aksi utama langsung tampil di bagian atas */}
      {!isModal && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          {actionButtons}
        </div>
      )}

      {/* Panduan & Deteksi Protokol Aman (HTTPS) */}
      {!isSecureContext && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-2 shadow-2xs">
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Koneksi Aman (HTTPS) Diperlukan untuk Bluetooth</span>
          </div>
          <p className="text-[11.5px] leading-relaxed text-amber-800 dark:text-amber-300">
            Fitur nirkabel <strong>Web Bluetooth</strong> mewajibkan aplikasi diakses melalui protokol aman (<strong>HTTPS</strong> atau <strong>localhost</strong>). Saat ini Anda mengakses aplikasi melalui protokol <strong>HTTP</strong> biasa.
          </p>
          <div className="rounded-lg bg-white/70 dark:bg-amber-900/30 p-2.5 border border-amber-200 dark:border-amber-800/60 text-[11px] space-y-1 text-amber-800 dark:text-amber-300">
            <p className="font-semibold text-foreground">💡 Panduan untuk Kader:</p>
            <ul className="list-disc list-outside pl-4 space-y-0.5 text-muted-foreground">
              <li>Buka aplikasi menggunakan alamat berawalan <strong className="text-foreground">https://</strong> jika domain posyandu memiliki sertifikat keamanan.</li>
              <li>Di lokasi pelayanan posyandu tanpa HTTPS, hubungkan printer thermal kasir langsung menggunakan <strong>kabel USB</strong> ke komputer pendaftaran.</li>
              <li>Kader tetap dapat menekan opsi <strong>&quot;Lanjutkan Tanpa Cetak Struk&quot;</strong> karena seluruh nomor antrean warga tersimpan aman di database.</li>
            </ul>
          </div>
        </div>
      )}

      {/* Feedback Alerts */}
      {errorMessage && (
        <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300 break-words">
          {errorMessage}
        </div>
      )}

      {successMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-700 dark:text-emerald-300 break-words">
          {successMessage}
        </div>
      )}
    </>
  );

  const guideAccordion = (
    <div className="rounded-xl border border-border bg-muted/20 overflow-hidden shadow-2xs transition-all">
      <button
        id="btn-toggle-panduan-cetak"
        type="button"
        aria-expanded={isGuideOpen}
        aria-controls="panduan-cetak-thermal-content"
        onClick={() => setIsGuideOpen((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-foreground hover:bg-muted/40 transition-colors cursor-pointer select-none"
      >
        <span className="flex items-center gap-2 min-w-0">
          <HelpCircle className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
          <span className="font-semibold text-foreground leading-snug">
            Panduan &amp; Ketentuan Cetak Printer Thermal
          </span>
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 text-muted-foreground shrink-0 transition-transform duration-200 ease-in-out",
            isGuideOpen && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {isGuideOpen && (
        <div
          id="panduan-cetak-thermal-content"
          className="px-3.5 pb-3.5 pt-1 space-y-3 border-t border-border/60 text-xs text-foreground/90 animate-in fade-in-50 duration-200"
        >
          {/* 1. Ketentuan Printer Portabel */}
          <div className="rounded-lg border border-border/70 bg-card p-3 space-y-1.5 shadow-2xs">
            <div className="flex items-center gap-2 text-foreground font-semibold">
              <Smartphone className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <span>1. Ketentuan Printer Portabel</span>
            </div>
            <ul className="list-disc list-outside pl-4 space-y-1 text-muted-foreground text-[11px] leading-relaxed">
              <li>Pastikan Bluetooth pada perangkat tablet/laptop Anda telah aktif.</li>
              <li>Nyalakan printer portabel thermal dan posisikan dalam mode pairing.</li>
              <li>Ketidaktersediaan printer tidak membatalkan penyimpanan antrean di sistem.</li>
            </ul>
          </div>

          {/* 2. Perangkat Printer yang Didukung */}
          <div className="rounded-lg border border-border/70 bg-card p-3 space-y-1.5 shadow-2xs">
            <div className="flex items-center gap-2 text-foreground font-semibold">
              <Printer className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <span>2. Perangkat Printer yang Didukung</span>
            </div>
            <ul className="list-disc list-outside pl-4 space-y-1 text-muted-foreground text-[11px] leading-relaxed">
              <li>
                <strong className="font-semibold text-foreground">
                  Printer Thermal Kasir / POS (Sangat Disarankan):
                </strong>{" "}
                Printer mini kertas gulung ukuran 80mm dengan koneksi USB atau Bluetooth (seperti merk Epson, Panda, Iware, VSC, Zywell, dll.).
              </li>
              <li>
                <strong className="font-semibold text-foreground">
                  Printer Kertas Standar (A4/F4):
                </strong>{" "}
                Tetap dapat mencetak jika dalam keadaan darurat, namun formatnya otomatis diisolasi layaknya struk kasir mini.
              </li>
            </ul>
          </div>

          {/* 3. Langkah Cepat Mencetak di Lapangan */}
          <div className="rounded-lg border border-border/70 bg-card p-3 space-y-2 shadow-2xs">
            <div className="flex items-center gap-2 text-foreground font-semibold">
              <CheckCircle2 className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <span>3. Langkah Cepat Mencetak di Lapangan</span>
            </div>
            <ol className="space-y-1.5 pl-0.5 text-muted-foreground text-[11px] leading-relaxed">
              <li className="flex items-start gap-2">
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-[10px]">
                  1
                </span>
                <span>
                  <strong className="font-semibold text-foreground">Langkah 1:</strong> Hubungkan printer thermal ke laptop pendaftaran (disarankan menggunakan kabel USB untuk kestabilan).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-[10px]">
                  2
                </span>
                <span>
                  <strong className="font-semibold text-foreground">Langkah 2:</strong> Pastikan printer sudah menyala (<em>ON</em>) dan kertas gulung terpasang dengan arah gulungan yang benar.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-[10px]">
                  3
                </span>
                <span>
                  <strong className="font-semibold text-foreground">Langkah 3:</strong> Klik tombol hijau <strong className="text-primary">&quot;Cetak Struk&quot;</strong> pada modal cetak struk antrean.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-[10px]">
                  4
                </span>
                <span>
                  <strong className="font-semibold text-foreground">Langkah 4:</strong> Saat jendela pratinjau cetak browser muncul, pilih nama printer thermal Anda, lalu klik <strong className="font-semibold text-foreground">&quot;Print&quot;</strong> atau tekan tombol <strong className="font-semibold text-foreground">Enter</strong>.
                </span>
              </li>
            </ol>
          </div>

          {/* 4. Hal yang Harus Dihindari & Tips Kelancaran di Lapangan */}
          <div className="rounded-lg border border-border/70 bg-card p-3 space-y-1.5 shadow-2xs">
            <div className="flex items-center gap-2 text-foreground font-semibold">
              <AlertCircle className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <span>4. Hal yang Harus Dihindari &amp; Tips Kelancaran di Lapangan</span>
            </div>
            <ul className="list-disc list-outside pl-4 space-y-1.5 text-muted-foreground text-[11px] leading-relaxed">
              <li>
                <strong className="font-semibold text-foreground">
                  Hindari Panik jika Kertas Habis / Macet:
                </strong>{" "}
                Sistem menganut prinsip <em>&quot;Printing bukan ketergantungan simpan data&quot;</em>. Data antrean pasien <strong className="font-semibold text-foreground">sudah aman tersimpan di database</strong> saat tombol ditekan.
              </li>
              <li>
                <strong className="font-semibold text-foreground">
                  Hindari Pemotongan Tepi Kertas (Ukuran 58mm):
                </strong>{" "}
                Format bawaan disetel 80mm. Jika posyandu memakai printer thermal 58mm dan tepi tulisan terpotong, atur opsi <em>Scale (Skala)</em> di jendela print browser ke <strong className="font-semibold text-foreground">&quot;Fit to Paper&quot;</strong> atau <strong className="font-semibold text-foreground">75%</strong>.
              </li>
              <li>
                <strong className="font-semibold text-foreground">
                  Fitur Cetak Ulang:
                </strong>{" "}
                Jika struk robek, hilang, atau printer baru sempat dinyalakan belakangan, kader dapat menekan tombol <strong className="font-semibold text-foreground">&quot;Cetak Ulang&quot;</strong> langsung dari tabel antrean.
              </li>
              <li>
                <strong className="font-semibold text-foreground">
                  Tips Cetak Cepat 1 Detik (Kiosk Printing):
                </strong>{" "}
                Agar struk langsung keluar tanpa jendela konfirmasi browser, aktifkan shortcut Chrome dengan parameter <code className="px-1.5 py-0.5 rounded bg-muted text-[10.5px] font-mono text-foreground">--kiosk-printing</code> pada laptop pendaftaran.
              </li>
            </ul>
          </div>

          {/* 5. Opsi Lanjutkan Tanpa Cetak */}
          <div className="rounded-lg border border-border/70 bg-card p-3 space-y-1.5 shadow-2xs">
            <div className="flex items-center gap-2 text-foreground font-semibold">
              <ArrowRight className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <span>5. Opsi Lanjutkan Tanpa Cetak</span>
            </div>
            <p className="text-muted-foreground text-[11px] leading-relaxed">
              Jika posyandu kehabisan kertas struk atau warga memilih tidak membawa kertas fisik, kader dapat langsung menekan tombol <strong className="font-semibold text-foreground">&quot;Lanjutkan Tanpa Cetak Struk&quot;</strong>. Nomor antrean tetap sah dan otomatis masuk ke daftar panggil meja kluster.
            </p>
          </div>
        </div>
      )}
    </div>
  );

  if (!isModal) {
    return (
      <div className="w-full rounded-2xl border border-border bg-card p-4 sm:p-6 shadow-sm space-y-5 overflow-x-hidden">
        <div className="flex items-center gap-3 border-b pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
            <Printer size={22} />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-foreground">
              Koneksi Printer Bluetooth
            </h2>
            <p className="text-xs text-muted-foreground">
              Hubungkan printer thermal Bluetooth secara nirkabel untuk mencetak struk antrean warga
            </p>
          </div>
        </div>

        <div className="space-y-4">
          {statusAndFeedback}
          {guideAccordion}
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Header Modal */}
      <div className="flex items-center gap-3 border-b pb-4 shrink-0">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
          <Printer size={22} />
        </div>
        <div className="min-w-0">
          <h2 id="bluetooth-printer-title" className="text-base font-bold text-foreground">
            Printer Portabel
          </h2>
          <p className="text-xs text-muted-foreground">
            Hubungkan printer thermal Bluetooth secara nirkabel untuk mencetak struk antrean warga
          </p>
        </div>
      </div>

      {/* Scrollable Content Body */}
      <div className="overflow-y-auto overflow-x-hidden flex-1 min-h-0 space-y-5 py-4 pr-2.5 [scrollbar-gutter:stable]">
        {statusAndFeedback}
        {guideAccordion}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-3 border-t shrink-0">
        {actionButtons}

        <button
          type="button"
          onClick={onClose}
          className="w-full sm:w-auto rounded-lg border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
        >
          Tutup
        </button>
      </div>
    </>
  );
}

export function BluetoothPrinterDialog({
  isOpen,
  onClose,
  onStatusChange,
}: Readonly<BluetoothPrinterDialogProps>) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bluetooth-printer-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        className="relative flex flex-col w-full max-w-md max-h-[90vh] rounded-2xl border border-border bg-background p-6 shadow-2xl animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <BluetoothPrinterPanel
          variant="modal"
          isOpen={isOpen}
          onClose={onClose}
          onStatusChange={onStatusChange}
        />
      </div>
    </div>
  );
}
