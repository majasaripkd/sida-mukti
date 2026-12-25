"use client";

import React from "react";
import { Baby, Brain, HeartHandshake, ShieldAlert } from "lucide-react";

import { revealStyle, skeletonStaggerStyle } from "@/components/ui/stagger";
import type { KlusterDuaInsights } from "@/types/queue";

function MetricTile({
  label,
  value,
  sublabel,
  highlight = "default",
}: Readonly<{
  label: string;
  value: number;
  sublabel?: string;
  highlight?: "default" | "danger" | "warning" | "emerald";
}>) {
  const tone =
    highlight === "danger" && value > 0
      ? "border-rose-200 bg-rose-50/60 text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200"
      : highlight === "warning" && value > 0
        ? "border-amber-200 bg-amber-50/60 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
        : highlight === "emerald" && value > 0
          ? "border-emerald-200 bg-emerald-50/60 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200"
          : "border-border/70 bg-background text-foreground";

  return (
    <div className={`rounded-lg border px-2.5 py-2 ${tone}`}>
      <p className="text-[11px] font-medium text-muted-foreground leading-snug">{label}</p>
      <div className="mt-1 flex items-baseline justify-between gap-1.5">
        <span className="text-lg font-extrabold tabular-nums leading-none">{value}</span>
        {sublabel ? (
          <span className="text-[10px] text-muted-foreground truncate">{sublabel}</span>
        ) : null}
      </div>
    </div>
  );
}

