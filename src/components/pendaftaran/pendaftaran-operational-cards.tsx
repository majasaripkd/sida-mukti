"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  MapPin,
  Monitor,
  Printer,
  SkipForward,
  Timer,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { KlusterOperationalSummary, KlusterRwSummaryItem } from "@/types/queue";
import { CountUpNumber } from "@/components/ui/count-up-number";
import { revealStyle, skeletonStaggerStyle } from "@/components/ui/stagger";
import { useDeskAudio } from "@/hooks/use-desk-audio";

export interface PendaftaranOperationalCardsProps {
  kluster2Operational?: KlusterOperationalSummary;
  kluster3Operational?: KlusterOperationalSummary;
  isAudioMasterEnabled?: boolean;
  isTvAudioEnabled?: boolean;
  isLoading?: boolean;
}

interface CombinedRwRow {
  rw: string;
  k2: number;
  k3: number;
  total: number;
}

function formatServiceMinutes(
  minutes: number | null | undefined,
  sampleCount: number | null | undefined
): { value: string; caption: string } {
  const safeSamples =
    typeof sampleCount === "number" && Number.isFinite(sampleCount) && sampleCount > 0
      ? Math.floor(sampleCount)
      : 0;

  if (
    safeSamples === 0 ||
    minutes === null ||
    minutes === undefined ||
    !Number.isFinite(minutes) ||
    minutes < 0
  ) {
    return {
      value: "—",
      caption: "Belum ada sampel",
    };
  }

  const rounded = Math.round(minutes * 10) / 10;
  const formatted = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(1).replace(".", ",");

  return {
    value: `${formatted} mnt`,
    caption: `${safeSamples} sampel hari ini`,
  };
}

function combineRwSummaries(
  k2List: KlusterRwSummaryItem[] = [],
  k3List: KlusterRwSummaryItem[] = []
): CombinedRwRow[] {
  const map = new Map<string, { k2: number; k3: number }>();

  for (const item of k2List) {
    const rw = (item.rw ?? "").trim() || "Tidak Diketahui";
    const total = Number.isFinite(item.total) && item.total > 0 ? Math.floor(item.total) : 0;
    if (total === 0) continue;
    const existing = map.get(rw) ?? { k2: 0, k3: 0 };
    existing.k2 += total;
    map.set(rw, existing);
  }

  for (const item of k3List) {
    const rw = (item.rw ?? "").trim() || "Tidak Diketahui";
    const total = Number.isFinite(item.total) && item.total > 0 ? Math.floor(item.total) : 0;
    if (total === 0) continue;
    const existing = map.get(rw) ?? { k2: 0, k3: 0 };
    existing.k3 += total;
    map.set(rw, existing);
  }

  return Array.from(map.entries())
    .map(([rw, counts]) => ({
      rw,
      k2: counts.k2,
      k3: counts.k3,
      total: counts.k2 + counts.k3,
    }))
    .sort((a, b) => a.rw.localeCompare(b.rw, "id-ID", { numeric: true }));
}

