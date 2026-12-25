'use client';

import Link from 'next/link';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  History,
  Info,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  User,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  BidanDashboardRingkasanSekunder,
  BidanKualitasDataSummary,
  BidanLogAktivitasRingkasItem,
  BidanRisikoKlinisSummary,
  BidanSebaranSasaranAktif,
} from '@/server/bidan-dashboard';
import { ALL_SASARAN_K2, ALL_SASARAN_K3 } from '@/lib/skrining';
import { CountUpNumber } from '@/components/ui/count-up-number';
import { revealStyle } from '@/components/ui/stagger';

export interface BidanInfoCardsSectionProps {
  risikoKlinis?: BidanRisikoKlinisSummary;
  sebaranSasaranAktif?: BidanSebaranSasaranAktif;
  kualitasData?: BidanKualitasDataSummary;
  ringkasanSekunder?: BidanDashboardRingkasanSekunder | null;
  isLoadingSekunder?: boolean;
}

const monthYearFormatter = new Intl.DateTimeFormat('id-ID', {
  month: 'long',
  year: 'numeric',
  timeZone: 'Asia/Jakarta',
});

function formatWaktuAktivitasWib(isoString: string): string {
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return '—';
    const formatted = new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Jakarta',
    }).format(date);
    return `${formatted} WIB`;
  } catch {
    return '—';
  }
}

function getSafePercent(value: number, total: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0 || value <= 0) {
    return 0;
  }
  return Math.min(100, Math.round((value / total) * 100));
}

function renderLogStatusIcon(status: BidanLogAktivitasRingkasItem['jenisIkonStatus']) {
  switch (status) {
    case 'Success':
      return (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 stroke-[2]" aria-hidden="true" />
        </span>
      );
    case 'Warning':
      return (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-400">
          <AlertTriangle className="h-4 w-4 stroke-[2]" aria-hidden="true" />
        </span>
      );
    case 'Danger':
      return (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-400">
          <AlertCircle className="h-4 w-4 stroke-[2]" aria-hidden="true" />
        </span>
      );
    case 'Info':
    default:
      return (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-600 dark:border-blue-800/70 dark:bg-blue-950/50 dark:text-blue-400">
          <Info className="h-4 w-4 stroke-[2]" aria-hidden="true" />
        </span>
      );
  }
}

function renderKategoriBadge(kategori: BidanLogAktivitasRingkasItem['kategoriAktivitas']) {
  switch (kategori) {
    case 'Autentikasi':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-medium text-purple-700 whitespace-nowrap dark:border-purple-800/60 dark:bg-purple-950/40 dark:text-purple-300">
          <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
          Autentikasi
        </span>
      );
    case 'Data Warga':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-medium text-teal-700 whitespace-nowrap dark:border-teal-800/60 dark:bg-teal-950/40 dark:text-teal-300">
          <Database className="h-3 w-3 shrink-0" aria-hidden="true" />
          Data Warga
        </span>
      );
    case 'Sistem':
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
          <Cpu className="h-3 w-3 shrink-0" aria-hidden="true" />
          Sistem
        </span>
      );
  }
}

