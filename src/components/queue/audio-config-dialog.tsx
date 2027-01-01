'use client';

import { useState, useEffect } from 'react';
import {
  Volume2,
  VolumeX,
  Bluetooth,
  BluetoothOff,
  Play,
  RotateCw,
  Unplug,
  AlertCircle,
  CheckCircle2,
  Info,
  ChevronDown,
  HelpCircle,
  Speaker,
  ShieldCheck,
} from 'lucide-react';

import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { useAudioOutput } from '@/hooks/use-audio-output';
import { useDeskAudio } from '@/hooks/use-desk-audio';
import {
  ensureMasterAudioEnabledForDesk,
  setMasterAudioLocalState,
  useMasterAudio,
} from '@/hooks/use-master-audio';
import { useTvAudio } from '@/hooks/use-tv-audio';
import { usePendaftaranSync } from '@/components/pendaftaran/pendaftaran-sync-provider';
import { type AudioFeedbackScope } from '@/lib/audio-manager';
import { type QueueCallSignal } from '@/types/queue';
import { cn } from '@/lib/utils';

/**
 * Guard untuk mencegah pembaruan state master lokal ketika Audio 1 sedang dimatikan
 * atau ketika state master lokal sudah aktif (menghindari pesan kontradiktif global).
 */
export function shouldSyncMasterAudioOnTvToggle(params: {
  nextState: boolean;
  isMasterAudioEnabled: boolean;
  result: { ok: boolean; isAudioMasterEnabled?: boolean };
}): boolean {
  return (
    params.nextState === true &&
    !params.isMasterAudioEnabled &&
    params.result.ok &&
    params.result.isAudioMasterEnabled === true
  );
}

/**
 * Mengambil teks umpan balik hanya bila berasal dari sumber (scope) yang diminta.
 */
export function getScopedFeedback(
  feedback: string,
  feedbackScope: AudioFeedbackScope | undefined,
  targetScope: AudioFeedbackScope,
): string {
  if (feedbackScope !== targetScope) return '';
  return feedback.trim();
}

function getFeedbackTone(text: string) {
  const lower = text.toLowerCase();
  if (/gagal|ditolak|tidak ditemukan|terputus|tidak didukung|tidak lagi tersedia|diblokir|belum aktif/.test(lower)) {
    return {
      box: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200',
      icon: <AlertCircle size={13} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />,
    };
  }
  if (/terverifikasi|berhasil/.test(lower)) {
    return {
      box: 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200',
      icon: <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />,
    };
  }
  return {
    box: 'border-border/70 bg-background/80 text-foreground/90',
    icon: <Info size={13} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />,
  };
}

export interface AudioConfigPanelProps {
  variant?: 'page' | 'modal';
  active?: boolean;
  /** Sinyal panggilan terbaru, untuk keperluan uji putar ulang (opsional). */
  latestCall?: QueueCallSignal | null;
  /** Menampilkan kontrol Audio Meja (default: true). */
  showDeskAudio?: boolean;
}

export interface AudioConfigDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** Sinyal panggilan terbaru, untuk keperluan uji putar ulang (opsional). */
  latestCall?: QueueCallSignal | null;
  /** Menampilkan kontrol Audio Meja (default: true). */
  showDeskAudio?: boolean;
}

/**
 * Panel Konfigurasi Audio yang dapat digunakan ulang baik sebagai halaman penuh
 * (menu Operasional → Audio) maupun di dalam modal AudioConfigDialog.
 */
