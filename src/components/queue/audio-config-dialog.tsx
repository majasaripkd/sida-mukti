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
import { useMasterAudio } from '@/hooks/use-master-audio';
import { useTvAudio } from '@/hooks/use-tv-audio';
import { type QueueCallSignal } from '@/types/queue';
import { cn } from '@/lib/utils';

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
    isCustomOutputActive,
    bluetoothAvailable,
    isOutputSelectionSupported,
    isPlaying,
    chooseBluetoothOutput,
    disconnectOutput,
    testAudio,
  } = useAudioOutput();

  const {
    isMasterAudioEnabled,
    toggleMasterAudio,
    isUpdatingMaster,
    masterError,
    refreshMasterAudio,
  } = useMasterAudio();

  const [deskAudioEnabled, setDeskAudioEnabled] = useDeskAudio();
  const [tvAudioEnabled, setTvAudioEnabled] = useTvAudio();
  const [isSelectingDevice, setIsSelectingDevice] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  const isActive = variant === 'page' ? true : active;

  useEffect(() => {
    if (isActive) {
      void refreshMasterAudio();
    }
  }, [isActive, refreshMasterAudio]);

  const handleToggleMasterAudio = async () => {
    await toggleMasterAudio();
  };

  const handleToggleTvAudio = () => {
    if (!isMasterAudioEnabled) return;
    const next = !tvAudioEnabled;
    setTvAudioEnabled(next);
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

  // Status visual Bluetooth sesuai §22.2
  const getBluetoothStatusDetails = () => {
    if (bluetoothAvailable === true) {
      return {
        badgeColor: 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-300',
        icon: <Info size={14} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />,
        text: 'Bluetooth tersedia pada sistem.',
        note: 'Ini belum membuktikan perangkat menjadi output audio aktif sampai diverifikasi.',
      };
    }
    if (bluetoothAvailable === false) {
      return {
        badgeColor: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300',
        icon: <AlertCircle size={14} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />,
        text: 'Bluetooth belum aktif atau tidak tersedia.',
        note: 'Aktifkan Bluetooth pada perangkat dan hubungkan speaker audio.',
      };
    }
    return {
      badgeColor: 'border-muted bg-muted/40 text-muted-foreground',
      icon: <Info size={14} className="text-muted-foreground shrink-0 mt-0.5" />,
      text: 'Browser tidak dapat melaporkan ketersediaan Bluetooth.',
      note: 'Periksa pengaturan Bluetooth pada sistem operasi.',
    };
  };

  const btDetails = getBluetoothStatusDetails();

  const content = (
      <div className="space-y-3">
        {/* ── 1. Kontrol Aktif/Nonaktif Suara (§2.5.2 & Saklar Induk Global) ── */}
        <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-muted/30 px-4 py-3 shadow-2xs">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">Aktifkan Suara</p>
            {masterError && (
              <p className="text-xs text-destructive mt-1 flex items-center gap-1">
                <AlertCircle size={12} className="shrink-0" />
                {masterError}
              </p>
            )}
          </div>
          <button
            id="audio-toggle-btn"
            type="button"
            role="switch"
            disabled={isUpdatingMaster}
            aria-checked={isMasterAudioEnabled}
            aria-label={isMasterAudioEnabled ? 'Nonaktifkan suara' : 'Aktifkan suara'}
            onClick={handleToggleMasterAudio}
            className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-300 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${isMasterAudioEnabled ? 'bg-primary' : 'bg-muted-foreground/30'
              }`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-300 ease-in-out ${isMasterAudioEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
            />
          </button>
        </div>

        {/* ── Kontrol Audio 1 (Layar Publik) ── */}
        {(() => {
          const effectiveTvAudio = isMasterAudioEnabled && tvAudioEnabled;
          return (
            <div
              className={`flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3 shadow-2xs transition-colors duration-200 ${!isMasterAudioEnabled ? 'bg-muted/15 opacity-75' : 'bg-muted/30'
                }`}
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground flex items-center gap-1.5">
                  {effectiveTvAudio ? (
                    <Volume2 size={16} className="text-primary" aria-hidden="true" />
                  ) : (
                    <VolumeX size={16} className={!isMasterAudioEnabled ? 'text-muted-foreground/60' : 'text-muted-foreground'} aria-hidden="true" />
                  )}
                  Audio 1 (Layar Publik)
                </p>
              </div>
              <button
                id="public-display-audio-toggle"
                type="button"
                role="switch"
                disabled={!isMasterAudioEnabled}
                aria-checked={effectiveTvAudio}
                aria-label={
                  !isMasterAudioEnabled
                    ? 'Audio 1 (Layar Publik) dinonaktifkan dan terkunci'
                    : tvAudioEnabled
                      ? 'Nonaktifkan Audio 1 (Layar Publik)'
                      : 'Aktifkan Audio 1 (Layar Publik)'
                }
                title={
                  !isMasterAudioEnabled
                    ? 'Audio 1 terkunci nonaktif karena saklar induk suara antrean mati'
                    : tvAudioEnabled
                      ? 'Audio 1 (Layar Publik) Aktif (Klik untuk mematikan)'
                      : 'Audio 1 (Layar Publik) Nonaktif (Klik untuk mengaktifkan)'
                }
                onClick={handleToggleTvAudio}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition-all duration-300 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${!isMasterAudioEnabled
                  ? 'opacity-40 cursor-not-allowed bg-muted-foreground/30'
                  : effectiveTvAudio
                    ? 'bg-primary cursor-pointer'
                    : 'bg-muted-foreground/30 cursor-pointer'
                  }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-300 ease-in-out ${effectiveTvAudio ? 'translate-x-5' : 'translate-x-0'
                    }`}
                />
              </button>
            </div>
          );
        })()}

        {/* ── 2. Kontrol Audio 2 (Meja Pendaftaran) ── */}
        {showDeskAudio && (() => {
          const effectiveDeskAudio = isMasterAudioEnabled && deskAudioEnabled;
          return (
            <div
              className={`flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3 shadow-2xs transition-colors duration-200 ${!isMasterAudioEnabled ? 'bg-muted/15 opacity-75' : 'bg-muted/30'
                }`}
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground flex items-center gap-1.5">
                  {effectiveDeskAudio ? (
                    <Volume2 size={16} className="text-primary" aria-hidden="true" />
                  ) : (
                    <VolumeX size={16} className={!isMasterAudioEnabled ? 'text-muted-foreground/60' : 'text-muted-foreground'} aria-hidden="true" />
                  )}
                  Audio 2 (Meja Pendaftaran)
                </p>
              </div>
              <button
                id="btn-desk-audio-toggle"
                type="button"
                role="switch"
                disabled={!isMasterAudioEnabled}
                aria-checked={effectiveDeskAudio}
                aria-label={
                  !isMasterAudioEnabled
                    ? 'Audio 2 (Meja Pendaftaran) dinonaktifkan dan terkunci'
                    : deskAudioEnabled
                      ? 'Nonaktifkan Audio 2 (Meja Pendaftaran)'
                      : 'Aktifkan Audio 2 (Meja Pendaftaran)'
                }
                title={
                  !isMasterAudioEnabled
                    ? 'Audio 2 terkunci nonaktif karena saklar induk suara antrean mati'
                    : deskAudioEnabled
                      ? 'Audio 2 (Meja Pendaftaran) Aktif (Klik untuk mematikan suara laptop)'
                      : 'Audio 2 (Meja Pendaftaran) Nonaktif (Klik untuk mengaktifkan suara laptop)'
                }
                onClick={() => isMasterAudioEnabled && setDeskAudioEnabled(!deskAudioEnabled)}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition-all duration-300 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${!isMasterAudioEnabled
                  ? 'opacity-40 cursor-not-allowed bg-muted-foreground/30'
                  : effectiveDeskAudio
                    ? 'bg-primary cursor-pointer'
                    : 'bg-muted-foreground/30 cursor-pointer'
                  }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-300 ease-in-out ${effectiveDeskAudio ? 'translate-x-5' : 'translate-x-0'
                    }`}
                />
              </button>
            </div>
          );
        })()}

        {/* ── 3. Kontrol Bluetooth & Output Device (§2.5.1, §2.5.3, §1.3 Global 01) ── */}
        <div className="rounded-xl border border-border bg-muted/30 p-3.5 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground flex items-center gap-1.5">
                {bluetoothToggle ? (
                  <Bluetooth size={16} className="text-primary" aria-hidden="true" />
                ) : (
                  <BluetoothOff size={16} className="text-muted-foreground" aria-hidden="true" />
                )}
                Bluetooth
              </p>
            </div>
            <button
              id="bluetooth-toggle-btn"
              type="button"
              role="switch"
              aria-checked={bluetoothToggle}
              aria-label={bluetoothToggle ? 'Nonaktifkan kontrol Bluetooth' : 'Aktifkan kontrol Bluetooth'}
              onClick={() => setBluetoothToggle(!bluetoothToggle)}
              className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${bluetoothToggle ? 'bg-primary' : 'bg-muted-foreground/30'
                }`}
            >
              <span
                aria-hidden="true"
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${bluetoothToggle ? 'translate-x-5' : 'translate-x-0'
                  }`}
              />
            </button>
          </div>

          {/* Indikator ketersediaan Bluetooth OS (§22.2) */}
          <div className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs ${btDetails.badgeColor}`}>
            {btDetails.icon}
            <div>
              <p className="font-semibold">{btDetails.text}</p>
              <p className="opacity-90 mt-0.5">{btDetails.note}</p>
            </div>
          </div>

          {/* Tombol Pemilihan Output & Disconnect (§2.5.3, §18.5) */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              id="btn-pilih-bluetooth"
              type="button"
              size="sm"
              isLoading={isSelectingDevice}
              loadingLabel="Memilih perangkat…"
              disabled={!bluetoothToggle || isSelectingDevice || !isOutputSelectionSupported}
              onClick={() => void handleSelectBluetooth()}
              title={
                !bluetoothToggle
                  ? 'Aktifkan kontrol Bluetooth terlebih dahulu'
                  : !isOutputSelectionSupported
                    ? 'Pemilihan output tidak didukung browser ini'
                    : 'Pilih perangkat audio Bluetooth'
              }
            >
              <Bluetooth size={15} className="mr-1.5" aria-hidden="true" />
              Pilih Perangkat Bluetooth
            </Button>

            {isCustomOutputActive && (
              <Button
                id="btn-disconnect-output"
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void disconnectOutput()}
                title="Kembalikan output ke sistem default"
              >
                <Unplug size={15} className="mr-1.5" aria-hidden="true" />
                Disconnect Output
              </Button>
            )}
          </div>
        </div>

        {/* ── 4. Uji Coba Audio (§2.5.4) ── */}
        <div className="space-y-2 pt-0.5">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <Volume2 size={14} className="text-primary" aria-hidden="true" />
              Uji Coba Audio
            </p>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Tekan <strong className="font-semibold text-foreground">Uji Suara</strong> di pagi hari untuk memastikan volume speaker dan mengaktifkan izin suara peramban secara langsung tanpa perlu klik di sembarang tempat.
            </p>
          </div>

          <div>
            <Button
              id="btn-uji-suara"
              type="button"
              variant="outline"
              size="sm"
              isLoading={isTesting}
              loadingLabel="Memutar nada…"
              disabled={isPlaying}
              onClick={() => void handleTestAudio()}
            >
              <Play size={15} className="mr-1.5 stroke-[1.75]" aria-hidden="true" />
              {isPlaying && !isTesting ? 'Sedang Memutar Audio…' : 'Uji Suara'}
            </Button>
          </div>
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
              <span className="font-semibold text-foreground">
                Panduan Operasional & Pengaturan Speaker (Klik untuk melihat)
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
              className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-border/60 text-xs text-foreground/90 animate-in fade-in-50 duration-200"
            >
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
                    Pastikan halaman <strong className="font-semibold text-foreground">Layar Publik (TV Antrean)</strong> sudah terbuka di layar TV.
                  </li>
                </ul>
              </div>

              {/* Langkah 2: Mengatur Saklar Suara di Laptop Kader (Meja Pendaftaran) */}
              <div className="rounded-lg border border-border/70 bg-background/80 p-3 space-y-1.5 shadow-2xs">
                <div className="flex items-start gap-2 text-foreground font-semibold">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary text-[10px] font-bold mt-0.5">
                    2
                  </span>
                  <Volume2 size={15} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="leading-snug">Langkah 2: Mengatur Saklar Suara di Laptop Kader (Meja Pendaftaran)</span>
                </div>
                <ul className="list-disc list-outside pl-5 space-y-1.5 text-muted-foreground text-[11px] leading-relaxed">
                  <li>
                    Buka menu <strong className="font-semibold text-foreground">&quot;Operasional → Audio&quot;</strong> di bilah samping atau navigasi bawah.
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Saklar &quot;Aktifkan Suara&quot; (Saklar Utama):</strong> Pastikan dalam posisi <strong className="font-semibold text-foreground">AKTIF (berwarna HIJAU)</strong>. Jika mati, seluruh panggilan antrean tidak akan bersuara.
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Saklar &quot;Audio 1 (Layar Publik)&quot;:</strong> Pastikan <strong className="font-semibold text-foreground">AKTIF (berwarna HIJAU)</strong> agar suara bel dan panggilan nomor antrean berbunyi jelas melalui TV dan speaker aula di ruang tunggu.
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Saklar &quot;Audio 2 (Meja Pendaftaran)&quot;:</strong> Pastikan <strong className="font-semibold text-foreground">MATI (berwarna ABU-ABU)</strong> selama TV aula aktif. Hal ini penting untuk mencegah suara bergema (<em>echo</em>) dan agar kader dapat mewawancarai warga tanpa terdistraksi suara speaker laptop.
                  </li>
                </ul>
              </div>

              {/* Langkah 3: Uji Coba Suara Pagi Hari */}
              <div className="rounded-lg border border-border/70 bg-background/80 p-3 space-y-1.5 shadow-2xs">
                <div className="flex items-start gap-2 text-foreground font-semibold">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary text-[10px] font-bold mt-0.5">
                    3
                  </span>
                  <Play size={15} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="leading-snug">Langkah 3: Uji Coba Suara Pagi Hari</span>
                </div>
                <ul className="list-disc list-outside pl-5 space-y-1 text-muted-foreground text-[11px] leading-relaxed">
                  <li>
                    Tekan tombol <strong className="font-semibold text-foreground">&quot;Uji Suara&quot;</strong> di halaman <strong className="font-semibold text-foreground">Operasional → Audio</strong> ini satu kali sebelum pelayanan dimulai.
                  </li>
                  <li>
                    Dengarkan apakah bunyi nada bel terdengar nyaring di speaker aula, lalu atur volume fisik speaker atau TV sesuai luas ruangan.
                  </li>
                  <li>
                    Menekan tombol ini di pagi hari otomatis mengizinkan browser memutar suara sepanjang hari tanpa khawatir suara tersumbat atau tertahan.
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

              {/* Langkah 5: Cara Penggunaan Mode Cadangan (Jika TV Ruang Tunggu Rusak / Gangguan) */}
              <div className="rounded-lg border border-border/70 bg-background/80 p-3 space-y-1.5 shadow-2xs">
                <div className="flex items-start gap-2 text-foreground font-semibold">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary text-[10px] font-bold mt-0.5">
                    5
                  </span>
                  <ShieldCheck size={15} className="text-primary shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="leading-snug">Langkah 5: Cara Penggunaan Mode Cadangan (Jika TV Ruang Tunggu Rusak / Gangguan)</span>
                </div>
                <ul className="list-disc list-outside pl-5 space-y-1 text-muted-foreground text-[11px] leading-relaxed">
                  <li>
                    Jika Smart TV aula mati mendadak atau mengalami kendala, kader dapat mengalihkan suara ke speaker laptop Meja Pendaftaran.
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Caranya:</strong> Aktifkan saklar <strong className="font-semibold text-foreground">&quot;Audio 2 (Meja Pendaftaran)&quot;</strong> hingga berwarna <strong className="font-semibold text-foreground">HIJAU</strong>. Suara panggilan antrean akan langsung berbunyi dari laptop meja kader.
                  </li>
                  <li>
                    Jika ingin disambungkan ke speaker luar dari laptop, nyalakan saklar <strong className="font-semibold text-foreground">&quot;Bluetooth&quot;</strong> lalu tekan <strong className="font-semibold text-foreground">&quot;Pilih Perangkat Bluetooth&quot;</strong> dan pilih speaker yang diinginkan.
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
                    <strong className="font-semibold text-foreground">Suara antrean tidak terdengar sama sekali di aula:</strong> Pastikan kedua saklar (<strong className="font-semibold text-foreground">&quot;Aktifkan Suara&quot;</strong> dan <strong className="font-semibold text-foreground">&quot;Audio 1 (Layar Publik)&quot;</strong>) sudah berwarna HIJAU, serta periksa volume fisik TV atau colokan kabel ke speaker aula.
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Suara terdengar dobel atau memantul (bergema):</strong> Pastikan saklar <strong className="font-semibold text-foreground">&quot;Audio 2 (Meja Pendaftaran)&quot;</strong> dalam kondisi MATI (abu-abu).
                  </li>
                  <li>
                    <strong className="font-semibold text-foreground">Suara Bluetooth putus-putus:</strong> Sangat disarankan menyambungkan TV ke speaker aula menggunakan kabel audio fisik (AUX/HDMI) agar koneksi stabil sepanjang hari kegiatan posyandu.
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
      <div className="w-full max-w-3xl rounded-2xl border border-border bg-card p-4 sm:p-6 shadow-sm space-y-4 overflow-x-hidden">
        <div className="flex items-center gap-3 border-b pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
            {isMasterAudioEnabled ? (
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
              Saklar suara antrean, layar publik, speaker meja, dan perangkat Bluetooth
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
          {isMasterAudioEnabled ? (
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