export function BidanInfoCardsSection({
  risikoKlinis,
  sebaranSasaranAktif,
  kualitasData,
  ringkasanSekunder,
  isLoadingSekunder = false,
}: Readonly<BidanInfoCardsSectionProps>) {
  const periodeBulanLabel = monthYearFormatter.format(new Date());

  const jadwalList = ringkasanSekunder?.jadwalTerdekat ?? [];
  const aktivitasList = ringkasanSekunder?.aktivitasTerbaru ?? [];

  const safeRisiko: BidanRisikoKlinisSummary = risikoKlinis ?? {
    tbcPositif: 0,
    risikoOtomatis: 0,
    rujukManual: 0,
    k2: { tbcPositif: 0, risikoOtomatis: 0, rujukManual: 0 },
    k3: { tbcPositif: 0, risikoOtomatis: 0, rujukManual: 0 },
  };
  const totalIndikatorRisiko =
    safeRisiko.tbcPositif + safeRisiko.risikoOtomatis + safeRisiko.rujukManual;

  const k2CountMap = new Map(
    (sebaranSasaranAktif?.k2 ?? []).map((item) => [item.sasaran, item.jumlah])
  );
  const k3CountMap = new Map(
    (sebaranSasaranAktif?.k3 ?? []).map((item) => [item.sasaran, item.jumlah])
  );

  const k2Items = ALL_SASARAN_K2.map((sasaran) => ({
    sasaran,
    jumlah: Math.max(0, k2CountMap.get(sasaran) ?? 0),
  }));
  const k3Items = ALL_SASARAN_K3.map((sasaran) => ({
    sasaran,
    jumlah: Math.max(0, k3CountMap.get(sasaran) ?? 0),
  }));

  const k2Total = sebaranSasaranAktif?.k2Total ?? k2Items.reduce((s, i) => s + i.jumlah, 0);
  const k3Total = sebaranSasaranAktif?.k3Total ?? k3Items.reduce((s, i) => s + i.jumlah, 0);
  const totalSasaranAktif = sebaranSasaranAktif?.total ?? k2Total + k3Total;
  const maxSasaranCount = Math.max(1, ...k2Items.map((i) => i.jumlah), ...k3Items.map((i) => i.jumlah));

  const safeKualitas: BidanKualitasDataSummary = kualitasData ?? {
    belumSkrining1Tahun: 0,
    totalNikSementaraAktif: 0,
  };

  const risikoRows = [
    {
      id: 'risiko-tbc-positif',
      label: 'TBC Positif',
      description: 'Warga unik dengan indikator TBC positif bulan ini',
      total: safeRisiko.tbcPositif,
      k2: safeRisiko.k2.tbcPositif,
      k3: safeRisiko.k3.tbcPositif,
      badgeClass:
        'border-red-200/80 bg-red-50/70 dark:border-red-900/50 dark:bg-red-950/35',
      valueClass: 'text-red-700 dark:text-red-300',
      iconClass: 'text-red-600 dark:text-red-400',
      Icon: AlertCircle,
    },
    {
      id: 'risiko-otomatis',
      label: 'Indikator Risiko Otomatis',
      description: 'Hasil skrining dengan kesimpulan wajib rujuk sistem',
      total: safeRisiko.risikoOtomatis,
      k2: safeRisiko.k2.risikoOtomatis,
      k3: safeRisiko.k3.risikoOtomatis,
      badgeClass:
        'border-amber-200/80 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/35',
      valueClass: 'text-amber-700 dark:text-amber-300',
      iconClass: 'text-amber-600 dark:text-amber-400',
      Icon: AlertTriangle,
    },
    {
      id: 'risiko-rujuk-manual',
      label: 'Rujuk Manual',
      description: 'Warga unik yang ditandai rujuk oleh kader',
      total: safeRisiko.rujukManual,
      k2: safeRisiko.k2.rujukManual,
      k3: safeRisiko.k3.rujukManual,
      badgeClass:
        'border-orange-200/80 bg-orange-50/70 dark:border-orange-900/50 dark:bg-orange-950/35',
      valueClass: 'text-orange-700 dark:text-orange-300',
      iconClass: 'text-orange-600 dark:text-orange-400',
      Icon: ShieldAlert,
    },
  ];

  return (
    <div className="space-y-5" aria-label="Kartu Informasi Tambahan Dashboard Bidan">
      {/* ─── BARIS 1: Jadwal Posyandu Terdekat & Ringkasan Risiko Klinis ─── */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 1. Jadwal Posyandu Terdekat */}
        <article
          id="card-bidan-jadwal-terdekat"
          style={revealStyle(240)}
          className="op-reveal flex h-full flex-col justify-between rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:shadow-md sm:p-6"
        >
          <div>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-3.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                  <Calendar className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold tracking-tight text-foreground sm:text-base">
                    Jadwal Posyandu Terdekat
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Maksimal 3 jadwal layanan mendatang (WIB)
                  </p>
                </div>
              </div>

              <Link
                href="/bidan/layanan/jadwal-posyandu"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border/80 bg-background px-2.5 py-1.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted/60"
              >
                <span>Kelola Jadwal</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {isLoadingSekunder && jadwalList.length === 0 ? (
              <div className="space-y-2.5" aria-busy="true">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="h-16 rounded-xl shimmer-soft" />
                ))}
              </div>
            ) : jadwalList.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
                <Calendar className="mb-2 h-8 w-8 text-muted-foreground/60 stroke-[1.5]" aria-hidden="true" />
                <p className="text-sm font-semibold text-foreground">
                  Belum ada jadwal mendatang
                </p>
                <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                  Jadwal Posyandu berikutnya yang ditambahkan akan muncul otomatis di sini.
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {jadwalList.map((jadwal) => (
                  <li
                    key={jadwal.id}
                    className={`flex flex-col gap-2 rounded-xl border p-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                      jadwal.isHariIni
                        ? 'border-emerald-300/80 bg-emerald-50/70 dark:border-emerald-800/70 dark:bg-emerald-950/35'
                        : 'border-border/70 bg-background/70 hover:bg-muted/30'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-foreground">
                          {jadwal.hari}, {jadwal.tanggalLabel}
                        </span>
                        {jadwal.isHariIni ? (
                          <span className="inline-flex items-center rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            Hari Ini
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {jadwal.jamBuka} – {jadwal.jamTutup} WIB
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {jadwal.rw}
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </article>

        {/* 2. Ringkasan Risiko Klinis (Bulan Ini) */}
        <article
          id="card-bidan-risiko-klinis"
          style={revealStyle(280)}
          className="op-reveal flex h-full flex-col justify-between rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:shadow-md sm:p-6"
        >
          <div>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-3.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
                  <ShieldAlert className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold tracking-tight text-foreground sm:text-base">
                    Ringkasan Risiko Klinis
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Warga aktif unik bulan {periodeBulanLabel}
                  </p>
                </div>
              </div>

              <Link
                href="/bidan/master-warga/hasil-skrining"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border/80 bg-background px-2.5 py-1.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted/60"
              >
                <span>Hasil Skrining</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="space-y-2.5">
              {risikoRows.map(({ id, label, description, total, k2, k3, badgeClass, valueClass, iconClass, Icon }) => (
                <div
                  key={id}
                  id={id}
                  className={`flex flex-col gap-2 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${badgeClass}`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Icon className={`mt-0.5 h-4 w-4 shrink-0 stroke-[2] ${iconClass}`} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground sm:text-sm">
                        {label}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 sm:flex-col sm:items-end sm:gap-1 shrink-0">
                    <p className={`text-xl font-extrabold tabular-nums leading-none ${valueClass}`}>
                      <CountUpNumber target={total} duration={800} />
                    </p>
                    <div className="flex items-center gap-1.5 text-[10px] font-bold">
                      <span className="inline-flex items-center rounded bg-emerald-100/90 px-1.5 py-0.5 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                        {k2} K2
                      </span>
                      <span className="inline-flex items-center rounded bg-blue-100/90 px-1.5 py-0.5 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300">
                        {k3} K3
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {totalIndikatorRisiko === 0 ? (
              <p className="mt-3 rounded-lg border border-dashed border-emerald-200/80 bg-emerald-50/40 px-3 py-2 text-center text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/25 dark:text-emerald-300">
                Belum ada temuan TBC positif, indikator risiko otomatis, maupun rujuk manual bulan ini.
              </p>
            ) : null}
          </div>
        </article>
      </section>

      {/* ─── BARIS 2: Sebaran Sasaran Warga Aktif & Kualitas Data ─── */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 3. Sebaran Sasaran Warga Aktif */}
        <article
          id="card-bidan-sebaran-sasaran"
          style={revealStyle(320)}
          className="op-reveal flex h-full flex-col justify-between rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:shadow-md sm:p-6"
        >
          <div>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-3.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                  <Users className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold tracking-tight text-foreground sm:text-base">
                    Sebaran Sasaran Warga Aktif
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Rincian 8 sasaran K2 dan 2 sasaran K3
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] font-bold">
                <span className="inline-flex items-center rounded-md bg-emerald-100/80 px-2 py-0.5 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  K2: {k2Total.toLocaleString('id-ID')}
                </span>
                <span className="inline-flex items-center rounded-md bg-blue-100/80 px-2 py-0.5 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                  K3: {k3Total.toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            {totalSasaranAktif === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
                <Users className="mb-2 h-8 w-8 text-muted-foreground/60 stroke-[1.5]" aria-hidden="true" />
                <p className="text-sm font-semibold text-foreground">
                  Belum ada warga aktif
                </p>
                <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                  Sebaran sasaran individu akan tampil setelah data warga aktif tersedia.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Kluster 2 (8 Sasaran) */}
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
                      Kluster 2 (8 Sasaran)
                    </span>
                    <span className="tabular-nums">
                      {getSafePercent(k2Total, totalSasaranAktif)}%
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {k2Items.map((item) => {
                      const barPct = getSafePercent(item.jumlah, maxSasaranCount);
                      return (
                        <div
                          key={item.sasaran}
                          className="rounded-lg border border-emerald-200/70 bg-emerald-50/40 px-2.5 py-2 dark:border-emerald-900/50 dark:bg-emerald-950/25"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-medium text-foreground">
                              {item.sasaran}
                            </span>
                            <span className="font-mono font-bold tabular-nums text-emerald-800 dark:text-emerald-300">
                              {item.jumlah.toLocaleString('id-ID')}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-emerald-100 dark:bg-emerald-950/70">
                            <div
                              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Kluster 3 (2 Sasaran) */}
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs font-bold text-blue-800 dark:text-blue-300">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true" />
                      Kluster 3 (2 Sasaran)
                    </span>
                    <span className="tabular-nums">
                      {getSafePercent(k3Total, totalSasaranAktif)}%
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {k3Items.map((item) => {
                      const barPct = getSafePercent(item.jumlah, maxSasaranCount);
                      return (
                        <div
                          key={item.sasaran}
                          className="rounded-lg border border-blue-200/70 bg-blue-50/40 px-2.5 py-2 dark:border-blue-900/50 dark:bg-blue-950/25"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-medium text-foreground">
                              {item.sasaran}
                            </span>
                            <span className="font-mono font-bold tabular-nums text-blue-800 dark:text-blue-300">
                              {item.jumlah.toLocaleString('id-ID')}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-blue-100 dark:bg-blue-950/70">
                            <div
                              className="h-full rounded-full bg-blue-600 transition-all duration-300"
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </article>

        {/* 4. Kualitas Data & Tindak Lanjut Cepat */}
        <article
          id="card-bidan-kualitas-data"
          style={revealStyle(360)}
          className="op-reveal flex h-full flex-col justify-between rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:shadow-md sm:p-6"
        >
          <div>
            <div className="mb-4 flex items-center gap-2.5 border-b border-border/60 pb-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-600 dark:bg-teal-950/60 dark:text-teal-400">
                <UserCheck className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold tracking-tight text-foreground sm:text-base">
                  Kualitas Data &amp; Tindak Lanjut Cepat
                </h3>
                <p className="text-xs text-muted-foreground">
                  Pantauan warga yang memerlukan pembaruan data atau penjangkauan
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col justify-between rounded-xl border border-amber-200/80 bg-amber-50/60 p-4 dark:border-amber-900/50 dark:bg-amber-950/30">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-300">
                  <Activity className="h-4 w-4 shrink-0 stroke-[1.75]" aria-hidden="true" />
                  <span>Warga Belum Skrining</span>
                </div>
                <p
                  id="value-kualitas-belum-skrining"
                  className="mt-2.5 text-3xl font-extrabold tabular-nums tracking-tight text-amber-700 dark:text-amber-300"
                >
                  <CountUpNumber target={safeKualitas.belumSkrining1Tahun} duration={800} />
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Belum tercatat skrining selesai dalam 1 tahun terakhir
                </p>
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-blue-200/80 bg-blue-50/60 p-4 dark:border-blue-900/50 dark:bg-blue-950/30">
                <div className="flex items-center gap-2 text-xs font-semibold text-blue-900 dark:text-blue-300">
                  <Database className="h-4 w-4 shrink-0 stroke-[1.75]" aria-hidden="true" />
                  <span>NIK Sementara Aktif</span>
                </div>
                <p
                  id="value-kualitas-nik-sementara"
                  className="mt-2.5 text-3xl font-extrabold tabular-nums tracking-tight text-blue-700 dark:text-blue-300"
                >
                  <CountUpNumber target={safeKualitas.totalNikSementaraAktif} duration={800} />
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {typeof safeKualitas.nikSementaraBelumSkrining === 'number'
                    ? `${safeKualitas.nikSementaraBelumSkrining.toLocaleString('id-ID')} di antaranya belum skrining 1 tahun`
                    : 'Perlu pembaruan saat NIK definitif sudah tersedia'}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Link
              href="/bidan/master-warga/warga-belum-skrining"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Warga Belum Skrining</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Link>
            <Link
              href="/bidan/master-warga/data-warga"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border/80 bg-background px-3.5 text-xs font-semibold text-foreground shadow-2xs transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Buka Data Warga</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </article>
      </section>

      {/* ─── BARIS 3: Aktivitas Terbaru (Kartu Penuh Ringkas) ─── */}
      <section>
        <article
          id="card-bidan-aktivitas-terbaru"
          style={revealStyle(400)}
          className="op-reveal rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:shadow-md sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-3.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                <History className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold tracking-tight text-foreground sm:text-base">
                  Aktivitas Terbaru
                </h3>
                <p className="text-xs text-muted-foreground">
                  5 catatan terakhir dari rekam jejak sistem (zona waktu WIB)
                </p>
              </div>
            </div>

            <Link
              href="/bidan/user/log-aktivitas"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border/80 bg-background px-2.5 py-1.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted/60"
            >
              <span>Lihat Semua Log</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {isLoadingSekunder && aktivitasList.length === 0 ? (
            <div className="space-y-2.5" aria-busy="true">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="h-14 rounded-xl shimmer-soft" />
              ))}
            </div>
          ) : aktivitasList.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
              <History className="mb-2 h-8 w-8 text-muted-foreground/60 stroke-[1.5]" aria-hidden="true" />
              <p className="text-sm font-semibold text-foreground">
                Belum ada catatan aktivitas
              </p>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                Aktivitas operasional terbaru akan tercatat dan ditampilkan secara ringkas di sini.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border/60">
              {aktivitasList.map((log) => (
                <li
                  key={log.id}
                  className="flex items-start gap-3 py-3 first:pt-1 last:pb-1"
                >
                  {renderLogStatusIcon(log.jenisIkonStatus)}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-foreground">
                        <User className="h-3 w-3 text-muted-foreground shrink-0" aria-hidden="true" />
                        <span>{log.namaAktorSnapshot}</span>
                      </span>
                      <span className="inline-flex items-center rounded border border-border bg-muted/50 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground whitespace-nowrap">
                        {log.jabatanAktorSnapshot}
                      </span>
                      {renderKategoriBadge(log.kategoriAktivitas)}
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground whitespace-nowrap sm:ml-auto tabular-nums">
                        <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                        {formatWaktuAktivitasWib(log.waktuAktivitas)}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground break-words">
                      {log.deskripsiAktivitas}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>
    </div>
  );
}