export function PendaftaranOperationalCards({
  kluster2Operational,
  kluster3Operational,
  isAudioMasterEnabled,
  isTvAudioEnabled,
  isLoading = false,
}: Readonly<PendaftaranOperationalCardsProps>) {
  const [mounted, setMounted] = useState(false);
  const [deskAudioEnabled] = useDeskAudio();

  useEffect(() => {
    setMounted(true);
  }, []);

  const localDeskAudio = mounted ? deskAudioEnabled : false;
  const hasTvAudioProp = typeof isTvAudioEnabled === "boolean";
  let effectiveAudioStatus: boolean | undefined;
  if (isAudioMasterEnabled === false) {
    effectiveAudioStatus = false;
  } else if (hasTvAudioProp) {
    effectiveAudioStatus = isTvAudioEnabled || localDeskAudio;
  } else if (typeof isAudioMasterEnabled === "boolean") {
    // Fallback kompatibilitas bila prop isTvAudioEnabled belum dikirim
    effectiveAudioStatus = isAudioMasterEnabled;
  } else {
    effectiveAudioStatus = undefined;
  }

  let audioStatusDescription = "Menunggu sinkronisasi status audio";
  if (isAudioMasterEnabled === false) {
    audioStatusDescription = "Panggilan suara sedang dinonaktifkan";
  } else if (hasTvAudioProp) {
    if (isTvAudioEnabled && localDeskAudio) {
      audioStatusDescription = "Audio 1 (Layar Publik) & Audio 2 (Meja) aktif";
    } else if (isTvAudioEnabled) {
      audioStatusDescription = "Audio 1 (Layar Publik) aktif";
    } else if (localDeskAudio) {
      audioStatusDescription = "Audio 2 (Meja Pendaftaran) aktif lokal";
    } else {
      audioStatusDescription = "Audio 1 & Audio 2 sedang nonaktif";
    }
  } else if (isAudioMasterEnabled === true) {
    audioStatusDescription = "Panggilan suara aktif untuk antrean";
  }
  const k2Dist = kluster2Operational?.distribusiStatus;
  const k3Dist = kluster3Operational?.distribusiStatus;

  const aktifK2 = Math.max(0, k2Dist?.dipanggilAtauDiperiksa ?? 0);
  const aktifK3 = Math.max(0, k3Dist?.dipanggilAtauDiperiksa ?? 0);
  const aktifTotal = aktifK2 + aktifK3;

  const dilewatiK2 = Math.max(0, k2Dist?.dilewati ?? 0);
  const dilewatiK3 = Math.max(0, k3Dist?.dilewati ?? 0);
  const dilewatiTotal = dilewatiK2 + dilewatiK3;

  const k2Wait = formatServiceMinutes(
    kluster2Operational?.waktuLayanan?.rataRataTungguMenit,
    kluster2Operational?.waktuLayanan?.jumlahSampelTunggu
  );
  const k2Duration = formatServiceMinutes(
    kluster2Operational?.waktuLayanan?.rataRataDurasiSkriningMenit,
    kluster2Operational?.waktuLayanan?.jumlahSampelDurasi
  );

  const k3Wait = formatServiceMinutes(
    kluster3Operational?.waktuLayanan?.rataRataTungguMenit,
    kluster3Operational?.waktuLayanan?.jumlahSampelTunggu
  );
  const k3Duration = formatServiceMinutes(
    kluster3Operational?.waktuLayanan?.rataRataDurasiSkriningMenit,
    kluster3Operational?.waktuLayanan?.jumlahSampelDurasi
  );

  const rwRows = useMemo(
    () =>
      combineRwSummaries(
        kluster2Operational?.sebaranRwHariIni,
        kluster3Operational?.sebaranRwHariIni
      ),
    [kluster2Operational?.sebaranRwHariIni, kluster3Operational?.sebaranRwHariIni]
  );

  const maxRwTotal = useMemo(
    () => Math.max(1, ...rwRows.map((row) => row.total)),
    [rwRows]
  );

  if (isLoading) {
    return (
      <section
        aria-label="Memuat Kartu Operasional Meja Pendaftaran"
        aria-busy="true"
        className="grid grid-cols-1 gap-5 md:grid-cols-2"
      >
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            style={skeletonStaggerStyle(180 + idx * 45)}
            className="skeleton-stagger space-y-4 rounded-xl border border-border/80 bg-card p-5 shadow-xs sm:p-6"
          >
            <div className="flex items-center gap-3 border-b border-border/60 pb-3">
              <div className="h-9 w-9 rounded-lg shimmer-soft" />
              <div className="space-y-1.5">
                <div className="h-4 w-44 rounded shimmer-soft" />
                <div className="h-3 w-56 rounded shimmer-soft" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="h-20 rounded-xl shimmer-soft" />
              <div className="h-20 rounded-xl shimmer-soft" />
            </div>
          </div>
        ))}
      </section>
    );
  }

  return (
    <section
      aria-label="Kartu Informasi Operasional Meja Pendaftaran"
      className="grid grid-cols-1 gap-5 md:grid-cols-2"
    >
      {/* ─── 1. Status Alur Antrean Tambahan ─── */}
      <article
        id="card-pendaftaran-status-alur"
        style={revealStyle(260)}
        className="op-reveal flex h-full flex-col justify-between rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:shadow-md sm:p-6"
      >
        <div>
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-3.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                <Activity className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold tracking-tight text-foreground sm:text-base">
                  Status Alur Antrean Tambahan
                </h3>
                <p className="text-xs text-muted-foreground">
                  Ringkasan antrean sedang dipanggil/diperiksa dan dilewati hari ini
                </p>
              </div>
            </div>

            <Link
              href="/meja-pendaftaran/riwayat-pendaftaran/antrean-dilewati"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border/80 bg-background px-2.5 py-1.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted/60"
            >
              <span>Antrean Dilewati</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-blue-200/80 bg-blue-50/60 p-4 dark:border-blue-900/50 dark:bg-blue-950/30">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-900 dark:text-blue-300">
                <Activity className="h-4 w-4 shrink-0 stroke-[1.75]" aria-hidden="true" />
                <span>Dipanggil / Diperiksa</span>
              </div>
              <p
                id="value-pendaftaran-sedang-dipanggil"
                className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-blue-700 dark:text-blue-300"
              >
                <CountUpNumber target={aktifTotal} duration={800} />
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                <span className="inline-flex items-center rounded bg-emerald-100/90 px-1.5 py-0.5 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                  {aktifK2} K2
                </span>
                <span className="inline-flex items-center rounded bg-blue-100/90 px-1.5 py-0.5 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300">
                  {aktifK3} K3
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-4 dark:border-amber-900/50 dark:bg-amber-950/30">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-300">
                <SkipForward className="h-4 w-4 shrink-0 stroke-[1.75]" aria-hidden="true" />
                <span>Dilewati</span>
              </div>
              <p
                id="value-pendaftaran-dilewati"
                className="mt-2 text-3xl font-extrabold tabular-nums tracking-tight text-amber-700 dark:text-amber-300"
              >
                <CountUpNumber target={dilewatiTotal} duration={800} />
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                <span className="inline-flex items-center rounded bg-emerald-100/90 px-1.5 py-0.5 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                  {dilewatiK2} K2
                </span>
                <span className="inline-flex items-center rounded bg-blue-100/90 px-1.5 py-0.5 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300">
                  {dilewatiK3} K3
                </span>
              </div>
            </div>
          </div>

          {aktifTotal === 0 && dilewatiTotal === 0 ? (
            <p className="mt-3 rounded-lg border border-dashed border-border bg-muted/20 px-3 py-2 text-center text-xs text-muted-foreground">
              Belum ada antrean yang sedang dipanggil, diperiksa, atau dilewati hari ini.
            </p>
          ) : null}
        </div>
      </article>

      {/* ─── 2. Rata-rata Waktu Tunggu & Layanan ─── */}
      <article
        id="card-pendaftaran-waktu-layanan"
        style={revealStyle(300)}
        className="op-reveal flex h-full flex-col justify-between rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:shadow-md sm:p-6"
      >
        <div>
          <div className="mb-4 flex items-center gap-2.5 border-b border-border/60 pb-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <Timer className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold tracking-tight text-foreground sm:text-base">
                Rata-rata Waktu Tunggu &amp; Layanan
              </h3>
              <p className="text-xs text-muted-foreground">
                Estimasi durasi operasional dalam menit berdasarkan sampel hari ini
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Kluster 2 */}
            <div className="space-y-3 rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/25">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
                <span>Kluster 2 (K2)</span>
              </div>
              <div className="space-y-2.5">
                <div>
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Rata-rata Waktu Tunggu
                  </p>
                  <p className="text-xl font-extrabold tabular-nums text-foreground">
                    {k2Wait.value}
                  </p>
                  <p className="text-[10px] text-muted-foreground">{k2Wait.caption}</p>
                </div>
                <div className="border-t border-emerald-200/60 pt-2 dark:border-emerald-900/50">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Rata-rata Durasi Skrining
                  </p>
                  <p className="text-xl font-extrabold tabular-nums text-foreground">
                    {k2Duration.value}
                  </p>
                  <p className="text-[10px] text-muted-foreground">{k2Duration.caption}</p>
                </div>
              </div>
            </div>

            {/* Kluster 3 */}
            <div className="space-y-3 rounded-xl border border-blue-200/80 bg-blue-50/50 p-4 dark:border-blue-900/50 dark:bg-blue-950/25">
              <div className="flex items-center gap-1.5 text-xs font-bold text-blue-800 dark:text-blue-300">
                <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true" />
                <span>Kluster 3 (K3)</span>
              </div>
              <div className="space-y-2.5">
                <div>
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Rata-rata Waktu Tunggu
                  </p>
                  <p className="text-xl font-extrabold tabular-nums text-foreground">
                    {k3Wait.value}
                  </p>
                  <p className="text-[10px] text-muted-foreground">{k3Wait.caption}</p>
                </div>
                <div className="border-t border-blue-200/60 pt-2 dark:border-blue-900/50">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Rata-rata Durasi Skrining
                  </p>
                  <p className="text-xl font-extrabold tabular-nums text-foreground">
                    {k3Duration.value}
                  </p>
                  <p className="text-[10px] text-muted-foreground">{k3Duration.caption}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </article>

      {/* ─── 3. Sebaran Kunjungan per RW Hari Ini ─── */}
      <article
        id="card-pendaftaran-sebaran-rw"
        style={revealStyle(340)}
        className="op-reveal flex h-full flex-col justify-between rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:shadow-md sm:p-6"
      >
        <div>
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2 border-b border-border/60 pb-3.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-600 dark:bg-teal-950/60 dark:text-teal-400">
                <MapPin className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold tracking-tight text-foreground sm:text-base">
                  Sebaran Kunjungan per RW Hari Ini
                </h3>
                <p className="text-xs text-muted-foreground">
                  Gabungan antrean Kluster 2 dan Kluster 3 berdasarkan RW
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
                K2
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true" />
                K3
              </span>
            </div>
          </div>

          {rwRows.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
              <MapPin className="mb-2 h-8 w-8 text-muted-foreground/60 stroke-[1.5]" aria-hidden="true" />
              <p className="text-sm font-semibold text-foreground">
                Belum ada kunjungan hari ini
              </p>
              <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                Sebaran jumlah antrean per RW akan muncul otomatis saat warga mulai mendaftar.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {rwRows.map((row) => {
                const k2WidthPct = Math.min(100, Math.round((row.k2 / maxRwTotal) * 100));
                const k3WidthPct = Math.min(
                  100 - k2WidthPct,
                  Math.round((row.k3 / maxRwTotal) * 100)
                );

                return (
                  <li key={row.rw} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-foreground">{row.rw}</span>
                      <div className="flex items-center gap-2 tabular-nums">
                        <span className="text-[11px] text-muted-foreground">
                          {row.k2} K2 • {row.k3} K3
                        </span>
                        <span className="font-bold text-foreground">{row.total}</span>
                      </div>
                    </div>
                    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                      {row.k2 > 0 ? (
                        <div
                          className="h-full bg-emerald-600 transition-all duration-300"
                          style={{ width: `${Math.max(4, k2WidthPct)}%` }}
                        />
                      ) : null}
                      {row.k3 > 0 ? (
                        <div
                          className="h-full bg-blue-600 transition-all duration-300"
                          style={{ width: `${Math.max(4, k3WidthPct)}%` }}
                        />
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </article>

      {/* ─── 4. Status Audio & Pintasan Operasional ─── */}
      <article
        id="card-pendaftaran-audio-pintasan"
        style={revealStyle(380)}
        className="op-reveal flex h-full flex-col justify-between rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:shadow-md sm:p-6"
      >
        <div>
          <div className="mb-4 flex items-center gap-2.5 border-b border-border/60 pb-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
              {effectiveAudioStatus === false ? (
                <VolumeX className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
              ) : (
                <Volume2 className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold tracking-tight text-foreground sm:text-base">
                Status Audio &amp; Pintasan Operasional
              </h3>
              <p className="text-xs text-muted-foreground">
                Status aktif Audio 1 &amp; Audio 2 serta akses cepat menu perangkat
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/25 p-4">
            <div className="flex items-center gap-2.5">
              {effectiveAudioStatus === true ? (
                <Volume2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 stroke-[1.75]" aria-hidden="true" />
              ) : effectiveAudioStatus === false ? (
                <VolumeX className="h-5 w-5 text-rose-600 dark:text-rose-400 stroke-[1.75]" aria-hidden="true" />
              ) : (
                <Volume2 className="h-5 w-5 text-muted-foreground stroke-[1.75]" aria-hidden="true" />
              )}
              <div>
                <p className="text-xs font-bold text-foreground sm:text-sm">
                  Audio Panggilan Antrean
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {audioStatusDescription}
                </p>
              </div>
            </div>

            <span
              id="badge-audio-master-status"
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ${
                effectiveAudioStatus === true
                  ? "bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                  : effectiveAudioStatus === false
                    ? "bg-rose-100 text-rose-800 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800"
                    : "bg-muted text-muted-foreground border border-border"
              }`}
            >
              {effectiveAudioStatus === true
                ? "Aktif"
                : effectiveAudioStatus === false
                  ? "Nonaktif"
                  : "Memuat"}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <Link
              href="/meja-pendaftaran/operasional/audio"
              className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-background px-3 py-2.5 text-xs font-semibold text-foreground shadow-2xs transition-colors hover:bg-muted/60"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Volume2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span className="truncate">Audio</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>

            <Link
              href="/meja-pendaftaran/operasional/layar-publik"
              className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-background px-3 py-2.5 text-xs font-semibold text-foreground shadow-2xs transition-colors hover:bg-muted/60"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Monitor className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span className="truncate">Layar Publik</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>

            <Link
              href="/meja-pendaftaran/operasional/printer"
              className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-background px-3 py-2.5 text-xs font-semibold text-foreground shadow-2xs transition-colors hover:bg-muted/60"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Printer className="h-4 w-4 shrink-0 text-slate-600 dark:text-slate-300" aria-hidden="true" />
                <span className="truncate">Printer</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <p className="mt-3 text-[11px] text-muted-foreground">
          Koneksi printer Bluetooth dikelola secara lokal pada browser perangkat ini.
        </p>
      </article>
    </section>
  );
}
