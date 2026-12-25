"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Filter,
  Info,
  MapPin,
  Play,
  Timer,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";

import { ALL_SASARAN_K2, ALL_SASARAN_K3 } from "@/lib/skrining";
import { CountUpNumber } from "@/components/ui/count-up-number";
import { revealStyle, skeletonStaggerStyle } from "@/components/ui/stagger";
import type {
  KlusterFollowUpItem,
  KlusterOperationalSummary,
  KlusterRwSummaryItem,
  QueueCategory,
  QueueTrendData,
  QueueTrendPoint,
} from "@/types/queue";

const JAKARTA_TIME_ZONE = "Asia/Jakarta";

function formatTimeWib(iso: string | null | undefined): string {
  if (!iso) return "-";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "-";
    const timeStr = d.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: JAKARTA_TIME_ZONE,
    });
    return `${timeStr}\u00A0WIB`;
  } catch {
    return "-";
  }
}

function formatDurationMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return "-";
  const rounded = Math.round(minutes * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1).replace(".", ",")} mnt`;
}

function deskSlugForCategory(category: QueueCategory): string {
  return category === "KLUSTER_2" ? "meja-kluster-2" : "meja-kluster-3";
}

// ─── BARIS 2 KIRI: Sesi Aktif, Pratinjau Menunggu, Distribusi Status & Waktu Layanan ───

export function KlusterActiveAndStatusCard({
  category,
  operational,
  isLoading = false,
}: Readonly<{
  category: QueueCategory;
  operational?: KlusterOperationalSummary;
  isLoading?: boolean;
}>) {
  const isK2 = category === "KLUSTER_2";
  const slug = deskSlugForCategory(category);
  const accentText = isK2
    ? "text-emerald-700 dark:text-emerald-300"
    : "text-blue-700 dark:text-blue-300";
  const accentSoftBg = isK2
    ? "border-emerald-200/70 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/40"
    : "border-blue-200/70 bg-blue-50/70 dark:border-blue-900/50 dark:bg-blue-950/40";
  const accentIconBg = isK2
    ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400"
    : "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400";

  if (isLoading) {
    return (
      <article
        aria-label="Memuat status antrean hari ini"
        aria-busy="true"
        style={skeletonStaggerStyle(110)}
        className="skeleton-stagger rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-4"
      >
        <div className="flex items-center gap-3 border-b border-border/60 pb-3">
          <div className="h-9 w-9 rounded-lg shimmer-soft" />
          <div className="space-y-1.5">
            <div className="h-4 w-44 rounded shimmer-soft" />
            <div className="h-3 w-56 rounded shimmer-soft" />
          </div>
        </div>
        <div className="h-28 rounded-xl shimmer-soft" />
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="h-16 rounded-lg shimmer-soft" />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="h-12 rounded-lg shimmer-soft" />
          <div className="h-12 rounded-lg shimmer-soft" />
        </div>
      </article>
    );
  }

  const sesiAktif = operational?.sesiAktif ?? null;
  const pratinjauMenunggu = operational?.pratinjauMenunggu ?? null;
  const distribusi = operational?.distribusiStatus ?? {
    menunggu: 0,
    dipanggilAtauDiperiksa: 0,
    selesai: 0,
    dilewati: 0,
  };
  const waktu = operational?.waktuLayanan ?? {
    rataRataTungguMenit: null,
    jumlahSampelTunggu: 0,
    rataRataDurasiSkriningMenit: null,
    jumlahSampelDurasi: 0,
  };

  const totalDistribusi =
    distribusi.menunggu +
    distribusi.dipanggilAtauDiperiksa +
    distribusi.selesai +
    distribusi.dilewati;

  const pct = (val: number) =>
    totalDistribusi > 0 ? `${Math.round((val / totalDistribusi) * 100)}%` : "0%";

  return (
    <article
      id={`card-sesi-status-${isK2 ? "k2" : "k3"}`}
      style={revealStyle(140)}
      className="op-reveal flex flex-col justify-between gap-4 rounded-2xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-200 hover:shadow-md h-full"
    >
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${accentIconBg}`}>
              <UserCheck className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold tracking-tight text-foreground">
                Sesi Aktif &amp; Status Antrean
              </h2>
              <p className="text-xs text-muted-foreground">
                Ringkasan pelayanan {isK2 ? "Meja Kluster 2" : "Meja Kluster 3"} hari ini
              </p>
            </div>
          </div>

          <Link
            href={`/${slug}/antrean`}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border/80 bg-background px-2.5 py-1.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted/60"
          >
            <span>Menu Antrean</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* Sesi Aktif / Pratinjau Menunggu */}
        {sesiAktif ? (
          <div className={`rounded-xl border p-4 space-y-3 ${accentSoftBg}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <Activity className={`h-3.5 w-3.5 ${accentText}`} aria-hidden="true" />
                <span>Sesi Berjalan</span>
              </span>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  sesiAktif.status === "DIPANGGIL"
                    ? "bg-blue-100 text-blue-800 dark:bg-blue-900/70 dark:text-blue-200"
                    : "bg-purple-100 text-purple-800 dark:bg-purple-900/70 dark:text-purple-200"
                }`}
              >
                {sesiAktif.status === "DIPANGGIL" ? "Dipanggil" : "Sedang Diperiksa"}
              </span>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className={`text-2xl font-extrabold tracking-tight tabular-nums ${accentText}`}>
                    {sesiAktif.nomorAntrean}
                  </span>
                  <span className="text-sm font-bold text-foreground break-words">
                    {sesiAktif.namaWarga}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span>
                    Sasaran: <strong className="font-semibold text-foreground">{sesiAktif.sasaranIndividu}</strong>
                  </span>
                  <span className="tabular-nums">
                    Dipanggil: <strong className="font-semibold text-foreground">{formatTimeWib(sesiAktif.waktuDipanggil)}</strong>
                  </span>
                </div>
              </div>

              <Link
                href={`/${slug}/form-skrining?antrean=${encodeURIComponent(sesiAktif.queueId)}`}
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Play className="h-3.5 w-3.5 stroke-[2]" aria-hidden="true" />
                <span>Lanjutkan Skrining</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-muted/20 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                <span className="text-xs font-semibold text-foreground">
                  Siap melayani — belum ada sesi aktif
                </span>
              </div>
              <span className="text-[11px] text-muted-foreground">
                {pratinjauMenunggu ? "Antrean berikutnya siap dipanggil" : "Tidak ada warga menunggu"}
              </span>
            </div>

            {pratinjauMenunggu ? (
              <div className="flex flex-col gap-2.5 rounded-lg border border-border/70 bg-background px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-sm font-extrabold text-primary tabular-nums">
                      {pratinjauMenunggu.nomorAntrean}
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-foreground break-words">
                      {pratinjauMenunggu.namaWarga}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {pratinjauMenunggu.sasaranIndividu} • Daftar {formatTimeWib(pratinjauMenunggu.waktuDaftar)}
                  </p>
                </div>

                <Link
                  href={`/${slug}/antrean`}
                  className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
                >
                  <span>Buka Antrean Hari Ini</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">
                  Seluruh antrean masuk akan muncul otomatis di menu Antrean untuk dipanggil berurutan.
                </p>
                <Link
                  href={`/${slug}/antrean`}
                  className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary/10"
                >
                  <span>Buka Antrean Hari Ini</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Distribusi Status Antrean Hari Ini */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Distribusi Status Hari Ini
            </h3>
            <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
              Total {totalDistribusi} antrean
            </span>
          </div>

          {/* Stacked progress bar */}
          <div
            className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
            role="img"
            aria-label={`Distribusi antrean: Menunggu ${distribusi.menunggu}, Dipanggil atau diperiksa ${distribusi.dipanggilAtauDiperiksa}, Selesai ${distribusi.selesai}, Dilewati ${distribusi.dilewati}`}
          >
            {totalDistribusi > 0 ? (
              <>
                {distribusi.selesai > 0 && (
                  <div
                    className="bg-emerald-500 transition-all duration-300"
                    style={{ width: pct(distribusi.selesai) }}
                  />
                )}
                {distribusi.dipanggilAtauDiperiksa > 0 && (
                  <div
                    className="bg-blue-500 transition-all duration-300"
                    style={{ width: pct(distribusi.dipanggilAtauDiperiksa) }}
                  />
                )}
                {distribusi.menunggu > 0 && (
                  <div
                    className="bg-amber-400 transition-all duration-300"
                    style={{ width: pct(distribusi.menunggu) }}
                  />
                )}
                {distribusi.dilewati > 0 && (
                  <div
                    className="bg-slate-400 transition-all duration-300"
                    style={{ width: pct(distribusi.dilewati) }}
                  />
                )}
              </>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-lg border border-amber-200/70 bg-amber-50/50 dark:border-amber-900/40 dark:bg-amber-950/20 px-2.5 py-2 text-center">
              <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">Menunggu</p>
              <p className="mt-0.5 text-lg font-extrabold text-amber-700 dark:text-amber-200 tabular-nums">
                <CountUpNumber target={distribusi.menunggu} duration={700} />
              </p>
            </div>
            <div className="rounded-lg border border-blue-200/70 bg-blue-50/50 dark:border-blue-900/40 dark:bg-blue-950/20 px-2.5 py-2 text-center">
              <p className="text-[11px] font-medium text-blue-800 dark:text-blue-300 leading-tight">Dipanggil / Periksa</p>
              <p className="mt-0.5 text-lg font-extrabold text-blue-700 dark:text-blue-200 tabular-nums">
                <CountUpNumber target={distribusi.dipanggilAtauDiperiksa} duration={700} />
              </p>
            </div>
            <div className="rounded-lg border border-emerald-200/70 bg-emerald-50/50 dark:border-emerald-900/40 dark:bg-emerald-950/20 px-2.5 py-2 text-center">
              <p className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300">Selesai</p>
              <p className="mt-0.5 text-lg font-extrabold text-emerald-700 dark:text-emerald-200 tabular-nums">
                <CountUpNumber target={distribusi.selesai} duration={700} />
              </p>
            </div>
            <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40 px-2.5 py-2 text-center">
              <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300">Dilewati</p>
              <p className="mt-0.5 text-lg font-extrabold text-slate-700 dark:text-slate-200 tabular-nums">
                <CountUpNumber target={distribusi.dilewati} duration={700} />
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Indikator Rata-rata Waktu Tunggu & Durasi Skrining */}
      <div className="grid grid-cols-2 gap-2.5 border-t border-border/60 pt-3">
        <div className="flex items-center gap-2.5 rounded-lg border border-border/60 bg-muted/20 px-3 py-2">
          <Clock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Rata-rata Tunggu
            </p>
            <p className="text-sm font-bold text-foreground tabular-nums">
              {formatDurationMinutes(waktu.rataRataTungguMenit)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 rounded-lg border border-border/60 bg-muted/20 px-3 py-2">
          <Timer className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Durasi Skrining
            </p>
            <p className="text-sm font-bold text-foreground tabular-nums">
              {formatDurationMinutes(waktu.rataRataDurasiSkriningMenit)}
            </p>
          </div>
        </div>
      </div>
    </article>
  );
}

// ─── BARIS 2 KANAN: Daftar Tindak Lanjut Hari Ini (Wajib Rujuk & TBC Positif) ───

function renderReferralSourceBadge(item: KlusterFollowUpItem) {
  if (item.sumberRujukan === "KEDUANYA") {
    return (
      <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-100/80 px-2 py-0.5 text-[10px] font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-300">
        Manual &amp; Otomatis
      </span>
    );
  }
  if (item.sumberRujukan === "MANUAL") {
    return (
      <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
        Rujuk Manual
      </span>
    );
  }
  if (item.sumberRujukan === "OTOMATIS") {
    return (
      <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
        Indikator Otomatis
      </span>
    );
  }
  return null;
}

export function KlusterFollowUpCard({
  category,
  operational,
  isLoading = false,
}: Readonly<{
  category: QueueCategory;
  operational?: KlusterOperationalSummary;
  isLoading?: boolean;
}>) {
  const isK2 = category === "KLUSTER_2";
  const slug = deskSlugForCategory(category);

  if (isLoading) {
    return (
      <article
        aria-label="Memuat daftar tindak lanjut hari ini"
        aria-busy="true"
        style={skeletonStaggerStyle(140)}
        className="skeleton-stagger rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-4"
      >
        <div className="flex items-center gap-3 border-b border-border/60 pb-3">
          <div className="h-9 w-9 rounded-lg shimmer-soft" />
          <div className="space-y-1.5">
            <div className="h-4 w-48 rounded shimmer-soft" />
            <div className="h-3 w-60 rounded shimmer-soft" />
          </div>
        </div>
        <div className="space-y-2.5">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="h-14 rounded-xl shimmer-soft" />
          ))}
        </div>
      </article>
    );
  }

  const list = operational?.daftarTindakLanjut ?? [];
  const totalTindakLanjut = operational?.totalTindakLanjut ?? 0;
  const totalManual = operational?.totalRujukManual ?? 0;
  const totalOtomatis = operational?.totalRujukOtomatis ?? 0;
  const totalTbc = operational?.totalTbcPositif ?? 0;
  const hasMismatch = totalManual !== totalOtomatis;

  return (
    <article
      id={`card-tindak-lanjut-${isK2 ? "k2" : "k3"}`}
      style={revealStyle(180)}
      className="op-reveal flex flex-col justify-between gap-4 rounded-2xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-200 hover:shadow-md h-full"
    >
      <div className="space-y-3.5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
              <AlertTriangle className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold tracking-tight text-foreground">
                  Daftar Tindak Lanjut Hari Ini
                </h2>
                {totalTindakLanjut > 0 && (
                  <span className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800 dark:bg-rose-950 dark:text-rose-300 tabular-nums">
                    {totalTindakLanjut} warga
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Warga hari ini dengan penanda Wajib Rujuk atau TBC Positif (maks. 5 teratas)
              </p>
            </div>
          </div>

          <Link
            href={`/${slug}/riwayat-skrining/riwayat-hari-ini`}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border/80 bg-background px-2.5 py-1.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted/60"
          >
            <span>Riwayat</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* Ringkasan Sumber Angka (Manual vs Otomatis vs TBC) */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border border-rose-200/70 bg-rose-50/40 dark:border-rose-900/40 dark:bg-rose-950/20 px-2 py-1.5">
            <p className="text-[10px] font-medium text-rose-700 dark:text-rose-300">Rujuk Manual</p>
            <p className="text-sm font-extrabold text-rose-800 dark:text-rose-200 tabular-nums">
              {totalManual}
            </p>
          </div>
          <div className="rounded-lg border border-amber-200/70 bg-amber-50/40 dark:border-amber-900/40 dark:bg-amber-950/20 px-2 py-1.5">
            <p className="text-[10px] font-medium text-amber-800 dark:text-amber-300 leading-tight">Indikator Otomatis</p>
            <p className="text-sm font-extrabold text-amber-800 dark:text-amber-200 tabular-nums">
              {totalOtomatis}
            </p>
          </div>
          <div className="rounded-lg border border-blue-200/70 bg-blue-50/40 dark:border-blue-900/40 dark:bg-blue-950/20 px-2 py-1.5">
            <p className="text-[10px] font-medium text-blue-700 dark:text-blue-300">TBC Positif</p>
            <p className="text-sm font-extrabold text-blue-800 dark:text-blue-200 tabular-nums">
              {totalTbc}
            </p>
          </div>
        </div>

        {/* Daftar Ringkas */}
        {list.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/15 px-4 py-7 text-center">
            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-xs font-semibold text-foreground">
              Belum ada temuan tindak lanjut hari ini
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground max-w-xs">
              Warga dengan rujukan manual, indikator risiko otomatis, atau gejala TBC positif akan muncul di sini.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {list.map((item) => (
              <li
                key={item.wargaId}
                className="flex flex-col gap-2 rounded-xl border border-border/70 bg-background px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-xs font-extrabold text-primary tabular-nums">
                      {item.nomorAntrean}
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-foreground break-words">
                      {item.namaWarga}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                    {item.sasaranIndividu}
                    {item.formTerkait.length > 0 ? ` • ${item.formTerkait.join(", ")}` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {renderReferralSourceBadge(item)}
                  {item.tbcPositif && (
                    <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-100/80 px-2 py-0.5 text-[10px] font-semibold text-blue-800 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300">
                      TBC Positif
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {totalTindakLanjut > list.length && (
          <p className="text-[11px] text-muted-foreground text-right">
            Menampilkan {list.length} dari {totalTindakLanjut} warga perlu tindak lanjut. Lihat selengkapnya di Riwayat Hari Ini.
          </p>
        )}
      </div>

      {/* Catatan Kejelasan Sumber Angka */}
      <div className="flex items-start gap-2 rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <p className="leading-relaxed">
          Kartu stat <strong>Wajib Rujuk</strong> di atas menghitung pilihan manual kader (<code>rujuk = Ya</code>).
          {hasMismatch
            ? " Saat ini terdapat perbedaan dengan indikator otomatis — periksa label masing-masing warga di atas."
            : " Label di daftar memisahkan rujukan manual dan indikator otomatis sistem."}
        </p>
      </div>
    </article>
  );
}

// ─── BARIS 3 KIRI: Grafik Tren Kunjungan Khusus Kluster (+ Sebaran RW untuk K3) ───

type TimeframeOption = "hari_ini" | "tujuh_hari" | "tahun_berjalan";

const SASARAN_COLOR_MAP: Record<string, { stroke: string; bg: string; text: string }> = {
  // Kluster 2 (8 Sasaran)
  Bayi: { stroke: "#16a34a", bg: "bg-green-50 dark:bg-green-950/40", text: "text-green-700 dark:text-green-300" },
  Balita: { stroke: "#0d9488", bg: "bg-teal-50 dark:bg-teal-950/40", text: "text-teal-700 dark:text-teal-300" },
  Apras: { stroke: "#0284c7", bg: "bg-sky-50 dark:bg-sky-950/40", text: "text-sky-700 dark:text-sky-300" },
  Anak: { stroke: "#6366f1", bg: "bg-indigo-50 dark:bg-indigo-950/40", text: "text-indigo-700 dark:text-indigo-300" },
  Remaja: { stroke: "#8b5cf6", bg: "bg-purple-50 dark:bg-purple-950/40", text: "text-purple-700 dark:text-purple-300" },
  "Ibu Hamil": { stroke: "#ec4899", bg: "bg-pink-50 dark:bg-pink-950/40", text: "text-pink-700 dark:text-pink-300" },
  "Ibu Nifas": { stroke: "#d97706", bg: "bg-amber-50 dark:bg-amber-950/40", text: "text-amber-700 dark:text-amber-300" },
  "Ibu Menyusui": { stroke: "#e11d48", bg: "bg-rose-50 dark:bg-rose-950/40", text: "text-rose-700 dark:text-rose-300" },
  // Kluster 3 (2 Sasaran)
  Dewasa: { stroke: "#2563eb", bg: "bg-blue-50 dark:bg-blue-950/40", text: "text-blue-700 dark:text-blue-300" },
  Lansia: { stroke: "#7c3aed", bg: "bg-violet-50 dark:bg-violet-950/40", text: "text-violet-700 dark:text-violet-300" },
};

export function KlusterTrendChartCard({
  category,
  trendData,
  sebaranRwHariIni = [],
  isLoading = false,
}: Readonly<{
  category: QueueCategory;
  trendData?: QueueTrendData;
  sebaranRwHariIni?: KlusterRwSummaryItem[];
  isLoading?: boolean;
}>) {
  const isK2 = category === "KLUSTER_2";
  const sasaranList = useMemo<string[]>(
    () => (isK2 ? [...ALL_SASARAN_K2] : [...ALL_SASARAN_K3]),
    [isK2],
  );

  const [timeframe, setTimeframe] = useState<TimeframeOption>("hari_ini");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hiddenLines, setHiddenLines] = useState<Set<string>>(new Set());

  const cardRef = useRef<HTMLElement>(null);

  const points: QueueTrendPoint[] = useMemo(() => {
    if (!trendData) return [];
    if (timeframe === "hari_ini") return trendData.hourlyToday ?? [];
    if (timeframe === "tujuh_hari") return trendData.dailyLast7Days ?? [];
    return trendData.monthlyThisYear ?? [];
  }, [trendData, timeframe]);

  const getSasaranVal = useCallback(
    (point: QueueTrendPoint, name: string): number => {
      return isK2 ? (point.sasaranK2[name] ?? 0) : (point.sasaranK3[name] ?? 0);
    },
    [isK2],
  );

  const toggleLine = useCallback((name: string) => {
    setHiddenLines((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }, []);

  const isAllHidden = useMemo(
    () => sasaranList.length > 0 && sasaranList.every((n) => hiddenLines.has(n)),
    [sasaranList, hiddenLines],
  );

  const handleToggleAll = useCallback(() => {
    if (isAllHidden) setHiddenLines(new Set());
    else setHiddenLines(new Set(sasaranList));
  }, [isAllHidden, sasaranList]);

  const svgWidth = 640;
  const svgHeight = 250;
  const padLeft = 38;
  const padRight = 18;
  const padTop = 22;
  const padBottom = 36;
  const chartW = svgWidth - padLeft - padRight;
  const chartH = svgHeight - padTop - padBottom;

  const maxVal = useMemo(() => {
    let max = 0;
    for (const p of points) {
      for (const s of sasaranList) {
        max = Math.max(max, getSasaranVal(p, s));
      }
    }
    return Math.max(5, Math.ceil(max * 1.15));
  }, [points, sasaranList, getSasaranVal]);

  const getLineX = useCallback(
    (index: number) => {
      if (points.length <= 1) return padLeft + chartW / 2;
      return padLeft + (index / (points.length - 1)) * chartW;
    },
    [points.length, chartW],
  );

  const getLineY = useCallback(
    (val: number) => padTop + chartH - (val / maxVal) * chartH,
    [chartH, maxVal],
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      if (!cardRef.current || points.length === 0) return;
      const rect = cardRef.current.getBoundingClientRect();
      setTooltipPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });

      const svgRect = e.currentTarget.getBoundingClientRect();
      const svgX = ((e.clientX - svgRect.left) / svgRect.width) * svgWidth;
      let closestIdx = 0;
      let minDist = Infinity;
      for (let i = 0; i < points.length; i += 1) {
        const dist = Math.abs(svgX - getLineX(i));
        if (dist < minDist) {
          minDist = dist;
          closestIdx = i;
        }
      }
      setHoveredIdx(closestIdx);
    },
    [points.length, getLineX],
  );

  const summary = useMemo(() => {
    let total = 0;
    const sasaranTotals: Record<string, number> = {};
    for (const s of sasaranList) sasaranTotals[s] = 0;
    for (const p of points) {
      total += isK2 ? p.k2Total : p.k3Total;
      for (const s of sasaranList) {
        sasaranTotals[s] = (sasaranTotals[s] ?? 0) + getSasaranVal(p, s);
      }
    }
    let topSasaran = "-";
    let topCount = 0;
    for (const [s, count] of Object.entries(sasaranTotals)) {
      if (count > topCount) {
        topCount = count;
        topSasaran = `${s} (${count})`;
      }
    }
    return { total, topSasaran, sasaranTotals };
  }, [points, isK2, sasaranList, getSasaranVal]);

  const activePoint = hoveredIdx !== null && points[hoveredIdx] ? points[hoveredIdx] : null;
  const maxRw = Math.max(1, ...sebaranRwHariIni.map((item) => item.total));

  if (isLoading) {
    return (
      <article
        aria-label="Memuat grafik tren kunjungan"
        aria-busy="true"
        style={skeletonStaggerStyle(180)}
        className="skeleton-stagger rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-col gap-3 border-b border-border/60 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg shimmer-soft" />
            <div className="space-y-1.5">
              <div className="h-4 w-44 rounded shimmer-soft" />
              <div className="h-3 w-52 rounded shimmer-soft" />
            </div>
          </div>
          <div className="h-9 w-full sm:w-64 rounded-lg shimmer-soft" />
        </div>
        <div className="h-52 w-full rounded-xl shimmer-soft" />
        <div className="h-10 w-full rounded-lg shimmer-soft" />
      </article>
    );
  }

  return (
    <article
      ref={cardRef}
      id={`card-tren-kunjungan-${isK2 ? "k2" : "k3"}`}
      style={revealStyle(220)}
      onMouseLeave={() => setHoveredIdx(null)}
      className="op-reveal relative flex flex-col justify-between gap-4 rounded-2xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-200 hover:shadow-md h-full"
    >
      <div className="space-y-4">
        {/* Header & Timeframe */}
        <div className="flex flex-col gap-3 border-b border-border/60 pb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                  isK2
                    ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400"
                    : "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400"
                }`}
              >
                <TrendingUp className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm sm:text-base font-bold tracking-tight text-foreground">
                    Tren Kunjungan {isK2 ? "Kluster 2" : "Kluster 3"}
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      isK2
                        ? "bg-emerald-100/80 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200"
                        : "bg-blue-100/80 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200"
                    }`}
                  >
                    {isK2 ? "8 Sasaran" : "2 Sasaran"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Rincian jumlah kunjungan berdasarkan sasaran individu
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <div className="rounded-lg border border-border/60 bg-muted/25 px-2.5 py-1 text-right">
                <span className="block text-[10px] text-muted-foreground">Total Periode</span>
                <span className="font-extrabold text-foreground tabular-nums">
                  <CountUpNumber target={summary.total} duration={750} /> warga
                </span>
              </div>
              <div className="rounded-lg border border-border/60 bg-muted/25 px-2.5 py-1 text-right max-w-[140px]">
                <span className="block text-[10px] text-muted-foreground">Terbanyak</span>
                <span className="block truncate font-bold text-foreground" title={summary.topSasaran}>
                  {summary.topSasaran}
                </span>
              </div>
            </div>
          </div>

          <div
            role="group"
            aria-label={`Pilih skala waktu tren ${isK2 ? "Kluster 2" : "Kluster 3"}`}
            className="grid w-full grid-cols-3 gap-1 rounded-lg border border-border bg-muted/40 p-1"
          >
            <button
              type="button"
              id={`btn-k${isK2 ? "2" : "3"}-timeframe-hari-ini`}
              onClick={() => setTimeframe("hari_ini")}
              className={`h-8 inline-flex items-center justify-center gap-1 rounded-md px-2 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                timeframe === "hari_ini"
                  ? "bg-background font-semibold text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Hari Ini</span>
            </button>
            <button
              type="button"
              id={`btn-k${isK2 ? "2" : "3"}-timeframe-tujuh-hari`}
              onClick={() => setTimeframe("tujuh_hari")}
              className={`h-8 inline-flex items-center justify-center gap-1 rounded-md px-2 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                timeframe === "tujuh_hari"
                  ? "bg-background font-semibold text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>7 Hari</span>
            </button>
            <button
              type="button"
              id={`btn-k${isK2 ? "2" : "3"}-timeframe-tahun-berjalan`}
              onClick={() => setTimeframe("tahun_berjalan")}
              className={`h-8 inline-flex items-center justify-center gap-1 rounded-md px-2 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                timeframe === "tahun_berjalan"
                  ? "bg-background font-semibold text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Tahun Ini</span>
            </button>
          </div>
        </div>

        {/* SVG Multi-line Chart */}
        {points.length === 0 ? (
          <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-border bg-muted/15 text-xs text-muted-foreground">
            Belum ada data tren kunjungan untuk periode ini.
          </div>
        ) : (
          <div className="relative w-full overflow-x-auto" onMouseLeave={() => setHoveredIdx(null)}>
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full h-auto min-w-[440px] select-none"
              role="img"
              aria-label={`Grafik tren kunjungan ${isK2 ? "Kluster 2 (8 sasaran)" : "Kluster 3 (2 sasaran)"}`}
              onMouseMove={handleMouseMove}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {/* Gridlines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = padTop + chartH * (1 - ratio);
                const label = Math.round(maxVal * ratio);
                return (
                  <g key={ratio}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgWidth - padRight}
                      y2={y}
                      stroke="currentColor"
                      strokeDasharray="3 3"
                      className="text-border/60"
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="text-[10px] font-mono fill-muted-foreground"
                    >
                      {label}
                    </text>
                  </g>
                );
              })}

              {/* X-Axis Labels */}
              {points.map((pt, i) => {
                const x = getLineX(i);
                const isHovered = hoveredIdx === i;
                return (
                  <g key={`${pt.label}-${i}`}>
                    <line
                      x1={x}
                      y1={padTop + chartH}
                      x2={x}
                      y2={padTop + chartH + 4}
                      stroke="currentColor"
                      className={isHovered ? "text-primary" : "text-border/80"}
                    />
                    <text
                      x={x}
                      y={padTop + chartH + 17}
                      textAnchor="middle"
                      className={`text-[10px] transition-colors ${
                        isHovered
                          ? "fill-foreground font-bold"
                          : "fill-muted-foreground font-medium"
                      }`}
                    >
                      {pt.label}
                    </text>
                  </g>
                );
              })}

              {/* Crosshair */}
              {hoveredIdx !== null && points[hoveredIdx] ? (
                <line
                  x1={getLineX(hoveredIdx)}
                  y1={padTop}
                  x2={getLineX(hoveredIdx)}
                  y2={padTop + chartH}
                  stroke="currentColor"
                  strokeDasharray="2 2"
                  className="text-primary/70"
                />
              ) : null}

              {/* Lines per Sasaran */}
              {sasaranList.map((name) => {
                if (hiddenLines.has(name)) return null;
                const color = SASARAN_COLOR_MAP[name]?.stroke ?? "#64748b";
                const coords = points.map((p, i) => `${getLineX(i)},${getLineY(getSasaranVal(p, name))}`);
                const pathData = coords.length > 0 ? `M ${coords.join(" L ")}` : "";

                return (
                  <g key={name}>
                    <path
                      d={pathData}
                      fill="none"
                      stroke={color}
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {points.map((p, i) => {
                      const isHovered = hoveredIdx === i;
                      const val = getSasaranVal(p, name);
                      if (val === 0 && !isHovered) return null;
                      return (
                        <circle
                          key={`${name}-${i}`}
                          cx={getLineX(i)}
                          cy={getLineY(val)}
                          r={isHovered ? 4.5 : 3}
                          fill="#ffffff"
                          stroke={color}
                          strokeWidth={isHovered ? 2.5 : 2}
                        />
                      );
                    })}
                  </g>
                );
              })}
            </svg>
          </div>
        )}

        {/* Tooltip */}
        {activePoint && hoveredIdx !== null ? (() => {
          const cardWidth = cardRef.current?.offsetWidth ?? 560;
          const tooltipWidth = 220;
          const left =
            tooltipPos.x + tooltipWidth + 16 > cardWidth
              ? Math.max(12, tooltipPos.x - tooltipWidth - 16)
              : Math.max(12, tooltipPos.x + 16);
          const top =
            tooltipPos.y > 220 ? Math.max(12, tooltipPos.y - 180) : Math.max(12, tooltipPos.y + 12);

          return (
            <div
              role="tooltip"
              style={{ left: `${left}px`, top: `${top}px` }}
              className="pointer-events-none select-none absolute z-20 w-56 rounded-xl border border-border/80 bg-background/95 p-3 shadow-xl backdrop-blur-md text-xs"
            >
              <div className="flex items-center justify-between border-b border-border/60 pb-1.5 mb-2">
                <span className="font-bold text-foreground">
                  {timeframe === "hari_ini" ? `Pukul ${activePoint.label}` : activePoint.label}
                </span>
                <span className="font-semibold text-primary tabular-nums">
                  {isK2 ? activePoint.k2Total : activePoint.k3Total} warga
                </span>
              </div>
              <div className="space-y-1">
                {sasaranList.map((s) => {
                  const val = getSasaranVal(activePoint, s);
                  const stroke = SASARAN_COLOR_MAP[s]?.stroke ?? "#64748b";
                  return (
                    <div key={s} className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1.5 text-muted-foreground">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: stroke }} />
                        {s}
                      </span>
                      <span className="font-semibold text-foreground tabular-nums">{val}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })() : null}

        {/* Interactive Legend */}
        <div className="border-t border-border/60 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
              <Filter className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Filter Sasaran</span>
            </span>

            <button
              type="button"
              onClick={handleToggleAll}
              aria-label={isAllHidden ? "Tampilkan semua garis" : "Sembunyikan semua garis"}
              title={isAllHidden ? "Tampilkan semua garis" : "Sembunyikan semua garis"}
              className="inline-flex h-6 items-center gap-1 rounded-md border border-border/80 bg-background px-2 text-[10px] font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground cursor-pointer"
            >
              {isAllHidden ? (
                <>
                  <EyeOff className="h-3 w-3" aria-hidden="true" />
                  <span>Tampilkan Semua</span>
                </>
              ) : (
                <>
                  <Eye className="h-3 w-3" aria-hidden="true" />
                  <span>Sembunyikan Semua</span>
                </>
              )}
            </button>
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {sasaranList.map((name) => {
              const isHidden = hiddenLines.has(name);
              const color = SASARAN_COLOR_MAP[name] ?? {
                stroke: "#64748b",
                bg: "bg-muted",
                text: "text-muted-foreground",
              };
              const count = summary.sasaranTotals[name] ?? 0;

              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => toggleLine(name)}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-[11px] transition-all cursor-pointer ${
                    isHidden
                      ? "border-dashed border-border bg-muted/20 text-muted-foreground/60 opacity-60"
                      : `border-border/80 ${color.bg} ${color.text} font-semibold shadow-2xs`
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: isHidden ? "#94a3b8" : color.stroke }}
                  />
                  <span className="whitespace-nowrap">{name}</span>
                  <span className="font-mono text-[10px] opacity-80">({count})</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Khusus Kluster 3: Sebaran Wilayah RW Hari Ini */}
      {!isK2 && (
        <div className="border-t border-border/60 pt-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <MapPin className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Sebaran Wilayah RW Hari Ini</span>
            </h3>
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
              <Users className="h-3 w-3" aria-hidden="true" />
              {sebaranRwHariIni.reduce((sum, item) => sum + item.total, 0)} warga
            </span>
          </div>

          {sebaranRwHariIni.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border bg-muted/15 px-3 py-2.5 text-center text-[11px] text-muted-foreground">
              Belum ada kunjungan hari ini untuk ditampilkan per RW.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {sebaranRwHariIni.map((item) => (
                <div
                  key={item.rw}
                  className="rounded-lg border border-border/60 bg-muted/20 px-3 py-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground">{item.rw}</span>
                    <span className="font-bold text-blue-700 dark:text-blue-300 tabular-nums">
                      {item.total} warga
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-blue-500 transition-all duration-300"
                      style={{ width: `${Math.round((item.total / maxRw) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