export function AudioConfigPanel({
  variant = 'page',
  active = true,
  showDeskAudio = true,
}: AudioConfigPanelProps) {
  const {
    bluetoothToggle,
    setBluetoothToggle,
    activeOutputLabel,
    isCustomOutputActive,
    bluetoothAvailable,
    isOutputSelectionSupported,
    isPlaying,
    feedback,
    feedbackScope,
    chooseBluetoothOutput,
    disconnectOutput,
    testAudio,
  } = useAudioOutput();

  const { isMasterAudioEnabled, refreshMasterAudio } = useMasterAudio();
  const {
    isTvAudioEnabled,
    toggleTvAudio,
    isUpdatingTvAudio,
    tvAudioError,
    refreshTvAudio,
  } = useTvAudio();

  const pendaftaranSync = usePendaftaranSync();
  const publicDisplayAudioStatus = pendaftaranSync?.data?.publicDisplayAudioStatus;

  const [deskAudioEnabled, setDeskAudioEnabled] = useDeskAudio();
  const [isEnablingMasterForDesk, setIsEnablingMasterForDesk] = useState(false);
  const [deskAudioError, setDeskAudioError] = useState<string | null>(null);
  const [isSelectingDevice, setIsSelectingDevice] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  const isActive = variant === 'page' ? true : active;

  useEffect(() => {
    if (isActive) {
      void refreshMasterAudio();
      void refreshTvAudio();
    }
  }, [isActive, refreshMasterAudio, refreshTvAudio]);

  const effectiveTvAudio = isMasterAudioEnabled && isTvAudioEnabled;
  const effectiveDeskAudio = isMasterAudioEnabled && deskAudioEnabled;
  const isAnyAudioActive = effectiveTvAudio || effectiveDeskAudio;

  const tvRealStatusBadge = (() => {
    if (!effectiveTvAudio || !publicDisplayAudioStatus || publicDisplayAudioStatus.connectedCount === 0) {
      return null;
    }

    const { connectedCount, readyCount, blockedCount } = publicDisplayAudioStatus;

    if (blockedCount > 0) {
      return {
        tone: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300',
        icon: <AlertCircle size={12} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />,
        text:
          blockedCount === 1 && connectedCount === 1
            ? 'TV terhubung, tetapi menunggu sentuhan 1x di layar TV agar suara keluar.'
            : `${blockedCount} dari ${connectedCount} TV menunggu sentuhan 1x di layar TV agar suara keluar.`,
      };
    }

    if (readyCount === connectedCount) {
      return {
        tone: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300',
        icon: <CheckCircle2 size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />,
        text:
          connectedCount === 1
            ? 'TV terhubung & izin suara browser aktif (siap berbunyi).'
            : `${connectedCount} TV terhubung & siap berbunyi.`,
      };
    }

    return {
      tone: 'border-border bg-background/80 text-muted-foreground',
      icon: <Info size={12} className="text-muted-foreground shrink-0 mt-0.5" aria-hidden="true" />,
      text: 'TV terhubung — memeriksa izin suara browser TV…',
    };
  })();

  const handleToggleTvAudio = async () => {
    const nextState = !effectiveTvAudio;
    const result = await toggleTvAudio(nextState);
    if (
      shouldSyncMasterAudioOnTvToggle({
        nextState,
        isMasterAudioEnabled,
        result,
      })
    ) {
      setMasterAudioLocalState(true, { skipChildReset: true });
    }
  };

  const handleToggleDeskAudio = async () => {
    const nextState = !effectiveDeskAudio;
    setDeskAudioError(null);

    if (nextState) {
      setDeskAudioEnabled(true);
      if (!isMasterAudioEnabled) {
        setIsEnablingMasterForDesk(true);
        try {
          const ok = await ensureMasterAudioEnabledForDesk();
          if (!ok) {
            setDeskAudioEnabled(false);
            setDeskAudioError(
              'Gagal mengaktifkan Audio 2 (Meja Pendaftaran). Periksa koneksi ke server.',
            );
          }
        } finally {
          setIsEnablingMasterForDesk(false);
        }
      }
    } else {
      setDeskAudioEnabled(false);
    }
  };

  const handleSelectBluetooth = async () => {
    setIsSelectingDevice(true);
    try {
      await chooseBluetoothOutput();
    } finally {
      setIsSelectingDevice(false);
    }
  };

  const handleTestAudio = async () => {
    setIsTesting(true);
    try {
      await testAudio();
    } finally {
      setIsTesting(false);
    }
  };

  // Status ketersediaan Bluetooth OS ditampilkan hanya saat saklar Bluetooth aktif
  // (progressive disclosure agar kartu tetap tenang saat belum digunakan).
  const getBluetoothStatusDetails = () => {
    if (bluetoothAvailable === true) {
      return {
        badgeColor: 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-300',
        icon: <Info size={14} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />,
        text: 'Bluetooth tersedia pada sistem.',
        note: 'Pastikan speaker sudah terhubung di pengaturan perangkat sebelum dipilih.',
      };
    }
    if (bluetoothAvailable === false) {
      return {
        badgeColor: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300',
        icon: <AlertCircle size={14} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />,
        text: 'Bluetooth belum aktif atau tidak tersedia.',
        note: 'Aktifkan Bluetooth di pengaturan perangkat dan hubungkan speaker terlebih dahulu.',
      };
    }
    return {
      badgeColor: 'border-border bg-background/70 text-muted-foreground',
      icon: <Info size={14} className="text-muted-foreground shrink-0 mt-0.5" aria-hidden="true" />,
      text: 'Browser tidak dapat melaporkan ketersediaan Bluetooth.',
      note: 'Periksa pengaturan Bluetooth di perangkat ini.',
    };
  };

  const btDetails = getBluetoothStatusDetails();
  const isBluetoothSelectDisabled =
    !bluetoothToggle ||
    isSelectingDevice ||
    !isOutputSelectionSupported ||
    bluetoothAvailable === false;

  const bluetoothDisabledReason = !isOutputSelectionSupported
    ? 'Browser ini belum mendukung pemilihan output audio. Gunakan Google Chrome atau Microsoft Edge desktop pada koneksi aman HTTPS atau localhost, atau pilih speaker melalui pengaturan perangkat.'
    : bluetoothAvailable === false
      ? 'Bluetooth perangkat sedang mati atau tidak tersedia. Aktifkan Bluetooth di pengaturan perangkat terlebih dahulu.'
      : null;

  const bluetoothFeedbackText = getScopedFeedback(feedback, feedbackScope, 'bluetooth');
  const testFeedbackText = getScopedFeedback(feedback, feedbackScope, 'test');
  const bluetoothFeedbackTone = bluetoothFeedbackText ? getFeedbackTone(bluetoothFeedbackText) : null;
  const testFeedbackTone = testFeedbackText ? getFeedbackTone(testFeedbackText) : null;

  const content = (
      <div className="space-y-3">
        {/* ── 1. Kontrol Audio 1 (Layar Publik) — Tersinkron Lintas Perangkat via Server ── */}
        <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 space-y-0.5 shadow-2xs transition-colors duration-200">
          <div className="flex items-start justify-between gap-4">
            <p className="min-w-0 text-sm font-medium text-foreground flex items-start gap-1.5 leading-snug">
              {effectiveTvAudio ? (
                <Volume2 size={16} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <VolumeX size={16} className="text-muted-foreground shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span>
                Audio 1 (Layar Publik)
              </span>
            </p>
            <button
            id="public-display-audio-toggle"
            type="button"
            role="switch"
            disabled={isUpdatingTvAudio}
            aria-checked={effectiveTvAudio}
            aria-label={
              effectiveTvAudio
                ? 'Nonaktifkan Audio 1 (Layar Publik)'
                : 'Aktifkan Audio 1 (Layar Publik)'
            }
            title={
              effectiveTvAudio
                ? 'Audio 1 (Layar Publik) Aktif (Klik untuk mematikan suara TV)'
                : 'Audio 1 (Layar Publik) Nonaktif (Klik untuk mengaktifkan suara TV)'
            }
            onClick={() => void handleToggleTvAudio()}
            className={`relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition-all duration-300 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${isUpdatingTvAudio ? 'opacity-60 cursor-wait' : 'cursor-pointer'} ${effectiveTvAudio ? 'bg-primary' : 'bg-muted-foreground/30'}`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-300 ease-in-out ${effectiveTvAudio ? 'translate-x-5' : 'translate-x-0'}`}
            />
            </button>
          </div>
          <div className="pl-[22px] space-y-0.5">
            <p className="text-[11px] text-muted-foreground leading-relaxed break-words">
              {effectiveTvAudio
                ? publicDisplayAudioStatus?.connectedCount === 0
                  ? 'Aktif — Belum ada Layar Publik (TV) yang terhubung.'
                  : 'Aktif — Suara diputar di Layar Publik / TV.'
                : !isMasterAudioEnabled && isTvAudioEnabled
                  ? 'Nonaktif — Klik saklar untuk mengaktifkan kembali suara TV.'
                  : 'Nonaktif — Layar Publik (TV) dalam keadaan hening.'}
            </p>
            {tvRealStatusBadge && (
              <div
                id="public-display-audio-real-status"
                role="status"
                className={cn(
                  'mt-1.5 inline-flex items-start gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium leading-snug',
                  tvRealStatusBadge.tone,
                )}
              >
                {tvRealStatusBadge.icon}
                <span>{tvRealStatusBadge.text}</span>
              </div>
            )}
            {tvAudioError && (
              <p className="text-xs text-destructive pt-1 flex items-center gap-1" role="alert">
                <AlertCircle size={12} className="shrink-0" aria-hidden="true" />
                {tvAudioError}
              </p>
            )}
          </div>
        </div>

        {/* ── 2. Kontrol Audio 2 (Meja Pendaftaran) — Lokal Per Browser ── */}
        {showDeskAudio && (
          <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 space-y-0.5 shadow-2xs transition-colors duration-200">
            <div className="flex items-start justify-between gap-4">
              <p className="min-w-0 text-sm font-medium text-foreground flex items-start gap-1.5 leading-snug">
                {effectiveDeskAudio ? (
                  <Volume2 size={16} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <VolumeX size={16} className="text-muted-foreground shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span>
                  Audio 2 (Meja Pendaftaran)
                </span>
              </p>
              <button
                id="btn-desk-audio-toggle"
                type="button"
                role="switch"
                disabled={isEnablingMasterForDesk}
                aria-checked={effectiveDeskAudio}
                aria-label={
                  effectiveDeskAudio
                    ? 'Nonaktifkan Audio 2 (Meja Pendaftaran)'
                    : 'Aktifkan Audio 2 (Meja Pendaftaran)'
                }
                title={
                  effectiveDeskAudio
                    ? 'Audio 2 (Meja Pendaftaran) Aktif (Klik untuk mematikan suara laptop)'
                    : 'Audio 2 (Meja Pendaftaran) Nonaktif (Klik untuk mengaktifkan suara laptop)'
                }
                onClick={() => void handleToggleDeskAudio()}
                className={`relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition-all duration-300 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${isEnablingMasterForDesk ? 'opacity-60 cursor-wait' : 'cursor-pointer'} ${effectiveDeskAudio ? 'bg-primary' : 'bg-muted-foreground/30'}`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-300 ease-in-out ${effectiveDeskAudio ? 'translate-x-5' : 'translate-x-0'}`}
                />
              </button>
            </div>
            <div className="pl-[22px] space-y-0.5">
              <p className="text-[11px] text-muted-foreground leading-relaxed break-words">
                {effectiveDeskAudio
                  ? 'Aktif — Suara diputar di perangkat ini.'
                  : 'Nonaktif di perangkat ini.'}
              </p>
              {effectiveDeskAudio && effectiveTvAudio && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400 pt-0.5 flex items-start gap-1 leading-relaxed">
                  <AlertCircle size={12} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Perhatian: Audio 1 dan Audio 2 sama-sama aktif sehingga berpotensi menimbulkan gema (<em>echo</em>).
                  </span>
                </p>
              )}
              {deskAudioError && (
                <p className="text-xs text-destructive pt-1 flex items-center gap-1" role="alert">
                  <AlertCircle size={12} className="shrink-0" aria-hidden="true" />
                  {deskAudioError}
                </p>
              )}
            </div>
          </div>
        )}

        {/* ── 3. Kontrol Bluetooth & Output Device (§2.5.1, §2.5.3, §1.3 Global 01) ── */}
        <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 space-y-2.5 shadow-2xs transition-colors duration-200">
          <div className="space-y-0.5">
            <div className="flex items-start justify-between gap-4">
              <p className="min-w-0 text-sm font-medium text-foreground flex items-start gap-1.5 leading-snug">
                {bluetoothToggle ? (
                  <Bluetooth size={16} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <BluetoothOff size={16} className="text-muted-foreground shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span>Bluetooth (Speaker Lokal / Cadangan)</span>
              </p>
              <button
                id="bluetooth-toggle-btn"
                type="button"
                role="switch"
                aria-checked={bluetoothToggle}
                aria-label={bluetoothToggle ? 'Nonaktifkan kontrol Bluetooth' : 'Aktifkan kontrol Bluetooth'}
                onClick={() => setBluetoothToggle(!bluetoothToggle)}
                className={`relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${bluetoothToggle ? 'bg-primary' : 'bg-muted-foreground/30'
                  }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${bluetoothToggle ? 'translate-x-5' : 'translate-x-0'
                    }`}
                />
              </button>
            </div>
            {!bluetoothToggle && (
              <p className="pl-[22px] text-[11px] text-muted-foreground leading-relaxed break-words">
                Nonaktif · Output saat ini:{' '}
                <span className="font-medium text-foreground">{activeOutputLabel}</span>
              </p>
            )}
          </div>

          {bluetoothToggle && (
            <div className="pl-[22px] space-y-2.5">
              {/* Ringkasan output audio aktif lokal saat ini */}
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/80 px-3 py-2 text-xs"
                data-output-active={isCustomOutputActive}
              >
                <div className="min-w-0">
                  <span className="text-[11px] text-muted-foreground">Output audio aktif (perangkat ini)</span>
                  <p className="font-semibold text-foreground break-words">{activeOutputLabel}</p>
                </div>
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium shrink-0',
                    isCustomOutputActive
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
                      : 'border-border bg-muted/40 text-muted-foreground',
                  )}
                >
                  {isCustomOutputActive ? (
                    <CheckCircle2 size={11} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <Speaker size={11} className="text-muted-foreground shrink-0" aria-hidden="true" />
                  )}
                  {isCustomOutputActive ? 'Output pilihan aktif' : 'Bawaan sistem'}
                </span>
              </div>

              {/* Indikator ketersediaan Bluetooth OS */}
              <div className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs ${btDetails.badgeColor}`}>
                {btDetails.icon}
                <div className="min-w-0">
                  <p className="font-semibold">{btDetails.text}</p>
                  <p className="opacity-90 mt-0.5 text-[11px] leading-relaxed">{btDetails.note}</p>
                </div>
              </div>

              {/* Pengingat jika saklar Bluetooth aktif tetapi Audio 2 masih mati */}
              {showDeskAudio && bluetoothToggle && !effectiveDeskAudio && (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200 leading-relaxed"
                >
                  <AlertCircle size={13} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="min-w-0 break-words">
                    <strong className="font-semibold">Pengingat: Audio 2 (Meja Pendaftaran) masih nonaktif.</strong>{' '}
                    Bunyi <strong className="font-semibold">Uji Suara</strong> memang keluar di speaker Bluetooth, tetapi panggilan antrean asli tetap hanya mengikuti <strong className="font-semibold">Audio 1 (Layar Publik)</strong> sampai Audio 2 diaktifkan.
                  </span>
                </div>
              )}

              {/* Tombol Pemilihan Output & Pemutus Output */}
              <div className="space-y-1.5">
                <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2">
                  <Button
                    id="btn-pilih-bluetooth"
                    type="button"
                    size="sm"
                    className="w-full sm:w-auto"
                    isLoading={isSelectingDevice}
                    loadingLabel="Memilih perangkat…"
                    disabled={isBluetoothSelectDisabled}
                    onClick={() => void handleSelectBluetooth()}
                    title={
                      !isOutputSelectionSupported
                        ? 'Pemilihan output tidak didukung browser ini'
                        : bluetoothAvailable === false
                          ? 'Bluetooth belum aktif atau tidak tersedia pada perangkat'
                          : 'Pilih perangkat audio Bluetooth'
                    }
                  >
                    <Bluetooth size={15} className="mr-1.5 shrink-0" aria-hidden="true" />
                    Pilih Perangkat Bluetooth
                  </Button>

                  {isCustomOutputActive && (
                    <Button
                      id="btn-disconnect-output"
                      type="button"
                      size="sm"
                      variant="outline"
                      className="w-full sm:w-auto"
                      onClick={() => void disconnectOutput()}
                      title="Kembalikan output ke sistem default"
                    >
                      <Unplug size={15} className="mr-1.5 shrink-0" aria-hidden="true" />
                      Putuskan Output
                    </Button>
                  )}
                </div>

                {bluetoothDisabledReason && (
                  <p className="text-[11px] text-muted-foreground leading-relaxed break-words">
                    {bluetoothDisabledReason}
                  </p>
                )}
              </div>

              {/* Umpan balik khusus Bluetooth (pemilihan, verifikasi, pemutusan, atau perangkat terputus) */}
              {bluetoothFeedbackText && bluetoothFeedbackTone && (
                <div
                  id="bluetooth-audio-feedback"
                  role="status"
                  aria-live="polite"
                  className={cn(
                    'flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed',
                    bluetoothFeedbackTone.box,
                  )}
                >
                  {bluetoothFeedbackTone.icon}
                  <span className="min-w-0 break-words">{bluetoothFeedbackText}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── 4. Uji Coba Audio (§2.5.4) ── */}
        <div className="rounded-xl border border-border bg-muted/20 px-4 py-3 space-y-2 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-medium text-foreground flex items-center gap-1.5 leading-snug">
                <Volume2 size={15} className="text-primary shrink-0" aria-hidden="true" />
                <span>Uji Coba Audio</span>
              </p>
              <p className="pl-[21px] text-[11px] text-muted-foreground leading-relaxed break-words">
                Periksa volume dan izin suara di speaker perangkat ini.
              </p>
            </div>

            <div className="pl-[21px] sm:pl-0 shrink-0">
              <Button
                id="btn-uji-suara"
                type="button"
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
                isLoading={isTesting}
                loadingLabel="Memutar nada…"
                disabled={isPlaying}
                onClick={() => void handleTestAudio()}
              >
                <Play size={15} className="mr-1.5 stroke-[1.75] shrink-0" aria-hidden="true" />
                {isPlaying && !isTesting ? 'Sedang Memutar Audio…' : 'Uji Suara'}
              </Button>
            </div>
          </div>

          {testFeedbackText && testFeedbackTone && (
            <div
              id="test-audio-feedback"
              role="status"
              aria-live="polite"
              className={cn(
                'flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed',
                testFeedbackTone.box,
              )}
            >
              {testFeedbackTone.icon}
              <span className="min-w-0 break-words">{testFeedbackText}</span>
            </div>
          )}
        </div>

        {/* ── 5. Panduan Operasional & Pengaturan Speaker (Collapsible / Accordion) ── */}
        <div className="rounded-xl border border-border bg-muted/20 overflow-hidden shadow-2xs transition-all">
          <button
            id="btn-toggle-panduan-operasional"
            type="button"
            aria-expanded={isGuideOpen}
            aria-controls="panduan-operasional-content"
            onClick={() => setIsGuideOpen((prev) => !prev)}
            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-foreground hover:bg-muted/40 transition-colors cursor-pointer select-none"
          >
            <span className="flex items-center gap-2 min-w-0">
              <HelpCircle size={15} className="text-primary shrink-0" aria-hidden="true" />
              <span className="font-semibold text-foreground leading-snug">
                Panduan Operasional &amp; Pengaturan Speaker
              </span>
            </span>
            <ChevronDown
              size={15}
              className={cn(
                'text-muted-foreground shrink-0 transition-transform duration-200 ease-in-out',
                isGuideOpen && 'rotate-180',
              )}
              aria-hidden="true"
            />
          </button>

          {isGuideOpen && (
            <div
              id="panduan-operasional-content"
              className="px-3.5 pb-3.5 pt-2.5 space-y-2.5 border-t border-border/60 text-xs text-foreground/90 animate-in fade-in-50 duration-200"
            >
              {/* Ringkasan 3 Skenario Cepat */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="rounded-lg border border-border/70 bg-background/80 p-2.5 space-y-0.5 shadow-2xs">
                  <p className="text-[11px] font-semibold text-foreground leading-snug">
                    Normal (Pakai TV Aula)
                  </p>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Audio 1 HIJAU, Audio 2 ABU-ABU.
                  </p>
                </div>
                <div className="rounded-lg border border-border/70 bg-background/80 p-2.5 space-y-0.5 shadow-2xs">
                  <p className="text-[11px] font-semibold text-foreground leading-snug">
                    Cadangan (TV Bermasalah)
                  </p>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Audio 1 ABU-ABU, Audio 2 HIJAU.
                  </p>
                </div>
                <div className="rounded-lg border border-border/70 bg-background/80 p-2.5 space-y-0.5 shadow-2xs">
                  <p className="text-[11px] font-semibold text-foreground leading-snug">
                    Speaker Bluetooth Lokal
                  </p>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Pasangkan di pengaturan perangkat → Nyalakan Audio 2 &amp; Bluetooth → Pilih speaker.
                  </p>
                </div>
              </div>

              {/* Langkah 1: Persiapan Pagi Hari (Sebelum Pelayanan Dibuka) */}
              <div className="rounded-lg border border-border/70 bg-background/80 p-3 space-y-1.5 shadow-2xs">
                <div className="flex items-start gap-2 text-foreground font-semibold">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary text-[10px] font-bold mt-0.5">
                    1
                  </span>
                  <Speaker size={15} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="leading-snug">Langkah 1: Persiapan Pagi Hari (Sebelum Pelayanan Dibuka)</span>
                </div>
                <ul className="list-disc list-outside pl-5 space-y-1 text-muted-foreground text-[11px] leading-relaxed">
                  <li>
                    Hidupkan <strong className="font-semibold text-foreground">Smart TV / Layar Publik</strong> di ruang tunggu aula dan sambungkan ke speaker aktif aula (menggunakan kabel colokan audio AUX/HDMI atau sambungan Bluetooth TV).
                  </li>
                  <li>
                    Pastikan halaman <strong className="font-semibold text-foreground">Layar Publik (TV Antrean)</strong> sudah terbuka di layar TV. Jika muncul pengingat <strong className="font-semibold text-foreground">&quot;Ketuk untuk Suara TV&quot;</strong> meskipun saklar <strong className="font-semibold text-foreground">Audio 1</strong> sudah hijau, itu disebabkan aturan keamanan bawaan browser TV yang meminta 1x sentuhan setiap kali halaman baru dibuka atau di-<em>refresh</em>. Cukup sentuh layar, klik, atau tekan tombol OK/Enter sekali.
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Agar tidak perlu diklik setiap pagi:</strong> setel izin suara permanen <strong className="font-semibold text-foreground">1 kali saja</strong> di browser TV atau komputer melalui ikon setelan situs / gembok di samping alamat situs → <strong className="font-semibold text-foreground">Site settings / Setelan situs</strong> → <strong className="font-semibold text-foreground">Sound / Suara</strong> → pilih <strong className="font-semibold text-foreground">Allow / Izinkan</strong>.
                  </li>
                </ul>
              </div>

              {/* Langkah 2: Mengatur 2 Saklar Suara di Laptop Kader (Meja Pendaftaran) */}
              <div className="rounded-lg border border-border/70 bg-background/80 p-3 space-y-1.5 shadow-2xs">
                <div className="flex items-start gap-2 text-foreground font-semibold">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary text-[10px] font-bold mt-0.5">
                    2
                  </span>
                  <Volume2 size={15} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="leading-snug">Langkah 2: Mengatur 2 Saklar Suara di Laptop Kader (Meja Pendaftaran)</span>
                </div>
                <ul className="list-disc list-outside pl-5 space-y-1.5 text-muted-foreground text-[11px] leading-relaxed">
                  <li>
                    Buka menu <strong className="font-semibold text-foreground">&quot;Operasional → Audio&quot;</strong> di bilah samping atau navigasi bawah.
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Saklar &quot;Audio 1 (Layar Publik)&quot;:</strong> Pastikan <strong className="font-semibold text-foreground">AKTIF (berwarna HIJAU)</strong> agar suara bel dan panggilan nomor antrean berbunyi jelas melalui TV dan speaker aula di ruang tunggu. Pengaturan ini tersimpan di server sehingga langsung berlaku pada TV yang terpisah.
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Saklar &quot;Audio 2 (Meja Pendaftaran)&quot;:</strong> Pastikan <strong className="font-semibold text-foreground">MATI (berwarna ABU-ABU)</strong> selama TV aula aktif. Saklar ini hanya berlaku di laptop meja ini dan dimatikan untuk mencegah suara bergema (<em>echo</em>) serta menjaga fokus kader saat melayani warga.
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Ringkasan 4 Kombinasi:</strong> Audio 1 HIJAU &amp; Audio 2 ABU-ABU (normal: hanya TV bersuara); Audio 1 ABU-ABU &amp; Audio 2 HIJAU (cadangan: hanya laptop meja bersuara); keduanya HIJAU (keduanya bersuara, berpotensi gema); keduanya ABU-ABU (seluruh suara panggilan nonaktif).
                  </li>
                </ul>
              </div>

              {/* Langkah 3: Uji Coba Suara Lokal */}
              <div className="rounded-lg border border-border/70 bg-background/80 p-3 space-y-1.5 shadow-2xs">
                <div className="flex items-start gap-2 text-foreground font-semibold">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary text-[10px] font-bold mt-0.5">
                    3
                  </span>
                  <Play size={15} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="leading-snug">Langkah 3: Uji Coba Suara Lokal Pagi Hari</span>
                </div>
                <ul className="list-disc list-outside pl-5 space-y-1 text-muted-foreground text-[11px] leading-relaxed">
                  <li>
                    Tekan tombol <strong className="font-semibold text-foreground">&quot;Uji Suara&quot;</strong> di halaman <strong className="font-semibold text-foreground">Operasional → Audio</strong> ini untuk memastikan volume speaker dan membuka izin suara browser. Nada uji diputar pada <strong className="font-semibold text-foreground">speaker perangkat lokal ini</strong> (bukan speaker TV ruang tunggu yang terpisah).
                  </li>
                  <li>
                    Untuk memastikan suara TV ruang tunggu, atur volume fisik TV atau speaker aula serta pastikan tidak ada pengingat <strong className="font-semibold text-foreground">&quot;Ketuk untuk Suara TV&quot;</strong> yang belum diklik di layar TV.
                  </li>
                </ul>
              </div>

              {/* Langkah 4: Cara Kerja Saat Pelayanan Berlangsung */}
              <div className="rounded-lg border border-border/70 bg-background/80 p-3 space-y-1.5 shadow-2xs">
                <div className="flex items-start gap-2 text-foreground font-semibold">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary text-[10px] font-bold mt-0.5">
                    4
                  </span>
                  <RotateCw size={15} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="leading-snug">Langkah 4: Cara Kerja Saat Pelayanan Berlangsung</span>
                </div>
                <ul className="list-disc list-outside pl-5 space-y-1 text-muted-foreground text-[11px] leading-relaxed">
                  <li>
                    Saat petugas di Meja Kluster 2 atau Meja Kluster 3 menekan tombol <strong className="font-semibold text-foreground">&quot;Panggil Antrean&quot;</strong>, sistem otomatis menyuarakan bel dan nomor panggilan (contoh: <span className="font-medium text-foreground">&quot;Nomor Antrean A - 001, silakan menuju Meja Kluster Dua&quot;</span>) langsung di speaker ruang tunggu.
                  </li>
                  <li>
                    Sistem memiliki <strong className="font-semibold text-foreground">jeda pengaman 5 detik</strong> antar-panggilan agar suara tidak saling bertumpukan bila tombol panggil tertekan berkali-kali.
                  </li>
                  <li>
                    Jika warga yang dipanggil tidak mendengar karena sedang berada di luar aula, kader atau petugas dapat memanggil ulang nomor antrean langsung melalui tombol panggil pada meja pelayanan.
                  </li>
                </ul>
              </div>

              {/* Langkah 5: Mode Cadangan & Speaker Bluetooth Lokal */}
              <div className="rounded-lg border border-border/70 bg-background/80 p-3 space-y-1.5 shadow-2xs">
                <div className="flex items-start gap-2 text-foreground font-semibold">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary text-[10px] font-bold mt-0.5">
                    5
                  </span>
                  <ShieldCheck size={15} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="leading-snug">Langkah 5: Mode Cadangan &amp; Penggunaan Speaker Bluetooth Lokal</span>
                </div>
                <ul className="list-disc list-outside pl-5 space-y-1 text-muted-foreground text-[11px] leading-relaxed">
                  <li>
                    Jika Smart TV aula mati mendadak atau mengalami kendala, matikan saklar <strong className="font-semibold text-foreground">&quot;Audio 1 (Layar Publik)&quot;</strong> hingga berwarna <strong className="font-semibold text-foreground">ABU-ABU</strong> agar TV benar-benar hening, lalu aktifkan saklar <strong className="font-semibold text-foreground">&quot;Audio 2 (Meja Pendaftaran)&quot;</strong> hingga berwarna <strong className="font-semibold text-foreground">HIJAU</strong>. Suara panggilan akan berbunyi hanya dari laptop meja kader.
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Ruang lingkup lokal &amp; perbedaan 3 penggunaan Bluetooth:</strong> Pengaturan Bluetooth di <strong className="font-semibold text-foreground">Operasional → Audio</strong> hanya mengarahkan suara dari <strong className="font-semibold text-foreground">perangkat/browser ini saja</strong> (saat Audio 2 aktif atau saat Uji Suara) dan hanya <strong className="font-semibold text-foreground">disimpan lokal di browser ini</strong>. Ini tidak mengatur Bluetooth pada <strong className="font-semibold text-foreground">Smart TV / Layar Publik</strong> (untuk Audio 1) dan berbeda dari Bluetooth di <strong className="font-semibold text-foreground">Operasional → Printer Portabel</strong> yang khusus untuk printer thermal cetak struk antrean.
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Langkah memakai speaker Bluetooth lokal:</strong> Pasangkan (<em>pairing</em>) speaker terlebih dahulu lewat pengaturan Bluetooth sistem operasi (Windows/macOS/Android), karena tombol di aplikasi tidak melakukan <em>pairing</em> perangkat baru. Setelah tersambung, nyalakan saklar <strong className="font-semibold text-foreground">Bluetooth</strong>, tekan <strong className="font-semibold text-foreground">&quot;Pilih Perangkat Bluetooth&quot;</strong>, lalu pilih speaker yang diinginkan. Dialog pilihan browser dapat menampilkan semua output audio yang tersedia di perangkat (termasuk kabel, USB, atau HDMI), bukan hanya Bluetooth. Pastikan <strong className="font-semibold text-foreground">Audio 2 (Meja Pendaftaran)</strong> ikut aktif agar panggilan antrean asli keluar lewat speaker Bluetooth tersebut.
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Dukungan browser &amp; saran kabel:</strong> Pemilihan output Bluetooth lokal memerlukan browser yang mendukung fitur ini (disarankan <strong className="font-semibold text-foreground">Google Chrome atau Microsoft Edge desktop</strong> pada koneksi aman <strong className="font-semibold text-foreground">HTTPS</strong> atau localhost). Di luar itu (seperti Firefox, Safari, sebagian browser HP, atau HTTP di luar localhost), pilih speaker langsung melalui pengaturan sistem operasi. Untuk operasional seharian agar suara tidak putus-putus atau <em>delay</em>, tetap sangat disarankan menggunakan <strong className="font-semibold text-foreground">kabel audio fisik (AUX/HDMI)</strong>.
                  </li>
                </ul>
              </div>

              {/* Langkah 6: Solusi Cepat Kendala Suara (Troubleshooting) */}
              <div className="rounded-lg border border-border/70 bg-background/80 p-3 space-y-1.5 shadow-2xs">
                <div className="flex items-start gap-2 text-foreground font-semibold">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary text-[10px] font-bold mt-0.5">
                    6
                  </span>
                  <AlertCircle size={15} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="leading-snug">Langkah 6: Solusi Cepat Kendala Suara (Troubleshooting)</span>
                </div>
                <ul className="list-disc list-outside pl-5 space-y-1 text-muted-foreground text-[11px] leading-relaxed">
                  <li>
                    <strong className="font-semibold text-foreground">Suara antrean tidak terdengar di aula:</strong> Pastikan saklar <strong className="font-semibold text-foreground">&quot;Audio 1 (Layar Publik)&quot;</strong> sudah berwarna HIJAU, periksa keterangan status TV di bawahnya (bila tertulis menunggu sentuhan 1x, sentuh layar TV atau tekan tombol <strong className="font-semibold text-foreground">&quot;Ketuk untuk Suara TV&quot;</strong>), serta cek volume fisik TV atau colokan kabel ke speaker aula. Jika pengingat sering muncul ulang saat halaman di-<em>refresh</em>, atur izin permanen di browser TV (<strong className="font-semibold text-foreground">Site settings → Sound → Allow</strong>).
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Suara terdengar dobel atau memantul (bergema):</strong> Pastikan saklar <strong className="font-semibold text-foreground">&quot;Audio 2 (Meja Pendaftaran)&quot;</strong> dalam kondisi MATI (abu-abu).
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Tombol pilih Bluetooth nonaktif atau suara putus-putus:</strong> Jika tombol tidak bisa ditekan, baca alasan yang muncul tepat di bawah tombol (Bluetooth perangkat mati, atau browser/koneksi HTTP belum mendukung). Jika koneksi nirkabel sering <em>delay</em> atau terputus, beralihlah ke kabel audio fisik (AUX/HDMI).
                  </li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
  );

  if (variant === 'page') {
    return (
      <div className="w-full rounded-2xl border border-border bg-card p-4 sm:p-6 shadow-sm space-y-4 overflow-x-hidden">
        <div className="flex items-center gap-3 border-b pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
            {isAnyAudioActive ? (
              <Volume2 size={22} aria-hidden="true" />
            ) : (
              <VolumeX size={22} className="text-muted-foreground" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-foreground">
              Pengaturan Audio Panggilan
            </h2>
            <p className="text-xs text-muted-foreground">
              Atur suara layar publik, speaker meja pendaftaran, dan perangkat Bluetooth
            </p>
          </div>
        </div>
        {content}
      </div>
    );
  }

  return content;
}

/**
 * Pop-up Konfigurasi Audio pembungkus modal untuk menjaga kompatibilitas komponen.
 */
export function AudioConfigDialog({
  isOpen,
  onClose,
  showDeskAudio = true,
}: AudioConfigDialogProps) {
  const { isMasterAudioEnabled } = useMasterAudio();
  const { isTvAudioEnabled } = useTvAudio();
  const [deskAudioEnabled] = useDeskAudio();
  const isAnyAudioActive = isMasterAudioEnabled && (isTvAudioEnabled || deskAudioEnabled);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      hideCloseButton
      closeOnBackdropClick={false}
      closeOnEsc={false}
      size="md"
      className="pr-2.5 [scrollbar-gutter:stable]"
      title={
        <span className="flex items-center gap-2">
          {isAnyAudioActive ? (
            <Volume2 size={20} className="text-primary" aria-hidden="true" />
          ) : (
            <VolumeX size={20} className="text-muted-foreground" aria-hidden="true" />
          )}
          Audio
        </span>
      }
      footer={
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
          >
            Tutup
          </button>
        </div>
      }
    >
      <AudioConfigPanel variant="modal" active={isOpen} showDeskAudio={showDeskAudio} />
    </Modal>
  );
}