function CoverageRow({
  label,
  value,
  denominator,
}: Readonly<{
  label: string;
  value: number;
  denominator: number;
}>) {
  const pct = denominator > 0 ? Math.min(100, Math.round((value / denominator) * 100)) : 0;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-foreground font-medium">{label}</span>
        <span className="font-bold text-foreground tabular-nums">
          {value}
          <span className="font-normal text-muted-foreground">/{denominator}</span>
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function KlusterDuaInsightsCard({
  insights,
  isLoading = false,
}: Readonly<{
  insights?: KlusterDuaInsights;
  isLoading?: boolean;
}>) {
  if (isLoading) {
    return (
      <article
        aria-label="Memuat ringkasan klinis Kluster 2"
        aria-busy="true"
        style={skeletonStaggerStyle(210)}
        className="skeleton-stagger rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-4"
      >
        <div className="flex items-center gap-2.5 border-b border-border/60 pb-3">
          <div className="h-9 w-9 rounded-lg shimmer-soft" />
          <div className="space-y-1.5">
            <div className="h-4 w-48 rounded shimmer-soft" />
            <div className="h-3 w-56 rounded shimmer-soft" />
          </div>
        </div>
        <div className="h-16 rounded-xl shimmer-soft" />
        <div className="grid grid-cols-2 gap-2.5">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="h-14 rounded-lg shimmer-soft" />
          ))}
        </div>
        <div className="h-28 rounded-xl shimmer-soft" />
      </article>
    );
  }

  const risiko = insights?.risikoGiziKia ?? {
    ibuHamilKek: 0,
    ibuHamilKurvaBbTidakSesuai: 0,
    ibuHamilKurvaTdTidakSesuai: 0,
    balitaBbUsiaBermasalah: 0,
    balitaBbPbTbBermasalah: 0,
    anakRemajaAnemia: 0,
    anakRemajaImtTidakNormal: 0,
  };

  const cakupan = insights?.cakupanLayanan ?? {
    bayiBalitaAprasDiperiksa: 0,
    imunisasi: 0,
    vitaminA: 0,
    obatCacing: 0,
    mtPanganLokal: 0,
    asiEksklusif: 0,
    ibuHamilDiperiksa: 0,
    bumilDapatTtd: 0,
    bumilKonsumsiTtdSetiapHari: 0,
    bumilDapatPmt: 0,
    bumilKonsumsiPmtSetiapHari: 0,
    ibuNifasMenyusuiDiperiksa: 0,
    kbPascaPersalinan: 0,
  };

  const kj = insights?.pengingatKesehatanJiwa ?? {
    totalEligibleHadir: 0,
    sudahSkriningTahunIni: 0,
    belumSkriningTahunIni: 0,
  };

  const hasAnyScreening =
    cakupan.bayiBalitaAprasDiperiksa +
      cakupan.ibuHamilDiperiksa +
      cakupan.ibuNifasMenyusuiDiperiksa +
      risiko.anakRemajaAnemia +
      risiko.anakRemajaImtTidakNormal >
    0;

  return (
    <article
      id="card-insights-k2"
      style={revealStyle(260)}
      className="op-reveal flex flex-col justify-between gap-4 rounded-2xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-200 hover:shadow-md h-full"
    >
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center gap-2.5 border-b border-border/60 pb-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
            <HeartHandshake className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold tracking-tight text-foreground">
              Ringkasan Klinis &amp; Cakupan K2
            </h2>
            <p className="text-xs text-muted-foreground">
              Temuan risiko gizi/KIA, layanan hari ini, dan pengingat skrining bersama
            </p>
          </div>
        </div>

        {/* 1. Pengingat Skrining Bersama: Form Kesehatan Jiwa */}
        <section
          aria-label="Pengingat Form Kesehatan Jiwa Ibu"
          className={`rounded-xl border p-3.5 ${
            kj.belumSkriningTahunIni > 0
              ? "border-amber-200 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/30"
              : "border-emerald-200/70 bg-emerald-50/40 dark:border-emerald-900/40 dark:bg-emerald-950/20"
          }`}
        >
          <div className="flex items-start gap-2.5">
            <div
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                kj.belumSkriningTahunIni > 0
                  ? "bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300"
                  : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300"
              }`}
            >
              <Brain className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-foreground">
                  Pengingat Form Kesehatan Jiwa (Shared K3)
                </h3>
                <span className="text-xs font-extrabold tabular-nums text-foreground">
                  {kj.belumSkriningTahunIni} belum
                </span>
              </div>
              {kj.totalEligibleHadir === 0 ? (
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Belum ada Ibu Hamil/Nifas/Menyusui yang eligible hadir hari ini.
                </p>
              ) : (
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Dari <strong>{kj.totalEligibleHadir}</strong> ibu eligible yang hadir hari ini,{" "}
                  <strong>{kj.sudahSkriningTahunIni}</strong> sudah tercatat di tahun berjalan dan{" "}
                  <strong>{kj.belumSkriningTahunIni}</strong> belum memiliki catatan Form Kesehatan Jiwa.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* 2. Risiko Gizi & KIA */}
        <section aria-label="Risiko Gizi dan KIA Hari Ini" className="space-y-2.5">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <ShieldAlert className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
            <span>Risiko Gizi &amp; KIA (Hari Ini)</span>
          </h3>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <MetricTile
              label="Bumil KEK (< 23.5 cm)"
              value={risiko.ibuHamilKek}
              highlight="danger"
            />
            <MetricTile
              label="Bumil Kurva BB Tdk Sesuai"
              value={risiko.ibuHamilKurvaBbTidakSesuai}
              highlight="warning"
            />
            <MetricTile
              label="Bumil Kurva TD Tdk Sesuai"
              value={risiko.ibuHamilKurvaTdTidakSesuai}
              highlight="danger"
            />
            <MetricTile
              label="BB/Usia Bermasalah"
              value={risiko.balitaBbUsiaBermasalah}
              sublabel="Balita/Apras"
              highlight="warning"
            />
            <MetricTile
              label="Gizi BB/PB-TB Bermasalah"
              value={risiko.balitaBbPbTbBermasalah}
              sublabel="Balita/Apras"
              highlight="danger"
            />
            <MetricTile
              label="Anak/Remaja Anemia"
              value={risiko.anakRemajaAnemia}
              highlight="danger"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <MetricTile
              label="Anak/Remaja IMT Tidak Normal"
              value={risiko.anakRemajaImtTidakNormal}
              sublabel="Selain Normal (N)"
              highlight="warning"
            />
          </div>
        </section>

        {/* 3. Cakupan Layanan & Suplementasi */}
        <section aria-label="Cakupan Layanan dan Suplementasi Hari Ini" className="space-y-3 border-t border-border/60 pt-3.5">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Baby className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>Cakupan Layanan &amp; Suplementasi (Hari Ini)</span>
          </h3>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {/* Bayi/Balita/Apras */}
            <div className="rounded-xl border border-border/70 bg-muted/15 p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-foreground">
                <span>Bayi / Balita / Apras</span>
                <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                  {cakupan.bayiBalitaAprasDiperiksa} diperiksa
                </span>
              </div>
              <CoverageRow
                label="Imunisasi"
                value={cakupan.imunisasi}
                denominator={cakupan.bayiBalitaAprasDiperiksa}
              />
              <CoverageRow
                label="Vitamin A"
                value={cakupan.vitaminA}
                denominator={cakupan.bayiBalitaAprasDiperiksa}
              />
              <CoverageRow
                label="Obat Cacing"
                value={cakupan.obatCacing}
                denominator={cakupan.bayiBalitaAprasDiperiksa}
              />
              <CoverageRow
                label="MT Pangan Lokal"
                value={cakupan.mtPanganLokal}
                denominator={cakupan.bayiBalitaAprasDiperiksa}
              />
              <CoverageRow
                label="ASI Eksklusif"
                value={cakupan.asiEksklusif}
                denominator={cakupan.bayiBalitaAprasDiperiksa}
              />
            </div>

            {/* Ibu Hamil & Ibu Nifas/Menyusui */}
            <div className="space-y-3">
              <div className="rounded-xl border border-border/70 bg-muted/15 p-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-foreground">
                  <span>Ibu Hamil</span>
                  <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                    {cakupan.ibuHamilDiperiksa} diperiksa
                  </span>
                </div>
                <CoverageRow
                  label="Mendapat TTD"
                  value={cakupan.bumilDapatTtd}
                  denominator={cakupan.ibuHamilDiperiksa}
                />
                <CoverageRow
                  label="Konsumsi TTD Setiap Hari"
                  value={cakupan.bumilKonsumsiTtdSetiapHari}
                  denominator={cakupan.bumilDapatTtd || cakupan.ibuHamilDiperiksa}
                />
                <CoverageRow
                  label="Mendapat PMT KEK"
                  value={cakupan.bumilDapatPmt}
                  denominator={cakupan.ibuHamilDiperiksa}
                />
                <CoverageRow
                  label="Konsumsi PMT Setiap Hari"
                  value={cakupan.bumilKonsumsiPmtSetiapHari}
                  denominator={cakupan.bumilDapatPmt || cakupan.ibuHamilDiperiksa}
                />
              </div>

              <div className="rounded-xl border border-border/70 bg-muted/15 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-foreground">
                  <span>Ibu Nifas / Menyusui</span>
                  <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                    {cakupan.ibuNifasMenyusuiDiperiksa} diperiksa
                  </span>
                </div>
                <CoverageRow
                  label="KB Pasca Persalinan"
                  value={cakupan.kbPascaPersalinan}
                  denominator={cakupan.ibuNifasMenyusuiDiperiksa}
                />
              </div>
            </div>
          </div>
        </section>
      </div>

      {!hasAnyScreening && (
        <p className="rounded-lg border border-dashed border-border bg-muted/15 px-3 py-2 text-center text-[11px] text-muted-foreground">
          Belum ada hasil skrining Kluster 2 tersimpan hari ini. Angka akan terisi otomatis setelah kader menyimpan form.
        </p>
      )}
    </article>
  );
}
